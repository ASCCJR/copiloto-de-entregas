import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { getManagementSummary } from "../lib/management.ts";

const managementFile = new URL("../data/management.json", import.meta.url);
const deliveriesFile = new URL("../data/deliveries.json", import.meta.url);

test("reproduces the Olist portfolio scenario and reconciles the historical snapshots", () => {
  assert.ok(existsSync(managementFile) && existsSync(deliveriesFile),
    "Gere as bases da Olist com uv run --locked python scripts/prepare_data.py antes de rodar pnpm test:olist.");

  const period = { start: "2018-01-04", end: "2018-01-31", origin: "", destination: "" };
  const summary = getManagementSummary(period, 30);
  assert.deepEqual(summary.previousPeriod, { start: "2017-12-07", end: "2018-01-03" });
  assert.deepEqual([summary.current.delivered, summary.current.late], [6578, 389]);
  assert.deepEqual([summary.previous.delivered, summary.previous.late], [4438, 249]);
  assert.deepEqual(summary.lateReviews, { reviewed: 382, lowRated: 267 });
  const [top] = summary.routes;
  assert.deepEqual([top.origin, top.destination], ["SP", "CE"]);
  assert.deepEqual([top.current.delivered, top.current.late], [56, 8]);
  assert.deepEqual([top.previous.delivered, top.previous.late], [54, 1]);
  assert.ok(summary.routes.every(({ current, previous }) => current.delivered >= 30 && previous.delivered >= 30));

  const { diagnosis } = getManagementSummary({ ...period, origin: "SP", destination: "CE" }, 30);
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
