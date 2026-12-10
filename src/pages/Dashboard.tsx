import { useAuth } from "@/hooks/use-auth";
import { useDebtNotifications } from "@/hooks/use-debt-notifications";
import { debtNextDue } from "@/lib/debt";
import { parseBRLAmount } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import {
  useCategories,
  useMonthlySummary,
  useMonthlyEvolution,
  useFinancialHealthScore,
  useDebts,
  useAccounts,
  useGoals,
  useTransactions,
  useCreditCards,
  computeCardStats,
} from "@/hooks/use-supabase";
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { DashboardLayout, openCalculator, openSimulator, openCalendar, openSubscriptions, openTransfer, openQuickTransaction } from "@/components/DashboardLayout";
import { usePrivacy } from "@/lib/privacy";
import { PrivacyValue } from "@/components/PrivacyValue";
import { BurnRateCard } from "@/components/BurnRateCard";
import { MonthComparisonCard } from "@/components/MonthComparisonCard";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowDown,
  ArrowUp,
  ArrowLeftRight,
  Wallet,
  PiggyBank,
  Info,
  TrendingUp,
  HandCoins,
  Calendar,
  CircleDollarSign,
  CheckCircle2,
  Landmark,
  Target,
  X,
  CreditCard,
  Smartphone,
  Banknote,
  Building2,
  Plus,
  AlertTriangle,
  Eye,
  EyeOff,
  FileText,
  Calculator,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import { OFXImportModal } from "@/components/OFXImportModal";
import { PayBillModal } from "@/components/PayBillModal";
import {
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Area,
  AreaChart,
  BarChart,
  Bar,
  Legend,
} from "recharts";
import { BankLogo } from "@/components/BankLogo";
import {
  demoMonthlySummary,
  demoHealthScore,
  demoEvolution,
  demoCategories as demoCat,
  demoTransactions,
  demoDebts as demoDebtList,
  demoAccounts as demoAcc,
  demoGoals as demoGoalList,
  demoCreditCards as demoCardList,
} from "@/lib/demo-data";
import { toast } from "sonner";
import { OnboardingModal } from "@/components/OnboardingModal";
import {
  calculateFxPerformance,
  fetchExchangeRates,
  formatCurrencyValue,
} from "@/lib/currency";

function cardDaysUntil(dateStr: string): number {
  const d = new Date(dateStr + "T00:00:00");
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - t.getTime()) / 86400000);
}

function LoadingSkeleton() {
  return (
    <div className="space-y-8 animate-pulse">
      <div className="h-8 bg-secondary rounded-sm w-48" />
      <div className="grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-2 h-64 bg-secondary rounded-sm" />
        <div className="lg:col-span-3 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="h-24 bg-secondary rounded-sm" />
            <div className="h-24 bg-secondary rounded-sm" />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="h-24 bg-secondary rounded-sm" />
            <div className="h-24 bg-secondary rounded-sm" />
          </div>
        </div>
      </div>
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="h-64 bg-secondary rounded-sm" />
        <div className="h-64 bg-secondary rounded-sm" />
      </div>
    </div>
  );
}

function HealthScoreGauge({
  score,
  status,
  message,
}: {
  score: number;
  status: string;
  message: string;
}) {
  const [animatedScore, setAnimatedScore] = useState(0);
  const circumference = 2 * Math.PI * 80;

  useEffect(() => {
    const timer = setTimeout(() => {
      const interval = setInterval(() => {
        setAnimatedScore((prev) => {
          if (prev >= score) {
            clearInterval(interval);
            return score;
          }
          return prev + 1;
        });
      }, 15);
      return () => clearInterval(interval);
    }, 400);
    return () => clearTimeout(timer);
  }, [score]);

  const offset = circumference - (animatedScore / 100) * circumference;

  const getScoreColor = (s: number) => {
    if (s >= 80) return "oklch(0.52 0.15 178)";
    if (s >= 60) return "oklch(0.72 0.16 85)";
    return "oklch(0.58 0.19 27.33)";
  };

  const getStatusLabel = (s: string) => {
    switch (s) {
      case "excellent":
        return "Excelente";
      case "good":
        return "Bom";
      case "fair":
        return "Regular";
      case "poor":
        return "Ruim";
      default:
        return s;
    }
  };

  return (
    <div className="flex flex-col items-center justify-center text-center w-full">
      <div className="relative w-40 h-40 flex items-center justify-center">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 200 200">
          <circle
            cx="100"
            cy="100"
            r="80"
            fill="none"
            stroke="oklch(0.92 0 0)"
            strokeWidth="8"
          />
          <circle
            cx="100"
            cy="100"
            r="80"
            fill="none"
            stroke={getScoreColor(animatedScore)}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-200 ease-out"
            style={{
              filter: `drop-shadow(0 0 4px ${getScoreColor(animatedScore)}22)`,
            }}
          />
        </svg>
        <div className="absolute flex flex-col items-center justify-center">
          <span
            className="text-4xl font-light tracking-tight tabular-nums"
            style={{ color: getScoreColor(animatedScore) }}
          >
            {animatedScore}
          </span>
          <span className="text-[9px] text-muted-foreground mt-0.5 tracking-wider uppercase font-semibold">
            {getStatusLabel(status)}
          </span>
        </div>
      </div>
      {message && (
        <p className="text-xs text-muted-foreground mt-3.5 max-w-[280px] leading-relaxed font-normal">
          {message}
        </p>
      )}
    </div>
  );
}

