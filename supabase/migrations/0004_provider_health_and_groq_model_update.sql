-- ORVYX — migração PostgreSQL/Supabase 4: provider_health_and_groq_model_update
-- Arquivo gerado por scripts/generate-supabase-sql.ts a partir de database/postgres-migrations.ts.
-- Não edite manualmente.

ALTER TABLE providers ADD COLUMN IF NOT EXISTS last_error_kind TEXT;

UPDATE providers SET model = 'openai/gpt-oss-120b', last_tested_at = NULL, last_status = NULL, last_error = NULL, last_error_kind = NULL, updated_at = updated_at WHERE provider = 'groq' AND model = 'llama-3.3-70b-versatile';
