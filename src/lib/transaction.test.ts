import test from "node:test";
import assert from "node:assert/strict";
import { isInternalMovement } from "./transaction.ts";

test("isInternalMovement detecta pagamento de fatura", () => {
  assert.equal(isInternalMovement({ payment_method: "Pagamento de fatura", description: "Qualquer" }), true);
  assert.equal(isInternalMovement({ description: "[Fatura] Nubank - dezembro de 2026" }), true);
  assert.equal(isInternalMovement({ description: "Pagamento fatura Nubank (2026-12)" }), true);
});

test("isInternalMovement detecta transferências entre contas", () => {
  assert.equal(isInternalMovement({ description: "Transferência para Nubank" }), true);
  assert.equal(isInternalMovement({ description: "Transferência p/ Itaú: reserva" }), true);
  assert.equal(isInternalMovement({ description: "Transferência recebida de Itaú" }), true);
  assert.equal(isInternalMovement({ description: "Transferência rcbda de Nubank: ajuste" }), true);
});

test("isInternalMovement não marca receitas e despesas comuns", () => {
  assert.equal(isInternalMovement({ description: "Supermercado", payment_method: "PIX" }), false);
  assert.equal(isInternalMovement({ description: "Salário", payment_method: "Transferência" }), false);
  assert.equal(isInternalMovement({ description: null, payment_method: null }), false);
});
