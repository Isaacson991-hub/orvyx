-- ORVYX — migração PostgreSQL/Supabase 2: universal_intelligence_routing
-- Arquivo gerado por scripts/generate-supabase-sql.ts a partir de database/postgres-migrations.ts.
-- Não edite manualmente.

ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS routing_strategy TEXT NOT NULL DEFAULT 'adaptive';

CREATE TABLE IF NOT EXISTS provider_metrics (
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
  );

CREATE INDEX IF NOT EXISTS idx_provider_metrics_user ON provider_metrics(user_id, provider);

CREATE TABLE IF NOT EXISTS routing_decisions (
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
  );

CREATE INDEX IF NOT EXISTS idx_routing_decisions_user ON routing_decisions(user_id, created_at);
