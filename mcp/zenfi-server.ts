/**
 * Núcleo do MCP do Zenfi — registra todas as ferramentas (tools) que o Claude
 * pode usar. É compartilhado pelo servidor local (stdio) e pelo remoto (HTTP).
 *
 * As regras de negócio replicam as do app (src/hooks/use-supabase.ts):
 *  - transações em conta ajustam o saldo via RPC increment_account_balance;
 *  - transações no cartão recalculam as faturas (recalcCreditCardBills);
 *  - lançamentos "pending" (previstos) não mexem no saldo até serem confirmados.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getSession, type ZenfiSession } from "./supabase-session.js";
import {
  addMonthsYm,
  applyRotativo,
  billDatesForMonth,
  billMonthForDate,
  buildInstallmentRows,
  currentBillMonth,
} from "../src/lib/credit-card.js";
import { isInternalMovement } from "../src/lib/transaction.js";
import { calculateFxPerformance, fetchExchangeRates } from "../src/lib/currency.js";

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

type Row = Record<string, any>;

const brl = (v: number) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const round2 = (v: number) => Math.round(Number(v || 0) * 100) / 100;
const today = () => new Date().toISOString().split("T")[0];
const currentMonth = () => today().slice(0, 7);

function ok(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}
function fail(message: string) {
  return { content: [{ type: "text" as const, text: `Erro: ${message}` }], isError: true };
}

/** Envolve o handler: pega a sessão, trata erros e devolve JSON. */
function handler<A>(fn: (args: A, s: ZenfiSession) => Promise<unknown>) {
  return async (args: A) => {
    try {
      const s = await getSession();
      return ok(await fn(args, s));
    } catch (err: any) {
      return fail(err?.message ?? String(err));
    }
  };
}

