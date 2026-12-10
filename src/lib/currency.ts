/**
 * Serviço de cotações diárias e conversão multi-moeda usando APIs públicas
 * gratuitas e sem necessidade de chave (open.er-api.com com fallback Frankfurter).
 */

export interface CurrencyInfo {
  code: string;
  name: string;
  flag: string;
}

export const SUPPORTED_CURRENCIES: CurrencyInfo[] = [
  { code: "BRL", name: "Real Brasileiro", flag: "🇧🇷" },
  { code: "USD", name: "Dólar Americano", flag: "🇺🇸" },
  { code: "EUR", name: "Euro", flag: "🇪🇺" },
  { code: "GBP", name: "Libra Esterlina", flag: "🇬🇧" },
  { code: "ARS", name: "Peso Argentino", flag: "🇦🇷" },
  { code: "CLP", name: "Peso Chileno", flag: "🇨🇱" },
  { code: "UYU", name: "Peso Uruguaio", flag: "🇺🇾" },
  { code: "PYG", name: "Guarani Paraguaio", flag: "🇵🇾" },
  { code: "CAD", name: "Dólar Canadense", flag: "🇨🇦" },
  { code: "AUD", name: "Dólar Australiano", flag: "🇦🇺" },
  { code: "CHF", name: "Franco Suíço", flag: "🇨🇭" },
  { code: "JPY", name: "Iene Japonês", flag: "🇯🇵" },
  { code: "CNY", name: "Yuan Chinês", flag: "🇨🇳" },
  { code: "MXN", name: "Peso Mexicano", flag: "🇲🇽" },
];

export interface ExchangeRatesResult {
  base: string;
  rates: Record<string, number>;
  updatedAt: string;
  source: string;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const memCache = new Map<string, { ts: number; data: ExchangeRatesResult }>();

export async function fetchExchangeRates(
  base = "BRL",
  forceRefresh = false,
): Promise<ExchangeRatesResult> {
  const key = base.toUpperCase();
  const now = Date.now();

  if (!forceRefresh) {
    const mem = memCache.get(key);
    if (mem && now - mem.ts < CACHE_TTL_MS) return mem.data;

    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(`zenfi_fx_${key}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.ts && now - parsed.ts < CACHE_TTL_MS && parsed?.data?.rates) {
            memCache.set(key, parsed);
            return parsed.data;
          }
        }
      } catch {
        // ignore cache errors
      }
    }
  }

  let result: ExchangeRatesResult | null = null;

  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${key}`);
    if (res.ok) {
      const json: any = await res.json();
      if (json?.result === "success" && json?.rates) {
        result = {
          base: key,
          rates: { ...json.rates, [key]: 1 },
          updatedAt: json.time_last_update_utc || new Date().toISOString(),
          source: "ExchangeRate-API",
        };
      }
    }
  } catch {
    // try fallback
  }

  if (!result) {
    const res = await fetch(`https://api.frankfurter.dev/v1/latest?base=${key}`);
    if (!res.ok) {
      throw new Error("Não foi possível obter as cotações do dia.");
    }
    const json: any = await res.json();
    result = {
      base: key,
      rates: { ...(json?.rates ?? {}), [key]: 1 },
      updatedAt: json?.date || new Date().toISOString(),
      source: "Frankfurter (BCE)",
    };
  }

  const entry = { ts: now, data: result };
  memCache.set(key, entry);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(`zenfi_fx_${key}`, JSON.stringify(entry));
    } catch {
      // ignore storage quota errors
    }
  }

  return result;
}

/**
 * Converte um valor entre quaisquer duas moedas usando um mapa de taxas
 * relativo a uma moeda base comum (ex.: base BRL).
 */
export function convertCurrency(
  amount: number,
  from: string,
  to: string,
  rates: Record<string, number>,
): number {
  if (!Number.isFinite(amount)) return 0;
  const f = from.toUpperCase();
  const t = to.toUpperCase();
  if (f === t) return amount;
  const rFrom = rates[f];
  const rTo = rates[t];
  if (!rFrom || !rTo) return 0;
  return amount * (rTo / rFrom);
}

export function formatCurrencyValue(amount: number, currency = "BRL"): string {
  const code = (currency || "BRL").toUpperCase();
  try {
    return Number(amount || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: code,
      maximumFractionDigits: code === "JPY" || code === "PYG" ? 0 : 2,
    });
  } catch {
    return `${code} ${Number(amount || 0).toFixed(2)}`;
  }
}

export function getCurrencyMeta(code?: string | null): CurrencyInfo {
  const c = (code || "BRL").toUpperCase();
  return (
    SUPPORTED_CURRENCIES.find((x) => x.code === c) ?? {
      code: c,
      name: c,
      flag: "💱",
    }
  );
}

export interface FxPerformance {
  isForeign: boolean;
  currentRate: number | null; // BRL por 1 unidade da moeda
  currentBrlValue: number;
  costBrlValue: number | null;
  gainBrl: number | null;
  gainPct: number | null;
}

/** Interpreta cotação digitada pelo usuário ("5,25" ou "5.25"). */
export function parseExchangeRate(input: string): number | null {
  const cleaned = (input ?? "").replace(/[^\d.,]/g, "").trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  if (cleaned.includes(",") && cleaned.includes(".")) {
    // Ex.: "1.234,56" -> remove separador de milhar "." e troca "," por "."
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (cleaned.includes(",")) {
    normalized = cleaned.replace(",", ".");
  }

  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

/**
 * Calcula o valor atual em BRL da conta estrangeira e o lucro/prejuízo cambial
 * comparado à cotação de entrada informada pelo usuário.
 */
export function calculateFxPerformance(params: {
  balance: number;
  currency?: string | null;
  entryRate?: number | null;
  rates?: Record<string, number> | null;
}): FxPerformance {
  const balance = Number(params.balance) || 0;
  const cur = (params.currency || "BRL").toUpperCase();
  const entryRate =
    params.entryRate != null && Number.isFinite(Number(params.entryRate)) && Number(params.entryRate) > 0
      ? Number(params.entryRate)
      : null;

  if (cur === "BRL") {
    return {
      isForeign: false,
      currentRate: 1,
      currentBrlValue: balance,
      costBrlValue: null,
      gainBrl: null,
      gainPct: null,
    };
  }

  const costBrlValue = entryRate !== null ? balance * entryRate : null;

  if (!params.rates) {
    return {
      isForeign: true,
      currentRate: null,
      currentBrlValue: costBrlValue ?? balance,
      costBrlValue,
      gainBrl: null,
      gainPct: null,
    };
  }

  const currentRate = convertCurrency(1, cur, "BRL", params.rates);
  if (!currentRate) {
    return {
      isForeign: true,
      currentRate: null,
      currentBrlValue: costBrlValue ?? balance,
      costBrlValue,
      gainBrl: null,
      gainPct: null,
    };
  }

  const currentBrlValue = balance * currentRate;
  if (costBrlValue === null) {
    return {
      isForeign: true,
      currentRate,
      currentBrlValue,
      costBrlValue: null,
      gainBrl: null,
      gainPct: null,
    };
  }

  const gainBrl = currentBrlValue - costBrlValue;
  const gainPct = costBrlValue > 0 ? (gainBrl / costBrlValue) * 100 : 0;

  return {
    isForeign: true,
    currentRate,
    currentBrlValue,
    costBrlValue,
    gainBrl,
    gainPct,
  };
}
