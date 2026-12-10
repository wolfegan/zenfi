import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateFxPerformance,
  convertCurrency,
  formatCurrencyValue,
  parseExchangeRate,
} from "./currency.ts";

test("convertCurrency converte entre quaisquer moedas via base comum", () => {
  // Base BRL: 1 BRL = 0.2 USD, 1 BRL = 0.18 EUR
  const rates = { BRL: 1, USD: 0.2, EUR: 0.18 };
  assert.equal(convertCurrency(100, "USD", "BRL", rates), 500);
  assert.equal(convertCurrency(500, "BRL", "USD", rates), 100);
  assert.equal(Math.round(convertCurrency(100, "USD", "EUR", rates)), 90);
  assert.equal(convertCurrency(42, "USD", "USD", rates), 42);
});

test("formatCurrencyValue formata moedas diferentes sem erro", () => {
  const usd = formatCurrencyValue(100, "USD");
  const brl = formatCurrencyValue(100, "BRL");
  assert.ok(usd.includes("100"));
  assert.ok(brl.includes("100"));
});

test("parseExchangeRate aceita vírgula, ponto e rejeita vazios/inválidos", () => {
  assert.equal(parseExchangeRate("5,25"), 5.25);
  assert.equal(parseExchangeRate("6.00"), 6);
  assert.equal(parseExchangeRate("R$ 5,84"), 5.84);
  assert.equal(parseExchangeRate(""), null);
  assert.equal(parseExchangeRate("0"), null);
});

test("calculateFxPerformance calcula lucro cambial quando cotação sobe (R$ 5 -> R$ 6)", () => {
  const perf = calculateFxPerformance({
    balance: 1,
    currency: "USD",
    entryRate: 5,
    rates: { BRL: 1, USD: 1 / 6 },
  });
  assert.equal(perf.isForeign, true);
  assert.ok(Math.abs((perf.currentRate ?? 0) - 6) < 1e-6);
  assert.ok(Math.abs(perf.currentBrlValue - 6) < 1e-6);
  assert.equal(perf.costBrlValue, 5);
  assert.ok(Math.abs((perf.gainBrl ?? 0) - 1) < 1e-6);
  assert.ok(Math.abs((perf.gainPct ?? 0) - 20) < 1e-6);
});

test("calculateFxPerformance calcula prejuízo cambial quando cotação cai", () => {
  const perf = calculateFxPerformance({
    balance: 100,
    currency: "EUR",
    entryRate: 6,
    rates: { BRL: 1, EUR: 1 / 5.4 },
  });
  assert.ok(Math.abs((perf.gainBrl ?? 0) - -60) < 1e-6);
  assert.ok(Math.abs((perf.gainPct ?? 0) - -10) < 1e-6);
});

test("calculateFxPerformance trata BRL e conta sem cotação de entrada", () => {
  const brl = calculateFxPerformance({
    balance: 500,
    currency: "BRL",
    entryRate: 5,
    rates: { BRL: 1, USD: 0.2 },
  });
  assert.equal(brl.isForeign, false);
  assert.equal(brl.currentBrlValue, 500);
  assert.equal(brl.gainBrl, null);

  const noEntry = calculateFxPerformance({
    balance: 10,
    currency: "USD",
    entryRate: null,
    rates: { BRL: 1, USD: 0.2 },
  });
  assert.equal(noEntry.isForeign, true);
  assert.equal(noEntry.currentBrlValue, 50);
  assert.equal(noEntry.gainBrl, null);

  const offlineFallback = calculateFxPerformance({
    balance: 1.4,
    currency: "USD",
    entryRate: 5.6886,
    rates: null,
  });
  assert.equal(offlineFallback.isForeign, true);
  assert.ok(Math.abs(offlineFallback.currentBrlValue - 1.4 * 5.6886) < 1e-6);
  assert.equal(offlineFallback.gainBrl, null);
});