function must<T>(res: { data: T | null; error: any }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

const txBalanceDelta = (tx: Row) =>
  tx.type === "income" ? Number(tx.amount) : -Number(tx.amount);
const txAffectsBalance = (tx: Row | null | undefined) =>
  !!tx && !tx.is_credit_card && !!tx.account_id && (tx.status ?? "confirmed") !== "pending";

async function adjustAccountBalance(s: ZenfiSession, accountId: string | null, delta: number) {
  if (!accountId || Math.abs(delta) < 0.005) return;
  const { error } = await s.supabase.rpc("increment_account_balance", {
    p_account_id: accountId,
    p_delta: delta,
  });
  if (error) throw new Error(`Erro ao ajustar saldo da conta: ${error.message}`);
}

function billOutstanding(b: Row): number {
  if (b.is_paid || b.rolled_forward) return 0;
  return Math.max(
    0,
    Number(b.total_amount) + Number(b.rollover_amount ?? 0) - Number(b.paid_amount ?? 0),
  );
}

/** Mesma lógica do app: recomputa as faturas a partir das transações do cartão. */
async function recalcCreditCardBills(s: ZenfiSession, creditCardId: string) {
  const { supabase, userId } = s;
  const [{ data: card }, { data: txs }, { data: existing }] = await Promise.all([
    supabase.from("credit_cards").select("*").eq("id", creditCardId).single(),
    supabase
      .from("transactions")
      .select("id, amount, date")
      .eq("credit_card_id", creditCardId)
      .eq("is_credit_card", true),
    supabase.from("credit_card_bills").select("*").eq("credit_card_id", creditCardId),
  ]);
  if (!card) return;
  const closingDay = card.closing_day || 5;
  const dueDay = card.due_day || 10;
  const interestRate = Number(card.interest_rate ?? 0);

  const totals = new Map<string, number>();
  for (const t of txs ?? []) {
    const bm = billMonthForDate(t.date, closingDay, dueDay);
    totals.set(bm, (totals.get(bm) ?? 0) + Number(t.amount));
  }
  const existingByMonth = new Map<string, Row>();
  for (const b of existing ?? []) existingByMonth.set(b.month, b);
  const months = new Set<string>([...totals.keys(), ...existingByMonth.keys()]);

  const rotativoBills = [...months].map((month) => {
    const prev = existingByMonth.get(month);
    return {
      month,
      total_amount: round2(totals.get(month) ?? 0),
      paid_amount: Number(prev?.paid_amount ?? 0),
      due_date: prev?.due_date ?? billDatesForMonth(month, closingDay, dueDay).dueDate,
    };
  });
  const { patches, carryoverTail } = applyRotativo(rotativoBills, interestRate, today());

  for (const p of patches) {
    const prev = existingByMonth.get(p.month);
    const purchases = round2(totals.get(p.month) ?? 0);
    const paid = Number(prev?.paid_amount ?? 0);
    const isPaid = !p.rolled_forward && p.effectiveTotal > 0 && paid >= p.effectiveTotal - 0.005;
    if (prev) {
      await supabase
        .from("credit_card_bills")
        .update({
          total_amount: purchases,
          rollover_amount: p.rollover_amount,
          rolled_forward: p.rolled_forward,
          is_paid: isPaid,
        })
        .eq("id", prev.id);
    } else {
      const { closingDate, dueDate } = billDatesForMonth(p.month, closingDay, dueDay);
      await supabase.from("credit_card_bills").insert({
        user_id: userId,
        credit_card_id: creditCardId,
        month: p.month,
        total_amount: purchases,
        rollover_amount: p.rollover_amount,
        rolled_forward: p.rolled_forward,
        is_paid: false,
        paid_amount: 0,
        due_date: dueDate,
        closing_date: closingDate,
      });
    }
  }

  if (carryoverTail > 0.005) {
    const lastMonth = [...months].sort().pop()!;
    const tailMonth = [addMonthsYm(lastMonth, 1), currentBillMonth(closingDay, dueDay)]
      .sort()
      .pop()!;
    const prevTail = existingByMonth.get(tailMonth);
    if (prevTail) {
      await supabase
        .from("credit_card_bills")
        .update({ rollover_amount: carryoverTail, rolled_forward: false })
        .eq("id", prevTail.id);
    } else {
      const { closingDate, dueDate } = billDatesForMonth(tailMonth, closingDay, dueDay);
      await supabase.from("credit_card_bills").insert({
        user_id: userId,
        credit_card_id: creditCardId,
        month: tailMonth,
        total_amount: 0,
        rollover_amount: carryoverTail,
        rolled_forward: false,
        is_paid: false,
        paid_amount: 0,
        due_date: dueDate,
        closing_date: closingDate,
      });
    }
  }

  for (const b of existing ?? []) {
    const stillHasPurchases = (totals.get(b.month) ?? 0) > 0.005;
    const patch = patches.find((p) => p.month === b.month);
    const keepsRollover = (patch?.rollover_amount ?? 0) > 0.005;
    if (!stillHasPurchases && !keepsRollover && Number(b.paid_amount ?? 0) === 0) {
      await supabase.from("credit_card_bills").delete().eq("id", b.id);
    }
  }
}

async function loadCards(s: ZenfiSession) {
  const [cards, bills] = await Promise.all([
    s.supabase.from("credit_cards").select("*").eq("user_id", s.userId),
    s.supabase.from("credit_card_bills").select("*").eq("user_id", s.userId),
  ]);
  const allBills = must(bills, "Faturas") ?? [];
  return (must(cards, "Cartões") ?? []).map((card: Row) => {
    const cardBills = allBills
      .filter((b: Row) => b.credit_card_id === card.id)
      .sort((a: Row, b: Row) => b.month.localeCompare(a.month));
    const sumBills = cardBills.reduce((acc: number, b: Row) => acc + billOutstanding(b), 0);
    const custom = card.custom_used_amount;
    const used =
      custom !== null && custom !== undefined && !isNaN(Number(custom)) && Number(custom) >= 0
        ? Number(custom)
        : sumBills;
    const limit = Number(card.limit) || 0;
    const curMonth = currentBillMonth(card.closing_day, card.due_day);
    const currentBill = cardBills.find((b: Row) => b.month === curMonth) ?? null;
    return {
      id: card.id,
      name: card.name,
      limit,
      used: round2(used),
      available: round2(Math.max(0, limit - used)),
      utilization_pct: limit > 0 ? round2((used / limit) * 100) : 0,
      closing_day: card.closing_day,
      due_day: card.due_day,
      interest_rate: card.interest_rate ?? 0,
      custom_used_amount: card.custom_used_amount ?? null,
      current_bill: currentBill
        ? {
            id: currentBill.id,
            month: currentBill.month,
            due_date: currentBill.due_date,
            closing_date: currentBill.closing_date,
            total: round2(Number(currentBill.total_amount) + Number(currentBill.rollover_amount ?? 0)),
            paid: Number(currentBill.paid_amount ?? 0),
            outstanding: round2(billOutstanding(currentBill)),
          }
        : null,
      open_bills: cardBills
        .filter((b: Row) => billOutstanding(b) > 0.005)
        .map((b: Row) => ({
          id: b.id,
          month: b.month,
          due_date: b.due_date,
          outstanding: round2(billOutstanding(b)),
        })),
    };
  });
}

async function enrichAccounts(rows: Row[]) {
  const hasForeign = rows.some((r) => (r.currency || "BRL").toUpperCase() !== "BRL");
  let rates: Record<string, number> | null = null;
  let fxSource: string | null = null;

  if (hasForeign) {
    try {
      const fxRes = await fetchExchangeRates("BRL");
      rates = fxRes.rates;
      fxSource = fxRes.source;
    } catch {
      rates = null;
      fxSource = null;
    }
  }

  let hasTrackedFx = false;
  let totalFxGain = 0;

  const accounts = rows.map((r: Row) => {
    const cur = (r.currency || "BRL").toUpperCase();
    const entryRate = r.exchange_rate != null ? Number(r.exchange_rate) : null;
    const fx = calculateFxPerformance({
      balance: Number(r.balance),
      currency: cur,
      entryRate,
      rates,
    });
    if (fx.gainBrl !== null) {
      hasTrackedFx = true;
      totalFxGain += fx.gainBrl;
    }
    return {
      id: r.id,
      name: r.name,
      type: r.type,
      balance: Number(r.balance),
      currency: cur,
      exchange_rate: entryRate,
      current_rate: fx.currentRate != null ? Math.round(fx.currentRate * 10000) / 10000 : null,
      balance_brl: round2(fx.currentBrlValue),
      fx_gain_brl: fx.gainBrl !== null ? round2(fx.gainBrl) : null,
      fx_gain_pct: fx.gainPct !== null ? round2(fx.gainPct) : null,
      color: r.color,
    };
  });

  const totalBrl = round2(accounts.reduce((s, a) => s + a.balance_brl, 0));
  const totalFxGainBrl = hasTrackedFx ? round2(totalFxGain) : null;
  return { accounts, totalBrl, totalFxGainBrl, fxSource };
}

async function monthlySummary(s: ZenfiSession, month: string) {
  const [txRes, catRes, budRes] = await Promise.all([
    s.supabase.from("transactions").select("*").eq("user_id", s.userId).like("date", `${month}%`),
    s.supabase.from("categories").select("*").eq("user_id", s.userId),
    s.supabase.from("monthly_budgets").select("*").eq("user_id", s.userId).eq("month", month),
  ]);
  const all = must(txRes, "Transações") ?? [];
  const cats = must(catRes, "Categorias") ?? [];
  const budgets = must(budRes, "Orçamentos") ?? [];
  const isPending = (t: Row) => (t.status ?? "confirmed") === "pending";
  const conf = all.filter((t: Row) => !isPending(t) && !isInternalMovement(t));
  const pend = all.filter(isPending);
  const sum = (arr: Row[], f: (t: Row) => boolean) =>
    round2(arr.filter(f).reduce((a, t) => a + Number(t.amount), 0));
  const totalIncome = sum(conf, (t) => t.type === "income");
  const totalExpenses = sum(conf, (t) => t.type === "expense");
  const byCat = (type: string) =>
    cats
      .map((c: Row) => ({
        category: c.name,
        category_id: c.id,
        total: sum(conf, (t) => t.category_id === c.id && t.type === type),
      }))
      .filter((c: Row) => c.total > 0)
      .sort((a: Row, b: Row) => b.total - a.total);
  return {
    month,
    total_income: totalIncome,
    total_expenses: totalExpenses,
    balance: round2(totalIncome - totalExpenses),
    savings_rate_pct: totalIncome > 0 ? round2(((totalIncome - totalExpenses) / totalIncome) * 100) : 0,
    fixed_expenses: sum(conf, (t) => t.type === "expense" && t.is_fixed),
    variable_expenses: sum(conf, (t) => t.type === "expense" && !t.is_fixed),
    credit_card_expenses: sum(conf, (t) => t.is_credit_card),
    pending_income: sum(pend, (t) => t.type === "income"),
    pending_expenses: sum(pend, (t) => t.type === "expense"),
    pending_count: pend.length,
    transaction_count: conf.length,
    expenses_by_category: byCat("expense"),
    income_by_category: byCat("income"),
    budgets: budgets.map((b: Row) => {
      const spent = sum(conf, (t) => t.category_id === b.category_id && t.type === "expense");
      return {
        budget_id: b.id,
        category: cats.find((c: Row) => c.id === b.category_id)?.name ?? b.category_id,
        budget: Number(b.amount),
        spent,
        remaining: round2(Number(b.amount) - spent),
        percentage: Number(b.amount) > 0 ? round2((spent / Number(b.amount)) * 100) : 0,
      };
    }),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Schemas reutilizáveis
// ─────────────────────────────────────────────────────────────────────────────

const zMonth = z.string().regex(/^\d{4}-\d{2}$/, "Use o formato AAAA-MM");
const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use o formato AAAA-MM-DD");
const zId = z.string().min(1);

/** Tabelas de cadastro gerenciadas pelas ferramentas genéricas. */
const ENTITIES = {
  accounts: {
    label: "conta bancária / carteira / cartão benefício",
    fields:
      "name (texto), type ('checking' | 'savings' | 'cash' | 'other' | 'benefit_vr' | 'benefit_va' | 'benefit_vt' | 'benefit_flex' | 'benefit_fuel' | 'benefit_health'), balance (número), currency (ex.: 'BRL', 'USD', 'EUR'), exchange_rate (cotação de entrada em BRL, opcional), color (hex, ex.: '#8A05BE')",
  },
  categories: {
    label: "categoria",
    fields: "name, type ('income' | 'expense'), icon (nome do ícone lucide, ex.: 'ShoppingCart'), color (hex), is_fixed (boolean)",
  },
  credit_cards: {
    label: "cartão de crédito",
    fields:
      "name, limit (número), closing_day (1-31), due_day (1-31), color (hex), interest_rate (% a.m. do rotativo), custom_used_amount (número ou null — força o 'limite usado')",
  },
  goals: {
    label: "meta",
    fields:
      "name, target_amount, current_amount, monthly_contribution, target_date (AAAA-MM-DD ou null), category ('emergency' | 'travel' | 'purchase' | 'investment' | 'education' | 'retirement' | 'other'), is_achieved (boolean)",
  },
  debts: {
    label: "dívida / crediário",
    fields:
      "creditor, description, total_amount, remaining_amount, monthly_payment, interest_rate, installments_total, installments_paid, day_due, category_id, credit_card_id, due_date (AAAA-MM-DD), start_date (AAAA-MM-DD), is_paid (boolean)",
  },
  investments: {
    label: "investimento",
    fields:
      "name, type ('stocks' | 'crypto' | 'real_estate' | 'fixed_income' | 'other'), amount (valor aplicado), current_value, monthly_contribution",
  },
  monthly_budgets: {
    label: "orçamento mensal por categoria",
    fields: "category_id, month (AAAA-MM), amount",
  },
} as const;
type EntityName = keyof typeof ENTITIES;
const zEntity = z.enum(Object.keys(ENTITIES) as [EntityName, ...EntityName[]]);
const entityDocs = Object.entries(ENTITIES)
  .map(([k, v]) => `• ${k} (${v.label}): ${v.fields}`)
  .join("\n");

const DEFAULTS: Partial<Record<EntityName, Row>> = {
  accounts: { type: "checking", balance: 0, color: "#6366f1" },
  categories: { icon: "Tag", color: "#6366f1", is_fixed: false },
  credit_cards: { color: "#6366f1", closing_day: 5, due_day: 10, interest_rate: 0 },
  goals: { current_amount: 0, monthly_contribution: 0, category: "other", is_achieved: false },
  debts: { remaining_amount: undefined, monthly_payment: 0, is_paid: false },
  investments: { type: "other", monthly_contribution: 0 },
};

// ─────────────────────────────────────────────────────────────────────────────
// Servidor
// ─────────────────────────────────────────────────────────────────────────────

export function createZenfiServer(): McpServer {
  const server = new McpServer(
    { name: "zenfi", version: "1.0.0" },
    {
      instructions:
        "MCP do Zenfi (app de finanças pessoais). Valores em BRL. Datas no formato AAAA-MM-DD e meses AAAA-MM. " +
        "Antes de criar transações, use list_categories e list_accounts (ou list_credit_cards) para obter os IDs corretos. " +
        "Use create_transfer para transferências entre contas (nunca duas transações manuais). " +
        "Peça confirmação ao usuário antes de excluir qualquer registro.",
    },
  );

  // ═══════════════════════════ LEITURA ═══════════════════════════

  server.registerTool(
    "get_overview",
    {
      title: "Visão geral financeira",
      description:
        "Resumo do Dashboard: saldo total em contas, saldos por conta, patrimônio líquido (contas + investimentos − cartões − dívidas fora do cartão), receitas/despesas do mês, cartões e metas.",
      inputSchema: { month: zMonth.optional().describe("Mês AAAA-MM (padrão: mês atual)") },
      annotations: { readOnlyHint: true },
    },
    handler(async ({ month }: { month?: string }, s) => {
      const m = month ?? currentMonth();
      const [acc, inv, debts, goals] = await Promise.all([
        s.supabase.from("accounts").select("*").eq("user_id", s.userId),
        s.supabase.from("investments").select("*").eq("user_id", s.userId),
        s.supabase.from("debts").select("*").eq("user_id", s.userId),
        s.supabase.from("goals").select("*").eq("user_id", s.userId),
      ]);
      const accounts = must(acc, "Contas") ?? [];
      const investments = must(inv, "Investimentos") ?? [];
      const debtList = must(debts, "Dívidas") ?? [];
      const goalList = must(goals, "Metas") ?? [];
      const cards = await loadCards(s);
      const summary = await monthlySummary(s, m);
      const {
        accounts: enrichedAccounts,
        totalBrl: totalAccounts,
        totalFxGainBrl,
      } = await enrichAccounts(accounts);

      const totalInvest = round2(investments.reduce((a: number, x: Row) => a + Number(x.current_value), 0));
      const totalCards = round2(cards.reduce((a, c) => a + c.used, 0));
      const debtsStandalone = round2(
        debtList
          .filter((d: Row) => !d.is_paid && !d.credit_card_id)
          .reduce((a: number, d: Row) => a + Number(d.remaining_amount), 0),
      );
      const netWorth = round2(totalAccounts + totalInvest - totalCards - debtsStandalone);

      return {
        month: m,
        saldo_total_em_contas: totalAccounts,
        saldo_total_formatado: brl(totalAccounts),
        patrimonio_liquido: netWorth,
        patrimonio_liquido_formatado: brl(netWorth),
        ...(totalFxGainBrl !== null ? { variacao_cambial_brl: totalFxGainBrl } : {}),
        investimentos_valor_atual: totalInvest,
        cartoes_limite_usado: totalCards,
        dividas_fora_do_cartao: debtsStandalone,
        contas: enrichedAccounts.map(({ color: _color, ...rest }) => rest),
        mes: {
          receitas: summary.total_income,
          despesas: summary.total_expenses,
          resultado: summary.balance,
          taxa_poupanca_pct: summary.savings_rate_pct,
          previstos_receita: summary.pending_income,
          previstos_despesa: summary.pending_expenses,
          top_categorias_despesa: summary.expenses_by_category.slice(0, 5),
        },
        cartoes: cards.map((c) => ({
          id: c.id,
          name: c.name,
          used: c.used,
          available: c.available,
          fatura_atual: c.current_bill,
        })),
        metas: goalList.map((g: Row) => ({
          id: g.id,
          name: g.name,
          progresso_pct: Number(g.target_amount) > 0 ? round2((Number(g.current_amount) / Number(g.target_amount)) * 100) : 0,
          current_amount: Number(g.current_amount),
          target_amount: Number(g.target_amount),
        })),
      };
    }),
  );

  server.registerTool(
    "list_accounts",
    {
      title: "Listar contas",
      description:
        "Lista contas bancárias, carteiras e cartões benefício (VR, VA, VT, Flex...) com saldo atual, moeda, cotação e total consolidado em BRL.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    handler(async (_a: Record<string, never>, s) => {
      const rows = must(
        await s.supabase.from("accounts").select("*").eq("user_id", s.userId).order("created_at"),
        "Contas",
      ) ?? [];
      const { accounts, totalBrl, totalFxGainBrl, fxSource } = await enrichAccounts(rows);
      return {
        total: totalBrl,
        total_brl: totalBrl,
        variacao_cambial_brl: totalFxGainBrl,
        fx_source: fxSource,
        accounts,
      };
    }),
  );

  server.registerTool(
    "list_categories",
    {
      title: "Listar categorias",
      description: "Lista categorias de receita/despesa com IDs (necessários para criar transações e orçamentos).",
      inputSchema: { type: z.enum(["income", "expense"]).optional() },
      annotations: { readOnlyHint: true },
    },
    handler(async ({ type }: { type?: "income" | "expense" }, s) => {
      let q = s.supabase.from("categories").select("*").eq("user_id", s.userId);
      if (type) q = q.eq("type", type);
      const rows = must(await q.order("name"), "Categorias") ?? [];
      return rows.map((c: Row) => ({ id: c.id, name: c.name, type: c.type, is_fixed: c.is_fixed, icon: c.icon, color: c.color }));
    }),
  );

  server.registerTool(
    "list_transactions",
    {
      title: "Listar transações",
      description: "Busca transações com filtros (mês, período, tipo, categoria, conta, cartão, status, texto).",
      inputSchema: {
        month: zMonth.optional().describe("Mês AAAA-MM"),
        start_date: zDate.optional(),
        end_date: zDate.optional(),
        type: z.enum(["income", "expense"]).optional(),
        category_id: zId.optional(),
        account_id: zId.optional(),
        credit_card_id: zId.optional(),
        status: z.enum(["confirmed", "pending"]).optional(),
        search: z.string().optional().describe("Texto contido na descrição"),
        limit: z.number().int().min(1).max(500).default(100),
      },
      annotations: { readOnlyHint: true },
    },
    handler(async (a: Row, s) => {
      let q = s.supabase.from("transactions").select("*").eq("user_id", s.userId);
      if (a.month) q = q.like("date", `${a.month}%`);
      if (a.start_date) q = q.gte("date", a.start_date);
      if (a.end_date) q = q.lte("date", a.end_date);
      if (a.type) q = q.eq("type", a.type);
      if (a.category_id) q = q.eq("category_id", a.category_id);
      if (a.account_id) q = q.eq("account_id", a.account_id);
      if (a.credit_card_id) q = q.eq("credit_card_id", a.credit_card_id);
      if (a.status === "pending") q = q.eq("status", "pending");
      if (a.status === "confirmed") q = q.or("status.is.null,status.eq.confirmed");
      if (a.search) q = q.ilike("description", `%${a.search}%`);
      const [txRes, catRes, accRes, cardRes] = await Promise.all([
        q.order("date", { ascending: false }).limit(a.limit ?? 100),
        s.supabase.from("categories").select("id,name").eq("user_id", s.userId),
        s.supabase.from("accounts").select("id,name").eq("user_id", s.userId),
        s.supabase.from("credit_cards").select("id,name").eq("user_id", s.userId),
      ]);
      const rows = must(txRes, "Transações") ?? [];
      const name = (list: Row[] | null, id: string | null) => (id ? list?.find((x) => x.id === id)?.name ?? null : null);
      return {
        count: rows.length,
        total_income: round2(rows.filter((t: Row) => t.type === "income").reduce((x: number, t: Row) => x + Number(t.amount), 0)),
        total_expenses: round2(rows.filter((t: Row) => t.type === "expense").reduce((x: number, t: Row) => x + Number(t.amount), 0)),
        transactions: rows.map((t: Row) => ({
          id: t.id,
          date: t.date,
          type: t.type,
          amount: Number(t.amount),
          description: t.description,
          category: name(catRes.data, t.category_id),
          category_id: t.category_id,
          account: name(accRes.data, t.account_id),
          account_id: t.account_id ?? null,
          credit_card: name(cardRes.data, t.credit_card_id),
          credit_card_id: t.credit_card_id ?? null,
          payment_method: t.payment_method ?? null,
          status: t.status ?? "confirmed",
          is_fixed: t.is_fixed,
          installment: t.installments_total ? `${t.installment_number}/${t.installments_total}` : null,
          purchase_group_id: t.purchase_group_id ?? null,
        })),
      };
    }),
  );

  server.registerTool(
    "get_monthly_summary",
    {
      title: "Resumo do mês",
      description: "Receitas, despesas, fixas x variáveis, cartão, previstos, gastos por categoria e orçamentos de um mês.",
      inputSchema: { month: zMonth.optional().describe("Mês AAAA-MM (padrão: mês atual)") },
      annotations: { readOnlyHint: true },
    },
    handler(async ({ month }: { month?: string }, s) => monthlySummary(s, month ?? currentMonth())),
  );

  server.registerTool(
    "get_monthly_evolution",
    {
      title: "Evolução mensal",
      description: "Receitas, despesas e resultado dos últimos N meses (somente confirmados).",
      inputSchema: { months: z.number().int().min(1).max(24).default(6) },
      annotations: { readOnlyHint: true },
    },
    handler(async ({ months }: { months?: number }, s) => {
      const n = months ?? 6;
      const end = currentMonth();
      const start = addMonthsYm(end, -(n - 1));
      const rows = must(
        await s.supabase.from("transactions").select("amount,type,date,status").eq("user_id", s.userId).gte("date", `${start}-01`),
        "Transações",
      ) ?? [];
      const out: Row[] = [];
      for (let i = 0; i < n; i++) {
        const m = addMonthsYm(start, i);
        const mt = rows.filter(
          (t: Row) =>
            t.date.startsWith(m) &&
            (t.status ?? "confirmed") !== "pending" &&
            !isInternalMovement(t),
        );
        const inc = round2(mt.filter((t: Row) => t.type === "income").reduce((a: number, t: Row) => a + Number(t.amount), 0));
        const exp = round2(mt.filter((t: Row) => t.type === "expense").reduce((a: number, t: Row) => a + Number(t.amount), 0));
        out.push({ month: m, income: inc, expenses: exp, balance: round2(inc - exp) });
      }
      return out;
    }),
  );

  server.registerTool(
    "list_credit_cards",
    {
      title: "Listar cartões de crédito",
      description: "Cartões com limite, usado, disponível, fatura atual e faturas em aberto.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    handler(async (_a: Record<string, never>, s) => loadCards(s)),
  );

  const simpleList = (entity: EntityName, title: string, order = "created_at") =>
    server.registerTool(
      `list_${entity}`,
      {
        title,
        description: `${title} com todos os campos e IDs.`,
        inputSchema: entity === "monthly_budgets" ? { month: zMonth.optional() } : {},
        annotations: { readOnlyHint: true },
      },
      handler(async (a: Row, s) => {
        let q = s.supabase.from(entity).select("*").eq("user_id", s.userId);
        if (entity === "monthly_budgets" && a.month) q = q.eq("month", a.month);
        return must(await q.order(order), title) ?? [];
      }),
    );
  simpleList("debts", "Listar dívidas e crediários");
  simpleList("goals", "Listar metas");
  simpleList("investments", "Listar investimentos");
  simpleList("monthly_budgets", "Listar orçamentos mensais");

  // ═══════════════════════════ TRANSAÇÕES ═══════════════════════════

  server.registerTool(
    "create_transaction",
    {
      title: "Criar transação",
      description:
        "Registra uma receita ou despesa. Em conta (account_id) ajusta o saldo automaticamente; no cartão (credit_card_id) atualiza a fatura. " +
        "Para compra parcelada no cartão informe installments > 1 (o valor 'amount' é o TOTAL da compra). status='pending' cria um lançamento previsto que não mexe no saldo.",
      inputSchema: {
        type: z.enum(["income", "expense"]),
        amount: z.number().positive().describe("Valor em reais (total, se parcelado)"),
        category_id: zId,
        date: zDate.optional().describe("Padrão: hoje"),
        description: z.string().optional(),
        account_id: zId.optional().describe("Conta debitada/creditada (obrigatório se não for cartão)"),
        credit_card_id: zId.optional().describe("Cartão de crédito (despesas no cartão)"),
        payment_method: z.enum(["PIX", "Débito", "Dinheiro", "Boleto", "Transferência", "Cartão"]).optional(),
        is_fixed: z.boolean().default(false),
        status: z.enum(["confirmed", "pending"]).default("confirmed"),
        installments: z.number().int().min(1).max(48).default(1).describe("Nº de parcelas (somente cartão)"),
      },
    },
    handler(async (a: Row, s) => {
      const isCard = !!a.credit_card_id;
      if (!isCard && !a.account_id) throw new Error("Informe account_id ou credit_card_id.");
      if (isCard && a.type === "income") throw new Error("Cartão de crédito aceita apenas despesas.");
      const date = a.date ?? today();

      if (isCard && (a.installments ?? 1) > 1) {
        const groupId = crypto.randomUUID();
        const rows = buildInstallmentRows({ purchaseDate: date, total: a.amount, count: a.installments });
        const base = (a.description ?? "").trim();
        const payload = rows.map((r) => ({
          user_id: s.userId,
          category_id: a.category_id,
          amount: r.amount,
          date: r.date,
          type: "expense",
          description: base ? `${base} (${r.installment_number}/${a.installments})` : `Parcela ${r.installment_number}/${a.installments}`,
          is_fixed: a.is_fixed ?? false,
          is_credit_card: true,
          credit_card_id: a.credit_card_id,
          payment_method: "Cartão",
          installments_total: a.installments,
          installment_number: r.installment_number,
          purchase_group_id: groupId,
        }));
        const inserted = must(await s.supabase.from("transactions").insert(payload).select(), "Erro ao criar parcelas") ?? [];
        await recalcCreditCardBills(s, a.credit_card_id);
        return { message: `Compra parcelada em ${a.installments}x criada.`, purchase_group_id: groupId, transactions: inserted };
      }

      const tx = must(
        await s.supabase
          .from("transactions")
          .insert({
            user_id: s.userId,
            category_id: a.category_id,
            amount: a.amount,
            date,
            type: a.type,
            description: a.description?.trim() || null,
            is_fixed: a.is_fixed ?? false,
            is_credit_card: isCard,
            credit_card_id: isCard ? a.credit_card_id : null,
            account_id: isCard ? null : a.account_id,
            payment_method: isCard ? "Cartão" : a.payment_method ?? null,
            status: a.status ?? "confirmed",
          })
          .select()
          .single(),
        "Erro ao criar transação",
      ) as Row;
      if (isCard) await recalcCreditCardBills(s, a.credit_card_id);
      else if (txAffectsBalance(tx)) await adjustAccountBalance(s, tx.account_id, txBalanceDelta(tx));
      return { message: "Transação registrada.", transaction: tx };
    }),
  );

  server.registerTool(
    "update_transaction",
    {
      title: "Editar transação",
      description: "Altera campos de uma transação. Saldos de conta e faturas de cartão são recalculados automaticamente.",
      inputSchema: {
        id: zId,
        type: z.enum(["income", "expense"]).optional(),
        amount: z.number().positive().optional(),
        category_id: zId.optional(),
        date: zDate.optional(),
        description: z.string().nullable().optional(),
        account_id: zId.nullable().optional(),
        credit_card_id: zId.nullable().optional(),
        payment_method: z.string().nullable().optional(),
        is_fixed: z.boolean().optional(),
        status: z.enum(["confirmed", "pending"]).optional(),
      },
      annotations: { idempotentHint: true },
    },
    handler(async ({ id, ...updates }: Row, s) => {
      const oldTx = must(await s.supabase.from("transactions").select("*").eq("id", id).single(), "Transação não encontrada") as Row;
      const patch: Row = Object.fromEntries(Object.entries(updates).filter(([, v]) => v !== undefined));
      if ("credit_card_id" in patch) {
        patch.is_credit_card = !!patch.credit_card_id;
        if (patch.credit_card_id) {
          patch.account_id = null;
          patch.payment_method = "Cartão";
        }
      }
      if (patch.account_id) {
        patch.is_credit_card = false;
        patch.credit_card_id = null;
      }
      must(await s.supabase.from("transactions").update(patch).eq("id", id).select().single(), "Erro ao editar");
      const newTx = { ...oldTx, ...patch };
      if (txAffectsBalance(oldTx)) await adjustAccountBalance(s, oldTx.account_id, -txBalanceDelta(oldTx));
      if (txAffectsBalance(newTx)) await adjustAccountBalance(s, newTx.account_id, txBalanceDelta(newTx));
      const cards = new Set<string>();
      if (oldTx.is_credit_card && oldTx.credit_card_id) cards.add(oldTx.credit_card_id);
      if (newTx.is_credit_card && newTx.credit_card_id) cards.add(newTx.credit_card_id);
      for (const c of cards) await recalcCreditCardBills(s, c);
      return { message: "Transação atualizada.", transaction: newTx };
    }),
  );

  server.registerTool(
    "confirm_transaction",
    {
      title: "Confirmar lançamento previsto",
      description: "Marca um lançamento previsto (pending) como confirmado e aplica o efeito no saldo da conta.",
      inputSchema: { id: zId },
      annotations: { idempotentHint: true },
    },
    handler(async ({ id }: { id: string }, s) => {
      const tx = must(await s.supabase.from("transactions").select("*").eq("id", id).single(), "Transação não encontrada") as Row;
      if ((tx.status ?? "confirmed") === "confirmed") return { message: "Transação já estava confirmada." };
      must(await s.supabase.from("transactions").update({ status: "confirmed" }).eq("id", id).select(), "Erro ao confirmar");
      const confirmed = { ...tx, status: "confirmed" };
      if (txAffectsBalance(confirmed)) await adjustAccountBalance(s, tx.account_id, txBalanceDelta(tx));
      return { message: "Lançamento confirmado.", transaction: confirmed };
    }),
  );

  server.registerTool(
    "delete_transaction",
    {
      title: "Excluir transação",
      description: "Exclui uma transação e reverte o efeito no saldo/fatura. Com delete_all_installments=true remove todas as parcelas da mesma compra.",
      inputSchema: { id: zId, delete_all_installments: z.boolean().default(false) },
      annotations: { destructiveHint: true },
    },
    handler(async ({ id, delete_all_installments }: Row, s) => {
      const tx = must(await s.supabase.from("transactions").select("*").eq("id", id).single(), "Transação não encontrada") as Row;
      if (delete_all_installments && tx.purchase_group_id) {
        const res = must(
          await s.supabase.from("transactions").delete().eq("purchase_group_id", tx.purchase_group_id).select("id"),
          "Erro ao excluir parcelas",
        ) ?? [];
        if (tx.credit_card_id) await recalcCreditCardBills(s, tx.credit_card_id);
        return { message: `${res.length} parcelas excluídas.` };
      }
      must(await s.supabase.from("transactions").delete().eq("id", id).select("id"), "Erro ao excluir");
      if (tx.is_credit_card && tx.credit_card_id) await recalcCreditCardBills(s, tx.credit_card_id);
      else if (txAffectsBalance(tx)) await adjustAccountBalance(s, tx.account_id, -txBalanceDelta(tx));
      return { message: "Transação excluída.", deleted: tx };
    }),
  );

  server.registerTool(
    "create_transfer",
    {
      title: "Transferência entre contas",
      description: "Transfere um valor de uma conta para outra (inclui cartões benefício). Gera a saída e a entrada e ajusta os dois saldos.",
      inputSchema: {
        from_account_id: zId,
        to_account_id: zId,
        amount: z.number().positive(),
        date: zDate.optional(),
        description: z.string().optional(),
      },
    },
    handler(async (a: Row, s) => {
      if (a.from_account_id === a.to_account_id) throw new Error("Origem e destino devem ser contas diferentes.");
      const [accRes, catRes] = await Promise.all([
        s.supabase.from("accounts").select("*").in("id", [a.from_account_id, a.to_account_id]),
        s.supabase.from("categories").select("*").eq("user_id", s.userId),
      ]);
      const accs = must(accRes, "Contas") ?? [];
      const from = accs.find((x: Row) => x.id === a.from_account_id);
      const to = accs.find((x: Row) => x.id === a.to_account_id);
      if (!from || !to) throw new Error("Conta de origem ou destino não encontrada.");
      const cats = must(catRes, "Categorias") ?? [];
      const pick = (type: string) =>
        cats.find((c: Row) => c.type === type && /transfer/i.test(c.name))?.id ??
        cats.find((c: Row) => c.type === type)?.id ??
        cats[0]?.id;
      const date = a.date ?? today();
      const extra = a.description?.trim();
      const base = { user_id: s.userId, amount: a.amount, date, payment_method: "pix", is_fixed: false, is_credit_card: false, credit_card_id: null, status: "confirmed" };
      const out = must(
        await s.supabase
          .from("transactions")
          .insert({ ...base, account_id: from.id, type: "expense", category_id: pick("expense"), description: extra ? `Transferência p/ ${to.name}: ${extra}` : `Transferência para ${to.name}` })
          .select()
          .single(),
        "Erro na saída",
      ) as Row;
      await adjustAccountBalance(s, from.id, -a.amount);
      const inc = must(
        await s.supabase
          .from("transactions")
          .insert({ ...base, account_id: to.id, type: "income", category_id: pick("income"), description: extra ? `Transferência rcbda de ${from.name}: ${extra}` : `Transferência recebida de ${from.name}` })
          .select()
          .single(),
        "Erro na entrada",
      ) as Row;
      await adjustAccountBalance(s, to.id, a.amount);
      return {
        message: `Transferido ${brl(a.amount)} de ${from.name} para ${to.name}.`,
        novo_saldo_origem: round2(Number(from.balance) - a.amount),
        novo_saldo_destino: round2(Number(to.balance) + a.amount),
        transactions: [out.id, inc.id],
      };
    }),
  );

  server.registerTool(
    "pay_credit_card_bill",
    {
      title: "Pagar fatura do cartão",
      description: "Registra pagamento (total ou parcial) de uma fatura. Opcionalmente debita de uma conta (gera despesa e reduz o saldo).",
      inputSchema: {
        bill_id: zId.describe("ID da fatura (veja list_credit_cards → open_bills)"),
        amount: z.number().positive().optional().describe("Padrão: valor em aberto"),
        account_id: zId.optional().describe("Conta de onde sai o pagamento"),
        category_id: zId.optional().describe("Categoria da despesa do pagamento (se account_id informado)"),
        date: zDate.optional(),
      },
    },
    handler(async (a: Row, s) => {
      const bill = must(await s.supabase.from("credit_card_bills").select("*").eq("id", a.bill_id).single(), "Fatura não encontrada") as Row;
      const outstanding = billOutstanding(bill);
      const amount = round2(a.amount ?? outstanding);
      if (amount <= 0) throw new Error("Fatura sem valor em aberto.");
      const paid = round2(Number(bill.paid_amount ?? 0) + amount);
      const effective = Number(bill.total_amount) + Number(bill.rollover_amount ?? 0);
      const date = a.date ?? today();
      must(
        await s.supabase
          .from("credit_card_bills")
          .update({ paid_amount: paid, is_paid: paid >= effective - 0.005, paid_at: date })
          .eq("id", bill.id)
          .select(),
        "Erro ao pagar fatura",
      );
      if (a.account_id) {
        const card = (await s.supabase.from("credit_cards").select("name").eq("id", bill.credit_card_id).single()).data;
        let categoryId = a.category_id;
        if (!categoryId) {
          const cats = (await s.supabase.from("categories").select("*").eq("user_id", s.userId).eq("type", "expense")).data ?? [];
          categoryId = cats.find((c: Row) => /cart|fatura/i.test(c.name))?.id ?? cats[0]?.id;
        }
        await s.supabase.from("transactions").insert({
          user_id: s.userId,
          account_id: a.account_id,
          category_id: categoryId,
          type: "expense",
          amount,
          date,
          description: `Pagamento fatura ${card?.name ?? "cartão"} (${bill.month})`,
          payment_method: "Boleto",
          is_fixed: false,
          is_credit_card: false,
          credit_card_id: null,
          status: "confirmed",
        });
        await adjustAccountBalance(s, a.account_id, -amount);
      }
      await recalcCreditCardBills(s, bill.credit_card_id);
      return { message: `Pagamento de ${brl(amount)} registrado na fatura ${bill.month}.`, restante: round2(Math.max(0, outstanding - amount)) };
    }),
  );

  // ═══════════════════ CADASTROS (genérico) ═══════════════════

  server.registerTool(
    "create_record",
    {
      title: "Criar cadastro",
      description: `Cria um registro em uma das entidades abaixo. Passe os campos em 'data'.\n${entityDocs}`,
      inputSchema: { entity: zEntity, data: z.record(z.string(), z.any()) },
    },
    handler(async ({ entity, data }: { entity: EntityName; data: Row }, s) => {
      const payload: Row = { ...(DEFAULTS[entity] ?? {}), ...data, user_id: s.userId };
      delete payload.id;
      if (entity === "debts") {
        payload.remaining_amount ??= payload.total_amount;
        payload.start_date ??= today();
        payload.due_date ??= today();
      }
      Object.keys(payload).forEach((k) => payload[k] === undefined && delete payload[k]);
      const row = must(await s.supabase.from(entity).insert(payload).select().single(), `Erro ao criar ${ENTITIES[entity].label}`);
      return { message: `${ENTITIES[entity].label} criado(a).`, record: row };
    }),
  );

  server.registerTool(
    "update_record",
    {
      title: "Editar cadastro",
      description: `Atualiza campos de um registro (contas, categorias, cartões, metas, dívidas, investimentos, orçamentos). Para transações use update_transaction.\n${entityDocs}`,
      inputSchema: { entity: zEntity, id: zId, data: z.record(z.string(), z.any()) },
      annotations: { idempotentHint: true },
    },
    handler(async ({ entity, id, data }: { entity: EntityName; id: string; data: Row }, s) => {
      const patch = { ...data };
      delete patch.id;
      delete patch.user_id;
      const row = must(await s.supabase.from(entity).update(patch).eq("id", id).select().single(), `Erro ao editar ${ENTITIES[entity].label}`);
      if (entity === "credit_cards" && ("closing_day" in patch || "due_day" in patch || "interest_rate" in patch)) {
        await recalcCreditCardBills(s, id);
      }
      return { message: `${ENTITIES[entity].label} atualizado(a).`, record: row };
    }),
  );

  server.registerTool(
    "delete_record",
    {
      title: "Excluir cadastro",
      description:
        "Exclui um registro. ATENÇÃO: excluir uma categoria remove também suas transações e orçamentos; excluir um cartão remove suas transações e faturas. Confirme com o usuário antes.",
      inputSchema: { entity: zEntity, id: zId },
      annotations: { destructiveHint: true },
    },
    handler(async ({ entity, id }: { entity: EntityName; id: string }, s) => {
      if (entity === "categories") {
        await s.supabase.from("transactions").delete().eq("category_id", id);
        await s.supabase.from("monthly_budgets").delete().eq("category_id", id);
      }
      if (entity === "credit_cards") {
        await s.supabase.from("transactions").delete().eq("credit_card_id", id);
        await s.supabase.from("credit_card_bills").delete().eq("credit_card_id", id);
      }
      if (entity === "debts") {
        await s.supabase.from("debt_payments").delete().eq("debt_id", id);
      }
      const res = must(await s.supabase.from(entity).delete().eq("id", id).select("id"), `Erro ao excluir ${ENTITIES[entity].label}`) ?? [];
      if (!res.length) throw new Error("Registro não encontrado.");
      return { message: `${ENTITIES[entity].label} excluído(a).` };
    }),
  );

  return server;
}
