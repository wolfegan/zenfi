-- =============================================================================
-- Migração 2026-12-10 — Moeda e cotação de entrada por conta (multi-moeda)
--
-- Rode UMA VEZ no Supabase -> SQL Editor -> New Query. Idempotente.
-- =============================================================================

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'BRL',
  ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC(14,6);
