import assert from "node:assert/strict";
import { Reconciler, formatReport } from "../src/engine.js";
import { DiscrepancyType } from "../src/models.js";
import { buildSample } from "../src/sampleData.js";

const sample = buildSample();
const reconciler = new Reconciler(sample.catalog, sample.po_lines);
const result = reconciler.reconcile(sample.jobs, sample.movements, sample.invoices);

// 1. Sample produces expected counts
assert.equal(result.jobs_processed, 4);
assert.equal(result.total_usage_lines, 9);
assert.equal(result.matched_lines, 4);
assert.equal(result.missed_billables, 3);
assert.equal(result.under_billed, 1);
assert.equal(result.over_billed, 1);
assert.equal(result.cost_variances, 4);
assert.equal(result.total_estimated_leakage, 167.48);

// 2. Missed spark plugs
const spark = result.enriched_records.filter((r) => r.part_number === "SPARK-IR");
assert.equal(spark.length, 1);
assert.equal(spark[0].discrepancy, DiscrepancyType.MISSED_BILLABLE);
assert.equal(spark[0].quantity_used, 4);
assert.equal(spark[0].estimated_missed_revenue, 66.0);

// 3. Under-billed belt
const belt = result.enriched_records.filter((r) => r.part_number === "BELT-6PK");
assert.equal(belt.length, 1);
assert.equal(belt[0].discrepancy, DiscrepancyType.UNDER_BILLED);
assert.equal(belt[0].quantity_used, 2);
assert.equal(belt[0].invoice_qty, 1);
assert.equal(belt[0].estimated_missed_revenue, 39.5);

// 4. PO cost preferred over catalog
const fil = result.enriched_records.filter(
  (r) => r.part_number === "FIL-2040" && r.job_id === "JOB-1001"
);
assert.equal(fil.length, 1);
assert.equal(fil[0].catalog_unit_cost, 12.5);
assert.equal(fil[0].po_unit_cost, 11.8);
assert.equal(fil[0].effective_unit_cost, 11.8);

// 5. Cost variance flagged on AIR-CABIN
const air = result.enriched_records.filter((r) => r.part_number === "AIR-CABIN");
assert.equal(air.length, 1);
assert.equal(air[0].discrepancy, DiscrepancyType.COST_VARIANCE);
assert.ok((air[0].notes ?? "").includes("Cost variance"));

// 6. Full miss JOB-1003
const job3 = result.enriched_records.filter((r) => r.job_id === "JOB-1003");
assert.equal(job3.length, 2);
assert.ok(job3.every((r) => r.discrepancy === DiscrepancyType.MISSED_BILLABLE));
const job3Leakage =
  Math.round(
    job3.reduce((s, r) => s + (r.estimated_missed_revenue ?? 0), 0) * 100
  ) / 100;
assert.equal(job3Leakage, 61.98);

// 7. Over-billed bulb
const bulb = result.enriched_records.filter((r) => r.part_number === "BULB-H11");
assert.equal(bulb.length, 1);
assert.equal(bulb[0].discrepancy, DiscrepancyType.OVER_BILLED);
assert.equal(bulb[0].invoice_qty, 2);
assert.equal(bulb[0].quantity_used, 1);

// 8. Report contains branding
const text = formatReport(result);
assert.ok(text.includes("MARGINGUARD"));
assert.ok(text.includes("Cloud Dynasty"));
assert.ok(text.includes("MISSED_BILLABLE"));

console.log("All MarginGuard engine tests passed!");
