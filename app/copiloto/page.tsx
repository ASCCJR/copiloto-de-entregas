import type { Metadata } from "next";
import { getChatModelAttribution } from "../../lib/chat-settings";
import { dataUnavailableMessage, isMissingDataSnapshot } from "../../lib/data-snapshots";
import { getManagementDataInfo, getManagementOrders, getManagementSummary } from "../../lib/management";
import type { ManagementOrderView } from "../../lib/management-types";
import { Dashboard } from "../dashboard";

export const metadata: Metadata = {
  title: "Copiloto de Entregas | Antonio Sergio",
  description: "Compare taxas de atraso, investigue rotas e confira os pedidos históricos da Olist.",
};

export const dynamic = "force-dynamic";

export default function CopilotoPage() {
  try {
    const dataInfo = getManagementDataInfo();
    const scope = { ...dataInfo.defaultPeriod, origin: "", destination: "" };
    const orderView: ManagementOrderView = { ...scope, status: "late", sort: "recent", minDelay: 0 };
    return (
      <Dashboard
        dataInfo={dataInfo}
        chatModel={getChatModelAttribution()}
        initialScope={scope}
        initialSummary={getManagementSummary(scope, 0)}
        initialOrderView={orderView}
        initialOrders={getManagementOrders(orderView, 1)}
      />
    );
  } catch (error) {
    if (!isMissingDataSnapshot(error)) throw error;
    return (
      <main className="shell">
        <section className="intro">
          <div className="intro-copy">
            <h1>Copiloto de Entregas</h1>
            <p>{dataUnavailableMessage}</p>
            {process.env.NODE_ENV === "development" && (
              <p>Gere as bases na raiz do projeto com <code>uv run --locked python scripts/prepare_data.py</code> e recarregue o painel.</p>
            )}
          </div>
        </section>
      </main>
    );
  }
}
