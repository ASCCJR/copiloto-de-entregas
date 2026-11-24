import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  BudgetUnavailable, MONTHLY_CHAT_BUDGET, monthlyBudgetKey, reserveChatBudget,
} from "../lib/budget.ts";

function memoryStore() {
  const entries = new Map();
  let version = 0;
  return {
    async read(key) { return structuredClone(entries.get(key) ?? null); },
    async write(key, ledger, etag) {
      if (etag !== entries.get(key)?.etag) return false;
      entries.set(key, { ledger: structuredClone(ledger), etag: String(++version) });
      return true;
    },
  };
}

const month = monthlyBudgetKey("production", new Date("2026-11-15T14:00:00Z"));
const pricing = {
  maxInputTokens: 400_000,
  maxOutputTokens: 900,
  inputNanodollarsPerToken: 750,
  outputNanodollarsPerToken: 4_500,
};
const maximum = 304_050_000;

test("allows only one concurrent request with one reservation left", async () => {
  const store = memoryStore();
  await store.write(month, { reservedAndUsed: MONTHLY_CHAT_BUDGET - maximum, pending: [] });
  const attempts = await Promise.all(Array.from({ length: 5 }, () => reserveChatBudget(store, month, pricing)));
  assert.equal(attempts.filter(Boolean).length, 1);
  assert.equal((await store.read(month)).ledger.reservedAndUsed, MONTHLY_CHAT_BUDGET);
  assert.equal(await reserveChatBudget(store, month, pricing), null);
});

test("settles measured usage only once and keeps an unknown charge reserved", async () => {
  const store = memoryStore();
  const settle = await reserveChatBudget(store, month, pricing);
  const usage = { inputTokens: 20, outputTokens: 30 };
  await Promise.all([settle(usage), settle(usage)]);
  const unknown = await reserveChatBudget(store, month, pricing);
  await unknown(undefined);
  const { ledger } = await store.read(month);
  assert.equal(ledger.reservedAndUsed, maximum + 150_000);
  assert.equal(ledger.pending.length, 1);
});

test("preserves legacy reservations and settles concurrent model prices against the same balance", async () => {
  const store = memoryStore();
  const legacyReservation = randomUUID();
  const cheapPricing = { ...pricing, maxInputTokens: 200_000, maxOutputTokens: 500,
    inputNanodollarsPerToken: 300, outputNanodollarsPerToken: 2_500 };
  const cheapMaximum = 61_250_000;
  await store.write(month, { reservedAndUsed: maximum, pending: [legacyReservation] });

  const [settle, settleCheap] = await Promise.all([
    reserveChatBudget(store, month, pricing),
    reserveChatBudget(store, month, cheapPricing),
  ]);
  const usage = { inputTokens: 20, outputTokens: 30 };
  await settleCheap({ ...usage, outputTokens: cheapPricing.maxOutputTokens + 1 });
  assert.equal((await store.read(month)).ledger.reservedAndUsed, 2 * maximum + cheapMaximum);

  await Promise.all([settle(usage), settleCheap(usage)]);
  assert.deepEqual((await store.read(month)).ledger, {
    reservedAndUsed: maximum + 150_000 + 81_000,
    pending: [legacyReservation],
  });
});

test("resets for the new UTC month without clearing another environment", async () => {
  const store = memoryStore();
  const end = new Date("2026-11-30T23:59:59Z");
  const rollover = new Date("2026-12-01T00:00:00Z");
  await store.write(monthlyBudgetKey("production", end), { reservedAndUsed: MONTHLY_CHAT_BUDGET, pending: [] });
  assert.equal(await reserveChatBudget(store, monthlyBudgetKey("production", end), pricing), null);
  assert.ok(await reserveChatBudget(store, monthlyBudgetKey("production", rollover), pricing));
  assert.ok(await reserveChatBudget(store, monthlyBudgetKey("preview", end), pricing));
});

test("does not authorize calls if storage fails or the counter is corrupt", async () => {
  const store = memoryStore();
  await store.write(month, { reservedAndUsed: -1, pending: [] });
  await assert.rejects(reserveChatBudget(store, month, pricing), BudgetUnavailable);
  const { etag } = await store.read(month);
  await store.write(month, { reservedAndUsed: 99, pending: [`${randomUUID()}:100`] }, etag);
  await assert.rejects(reserveChatBudget(store, month, pricing), BudgetUnavailable);
  await assert.rejects(reserveChatBudget({ ...store, read: async () => { throw Error("offline"); } }, month, pricing), BudgetUnavailable);
});
