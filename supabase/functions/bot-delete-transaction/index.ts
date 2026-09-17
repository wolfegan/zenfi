// Supabase Edge Function: bot-delete-transaction
//
// Exclui uma transação em nome de um usuário já conectado ao bot do
// Telegram. Se a transação afetava o saldo de uma conta (não é de cartão de
// crédito), reverte o ajuste — mesma regra usada ao criar, ver
// bot-create-transaction.
//
// Limitação conhecida: se a transação excluída for de cartão de crédito
// (is_credit_card = true), o total da fatura NÃO é recalculado aqui. O bot
// nunca cria esse tipo de transação (ver bot-create-transaction), então isso
// só afeta transações de cartão criadas pelo próprio app e excluídas via bot.
//
// Deploy: supabase functions deploy bot-delete-transaction

import {
  checkBotSecret,
  createServiceClient,
  json,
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
  const transactionId =
    typeof body.transaction_id === "string" ? body.transaction_id.trim() : "";

  if (!Number.isFinite(telegramChatId) || !transactionId) {
    return json(
      { error: "telegram_chat_id e transaction_id são obrigatórios" },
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

  const { data: transaction, error: findError } = await supabase
    .from("transactions")
    .select("id, is_credit_card, account_id, status, type, amount")
    .eq("id", transactionId)
    .eq("user_id", userId)
    .maybeSingle();

  if (findError) {
    return json({ error: "erro ao buscar a transação" }, 500);
  }
  if (!transaction) {
    return json({ error: "transação não encontrada" }, 404);
  }

  const { error: deleteError } = await supabase
    .from("transactions")
    .delete()
    .eq("id", transactionId);

  if (deleteError) {
    return json({ error: "erro ao excluir a transação" }, 500);
  }

  const affectsBalance =
    !transaction.is_credit_card &&
    !!transaction.account_id &&
    (transaction.status ?? "confirmed") !== "pending";

  if (affectsBalance) {
    const delta =
      transaction.type === "income"
        ? -Number(transaction.amount)
        : Number(transaction.amount);
    const { error: balanceError } = await supabase.rpc(
      "increment_account_balance",
      { p_account_id: transaction.account_id, p_delta: delta },
    );
    if (balanceError) {
      console.error("Erro ao reverter saldo da conta:", balanceError);
    }
  }

  return json({ success: true }, 200);
});
