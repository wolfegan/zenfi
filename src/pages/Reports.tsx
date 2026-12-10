import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import {
  useMonthlySummary,
  useMonthlyEvolution,
  useCategories,
} from "@/hooks/use-supabase";
import { motion } from "framer-motion";
import { MonthComparisonCard } from "@/components/MonthComparisonCard";
import {
  FileText,
  Download,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  Wallet,
  ArrowUp,
  ArrowDown,
  Target,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
  demoMonthlySummary,
  demoEvolution,
  demoCategories as demoCat,
  demoTransactions,
  demoHealthScore,
} from "@/lib/demo-data";
import { toast } from "sonner";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

function exportToCSV(data: any[], filename: string) {
  if (!data.length) return;
  const headers = Object.keys(data[0]);
  const csv = [
    headers.join(","),
    ...data.map((row) =>
      headers
        .map((h) => {
          const val = row[h];
          if (typeof val === "string" && val.includes(",")) return `"${val}"`;
          return val;
        })
        .join(","),
    ),
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
  toast.success("Relatório exportado!");
}

export default function Reports() {
  const { isAuthenticated, isLoading, user } = useAuth();
  const navigate = useNavigate();
  const [selectedYear, setSelectedYear] = useState(
    String(new Date().getFullYear()),
  );
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`;
  });

  const { data: realSummary } = useMonthlySummary(selectedMonth);
  const { data: realEvolution } = useMonthlyEvolution(12);
  const { data: realCategories } = useCategories();

  const useDemo = !!user?.is_anonymous;

  const summary = useDemo ? demoMonthlySummary() : (realSummary ?? undefined);
  const evolution = useDemo ? demoEvolution : (realEvolution ?? []);
  const categories = useDemo ? demoCat : realCategories;

  if (isLoading) return null;
  if (!isAuthenticated) {
    navigate("/auth");
    return null;
  }

  const years = Array.from({ length: 5 }, (_, i) =>
    String(new Date().getFullYear() - 2 + i),
  );

  const annualIncome = evolution.reduce((s: number, e: any) => s + e.income, 0);
  const annualExpenses = evolution.reduce(
    (s: number, e: any) => s + e.expenses,
    0,
  );
  const annualBalance = annualIncome - annualExpenses;
    const savingsRate =
    annualIncome > 0 ? (annualBalance / annualIncome) * 100 : 0;

  // Planejado x Realizado por categoria (Orçamentos vs Gastos Reais)
  const expenseCategories = (categories ?? []).filter((c: any) => c.type === "expense");
  const budgetRows = expenseCategories
    .map((cat: any) => {
      const budgetItem = summary?.budgetComparisons?.find(
        (b: any) => b.budget?.category_id === cat.id,
      );
      const spentItem = summary?.expensesByCategory?.find(
        (e: any) => e.category?.id === cat.id,
      );
      const planned = Number(budgetItem?.budget?.amount ?? 0);
      const actual = Number(budgetItem?.spent ?? spentItem?.total ?? 0);
      const diff = planned - actual;
      const pct = planned > 0 ? (actual / planned) * 100 : actual > 0 ? 100 : 0;
      const status =
        planned === 0 && actual > 0
          ? "unplanned"
          : planned > 0 && actual > planned
            ? "over"
            : planned > 0 && pct >= 80
              ? "warning"
              : "ok";
      return {
        id: cat.id,
        name: cat.name,
        color: cat.color,
        planned,
        actual,
        diff,
        pct,
        status,
      };
    })
    .filter((r: any) => r.planned > 0 || r.actual > 0)
    .sort((a: any, b: any) => {
      if (a.status === "over" && b.status !== "over") return -1;
      if (b.status === "over" && a.status !== "over") return 1;
      return b.actual - a.actual;
    });

  const totalPlanned = budgetRows.reduce((s: number, r: any) => s + r.planned, 0);
  const totalActual = budgetRows.reduce((s: number, r: any) => s + r.actual, 0);
  const totalBudgetDiff = totalPlanned - totalActual;
  const overBudgetCount = budgetRows.filter((r: any) => r.status === "over").length;

  const handleExportBudgetComparison = () => {
    exportToCSV(
      budgetRows.map((r: any) => ({
        Categoria: r.name,
        Planejado: r.planned.toFixed(2),
        Realizado: r.actual.toFixed(2),
        Diferenca: r.diff.toFixed(2),
        UtilizadoPct: r.pct.toFixed(1),
        Status:
          r.status === "over"
            ? "Ultrapassado"
            : r.status === "warning"
              ? "Atenção"
              : r.status === "unplanned"
                ? "Sem previsão"
                : "Dentro do limite",
      })),
      `planejado-vs-realizado-${selectedMonth}.csv`,
    );
  };

  const handleExportEvolution = () => {
    exportToCSV(
      evolution.map((e: any) => ({
        Mês: e.label,
        Receitas: e.income,
        Despesas: e.expenses,
        Saldo: e.balance,
      })),
      `evolucao-${selectedYear}.csv`,
    );
  };

  const handleExportTransactions = () => {
    if (useDemo) {
      exportToCSV(
        demoTransactions.map((t: any) => {
          const cat = demoCat.find((c) => c.id === t.category_id);
          return {
            Data: t.date,
            Tipo: t.type === "income" ? "Receita" : "Despesa",
            Categoria: cat?.name || "",
            Descrição: t.description || "",
            Valor: t.amount,
          };
        }),
        `transacoes-${selectedYear}.csv`,
      );
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {useDemo && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-sm bg-secondary/50 text-[10px] text-muted-foreground">
            <span className="w-2 h-2 rounded-full bg-warning" /> Modo
            demonstração
          </div>
        )}

        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-medium tracking-tight">
              Relatórios Anuais
            </h1>
            <p className="text-xs text-muted-foreground mt-1">
              Visão geral do ano
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="text-xs h-9 rounded-sm border bg-background px-3 text-muted-foreground focus:outline-none"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              size="sm"
              className="text-xs h-9"
              onClick={handleExportEvolution}
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Exportar Evolução
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-xs h-9"
              onClick={handleExportTransactions}
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Exportar Transações
            </Button>
          </div>
        </div>

        <MonthComparisonCard selectedMonth={selectedMonth} />

        {/* =================================================================== */}
        {/* Planejado vs. Realizado por Categoria (Gestão de Orçamento)          */}
        {/* =================================================================== */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-5 rounded-xl border bg-card space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Target className="w-4 h-4 text-primary" />
                Planejado vs. Realizado por Categoria
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Compare o limite previsto em Orçamentos com os gastos reais do mês
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                className="text-xs h-8 rounded-lg border bg-background px-2.5 text-foreground focus:outline-none"
              />
              <Button
                variant="outline"
                size="sm"
                className="text-xs h-8"
                onClick={() => navigate("/budgets")}
              >
                Definir Previstos
              </Button>
              {budgetRows.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs h-8"
                  onClick={handleExportBudgetComparison}
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" />
                  CSV
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border bg-background/50">
              <span className="text-[11px] text-muted-foreground">Total Planejado</span>
              <p className="text-lg font-semibold tabular-nums mt-0.5">
                {totalPlanned.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              </p>
            </div>
            <div className="p-3.5 rounded-lg border bg-background/50">
              <span className="text-[11px] text-muted-foreground">Total Gasto</span>
              <p className="text-lg font-semibold tabular-nums mt-0.5">
                {totalActual.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              </p>
            </div>
            <div className="p-3.5 rounded-lg border bg-background/50">
              <span className="text-[11px] text-muted-foreground">
                {totalBudgetDiff >= 0 ? "Dentro do Planejado" : "Acima do Planejado"}
              </span>
              <p
                className={`text-lg font-semibold tabular-nums mt-0.5 ${
                  totalBudgetDiff >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                }`}
              >
                {totalBudgetDiff >= 0 ? "+" : "-"}
                {Math.abs(totalBudgetDiff).toLocaleString("pt-BR", {
                  style: "currency",
                  currency: "BRL",
                })}
              </p>
            </div>
            <div className="p-3.5 rounded-lg border bg-background/50">
              <span className="text-[11px] text-muted-foreground">Status das Categorias</span>
              <div className="flex items-center gap-1.5 mt-1">
                {overBudgetCount > 0 ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-destructive">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {overBudgetCount} ultrapassada{overBudgetCount > 1 ? "s" : ""}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Tudo dentro do limite
                  </span>
                )}
              </div>
            </div>
          </div>

          {budgetRows.length > 0 ? (
            <div className="space-y-3">
              {budgetRows.map((row: any) => {
                const badge =
                  row.status === "over"
                    ? { text: "Ultrapassado", cls: "bg-destructive/15 text-destructive" }
                    : row.status === "warning"
                      ? { text: "Atenção", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" }
                      : row.status === "unplanned"
                        ? { text: "Sem previsão", cls: "bg-secondary text-muted-foreground" }
                        : { text: "Dentro do limite", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" };
                const barColor =
                  row.status === "over"
                    ? "bg-destructive"
                    : row.status === "warning"
                      ? "bg-amber-500"
                      : row.status === "unplanned"
                        ? "bg-muted-foreground/50"
                        : "bg-emerald-500";
                return (
                  <div key={row.id} className="p-3 rounded-lg border bg-background/40 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        <span className="text-xs font-semibold">{row.name}</span>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${badge.cls}`}>
                          {badge.text}
                        </span>
                      </div>
                      <div className="text-xs tabular-nums flex items-center gap-3">
                        <span className="text-muted-foreground">
                          Previsto:{" "}
                          <strong className="text-foreground">
                            {row.planned.toLocaleString("pt-BR", {
                              style: "currency",
                              currency: "BRL",
                            })}
                          </strong>
                        </span>
                        <span className="text-muted-foreground">
                          Gasto:{" "}
                          <strong
                            className={
                              row.status === "over" ? "text-destructive" : "text-foreground"
                            }
                          >
                            {row.actual.toLocaleString("pt-BR", {
                              style: "currency",
                              currency: "BRL",
                            })}
                          </strong>
                        </span>
                        <span
                          className={`font-semibold ${
                            row.planned === 0
                              ? "text-muted-foreground"
                              : row.diff >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-destructive"
                          }`}
                        >
                          {row.planned === 0
                            ? "—"
                            : row.diff >= 0
                              ? `Sobrou ${row.diff.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`
                              : `Passou ${Math.abs(row.diff).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`}
                        </span>
                      </div>
                    </div>
                    <div className="h-2 bg-secondary rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                        style={{ width: `${Math.min(row.pct, 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground text-center py-8">
              Nenhum orçamento definido ou gasto registrado neste mês. Clique em &quot;Definir Previstos&quot; para começar.
            </p>
          )}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid sm:grid-cols-4 gap-4"
        >
          <div className="p-5 rounded-sm border bg-card">
            <div className="flex items-center gap-2 mb-2">
              <ArrowUp className="w-4 h-4 text-success" />
              <span className="text-xs text-muted-foreground">
                Receitas Anuais
              </span>
            </div>
            <p className="text-xl font-light tabular-nums">
              {annualIncome.toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
              })}
            </p>
          </div>
          <div className="p-5 rounded-sm border bg-card">
            <div className="flex items-center gap-2 mb-2">
              <ArrowDown className="w-4 h-4 text-destructive" />
              <span className="text-xs text-muted-foreground">
                Despesas Anuais
              </span>
            </div>
            <p className="text-xl font-light tabular-nums">
              {annualExpenses.toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
              })}
            </p>
          </div>
          <div className="p-5 rounded-sm border bg-card">
            <div className="flex items-center gap-2 mb-2">
              <Wallet className="w-4 h-4" />
              <span className="text-xs text-muted-foreground">Saldo Anual</span>
            </div>
            <p
              className={`text-xl font-light tabular-nums ${annualBalance >= 0 ? "text-success" : "text-destructive"}`}
            >
              {annualBalance.toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
              })}
            </p>
          </div>
          <div className="p-5 rounded-sm border bg-card">
            <div className="flex items-center gap-2 mb-2">
              <PiggyBank className="w-4 h-4" />
              <span className="text-xs text-muted-foreground">
                Taxa de Economia
              </span>
            </div>
            <p
              className={`text-xl font-light tabular-nums ${savingsRate >= 0 ? "text-success" : "text-destructive"}`}
            >
              {savingsRate.toFixed(1)}%
            </p>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="p-5 rounded-sm border bg-card"
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xs font-medium">
              Evolução Mensal - {selectedYear}
            </h3>
            <TrendingUp className="w-3.5 h-3.5 text-muted-foreground" />
          </div>
          {evolution.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={evolution}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="oklch(0.92 0 0)"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: "oklch(0.55 0 0)" }}
                  axisLine={false}
                  tickLine={false}
                  dy={8}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "oklch(0.55 0 0)" }}
                  axisLine={false}
                  tickLine={false}
                  dx={-4}
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)
                  }
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    return (
                      <div className="rounded-sm border bg-card px-3 py-2 text-xs shadow-sm">
                        <p className="font-medium mb-1.5">{label}</p>
                        {payload.map((entry: any) => (
                          <div
                            key={entry.name}
                            className="flex items-center justify-between gap-4 py-0.5"
                          >
                            <div className="flex items-center gap-1.5">
                              <div
                                className="w-1.5 h-1.5 rounded-sm"
                                style={{ backgroundColor: entry.color }}
                              />
                              <span className="text-muted-foreground">
                                {entry.name === "income"
                                  ? "Receitas"
                                  : "Despesas"}
                              </span>
                            </div>
                            <span className="tabular-nums">
                              {entry.value.toLocaleString("pt-BR", {
                                style: "currency",
                                currency: "BRL",
                              })}
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="income"
                  name="income"
                  fill="oklch(0.45 0.13 145)"
                  radius={[2, 2, 0, 0]}
                  maxBarSize={24}
                />
                <Bar
                  dataKey="expenses"
                  name="expenses"
                  fill="oklch(0.58 0.19 27.33)"
                  radius={[2, 2, 0, 0]}
                  maxBarSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-xs text-muted-foreground text-center py-12">
              Sem dados para o período selecionado
            </p>
          )}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="p-5 rounded-sm border bg-card"
        >
          <h3 className="text-xs font-medium mb-4">
            Distribuição por Categoria
          </h3>
          {summary && summary.expensesByCategory.length > 0 ? (
            <div className="space-y-3">
              {summary.expensesByCategory.map((item: any) => {
                const pct =
                  summary.totalExpenses > 0
                    ? (item.total / summary.totalExpenses) * 100
                    : 0;
                return (
                  <div key={item.category.id}>
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2">
                        <div
                          className="w-2.5 h-2.5 rounded-sm"
                          style={{ backgroundColor: item.category.color }}
                        />
                        <span className="text-xs">{item.category.name}</span>
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {pct.toFixed(1)}% ·{" "}
                        {item.total.toLocaleString("pt-BR", {
                          style: "currency",
                          currency: "BRL",
                        })}
                      </span>
                    </div>
                    <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-foreground/60"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground text-center py-8">
              Nenhuma despesa registrada
            </p>
          )}
        </motion.div>
      </div>
    </DashboardLayout>
  );
}
