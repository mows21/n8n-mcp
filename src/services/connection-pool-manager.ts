/**
 * Multi-Instance Connection Pool Manager
 * Manages connections to multiple n8n instances with pooling, load balancing, and health checking
 */

import { N8nApiClient, N8nApiClientConfig } from './n8n-api-client';
import { DatabaseAdapter } from '../database/database-adapter';
import { logger } from '../utils/logger';
import { ClientN8nInstance } from '../types/multi-tenant';

interface PooledConnection {
  instanceId: string;
  clientId: string;
  client: N8nApiClient;
  lastUsed: Date;
  requestCount: number;
  healthStatus: 'healthy' | 'degraded' | 'unhealthy';
  lastHealthCheck: Date;
}

interface PoolStats {
  totalConnections: number;
  healthyConnections: number;
  degradedConnections: number;
  unhealthyConnections: number;
  totalRequests: number;
  avgRequestsPerConnection: number;
}

export class ConnectionPoolManager {
  private pool: Map<string, PooledConnection> = new Map();
  private healthCheckInterval: NodeJS.Timeout | null = null;
  private cleanupInterval: NodeJS.Timeout | null = null;

  private readonly HEALTH_CHECK_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
  private readonly CLEANUP_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
  private readonly IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
  private readonly MAX_RETRIES = 3;

  constructor(private db: DatabaseAdapter) {
    this.startBackgroundTasks();
  }

  /**
   * Get or create connection for an instance
   */
  async getConnection(instanceId: string): Promise<N8nApiClient> {
    try {
      // Check if we have a cached connection
      if (this.pool.has(instanceId)) {
        const pooled = this.pool.get(instanceId)!;

        // Update usage stats
        pooled.lastUsed = new Date();
        pooled.requestCount++;

        logger.debug('Using cached connection', {
          instanceId,
          requestCount: pooled.requestCount,
        });

        return pooled.client;
      }

      // Create new connection
      logger.info('Creating new connection', { instanceId });

      const instance = this.getInstanceFromDb(instanceId);

      if (!instance.api_url || !instance.api_key) {
        throw new Error(`Instance ${instanceId} is not properly configured (missing API URL or key)`);
      }

      if (instance.status !== 'active') {
        throw new Error(`Instance ${instanceId} is not active (status: ${instance.status})`);
      }

      const client = new N8nApiClient({
        baseUrl: instance.api_url,
        apiKey: instance.api_key,
        timeout: 30000,
        maxRetries: this.MAX_RETRIES,
      });

      // Test connection
      await client.healthCheck();

      // Add to pool
      this.pool.set(instanceId, {
        instanceId,
        clientId: instance.client_id,
        client,
        lastUsed: new Date(),
        requestCount: 1,
        healthStatus: 'healthy',
        lastHealthCheck: new Date(),
      });

      logger.info('Connection created and added to pool', { instanceId });

      return client;
    } catch (error: any) {
      logger.error('Failed to get connection', { instanceId, error: error.message });
      throw new Error(`Failed to get connection for instance ${instanceId}: ${error.message}`);
    }
  }

