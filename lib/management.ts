import { readFileSync } from "node:fs";
import path from "node:path";
import type {
  ManagementDataInfo, ManagementMetrics, ManagementOrder, ManagementOrderPage, ManagementOrderView,
  ManagementPeriod, ManagementReviewCounts, ManagementRoute, ManagementScope, ManagementStageDuration,
  ManagementStageSample, ManagementSummary,
} from "./management-types";

const DAY = 86_400_000;
const WEEK = 7 * DAY;
export const DEFAULT_MINIMUM_ROUTE_VOLUME = 30;
export const ROUTE_VOLUME_OPTIONS: readonly number[] = [0, 10, DEFAULT_MINIMUM_ROUTE_VOLUME, 100];
// The opening example has comparable routes and a complete preceding window.
const featuredPeriod = { start: "2018-01-04", end: "2018-01-31" };

type Dataset = Pick<ManagementDataInfo, "source" | "firstPurchase" | "lastPurchase"> & {
  orders: ManagementOrder[];
};
type Totals = Omit<ManagementMetrics, "rate">;

let dataset: Dataset | undefined;
let dataInfo: ManagementDataInfo | undefined;

function getDataset() {
  dataset ??= JSON.parse(
    readFileSync(path.join(process.cwd(), "data", "management.json"), "utf8"),
  ) as Dataset;
  return dataset;
}

function timestamp(date: string) {
  return Date.parse(`${date}T00:00:00Z`);
}

function isoDate(time: number) {
  return new Date(time).toISOString().slice(0, 10);
}

function isCalendarDate(date: string) {
  const time = timestamp(date);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(time) && isoDate(time) === date;
}

export function getManagementDataInfo(): ManagementDataInfo {
  if (dataInfo) return dataInfo;
  const { source, firstPurchase, lastPurchase, orders } = getDataset();
  const origins = new Set<string>();
  const destinations = new Set<string>();
  for (const [, origin, destination] of orders) {
    origins.add(origin);
    destinations.add(destination);
  }
  const defaultPeriod = firstPurchase <= featuredPeriod.start && lastPurchase >= featuredPeriod.end
    ? featuredPeriod
    : { start: isoDate(Math.max(timestamp(firstPurchase), timestamp(lastPurchase) - 27 * DAY)), end: lastPurchase };
  dataInfo = {
    source, firstPurchase, lastPurchase, defaultPeriod, defaultMinimumRouteVolume: DEFAULT_MINIMUM_ROUTE_VOLUME,
    routeVolumeOptions: ROUTE_VOLUME_OPTIONS,
    originOptions: [...origins].sort(),
    destinationOptions: [...destinations].sort(),
  };
  return dataInfo;
}

export function readManagementScope(params: URLSearchParams): ManagementScope | null {
  const start = params.get("start") ?? "";
  const end = params.get("end") ?? "";
  const origin = params.get("origin") ?? "";
  const destination = params.get("destination") ?? "";
  if (!isCalendarDate(start) || !isCalendarDate(end) || start > end
    || (origin && !/^(?:[A-Z]{2}|MULTI|UNKNOWN)$/.test(origin))
    || (destination && !/^[A-Z]{2}$/.test(destination))) return null;
  const firstDay = timestamp(start);
  if (firstDay - (timestamp(end) - firstDay + DAY) < timestamp("0000-01-01")) return null;
  return { start, end, origin, destination };
}

export function getPreviousPeriod({ start, end }: ManagementPeriod): ManagementPeriod {
  const firstDay = timestamp(start);
  const length = timestamp(end) - firstDay + DAY;
  return { start: isoDate(firstDay - length), end: isoDate(firstDay - DAY) };
}

function selectedOrders({ start, end, origin, destination }: ManagementScope) {
  return getDataset().orders.filter(([, from, to, purchased]) => purchased >= start && purchased <= end
    && (!origin || from === origin) && (!destination || to === destination));
}

function newTotals(): Totals {
  return { delivered: 0, early: 0, onDate: 0, late: 0, reviewed: 0, lowRated: 0 };
}

function addReview(counts: ManagementReviewCounts, review: number | null) {
  if (review === null) return;
  counts.reviewed += 1;
  if (review <= 2) counts.lowRated += 1;
}

function addOrder(totals: Totals, order: ManagementOrder) {
  const days = order[7];
  totals.delivered += 1;
  totals[days < 0 ? "early" : days === 0 ? "onDate" : "late"] += 1;
  addReview(totals, order[8]);
}

function toMetrics(totals: Totals): ManagementMetrics {
  return { ...totals, rate: totals.delivered ? 100 * totals.late / totals.delivered : null };
}

function countPeriod(orders: ManagementOrder[]) {
  const totals = newTotals();
  const reviews = { late: { reviewed: 0, lowRated: 0 }, onTime: { reviewed: 0, lowRated: 0 } };
  for (const order of orders) {
    addOrder(totals, order);
    addReview(order[7] > 0 ? reviews.late : reviews.onTime, order[8]);
  }
  return { metrics: toMetrics(totals), reviews };
}

function groupRoutes(orders: ManagementOrder[]) {
  const routes = new Map<string, Totals>();
  for (const order of orders) {
    const key = `${order[1]}:${order[2]}`;
    let group = routes.get(key);
    if (!group) {
      group = newTotals();
      routes.set(key, group);
    }
    addOrder(group, order);
  }
  return routes;
}

