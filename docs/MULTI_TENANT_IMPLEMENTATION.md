# Multi-Tenant Implementation Guide

## Overview

This guide covers implementing the multi-tenant Claude Agent SDK n8n management system. The system allows you to manage multiple client n8n instances from a single control plane with automated provisioning, token-optimized operations, and comprehensive orchestration.

## What's Been Built (Phase 1 - Foundation)

### ✅ Completed Components

1. **Architecture Documentation** (`docs/MULTI_TENANT_ARCHITECTURE.md`)
   - Complete system design
   - Component breakdown
   - Token optimization strategies
   - Implementation phases

2. **Database Schema** (`src/database/schema-multi-tenant.sql`)
   - Multi-tenant tables (clients, instances, workflows)
   - Skills and hooks registry
   - Provisioning job tracking
   - Execution logs and analytics
   - Token usage tracking
   - Views for common queries

3. **TypeScript Types** (`src/types/multi-tenant.ts`)
   - All domain models
   - Request/response interfaces
   - Builder interfaces
   - Orchestrator types

4. **Client Management Service** (`src/services/client-manager.ts`)
   - Create/read/update/delete clients
   - Instance registration
   - Provisioning job management
   - Usage tracking

5. **Connection Pool Manager** (`src/services/connection-pool-manager.ts`)
   - Multi-instance connection pooling
   - Load balancing (round-robin, least-loaded)
   - Health checking
   - Automatic cleanup
   - Usage statistics

## Next Steps

### Phase 2: VPS Provisioning (Immediate Next)

Create Hostinger integration for automated VPS provisioning:

```typescript
// src/services/vps-provisioner.ts

export class VPSProvisioner {
  // 1. Create VPS via Hostinger API
  async createVPS(config: VPSConfig): Promise<VPSInstance>;

  // 2. Configure Docker environment
  async setupDocker(vpsInstance: VPSInstance): Promise<void>;

  // 3. Deploy n8n
  async deployN8n(vpsInstance: VPSInstance, config: N8nDeployConfig): Promise<{
    apiUrl: string;
    apiKey: string;
  }>;

  // 4. Configure SSL/domain
  async configureDomain(vpsInstance: VPSInstance, domain: string): Promise<void>;
}
```

**Implementation Steps**:
1. Create Hostinger API client
2. Implement VPS creation flow
3. Create Docker setup scripts
4. Implement n8n deployment automation
5. Add SSL/domain configuration
6. Integrate with provisioning jobs system

### Phase 3: Token-Optimized Workflow Builder

Build the workflow builder with aggressive token optimization:

```typescript
// src/services/workflow-builder.ts

export class TokenOptimizedWorkflowBuilder {
  // Use essentials-only approach
  async buildFromTemplate(templateId: string): Promise<CompactWorkflow>;

  // Diff-based operations
  async applyChanges(operations: DiffOperation[]): Promise<UpdateResult>;

  // Compressed representation
  async getCompactRepresentation(): Promise<CompactWorkflow>;

  // Token estimation
  estimateTokens(): number;
}
```

**Token Optimization Techniques**:
1. Use `get_node_essentials` instead of full node info
2. Diff-based updates (already have `WorkflowDiffEngine`)
3. Compressed field names
4. Progressive loading
5. Response caching

### Phase 4: AI Agent Builder

Create agent builder with Claude skills integration:

```typescript
// src/services/agent-builder.ts

export class AgentBuilder {
  // Create AI agent from template
  async createAgent(config: AgentBuilderConfig): Promise<Agent>;

  // Add skills
  async addSkill(skillDef: ClaudeSkillDefinition): Promise<void>;

  // Add hooks
  async addHook(hookDef: HookDefinition): Promise<void>;

  // Build workflows
  async buildAgentWorkflows(): Promise<{
    main: Workflow;
    error?: Workflow;
    fallback?: Workflow;
  }>;

  // Deploy to n8n
  async deploy(instanceId: string): Promise<DeployedAgent>;
}
```

### Phase 5: Skill Builder & Registry

MCP tool generation and skill management:

```typescript
// src/services/skill-builder.ts

export class SkillBuilder {
  // Generate MCP tool from n8n workflow
  async generateMCPTool(workflow: Workflow): Promise<MCPToolDefinition>;

  // Create Claude skill
  async createClaudeSkill(template: SkillTemplate): Promise<SkillDefinition>;

  // Register skill
  async registerSkill(clientId: string, skill: Skill): Promise<void>;

  // Auto-generate from workflow webhook
  async autoGenerateFromWebhook(webhookUrl: string): Promise<MCPToolDefinition>;
}
```

### Phase 6: Orchestrator

Coordinate all operations across multiple instances:

