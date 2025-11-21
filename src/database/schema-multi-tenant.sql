-- Multi-Tenant n8n Management Database Schema
-- Version: 1.0.0
-- Purpose: Manage multiple client n8n instances with skills, workflows, and provisioning

-- ============================================================================
-- CLIENTS & INSTANCES
-- ============================================================================

-- Clients table - Top level tenant/organization
CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  email TEXT,
  organization TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  status TEXT CHECK(status IN ('provisioning', 'active', 'suspended', 'archived')) DEFAULT 'active',

  -- Configuration
  plan TEXT DEFAULT 'basic', -- basic, professional, enterprise
  max_instances INTEGER DEFAULT 1,
  max_workflows INTEGER DEFAULT 10,
  max_executions_per_month INTEGER DEFAULT 1000,

  -- Metadata (JSON)
  metadata TEXT DEFAULT '{}', -- JSON: {industry, size, custom_fields, etc}
  preferences TEXT DEFAULT '{}', -- JSON: {notifications, ui_settings, etc}

  -- Tracking
  last_activity_at DATETIME,
  total_executions INTEGER DEFAULT 0,
  total_workflows INTEGER DEFAULT 0,

  CHECK (json_valid(metadata)),
  CHECK (json_valid(preferences))
);

-- Client n8n instances
CREATE TABLE IF NOT EXISTS client_n8n_instances (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  instance_name TEXT NOT NULL,

  -- n8n Connection
  api_url TEXT NOT NULL,
  api_key TEXT NOT NULL, -- Encrypted
  webhook_base_url TEXT,

  -- VPS Configuration
  vps_provider TEXT DEFAULT 'hostinger',
  vps_instance_id TEXT, -- Provider's instance ID
  vps_ip_address TEXT,
  vps_domain TEXT,
  vps_config TEXT DEFAULT '{}', -- JSON: {region, size, specs}

  -- Status
  status TEXT CHECK(status IN ('provisioning', 'active', 'maintenance', 'suspended', 'failed')) DEFAULT 'provisioning',
  health_status TEXT CHECK(health_status IN ('healthy', 'degraded', 'unhealthy', 'unknown')) DEFAULT 'unknown',
  last_health_check DATETIME,

  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  deployed_at DATETIME,

  -- Metadata
  n8n_version TEXT,
  features TEXT DEFAULT '[]', -- JSON array: ['webhooks', 'ai_tools', etc]

  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  UNIQUE(client_id, instance_name),
  CHECK (json_valid(vps_config)),
  CHECK (json_valid(features))
);

-- Create index for fast client instance lookups
CREATE INDEX IF NOT EXISTS idx_instances_client ON client_n8n_instances(client_id);
CREATE INDEX IF NOT EXISTS idx_instances_status ON client_n8n_instances(status);

-- ============================================================================
-- WORKFLOWS & TEMPLATES
-- ============================================================================

-- Workflow templates (reusable across clients)
CREATE TABLE IF NOT EXISTS workflow_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL, -- 'core', 'automation', 'ai_agent', 'integration'
  description TEXT,

  -- Template data
  template_data TEXT NOT NULL, -- JSON: compressed workflow definition
  version TEXT DEFAULT '1.0.0',

  -- Requirements
  required_nodes TEXT DEFAULT '[]', -- JSON array: ['httpRequest', 'openai', etc]
  required_credentials TEXT DEFAULT '[]', -- JSON array: ['httpRequestAuth', etc]

  -- Metadata
  is_core BOOLEAN DEFAULT FALSE, -- Core templates deployed to all new clients
  is_public BOOLEAN DEFAULT FALSE,
  tags TEXT DEFAULT '[]', -- JSON array: ['customer-support', 'automation']

  -- Usage tracking
  deployment_count INTEGER DEFAULT 0,
  last_deployed_at DATETIME,

  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,

  created_by TEXT, -- User or system

  CHECK (json_valid(template_data)),
  CHECK (json_valid(required_nodes)),
  CHECK (json_valid(required_credentials)),
  CHECK (json_valid(tags))
);

-- Create index for template lookups
CREATE INDEX IF NOT EXISTS idx_templates_category ON workflow_templates(category);
CREATE INDEX IF NOT EXISTS idx_templates_core ON workflow_templates(is_core);

