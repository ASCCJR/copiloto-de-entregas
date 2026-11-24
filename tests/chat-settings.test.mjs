import assert from "node:assert/strict";
import test from "node:test";
import { getChatConfiguration, getChatModelAttribution } from "../lib/chat-settings.ts";

const keys = [
  "NODE_ENV", "COPILOTO_PUBLIC_CHAT", "COPILOTO_CHAT_MODEL", "BLOB_STORE_ID",
  "BLOB_READ_WRITE_TOKEN", "OPENAI_API_KEY", "OPENAI_MODEL", "GEMINI_API_KEY",
];

function useProductionConfig(t) {
  const previous = keys.map((key) => [key, process.env[key]]);
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, {
    NODE_ENV: "production", COPILOTO_PUBLIC_CHAT: "enabled", BLOB_STORE_ID: "test-store",
    OPENAI_API_KEY: "test-openai", OPENAI_MODEL: "gpt-local-override",
  });
}

test("the public default keeps the pinned GPT model and its pricing", (t) => {
  useProductionConfig(t);
  const { model, budgeted } = getChatConfiguration();
  assert.equal(model.id, "gpt-5.4-mini-2026-03-17");
  assert.equal(model.pricing.outputNanodollarsPerToken, 4_500);
  assert.equal(budgeted, true);
  assert.equal(getChatModelAttribution(), "GPT-5.4 mini · OpenAI");
});

test("selecting Gemini switches the key, price and attribution together", (t) => {
  useProductionConfig(t);
  process.env.COPILOTO_CHAT_MODEL = "gemini-3.5-flash-lite";
  assert.equal(getChatConfiguration(), null);
  assert.equal(getChatModelAttribution(), null);

  process.env.GEMINI_API_KEY = "test-gemini";
  const { model, apiKey, budgeted } = getChatConfiguration();
  assert.equal(model.provider, "gemini");
  assert.equal(model.pricing.outputNanodollarsPerToken, 2_500);
  assert.equal(apiKey, "test-gemini");
  assert.equal(budgeted, true);
  assert.equal(getChatModelAttribution(), "Gemini 3.5 Flash-Lite · Google");

  process.env.COPILOTO_CHAT_MODEL = "unpriced-model";
  assert.equal(getChatConfiguration(), null);
  process.env.COPILOTO_CHAT_MODEL = "gemini-3.5-flash-lite";
  delete process.env.BLOB_STORE_ID;
  assert.equal(getChatConfiguration(), null);
});
