// Supabase Edge Function: bot-create-transaction
//
// Chamada pelo backend do bot do Telegram para registrar uma receita/despesa
// em nome de um usuário já conectado (ver a função bot-connect e a tabela
// bot_connections).
//
// Deploy:  supabase functions deploy bot-create-transaction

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
  const type = normalizeTipo(body.tipo);
  const amount =
    typeof body.valor === "number" ? body.valor : Number(body.valor);
  const categoryId =
    typeof body.categoria_id === "string" ? body.categoria_id.trim() : "";
  const date = typeof body.data === "string" ? body.data.trim() : "";
  const description =
    typeof body.descricao === "string" && body.descricao.trim()
      ? body.descricao.trim()
      : null;
  const paymentMethod =
    typeof body.forma_pagamento === "string" && body.forma_pagamento.trim()
      ? body.forma_pagamento.trim()
      : null;
  const accountId =
    typeof body.conta_id === "string" && body.conta_id.trim()
      ? body.conta_id.trim()
      : null;

  if (
    !Number.isFinite(telegramChatId) ||
    !type ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !categoryId ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    return json(
      {
        error:
          "payload inválido: telegram_chat_id, tipo (income/expense), valor (> 0), categoria_id e data (YYYY-MM-DD) são obrigatórios",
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

  const { data: category } = await supabase
    .from("categories")
    .select("id")
    .eq("id", categoryId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!category) {
    return json(
      { error: "categoria não encontrada ou não pertence a este usuário" },
      403,
    );
  }

  if (accountId) {
    const { data: account } = await supabase
      .from("accounts")
      .select("id")
      .eq("id", accountId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!account) {
      return json(
        { error: "conta não encontrada ou não pertence a este usuário" },
        403,
      );
    }
  }

  const { data: transaction, error: insertError } = await supabase
    .from("transactions")
    .insert({
      user_id: userId,
      category_id: categoryId,
      amount,
      date,
      type,
      description,
      payment_method: paymentMethod,
      account_id: accountId,
      origem: "telegram_bot",
    })
    .select()
    .single();

  if (insertError || !transaction) {
    return json({ error: "erro ao criar a transação" }, 500);
  }

  // Mantém o saldo da conta consistente, do mesmo jeito que o app faz ao
  // criar uma transação normal (ver adjustAccountBalance em use-supabase.ts).
  if (accountId) {
    const delta = type === "income" ? amount : -amount;
    const { error: balanceError } = await supabase.rpc(
      "increment_account_balance",
      { p_account_id: accountId, p_delta: delta },
    );
    if (balanceError) {
      console.error("Erro ao ajustar saldo da conta:", balanceError);
    }
  }

  return json({ success: true, transaction }, 201);
});
