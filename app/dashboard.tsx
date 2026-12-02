"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, CircleHelp, Sparkles } from "lucide-react";
import { portfolioUrl } from "../lib/portfolio";
import { dateLabel, describeDifference, integers, periodLabel, placeLabel, scopeLabel } from "../lib/presentation";
import type {
  ManagementDataInfo, ManagementOrderPage, ManagementOrderView, ManagementScope, ManagementSummary,
} from "../lib/management-types";
import type { DeliveryStatus, OrderSort } from "../lib/types";
import { ChatPanel } from "./chat-panel";
import { PeriodComparison, RouteDiagnosis, RouteRanking, WeeklyChart } from "./management-overview";

type Route = Pick<ManagementScope, "origin" | "destination">;
type Result<T> = { key: string; data: T | null; error: boolean };

const deliveryStatuses = [
  { id: "all", label: "Todas" },
  { id: "late", label: "Após a data" },
  { id: "byDate", label: "Até a data prometida" },
  { id: "early", label: "Antes da data" },
  { id: "onDate", label: "Na data prometida" },
] as const;

function summaryPath(scope: ManagementScope) {
  const { start, end, origin, destination } = scope;
  // Fetch all comparable routes so the volume filter can update the ranking locally.
  const params = new URLSearchParams({ start, end, origin, destination, minVolume: "0" });
  return `/api/gestao?${params}`;
}

function orderPath(view: ManagementOrderView, page: number) {
  const { start, end, origin, destination, status, sort, minDelay } = view;
  const params = new URLSearchParams({ start, end, origin, destination, status, sort, minDelay: String(minDelay), page: String(page) });
  return `/api/pedidos-gestao?${params}`;
}

function useManagementRequest<T>(path: string | null, initial?: { path: string; data: T }) {
  const [retryCount, setRetryCount] = useState(0);
  const [result, setResult] = useState<Result<T> | null>(() =>
    initial ? { key: `${initial.path}:0`, data: initial.data, error: false } : null,
  );
  // A result belongs to a particular filter and retry so old responses never render for a new selection.
  const key = path === null ? null : `${path}:${retryCount}`;
  const loaded = result?.key === key;

  useEffect(() => {
    if (path === null || key === null || loaded) return;
    const controller = new AbortController();
    fetch(path, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Falha ao consultar entregas");
        const data = await response.json() as T;
        if (!controller.signal.aborted) setResult({ key, data, error: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key, data: null, error: true });
      });
    return () => controller.abort();
  }, [path, key, loaded]);

  return {
    data: loaded ? result.data : null,
    pending: key !== null && !loaded,
    error: loaded && result.error,
    retry: () => setRetryCount((count) => count + 1),
  };
}

function sameScope(first: ManagementScope, second: ManagementScope) {
  return first.start === second.start && first.end === second.end
    && first.origin === second.origin && first.destination === second.destination;
}

function orderViewFor(
  { start, end, origin, destination }: ManagementScope,
  status: DeliveryStatus,
  sort: OrderSort = "recent",
): ManagementOrderView {
  return { start, end, origin, destination, status, sort, minDelay: 0 };
}

function focusSection(id: string) {
  const section = document.getElementById(id);
  section?.focus({ preventScroll: true });
  section?.scrollIntoView({ block: "start" });
}

function StatePicker({ label, options, value, onChange }: {
  label: string; options: string[]; value: string; onChange: (value: string) => void;
}) {
  return (
    <label>
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Todas as UFs</option>
        {options.map((code) => (
          <option key={code} value={code}>{code.length === 2 ? `${placeLabel(code)} (${code})` : placeLabel(code)}</option>
        ))}
      </select>
    </label>
  );
}

