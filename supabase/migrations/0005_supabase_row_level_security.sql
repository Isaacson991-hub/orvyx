-- ORVYX — migração PostgreSQL/Supabase 5: supabase_row_level_security
-- Arquivo gerado por scripts/generate-supabase-sql.ts a partir de database/postgres-migrations.ts.
-- Não edite manualmente.

ALTER TABLE users ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE users FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE users TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON users;

CREATE POLICY orvyx_owner_all ON users FOR ALL TO authenticated USING (id = auth.uid()::text) WITH CHECK (id = auth.uid()::text);

ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE sessions FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE sessions TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON sessions;

CREATE POLICY orvyx_owner_all ON sessions FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE user_settings FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE user_settings TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON user_settings;

CREATE POLICY orvyx_owner_all ON user_settings FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE conversations FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE conversations TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON conversations;

CREATE POLICY orvyx_owner_all ON conversations FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE messages FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE messages TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON messages;

CREATE POLICY orvyx_owner_all ON messages FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE projects FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE projects TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON projects;

CREATE POLICY orvyx_owner_all ON projects FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE project_files ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE project_files FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE project_files TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON project_files;

CREATE POLICY orvyx_owner_all ON project_files FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE agent_executions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE agent_executions FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE agent_executions TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON agent_executions;

CREATE POLICY orvyx_owner_all ON agent_executions FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE memories ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE memories FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE memories TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON memories;

CREATE POLICY orvyx_owner_all ON memories FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE intention_threads ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE intention_threads FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE intention_threads TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON intention_threads;

CREATE POLICY orvyx_owner_all ON intention_threads FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE intention_steps ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE intention_steps FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE intention_steps TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON intention_steps;

CREATE POLICY orvyx_owner_all ON intention_steps FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE tool_executions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE tool_executions FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE tool_executions TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON tool_executions;

CREATE POLICY orvyx_owner_all ON tool_executions FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE providers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE providers FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE providers TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON providers;

CREATE POLICY orvyx_owner_all ON providers FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE provider_metrics ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE provider_metrics FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE provider_metrics TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON provider_metrics;

CREATE POLICY orvyx_owner_all ON provider_metrics FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE routing_decisions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE routing_decisions FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE routing_decisions TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON routing_decisions;

CREATE POLICY orvyx_owner_all ON routing_decisions FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE audit_logs FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE audit_logs TO authenticated;

DROP POLICY IF EXISTS orvyx_owner_all ON audit_logs;

CREATE POLICY orvyx_owner_all ON audit_logs FOR ALL TO authenticated USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE rate_limits FROM anon, authenticated;

ALTER TABLE _migrations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE _migrations FROM anon, authenticated;
