-- =============================================================================
-- Migração 2026-09-16 (parte 2) — origem da transação (app vs bot do Telegram)
--
-- Rode UMA VEZ no Supabase → SQL Editor → New Query. Idempotente.
-- =============================================================================

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS origem TEXT NOT NULL DEFAULT 'app';

DO $$ BEGIN
  ALTER TABLE transactions
    ADD CONSTRAINT transactions_origem_check
    CHECK (origem IN ('app', 'telegram_bot'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Permite que a Edge Function bot-create-transaction (service_role) ajuste o
-- saldo da conta ao inserir uma transação, do mesmo jeito que o app faz.
GRANT EXECUTE ON FUNCTION public.increment_account_balance(UUID, NUMERIC) TO service_role;
