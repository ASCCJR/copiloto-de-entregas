import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  getManagementOrders, getManagementSummary, getPreviousPeriod, readManagementScope,
} from "../lib/management.ts";

const scope = { start: "2018-01-04", end: "2018-01-05", origin: "", destination: "" };
const routeScope = { ...scope, origin: "SP", destination: "CE" };
const sampleOrders = [
  ["outside-after", "SP", "CE", "2018-01-06", null, "2018-01-10", "2018-01-12", 2, null],
  ["small-current", "SC", "PB", "2018-01-05", null, "2018-01-09", "2018-01-15", 6, 1],
  ["multi-current", "MULTI", "SP", "2018-01-05", "2018-01-06", "2018-01-15", "2018-01-10", -5, null],
  ["current-end", "SP", "CE", "2018-01-05", "2018-01-08", "2018-01-10", "2018-01-10", 0, 5],
  ["current-start", "SP", "CE", "2018-01-04", "2018-01-05", "2018-01-06", "2018-01-09", 3, 2],
  ["current-invalid-stage", "SP", "CE", "2018-01-04", "2018-01-03", "2018-01-08", "2018-01-09", 1, null],
  ["small-previous", "SC", "PB", "2018-01-03", "2018-01-03", "2018-01-08", "2018-01-07", -1, 5],
  ["previous-end", "SP", "CE", "2018-01-03", "2018-01-04", "2018-01-08", "2018-01-08", 0, 2],
  ["previous-start", "SP", "CE", "2018-01-02", "2018-01-03", "2018-01-07", "2018-01-06", -1, 4],
  ["outside-before", "SP", "CE", "2018-01-01", null, "2018-01-08", "2018-01-07", -1, null],
];

test("compares consecutive equal purchase periods across date boundaries", () => {
  assert.deepEqual(getPreviousPeriod(scope), { start: "2018-01-02", end: "2018-01-03" });
  assert.deepEqual(
    getPreviousPeriod({ start: "2020-03-01", end: "2020-03-01" }),
    { start: "2020-02-29", end: "2020-02-29" },
  );
});

test("uses one purchase cohort for comparisons, route diagnosis, and order drill-down", () => {
  const repository = process.cwd();
  const fixture = mkdtempSync(path.join(tmpdir(), "copiloto-management-"));
  const dataPath = path.join(fixture, "data");
  const datasetPath = path.join(dataPath, "management.json");
  mkdirSync(dataPath);
  writeFileSync(datasetPath, JSON.stringify({
    source: "https://example.com/fixture",
    archiveSha256: "fixture",
    firstPurchase: "2018-01-01",
    lastPurchase: "2018-01-06",
    orders: sampleOrders,
  }));

  try {
    process.chdir(fixture);
    assert.deepEqual(readManagementScope(new URLSearchParams(routeScope)), routeScope);
    assert.equal(readManagementScope(new URLSearchParams({ ...scope, start: "2018-01-32" })), null);
    assert.equal(readManagementScope(new URLSearchParams({ ...scope, start: "2018-01-06" })), null);
    const comparison = getManagementSummary(scope, 2);
    assert.deepEqual([comparison.current.delivered, comparison.current.late], [5, 3]);
    assert.deepEqual([comparison.previous.delivered, comparison.previous.late], [3, 0]);
    assert.equal(comparison.delta, 60);
    assert.deepEqual(comparison.lateReviews, { reviewed: 2, lowRated: 2 });
    assert.deepEqual(comparison.routes.map(({ origin, destination }) => [origin, destination]), [["SP", "CE"]]);
    assert.deepEqual(
      getManagementSummary(scope, 1).routes.map(({ origin, destination }) => [origin, destination]),
      [["SC", "PB"], ["SP", "CE"]],
    );

    const { diagnosis } = getManagementSummary(routeScope, 2);
    assert.deepEqual(diagnosis.currentStages, {
      sample: 2,
      purchaseToCollection: { mean: 2, median: 2 },
      collectionToDelivery: { mean: 3, median: 3 },
    });
    assert.deepEqual(diagnosis.previousStages, {
      sample: 2,
      purchaseToCollection: { mean: 1, median: 1 },
      collectionToDelivery: { mean: 3.5, median: 3.5 },
    });
    assert.deepEqual(diagnosis.reviews, {
      late: { reviewed: 1, lowRated: 1 },
      onTime: { reviewed: 1, lowRated: 0 },
    });

    const orders = getManagementOrders({ ...routeScope, status: "late", sort: "delay", minDelay: 0 }, 1);
    assert.equal(orders.total, 2);
    assert.deepEqual(orders.orders.map(([id]) => id), ["current-start", "current-invalid-stage"]);
    assert.ok(orders.orders.every(([, , , purchased, , , delivered]) => purchased <= scope.end && delivered > scope.end));
    const severe = getManagementOrders({ ...routeScope, status: "late", sort: "delay", minDelay: 2 }, 1);
    assert.deepEqual(severe.orders.map(([id]) => id), ["current-start"]);
    const onTime = getManagementOrders({ ...routeScope, status: "byDate", sort: "recent", minDelay: 0 }, 1);
    assert.deepEqual(onTime.orders.map(([id]) => id), ["current-end"]);

    const missingPrior = getManagementSummary({ ...scope, start: "2018-01-01", end: "2018-01-01" }, 1);
    assert.equal(missingPrior.previous.rate, null);
    assert.equal(missingPrior.delta, null);
    assert.deepEqual(missingPrior.routes, []);
  } finally {
    process.chdir(repository);
    unlinkSync(datasetPath);
    rmdirSync(dataPath);
    rmdirSync(fixture);
  }
});

