// Supabase Edge Function: bot-connect
//
// Chamada pelo backend do bot do Telegram para confirmar o vínculo de uma
// conta Zenfi: troca o `connection_code` de 6 caracteres (gerado pelo app,
// ver src/hooks/use-supabase.ts) pelo `telegram_chat_id` do usuário.
//
// Deploy:  supabase functions deploy bot-connect
// Secret:  supabase secrets set BOT_SHARED_SECRET=<valor-secreto-compartilhado-com-o-bot>

import {
  checkBotSecret,
  createServiceClient,
  json,
} from "../_shared/bot-auth.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json({ error: "method not allowed" }, 405);
  }
  if (!checkBotSecret(req)) {
    return json({ error: "unauthorized" }, 401);
  }

  let body: { connection_code?: unknown; telegram_chat_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "corpo da requisição inválido" }, 400);
  }

  const connectionCode =
    typeof body.connection_code === "string"
      ? body.connection_code.trim().toUpperCase()
      : "";
  const telegramChatId =
    typeof body.telegram_chat_id === "number"
      ? body.telegram_chat_id
      : Number(body.telegram_chat_id);

  if (!connectionCode || !Number.isFinite(telegramChatId)) {
    return json(
      { error: "connection_code e telegram_chat_id são obrigatórios" },
      400,
    );
  }

  const supabase = createServiceClient();
  const nowIso = new Date().toISOString();

  const { data: connection, error: findError } = await supabase
    .from("bot_connections")
    .select("id, user_id")
    .eq("connection_code", connectionCode)
    .is("connected_at", null)
    .gt("code_expires_at", nowIso)
    .maybeSingle();

  if (findError) {
    return json({ error: "erro ao buscar código de conexão" }, 500);
  }
  if (!connection) {
    return json({ error: "código inválido ou expirado" }, 404);
  }

  const { error: updateError } = await supabase
    .from("bot_connections")
    .update({ telegram_chat_id: telegramChatId, connected_at: nowIso })
    .eq("id", connection.id);

  if (updateError) {
    if ((updateError as { code?: string }).code === "23505") {
      return json(
        { error: "este chat do Telegram já está vinculado a outra conta" },
        409,
      );
    }
    return json({ error: "erro ao confirmar conexão" }, 500);
  }

  return json({ success: true, user_id: connection.user_id }, 200);
});