function StatCard({
  title,
  value,
  icon: Icon,
  trend,
  format = "currency",
}: {
  title: string;
  value: number;
  icon: any;
  trend?: "up" | "down" | "neutral";
  format?: "currency" | "percentage";
}) {
  const formatted =
    format === "currency"
      ? value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
      : `${value.toFixed(1)}%`;
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-5 rounded-sm border bg-card"
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs text-muted-foreground">{title}</span>
        <div
          className={`w-8 h-8 rounded-sm flex items-center justify-center ${trend === "up" ? "bg-success/10" : trend === "down" ? "bg-destructive/10" : "bg-secondary"}`}
        >
          <Icon
            className={`w-4 h-4 ${trend === "up" ? "text-success" : trend === "down" ? "text-destructive" : "text-muted-foreground"}`}
          />
        </div>
      </div>
      <div className="text-xl font-medium tracking-tight">{formatted}</div>
    </motion.div>
  );
}

function BudgetProgress({
  categoryName,
  spent,
  budgetAmount,
  percentage,
}: {
  categoryName: string;
  spent: number;
  budgetAmount: number;
  percentage: number;
}) {
  const isOver = percentage > 100;
  return (
    <div className="py-2.5">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs">{categoryName}</span>
        <span
          className={`text-xs ${isOver ? "text-destructive" : "text-muted-foreground"}`}
        >
          {spent.toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL",
          })}{" "}
          /{" "}
          {budgetAmount.toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL",
          })}
        </span>
      </div>
      <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${isOver ? "bg-destructive" : percentage > 80 ? "bg-warning" : "bg-success"}`}
          style={{ width: `${Math.min(percentage, 100)}%` }}
        />
      </div>
    </div>
  );
}

const generateMonthOptions = () => {
  const options = [];
  const now = new Date();

  // 12 Future Months (+12 to +1)
  for (let i = 12; i >= 1; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = `${d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })} (Projeção)`;
    options.push({ value, label });
  }

  // Current Month
  const currentVal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const currentLabel = `${now.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })} (Atual)`;
  options.push({ value: currentVal, label: currentLabel });

  // 12 Past Months (-1 to -12)
  for (let i = 1; i <= 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    options.push({ value, label });
  }

  return options;
};

const MONTH_OPTIONS = generateMonthOptions();

export default function Dashboard() {
  const { isAuthenticated, isLoading, user } = useAuth();
  const navigate = useNavigate();
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [selectedMonth, setSelectedMonth] = useState(defaultMonth);
  const [showOnboarding, setShowOnboarding] = useState(() => {
    if (typeof window !== "undefined") {
      return !localStorage.getItem("onboarding-dismissed");
    }
    return true;
  });

  // Onboarding modal
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    // Only show when user has loaded and has NOT completed onboarding
    if (user && !user.is_anonymous && user.onboarding_completed !== true) {
      setOnboardingOpen(true);
    }
  }, [user]);

  const handleOnboardingComplete = () => {
    setOnboardingOpen(false);
  };

  // Limpeza automática de segurança para conta de demonstração
  useEffect(() => {
    if (user?.is_anonymous) {
      Promise.all([
        supabase.from("transactions").delete().eq("user_id", user.id),
        supabase.from("credit_cards").delete().eq("user_id", user.id),
        supabase.from("debts").delete().eq("user_id", user.id),
        supabase.from("accounts").delete().eq("user_id", user.id),
        supabase.from("categories").delete().eq("user_id", user.id),
        supabase.from("goals").delete().eq("user_id", user.id),
        supabase.from("monthly_budgets").delete().eq("user_id", user.id),
      ]).catch(() => {});
    }
  }, [user]);

  // Supabase hooks
  const {
    data: realSummary,
    loading: summaryLoading,
    refetch: refetchSummary,
  } = useMonthlySummary(selectedMonth);
  const { data: realHealth, refetch: refetchHealth } =
    useFinancialHealthScore();
  const { data: realEvolution, refetch: refetchEvolution } =
    useMonthlyEvolution(6);
  const { data: realCategories, loading: catsLoading } = useCategories();
  const { data: realDebts } = useDebts();
  const { data: realAccounts, refetch: refetchAccounts } = useAccounts();
  const { data: realGoals } = useGoals();
  const { data: allTransactions, create: createTransaction } = useTransactions();
  const { data: realCreditCards } = useCreditCards();

  // Quick Transaction states
  const [quickType, setQuickType] = useState<"expense" | "income">("expense");
  const [quickAmount, setQuickAmount] = useState("");
  const [quickDescription, setQuickDescription] = useState("");
  const [quickCategoryId, setQuickCategoryId] = useState("");
  const [quickPaymentMethod, setQuickPaymentMethod] = useState("pix");
  const [quickCreditCardId, setQuickCreditCardId] = useState("");
  const [quickAccountId, setQuickAccountId] = useState("");
  const [quickDate, setQuickDate] = useState(
    new Date().toISOString().split("T")[0],
  );
  const [quickSubmitting, setQuickSubmitting] = useState(false);

  const { hideBalance, toggleHideBalance } = usePrivacy();

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCategoryId || !quickAmount) {
      toast.error("Por favor preencha o valor e a categoria.");
      return;
    }
    const amount = parseBRLAmount(quickAmount);
    if (amount <= 0) {
      toast.error("Por favor insira um valor maior que zero.");
      return;
    }

    const isCreditCard = quickPaymentMethod === "credit_card";
    if (!isCreditCard && !quickAccountId) {
      toast.error("Por favor selecione a conta bancária.");
      return;
    }

    setQuickSubmitting(true);
    try {
      if (!useDemo) {
        const selectedAcc = accounts.find((a: any) => a.id === quickAccountId);

        // saldo ajustado dentro de createTransaction (via account_id)
        await createTransaction({
          category_id: quickCategoryId,
          amount,
          date: quickDate,
          type: quickType,
          description: quickDescription.trim() || null,
          is_fixed: false,
          is_credit_card: isCreditCard,
          credit_card_id:
            isCreditCard && quickCreditCardId ? quickCreditCardId : null,
          account_id: !isCreditCard && selectedAcc ? selectedAcc.id : null,
          payment_method: isCreditCard
            ? "Cartão"
            : quickPaymentMethod === "pix"
              ? "PIX"
              : quickPaymentMethod === "cash"
                ? "Dinheiro"
                : quickPaymentMethod === "debit"
                  ? "Débito"
                  : null,
        });

        toast.success("Transação registrada!");

        await Promise.all([
          refetchSummary(),
          refetchHealth(),
          refetchEvolution(),
          refetchAccounts(),
        ]);
      } else {
        toast.info("Transações não são salvas no modo demonstração.");
      }

      setQuickAmount("");
      setQuickDescription("");
      setQuickCategoryId("");
      setQuickPaymentMethod("pix");
      setQuickCreditCardId("");
      setQuickAccountId("");
      setQuickDate(new Date().toISOString().split("T")[0]);
    } catch (err) {
      toast.error("Erro ao salvar transação rápida.");
      console.error(err);
    } finally {
      setQuickSubmitting(false);
    }
  };

  const [ofxOpen, setOfxOpen] = useState(false);
  const [payBillOpen, setPayBillOpen] = useState(false);
  const [payingBill, setPayingBill] = useState<any>(null);
  const [fxRates, setFxRates] = useState<Record<string, number> | null>(null);
  const useDemo = !!user?.is_anonymous;

  const summary = useDemo ? demoMonthlySummary() : (realSummary ?? undefined);
  const health = useDemo ? demoHealthScore : (realHealth ?? undefined);
  const evolution = useDemo ? demoEvolution : (realEvolution ?? []);
  const categories = useDemo ? demoCat : realCategories;
  const debts = useDemo ? demoDebtList : realDebts;
  const accounts = useDemo ? demoAcc : realAccounts;
  const goals = useDemo ? demoGoalList : realGoals;
  const creditCards = useDemo
    ? demoCardList.map((c: any) => ({ ...c, ...computeCardStats(c, c.bills) }))
    : (realCreditCards ?? []);

  const hasForeignCurrency = accounts.some(
    (a: any) => (a.currency || "BRL").toUpperCase() !== "BRL",
  );

  useEffect(() => {
    if (hasForeignCurrency && !fxRates) {
      fetchExchangeRates("BRL")
        .then((res) => setFxRates(res.rates))
        .catch(() => {});
    }
  }, [hasForeignCurrency, fxRates]);

  useDebtNotifications(debts);

  if (isLoading)
    return (
      <DashboardLayout>
        <LoadingSkeleton />
      </DashboardLayout>
    );
  if (!isAuthenticated) {
    navigate("/auth");
    return null;
  }

  const getCategoryName = (categoryId: string) => {
    return (
      categories?.find((c: any) => c.id === categoryId)?.name || "Sem categoria"
    );
  };

  const dismissOnboarding = () => {
    setShowOnboarding(false);
    localStorage.setItem("onboarding-dismissed", "true");
  };

  const accountFx = (acc: any) =>
    calculateFxPerformance({
      balance: acc.balance || 0,
      currency: acc.currency,
      entryRate: acc.exchange_rate,
      rates: fxRates,
    });

  const totalAccountsBalance = accounts.reduce(
    (s: number, a: any) => s + accountFx(a).currentBrlValue,
    0,
  );
  let hasTrackedFx = false;
  const totalFxGainBrl = accounts.reduce((s: number, a: any) => {
    const fx = accountFx(a);
    if (fx.gainBrl !== null) {
      hasTrackedFx = true;
      return s + fx.gainBrl;
    }
    return s;
  }, 0);
  // Para o patrimônio, dívidas que são pagas via fatura de cartão não entram
  // de novo (o valor já aparece no cartão) — evita contagem dupla.
  const totalDebtsStandalone = debts
    .filter((d: any) => !d.is_paid && !d.credit_card_id)
    .reduce((s: number, d: any) => s + d.remaining_amount, 0);
  const netWorth = totalAccountsBalance - totalDebtsStandalone;

  const formatCurrency = (v: number) => {
    return (
      <PrivacyValue>
        {v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
      </PrivacyValue>
    );
  };

  // Future Month Projection calculations
  const isFutureMonth = selectedMonth > defaultMonth;
  const selectedMonthLabel = MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label || selectedMonth;

  const projectedFixedIncome = (allTransactions ?? [])
    .filter((t) => t.is_fixed && t.type === "income")
    .reduce((s, t) => s + t.amount, 0);

  const projectedFixedExpenses = (allTransactions ?? [])
    .filter((t) => t.is_fixed && t.type === "expense")
    .reduce((s, t) => s + t.amount, 0);

  const projectedCardBills = creditCards.reduce((sum: number, card: any) => {
    const b = (card.bills ?? []).find((bill: any) => bill.month === selectedMonth);
    if (!b) return sum;
    const billTotal = Number(b.total_amount) + Number(b.rollover_amount ?? 0) - Number(b.paid_amount ?? 0);
    return sum + Math.max(0, billTotal);
  }, 0);

  const displayIncome = (summary?.totalIncome ?? 0) > 0 ? summary!.totalIncome : projectedFixedIncome;
  const displayExpenses = (summary?.totalExpenses ?? 0) > 0
    ? summary!.totalExpenses
    : (projectedFixedExpenses + projectedCardBills);
  const displayBalance = displayIncome - displayExpenses;

  return (
    <DashboardLayout>
      <div className="space-y-8">
        {isFutureMonth && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl border border-primary/30 bg-primary/10 dark:bg-primary/15 p-5 space-y-3 shadow-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-primary shrink-0" />
                <h3 className="text-sm font-bold text-foreground">
                  Projeção Financeira Futura — {selectedMonthLabel}
                </h3>
              </div>
              <span className="w-fit px-2.5 py-1 text-[10px] font-bold rounded-full bg-primary/20 text-primary uppercase tracking-wide">
                Modo Planejamento
              </span>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Você está visualizando a estimativa financeira para <strong>{selectedMonthLabel}</strong>. 
              Com base nos seus <strong>gastos fixos</strong> ({formatCurrency(projectedFixedExpenses)}) e <strong>faturas de cartão de crédito</strong> ({formatCurrency(projectedCardBills)}), 
              seus compromissos previstos somam <strong className="text-foreground">{formatCurrency(projectedFixedExpenses + projectedCardBills)}</strong>.
            </p>

            <div className="grid sm:grid-cols-3 gap-3 pt-2">
              <div className="p-3 rounded-xl bg-card border border-border/60">
                <span className="text-[10px] font-semibold text-muted-foreground block uppercase tracking-wider">Receita Fixa Prevista</span>
                <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatCurrency(projectedFixedIncome)}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-card border border-border/60">
                <span className="text-[10px] font-semibold text-muted-foreground block uppercase tracking-wider">Gastos Fixos + Faturas</span>
                <span className="text-sm font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                  {formatCurrency(projectedFixedExpenses + projectedCardBills)}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-card border border-border/60">
                <span className="text-[10px] font-semibold text-muted-foreground block uppercase tracking-wider">Saldo Livre / Disponível</span>
                <span className={`text-sm font-bold tabular-nums ${projectedFixedIncome - (projectedFixedExpenses + projectedCardBills) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                  {formatCurrency(projectedFixedIncome - (projectedFixedExpenses + projectedCardBills))}
                </span>
              </div>
            </div>
          </motion.div>
        )}
        {(user?.is_anonymous || useDemo) && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl border border-amber-500/30 bg-amber-500/10 dark:bg-amber-500/15 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs"
          >
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200">
                    Modo de Demonstração (Dados 100% Fictícios)
                  </h3>
                  <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200 uppercase tracking-wide">
                    Jan a Ago 2026
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  Você está navegando em uma <strong>conta de testes de demonstração</strong> com simulação completa de transações, cartões, dívidas e metas. 
                  Para iniciar com suas finanças reais, acesse Configurações e selecione "Redefinir Conta".
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 pt-1 sm:pt-0">
              <a href="/settings" className="w-full sm:w-auto">
                <button className="w-full sm:w-auto px-3.5 py-2 text-xs font-semibold rounded-xl bg-amber-500 text-amber-950 hover:bg-amber-400 transition-colors shadow-xs">
                  Redefinir / Começar do Zero
                </button>
              </a>
            </div>
          </motion.div>
        )}

        {showOnboarding && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-4 relative"
          >
            <button
              onClick={dismissOnboarding}
              className="absolute top-3 right-3 text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            <div className="flex items-start gap-3 pr-6">
              <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center shrink-0">
                <Info className="w-4 h-4 text-primary-foreground" />
              </div>
              <div>
                <p className="text-sm font-semibold mb-1">
                  Bem-vindo ao Zenfi! 🎉
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Aqui você pode controlar suas{" "}
                  <strong>receitas e despesas</strong>, definir{" "}
                  <strong>orçamentos</strong>, acompanhar{" "}
                  <strong>cartões de crédito</strong>,{" "}
                  <strong>investimentos</strong>, <strong>dívidas</strong>,
                  <strong> contas bancárias</strong> e{" "}
                  <strong>metas financeiras</strong>. Tudo de forma simples e
                  gratuita.
                </p>
                <div className="flex items-center gap-3 mt-3">
                  <a
                    href="/transactions"
                    className="text-[10px] underline hover:text-foreground text-muted-foreground transition-colors"
                  >
                    Adicionar transações
                  </a>
                  <a
                    href="/categories"
                    className="text-[10px] underline hover:text-foreground text-muted-foreground transition-colors"
                  >
                    Criar categorias
                  </a>
                  <button
                    onClick={dismissOnboarding}
                    className="text-[10px] underline hover:text-foreground text-muted-foreground transition-colors"
                  >
                    Dispensar
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {useDemo && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-sm bg-secondary/50 text-[10px] text-muted-foreground">
            <Info className="w-3 h-3 shrink-0" />
            <span>Modo demonstração — dados fictícios para exploração.</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          {(() => {
            const activeDebts = debts.filter((d: any) => !d.is_paid);
            const overdue = activeDebts.filter(
              (d: any) => debtNextDue(d, now).overdue,
            );
            const dueSoon = activeDebts.filter((d: any) => {
              const { daysUntil, overdue: isOver } = debtNextDue(d, now);
              return daysUntil >= 0 && daysUntil <= 7 && !isOver;
            });

            if (!activeDebts.length) return null;

            return (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`rounded-sm border px-4 py-3 flex-1 ${overdue.length > 0 ? "border-destructive/30 bg-destructive/5" : dueSoon.length > 0 ? "border-warning/30 bg-warning/5" : "border-success/30 bg-success/5"}`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-8 h-8 rounded-sm flex items-center justify-center shrink-0 ${overdue.length > 0 ? "bg-destructive/10" : dueSoon.length > 0 ? "bg-warning/10" : "bg-success/10"}`}
                  >
                    {overdue.length > 0 ? (
                      <span className="text-destructive text-sm font-bold">
                        !
                      </span>
                    ) : dueSoon.length > 0 ? (
                      <Calendar className="w-4 h-4 text-warning" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-success" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    {overdue.length > 0 && (
                      <>
                        <p className="text-xs font-medium text-destructive">
                          {overdue.length} dívida
                          {overdue.length !== 1 ? "s" : ""} atrasada
                          {overdue.length !== 1 ? "s" : ""}
                        </p>
                        <div className="mt-1.5 space-y-1">
                          {overdue.slice(0, 3).map((d: any) => (
                            <div
                              key={d.id}
                              className="flex items-center justify-between text-[10px]"
                            >
                              <span className="text-muted-foreground truncate">
                                {d.creditor}
                              </span>
                              <span className="tabular-nums text-destructive font-medium ml-2 shrink-0">
                                <PrivacyValue>
                                  {d.remaining_amount.toLocaleString("pt-BR", {
                                    style: "currency",
                                    currency: "BRL",
                                  })}
                                </PrivacyValue>
                              </span>
                            </div>
                          ))}
                          {overdue.length > 3 && (
                            <p className="text-[10px] text-muted-foreground">
                              e mais {overdue.length - 3}...
                            </p>
                          )}
                        </div>
                      </>
                    )}
                    {overdue.length === 0 && dueSoon.length > 0 && (
                      <>
                        <p className="text-xs font-medium text-warning">
                          {dueSoon.length} dívida
                          {dueSoon.length !== 1 ? "s" : ""} vence
                          {dueSoon.length === 1 ? "" : "m"} nos próximos 7 dias
                        </p>
                        <div className="mt-1.5 space-y-1">
                          {dueSoon.slice(0, 3).map((d: any) => {
                            const daysUntil = debtNextDue(d, now).daysUntil;
                            const dayLabel =
                              daysUntil === 0
                                ? "hoje"
                                : daysUntil === 1
                                  ? "amanhã"
                                  : `em ${daysUntil} dias`;
                            return (
                              <div
                                key={d.id}
                                className="flex items-center justify-between text-[10px]"
                              >
                                <span className="text-muted-foreground truncate">
                                  {d.creditor} · {dayLabel}
                                </span>
                                <span className="tabular-nums font-medium ml-2 shrink-0">
                                  <PrivacyValue>
                                    {d.remaining_amount.toLocaleString("pt-BR", {
                                      style: "currency",
                                      currency: "BRL",
                                    })}
                                  </PrivacyValue>
                                </span>
                              </div>
                            );
                          })}
                          {dueSoon.length > 3 && (
                            <p className="text-[10px] text-muted-foreground">
                              e mais {dueSoon.length - 3}...
                            </p>
                          )}
                        </div>
                      </>
                    )}
                    {overdue.length === 0 && dueSoon.length === 0 && (
                      <p className="text-xs font-medium text-success">
                        Todas as dívidas em dia! 🎉
                      </p>
                    )}
                    <a
                      href="/debts"
                      className="text-[10px] text-muted-foreground underline hover:text-foreground transition-colors mt-1.5 inline-block"
                    >
                      Ver todas as dívidas
                    </a>
                  </div>
                </div>
              </motion.div>
            );
          })()}

        </div>

        {/* ========================================================================= */}
        {/* 1. HERO BANNER PRINCIPAL (Saldo Total & Patrimônio Líquido - Top Focus) */}
        {/* ========================================================================= */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-br from-card via-card to-primary/10 p-6 sm:p-8 shadow-sm group"
        >
          {/* Background Decorative Element */}
          <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-primary/10 blur-3xl pointer-events-none" />

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
            {/* Left: Greeting & Main Balances */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Saldo Total em Conta
                </span>
                <button
                  onClick={toggleHideBalance}
                  className="p-1 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                  title={hideBalance ? "Exibir valores" : "Ocultar valores"}
                >
                  {hideBalance ? (
                    <EyeOff className="w-4 h-4 text-primary" />
                  ) : (
                    <Eye className="w-4 h-4 text-muted-foreground" />
                  )}
                </button>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-primary/15 text-primary font-bold">
                  {MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label || selectedMonth}
                </span>
              </div>

              {/* Big Main Balance */}
              <div className="flex items-baseline gap-3 flex-wrap">
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight tabular-nums text-foreground">
                  {formatCurrency(totalAccountsBalance)}
                </h1>
              </div>

              {/* Patrimônio Líquido Subtext */}
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground pt-0.5">
                <span className="flex items-center gap-1.5 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                  Patrimônio Líquido: <strong className="text-foreground">{formatCurrency(netWorth)}</strong>
                </span>
                <span>·</span>
                <span>{accounts.length} conta(s) ativa(s)</span>
                {hasTrackedFx && fxRates && Math.abs(totalFxGainBrl) >= 0.005 && (
                  <>
                    <span>·</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                        totalFxGainBrl >= 0
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                      }`}
                    >
                      Câmbio: {totalFxGainBrl >= 0 ? "+" : "-"}
                      {formatCurrency(Math.abs(totalFxGainBrl))}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Right: Month Selector & Quick Bank Badges */}
            <div className="flex flex-col items-start md:items-end gap-3 shrink-0">
              <div className="flex items-center gap-2 w-full md:w-auto">
                <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                  <SelectTrigger className="w-full md:w-[235px] h-10 text-xs rounded-xl bg-background/80 border-border/80 shadow-xs font-semibold">
                    <SelectValue placeholder="Selecione o mês" />
                  </SelectTrigger>
                  <SelectContent>
                    {MONTH_OPTIONS.map((m) => (
                      <SelectItem key={m.value} value={m.value} className="text-xs">
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Quick Account Chips */}
              {accounts && accounts.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap max-w-md md:justify-end">
                  {accounts.slice(0, 3).map((acc: any) => (
                    <div
                      key={acc.id}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-background/90 border border-border/60 text-[11px] font-semibold text-muted-foreground shadow-2xs"
                    >
                      <div
                        className="w-3.5 h-3.5 rounded-md flex items-center justify-center shrink-0"
                        style={{ backgroundColor: acc.color }}
                      >
                        <BankLogo bankKeyOrName={acc.name} type={acc.type} className="w-2.5 h-2.5 text-white" />
                      </div>
                      <span className="truncate max-w-[80px]">{acc.name}</span>
                      <span className="text-foreground font-bold tabular-nums">
                        <PrivacyValue>
                          {formatCurrencyValue(acc.balance, acc.currency || "BRL")}
                        </PrivacyValue>
                      </span>
                    </div>
                  ))}
                  {accounts.length > 3 && (
                    <a
                      href="/accounts"
                      className="text-[10px] text-primary font-bold hover:underline px-1"
                    >
                      +{accounts.length - 3} mais
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </motion.div>

        {/* ========================================================================= */}
        {/* 2. BARRA DE AÇÕES RÁPIDAS (Quick Actions Hub Bar) */}
        {/* ========================================================================= */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={openQuickTransaction}
            className="h-10 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center gap-2 transition-all hover:scale-105 active:scale-95 shadow-sm shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nova Transação</span>
          </button>

          <button
            onClick={openTransfer}
            className="h-10 px-3.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-900 dark:text-cyan-300 border border-cyan-500/30 text-xs font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4 text-cyan-500" />
            <span>Transferência</span>
          </button>

          <button
            onClick={() => setOfxOpen(true)}
            className="h-10 px-3.5 rounded-xl bg-secondary hover:bg-secondary/80 text-foreground border border-border/80 text-xs font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
          >
            <FileText className="w-4 h-4 text-primary" />
            <span>Importar OFX</span>
          </button>

          <button
            onClick={openCalendar}
            className="h-10 px-3.5 rounded-xl bg-secondary hover:bg-secondary/80 text-foreground border border-border/80 text-xs font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-blue-500" />
            <span>Calendário</span>
          </button>

          <button
            onClick={openSubscriptions}
            className="h-10 px-3.5 rounded-xl bg-secondary hover:bg-secondary/80 text-foreground border border-border/80 text-xs font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-purple-500" />
            <span>Assinaturas</span>
          </button>

          <button
            onClick={openCalculator}
            className="h-10 px-3.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
          >
            <Calculator className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Calculadora</span>
          </button>

          <button
            onClick={openSimulator}
            className="h-10 px-3.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 dark:text-amber-300 border border-amber-500/30 text-xs font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-amber-500" />
            <span>Simular Compra</span>
          </button>
        </div>

        {/* ========================================================================= */}
        {/* 3. 4 CARDS INDICADORES FINANCEIROS PRINCIPAIS */}
        {/* ========================================================================= */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Resultado do Mês */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="p-5 rounded-2xl border bg-card hover:border-primary/40 transition-all shadow-xs relative overflow-hidden group"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Resultado do Mês
              </span>
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${(summary?.balance ?? 0) >= 0 ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-destructive/10 text-destructive"}`}>
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <p className={`text-2xl font-bold tracking-tight tabular-nums ${(summary?.balance ?? 0) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>
              {formatCurrency(summary?.balance ?? 0)}
            </p>
            <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-border/40 text-[11px] text-muted-foreground">
              <span>Taxa de poupança: {(summary?.savingsRate ?? 0).toFixed(0)}%</span>
              <a href="/reports" className="text-primary font-medium hover:underline flex items-center gap-0.5">
                Relatórios →
              </a>
            </div>
          </motion.div>

          {/* Receitas (Entradas) */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="p-5 rounded-2xl border bg-card hover:border-emerald-500/40 transition-all shadow-xs relative overflow-hidden group"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Entradas (Receitas)
              </span>
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ArrowUp className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCurrency(summary?.totalIncome || 0)}
            </p>
            <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-border/40 text-[11px] text-muted-foreground">
              <span>No mês selecionado</span>
              <a href="/transactions" className="text-emerald-600 dark:text-emerald-400 font-medium hover:underline">
                Detalhes →
              </a>
            </div>
          </motion.div>

          {/* Despesas (Saídas) */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className="p-5 rounded-2xl border bg-card hover:border-rose-500/40 transition-all shadow-xs relative overflow-hidden group"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Saídas (Despesas)
              </span>
              <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <ArrowDown className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-bold tracking-tight tabular-nums text-rose-600 dark:text-rose-400">
              {formatCurrency(summary?.totalExpenses || 0)}
            </p>
            <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-border/40 text-[11px] text-muted-foreground">
              <span>No mês selecionado</span>
              <a href="/transactions" className="text-rose-600 dark:text-rose-400 font-medium hover:underline">
                Detalhes →
              </a>
            </div>
          </motion.div>

          {/* Cartões de Crédito */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="p-5 rounded-2xl border bg-card hover:border-purple-500/40 transition-all shadow-xs relative overflow-hidden group"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Cartões de Crédito
              </span>
              <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-bold tracking-tight tabular-nums text-purple-600 dark:text-purple-400">
              {formatCurrency(summary?.creditCardExpenses || 0)}
            </p>
            <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-border/40 text-[11px] text-muted-foreground">
              <span>Faturas em aberto</span>
              <a href="/credit-cards" className="text-purple-600 dark:text-purple-400 font-medium hover:underline">
                Ver faturas →
              </a>
            </div>
          </motion.div>
        </div>

        {/* ========================================================================= */}
        {/* 4. BURN-RATE PACE ALERT & MONTH COMPARISON GRID */}
        {/* ========================================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <BurnRateCard
            totalIncome={displayIncome}
            totalExpenses={displayExpenses}
            selectedMonth={selectedMonth}
          />
          <MonthComparisonCard selectedMonth={selectedMonth} />
        </div>

        {/* ========================================================================= */}
        {/* 5. MAIN ANALYTICS & ACCOUNTS DASHBOARD (2 Columns Grid) */}
        {/* ========================================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left Column (lg:col-span-2) — Balanço & Categorias */}
          <div className="lg:col-span-2 space-y-6">
            {/* Balanço & Evolução Mensal Chart */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="p-6 rounded-2xl border bg-card shadow-xs"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-bold tracking-tight">Balanço & Evolução Mensal</h3>
                  <p className="text-xs text-muted-foreground">Comparativo de entradas e saídas ao longo dos meses</p>
                </div>
                <div className="flex items-center gap-4 text-xs font-semibold">
                  <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Receitas
                  </span>
                  <span className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Despesas
                  </span>
                </div>
              </div>
              {evolution && evolution.length > 0 && evolution.some((e: any) => e.income > 0 || e.expenses > 0) ? (
                <ResponsiveContainer width="100%" height={240}>
                  <AreaChart data={evolution}>
                    <defs>
                      <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="expenseGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.92 0 0)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "oklch(0.55 0 0)" }} axisLine={false} tickLine={false} dy={8} />
                    <YAxis tick={{ fontSize: 11, fill: "oklch(0.55 0 0)" }} axisLine={false} tickLine={false} dx={-4} tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v.toFixed(0))} />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        return (
                          <div className="rounded-xl border bg-card px-3 py-2 text-xs shadow-md">
                            <p className="font-semibold mb-1.5">{label}</p>
                            {payload.map((entry: any) => (
                              <div key={entry.name} className="flex items-center justify-between gap-4 py-0.5">
                                <div className="flex items-center gap-1.5">
                                  <div className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
                                  <span className="text-muted-foreground">{entry.name === "income" ? "Receitas" : "Despesas"}</span>
                                </div>
                                <span className="tabular-nums font-semibold">{formatCurrency(entry.value)}</span>
                              </div>
                            ))}
                          </div>
                        );
                      }}
                    />
                    <Area type="monotone" dataKey="income" stroke="#10b981" fill="url(#incomeGrad)" strokeWidth={2.5} dot={false} activeDot={{ r: 5, fill: "#10b981" }} />
                    <Area type="monotone" dataKey="expenses" stroke="#f43f5e" fill="url(#expenseGrad)" strokeWidth={2.5} dot={false} activeDot={{ r: 5, fill: "#f43f5e" }} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-xs text-muted-foreground text-center py-12">
                  Adicione transações nos meses anteriores para acompanhar a evolução gráfica.
                </p>
              )}
            </motion.div>

            {/* Despesas por Categoria (Donut Chart & Breakdown) */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 }}
              className="p-6 rounded-2xl border bg-card shadow-xs"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-bold tracking-tight">Despesas por Categoria</h3>
                  <p className="text-xs text-muted-foreground">Distribuição dos seus gastos do mês atual</p>
                </div>
                <a href="/categories" className="text-xs text-primary font-semibold hover:underline">
                  Gerenciar categorias →
                </a>
              </div>
              {summary && summary.expensesByCategory.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie
                        data={summary.expensesByCategory.map((item: any) => ({
                          name: item.category.name,
                          value: item.total,
                          color: item.category.color,
                        }))}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={88}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {summary.expensesByCategory.map((item: any) => (
                          <Cell key={item.category.id} fill={item.category.color} stroke="none" />
                        ))}
                      </Pie>
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const data = payload[0].payload;
                          return (
                            <div className="rounded-xl border bg-card px-3 py-2 text-xs shadow-md">
                              <p className="font-semibold mb-1">{data.name}</p>
                              <p className="text-muted-foreground font-bold">{formatCurrency(data.value)}</p>
                            </div>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="space-y-2.5">
                    {summary.expensesByCategory.slice(0, 5).map((item: any) => {
                      const totalExp = summary.totalExpenses || 1;
                      const pct = Math.round((item.total / totalExp) * 100);
                      return (
                        <div key={item.category.id} className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-3 h-3 rounded-md shrink-0" style={{ backgroundColor: item.category.color }} />
                            <span className="font-medium truncate">{item.category.name}</span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-muted-foreground font-mono text-[11px]">{pct}%</span>
                            <span className="font-semibold tabular-nums">{formatCurrency(item.total)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground text-center py-12">
                  Nenhuma despesa registrada no mês selecionado.
                </p>
              )}
            </motion.div>
          </div>

          {/* Right Column (lg:col-span-1) — Contas Bancárias & Cartões Ativos */}
          <div className="lg:col-span-1 space-y-6">
            {/* Contas Bancárias & Benefícios List Widget */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.18 }}
              className="p-6 rounded-2xl border bg-card shadow-xs"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-bold tracking-tight flex items-center gap-2">
                    <Landmark className="w-4 h-4 text-primary" />
                    Suas Contas & Benefícios
                  </h3>
                  <p className="text-xs text-muted-foreground">Saldos disponíveis atualizados</p>
                </div>
                <a href="/accounts" className="text-xs text-primary font-semibold hover:underline">
                  Todas →
                </a>
              </div>

              {accounts && accounts.length > 0 ? (
                <div className="space-y-3">
                  {accounts.map((acc: any) => {
                    const fx = accountFx(acc);
                    const cur = (acc.currency || "BRL").toUpperCase();
                    return (
                      <div
                        key={acc.id}
                        className="p-3 rounded-xl border border-border/60 bg-background flex items-center justify-between gap-3 hover:border-primary/40 transition-all"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-2xs"
                            style={{ backgroundColor: acc.color }}
                          >
                            <BankLogo bankKeyOrName={acc.name} type={acc.type} className="w-4 h-4 text-white" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{acc.name}</p>
                            <p className="text-[10px] text-muted-foreground truncate">
                              {acc.type === "checking"
                                ? "Conta Corrente"
                                : acc.type === "savings"
                                  ? "Poupança"
                                  : acc.type?.startsWith("benefit_")
                                    ? "Vale / Benefício"
                                    : "Conta Bancária"}
                              {fx.isForeign && ` · ${cur}`}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-bold tabular-nums">
                            <PrivacyValue>
                              {formatCurrencyValue(acc.balance, cur)}
                            </PrivacyValue>
                          </p>
                          {fx.isForeign && fx.currentRate && (
                            <p className="text-[10px] text-muted-foreground tabular-nums flex items-center justify-end gap-1">
                              <span>≈ {formatCurrency(fx.currentBrlValue)}</span>
                              {fx.gainPct !== null && (
                                <span
                                  className={`font-bold ${
                                    fx.gainPct >= 0
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-rose-600 dark:text-rose-400"
                                  }`}
                                >
                                  ({fx.gainPct >= 0 ? "+" : ""}
                                  {fx.gainPct.toFixed(1)}%)
                                </span>
                              )}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-6 text-xs text-muted-foreground">
                  Nenhum cartão ou conta cadastrada. <a href="/accounts" className="text-primary underline">Cadastrar conta</a>
                </div>
              )}
            </motion.div>

            {/* Cartões de Crédito Ativos Widget */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="p-6 rounded-2xl border bg-card shadow-xs"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-bold tracking-tight flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-purple-500" />
                    Cartões de Crédito
                  </h3>
                  <p className="text-xs text-muted-foreground">Faturas e limites disponíveis</p>
                </div>
                <a href="/credit-cards" className="text-xs text-primary font-semibold hover:underline">
                  Gerenciar →
                </a>
              </div>
              {creditCards.length > 0 ? (
                <div className="space-y-3">
                  {creditCards.map((card: any) => {
                    const bill = card.currentBill;
                    const billOpen = bill
                      ? Math.max(
                          0,
                          Number(bill.total_amount) +
                            Number(bill.rollover_amount ?? 0) -
                            Number(bill.paid_amount ?? 0),
                        )
                      : 0;
                    const dias = bill ? cardDaysUntil(bill.due_date) : null;
                    const dueTxt =
                      dias == null
                        ? `Vence dia ${card.due_day}`
                        : dias < 0
                          ? `Venceu há ${-dias}d`
                          : dias === 0
                            ? "Vence hoje"
                            : dias === 1
                              ? "Vence amanhã"
                              : `Vence em ${dias} dias`;
                    return (
                      <div key={card.id} className="p-3.5 rounded-xl border border-border/60 bg-background">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-2xs" style={{ backgroundColor: card.color }}>
                              <BankLogo bankKeyOrName={card.name} className="w-4 h-4 text-white" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate">{card.name}</p>
                              <p className={`text-[10px] ${dias != null && dias <= 3 ? "text-warning font-medium" : "text-muted-foreground"}`}>
                                {dueTxt}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-bold text-purple-600 dark:text-purple-400 tabular-nums">
                              {formatCurrency(billOpen)}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              Disp.: {formatCurrency(card.available ?? Math.max(0, card.limit - (card.used ?? 0)))}
                            </p>
                          </div>
                        </div>
                        {billOpen > 0 && !bill?.is_paid && (
                          <button
                            onClick={() => {
                              setPayingBill(bill);
                              setPayBillOpen(true);
                            }}
                            className="mt-2.5 w-full text-[11px] font-semibold py-1.5 rounded-lg border border-purple-500/30 text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 transition-colors"
                          >
                            Pagar fatura
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-6 text-xs text-muted-foreground">
                  Nenhum cartão de crédito cadastrado. <a href="/credit-cards" className="text-primary underline">Adicionar cartão</a>
                </div>
              )}
            </motion.div>
          </div>
        </div>
      </div>

      {user && (
        <OnboardingModal
          user={user}
          open={onboardingOpen}
          onComplete={handleOnboardingComplete}
        />
      )}

      <OFXImportModal
        open={ofxOpen}
        onOpenChange={setOfxOpen}
        onSuccess={() => {
          refetchSummary();
          refetchHealth();
          refetchEvolution();
          refetchAccounts();
        }}
      />

      <PayBillModal
        open={payBillOpen}
        onOpenChange={(o) => {
          setPayBillOpen(o);
          if (!o) setPayingBill(null);
        }}
        bill={payingBill}
        cardName={
          creditCards.find(
            (c: any) => c.id === payingBill?.credit_card_id,
          )?.name
        }
        onPaid={() => {
          refetchSummary();
          refetchHealth();
          refetchAccounts();
        }}
      />
    </DashboardLayout>
  );
}