-- Client-specific workflow deployments
CREATE TABLE IF NOT EXISTS client_workflows (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  instance_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL, -- n8n workflow ID

  -- Template tracking
  template_id TEXT, -- NULL if custom workflow
  template_version TEXT,

  -- Workflow info
  workflow_name TEXT NOT NULL,
  workflow_type TEXT, -- 'template', 'custom', 'agent'

  -- Status
  status TEXT CHECK(status IN ('active', 'inactive', 'error', 'archived')) DEFAULT 'inactive',

  -- Execution stats
  total_executions INTEGER DEFAULT 0,
  successful_executions INTEGER DEFAULT 0,
  failed_executions INTEGER DEFAULT 0,
  last_execution_at DATETIME,

  -- Timestamps
  deployed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  FOREIGN KEY (instance_id) REFERENCES client_n8n_instances(id) ON DELETE CASCADE,
  FOREIGN KEY (template_id) REFERENCES workflow_templates(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_client_workflows_client ON client_workflows(client_id);
CREATE INDEX IF NOT EXISTS idx_client_workflows_instance ON client_workflows(instance_id);
CREATE INDEX IF NOT EXISTS idx_client_workflows_template ON client_workflows(template_id);

-- ============================================================================
-- SKILLS, HOOKS & TOOLS
-- ============================================================================

-- Skills registry (MCP tools, Claude skills, custom hooks)
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  name TEXT NOT NULL,

  -- Type
  skill_type TEXT CHECK(skill_type IN ('mcp_tool', 'claude_skill', 'claude_hook', 'custom')) NOT NULL,

  -- Definition
  definition TEXT NOT NULL, -- JSON: MCP tool schema or skill definition

  -- Integration
  workflow_id TEXT, -- Associated workflow ID (if skill triggers workflow)
  instance_id TEXT, -- n8n instance where workflow exists

  -- Configuration
  enabled BOOLEAN DEFAULT TRUE,
  auto_register BOOLEAN DEFAULT TRUE, -- Auto-register with Claude

  -- Metadata
  description TEXT,
  version TEXT DEFAULT '1.0.0',
  tags TEXT DEFAULT '[]', -- JSON array

  -- Usage tracking
  invocation_count INTEGER DEFAULT 0,
  last_invoked_at DATETIME,
  avg_execution_time_ms INTEGER,

  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  FOREIGN KEY (instance_id) REFERENCES client_n8n_instances(id) ON DELETE SET NULL,
  UNIQUE(client_id, name),
  CHECK (json_valid(definition)),
  CHECK (json_valid(tags))
);

CREATE INDEX IF NOT EXISTS idx_skills_client ON skills(client_id);
CREATE INDEX IF NOT EXISTS idx_skills_type ON skills(skill_type);
CREATE INDEX IF NOT EXISTS idx_skills_enabled ON skills(enabled);

-- Hooks (pre/post execution, validation, error handling)
CREATE TABLE IF NOT EXISTS hooks (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  name TEXT NOT NULL,

  -- Hook configuration
  hook_type TEXT CHECK(hook_type IN ('pre_execution', 'post_execution', 'validation', 'error', 'success')) NOT NULL,
  trigger_event TEXT NOT NULL, -- 'workflow_start', 'workflow_end', 'node_execute', etc

  -- Target
  scope TEXT CHECK(scope IN ('global', 'workflow', 'node')) DEFAULT 'global',
  target_workflow_id TEXT, -- If scope is 'workflow'
  target_node_type TEXT, -- If scope is 'node'

  -- Handler
  handler_type TEXT CHECK(handler_type IN ('workflow', 'function', 'webhook')) NOT NULL,
  handler_config TEXT NOT NULL, -- JSON: {workflow_id, function_code, webhook_url}

  -- Execution
  enabled BOOLEAN DEFAULT TRUE,
  priority INTEGER DEFAULT 100, -- Lower = higher priority
  timeout_ms INTEGER DEFAULT 5000,

  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  CHECK (json_valid(handler_config))
);

CREATE INDEX IF NOT EXISTS idx_hooks_client ON hooks(client_id);
CREATE INDEX IF NOT EXISTS idx_hooks_type ON hooks(hook_type);
CREATE INDEX IF NOT EXISTS idx_hooks_event ON hooks(trigger_event);

-- ============================================================================
-- PROVISIONING & DEPLOYMENT
-- ============================================================================

-- Provisioning jobs
CREATE TABLE IF NOT EXISTS provisioning_jobs (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  instance_id TEXT,

  -- Job type
  job_type TEXT CHECK(job_type IN ('new_client', 'new_instance', 'deploy_template', 'deploy_workflow', 'update_instance')) NOT NULL,

  -- Status
  status TEXT CHECK(status IN ('pending', 'running', 'completed', 'failed', 'cancelled')) DEFAULT 'pending',
  progress INTEGER DEFAULT 0, -- 0-100

  -- Configuration
  config TEXT DEFAULT '{}', -- JSON: job-specific configuration

  -- Results
  result TEXT, -- JSON: job results or error details
  error_message TEXT,

  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  started_at DATETIME,
  completed_at DATETIME,

  -- Metadata
  created_by TEXT,

  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  FOREIGN KEY (instance_id) REFERENCES client_n8n_instances(id) ON DELETE CASCADE,
  CHECK (json_valid(config)),
  CHECK (json_valid(result))
);

CREATE INDEX IF NOT EXISTS idx_provisioning_client ON provisioning_jobs(client_id);
CREATE INDEX IF NOT EXISTS idx_provisioning_status ON provisioning_jobs(status);

-- Provisioning steps (detailed log)
CREATE TABLE IF NOT EXISTS provisioning_steps (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  step_number INTEGER NOT NULL,
  step_name TEXT NOT NULL,

  -- Status
  status TEXT CHECK(status IN ('pending', 'running', 'completed', 'failed', 'skipped')) DEFAULT 'pending',

  -- Details
  details TEXT, -- JSON: step-specific details
  error_message TEXT,

  -- Timestamps
  started_at DATETIME,
  completed_at DATETIME,
  duration_ms INTEGER,

  FOREIGN KEY (job_id) REFERENCES provisioning_jobs(id) ON DELETE CASCADE,
  CHECK (json_valid(details))
);

CREATE INDEX IF NOT EXISTS idx_steps_job ON provisioning_steps(job_id);

-- ============================================================================
-- EXECUTION TRACKING & ANALYTICS
-- ============================================================================

-- Execution logs (aggregated from n8n instances)
CREATE TABLE IF NOT EXISTS execution_logs (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  instance_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL, -- n8n workflow ID
  execution_id TEXT NOT NULL, -- n8n execution ID

  -- Execution details
  status TEXT CHECK(status IN ('success', 'error', 'waiting', 'cancelled')) NOT NULL,
  started_at DATETIME NOT NULL,
  finished_at DATETIME,
  duration_ms INTEGER,

  -- Metrics
  nodes_executed INTEGER,
  tokens_used INTEGER, -- For AI nodes
  api_calls_made INTEGER,

  -- Error tracking
  error_message TEXT,
  error_node TEXT,

  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  FOREIGN KEY (instance_id) REFERENCES client_n8n_instances(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_executions_client ON execution_logs(client_id);
CREATE INDEX IF NOT EXISTS idx_executions_instance ON execution_logs(instance_id);
CREATE INDEX IF NOT EXISTS idx_executions_workflow ON execution_logs(workflow_id);
CREATE INDEX IF NOT EXISTS idx_executions_status ON execution_logs(status);
CREATE INDEX IF NOT EXISTS idx_executions_date ON execution_logs(started_at);

-- Token usage tracking (for cost optimization)
CREATE TABLE IF NOT EXISTS token_usage (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,

  -- Context
  operation_type TEXT NOT NULL, -- 'mcp_request', 'workflow_build', 'skill_execution', etc
  operation_id TEXT, -- Request ID or execution ID

  -- Usage
  tokens_input INTEGER DEFAULT 0,
  tokens_output INTEGER DEFAULT 0,
  tokens_total INTEGER DEFAULT 0,

  -- Cost (if applicable)
  cost_usd REAL,

  -- Optimization
  optimized BOOLEAN DEFAULT FALSE,
  optimization_rate REAL, -- Percentage saved

  -- Timestamp
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_token_usage_client ON token_usage(client_id);
CREATE INDEX IF NOT EXISTS idx_token_usage_operation ON token_usage(operation_type);
CREATE INDEX IF NOT EXISTS idx_token_usage_date ON token_usage(created_at);

-- ============================================================================
-- ANALYTICS & REPORTING
-- ============================================================================

-- Daily metrics rollup
CREATE TABLE IF NOT EXISTS daily_metrics (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  instance_id TEXT,
  metric_date DATE NOT NULL,

  -- Execution metrics
  total_executions INTEGER DEFAULT 0,
  successful_executions INTEGER DEFAULT 0,
  failed_executions INTEGER DEFAULT 0,
  avg_execution_time_ms INTEGER,

  -- Token metrics
  total_tokens_used INTEGER DEFAULT 0,
  total_cost_usd REAL,
  optimization_rate REAL,

  -- Workflow metrics
  active_workflows INTEGER DEFAULT 0,
  workflows_created INTEGER DEFAULT 0,
  workflows_updated INTEGER DEFAULT 0,

  -- Skill metrics
  skills_invoked INTEGER DEFAULT 0,
  avg_skill_response_time_ms INTEGER,

  -- Timestamps
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  FOREIGN KEY (instance_id) REFERENCES client_n8n_instances(id) ON DELETE CASCADE,
  UNIQUE(client_id, instance_id, metric_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_metrics_client ON daily_metrics(client_id);
CREATE INDEX IF NOT EXISTS idx_daily_metrics_date ON daily_metrics(metric_date);

-- ============================================================================
-- CONFIGURATION & SETTINGS
-- ============================================================================

-- System configuration
CREATE TABLE IF NOT EXISTS system_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  value_type TEXT CHECK(value_type IN ('string', 'number', 'boolean', 'json')) DEFAULT 'string',
  description TEXT,
  category TEXT,
  is_sensitive BOOLEAN DEFAULT FALSE,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Insert default configuration
INSERT OR IGNORE INTO system_config (key, value, value_type, description, category) VALUES
  ('default_vps_provider', 'hostinger', 'string', 'Default VPS provider', 'provisioning'),
  ('default_vps_region', 'us-east', 'string', 'Default VPS region', 'provisioning'),
  ('default_n8n_version', 'latest', 'string', 'Default n8n version to deploy', 'provisioning'),
  ('max_concurrent_provisions', '3', 'number', 'Max concurrent provisioning jobs', 'limits'),
  ('token_optimization_enabled', 'true', 'boolean', 'Enable token optimization', 'optimization'),
  ('token_compression_level', '0.7', 'number', 'Target compression rate (0-1)', 'optimization'),
  ('health_check_interval_minutes', '5', 'number', 'Instance health check interval', 'monitoring'),
  ('metrics_retention_days', '90', 'number', 'Days to retain execution logs', 'analytics');

-- ============================================================================
-- TRIGGERS (Auto-update timestamps)
-- ============================================================================

-- Update clients.updated_at
CREATE TRIGGER IF NOT EXISTS update_clients_timestamp
AFTER UPDATE ON clients
BEGIN
  UPDATE clients SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- Update workflow_templates.updated_at
CREATE TRIGGER IF NOT EXISTS update_templates_timestamp
AFTER UPDATE ON workflow_templates
BEGIN
  UPDATE workflow_templates SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- Update client_workflows.updated_at
CREATE TRIGGER IF NOT EXISTS update_client_workflows_timestamp
AFTER UPDATE ON client_workflows
BEGIN
  UPDATE client_workflows SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- Update skills.updated_at
CREATE TRIGGER IF NOT EXISTS update_skills_timestamp
AFTER UPDATE ON skills
BEGIN
  UPDATE skills SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

-- ============================================================================
-- VIEWS (Convenient data access)
-- ============================================================================

-- Active clients with their instances
CREATE VIEW IF NOT EXISTS v_active_clients AS
SELECT
  c.id AS client_id,
  c.name AS client_name,
  c.status AS client_status,
  COUNT(DISTINCT i.id) AS instance_count,
  COUNT(DISTINCT w.id) AS workflow_count,
  COUNT(DISTINCT s.id) AS skill_count,
  c.last_activity_at
FROM clients c
LEFT JOIN client_n8n_instances i ON c.id = i.client_id
LEFT JOIN client_workflows w ON c.id = w.client_id
LEFT JOIN skills s ON c.id = s.client_id
WHERE c.status = 'active'
GROUP BY c.id;

-- Instance health overview
CREATE VIEW IF NOT EXISTS v_instance_health AS
SELECT
  i.id AS instance_id,
  i.instance_name,
  c.name AS client_name,
  i.status,
  i.health_status,
  i.last_health_check,
  i.api_url,
  i.vps_provider
FROM client_n8n_instances i
JOIN clients c ON i.client_id = c.id
WHERE i.status != 'suspended';

-- Token usage summary by client
CREATE VIEW IF NOT EXISTS v_token_usage_summary AS
SELECT
  c.id AS client_id,
  c.name AS client_name,
  COUNT(*) AS total_operations,
  SUM(t.tokens_total) AS total_tokens,
  AVG(t.tokens_total) AS avg_tokens_per_operation,
  SUM(t.cost_usd) AS total_cost_usd,
  AVG(CASE WHEN t.optimized THEN t.optimization_rate ELSE 0 END) AS avg_optimization_rate
FROM clients c
LEFT JOIN token_usage t ON c.id = t.client_id
WHERE t.created_at >= date('now', '-30 days')
GROUP BY c.id;