function rankRoutes(currentOrders: ManagementOrder[], previousOrders: ManagementOrder[], minVolume: number) {
  const previousRoutes = groupRoutes(previousOrders);
  const routes: ManagementRoute[] = [];
  for (const [key, currentTotals] of groupRoutes(currentOrders)) {
    const previousTotals = previousRoutes.get(key);
    if (!previousTotals || currentTotals.delivered < minVolume || previousTotals.delivered < minVolume) continue;
    const current = toMetrics(currentTotals);
    const previous = toMetrics(previousTotals);
    if (current.rate === null || previous.rate === null || current.rate <= previous.rate) continue;
    const [origin, destination] = key.split(":");
    routes.push({ origin, destination, current, previous, delta: current.rate - previous.rate });
  }
  return routes.sort((a, b) => b.delta - a.delta || b.current.delivered - a.current.delivered
    || a.origin.localeCompare(b.origin) || a.destination.localeCompare(b.destination));
}

function monday(time: number) {
  return time - ((new Date(time).getUTCDay() + 6) % 7) * DAY;
}

function weeklySeries(scope: ManagementPeriod, orders: ManagementOrder[]) {
  const { firstPurchase, lastPurchase } = getDataset();
  const selectedStart = timestamp(scope.start);
  const selectedEnd = timestamp(scope.end);
  const first = Math.max(selectedStart, timestamp(firstPurchase));
  const last = Math.min(selectedEnd, timestamp(lastPurchase));
  if (first > last) return [];
  const totalsByWeek = new Map<number, Totals>();
  for (const order of orders) {
    const mondayTime = monday(timestamp(order[3]));
    let totals = totalsByWeek.get(mondayTime);
    if (!totals) {
      totals = newTotals();
      totalsByWeek.set(mondayTime, totals);
    }
    addOrder(totals, order);
  }
  const weeks: ManagementSummary["weeks"] = [];
  for (let time = monday(first); time <= last; time += WEEK) {
    const { delivered, late, rate } = toMetrics(totalsByWeek.get(time) ?? newTotals());
    weeks.push({
      start: isoDate(Math.max(time, selectedStart)), end: isoDate(Math.min(time + 6 * DAY, selectedEnd)),
      delivered, late, rate,
    });
  }
  return weeks;
}

function stageDuration(days: number[]): ManagementStageDuration {
  if (!days.length) return { mean: null, median: null };
  days.sort((a, b) => a - b);
  const middle = Math.floor(days.length / 2);
  return {
    mean: days.reduce((total, current) => total + current, 0) / days.length,
    median: (days[middle] + days[Math.floor((days.length - 1) / 2)]) / 2,
  };
}

function stageSample(orders: ManagementOrder[]): ManagementStageSample {
  const purchaseToCollection: number[] = [];
  const collectionToDelivery: number[] = [];
  for (const [, , , purchased, collected, , delivered] of orders) {
    if (!collected || collected < purchased || collected > delivered) continue;
    const collectedTime = timestamp(collected);
    purchaseToCollection.push((collectedTime - timestamp(purchased)) / DAY);
    collectionToDelivery.push((timestamp(delivered) - collectedTime) / DAY);
  }
  return {
    sample: purchaseToCollection.length,
    purchaseToCollection: stageDuration(purchaseToCollection),
    collectionToDelivery: stageDuration(collectionToDelivery),
  };
}

export function getManagementSummary(
  scope: ManagementScope, minVolume = DEFAULT_MINIMUM_ROUTE_VOLUME,
): ManagementSummary {
  const { firstPurchase, lastPurchase } = getDataset();
  const withinPurchaseHistory = ({ start, end }: ManagementPeriod) => start >= firstPurchase && end <= lastPurchase;
  const previousPeriod = getPreviousPeriod(scope);
  const currentOrders = selectedOrders(scope);
  const previousOrders = selectedOrders({ ...scope, ...previousPeriod });
  const { metrics: current, reviews } = countPeriod(currentOrders);
  const { metrics: previous } = countPeriod(previousOrders);
  return {
    current,
    previous,
    previousPeriod,
    withinPurchaseHistory: { current: withinPurchaseHistory(scope), previous: withinPurchaseHistory(previousPeriod) },
    delta: current.rate === null || previous.rate === null ? null : current.rate - previous.rate,
    lateReviews: reviews.late,
    routes: rankRoutes(currentOrders, previousOrders, minVolume),
    weeks: weeklySeries(scope, currentOrders),
    diagnosis: scope.origin && scope.destination ? {
      currentStages: stageSample(currentOrders), previousStages: stageSample(previousOrders), reviews,
    } : null,
  };
}

function matchesStatus(days: number, status: ManagementOrderView["status"]) {
  return status === "all" || (status === "early" && days < 0) || (status === "onDate" && days === 0)
    || (status === "late" && days > 0) || (status === "byDate" && days <= 0);
}

export function getManagementOrders(view: ManagementOrderView, requestedPage: number): ManagementOrderPage {
  const { status, sort, minDelay } = view;
  const orders = selectedOrders(view).filter((order) => (!minDelay || order[7] >= minDelay)
    && matchesStatus(order[7], status));
  // The prepared snapshot is already ordered by purchase date and full order ID.
  if (sort === "delay") orders.sort((a, b) => b[7] - a[7]);
  const pageSize = 8;
  const pages = Math.max(1, Math.ceil(orders.length / pageSize));
  const page = Math.min(requestedPage, pages);
  return { orders: orders.slice((page - 1) * pageSize, page * pageSize), total: orders.length, page, pages };
}