const managementFile = new URL("../data/management.json", import.meta.url);
const deliveriesFile = new URL("../data/deliveries.json", import.meta.url);
const hasOlistData = existsSync(managementFile) && existsSync(deliveriesFile);

test("reproduces the Olist portfolio scenario and the legacy eligibility snapshot", {
  skip: !hasOlistData && "Generate the two local Olist datasets to enable this check.",
}, async () => {
  // A separate instance reads the local data rather than the fixture cached above.
  const { getManagementSummary: summarize } = await import("../lib/management.ts?olist");
  const period = { start: "2018-01-04", end: "2018-01-31", origin: "", destination: "" };
  const summary = summarize(period, 30);
  assert.deepEqual(summary.previousPeriod, { start: "2017-12-07", end: "2018-01-03" });
  assert.deepEqual([summary.current.delivered, summary.current.late], [6578, 389]);
  assert.deepEqual([summary.previous.delivered, summary.previous.late], [4438, 249]);
  assert.deepEqual(summary.lateReviews, { reviewed: 382, lowRated: 267 });
  const [top] = summary.routes;
  assert.deepEqual([top.origin, top.destination], ["SP", "CE"]);
  assert.deepEqual([top.current.delivered, top.current.late], [56, 8]);
  assert.deepEqual([top.previous.delivered, top.previous.late], [54, 1]);
  assert.ok(summary.routes.every(({ current, previous }) => current.delivered >= 30 && previous.delivered >= 30));

  const { diagnosis } = summarize({ ...period, origin: "SP", destination: "CE" }, 30);
  assert.equal(diagnosis.currentStages.sample, 56);
  assert.equal(diagnosis.previousStages.sample, 54);
  assert.equal(diagnosis.currentStages.collectionToDelivery.median, 17);
  assert.equal(diagnosis.previousStages.collectionToDelivery.median, 15);
  assert.equal(diagnosis.currentStages.collectionToDelivery.mean.toFixed(2), "22.39");
  assert.equal(diagnosis.previousStages.collectionToDelivery.mean.toFixed(2), "17.20");
  assert.deepEqual(diagnosis.reviews, {
    late: { reviewed: 7, lowRated: 5 },
    onTime: { reviewed: 47, lowRated: 6 },
  });

  const management = JSON.parse(readFileSync(managementFile, "utf8"));
  const legacy = JSON.parse(readFileSync(deliveriesFile, "utf8"));
  assert.equal(management.archiveSha256, legacy.archiveSha256);
  const projected = new Map(management.orders.map(([id, , destination, , , promised, delivered, delay]) => [
    id, [id, destination, promised, delivered, delay],
  ]));
  assert.equal(management.orders.length, projected.size);
  assert.equal(projected.size, legacy.deliveries.length);
  for (const order of legacy.deliveries) assert.deepEqual(projected.get(order[0]), order);
});
