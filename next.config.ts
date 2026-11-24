import type { NextConfig } from "next";
import { portfolioUrl } from "./lib/portfolio";

const nextConfig: NextConfig = {
  async redirects() {
    return [{ source: "/", destination: portfolioUrl, permanent: true }];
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

export default nextConfig;