export function Dashboard({ dataInfo, chatModel, initialScope, initialSummary, initialOrderView, initialOrders }: {
  dataInfo: ManagementDataInfo;
  chatModel: string | null;
  initialScope: ManagementScope;
  initialSummary: ManagementSummary;
  initialOrderView: ManagementOrderView;
  initialOrders: ManagementOrderPage;
}) {
  const [draft, setDraft] = useState(initialScope);
  const [scope, setScope] = useState(initialScope);
  const [periodError, setPeriodError] = useState(false);
  const [selectedRoute, setSelectedRoute] = useState<Route | null>(null);
  const [minimum, setMinimum] = useState(dataInfo.defaultMinimumRouteVolume);
  const [orderView, setOrderView] = useState(initialOrderView);
  const [page, setPage] = useState(1);
  const [chatOpen, setChatOpen] = useState(false);
  const chatToggle = useRef<HTMLButtonElement>(null);

  const overviewPath = summaryPath(scope);
  const overview = useManagementRequest<ManagementSummary>(overviewPath, {
    path: summaryPath(initialScope), data: initialSummary,
  });
  const diagnosisScope = selectedRoute ? { ...scope, ...selectedRoute } : scope;
  const needsRouteQuery = !sameScope(diagnosisScope, scope);
  const routeRequest = useManagementRequest<ManagementSummary>(needsRouteQuery ? summaryPath(diagnosisScope) : null);
  const diagnosis = needsRouteQuery ? routeRequest : overview;
  const table = useManagementRequest<ManagementOrderPage>(orderPath(orderView, page), {
    path: orderPath(initialOrderView, 1), data: initialOrders,
  });

  const { status, sort, minDelay } = orderView;
  const orders = table.data;
  const orderScope = `${scopeLabel(orderView)} · compras de ${periodLabel(orderView)}`;
  const canResetOrders = !sameScope(orderView, diagnosisScope);

  function updateOrders(view: ManagementOrderView) {
    setOrderView(view);
    setPage(1);
  }

  function changeDate(field: "start" | "end", value: string) {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setPeriodError(false);
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.start || !draft.end || draft.start > draft.end) {
      setPeriodError(true);
      return;
    }
    setPeriodError(false);
    setScope(draft);
    setSelectedRoute(null);
    updateOrders({ ...orderView, ...draft });
  }

  function openOrders(nextScope: ManagementScope, nextStatus: DeliveryStatus) {
    updateOrders(orderViewFor(nextScope, nextStatus, nextStatus === "late" ? "delay" : "recent"));
    focusSection("pedidos");
  }

  function selectRoute(route: Route) {
    const { origin, destination } = route;
    setSelectedRoute({ origin, destination });
    updateOrders(orderViewFor({ ...scope, origin, destination }, "late", "delay"));
    focusSection("diagnostico");
  }

  function clearRoute() {
    setSelectedRoute(null);
    updateOrders(orderViewFor(scope, "late"));
    focusSection("rotas");
  }

  function showEvidence(view: ManagementOrderView) {
    updateOrders(view);
    setChatOpen(false);
    focusSection("pedidos");
  }

  function closeChat() {
    setChatOpen(false);
    chatToggle.current?.focus();
  }

  return (
    <>
      <header className="topbar">
        <div className="shell topbar-inner">
          <Link className="brand" href="/copiloto" aria-label="Copiloto de Entregas, início do painel">
            <Image className="brand-mark" src="/icon.svg" alt="" width={40} height={40} unoptimized />
            <span>Copiloto de Entregas</span>
          </Link>
          <a className="source-link" href={dataInfo.source} target="_blank" rel="noreferrer" aria-label="Dados da Olist">
            <span>Dados da Olist</span> <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </div>
      </header>

      <main className="shell">
        <section className="intro" aria-labelledby="dashboard-title">
          <div className="intro-copy">
            <h1 id="dashboard-title">Desempenho das entregas</h1>
            <p>Compare períodos e descubra em quais rotas os atrasos aumentaram.</p>
            <p className="historical-range">Histórico de compras · {periodLabel({ start: dataInfo.firstPurchase, end: dataInfo.lastPurchase })}</p>
          </div>
          <div className="chat-entry">
            <button ref={chatToggle} type="button" className="chat-toggle" aria-expanded={chatOpen} aria-controls="copiloto-chat" onClick={() => setChatOpen((open) => !open)}>
              <Sparkles size={20} aria-hidden="true" /> Perguntar à IA
            </button>
            {chatModel && <p className="chat-model">Modelo do chat · {chatModel}</p>}
          </div>
        </section>

        <form className="filters" aria-label="Filtros por data da compra" onSubmit={applyFilters}>
          <label>
            <span>Compra inicial</span>
            <input type="date" required min={dataInfo.firstPurchase} max={dataInfo.lastPurchase} value={draft.start}
              onChange={(event) => changeDate("start", event.target.value)} />
          </label>
          <label>
            <span>Compra final</span>
            <input type="date" required min={dataInfo.firstPurchase} max={dataInfo.lastPurchase} value={draft.end}
              onChange={(event) => changeDate("end", event.target.value)} />
          </label>
          <StatePicker label="UF de origem" options={dataInfo.originOptions} value={draft.origin}
            onChange={(origin) => setDraft({ ...draft, origin })} />
          <StatePicker label="UF de destino" options={dataInfo.destinationOptions} value={draft.destination}
            onChange={(destination) => setDraft({ ...draft, destination })} />
          <button type="submit" className="primary-action">Aplicar filtros</button>
        </form>
        {periodError && <p className="feedback" role="alert">A data inicial deve ser anterior ou igual à data final.</p>}

        <div className="management-content" aria-busy={overview.pending}>
          {overview.pending && <p className="card panel-empty" role="status">Atualizando a comparação de períodos…</p>}
          {overview.error && (
            <p className="card panel-empty" role="alert">
              Não foi possível carregar a comparação.{" "}
              <button type="button" className="text-control" onClick={overview.retry}>Tentar de novo</button>
            </p>
          )}
          {overview.data && (
            <>
              <PeriodComparison scope={scope} summary={overview.data} onOpenOrders={openOrders} />
              <div className="management-grid">
                <WeeklyChart scope={scope} weeks={overview.data.weeks} onOpenOrders={openOrders} />
                <RouteRanking key={overviewPath}
                  routes={overview.data.routes.filter((route) => route.current.delivered >= minimum && route.previous.delivered >= minimum)}
                  minimum={minimum} volumeOptions={dataInfo.routeVolumeOptions}
                  onMinimumChange={setMinimum} activeRoute={diagnosisScope} onSelectRoute={selectRoute} />
              </div>
            </>
          )}
          {(overview.data || selectedRoute) && (
            <RouteDiagnosis scope={diagnosisScope}
              summary={diagnosis.data} pending={diagnosis.pending} error={diagnosis.error} onRetry={diagnosis.retry}
              onReset={selectedRoute && overview.data ? clearRoute : undefined} onOpenOrders={openOrders} />
          )}
        </div>

        <section className="card records" id="pedidos" tabIndex={-1} aria-labelledby="records-title" aria-busy={table.pending}>
          <div className="card-heading">
            <div>
              <h2 id="records-title">Pedidos do recorte</h2>
              <p>{orderScope}</p>
              {canResetOrders && (
                <button type="button" className="text-control reset-orders"
                  onClick={() => updateOrders(orderViewFor(diagnosisScope, "late"))}>Usar recorte da análise</button>
              )}
            </div>
            <div className="record-controls">
              <label><span>Situação</span>
                <select value={status} onChange={(event) => updateOrders({ ...orderView, status: event.target.value as DeliveryStatus, minDelay: 0 })}>
                  {deliveryStatuses.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label>
              <label><span>Ordenar por</span>
                <select value={sort} onChange={(event) => updateOrders({ ...orderView, sort: event.target.value as OrderSort })}>
                  <option value="recent">Compra mais recente</option>
                  <option value="delay">Maior atraso</option>
                </select>
              </label>
            </div>
          </div>
          {minDelay > 0 && (
            <div className="active-delay">
              <span>Atraso mínimo de {integers.format(minDelay)} {minDelay === 1 ? "dia" : "dias"}</span>
              <button type="button" onClick={() => updateOrders({ ...orderView, minDelay: 0 })}>Limpar</button>
            </div>
          )}
          {table.pending && <p className="panel-empty" role="status">Atualizando os pedidos…</p>}
          {table.error && (
            <p className="panel-empty" role="alert">
              Não foi possível carregar os pedidos.{" "}
              <button type="button" className="text-control" onClick={table.retry}>Tentar de novo</button>
            </p>
          )}
          {orders && (
            <>
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabela de pedidos do recorte">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Pedido</th><th scope="col">Origem</th><th scope="col">Destino</th><th scope="col">Compra</th>
                      <th scope="col">Coleta</th><th scope="col">Prometida</th><th scope="col">Entrega</th><th scope="col">Prazo</th><th scope="col">Nota</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.orders.map(([id, origin, destination, purchased, collected, promised, delivered, days, review]) => (
                      <tr key={id}>
                        <td><code title={id}>{id.slice(0, 8)}</code></td>
                        <td title={placeLabel(origin)}>{origin.length === 2 ? origin : placeLabel(origin)}</td>
                        <td title={placeLabel(destination)}>{destination}</td>
                        <td>{dateLabel(purchased)}</td>
                        <td>{collected ? dateLabel(collected) : "—"}</td>
                        <td>{dateLabel(promised)}</td>
                        <td>{dateLabel(delivered)}</td>
                        <td><span className={`delay ${days > 0 ? "late" : days === 0 ? "onDate" : "early"}`}>{describeDifference(days)}</span></td>
                        <td>{review ?? "—"}</td>
                      </tr>
                    ))}
                    {!orders.orders.length && <tr><td colSpan={9} className="empty-cell">Nenhum pedido com esses filtros.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="table-footer">
                <span>{integers.format(orders.total)} {orders.total === 1 ? "pedido" : "pedidos"}</span>
                <div className="pagination" aria-label="Páginas de pedidos">
                  <button type="button" aria-label="Página anterior" disabled={orders.page <= 1} onClick={() => setPage(orders.page - 1)}><ChevronLeft size={18} /></button>
                  <span>{orders.page} de {orders.pages}</span>
                  <button type="button" aria-label="Próxima página" disabled={orders.page >= orders.pages} onClick={() => setPage(orders.page + 1)}><ChevronRight size={18} /></button>
                </div>
              </div>
            </>
          )}
        </section>

        <details className="method">
          <summary><CircleHelp size={15} aria-hidden="true" /> Fonte e critérios</summary>
          <p>Os filtros usam a data de compra. A taxa divide os atrasos pelo total de pedidos entregues com UF de destino e datas de entrega real e prometida. Entregas no dia prometido contam como dentro do prazo.</p>
          <p>A origem usa as UFs dos vendedores no pedido. Quando há vendedores de UFs diferentes, o pedido aparece em Múltiplas UFs. A nota vem da avaliação com resposta mais recente.</p>
          <div><a href={dataInfo.source}>Fonte dos dados</a> · <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.pt-br">CC BY-NC-SA 4.0</a> · <a href={portfolioUrl}>Voltar ao portfólio</a></div>
        </details>
      </main>
      <ChatPanel open={chatOpen} initialAvailability={chatModel !== null} scope={orderScope} view={orderView} minVolume={minimum}
        onClose={closeChat} onShowOrders={showEvidence} />
    </>
  );
}
