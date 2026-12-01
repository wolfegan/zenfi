/**
 * Identifica movimentações internas que alteram o saldo de conta, mas NÃO
 * representam receita ou despesa nova do mês (evita dupla contagem):
 *  - transferências entre contas próprias;
 *  - pagamentos de fatura de cartão (as compras já foram contabilizadas no cartão).
 */
export function isInternalMovement(tx: {
  description?: string | null;
  payment_method?: string | null;
}): boolean {
  const pm = (tx.payment_method ?? "").trim().toLowerCase();
  if (pm === "pagamento de fatura") return true;

  const desc = (tx.description ?? "").trim();
  if (!desc) return false;

  return (
    desc.startsWith("[Fatura] ") ||
    desc.startsWith("Pagamento fatura ") ||
    desc.startsWith("Transferência p/ ") ||
    desc.startsWith("Transferência para ") ||
    desc.startsWith("Transferência rcbda de ") ||
    desc.startsWith("Transferência recebida de ")
  );
}