  /**
   * Get connection by client ID (with load balancing)
   */
  async getConnectionByClientId(clientId: string, strategy: 'round-robin' | 'least-loaded' = 'least-loaded'): Promise<{
    instanceId: string;
    client: N8nApiClient;
  }> {
    try {
      // Get all instances for this client
      const instances = this.db
        .prepare(
          `SELECT id FROM client_n8n_instances
           WHERE client_id = ? AND status = 'active' AND health_status != 'unhealthy'
           ORDER BY created_at ASC`
        )
        .all(clientId) as any[];

      if (instances.length === 0) {
        throw new Error(`No healthy instances found for client ${clientId}`);
      }

      let selectedInstanceId: string;

      if (strategy === 'least-loaded') {
        // Select instance with lowest request count
        selectedInstanceId = instances.reduce((selected, current) => {
          const selectedPool = this.pool.get(selected.id);
          const currentPool = this.pool.get(current.id);

          const selectedCount = selectedPool?.requestCount || 0;
          const currentCount = currentPool?.requestCount || 0;

          return currentCount < selectedCount ? current : selected;
        }, instances[0]).id;
      } else {
        // Round-robin: select next instance in rotation
        const lastUsedIndex = instances.findIndex((inst) => {
          const pooled = this.pool.get(inst.id);
          return pooled && pooled.lastUsed === Math.max(...Array.from(this.pool.values()).map((p) => p.lastUsed.getTime()));
        });

        const nextIndex = (lastUsedIndex + 1) % instances.length;
        selectedInstanceId = instances[nextIndex].id;
      }

      logger.debug('Selected instance for client', {
        clientId,
        instanceId: selectedInstanceId,
        strategy,
      });

      const client = await this.getConnection(selectedInstanceId);

      return {
        instanceId: selectedInstanceId,
        client,
      };
    } catch (error: any) {
      logger.error('Failed to get connection by client ID', { clientId, error: error.message });
      throw new Error(`Failed to get connection for client ${clientId}: ${error.message}`);
    }
  }

  /**
   * Remove connection from pool
   */
  removeConnection(instanceId: string): void {
    if (this.pool.has(instanceId)) {
      this.pool.delete(instanceId);
      logger.info('Connection removed from pool', { instanceId });
    }
  }

  /**
   * Clear all connections (useful for testing or reset)
   */
  clearAll(): void {
    this.pool.clear();
    logger.info('All connections cleared from pool');
  }

  /**
   * Get pool statistics
   */
  getStats(): PoolStats {
    const connections = Array.from(this.pool.values());

    const stats: PoolStats = {
      totalConnections: connections.length,
      healthyConnections: connections.filter((c) => c.healthStatus === 'healthy').length,
      degradedConnections: connections.filter((c) => c.healthStatus === 'degraded').length,
      unhealthyConnections: connections.filter((c) => c.healthStatus === 'unhealthy').length,
      totalRequests: connections.reduce((sum, c) => sum + c.requestCount, 0),
      avgRequestsPerConnection: connections.length > 0 ? connections.reduce((sum, c) => sum + c.requestCount, 0) / connections.length : 0,
    };

    return stats;
  }

  /**
   * Get pool status for specific client
   */
  getClientStats(clientId: string): {
    instanceCount: number;
    connections: Array<{
      instanceId: string;
      instanceName: string;
      healthStatus: string;
      requestCount: number;
      lastUsed: Date;
    }>;
  } {
    const instances = this.db
      .prepare('SELECT id, instance_name FROM client_n8n_instances WHERE client_id = ?')
      .all(clientId) as any[];

    const connections = instances
      .map((inst) => {
        const pooled = this.pool.get(inst.id);
        return {
          instanceId: inst.id,
          instanceName: inst.instance_name,
          healthStatus: pooled?.healthStatus || 'unknown',
          requestCount: pooled?.requestCount || 0,
          lastUsed: pooled?.lastUsed || new Date(0),
        };
      })
      .sort((a, b) => b.lastUsed.getTime() - a.lastUsed.getTime());

    return {
      instanceCount: instances.length,
      connections,
    };
  }

