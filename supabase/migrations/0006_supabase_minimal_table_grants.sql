-- ORVYX — migração PostgreSQL/Supabase 6: supabase_minimal_table_grants
-- Arquivo gerado por scripts/generate-supabase-sql.ts a partir de database/postgres-migrations.ts.
-- Não edite manualmente.

REVOKE ALL ON TABLE users FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE users TO authenticated;

REVOKE ALL ON TABLE sessions FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE sessions TO authenticated;

REVOKE ALL ON TABLE user_settings FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE user_settings TO authenticated;

REVOKE ALL ON TABLE conversations FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE conversations TO authenticated;

REVOKE ALL ON TABLE messages FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE messages TO authenticated;

REVOKE ALL ON TABLE projects FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE projects TO authenticated;

REVOKE ALL ON TABLE project_files FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE project_files TO authenticated;

REVOKE ALL ON TABLE agent_executions FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE agent_executions TO authenticated;

REVOKE ALL ON TABLE memories FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE memories TO authenticated;

REVOKE ALL ON TABLE intention_threads FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE intention_threads TO authenticated;

REVOKE ALL ON TABLE intention_steps FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE intention_steps TO authenticated;

REVOKE ALL ON TABLE tool_executions FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE tool_executions TO authenticated;

REVOKE ALL ON TABLE providers FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE providers TO authenticated;

REVOKE ALL ON TABLE provider_metrics FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE provider_metrics TO authenticated;

REVOKE ALL ON TABLE routing_decisions FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE routing_decisions TO authenticated;

REVOKE ALL ON TABLE audit_logs FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE audit_logs TO authenticated;

REVOKE ALL ON TABLE rate_limits FROM anon, authenticated;

REVOKE ALL ON TABLE _migrations FROM anon, authenticated;
