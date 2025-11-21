/**
 * Multi-Tenant System Types
 * Type definitions for managing multiple client n8n instances
 */

// ============================================================================
// CLIENTS & INSTANCES
// ============================================================================

export interface Client {
  id: string;
  name: string;
  email?: string;
  organization?: string;
  created_at: Date;
  updated_at: Date;
  status: 'provisioning' | 'active' | 'suspended' | 'archived';

  // Configuration
  plan: 'basic' | 'professional' | 'enterprise';
  max_instances: number;
  max_workflows: number;
  max_executions_per_month: number;

  // Metadata
  metadata: ClientMetadata;
  preferences: ClientPreferences;

  // Tracking
  last_activity_at?: Date;
  total_executions: number;
  total_workflows: number;
}

export interface ClientMetadata {
  industry?: string;
  company_size?: string;
  use_cases?: string[];
  custom_fields?: Record<string, any>;
}

export interface ClientPreferences {
  notifications?: {
    email?: boolean;
    webhook?: boolean;
    slack?: boolean;
  };
  ui_settings?: {
    theme?: 'light' | 'dark';
    timezone?: string;
  };
  workflow_defaults?: {
    timezone?: string;
    error_workflow?: string;
  };
}

export interface ClientN8nInstance {
  id: string;
  client_id: string;
  instance_name: string;

  // n8n Connection
  api_url: string;
  api_key: string;
  webhook_base_url?: string;

  // VPS Configuration
  vps_provider: 'hostinger' | 'digitalocean' | 'aws' | 'custom';
  vps_instance_id?: string;
  vps_ip_address?: string;
  vps_domain?: string;
  vps_config: VPSConfig;

  // Status
  status: 'provisioning' | 'active' | 'maintenance' | 'suspended' | 'failed';
  health_status: 'healthy' | 'degraded' | 'unhealthy' | 'unknown';
  last_health_check?: Date;

  // Timestamps
  created_at: Date;
  deployed_at?: Date;

  // Metadata
  n8n_version?: string;
  features: string[];
}

export interface VPSConfig {
  region?: string;
  size?: string;
  vcpus?: number;
  memory_mb?: number;
  disk_gb?: number;
  ipv4?: string;
  ipv6?: string;
  custom?: Record<string, any>;
}

// ============================================================================
// WORKFLOWS & TEMPLATES
// ============================================================================

export interface WorkflowTemplate {
  id: string;
  name: string;
  category: 'core' | 'automation' | 'ai_agent' | 'integration';
  description?: string;

  // Template data
  template_data: WorkflowTemplateData;
  version: string;

  // Requirements
  required_nodes: string[];
  required_credentials: string[];

  // Metadata
  is_core: boolean;
  is_public: boolean;
  tags: string[];

  // Usage tracking
  deployment_count: number;
  last_deployed_at?: Date;

  // Timestamps
  created_at: Date;
  updated_at: Date;
  created_by?: string;
}

export interface WorkflowTemplateData {
  nodes: any[]; // Compressed node definitions
  connections: any;
  settings?: any;
  static_data?: any;
}

export interface ClientWorkflow {
  id: string;
  client_id: string;
  instance_id: string;
  workflow_id: string; // n8n workflow ID

  // Template tracking
  template_id?: string;
  template_version?: string;

  // Workflow info
  workflow_name: string;
  workflow_type: 'template' | 'custom' | 'agent';

  // Status
  status: 'active' | 'inactive' | 'error' | 'archived';

  // Execution stats
  total_executions: number;
  successful_executions: number;
  failed_executions: number;
  last_execution_at?: Date;

  // Timestamps
  deployed_at: Date;
  updated_at: Date;
}

// ============================================================================
// SKILLS, HOOKS & TOOLS
// ============================================================================

export interface Skill {
  id: string;
  client_id: string;
  name: string;

  // Type
  skill_type: 'mcp_tool' | 'claude_skill' | 'claude_hook' | 'custom';

  // Definition
  definition: MCPToolDefinition | ClaudeSkillDefinition | HookDefinition;

