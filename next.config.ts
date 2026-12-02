import { readFileSync } from "node:fs";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";

const prepareData = "Gere as bases com uv run --locked python scripts/prepare_data.py.";

const nextConfig: NextConfig = {
  async redirects() {
    return [{ source: "/", destination: "/copiloto", permanent: false }];
  },
  outputFileTracingIncludes: {
    "/copiloto": ["./data/management.json"],
    "/api/chat": ["./data/deliveries.json", "./data/management.json"],
    "/api/gestao": ["./data/management.json"],
    "/api/pedidos-gestao": ["./data/management.json"],
    "/api/indicadores": ["./data/deliveries.json"],
    "/api/pedidos": ["./data/deliveries.json"],
  },
};

function inspectSnapshot(path: string, rowsKey: "deliveries" | "orders") {
  try {
    const { archiveSha256, [rowsKey]: rows } = JSON.parse(readFileSync(path, "utf8"));
    if (typeof archiveSha256 !== "string" || !/^[a-f0-9]{64}$/.test(archiveSha256)
      || !Array.isArray(rows) || rows.length === 0) {
      throw new Error("Formato inválido ou base sem registros.");
    }
    return { archiveSha256, size: rows.length };
  } catch (cause) {
    throw new Error(`Não foi possível validar ${path}. ${prepareData}`, { cause });
  }
}

export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER || phase === PHASE_PRODUCTION_BUILD) {
    const history = inspectSnapshot("data/deliveries.json", "deliveries");
    const management = inspectSnapshot("data/management.json", "orders");
    if (history.archiveSha256 !== management.archiveSha256 || history.size !== management.size) {
      throw new Error(`As bases foram geradas de conjuntos diferentes. ${prepareData}`);
    }
  }
  return nextConfig;
}
