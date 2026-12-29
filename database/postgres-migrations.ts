/**
 * PostgreSQL / Supabase migrations. This is the PostgreSQL equivalent of
 * database/migrations.ts (versions 1-4) plus version 5, which enables and
 * configures Row Level Security (RLS) for Supabase clients.
 *
 * The SQL files in supabase/migrations/ are generated from this list by
 * scripts/generate-supabase-sql.ts. Do not edit them by hand.
 */
export interface PostgresMigration {
  version: number;
  name: string;
  statements: string[];
}

const v1: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    recovery_code_hash TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    ip TEXT,
    user_agent TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at)`,
  `CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    theme TEXT NOT NULL DEFAULT 'obsidian',
    accent TEXT NOT NULL DEFAULT 'violet',
    reduced_motion INTEGER NOT NULL DEFAULT 0,
    default_provider TEXT NOT NULL DEFAULT 'auto',
    memory_enabled INTEGER NOT NULL DEFAULT 1,
    bio TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'auto',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at)`,
  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    metadata TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_user ON messages(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    archived_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id, updated_at)`,
  `CREATE TABLE IF NOT EXISTS project_files (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'text',
    content TEXT NOT NULL DEFAULT '',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_project_files_project ON project_files(project_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS agent_executions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    agent_id TEXT NOT NULL,
    thread_id TEXT,
    step_id TEXT,
    task TEXT NOT NULL,
    status TEXT NOT NULL,
    input TEXT NOT NULL DEFAULT '{}',
    output TEXT NOT NULL DEFAULT '{}',
    error TEXT,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_agent_exec_user ON agent_executions(user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_agent_exec_agent ON agent_executions(agent_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS memories (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    layer TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'note',
    content TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    importance INTEGER NOT NULL DEFAULT 3,
    access_count INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_memories_user_layer ON memories(user_id, layer, updated_at)`,
  `CREATE INDEX IF NOT EXISTS idx_memories_source ON memories(user_id, source)`,
  `CREATE TABLE IF NOT EXISTS intention_threads (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    conversation_id TEXT,
    project_id TEXT,
    title TEXT NOT NULL,
    objective TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_threads_user ON intention_threads(user_id, updated_at)`,
  `CREATE TABLE IF NOT EXISTS intention_steps (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL REFERENCES intention_threads(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    agent_id TEXT NOT NULL,
    tool_id TEXT,
    tool_input TEXT NOT NULL DEFAULT '{}',
    depends_on TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    result TEXT,
    error TEXT,
    started_at TEXT,
    finished_at TEXT,
    approved_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_steps_thread ON intention_steps(thread_id, position)`,
  `CREATE TABLE IF NOT EXISTS tool_executions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    thread_id TEXT,
    step_id TEXT,
    agent_id TEXT,
    tool_id TEXT NOT NULL,
    input TEXT NOT NULL DEFAULT '{}',
    output TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL,
    error TEXT,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tool_exec_user ON tool_executions(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS providers (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    api_key_encrypted TEXT,
    model TEXT NOT NULL DEFAULT '',
    base_url TEXT NOT NULL DEFAULT '',
    last_tested_at TEXT,
    last_status TEXT,
    last_error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, provider)
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    action TEXT NOT NULL,
    resource TEXT,
    resource_id TEXT,
    ip TEXT,
    metadata TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0,
    reset_at TEXT NOT NULL
  )`,
];

const v2: string[] = [
  `ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS routing_strategy TEXT NOT NULL DEFAULT 'adaptive'`,
  `CREATE TABLE IF NOT EXISTS provider_metrics (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    category TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    successes INTEGER NOT NULL DEFAULT 0,
    failures INTEGER NOT NULL DEFAULT 0,
    quality_sum DOUBLE PRECISION NOT NULL DEFAULT 0,
    latency_sum_ms DOUBLE PRECISION NOT NULL DEFAULT 0,
    tokens_sum INTEGER NOT NULL DEFAULT 0,
    cost_sum_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    last_success_at TEXT,
    last_failure_at TEXT,
    last_error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, provider, category)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_provider_metrics_user ON provider_metrics(user_id, provider)`,
  `CREATE TABLE IF NOT EXISTS routing_decisions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    conversation_id TEXT,
    message_id TEXT,
    strategy TEXT NOT NULL,
    category TEXT NOT NULL,
    complexity TEXT NOT NULL,
    task_intent TEXT NOT NULL,
    requested TEXT NOT NULL,
    selected_provider TEXT NOT NULL,
    candidates TEXT NOT NULL DEFAULT '[]',
    attempts TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd DOUBLE PRECISION,
    evaluation TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_routing_decisions_user ON routing_decisions(user_id, created_at)`,
];