```typescript
// src/services/orchestrator.ts

export class Orchestrator {
  // Route execution to appropriate instance
  async executeWorkflow(request: ExecutionRequest): Promise<ExecutionResponse>;

  // Execute skill
  async executeSkill(clientId: string, skillName: string, params: any): Promise<any>;

  // Schedule workflows
  async scheduleWorkflow(schedule: WorkflowSchedule): Promise<void>;

  // Monitor executions
  async monitorExecutions(): Promise<OrchestratorStatus>;
}
```

## Integration with Existing Code

### Using Existing Components

The multi-tenant system builds on existing n8n-mcp infrastructure:

1. **n8n API Client** (`src/services/n8n-api-client.ts`)
   - Already supports all n8n operations
   - Connection pool manager wraps this for multi-instance

2. **Workflow Diff Engine** (`src/services/workflow-diff-engine.ts`)
   - Already implements token-optimized diff updates
   - Use directly in workflow builder

3. **Workflow Validator** (`src/services/workflow-validator.ts`)
   - Already validates workflows
   - Integrate into workflow builder

4. **Node Essentials** (`src/services/property-filter.ts`)
   - Already provides token-optimized node info
   - Use in workflow builder

### MCP Tool Integration

Add multi-tenant tools to MCP server:

```typescript
// src/mcp/tools-multi-tenant.ts

export const multiTenantTools: ToolDefinition[] = [
  {
    name: 'mt_create_client',
    description: 'Create a new multi-tenant client with optional auto-provisioning',
    inputSchema: { /* ... */ },
  },
  {
    name: 'mt_list_clients',
    description: 'List all clients with filtering',
    inputSchema: { /* ... */ },
  },
  {
    name: 'mt_create_instance',
    description: 'Create and provision new n8n instance for client',
    inputSchema: { /* ... */ },
  },
  {
    name: 'mt_build_workflow',
    description: 'Build workflow using token-optimized builder',
    inputSchema: { /* ... */ },
  },
  {
    name: 'mt_create_agent',
    description: 'Create AI agent with skills and hooks',
    inputSchema: { /* ... */ },
  },
  {
    name: 'mt_create_skill',
    description: 'Create MCP tool or Claude skill',
    inputSchema: { /* ... */ },
  },
  {
    name: 'mt_execute_workflow',
    description: 'Execute workflow via orchestrator',
    inputSchema: { /* ... */ },
  },
  {
    name: 'mt_get_metrics',
    description: 'Get client metrics and analytics',
    inputSchema: { /* ... */ },
  },
];
```

## Environment Configuration

Add to `.env`:

```bash
# Multi-Tenant Configuration
MT_ENABLED=true
MT_DATABASE_PATH=./data/multi-tenant.db

# VPS Provider Configuration
HOSTINGER_API_KEY=your-hostinger-api-key
HOSTINGER_API_URL=https://api.hostinger.com/v1
DEFAULT_VPS_REGION=us-east
DEFAULT_VPS_SIZE=medium

# Provisioning Configuration
MAX_CONCURRENT_PROVISIONS=3
DEFAULT_N8N_VERSION=latest

# Token Optimization
TOKEN_OPTIMIZATION_ENABLED=true
TOKEN_COMPRESSION_TARGET=0.7  # 70% reduction target

# Monitoring
HEALTH_CHECK_INTERVAL_MINUTES=5
METRICS_RETENTION_DAYS=90
```

## Usage Examples

### Example 1: Create Client with Auto-Provisioning

```bash
# Via MCP tool
mt_create_client({
  "name": "Acme Corp",
  "email": "admin@acme.com",
  "plan": "professional",
  "provision_instance": true,
  "instance_config": {
    "instance_name": "production",
    "vps_provider": "hostinger",
    "vps_region": "us-east",
    "domain": "acme-n8n.example.com"
  },
  "deploy_core_templates": true
})

# Response:
{
  "client": {
    "id": "client-123",
    "name": "Acme Corp",
    "status": "provisioning"
  },
  "provisioning_job": {
    "id": "job-456",
    "status": "pending",
    "progress": 0
  }
}
```

### Example 2: Build Token-Optimized Workflow

```bash
# Using workflow builder
mt_build_workflow({
  "client_id": "client-123",
  "instance_id": "instance-456",
  "template_id": "customer-support-agent",
  "params": {
    "webhook_path": "/support",
    "ai_model": "claude-sonnet-4-5",
    "knowledge_base_url": "https://docs.acme.com"
  }
})

# Uses:
# - get_node_essentials for node config (95% token reduction)
# - Diff operations for deployment
# - Template parameterization
```

### Example 3: Create AI Agent with Skills

