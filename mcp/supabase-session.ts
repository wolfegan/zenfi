/**
 * Sessão Supabase autenticada para o MCP do Zenfi.
 *
 * O MCP faz login com o e-mail/senha da SUA conta Zenfi, então todas as
 * consultas passam pelas regras de RLS do Supabase exatamente como no app —
 * o Claude só enxerga e altera os seus dados.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface ZenfiSession {
  supabase: SupabaseClient;
  userId: string;
}

function env(...names: string[]): string | undefined {
  for (const n of names) {
    const v = process.env[n];
    if (v && v.trim()) return v.trim();
  }
  return undefined;
}

let cached: Promise<ZenfiSession> | null = null;

async function login(): Promise<ZenfiSession> {
  const url = env("ZENFI_SUPABASE_URL", "VITE_SUPABASE_URL", "SUPABASE_URL");
  const anonKey = env(
    "ZENFI_SUPABASE_ANON_KEY",
    "VITE_SUPABASE_ANON_KEY",
    "SUPABASE_ANON_KEY",
  );
  const email = env("ZENFI_EMAIL");
  const password = env("ZENFI_PASSWORD");

  if (!url || !anonKey) {
    throw new Error(
      "Configure ZENFI_SUPABASE_URL e ZENFI_SUPABASE_ANON_KEY (ou VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).",
    );
  }
  if (!email || !password) {
    throw new Error("Configure ZENFI_EMAIL e ZENFI_PASSWORD com o login da sua conta Zenfi.");
  }

  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    throw new Error(`Falha no login do Zenfi: ${error?.message ?? "usuário não encontrado"}`);
  }
  return { supabase, userId: data.user.id };
}

/** Retorna a sessão (reaproveitada entre chamadas; refaz login se expirar). */
export async function getSession(): Promise<ZenfiSession> {
  if (!cached) {
    cached = login().catch((err) => {
      cached = null;
      throw err;
    });
  }
  const session = await cached;
  const { data } = await session.supabase.auth.getSession();
  const expiresAt = data.session?.expires_at ?? 0;
  if (!data.session || expiresAt * 1000 < Date.now() + 30_000) {
    const { error } = await session.supabase.auth.refreshSession();
    if (error) {
      cached = null;
      return getSession();
    }
  }
  return session;
}
