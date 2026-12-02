import assert from "node:assert/strict";
import test from "node:test";
import { getChatConfiguration, getChatModelAttribution } from "../lib/chat-settings.ts";

const keys = [
  "NODE_ENV", "COPILOTO_PUBLIC_CHAT", "COPILOTO_CHAT_MODEL", "BLOB_STORE_ID",
  "BLOB_READ_WRITE_TOKEN", "COPILOTO_CHAT_CREDENTIAL", "OPENAI_API_KEY",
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
    COPILOTO_CHAT_MODEL: "gpt-5.4-mini-2026-03-17",
    COPILOTO_CHAT_CREDENTIAL: "openai:test-openai",
  });
}

test("explicitly selecting OpenAI loads its prices, key and attribution", (t) => {
  useProductionConfig(t);
  const { model, apiKey, budgeted } = getChatConfiguration();
  assert.equal(model.id, "gpt-5.4-mini-2026-03-17");
  assert.equal(model.pricing.outputNanodollarsPerToken, 4_500);
  assert.equal(apiKey, "test-openai");
  assert.equal(budgeted, true);
  assert.equal(getChatModelAttribution(), "GPT-5.4 mini · OpenAI");
});

test("switching to Gemini requires a Gemini credential", (t) => {
  useProductionConfig(t);
  process.env.COPILOTO_CHAT_MODEL = "gemini-3.5-flash-lite";
  assert.equal(getChatConfiguration(), null);
  assert.equal(getChatModelAttribution(), null);

  process.env.COPILOTO_CHAT_CREDENTIAL = "gemini:test-gemini";
  const { model, apiKey, budgeted } = getChatConfiguration();
  assert.equal(model.provider, "gemini");
  assert.equal(model.pricing.outputNanodollarsPerToken, 2_500);
  assert.equal(apiKey, "test-gemini");
  assert.equal(budgeted, true);
  assert.equal(getChatModelAttribution(), "Gemini 3.5 Flash-Lite · Google");

  process.env.COPILOTO_CHAT_MODEL = "gpt-5.4-mini-2026-03-17";
  assert.equal(getChatConfiguration(), null);
});

test("requires an explicit model from the pricing catalog", (t) => {
  useProductionConfig(t);
  delete process.env.COPILOTO_CHAT_MODEL;
  assert.equal(getChatConfiguration(), null);
  process.env.COPILOTO_CHAT_MODEL = "unpriced-model";
  assert.equal(getChatConfiguration(), null);
});

test("requires a non-empty key with its provider prefix", (t) => {
  useProductionConfig(t);
  process.env.OPENAI_API_KEY = "test-python-rag";
  delete process.env.COPILOTO_CHAT_CREDENTIAL;
  assert.equal(getChatConfiguration(), null);
  for (const credential of ["", "openai: ", "test-openai"]) {
    process.env.COPILOTO_CHAT_CREDENTIAL = credential;
    assert.equal(getChatConfiguration(), null);
  }
});

test("production chat requires explicit enablement and Blob storage", (t) => {
  useProductionConfig(t);
  delete process.env.COPILOTO_PUBLIC_CHAT;
  assert.equal(getChatConfiguration(), null);
  process.env.COPILOTO_PUBLIC_CHAT = "enabled";
  delete process.env.BLOB_STORE_ID;
  assert.equal(getChatConfiguration(), null);
});
