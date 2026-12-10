import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SUPPORTED_CURRENCIES,
  convertCurrency,
  fetchExchangeRates,
  formatCurrencyValue,
  type ExchangeRatesResult,
} from "@/lib/currency";
import { ArrowLeftRight, RefreshCw, Globe } from "lucide-react";
import { toast } from "sonner";

interface CurrencyConverterModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialFrom?: string;
  initialTo?: string;
}

const POPULAR_PAIRS: Array<[string, string]> = [
  ["USD", "BRL"],
  ["EUR", "BRL"],
  ["GBP", "BRL"],
  ["ARS", "BRL"],
];

export function CurrencyConverterModal({
  open,
  onOpenChange,
  initialFrom = "USD",
  initialTo = "BRL",
}: CurrencyConverterModalProps) {
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [amountStr, setAmountStr] = useState("100");
  const [fx, setFx] = useState<ExchangeRatesResult | null>(null);
  const [loading, setLoading] = useState(false);

  const loadRates = async (force = false) => {
    setLoading(true);
    try {
      const data = await fetchExchangeRates("BRL", force);
      setFx(data);
    } catch (err: any) {
      toast.error(err?.message ?? "Erro ao buscar cotações.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setFrom(initialFrom);
      setTo(initialTo);
      if (!fx) loadRates(false);
    }
  }, [open]);

  const numericAmount = Number(amountStr.replace(",", ".")) || 0;
  const converted = fx ? convertCurrency(numericAmount, from, to, fx.rates) : 0;
  const unitRate = fx ? convertCurrency(1, from, to, fx.rates) : 0;
  const inverseRate = fx ? convertCurrency(1, to, from, fx.rates) : 0;

  const swap = () => {
    setFrom(to);
    setTo(from);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px] p-5 rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Globe className="w-4 h-4" />
            </span>
            Cotação do Dia & Conversor
          </DialogTitle>
          <DialogDescription className="text-xs">
            Simule na hora a conversão de qualquer moeda para qualquer moeda com a cotação atualizada.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Atalhos rápidos */}
          <div className="flex flex-wrap gap-1.5">
            {POPULAR_PAIRS.map(([a, b]) => (
              <button
                key={`${a}-${b}`}
                type="button"
                onClick={() => {
                  setFrom(a);
                  setTo(b);
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  from === a && to === b
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-secondary/50 hover:bg-secondary text-muted-foreground border-border/60"
                }`}
              >
                {a} → {b}
                {fx && (
                  <span className="ml-1 opacity-80 tabular-nums">
                    ({convertCurrency(1, a, b, fx.rates).toFixed(2)})
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Valor + Moeda de origem */}
          <div className="grid grid-cols-5 gap-2 items-end">
            <div className="col-span-2">
              <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">
                Valor
              </label>
              <Input
                type="number"
                min="0"
                step="any"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="h-10 text-sm font-semibold rounded-xl tabular-nums"
              />
            </div>

            <div className="col-span-3">
              <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">
                De
              </label>
              <Select value={from} onValueChange={setFrom}>
                <SelectTrigger className="h-10 text-xs rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <SelectItem key={c.code} value={c.code} className="text-xs">
                      {c.flag} {c.code} — {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Inverter + Moeda de destino */}
          <div className="flex items-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={swap}
              title="Inverter moedas"
              className="h-10 w-10 shrink-0 rounded-xl"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </Button>
            <div className="flex-1">
              <label className="text-[11px] font-semibold text-muted-foreground mb-1 block">
                Para
              </label>
              <Select value={to} onValueChange={setTo}>
                <SelectTrigger className="h-10 text-xs rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <SelectItem key={c.code} value={c.code} className="text-xs">
                      {c.flag} {c.code} — {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Resultado */}
          <div className="p-4 rounded-2xl border border-primary/25 bg-primary/5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{formatCurrencyValue(numericAmount, from)} equivale a</span>
              <button
                type="button"
                onClick={() => loadRates(true)}
                disabled={loading}
                className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
                Atualizar
              </button>
            </div>
            <p className="text-2xl font-extrabold tracking-tight tabular-nums text-foreground">
              {fx ? formatCurrencyValue(converted, to) : "Carregando..."}
            </p>
            {fx && (
              <div className="pt-1 text-[11px] text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-t border-border/40">
                <span className="tabular-nums">
                  1 {from} = {unitRate.toFixed(4)} {to} · 1 {to} = {inverseRate.toFixed(4)} {from}
                </span>
                <span className="text-[10px] opacity-75">Fonte: {fx.source}</span>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
