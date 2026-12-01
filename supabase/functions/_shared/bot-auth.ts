// Helpers compartilhados pelas Edge Functions do bot do Telegram:
// bot-connect, bot-create-transaction, bot-list-options,
// bot-delete-transaction e bot-create-category.
//
// Todas usam o mesmo esquema: header X-Bot-Secret (comparado com a env var
// BOT_SHARED_SECRET) e, quando aplicável, telegram_chat_id para resolver o
// user_id via bot_connections (só considera conexões com connected_at
// preenchido).

import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

export const jsonHeaders = { "Content-Type": "application/json" };

export function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

export function checkBotSecret(req: Request): boolean {
  const expected = Deno.env.get("BOT_SHARED_SECRET");
  return !!expected && req.headers.get("x-bot-secret") === expected;
}

export function createServiceClient(): SupabaseClient {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
}

export async function resolveUserId(
  supabase: SupabaseClient,
  telegramChatId: number,
): Promise<{ userId: string | null; error: unknown }> {
  const { data, error } = await supabase
    .from("bot_connections")
    .select("user_id")
    .eq("telegram_chat_id", telegramChatId)
    .not("connected_at", "is", null)
    .maybeSingle();
  return { userId: (data?.user_id as string | undefined) ?? null, error };
}

export function normalizeTipo(tipo: unknown): "income" | "expense" | null {
  if (typeof tipo !== "string") return null;
  const v = tipo.trim().toLowerCase();
  if (v === "income" || v === "receita" || v === "entrada") return "income";
  if (v === "expense" || v === "despesa" || v === "saída" || v === "saida") {
    return "expense";
  }
  return null;
}
