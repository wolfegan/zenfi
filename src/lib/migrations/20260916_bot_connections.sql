-- =============================================================================
-- Migração 2026-09-16 — Conectar IA (vínculo com o bot do Telegram)
--
-- Rode UMA VEZ no Supabase → SQL Editor → New Query. Idempotente.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS bot_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  telegram_chat_id BIGINT UNIQUE,
  connection_code TEXT UNIQUE NOT NULL,
  code_expires_at TIMESTAMPTZ NOT NULL,
  connected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bot_connections_user_id ON bot_connections(user_id);

ALTER TABLE bot_connections ENABLE ROW LEVEL SECURITY;

-- Usuário: só vê/gerencia a própria linha
DO $$ BEGIN
  CREATE POLICY "Users can view own bot connection" ON bot_connections FOR SELECT USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Users can insert own bot connection" ON bot_connections FOR INSERT WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Users can update own bot connection" ON bot_connections FOR UPDATE USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Users can delete own bot connection" ON bot_connections FOR DELETE USING (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Bot (service_role): lê e confirma conexões sem sessão do usuário.
-- O service_role do Supabase já tem BYPASSRLS por padrão; as policies abaixo
-- são defesa em profundidade, não o único mecanismo de acesso.
DO $$ BEGIN
  CREATE POLICY "Service role can view bot connections" ON bot_connections FOR SELECT TO service_role USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY "Service role can update bot connections" ON bot_connections FOR UPDATE TO service_role USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
