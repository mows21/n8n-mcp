# Multi-Tenant Claude Agent SDK n8n Management System

## Architecture Overview

A comprehensive Claude Agent SDK system for managing multiple n8n instances with automated client provisioning, workflow building, AI agent creation, and Claude skills/hooks/tools orchestration.

## Core Objectives

1. **Multi-Tenancy**: Manage multiple client n8n instances from a single control plane
2. **Token Optimization**: Minimize token usage while maximizing functionality
3. **Automated Provisioning**: Zero-to-production client setup automation
4. **Standardization**: Core templates that expand over time
5. **Claude Integration**: Deep integration with Claude skills, hooks, tools, and MCP

## System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Claude Agent SDK Control Plane               │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────┐ │
│  │ Client Manager   │  │ Workflow Builder │  │ Agent Builder│ │
│  │ - Registration   │  │ - Token Optimized│  │ - Skills     │ │
│  │ - Provisioning   │  │ - Templates      │  │ - Hooks      │ │
│  │ - Multi-Instance │  │ - Diff Updates   │  │ - Tools      │ │
│  └──────────────────┘  └──────────────────┘  └──────────────┘ │
│                                                                  │
│  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────┐ │
│  │ VPS Provisioner  │  │ Skill Builder    │  │ Orchestrator │ │
│  │ - Hostinger API  │  │ - MCP Skills     │  │ - Coordinator│ │
│  │ - Docker Setup   │  │ - Claude Hooks   │  │ - Scheduler  │ │
│  │ - n8n Deploy     │  │ - Custom Tools   │  │ - Monitor    │ │
│  └──────────────────┘  └──────────────────┘  └──────────────┘ │
│                                                                  │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │              Multi-Tenant Connection Pool                   │ │
│  │  - Client 1: n8n Instance A (API Key, URL, Config)        │ │
│  │  - Client 2: n8n Instance B (API Key, URL, Config)        │ │
│  │  - Client N: n8n Instance N (API Key, URL, Config)        │ │
│  └────────────────────────────────────────────────────────────┘ │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      Client n8n Instances                        │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐          ┌─────────────┐     │
│  │ Client 1    │  │ Client 2    │   ...    │ Client N    │     │
│  │ Hostinger   │  │ Hostinger   │          │ Hostinger   │     │
│  │ VPS         │  │ VPS         │          │ VPS         │     │
│  │             │  │             │          │             │     │
│  │ ┌─────────┐ │  │ ┌─────────┐ │          │ ┌─────────┐ │     │
│  │ │ n8n     │ │  │ │ n8n     │ │          │ │ n8n     │ │     │
│  │ │ Core    │ │  │ │ Core    │ │          │ │ Core    │ │     │
│  │ │ Setup   │ │  │ │ Setup   │ │          │ │ Setup   │ │     │
│  │ └─────────┘ │  │ └─────────┘ │          │ └─────────┘ │     │
│  └─────────────┘  └─────────────┘          └─────────────┘     │
└─────────────────────────────────────────────────────────────────┘
```

## Component Details

### 1. Client Management System

**Purpose**: Centralized management of multiple client n8n instances

**Features**:
- Client registration and metadata storage
- Multi-instance connection pooling
- Client-specific configuration management
- Access control and permissions
- Usage tracking and analytics

**Database Schema**:
```sql
CREATE TABLE clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  status TEXT CHECK(status IN ('provisioning', 'active', 'suspended', 'archived')),
  metadata JSON,
  UNIQUE(name)
);

CREATE TABLE client_n8n_instances (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  instance_name TEXT NOT NULL,
  api_url TEXT NOT NULL,
  api_key TEXT NOT NULL,
  vps_provider TEXT DEFAULT 'hostinger',
  vps_config JSON,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  status TEXT CHECK(status IN ('provisioning', 'active', 'suspended')),
  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  UNIQUE(client_id, instance_name)
);

