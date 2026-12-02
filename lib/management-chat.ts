import {
  chatHistory, isRecord, readQuestion, resultLabels, selectChatTool, tool,
} from "./chat";
import type { Fields, SettleChatBudget } from "./chat";
import type { ChatConfiguration } from "./chat-settings";
import { isDelayThreshold, isOrderSort, isOrderStatus } from "./deliveries";
import {
  DEFAULT_MINIMUM_ROUTE_VOLUME, getManagementOrders, getManagementSummary, getPreviousPeriod,
  readManagementScope,
} from "./management";
import type { ManagementMetrics, ManagementOrder, ManagementOrderView, ManagementScope } from "./management-types";
import { dateLabel, decimals, integers, rateLabel, share } from "./presentation";

const help = "Posso comparar períodos de compra, investigar rotas e consultar os pedidos do recorte.";

const scopeFields = {
  start: { type: ["string", "null"], description: "Primeiro dia de compra em AAAA-MM-DD, inclusivo. Null herda o recorte." },
  end: { type: ["string", "null"], description: "Último dia de compra em AAAA-MM-DD, inclusivo. Null herda o recorte." },
  origin: { type: ["string", "null"], description: "UF do vendedor. Null herda o recorte. String vazia seleciona todas." },
  destination: { type: ["string", "null"], description: "UF do comprador. Null herda o recorte. String vazia seleciona todas." },
};

const tools = [
  tool("consultar_pedidos", "Resume a pontualidade ou conta e lista os pedidos que correspondem ao filtro.", {
    ...scopeFields,
    period: { type: ["string", "null"], enum: ["previous", null] },
    mode: { type: "string", enum: ["summary", "orders"] },
    status: { type: ["string", "null"], enum: ["all", "early", "onDate", "byDate", "late", null] },
    sort: { type: ["string", "null"], enum: ["recent", "delay", null] },
    minDelay: { type: ["integer", "null"], description: "Mínimo inclusivo de dias de atraso." },
  }),
  tool("comparar_periodos", "Compara a taxa de atraso com a janela imediatamente anterior ou identifica a rota cuja taxa mais subiu.", {
    ...scopeFields,
    mode: { type: "string", enum: ["rate", "route"] },
  }),
  tool("diagnosticar_rota", "Compara a duração das duas etapas de uma rota entre os períodos.", {
    ...scopeFields,
    statistic: { type: "string", enum: ["mean", "median"] },
  }),
  tool("pedir_esclarecimento", "Pede um detalhe ou explica que a pergunta fica fora das dimensões disponíveis.", {
    reason: { type: "string", enum: ["period", "route", "unsupported"] },
  }),
];

const instructions = `Interprete perguntas em português sobre entregas históricas da Olist e selecione exatamente uma ferramenta.
O painel tem um período inclusivo de compra, origem (UF do vendedor) e destino (UF do comprador).
Herde os filtros que o usuário não redefine. "Em São Paulo", sem indicação de origem, refere-se ao destino.
Expanda mês com ano e intervalos explícitos em datas completas. Para mês sem ano, use o ano do recorte se inequívoco.
Use period previous apenas quando a pessoa pedir a janela anterior sem datas. O servidor calcula os valores.
Use comparar_periodos mode route para maior alta ou piora da taxa. A ferramenta usa o mínimo de entregas atual do painel.
Use diagnosticar_rota para etapas de uma rota específica. Se origem ou destino faltar no contexto, peça a rota.
No prazo inclui antes ou no próprio dia (byDate); na data prometida é onDate; após a data é late.
Em resumo genérico use summary e all. Para contagem por situação, use summary com status explícito.
Para listagens genéricas, status, sort e minDelay nulos herdam a tabela. Use orders para qualquer limiar de atraso.
"Mais de 7 dias" corresponde a minDelay 8; use sort delay para maiores atrasos.
Transportadora, cidade, previsão e causa do atraso ficam fora das dimensões disponíveis. Peça esclarecimento nesses casos.`;

