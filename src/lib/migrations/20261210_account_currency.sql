-- =============================================================================
-- Migração 2026-12-10 — Moeda por conta (suporte multi-moeda: BRL, USD, EUR...)
--
-- Rode UMA VEZ no Supabase -> SQL Editor -> New Query. Idempotente.
-- =============================================================================

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'BRL';
