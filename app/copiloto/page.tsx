import type { Metadata } from "next";
import { getChatModelAttribution } from "../../lib/chat-settings";
import { getManagementDataInfo, getManagementOrders, getManagementSummary } from "../../lib/management";
import type { ManagementOrderView } from "../../lib/management-types";
import { Dashboard } from "../dashboard";

export const metadata: Metadata = {
  title: "Copiloto de Entregas | Antonio Sergio",
  description: "Compare taxas de atraso, investigue rotas e confira os pedidos históricos da Olist.",
};

export const dynamic = "force-dynamic";

export default function CopilotoPage() {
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
}