type ManagementChatRequest = {
  question: string;
  view: ManagementOrderView;
  minVolume: number;
  history: string[];
};

export type ManagementChatAnswer = {
  answer: string;
  evidence?: { view: ManagementOrderView; total: number; orders: ManagementOrder[] };
};

function readScope(values: Fields) {
  const { start, end, origin, destination } = values;
  if (typeof start !== "string" || typeof end !== "string" || typeof origin !== "string" || typeof destination !== "string") {
    return null;
  }
  return readManagementScope(new URLSearchParams({ start, end, origin, destination }));
}

export function parseManagementChatRequest(body: unknown): ManagementChatRequest | null {
  if (!isRecord(body)) return null;
  const question = readQuestion(body.question);
  const view = body.view;
  if (!question || !isRecord(view) || !isOrderStatus(view.status) || !isOrderSort(view.sort)
    || !isDelayThreshold(view.minDelay)) return null;
  const scope = readScope(view);
  const minVolume = body.minVolume ?? DEFAULT_MINIMUM_ROUTE_VOLUME;
  if (!scope || typeof minVolume !== "number" || !Number.isSafeInteger(minVolume) || minVolume < 0) return null;
  return {
    question,
    view: { ...scope, status: view.status, sort: view.sort, minDelay: view.minDelay },
    minVolume,
    history: chatHistory(body.history),
  };
}

function originName(origin: string) {
  if (origin === "MULTI") return "Múltiplas UFs";
  if (origin === "UNKNOWN") return "Origem não identificada";
  return origin;
}

function dates({ start, end }: Pick<ManagementScope, "start" | "end">) {
  return `${dateLabel(start)} a ${dateLabel(end)}`;
}

function scopeName(scope: ManagementScope) {
  const route = scope.origin || scope.destination
    ? `${originName(scope.origin) || "Todas as origens"} → ${scope.destination || "todos os destinos"}`
    : "Brasil";
  return `${route} · compras de ${dates(scope)}`;
}

function lateRate({ late, delivered, rate }: ManagementMetrics) {
  return `${integers.format(late)} ${late === 1 ? "atraso" : "atrasos"} em ${integers.format(delivered)} ${delivered === 1 ? "entrega" : "entregas"} (${rateLabel(rate)})`;
}

function evidence(answer: string, view: ManagementOrderView): ManagementChatAnswer {
  const { total, orders } = getManagementOrders(view, 1);
  return { answer, evidence: { view, total, orders: orders.slice(0, 3) } };
}

