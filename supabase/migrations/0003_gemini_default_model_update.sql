-- ORVYX — migração PostgreSQL/Supabase 3: gemini_default_model_update
-- Arquivo gerado por scripts/generate-supabase-sql.ts a partir de database/postgres-migrations.ts.
-- Não edite manualmente.

UPDATE providers SET model = 'gemini-3.5-flash-lite', updated_at = updated_at WHERE provider = 'gemini' AND model = 'gemini-2.5-flash';
