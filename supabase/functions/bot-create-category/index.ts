// Supabase Edge Function: bot-create-category
//
// Cria uma categoria em nome de um usuário já conectado ao bot do Telegram.
//
// Deploy: supabase functions deploy bot-create-category

import {
  checkBotSecret,
  createServiceClient,
  json,
  normalizeTipo,
  resolveUserId,
} from "../_shared/bot-auth.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json({ error: "method not allowed" }, 405);
  }
  if (!checkBotSecret(req)) {
    return json({ error: "unauthorized" }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "corpo da requisição inválido" }, 400);
  }

  const telegramChatId =
    typeof body.telegram_chat_id === "number"
      ? body.telegram_chat_id
      : Number(body.telegram_chat_id);
  const nome = typeof body.nome === "string" ? body.nome.trim() : "";
  const type = normalizeTipo(body.tipo);

  if (!Number.isFinite(telegramChatId) || !nome || !type) {
    return json(
      {
        error:
          "telegram_chat_id, nome e tipo (income/expense) são obrigatórios",
      },
      400,
    );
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

  const { data: category, error: insertError } = await supabase
    .from("categories")
    .insert({ user_id: userId, name: nome, type })
    .select()
    .single();

  if (insertError || !category) {
    return json({ error: "erro ao criar a categoria" }, 500);
  }

  return json({ success: true, category }, 201);
});