  // Integration
  workflow_id?: string;
  instance_id?: string;

  // Configuration
  enabled: boolean;
  auto_register: boolean;

  // Metadata
  description?: string;
  version: string;
  tags: string[];

  // Usage tracking
  invocation_count: number;
  last_invoked_at?: Date;
  avg_execution_time_ms?: number;

  // Timestamps
  created_at: Date;
  updated_at: Date;
}

export interface MCPToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, any>;
    required?: string[];
  };
  outputSchema?: {
    type: 'object';
    properties: Record<string, any>;
  };
  handler?: {
    type: 'workflow' | 'webhook' | 'function';
    config: any;
  };
}

export interface ClaudeSkillDefinition {
  name: string;
  description: string;
  parameters: Array<{
    name: string;
    type: string;
    description: string;
    required?: boolean;
  }>;
  executor: {
    type: 'workflow' | 'webhook' | 'code';
    config: any;
  };
}

export interface HookDefinition {
  name: string;
  type: 'pre_execution' | 'post_execution' | 'validation' | 'error' | 'success';
  trigger: string;
  handler: {
    type: 'workflow' | 'function' | 'webhook';
    config: any;
  };
}

export interface Hook {
  id: string;
  client_id: string;
  name: string;

  // Hook configuration
  hook_type: 'pre_execution' | 'post_execution' | 'validation' | 'error' | 'success';
  trigger_event: string;

  // Target
  scope: 'global' | 'workflow' | 'node';
  target_workflow_id?: string;
  target_node_type?: string;

  // Handler
  handler_type: 'workflow' | 'function' | 'webhook';
  handler_config: any;

  // Execution
  enabled: boolean;
  priority: number;
  timeout_ms: number;

  // Timestamps
  created_at: Date;
  updated_at: Date;
}

// ============================================================================
// PROVISIONING & DEPLOYMENT
// ============================================================================

export interface ProvisioningJob {
  id: string;
  client_id: string;
  instance_id?: string;

  // Job type
  job_type: 'new_client' | 'new_instance' | 'deploy_template' | 'deploy_workflow' | 'update_instance';

  // Status
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number; // 0-100

  // Configuration
  config: ProvisioningConfig;

  // Results
  result?: any;
  error_message?: string;

  // Timestamps
  created_at: Date;
  started_at?: Date;
  completed_at?: Date;

  // Metadata
  created_by?: string;
}

export interface ProvisioningConfig {
  // For new_client
  client_name?: string;
  client_email?: string;
  plan?: 'basic' | 'professional' | 'enterprise';

  // For new_instance
  instance_name?: string;
  vps_provider?: 'hostinger' | 'digitalocean' | 'aws';
  vps_region?: string;
  vps_size?: string;
  domain?: string;

  // For deploy_template
  template_id?: string;
  template_params?: Record<string, any>;

  // For deploy_workflow
  workflow_data?: any;

  // Custom options
  custom?: Record<string, any>;
}

export interface ProvisioningStep {
  id: string;
  job_id: string;
  step_number: number;
  step_name: string;

  // Status
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';

  // Details
  details?: any;
  error_message?: string;

  // Timestamps
  started_at?: Date;
  completed_at?: Date;
  duration_ms?: number;
}

// ============================================================================
// EXECUTION TRACKING & ANALYTICS
// ============================================================================

export interface ExecutionLog {
  id: string;
  client_id: string;
  instance_id: string;
  workflow_id: string;
  execution_id: string;

  // Execution details
  status: 'success' | 'error' | 'waiting' | 'cancelled';
  started_at: Date;
  finished_at?: Date;
  duration_ms?: number;

  // Metrics
  nodes_executed?: number;
  tokens_used?: number;
  api_calls_made?: number;

  // Error tracking
  error_message?: string;
  error_node?: string;

  // Timestamp
  created_at: Date;
}

export interface TokenUsage {
  id: string;
  client_id: string;

  // Context
  operation_type: string;
  operation_id?: string;

