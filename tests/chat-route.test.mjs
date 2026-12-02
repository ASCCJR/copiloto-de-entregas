import assert from "node:assert/strict";
import { mkdtempSync, rmdirSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const project = new URL("../", import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.startsWith(project) && !context.parentURL.includes("/node_modules/")
      && specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});
const { GET: getChatStatus, POST } = await import("../app/api/chat/route.ts");
const { GET: getManagement } = await import("../app/api/gestao/route.ts");
const { GET: getHistory } = await import("../app/api/indicadores/route.ts");
hooks.deregister();

function configuredChat(t) {
  const state = {
    NODE_ENV: "development", COPILOTO_CHAT_MODEL: "gpt-5.4-mini-2026-03-17",
    COPILOTO_CHAT_CREDENTIAL: "openai:test-openai",
    BLOB_STORE_ID: undefined, BLOB_READ_WRITE_TOKEN: undefined,
  };
  const previous = Object.keys(state).map((key) => [key, process.env[key]]);
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  for (const [key, value] of Object.entries(state)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function request(body) {
  return new Request("http://localhost/api/chat", { method: "POST", body, duplex: "half" });
}

test("disables the API before contacting a provider with a mismatched credential", async (t) => {
  configuredChat(t);
  process.env.COPILOTO_CHAT_MODEL = "gemini-3.5-flash-lite";
  const provider = t.mock.method(globalThis, "fetch", () => {
    throw new Error("Unexpected provider call");
  });

  assert.deepEqual(await getChatStatus().json(), { configured: false });
  assert.equal((await POST(request("{}"))).status, 503);
  assert.equal(provider.mock.callCount(), 0);
});

test("limits the streamed chat body and preserves the text limit", async (t) => {
  configuredChat(t);
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(10_000));
    },
    cancel() {
      cancelled = true;
    },
  });

  assert.equal((await POST(request(body))).status, 413);
  assert.equal(cancelled, true);
  assert.equal((await POST(request("x".repeat(6_001)))).status, 413);
  assert.equal((await POST(request("{"))).status, 400);
});

test("returns a data error before calling a chat provider without snapshots", async (t) => {
  configuredChat(t);
  const original = process.cwd();
  const temporary = mkdtempSync(path.join(tmpdir(), "copiloto-no-snapshots-"));
  process.chdir(temporary);
  t.after(() => {
    process.chdir(original);
    rmdirSync(temporary);
  });
  const provider = t.mock.method(globalThis, "fetch", () => {
    throw new Error("Unexpected provider call");
  });

  const scope = { start: "2018-01-04", end: "2018-01-31", origin: "", destination: "" };
  const filters = { status: "all", sort: "recent", minDelay: 0 };
  const management = {
    question: "Qual rota teve a maior alta?", view: { ...scope, ...filters }, minVolume: 17,
  };
  const historical = {
    question: "Qual foi a taxa?", view: { month: "2018-01", state: "SP", ...filters },
  };

  assert.equal((await POST(request(JSON.stringify(management)))).status, 503);
  assert.equal((await POST(request(JSON.stringify(historical)))).status, 503);
  assert.equal(provider.mock.callCount(), 0);

  const managementStatus = getManagement(new Request(`http://localhost/api/gestao?${new URLSearchParams(scope)}`));
  assert.equal(managementStatus.status, 503);
  assert.equal(getHistory(new Request("http://localhost/api/indicadores?state=SP")).status, 503);
});
