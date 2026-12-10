import test from "node:test";
import assert from "node:assert/strict";
import { convertCurrency, formatCurrencyValue } from "./currency.ts";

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
