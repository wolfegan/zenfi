// Supabase Edge Function: bot-list-options
//
// GET chamado pelo backend do bot do Telegram para montar os botões de
// escolha (categorias, contas e cartões) na hora de registrar uma transação.
//
// Deploy: supabase functions deploy bot-list-options
//
// Uso:     GET /bot-list-options?telegram_chat_id=123456789
// Header:  X-Bot-Secret: <BOT_SHARED_SECRET>

import {
  checkBotSecret,
  createServiceClient,
  json,
  resolveUserId,
} from "../_shared/bot-auth.ts";

Deno.serve(async (req) => {
  if (req.method !== "GET") {
    return json({ error: "method not allowed" }, 405);
  }
  if (!checkBotSecret(req)) {
    return json({ error: "unauthorized" }, 401);
  }

  const telegramChatId = Number(
    new URL(req.url).searchParams.get("telegram_chat_id"),
  );
  if (!Number.isFinite(telegramChatId)) {
    return json({ error: "telegram_chat_id é obrigatório" }, 400);
  }

  const supabase = createServiceClient();
  const { userId, error: connectionError } = await resolveUserId(
    supabase,
    telegramChatId,
  );
  if (connectionError) {
    return json({ error: "erro ao verificar conexão do usuário" }, 500);
  }
  if (!userId) {
    return json({ error: "usuário não conectado" }, 401);
  }

  const [
    { data: categories, error: categoriesError },
    { data: accounts, error: accountsError },
    { data: creditCards, error: creditCardsError },
  ] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, type, icon, color")
      .eq("user_id", userId)
      .order("order", { ascending: true, nullsFirst: false })
      .order("name"),
    supabase
      .from("accounts")
      .select("id, name, type, color")
      .eq("user_id", userId)
      .order("name"),
    supabase
      .from("credit_cards")
      .select("id, name, color")
      .eq("user_id", userId)
      .order("name"),
  ]);

  if (categoriesError || accountsError || creditCardsError) {
    return json({ error: "erro ao buscar opções do usuário" }, 500);
  }

  return json(
    {
      categories: categories ?? [],
      accounts: accounts ?? [],
      credit_cards: creditCards ?? [],
    },
    200,
  );
});
