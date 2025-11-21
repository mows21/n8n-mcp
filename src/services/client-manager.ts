/**
 * Client Management Service
 * Manages multi-tenant clients and their n8n instances
 */

import { v4 as uuidv4 } from 'uuid';
import { DatabaseAdapter } from '../database/database-adapter';
import { logger } from '../utils/logger';
import {
  Client,
  ClientN8nInstance,
  CreateClientRequest,
  CreateClientResponse,
  CreateInstanceRequest,
  CreateInstanceResponse,
  ProvisioningJob,
  ClientMetadata,
  ClientPreferences,
  VPSConfig,
} from '../types/multi-tenant';

export class ClientManager {
  constructor(private db: DatabaseAdapter) {}

  /**
   * Create a new client
   */
  async createClient(request: CreateClientRequest): Promise<CreateClientResponse> {
    try {
      logger.info('Creating new client:', { name: request.name });

      // Validate client name is unique
      const existing = this.db.prepare('SELECT id FROM clients WHERE name = ?').get(request.name);
      if (existing) {
        throw new Error(`Client with name '${request.name}' already exists`);
      }

      const clientId = uuidv4();
      const now = new Date().toISOString();

      // Prepare metadata and preferences
      const metadata = JSON.stringify(request.metadata || {});
      const preferences = JSON.stringify(request.preferences || {});

      // Insert client
      this.db
        .prepare(
          `INSERT INTO clients (
            id, name, email, organization, status, plan,
            metadata, preferences, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          clientId,
          request.name,
          request.email || null,
          request.organization || null,
          request.provision_instance ? 'provisioning' : 'active',
          request.plan || 'basic',
          metadata,
          preferences,
          now,
          now
        );

      logger.info('Client created successfully:', { clientId, name: request.name });

      const client = this.getClient(clientId);

      // Auto-provision instance if requested
      let provisioningJob: ProvisioningJob | undefined;
      if (request.provision_instance && request.instance_config) {
        provisioningJob = await this.createProvisioningJob({
          client_id: clientId,
          job_type: 'new_instance',
          config: {
            instance_name: request.instance_config.instance_name || 'primary',
            vps_provider: request.instance_config.vps_provider || 'hostinger',
            vps_region: request.instance_config.vps_region || 'us-east',
            domain: request.instance_config.domain,
          },
        });
      }

      return {
        client,
        provisioning_job: provisioningJob,
        message: `Client '${request.name}' created successfully${provisioningJob ? '. Provisioning job started.' : ''}`,
      };
    } catch (error: any) {
      logger.error('Failed to create client:', error);
      throw new Error(`Failed to create client: ${error.message}`);
    }
  }

  /**
   * Get client by ID
   */
  getClient(clientId: string): Client {
    const row = this.db.prepare('SELECT * FROM clients WHERE id = ?').get(clientId) as any;

    if (!row) {
      throw new Error(`Client not found: ${clientId}`);
    }

    return this.mapRowToClient(row);
  }

  /**
   * Get client by name
   */
  getClientByName(name: string): Client {
    const row = this.db.prepare('SELECT * FROM clients WHERE name = ?').get(name) as any;

    if (!row) {
      throw new Error(`Client not found: ${name}`);
    }

    return this.mapRowToClient(row);
  }

  /**
   * List all clients
   */
  listClients(filters?: {
    status?: Client['status'];
    plan?: Client['plan'];
    limit?: number;
    offset?: number;
  }): Client[] {
    let query = 'SELECT * FROM clients WHERE 1=1';
    const params: any[] = [];

    if (filters?.status) {
      query += ' AND status = ?';
      params.push(filters.status);
    }

    if (filters?.plan) {
      query += ' AND plan = ?';
      params.push(filters.plan);
    }

    query += ' ORDER BY created_at DESC';

    if (filters?.limit) {
      query += ' LIMIT ?';
      params.push(filters.limit);

      if (filters?.offset) {
        query += ' OFFSET ?';
        params.push(filters.offset);
      }
    }

    const rows = this.db.prepare(query).all(...params) as any[];
    return rows.map((row) => this.mapRowToClient(row));
  }

  /**
   * Update client
   */
  async updateClient(
    clientId: string,
    updates: Partial<Pick<Client, 'email' | 'organization' | 'status' | 'plan' | 'metadata' | 'preferences'>>
  ): Promise<Client> {
    try {
      logger.info('Updating client:', { clientId, updates });

      const sets: string[] = [];
      const params: any[] = [];

      if (updates.email !== undefined) {
        sets.push('email = ?');
        params.push(updates.email);
      }

      if (updates.organization !== undefined) {
        sets.push('organization = ?');
        params.push(updates.organization);
      }

      if (updates.status) {
        sets.push('status = ?');
        params.push(updates.status);
      }

      if (updates.plan) {
        sets.push('plan = ?');
        params.push(updates.plan);
      }

      if (updates.metadata) {
        sets.push('metadata = ?');
        params.push(JSON.stringify(updates.metadata));
      }

      if (updates.preferences) {
        sets.push('preferences = ?');
        params.push(JSON.stringify(updates.preferences));
      }

      if (sets.length === 0) {
        return this.getClient(clientId);
      }

      params.push(clientId);

      this.db.prepare(`UPDATE clients SET ${sets.join(', ')} WHERE id = ?`).run(...params);

      logger.info('Client updated successfully:', { clientId });

      return this.getClient(clientId);
    } catch (error: any) {
      logger.error('Failed to update client:', error);
      throw new Error(`Failed to update client: ${error.message}`);
    }
  }

  /**
   * Delete client (and all associated data)
   */
  async deleteClient(clientId: string): Promise<void> {
    try {
      logger.info('Deleting client:', { clientId });

      // Check if client exists
      this.getClient(clientId);

      // Delete client (CASCADE will handle instances, workflows, etc.)
      this.db.prepare('DELETE FROM clients WHERE id = ?').run(clientId);

      logger.info('Client deleted successfully:', { clientId });
    } catch (error: any) {
      logger.error('Failed to delete client:', error);
      throw new Error(`Failed to delete client: ${error.message}`);
    }
  }

  /**
   * Register an n8n instance for a client
   */
  async registerInstance(request: CreateInstanceRequest): Promise<CreateInstanceResponse> {
    try {
      logger.info('Registering n8n instance:', {
        clientId: request.client_id,
        instanceName: request.instance_name,
      });

      // Validate client exists
      const client = this.getClient(request.client_id);

      // Check instance count limit
      const instanceCount = this.db
        .prepare('SELECT COUNT(*) as count FROM client_n8n_instances WHERE client_id = ?')
        .get(request.client_id) as any;

      if (instanceCount.count >= client.max_instances) {
        throw new Error(
          `Client has reached maximum instance limit (${client.max_instances}). Upgrade plan to add more instances.`
        );
      }

      // Check if instance name is unique for this client
      const existing = this.db
        .prepare('SELECT id FROM client_n8n_instances WHERE client_id = ? AND instance_name = ?')
        .get(request.client_id, request.instance_name);

      if (existing) {
        throw new Error(`Instance with name '${request.instance_name}' already exists for this client`);
      }

      const instanceId = uuidv4();
      const now = new Date().toISOString();

      // Create instance record (will be populated when provisioning completes)
      this.db
        .prepare(
          `INSERT INTO client_n8n_instances (
            id, client_id, instance_name, api_url, api_key,
            vps_provider, vps_config, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          instanceId,
          request.client_id,
          request.instance_name,
          '', // Will be set during provisioning
          '', // Will be set during provisioning
          request.vps_provider,
          JSON.stringify(request.vps_config || {}),
          'provisioning',
          now
        );

      logger.info('Instance registered successfully:', { instanceId, instanceName: request.instance_name });

      // Create provisioning job
      const provisioningJob = await this.createProvisioningJob({
        client_id: request.client_id,
        instance_id: instanceId,
        job_type: 'new_instance',
        config: {
          instance_name: request.instance_name,
          vps_provider: request.vps_provider,
          vps_region: request.vps_config?.region,
          vps_size: request.vps_config?.size,
          domain: request.domain,
        },
      });

      const instance = this.getInstance(instanceId);

      return {
        instance,
        provisioning_job: provisioningJob,
        message: `Instance '${request.instance_name}' registered. Provisioning job started.`,
      };
    } catch (error: any) {
      logger.error('Failed to register instance:', error);
      throw new Error(`Failed to register instance: ${error.message}`);
    }
  }

  /**
   * Get instance by ID
   */
  getInstance(instanceId: string): ClientN8nInstance {
    const row = this.db.prepare('SELECT * FROM client_n8n_instances WHERE id = ?').get(instanceId) as any;

    if (!row) {
      throw new Error(`Instance not found: ${instanceId}`);
    }

    return this.mapRowToInstance(row);
  }

  /**
   * List instances for a client
   */
  listInstances(
    clientId: string,
    filters?: {
      status?: ClientN8nInstance['status'];
      health_status?: ClientN8nInstance['health_status'];
    }
  ): ClientN8nInstance[] {
    let query = 'SELECT * FROM client_n8n_instances WHERE client_id = ?';
    const params: any[] = [clientId];

    if (filters?.status) {
      query += ' AND status = ?';
      params.push(filters.status);
    }

    if (filters?.health_status) {
      query += ' AND health_status = ?';
      params.push(filters.health_status);
    }

    query += ' ORDER BY created_at DESC';

    const rows = this.db.prepare(query).all(...params) as any[];
    return rows.map((row) => this.mapRowToInstance(row));
  }

  /**
   * Update instance
   */
  async updateInstance(
    instanceId: string,
    updates: Partial<
      Pick<
        ClientN8nInstance,
        | 'api_url'
        | 'api_key'
        | 'webhook_base_url'
        | 'status'
        | 'health_status'
        | 'vps_ip_address'
        | 'vps_domain'
        | 'n8n_version'
      >
    >
  ): Promise<ClientN8nInstance> {
    try {
      logger.info('Updating instance:', { instanceId, updates });

      const sets: string[] = [];
      const params: any[] = [];

      if (updates.api_url) {
        sets.push('api_url = ?');
        params.push(updates.api_url);
      }

      if (updates.api_key) {
        sets.push('api_key = ?');
        params.push(updates.api_key);
      }

      if (updates.webhook_base_url !== undefined) {
        sets.push('webhook_base_url = ?');
        params.push(updates.webhook_base_url);
      }

      if (updates.status) {
        sets.push('status = ?');
        params.push(updates.status);

        if (updates.status === 'active') {
          sets.push('deployed_at = ?');
          params.push(new Date().toISOString());
        }
      }

      if (updates.health_status) {
        sets.push('health_status = ?, last_health_check = ?');
        params.push(updates.health_status, new Date().toISOString());
      }

      if (updates.vps_ip_address !== undefined) {
        sets.push('vps_ip_address = ?');
        params.push(updates.vps_ip_address);
      }

      if (updates.vps_domain !== undefined) {
        sets.push('vps_domain = ?');
        params.push(updates.vps_domain);
      }

      if (updates.n8n_version) {
        sets.push('n8n_version = ?');
        params.push(updates.n8n_version);
      }

      if (sets.length === 0) {
        return this.getInstance(instanceId);
      }

      params.push(instanceId);

      this.db.prepare(`UPDATE client_n8n_instances SET ${sets.join(', ')} WHERE id = ?`).run(...params);

      logger.info('Instance updated successfully:', { instanceId });

      return this.getInstance(instanceId);
    } catch (error: any) {
      logger.error('Failed to update instance:', error);
      throw new Error(`Failed to update instance: ${error.message}`);
    }
  }

  /**
   * Delete instance
   */
  async deleteInstance(instanceId: string): Promise<void> {
    try {
      logger.info('Deleting instance:', { instanceId });

      // Check if instance exists
      this.getInstance(instanceId);

      // Delete instance
      this.db.prepare('DELETE FROM client_n8n_instances WHERE id = ?').run(instanceId);

      logger.info('Instance deleted successfully:', { instanceId });
    } catch (error: any) {
      logger.error('Failed to delete instance:', error);
      throw new Error(`Failed to delete instance: ${error.message}`);
    }
  }

  /**
   * Update client activity timestamp
   */
  async updateClientActivity(clientId: string): Promise<void> {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE clients SET last_activity_at = ? WHERE id = ?').run(now, clientId);
  }

  /**
   * Increment client execution count
   */
  async incrementClientExecutions(clientId: string, count = 1): Promise<void> {
    this.db.prepare('UPDATE clients SET total_executions = total_executions + ? WHERE id = ?').run(count, clientId);
  }

  /**
   * Create provisioning job
   */
  private async createProvisioningJob(params: {
    client_id: string;
    instance_id?: string;
    job_type: ProvisioningJob['job_type'];
    config: any;
  }): Promise<ProvisioningJob> {
    const jobId = uuidv4();
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO provisioning_jobs (
          id, client_id, instance_id, job_type, status, config, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(jobId, params.client_id, params.instance_id || null, params.job_type, 'pending', JSON.stringify(params.config), now);

    return this.getProvisioningJob(jobId);
  }

  /**
   * Get provisioning job
   */
  getProvisioningJob(jobId: string): ProvisioningJob {
    const row = this.db.prepare('SELECT * FROM provisioning_jobs WHERE id = ?').get(jobId) as any;

    if (!row) {
      throw new Error(`Provisioning job not found: ${jobId}`);
    }

    return {
      id: row.id,
      client_id: row.client_id,
      instance_id: row.instance_id,
      job_type: row.job_type,
      status: row.status,
      progress: row.progress,
      config: JSON.parse(row.config),
      result: row.result ? JSON.parse(row.result) : undefined,
      error_message: row.error_message,
      created_at: new Date(row.created_at),
      started_at: row.started_at ? new Date(row.started_at) : undefined,
      completed_at: row.completed_at ? new Date(row.completed_at) : undefined,
      created_by: row.created_by,
    };
  }

  /**
   * Map database row to Client object
   */
  private mapRowToClient(row: any): Client {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      organization: row.organization,
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
      status: row.status,
      plan: row.plan,
      max_instances: row.max_instances,
      max_workflows: row.max_workflows,
      max_executions_per_month: row.max_executions_per_month,
      metadata: JSON.parse(row.metadata),
      preferences: JSON.parse(row.preferences),
      last_activity_at: row.last_activity_at ? new Date(row.last_activity_at) : undefined,
      total_executions: row.total_executions,
      total_workflows: row.total_workflows,
    };
  }

  /**
   * Map database row to ClientN8nInstance object
   */
  private mapRowToInstance(row: any): ClientN8nInstance {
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
