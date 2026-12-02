"use client";

import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, MoveRight } from "lucide-react";
import {
  dateLabel, decimals, integers, periodLabel, rateLabel, routeLabel, scopeLabel, share,
} from "../lib/presentation";
import type { ManagementScope, ManagementSummary } from "../lib/management-types";
import type { DeliveryStatus } from "../lib/types";

type Metrics = ManagementSummary["current"];
type Route = ManagementSummary["routes"][number];
type OpenOrders = (scope: ManagementScope, status: DeliveryStatus) => void;

const preciseDays = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const routePageSize = 6;
const trendLabels = { up: "A taxa aumentou", down: "A taxa caiu", flat: "Taxa praticamente estável" };

function signedChange(value: number, format: Intl.NumberFormat, unit: string) {
  // Suppress the sign when the change rounds to zero at the displayed precision.
  const magnitude = format.format(Math.abs(value));
  if (magnitude === "0") return `0 ${unit}`;
  const sign = value > 0 ? "+" : "−";
  return `${sign}${magnitude} ${unit}`;
}

function PeriodMetric({ label, scope, metrics, onOpenOrders }: {
  label: string; scope: ManagementScope; metrics: Metrics; onOpenOrders: OpenOrders;
}) {
  return (
    <div className="period-metric">
      <h3>{label}</h3>
      <time dateTime={scope.start}>{dateLabel(scope.start)}</time>
      {" a "}
      <time dateTime={scope.end}>{dateLabel(scope.end)}</time>
      <strong className="period-rate">{rateLabel(metrics.rate)}</strong>
      {metrics.delivered > 0 ? (
        <p>
          {integers.format(metrics.late)} {metrics.late === 1 ? "atraso" : "atrasos"} em {integers.format(metrics.delivered)} {metrics.delivered === 1 ? "entrega" : "entregas"}
        </p>
      ) : <p>Sem entregas elegíveis</p>}
      {metrics.late > 0 && (
        <button type="button" className="text-control period-orders"
          aria-label={`Ver atrasados do ${label.toLowerCase()}`} onClick={() => onOpenOrders(scope, "late")}>
          Ver atrasados <ArrowUpRight size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function PeriodComparison({ scope, summary, onOpenOrders }: {
  scope: ManagementScope; summary: ManagementSummary; onOpenOrders: OpenOrders;
}) {
  const { current, previous, previousPeriod, withinPurchaseHistory, delta, lateReviews } = summary;
  const previousScope = { ...scope, ...previousPeriod };
  const visiblyChanged = delta !== null && decimals.format(Math.abs(delta)) !== "0";
  const trend = visiblyChanged ? delta > 0 ? "up" : "down" : "flat";
  const TrendIcon = trend === "up" ? ArrowUpRight : trend === "down" ? ArrowDownRight : null;
  return (
    <section className="card" aria-labelledby="period-title">
      <div className="card-heading">
        <div>
          <h2 id="period-title">Taxa de atraso</h2>
          <p>{scopeLabel(scope)} · períodos de compra com a mesma duração</p>
        </div>
      </div>
      <div className="period-grid">
        <PeriodMetric label="Período anterior" scope={previousScope} metrics={previous} onOpenOrders={onOpenOrders} />
        <PeriodMetric label="Período selecionado" scope={scope} metrics={current} onOpenOrders={onOpenOrders} />
        <div className="period-delta" data-trend={trend}>
          <span>{delta === null ? "Comparação indisponível" : trendLabels[trend]}</span>
          <strong>
            {TrendIcon && <TrendIcon size={23} aria-hidden="true" />}
            {delta === null ? "—" : signedChange(delta, decimals, "p.p.")}
          </strong>
          <p>Variação em pontos percentuais</p>
        </div>
      </div>
      {(!withinPurchaseHistory.current || !withinPurchaseHistory.previous) && (
        <p className="diagnosis-note">A comparação inclui datas fora do histórico de compras da base.</p>
      )}
      <div className="period-details">
        <button type="button" className="text-control" onClick={() => onOpenOrders(scope, "byDate")}>
          {integers.format(current.early + current.onDate)} no prazo <ArrowUpRight size={14} aria-hidden="true" />
        </button>
        {lateReviews.reviewed > 0 ? (
          <p>
            <strong>{rateLabel(share(lateReviews.lowRated, lateReviews.reviewed))}</strong> de notas 1 ou 2
            <span> · {integers.format(lateReviews.lowRated)} de {integers.format(lateReviews.reviewed)} atrasados avaliados</span>
          </p>
        ) : <p>Sem avaliações de pedidos atrasados</p>}
      </div>
    </section>
  );
}

export function WeeklyChart({ scope, weeks, onOpenOrders }: {
  scope: ManagementScope; weeks: ManagementSummary["weeks"]; onOpenOrders: OpenOrders;
}) {
  const peak = weeks.reduce((max, week) => Math.max(max, week.rate ?? 0), 0);
  const interval = peak > 50 ? 25 : peak > 20 ? 10 : peak > 10 ? 5 : peak > 5 ? 2 : 1;
  const limit = Math.max(interval * 2, Math.ceil(peak / interval) * interval);
  const ticks = Array.from({ length: limit / interval + 1 }, (_, index) => limit - index * interval);

  return (
    <section className="card weekly-card" aria-labelledby="weekly-title">
      <div className="card-heading">
        <div>
          <h2 id="weekly-title">Atraso por semana de compra</h2>
          <p>Selecione uma semana para ver os pedidos atrasados.</p>
        </div>
      </div>
      {!weeks.some((week) => week.delivered) ? <p className="panel-empty">Sem entregas elegíveis neste período.</p> : (
        <div className="weekly-scroll" tabIndex={0} role="region" aria-label="Gráfico semanal">
          <div className="weekly-plot" style={{ minWidth: Math.max(200, 42 + weeks.length * 43) }}>
            <div className="weekly-grid" aria-hidden="true">
              {ticks.map((tick) => <div key={tick}><span>{tick}%</span><i /></div>)}
            </div>
            <div className="weekly-bars" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
              {weeks.map((week) => {
                const label = `${periodLabel(week)} · ${week.rate === null ? "sem entregas" : `${rateLabel(week.rate)} · ${integers.format(week.late)} atrasos em ${integers.format(week.delivered)} entregas`}`;
                return (
                  <button key={week.start} type="button" className="weekly-column" aria-label={label} title={label}
                    onClick={() => onOpenOrders({ ...scope, start: week.start, end: week.end }, "late")}>
                    <span className="weekly-bar" data-empty={week.rate === null} aria-hidden="true"
                      style={{ height: `${(week.rate ?? 0) / limit * 100}%` }} />
                    <span className="weekly-label">{dateLabel(week.start).slice(0, 5)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function RouteRanking({ routes, minimum, volumeOptions, onMinimumChange, onSelectRoute, activeRoute }: {
  routes: ManagementSummary["routes"]; minimum: number; onMinimumChange: (value: number) => void;
  volumeOptions: readonly number[];
  onSelectRoute: (route: Route) => void; activeRoute: Pick<ManagementScope, "origin" | "destination">;
}) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(routes.length / routePageSize));
  const currentPage = Math.min(page, pages);
  const pageStart = (currentPage - 1) * routePageSize;
  return (
    <section className="card ranking-card" id="rotas" tabIndex={-1} aria-labelledby="routes-title">
      <div className="card-heading">
        <div>
          <h2 id="routes-title">Rotas com maior alta</h2>
          <p>Variação da taxa de atraso por UF de origem e destino.</p>
        </div>
        <label className="ranking-filter">
          <span>Entregas mínimas por período</span>
          <select value={minimum} onChange={(event) => {
            setPage(1);
            onMinimumChange(Number(event.target.value));
          }}>
            {volumeOptions.map((option) => (
              <option key={option} value={option}>{option ? `${integers.format(option)} entregas` : "Todas as comparáveis"}</option>
            ))}
          </select>
        </label>
      </div>
      {!routes.length ? <p className="panel-empty">Nenhuma rota teve alta com o volume mínimo nos dois períodos.</p> : (
        <>
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Ranking de rotas">
            <table className="ranking-table">
              <thead>
                <tr>
                  <th scope="col">Rota</th>
                  <th scope="col">Anterior</th>
                  <th scope="col">Atual</th>
                  <th scope="col">Variação</th>
                </tr>
              </thead>
              <tbody>
                {routes.slice(pageStart, pageStart + routePageSize).map((route) => {
                  const routeName = routeLabel(route.origin, route.destination);
                  const selected = activeRoute.origin === route.origin && activeRoute.destination === route.destination;
                  return (
                    <tr key={routeName}>
                      <td>
                        <button type="button" className="text-control route-control"
                          aria-label={`Investigar rota ${routeName}`} aria-pressed={selected} aria-controls="diagnostico"
                          onClick={() => onSelectRoute(route)}>
                          {routeName} <ArrowUpRight size={13} aria-hidden="true" />
                        </button>
                      </td>
                      {[route.previous, route.current].map((metrics, index) => (
                        <td key={index}>
                          <strong>{rateLabel(metrics.rate)}</strong>
                          <span className="ranking-count">{integers.format(metrics.late)} de {integers.format(metrics.delivered)}</span>
                        </td>
                      ))}
                      <td><strong className="ranking-increase">{signedChange(route.delta, decimals, "p.p.")}</strong></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-footer ranking-footer">
            <span>{integers.format(routes.length)} {routes.length === 1 ? "rota com alta" : "rotas com alta"}</span>
            {pages > 1 && (
              <div className="pagination" aria-label="Páginas do ranking">
                <button type="button" aria-label="Página anterior do ranking" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={17} /></button>
                <span>{currentPage} de {pages}</span>
                <button type="button" aria-label="Próxima página do ranking" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={17} /></button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export function RouteDiagnosis({ scope, summary, pending, error, onRetry, onReset, onOpenOrders }: {
  scope: ManagementScope; summary: ManagementSummary | null; pending: boolean; error: boolean;
  onRetry: () => void; onReset?: () => void; onOpenOrders: OpenOrders;
}) {
  const [measure, setMeasure] = useState<"mean" | "median">("mean");
  const diagnosis = summary && (summary.current.delivered > 0 || summary.previous.delivered > 0)
    ? summary.diagnosis : null;
  const selected = Boolean(scope.origin && scope.destination);
  const stages = (diagnosis ? [
    { label: "Compra até a coleta", current: diagnosis.currentStages.purchaseToCollection[measure], previous: diagnosis.previousStages.purchaseToCollection[measure] },
    { label: "Coleta até a entrega", current: diagnosis.currentStages.collectionToDelivery[measure], previous: diagnosis.previousStages.collectionToDelivery[measure] },
  ] : []).map((stage) => ({
    ...stage,
    change: stage.current === null || stage.previous === null ? null : stage.current - stage.previous,
  }));
  const highestIncrease = Math.max(0, ...stages.map((stage) => stage.change ?? 0));
  const slowerStages = stages.filter((stage) => stage.change === highestIncrease).map((stage) => stage.label.toLowerCase());

  return (
    <section className="card diagnosis-card" id="diagnostico" tabIndex={-1} aria-labelledby="diagnosis-title" aria-busy={pending}>
      <div className="card-heading">
        <div>
          <h2 id="diagnosis-title">{selected ? `Diagnóstico · ${routeLabel(scope.origin, scope.destination)}` : "Diagnóstico da rota"}</h2>
          <p>{selected ? `Compras de ${periodLabel(scope)}` : "Escolha uma rota no ranking ou selecione uma origem e um destino."}</p>
        </div>
        {onReset && <button type="button" className="secondary-action" onClick={onReset}>Voltar ao ranking</button>}
      </div>
      {pending && <p className="panel-empty" role="status">Consultando a rota…</p>}
      {error && <div className="panel-empty" role="alert">Não foi possível carregar a rota. <button type="button" className="text-control" onClick={onRetry}>Tentar de novo</button></div>}
      {selected && summary && !diagnosis && <p className="panel-empty">O recorte ainda não tem dados para detalhar a rota.</p>}
      {summary && diagnosis && (
        <div className="diagnosis-content">
          <div className="diagnostic-baselines">
            <div>
              <span>Período anterior · {periodLabel(summary.previousPeriod)}</span>
              <strong>{summary.previous.rate === null ? "Sem entregas elegíveis" : `${rateLabel(summary.previous.rate)} de atraso`}</strong>
              <button type="button" className="text-control" onClick={() => onOpenOrders({ ...scope, ...summary.previousPeriod }, "late")}>
                {integers.format(summary.previous.late)} de {integers.format(summary.previous.delivered)} entregas <ArrowUpRight size={13} aria-hidden="true" />
              </button>
            </div>
            <MoveRight aria-hidden="true" size={21} />
            <div>
              <span>Período selecionado · {periodLabel(scope)}</span>
              <strong>{summary.current.rate === null ? "Sem entregas elegíveis" : `${rateLabel(summary.current.rate)} de atraso`}</strong>
              <button type="button" className="text-control" onClick={() => onOpenOrders(scope, "late")}>
                {integers.format(summary.current.late)} de {integers.format(summary.current.delivered)} entregas <ArrowUpRight size={13} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="diagnosis-grid">
            <div>
              <div className="diagnosis-heading">
                <h3>Tempo por etapa</h3>
                <fieldset className="measure-control">
                  <legend className="sr-only">Medida de duração</legend>
                  <label><input type="radio" name="diagnosis-measure" value="mean" checked={measure === "mean"} onChange={() => setMeasure("mean")} /><span>Média</span></label>
                  <label><input type="radio" name="diagnosis-measure" value="median" checked={measure === "median"} onChange={() => setMeasure("median")} /><span>Mediana</span></label>
                </fieldset>
              </div>
              <div className="table-scroll diagnosis-stages" tabIndex={0} role="region" aria-label="Duração por etapa">
                <table>
                  <thead>
                    <tr><th scope="col">Etapa</th><th scope="col">Anterior</th><th scope="col">Atual</th><th scope="col">Variação</th></tr>
                  </thead>
                  <tbody>
                    {stages.map(({ label, current, previous, change }) => (
                        <tr key={label}>
                          <th scope="row">{label}</th>
                          <td>{previous === null ? "—" : `${preciseDays.format(previous)} d`}</td>
                          <td>{current === null ? "—" : `${preciseDays.format(current)} d`}</td>
                          <td className={change !== null && change > 0 ? "ranking-increase" : undefined}>
                            {change === null ? "—" : signedChange(change, preciseDays, "d")}
                          </td>
                        </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {highestIncrease > 0 && preciseDays.format(highestIncrease) !== "0" && (
                <p className="diagnosis-note">
                  A maior alta de duração foi em <strong>{slowerStages.join(" e ")}</strong> ({signedChange(highestIncrease, preciseDays, "d")}).
                </p>
              )}
              <p className="diagnosis-note">
                Pedidos com compra, coleta e entrega em ordem cronológica · {integers.format(diagnosis.previousStages.sample)} no período anterior e {integers.format(diagnosis.currentStages.sample)} no atual.
              </p>
            </div>
            <div className="diagnosis-reviews">
              <h3>Notas 1 ou 2 no período atual</h3>
              {([
                { label: "Com atraso", data: diagnosis.reviews.late },
                { label: "No prazo", data: diagnosis.reviews.onTime },
              ]).map(({ label, data }) => (
                <div key={label}>
                  <span>{label}</span>
                  <strong>{rateLabel(share(data.lowRated, data.reviewed))}</strong>
                  <small>{integers.format(data.lowRated)} de {integers.format(data.reviewed)} avaliados</small>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