  // Usage
  tokens_input: number;
  tokens_output: number;
  tokens_total: number;

  // Cost
  cost_usd?: number;

  // Optimization
  optimized: boolean;
  optimization_rate?: number; // Percentage saved

  // Timestamp
  created_at: Date;
}

export interface DailyMetrics {
  id: string;
  client_id: string;
  instance_id?: string;
  metric_date: Date;

  // Execution metrics
  total_executions: number;
  successful_executions: number;
  failed_executions: number;
  avg_execution_time_ms?: number;

  // Token metrics
  total_tokens_used: number;
  total_cost_usd?: number;
  optimization_rate?: number;

  // Workflow metrics
  active_workflows: number;
  workflows_created: number;
  workflows_updated: number;

  // Skill metrics
  skills_invoked: number;
  avg_skill_response_time_ms?: number;

  // Timestamps
  created_at: Date;
  updated_at: Date;
}

// ============================================================================
// API REQUEST/RESPONSE TYPES
// ============================================================================

export interface CreateClientRequest {
  name: string;
  email?: string;
  organization?: string;
  plan?: 'basic' | 'professional' | 'enterprise';
  metadata?: ClientMetadata;
  preferences?: ClientPreferences;

  // Auto-provision instance
  provision_instance?: boolean;
  instance_config?: {
    instance_name?: string;
    vps_provider?: 'hostinger' | 'digitalocean' | 'aws';
    vps_region?: string;
    domain?: string;
  };

  // Deploy core templates
  deploy_core_templates?: boolean;
}

export interface CreateClientResponse {
  client: Client;
  provisioning_job?: ProvisioningJob;
  message: string;
}

export interface CreateInstanceRequest {
  client_id: string;
  instance_name: string;
  vps_provider: 'hostinger' | 'digitalocean' | 'aws' | 'custom';
  vps_config?: VPSConfig;
  domain?: string;
  deploy_core_workflows?: boolean;
}

export interface CreateInstanceResponse {
  instance: ClientN8nInstance;
  provisioning_job: ProvisioningJob;
  message: string;
}

export interface DeployWorkflowRequest {
  client_id: string;
  instance_id: string;
  template_id?: string; // If deploying from template
  workflow_data?: any; // If deploying custom workflow
  params?: Record<string, any>; // Template parameters
}

export interface DeployWorkflowResponse {
  workflow: ClientWorkflow;
  n8n_workflow_id: string;
  message: string;
}

export interface CreateSkillRequest {
  client_id: string;
  name: string;
  skill_type: 'mcp_tool' | 'claude_skill' | 'claude_hook' | 'custom';
  definition: MCPToolDefinition | ClaudeSkillDefinition | HookDefinition;
  workflow_id?: string;
  instance_id?: string;
  enabled?: boolean;
  auto_register?: boolean;
  description?: string;
  tags?: string[];
}

export interface CreateSkillResponse {
  skill: Skill;
  message: string;
}

export interface HealthCheckResponse {
  overall_status: 'healthy' | 'degraded' | 'unhealthy';
  total_clients: number;
  active_clients: number;
  total_instances: number;
  healthy_instances: number;
  instances: Array<{
    instance_id: string;
    instance_name: string;
    client_name: string;
    health_status: string;
    last_check: Date;
  }>;
}

export interface ClientMetricsResponse {
  client_id: string;
  client_name: string;
  period: string; // e.g., "last_30_days"

  // Execution metrics
  executions: {
    total: number;
    successful: number;
    failed: number;
    avg_duration_ms: number;
  };

  // Token metrics
  tokens: {
    total_used: number;
    total_cost_usd: number;
    avg_per_operation: number;
    optimization_rate: number;
  };

  // Workflow metrics
  workflows: {
    total: number;
    active: number;
    inactive: number;
  };

  // Skill metrics
  skills: {
    total: number;
    enabled: number;
    total_invocations: number;
    avg_response_time_ms: number;
  };
}

