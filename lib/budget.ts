import { BlobError, BlobPreconditionFailedError, get, put } from "@vercel/blob";
import { randomUUID } from "node:crypto";
import type { ChatUsage } from "./chat-provider";
import type { ChatPricing } from "./chat-settings";

// Integer nanodollars keep reservations and refunds exact across concurrent requests.
export const MONTHLY_CHAT_BUDGET = 5_000_000_000;
// Pending entries created before model profiles were stored as UUIDs without an amount.
const LEGACY_RESERVATION_COST = 304_050_000;
const reservationPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?::([1-9]\d*))?$/;
const MAX_ATTEMPTS = 6;

type Ledger = { reservedAndUsed: number; pending: string[] };
type Snapshot = { ledger: Ledger; etag: string };

type BudgetStore = {
  read: (key: string) => Promise<Snapshot | null>;
  write: (key: string, ledger: Ledger, etag: string | undefined) => Promise<boolean>;
};

export class BudgetUnavailable extends Error {}

function validate(ledger: Ledger) {
  if (!ledger || !Number.isSafeInteger(ledger.reservedAndUsed) || ledger.reservedAndUsed < 0
    || ledger.reservedAndUsed > MONTHLY_CHAT_BUDGET || !Array.isArray(ledger.pending)
    || new Set(ledger.pending).size !== ledger.pending.length) {
    throw new BudgetUnavailable("Invalid monthly ledger");
  }
  let availableForPending = ledger.reservedAndUsed;
  for (const id of ledger.pending) {
    const match = typeof id === "string" ? reservationPattern.exec(id) : null;
    if (!match) throw new BudgetUnavailable("Invalid pending reservation");
    const amount = match[1] ? Number(match[1]) : LEGACY_RESERVATION_COST;
    if (!Number.isSafeInteger(amount) || amount > availableForPending) {
      throw new BudgetUnavailable("Invalid pending reservation cost");
    }
    availableForPending -= amount;
  }
  return ledger;
}

export function blobBudgetStore(): BudgetStore {
  return {
    async read(key) {
      const result = await get(key, { access: "private", useCache: false });
      if (!result) return null;
      if (result.statusCode !== 200 || !result.blob.etag) throw new BudgetUnavailable("Missing ledger version");
      return { ledger: await new Response(result.stream).json() as Ledger, etag: result.blob.etag };
    },
    async write(key, ledger, etag) {
      try {
        await put(key, JSON.stringify(ledger), {
          access: "private", contentType: "application/json", addRandomSuffix: false,
          ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
        });
        return true;
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError) return false;
        // A concurrent first write may be reported as a generic BlobError. Only
        // an existing version justifies retrying an unsuccessful create.
        if (!etag && error instanceof BlobError && await this.read(key)) return false;
        throw error;
      }
    },
  };
}

async function updateLedger(store: BudgetStore, key: string, update: (ledger: Ledger) => Ledger | null) {
  try {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const current = await store.read(key);
      const next = update(current ? validate(current.ledger) : { reservedAndUsed: 0, pending: [] });
      if (!next) return false;
      if (await store.write(key, validate(next), current?.etag)) return true;
      await new Promise((resolve) => setTimeout(resolve, 10 * (attempt + 1) + Math.random() * 10));
    }
  } catch (error) {
    throw new BudgetUnavailable("Monthly budget storage unavailable", { cause: error });
  }
  throw new BudgetUnavailable("Monthly budget storage is busy");
}

export function monthlyBudgetKey(scope: "production" | "preview", now = new Date()) {
  return `copiloto/monthly-budget/${scope}/${now.toISOString().slice(0, 7)}.json`;
}

export async function reserveChatBudget(store: BudgetStore, key: string, pricing: ChatPricing) {
  const { maxInputTokens, maxOutputTokens, inputNanodollarsPerToken, outputNanodollarsPerToken } = pricing;
  const maxRequestCost = maxInputTokens * inputNanodollarsPerToken + maxOutputTokens * outputNanodollarsPerToken;
  if (![maxInputTokens, maxOutputTokens, inputNanodollarsPerToken, outputNanodollarsPerToken]
    .every((value) => Number.isSafeInteger(value) && value > 0) || !Number.isSafeInteger(maxRequestCost)) {
    throw new BudgetUnavailable("Invalid model pricing");
  }
  const reservation = `${randomUUID()}:${maxRequestCost}`;
  const accepted = await updateLedger(store, key, (ledger) => {
    const reservedAndUsed = ledger.reservedAndUsed + maxRequestCost;
    if (reservedAndUsed > MONTHLY_CHAT_BUDGET) return null;
    return { reservedAndUsed, pending: [...ledger.pending, reservation] };
  });
  if (!accepted) return null;

  return async function settle(usage: ChatUsage | undefined) {
    if (!usage || !Number.isSafeInteger(usage.inputTokens) || usage.inputTokens < 0 || usage.inputTokens > maxInputTokens
      || !Number.isSafeInteger(usage.outputTokens) || usage.outputTokens < 0 || usage.outputTokens > maxOutputTokens) return;
    // Cached input is charged at the full input price in this ledger.
    const cost = usage.inputTokens * inputNanodollarsPerToken + usage.outputTokens * outputNanodollarsPerToken;
    await updateLedger(store, key, (ledger) => {
      if (!ledger.pending.includes(reservation)) return null;
      return {
        reservedAndUsed: ledger.reservedAndUsed - maxRequestCost + cost,
        pending: ledger.pending.filter((id) => id !== reservation),
      };
    });
  };
}