function applyTool(name: string, args: Fields, { view, minVolume }: ManagementChatRequest): ManagementChatAnswer {
  if (name === "pedir_esclarecimento") {
    if (args.reason === "period") return { answer: "Qual é o período de compra que você quer consultar?" };
    if (args.reason === "route") return { answer: "Qual é a UF de origem e de destino da rota que você quer investigar?" };
    return { answer: help };
  }
  const scope = readScope({
    start: args.start ?? view.start, end: args.end ?? view.end,
    origin: args.origin ?? view.origin, destination: args.destination ?? view.destination,
  });
  if (!scope) return { answer: "Confira as UFs e as datas de compra do recorte." };
  const selected = { ...view, ...scope, ...(args.period === "previous" ? getPreviousPeriod(scope) : {}) };
  const context = scopeName(selected);
  const lateView: ManagementOrderView = { ...selected, status: "late", sort: "delay", minDelay: 0 };

  if (name === "consultar_pedidos") {
    if (args.mode === "orders") {
      const minDelay = isDelayThreshold(args.minDelay) ? args.minDelay : args.status === null ? view.minDelay : 0;
      const status = minDelay ? "late" : isOrderStatus(args.status) ? args.status : view.status;
      const sort = isOrderSort(args.sort) ? args.sort : view.sort;
      const result = evidence("", { ...selected, status, sort, minDelay });
      const label = minDelay ? `entregas com ${integers.format(minDelay)} dias ou mais de atraso` : resultLabels[status];
      return { ...result, answer: `${context}. Total de ${label}: ${integers.format(result.evidence?.total ?? 0)}.` };
    }
    const { current } = getManagementSummary(selected, minVolume);
    if (!current.delivered) return { answer: `${context}. Nenhuma entrega elegível nesse recorte.` };
    const status = isOrderStatus(args.status) ? args.status : "all";
    const summaryView = { ...(status === "late" ? lateView : { ...lateView, sort: "recent" as const }), status };
    if (status === "all") return evidence(
      `${context}. ${lateRate(current)}. ${rateLabel(share(current.early + current.onDate, current.delivered))} chegaram no prazo.`,
      summaryView,
    );
    const count = status === "byDate" ? current.early + current.onDate : current[status];
    return evidence(
      `${context}. São ${integers.format(count)} ${resultLabels[status]} em ${integers.format(current.delivered)} entregas (${rateLabel(share(count, current.delivered))}).`,
      summaryView,
    );
  }

  const { current, previous, previousPeriod, withinPurchaseHistory, delta, routes, diagnosis } =
    getManagementSummary(selected, minVolume);
  const historyNotice = withinPurchaseHistory.current && withinPurchaseHistory.previous
    ? "" : " A comparação inclui datas fora do histórico de compras da base.";
  if (name === "comparar_periodos") {
    if (args.mode === "route") {
      const route = routes[0];
      if (!route) return { answer: `${context}. Nenhuma rota teve alta com entregas comparáveis nos dois períodos e o mínimo de ${minVolume} selecionado.` };
      return evidence(
        `${context}. ${originName(route.origin)} → ${route.destination} teve a maior alta (+${decimals.format(route.delta)} p.p.). Foram ${lateRate(route.current)}, ante ${lateRate(route.previous)} de ${dates(previousPeriod)}.${historyNotice}`,
        { ...lateView, origin: route.origin, destination: route.destination },
      );
    }
    if (delta === null) return { answer: `${context}. A comparação exige entregas elegíveis nos dois períodos.` };
    const magnitude = decimals.format(Math.abs(delta));
    const sign = magnitude === "0" ? "" : delta > 0 ? "+" : "-";
    const change = `${sign}${magnitude} p.p.`;
    return evidence(
      `${context}. Foram ${lateRate(current)}, ante ${lateRate(previous)} de ${dates(previousPeriod)}. Variação de ${change}${historyNotice}`,
      lateView,
    );
  }
  if (name === "diagnosticar_rota") {
    if (!diagnosis) return { answer: "Selecione ou informe a UF de origem e de destino da rota." };
    const { currentStages, previousStages } = diagnosis;
    if (!currentStages.sample || !previousStages.sample) {
      return { answer: `${context}. A comparação por etapa exige pedidos com as três datas nos dois períodos.` };
    }
    const statistic = args.statistic === "median" ? "median" : "mean";
    const days = (value: number | null) => value === null ? "—" : `${decimals.format(value)} ${value === 1 ? "dia" : "dias"}`;
    return evidence(
      `${context}. Pela ${statistic === "median" ? "mediana" : "média"}, de ${dates(previousPeriod)} para o período selecionado, compra até coleta passou de ${days(previousStages.purchaseToCollection[statistic])} para ${days(currentStages.purchaseToCollection[statistic])}, e coleta até entrega de ${days(previousStages.collectionToDelivery[statistic])} para ${days(currentStages.collectionToDelivery[statistic])}. Amostra de ${integers.format(previousStages.sample)} e ${integers.format(currentStages.sample)} pedidos, respectivamente.${historyNotice}`,
      { ...lateView, status: "all", sort: "recent" },
    );
  }
  return { answer: help };
}

export async function answerManagementQuestion(
  input: ManagementChatRequest, config: ChatConfiguration, settle?: SettleChatBudget,
): Promise<ManagementChatAnswer> {
  const call = await selectChatTool(
    { painel: input.view, minimo_entregas_por_periodo: input.minVolume, perguntas_anteriores: input.history, pergunta: input.question },
    instructions, tools, config, settle,
  );
  return call ? applyTool(call.name, call.args, input) : { answer: help };
}