// ============================================================================
// BUILDER INTERFACES
// ============================================================================

export interface TokenOptimizedWorkflowBuilder {
  // Build from template
  fromTemplate(templateId: string, params?: Record<string, any>): Promise<any>;

  // Build incrementally
  addNode(nodeEssentials: NodeEssentials): void;
  connectNodes(source: string, target: string, config?: ConnectionConfig): void;
  updateNode(nodeName: string, changes: Record<string, any>): void;
  removeNode(nodeName: string): void;

  // Validate
  validate(): Promise<ValidationResult>;

  // Deploy
  deploy(instanceId: string): Promise<DeployWorkflowResponse>;

  // Get current state
  getWorkflow(): any;
  getTokenEstimate(): number;
}

export interface NodeEssentials {
  name: string;
  type: string;
  typeVersion: number;
  parameters: Record<string, any>;
  position?: [number, number];
  credentials?: Record<string, any>;
}

export interface ConnectionConfig {
  sourceOutput?: string;
  targetInput?: string;
  sourceIndex?: number;
  targetIndex?: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: Array<{
    type: string;
    message: string;
    node?: string;
    field?: string;
  }>;
  warnings: Array<{
    type: string;
    message: string;
    node?: string;
  }>;
  suggestions?: string[];
}

export interface AgentBuilder {
  // Create agent
  create(config: AgentBuilderConfig): Promise<Skill>;

  // Add skills
  addSkill(skillDefinition: ClaudeSkillDefinition): void;
  addHook(hookDefinition: HookDefinition): void;
  addTool(toolDefinition: MCPToolDefinition): void;

  // Configure behavior
  setBehavior(behavior: AgentBehavior): void;

  // Build workflows
  buildMainWorkflow(): Promise<any>;
  buildErrorWorkflow(): Promise<any>;

  // Deploy
  deploy(instanceId: string): Promise<{
    agent: Skill;
    workflows: ClientWorkflow[];
  }>;
}

export interface AgentBuilderConfig {
  name: string;
  type: 'support' | 'automation' | 'research' | 'custom';
  description: string;
  skills?: ClaudeSkillDefinition[];
  hooks?: HookDefinition[];
  tools?: MCPToolDefinition[];
  behavior?: AgentBehavior;
}

export interface AgentBehavior {
  temperature?: number;
  maxTokens?: number;
  systemPrompt: string;
  responseFormat?: 'text' | 'json' | 'structured';
  fallbackStrategy?: 'retry' | 'default' | 'error';
  maxRetries?: number;
}

// ============================================================================
// ORCHESTRATOR INTERFACES
// ============================================================================

export interface OrchestratorConfig {
  // Routing
  defaultRoutingStrategy?: 'round-robin' | 'least-loaded' | 'sticky';

  // Monitoring
  healthCheckIntervalMs?: number;
  metricsCollectionIntervalMs?: number;

  // Limits
  maxConcurrentExecutions?: number;
  maxQueuedExecutions?: number;

  // Timeouts
  defaultExecutionTimeoutMs?: number;
  defaultSkillTimeoutMs?: number;
}

export interface ExecutionRequest {
  client_id: string;
  instance_id?: string; // If not provided, orchestrator chooses
  execution_type: 'workflow' | 'skill' | 'webhook';

  // For workflow execution
  workflow_id?: string;
  workflow_data?: any;

  // For skill execution
  skill_name?: string;
  skill_params?: any;

  // For webhook execution
  webhook_url?: string;
  webhook_data?: any;

  // Options
  wait_for_result?: boolean;
  timeout_ms?: number;
  priority?: number;
}

export interface ExecutionResponse {
  execution_id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  result?: any;
  error?: string;
  started_at?: Date;
  completed_at?: Date;
  duration_ms?: number;
}

export interface OrchestratorStatus {
  status: 'running' | 'degraded' | 'stopped';
  uptime_ms: number;
  active_executions: number;
  queued_executions: number;
  total_executions: number;
  success_rate: number;
  avg_execution_time_ms: number;
}
