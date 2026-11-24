import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const geminiModule = new URL("../lib/gemini-chat.ts", import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === geminiModule.href && specifier === "./chat-provider") {
      return nextResolve("./chat-provider.ts", context);
    }
    return nextResolve(specifier, context);
  },
});
const { selectGeminiTool } = await import(geminiModule.href);
hooks.deregister();

const request = {
  model: "gemini-mock",
  apiKey: "test-key",
  maxOutputTokens: 900,
  budgeted: true,
  input: { pergunta: "Quantas entregas no período anterior?" },
  instructions: "Selecione uma consulta.",
  tools: [{
    name: "consultar_pedidos",
    description: "Consulta pedidos",
    parameters: {
      type: "object",
      properties: {
        period: { type: ["string", "null"], enum: ["previous", null] },
        minimum: { type: ["integer", "null"] },
      },
      required: ["period", "minimum"],
      additionalProperties: false,
    },
  }],
};

test("requests one Gemini tool selection and reports billable thinking tokens", async (context) => {
  const fetchCall = context.mock.method(globalThis, "fetch", async () => Response.json({
    candidates: [{ content: { parts: [{ functionCall: {
      name: "consultar_pedidos", args: { period: null, minimum: null },
    } }] } }],
    usageMetadata: { promptTokenCount: 90, toolUsePromptTokenCount: 5, candidatesTokenCount: 15, thoughtsTokenCount: 30, totalTokenCount: 140 },
  }));

  assert.deepEqual(await selectGeminiTool(request), {
    call: { name: "consultar_pedidos", args: { period: null, minimum: null } },
    usage: { inputTokens: 95, outputTokens: 45 },
  });
  const [[url, options]] = fetchCall.mock.calls.map(({ arguments: args }) => args);
  assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-mock:generateContent");
  assert.equal(options.headers["x-goog-api-key"], request.apiKey);
  const body = JSON.parse(options.body);
  assert.equal(body.toolConfig.functionCallingConfig.mode, "ANY");
  assert.equal(body.generationConfig.maxOutputTokens, 900);
  assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, "MINIMAL");
  assert.deepEqual(body.tools[0].functionDeclarations[0].parametersJsonSchema.properties, {
    period: { anyOf: [{ type: "string", enum: ["previous"] }, { type: "null" }] },
    minimum: { type: ["integer", "null"] },
  });
});

test("retains the reservation when Gemini returns incomplete usage", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({
    usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 15, totalTokenCount: 140 },
  }));
  assert.deepEqual(await selectGeminiTool(request), { call: null, usage: undefined });
});