```bash
mt_create_agent({
  "client_id": "client-123",
  "name": "Customer Support Agent",
  "type": "support",
  "skills": [
    {
      "name": "lookup_customer",
      "workflow_id": "wf-customer-lookup"
    },
    {
      "name": "create_ticket",
      "workflow_id": "wf-create-ticket"
    }
  ],
  "hooks": [
    {
      "type": "pre_execution",
      "handler": "validate_customer_id"
    }
  ]
})
```

## Testing

### Unit Tests

```typescript
// tests/services/client-manager.test.ts
describe('ClientManager', () => {
  it('should create client with provisioning', async () => {
    const manager = new ClientManager(db);
    const result = await manager.createClient({
      name: 'Test Client',
      provision_instance: true,
    });
    expect(result.client.status).toBe('provisioning');
    expect(result.provisioning_job).toBeDefined();
  });
});

// tests/services/connection-pool.test.ts
describe('ConnectionPoolManager', () => {
  it('should load balance across instances', async () => {
    const pool = new ConnectionPoolManager(db);
    const { instanceId } = await pool.getConnectionByClientId('client-1', 'least-loaded');
    expect(instanceId).toBeDefined();
  });
});
```

### Integration Tests

```bash
# Test client provisioning flow
npm run test:provisioning

# Test workflow building
npm run test:workflow-builder

# Test agent creation
npm run test:agent-builder

# Test orchestrator
npm run test:orchestrator
```

## Performance Targets

Based on architecture document:

1. **Client Provisioning**: < 5 minutes (zero to running n8n)
2. **Workflow Creation**: < 2 seconds (from templates)
3. **Token Reduction**: 70-80% vs naive approach
4. **API Response**: < 500ms (read operations)
5. **Concurrent Clients**: 100+ active clients

## Monitoring & Observability

### Metrics to Track

```typescript
interface SystemHealth {
  clients: {
    total: number;
    active: number;
    provisioning: number;
  };
  instances: {
    total: number;
    healthy: number;
    degraded: number;
    unhealthy: number;
  };
  workflows: {
    total_executions: number;
    success_rate: number;
    avg_duration_ms: number;
  };
  tokens: {
    total_used: number;
    avg_per_operation: number;
    optimization_rate: number;
  };
  pool: {
    active_connections: number;
    total_requests: number;
    health_check_failures: number;
  };
}
```

### Dashboards

Create monitoring dashboards for:
1. Client health overview
2. Instance status
3. Execution metrics
4. Token usage and optimization
5. Cost tracking

## Security Considerations

1. **API Key Encryption**
   - Encrypt n8n API keys in database
   - Use key rotation policies

2. **Multi-Tenancy Isolation**
   - Client data separation enforced at database level
   - Connection pool prevents cross-client access

3. **VPS Security**
   - Firewall rules
   - SSL/TLS enforcement
   - Regular security updates

## Cost Optimization

1. **Token Usage**
   - Monitor token consumption per client
   - Identify optimization opportunities
   - Auto-suggest improvements

2. **VPS Costs**
   - Right-size instances based on usage
   - Auto-scaling policies
   - Reserved instances for stable clients

## Deployment

### Local Development

```bash
# Initialize multi-tenant database
npm run build
node dist/scripts/init-multi-tenant-db.js

# Start with multi-tenant enabled
MT_ENABLED=true npm run dev
```

### Production Deployment

```bash
# Docker with multi-tenant support
docker-compose -f docker-compose.multi-tenant.yml up -d

# Or with environment variables
MT_ENABLED=true \
MT_DATABASE_PATH=/data/multi-tenant.db \
HOSTINGER_API_KEY=xxx \
npm start
```

## Roadmap

- **Week 1-2**: VPS provisioning system
- **Week 3-4**: Workflow builder integration
- **Week 5-6**: AI agent builder
- **Week 7-8**: Skill builder and registry
- **Week 9-10**: Orchestrator implementation
- **Week 11-12**: Testing, optimization, and documentation

## Support & Contribution

For questions or contributions related to the multi-tenant system:

1. Review the architecture document
2. Check existing implementations
3. Follow the coding standards
4. Add comprehensive tests
5. Update documentation

## Summary

The foundation for the multi-tenant system is complete. Next steps:

1. ✅ Architecture designed
2. ✅ Database schema created
3. ✅ Core types defined
4. ✅ Client management implemented
5. ✅ Connection pooling implemented
6. ⏳ VPS provisioning (next)
7. ⏳ Workflow builder (next)
8. ⏳ Agent builder
9. ⏳ Skill builder
10. ⏳ Orchestrator

The system is designed for **token maximization** through:
- Progressive disclosure
- Diff-based updates
- Compressed representations
- Smart caching
- Batch operations

All ready for Hostinger VPS integration and client provisioning automation!