CREATE TABLE client_templates (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  template_type TEXT NOT NULL, -- 'workflow', 'agent', 'skill'
  template_name TEXT NOT NULL,
  template_data JSON NOT NULL,
  version INTEGER DEFAULT 1,
  is_core BOOLEAN DEFAULT FALSE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

CREATE TABLE provisioning_logs (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  step TEXT NOT NULL,
  status TEXT CHECK(status IN ('pending', 'running', 'success', 'failed')),
  details JSON,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);
```

### 2. VPS Provisioning System

**Purpose**: Automated deployment of n8n instances on Hostinger VPS

**Workflow**:
1. Create VPS instance via Hostinger API
2. Configure Docker environment
3. Deploy n8n with Docker Compose
4. Configure SSL/domain
5. Generate API keys
6. Register instance in control plane

**Configuration Template**:
```yaml
# docker-compose.yml for client n8n instance
version: '3.8'
services:
  n8n:
    image: n8nio/n8n:latest
    restart: unless-stopped
    ports:
      - "5678:5678"
    environment:
      - N8N_BASIC_AUTH_ACTIVE=true
      - N8N_BASIC_AUTH_USER=${N8N_USER}
      - N8N_BASIC_AUTH_PASSWORD=${N8N_PASSWORD}
      - WEBHOOK_URL=${WEBHOOK_URL}
      - GENERIC_TIMEZONE=${TIMEZONE}
      - N8N_ENCRYPTION_KEY=${ENCRYPTION_KEY}
    volumes:
      - n8n_data:/home/node/.n8n
      - ./workflows:/home/node/workflows
      - ./credentials:/home/node/credentials

  postgres:
    image: postgres:15-alpine
    restart: unless-stopped
    environment:
      - POSTGRES_DB=n8n
      - POSTGRES_USER=${DB_USER}
      - POSTGRES_PASSWORD=${DB_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data

volumes:
  n8n_data:
  postgres_data:
```

### 3. Token-Optimized Workflow Builder

**Purpose**: Build workflows with minimal token usage

**Optimization Strategies**:

1. **Progressive Disclosure**:
   - Start with essentials only
   - Fetch details on demand
   - Cache frequently used nodes

2. **Smart Templates**:
   - Pre-configured node combinations
   - Common workflow patterns
   - Industry-specific templates

3. **Diff-Based Updates**:
   - Only send changes, not full workflows
   - 80-90% token savings
   - Transactional operations

4. **Compressed Representations**:
```typescript
// Instead of full node (100+ properties):
{
  "id": "abc123",
  "name": "HTTP Request",
  "type": "n8n-nodes-base.httpRequest",
  "typeVersion": 4.2,
  "position": [400, 300],
  "parameters": {...100 properties...}
}

// Use compact format:
{
  "n": "HTTP Request",
  "t": "httpRequest",
  "v": 4.2,
  "p": {"url": "{{api}}/users", "method": "GET"}
}
```

**Builder Interface**:
```typescript
interface WorkflowBuilder {
  // High-level workflow construction
  create(template: string): Workflow;
  addNode(essentials: NodeEssentials): void;
  connect(source: string, target: string): void;

  // Token-optimized operations
  getEssentials(nodeType: string): NodeEssentials;
  applyDiff(operations: DiffOperation[]): void;

  // Smart suggestions
  suggestNextNodes(currentNode: string): NodeSuggestion[];
  validateStructure(): ValidationResult;
}
```

### 4. AI Agent Builder

**Purpose**: Create AI agents with Claude skills, hooks, and tools integration

**Components**:

1. **Agent Templates**:
   - Customer support agent
   - Data processing agent
   - Automation orchestrator
   - Research assistant

2. **Skill Integration**:
   - MCP skill definitions
   - Claude skill wrappers
   - Custom tool creation

3. **Hook System**:
   - Pre-execution hooks
   - Post-execution hooks
   - Error handling hooks
   - Validation hooks

**Agent Configuration**:
```typescript
interface AgentConfig {
  name: string;
  type: 'support' | 'automation' | 'research' | 'custom';

  // Claude integration
  claudeSkills: SkillDefinition[];
  claudeHooks: HookDefinition[];
  mcpTools: MCPToolDefinition[];

  // n8n workflow
  workflows: {
    main: WorkflowTemplate;
    fallback?: WorkflowTemplate;
    error?: WorkflowTemplate;
  };

  // Agent behavior
  behavior: {
    temperature: number;
    maxTokens: number;
    systemPrompt: string;
    responseFormat: 'text' | 'json' | 'structured';
  };
}
```

### 5. Skill Builder System

**Purpose**: Create and manage custom Claude skills and MCP tools

**Features**:

1. **Skill Templates**:
   - n8n workflow triggers
   - Data transformation
   - API integrations
   - Database operations

2. **Automatic MCP Tool Generation**:
```typescript
class SkillBuilder {
  // Generate MCP tool from n8n workflow
  async generateMCPTool(workflow: Workflow): Promise<MCPToolDefinition> {
    return {
      name: this.sanitizeName(workflow.name),
      description: this.generateDescription(workflow),
      inputSchema: this.extractInputSchema(workflow),
      handler: async (params) => {
        return await this.triggerWorkflow(workflow.id, params);
      }
    };
  }

  // Create Claude skill from template
  createSkill(template: SkillTemplate): SkillDefinition {
    return {
      name: template.name,
      description: template.description,
      parameters: template.parameters,
      execute: this.buildExecutor(template)
    };
  }
}
```

3. **Skill Registry**:
```sql
CREATE TABLE skills (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT CHECK(type IN ('mcp_tool', 'claude_skill', 'claude_hook')),
  definition JSON NOT NULL,
  workflow_id TEXT,
  enabled BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);
```

### 6. Orchestrator System

**Purpose**: Coordinate skills, hooks, tools, and workflows across clients

**Capabilities**:

1. **Multi-Instance Coordination**:
   - Route requests to correct client instance
   - Load balancing across instances
   - Fallback handling

2. **Workflow Scheduling**:
   - Cron-based execution
   - Event-driven triggers
   - Inter-workflow dependencies

3. **Monitoring & Analytics**:
   - Execution tracking
   - Performance metrics
   - Error reporting
   - Token usage analytics

**Orchestrator Interface**:
```typescript
class Orchestrator {
  // Execute skill across appropriate instance
  async executeSkill(
    clientId: string,
    skillName: string,
    params: any
  ): Promise<any> {
    const instance = await this.getClientInstance(clientId);
    const skill = await this.getSkill(clientId, skillName);
    return await this.execute(instance, skill, params);
  }

  // Schedule workflow execution
  async scheduleWorkflow(
    clientId: string,
    workflowId: string,
    schedule: CronExpression | EventTrigger
  ): Promise<void> {
    // Register schedule
  }

  // Monitor execution
  async monitorExecution(
    executionId: string
  ): Promise<ExecutionStatus> {
    // Track execution
  }
}
```

## Core Client Setup Templates

### Template 1: Basic Client Setup

**Includes**:
- Welcome webhook workflow
- Error notification workflow
- Health check workflow
- Basic data transformation nodes

### Template 2: Customer Support Agent

**Includes**:
- Webhook trigger for incoming messages
- AI Agent node with Claude integration
- Knowledge base connector
- Response formatter
- Logging and analytics

### Template 3: Automation Hub

**Includes**:
- Schedule triggers
- API integration workflows
- Data sync workflows
- Notification workflows

## Token Optimization Strategies

### 1. Response Compression
```typescript
// Before: 15,000 tokens
{
  "workflow": {
    "id": "123",
    "name": "Customer Support",
    "nodes": [...50 nodes with full details...]
  }
}

// After: 1,500 tokens (90% reduction)
{
  "wf": {
    "id": "123",
    "n": "Customer Support",
    "nodes": [...50 nodes, essentials only...]
  }
}
```

### 2. Smart Caching
- Cache node essentials
- Cache workflow templates
- Cache skill definitions
- Use MCP resources for static data

### 3. Incremental Updates
- Use diff operations (v2.7.0)
- Only send changes
- Batch related operations
- Max 5 operations per request

### 4. Progressive Loading
```typescript
// Level 1: List (minimal tokens)
GET /workflows → [{id, name, status}]

// Level 2: Structure (medium tokens)
GET /workflows/{id}/structure → {nodes: [{name, type}], connections}

// Level 3: Full details (high tokens)
GET /workflows/{id} → {complete workflow with all parameters}
```

## Implementation Phases

### Phase 1: Foundation (Weeks 1-2)
- [ ] Multi-tenant database schema
- [ ] Client management service
- [ ] Connection pool manager
- [ ] Basic MCP tools for client management

### Phase 2: VPS Provisioning (Weeks 3-4)
- [ ] Hostinger API integration
- [ ] Docker deployment automation
- [ ] n8n setup scripts
- [ ] SSL/domain configuration

### Phase 3: Workflow Builder (Weeks 5-6)
- [ ] Token-optimized builder service
- [ ] Template system
- [ ] Diff-based operations
- [ ] Validation and testing

### Phase 4: Agent Builder (Weeks 7-8)
- [ ] Agent configuration system
- [ ] Claude skills integration
- [ ] Hook system implementation
- [ ] Pre-built agent templates

### Phase 5: Skill Builder (Weeks 9-10)
- [ ] MCP tool generator
- [ ] Skill registry
- [ ] Claude skill wrappers
- [ ] Custom tool creation UI

### Phase 6: Orchestrator (Weeks 11-12)
- [ ] Multi-instance coordination
- [ ] Workflow scheduling
- [ ] Monitoring & analytics
- [ ] Error handling & recovery

## Security Considerations

1. **API Key Management**:
   - Encrypted storage
   - Rotation policies
   - Least privilege access

2. **Multi-Tenancy Isolation**:
   - Client data separation
   - Resource quotas
   - Network isolation

3. **VPS Security**:
   - Firewall configuration
   - SSL/TLS enforcement
   - Regular security updates

## Performance Targets

- **Client Provisioning**: < 5 minutes from zero to running n8n
- **Workflow Creation**: < 2 seconds for standard templates
- **Diff Updates**: 80-90% token reduction vs full updates
- **API Response Time**: < 500ms for read operations
- **Concurrent Clients**: Support 100+ active clients

## Cost Optimization

1. **Token Usage**:
   - Target: 70% reduction through optimization
   - Monitor: Track tokens per operation
   - Optimize: Continuous improvement

2. **VPS Costs**:
   - Shared infrastructure where possible
   - Auto-scaling based on usage
   - Reserved instances for stable clients

3. **API Costs**:
   - Request batching
   - Response caching
   - Rate limiting

## Monitoring & Observability

```typescript
interface SystemMetrics {
  clients: {
    total: number;
    active: number;
    provisioning: number;
  };
  workflows: {
    totalExecutions: number;
    successRate: number;
    avgExecutionTime: number;
  };
  tokens: {
    totalUsed: number;
    avgPerRequest: number;
    optimizationRate: number;
  };
  performance: {
    avgResponseTime: number;
    errorRate: number;
    uptime: number;
  };
}
```

## Next Steps

1. Review and approve architecture
2. Set up development environment
3. Create Phase 1 implementation tasks
4. Begin client management system development
