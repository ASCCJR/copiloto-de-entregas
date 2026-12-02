import type { DeliveryStatus, OrderSort } from "./types";

export type ManagementPeriod = { start: string; end: string };

export type ManagementScope = ManagementPeriod & {
  origin: string;
  destination: string;
};

export type ManagementOrderView = ManagementScope & {
  status: DeliveryStatus;
  sort: OrderSort;
  minDelay: number;
};

export type ManagementOrder = [
  id: string,
  origin: string,
  destination: string,
  purchased: string,
  collected: string | null,
  promised: string,
  delivered: string,
  days: number,
  review: number | null,
];

export type ManagementOrderPage = {
  orders: ManagementOrder[];
  total: number;
  page: number;
  pages: number;
};

export type ManagementReviewCounts = { reviewed: number; lowRated: number };

export type ManagementMetrics = ManagementReviewCounts & {
  delivered: number;
  early: number;
  onDate: number;
  late: number;
  rate: number | null;
};

export type ManagementRoute = {
  origin: string;
  destination: string;
  current: ManagementMetrics;
  previous: ManagementMetrics;
  delta: number;
};

export type ManagementStageDuration = { mean: number | null; median: number | null };

export type ManagementStageSample = {
  sample: number;
  purchaseToCollection: ManagementStageDuration;
  collectionToDelivery: ManagementStageDuration;
};

export type ManagementDiagnosis = {
  currentStages: ManagementStageSample;
  previousStages: ManagementStageSample;
  reviews: { late: ManagementReviewCounts; onTime: ManagementReviewCounts };
};

export type ManagementSummary = {
  current: ManagementMetrics;
  previous: ManagementMetrics;
  previousPeriod: ManagementPeriod;
  withinPurchaseHistory: { current: boolean; previous: boolean };
  delta: number | null;
  lateReviews: ManagementReviewCounts;
  routes: ManagementRoute[];
  weeks: (ManagementPeriod & Pick<ManagementMetrics, "delivered" | "late" | "rate">)[];
  diagnosis: ManagementDiagnosis | null;
};

export type ManagementDataInfo = {
  source: string;
  firstPurchase: string;
  lastPurchase: string;
  originOptions: string[];
  destinationOptions: string[];
  defaultPeriod: ManagementPeriod;
  defaultMinimumRouteVolume: number;
  routeVolumeOptions: readonly number[];
};