  /**
   * Perform health checks on all pooled connections
   */
  private async performHealthChecks(): Promise<void> {
    logger.debug('Starting health checks for pooled connections', {
      poolSize: this.pool.size,
    });

    const promises = Array.from(this.pool.entries()).map(async ([instanceId, pooled]) => {
      try {
        const healthCheck = await pooled.client.healthCheck();

        // Update health status
        pooled.healthStatus = healthCheck.status === 'ok' ? 'healthy' : 'degraded';
        pooled.lastHealthCheck = new Date();

        // Update database
        this.db
          .prepare('UPDATE client_n8n_instances SET health_status = ?, last_health_check = ? WHERE id = ?')
          .run(pooled.healthStatus, new Date().toISOString(), instanceId);

        logger.debug('Health check passed', {
          instanceId,
          healthStatus: pooled.healthStatus,
        });
      } catch (error: any) {
        logger.warn('Health check failed', {
          instanceId,
          error: error.message,
        });

        // Mark as unhealthy
        pooled.healthStatus = 'unhealthy';
        pooled.lastHealthCheck = new Date();

        // Update database
        this.db
          .prepare('UPDATE client_n8n_instances SET health_status = ?, last_health_check = ? WHERE id = ?')
          .run('unhealthy', new Date().toISOString(), instanceId);

        // Remove unhealthy connections from pool
        this.removeConnection(instanceId);
      }
    });

    await Promise.allSettled(promises);

    logger.debug('Health checks completed', this.getStats());
  }

  /**
   * Clean up idle connections
   */
  private cleanupIdleConnections(): void {
    const now = Date.now();
    const idleConnections: string[] = [];

    for (const [instanceId, pooled] of this.pool.entries()) {
      const idleTime = now - pooled.lastUsed.getTime();

      if (idleTime > this.IDLE_TIMEOUT_MS) {
        idleConnections.push(instanceId);
      }
    }

    if (idleConnections.length > 0) {
      logger.info('Removing idle connections', {
        count: idleConnections.length,
        instanceIds: idleConnections,
      });

      idleConnections.forEach((id) => this.removeConnection(id));
    }
  }

  /**
   * Start background tasks (health checks, cleanup)
   */
  private startBackgroundTasks(): void {
    // Health checks
    this.healthCheckInterval = setInterval(() => {
      this.performHealthChecks().catch((error) => {
        logger.error('Health check task failed', error);
      });
    }, this.HEALTH_CHECK_INTERVAL_MS);

    // Cleanup idle connections
    this.cleanupInterval = setInterval(() => {
      this.cleanupIdleConnections();
    }, this.CLEANUP_INTERVAL_MS);

    logger.info('Background tasks started', {
      healthCheckIntervalMs: this.HEALTH_CHECK_INTERVAL_MS,
      cleanupIntervalMs: this.CLEANUP_INTERVAL_MS,
    });
  }

  /**
   * Stop background tasks
   */
  stopBackgroundTasks(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
    }

    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }

    logger.info('Background tasks stopped');
  }

  /**
   * Shutdown pool (cleanup and close all connections)
   */
  async shutdown(): Promise<void> {
    logger.info('Shutting down connection pool', {
      activeConnections: this.pool.size,
    });

    this.stopBackgroundTasks();
    this.clearAll();

    logger.info('Connection pool shutdown complete');
  }

  /**
   * Get instance from database
   */
  private getInstanceFromDb(instanceId: string): ClientN8nInstance {
    const row = this.db.prepare('SELECT * FROM client_n8n_instances WHERE id = ?').get(instanceId) as any;

    if (!row) {
      throw new Error(`Instance not found: ${instanceId}`);
    }

    return {
      id: row.id,
      client_id: row.client_id,
      instance_name: row.instance_name,
      api_url: row.api_url,
      api_key: row.api_key,
      webhook_base_url: row.webhook_base_url,
      vps_provider: row.vps_provider,
      vps_instance_id: row.vps_instance_id,
      vps_ip_address: row.vps_ip_address,
      vps_domain: row.vps_domain,
      vps_config: JSON.parse(row.vps_config),
      status: row.status,
      health_status: row.health_status,
      last_health_check: row.last_health_check ? new Date(row.last_health_check) : undefined,
      created_at: new Date(row.created_at),
      deployed_at: row.deployed_at ? new Date(row.deployed_at) : undefined,
      n8n_version: row.n8n_version,
      features: JSON.parse(row.features || '[]'),
    };
  }
}