const v3: string[] = [
  `UPDATE providers SET model = 'gemini-3.5-flash-lite', updated_at = updated_at WHERE provider = 'gemini' AND model = 'gemini-2.5-flash'`,
];

const v4: string[] = [
  `ALTER TABLE providers ADD COLUMN IF NOT EXISTS last_error_kind TEXT`,
  `UPDATE providers SET model = 'openai/gpt-oss-120b', last_tested_at = NULL, last_status = NULL, last_error = NULL, last_error_kind = NULL, updated_at = updated_at WHERE provider = 'groq' AND model = 'llama-3.3-70b-versatile'`,
];

/**
 * Tables whose rows belong to a user. RLS policies limit each row to the
 * authenticated user `auth.uid()`. `users` uses `id`; the others use `user_id`.
 */
export const USER_SCOPED_TABLES: { table: string; ownerColumn: string }[] = [
  { table: "users", ownerColumn: "id" },
  { table: "sessions", ownerColumn: "user_id" },
  { table: "user_settings", ownerColumn: "user_id" },
  { table: "conversations", ownerColumn: "user_id" },
  { table: "messages", ownerColumn: "user_id" },
  { table: "projects", ownerColumn: "user_id" },
  { table: "project_files", ownerColumn: "user_id" },
  { table: "agent_executions", ownerColumn: "user_id" },
  { table: "memories", ownerColumn: "user_id" },
  { table: "intention_threads", ownerColumn: "user_id" },
  { table: "intention_steps", ownerColumn: "user_id" },
  { table: "tool_executions", ownerColumn: "user_id" },
  { table: "providers", ownerColumn: "user_id" },
  { table: "provider_metrics", ownerColumn: "user_id" },
  { table: "routing_decisions", ownerColumn: "user_id" },
  { table: "audit_logs", ownerColumn: "user_id" },
];

/** Service-only tables: RLS is enabled and no policy grants client access. */
export const SERVICE_ONLY_TABLES = ["rate_limits", "_migrations"];

const v5: string[] = [
  ...USER_SCOPED_TABLES.flatMap(({ table, ownerColumn }) => [
    `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
    `REVOKE ALL ON TABLE ${table} FROM anon`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ${table} TO authenticated`,
    `DROP POLICY IF EXISTS orvyx_owner_all ON ${table}`,
    // ORVYX ids are TEXT; Supabase auth.uid() returns UUID. Cast explicitly so
    // the policy works against the real Supabase auth schema.
    `CREATE POLICY orvyx_owner_all ON ${table} FOR ALL TO authenticated USING (${ownerColumn} = auth.uid()::text) WITH CHECK (${ownerColumn} = auth.uid()::text)`,
  ]),
  ...SERVICE_ONLY_TABLES.flatMap((table) => [
    `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
    `REVOKE ALL ON TABLE ${table} FROM anon, authenticated`,
  ]),
];

/**
 * Hardens privileges after the initial RLS migration. Supabase default
 * privileges can grant ALL (including TRUNCATE/REFERENCES/TRIGGER) to
 * authenticated; keep only the four DML privileges needed by the owner
 * policies and remove every direct grant from anon. Idempotent for databases
 * where migration 5 already ran.
 */
const v6: string[] = [
  ...USER_SCOPED_TABLES.flatMap(({ table }) => [
    `REVOKE ALL ON TABLE ${table} FROM anon, authenticated`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ${table} TO authenticated`,
  ]),
  ...SERVICE_ONLY_TABLES.flatMap((table) => [`REVOKE ALL ON TABLE ${table} FROM anon, authenticated`]),
];

export const postgresMigrations: PostgresMigration[] = [
  { version: 1, name: "initial_schema", statements: v1 },
  { version: 2, name: "universal_intelligence_routing", statements: v2 },
  { version: 3, name: "gemini_default_model_update", statements: v3 },
  { version: 4, name: "provider_health_and_groq_model_update", statements: v4 },
  { version: 5, name: "supabase_row_level_security", statements: v5 },
  { version: 6, name: "supabase_minimal_table_grants", statements: v6 },
];

export const LATEST_POSTGRES_SCHEMA_VERSION = postgresMigrations[postgresMigrations.length - 1].version;
