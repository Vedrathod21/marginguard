import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { AuthService } from "../src/auth.js";
import { Reconciler, formatReport, recordsToCsv } from "../src/engine.js";
import { buildExcelReport } from "../src/exportExcel.js";
import { previewImport } from "../src/importer.js";
import { DiscrepancyType, JobStatus } from "../src/models.js";
import { buildSample } from "../src/sampleData.js";
import { MarginGuardStore } from "../src/store.js";

// --- 1. Original MarginGuard baseline scenarios (preserved identically) ---
const sample = buildSample();
const reconciler = new Reconciler(sample.catalog, sample.po_lines);
const result = reconciler.reconcile(sample.jobs, sample.movements, sample.invoices);

assert.equal(result.jobs_processed, 4);
assert.equal(result.total_usage_lines, 9);
assert.equal(result.matched_lines, 4);
assert.equal(result.missed_billables, 3);
assert.equal(result.under_billed, 1);
assert.equal(result.over_billed, 1);
assert.equal(result.cost_variances, 4);
assert.equal(result.total_estimated_leakage, 167.48);

const spark = result.enriched_records.find((r) => r.part_number === "SPARK-IR");
assert.ok(spark);
assert.equal(spark.discrepancy, DiscrepancyType.MISSED_BILLABLE);
assert.equal(spark.quantity_used, 4);
assert.equal(spark.estimated_missed_revenue, 66.0);

const belt = result.enriched_records.find((r) => r.part_number === "BELT-6PK");
assert.ok(belt);
assert.equal(belt.discrepancy, DiscrepancyType.UNDER_BILLED);
assert.equal(belt.estimated_missed_revenue, 39.5);
// Bug 7 fix: cost_variance coexists with under_billed in flags!
assert.ok(belt.flags.includes(DiscrepancyType.UNDER_BILLED));
assert.ok(belt.flags.includes(DiscrepancyType.COST_VARIANCE));

const fil = result.enriched_records.find(
  (r) => r.part_number === "FIL-2040" && r.job_id === "JOB-1001"
);
assert.ok(fil);
assert.equal(fil.catalog_unit_cost, 12.5);
assert.equal(fil.po_unit_cost, 11.8);
assert.equal(fil.effective_unit_cost, 11.8);
assert.equal(fil.cost_source, "po_by_date");

const air = result.enriched_records.find((r) => r.part_number === "AIR-CABIN");
assert.ok(air);
assert.equal(air.discrepancy, DiscrepancyType.COST_VARIANCE);

const job3 = result.enriched_records.filter((r) => r.job_id === "JOB-1003");
assert.equal(job3.length, 2);
assert.ok(job3.every((r) => r.discrepancy === DiscrepancyType.MISSED_BILLABLE));
assert.equal(result.summary_by_job["JOB-1003"].leakage, 61.98);

const bulb = result.enriched_records.find((r) => r.part_number === "BULB-H11");
assert.ok(bulb);
assert.equal(bulb.discrepancy, DiscrepancyType.OVER_BILLED);
assert.equal(bulb.invoice_qty, 2);
assert.equal(bulb.quantity_used, 1);

const reportText = formatReport(result);
assert.ok(reportText.includes("MARGINGUARD"));
assert.ok(reportText.includes("Cloud Dynasty"));
assert.ok(reportText.includes("MISSED_BILLABLE"));
assert.ok(recordsToCsv(result).includes("SPARK-IR"));

// --- 2. Bug 1 fix: PO cost selected by received_date, NOT list order ---
const poDateRec = new Reconciler(
  [{ part_number: "P1", description: "Test", unit_cost: 10, unit_price: 20 }],
  [
    { po_number: "PO-NEW", part_number: "P1", quantity: 5, unit_cost: 14.0, received_date: "2025-12-01" },
    { po_number: "PO-OLD", part_number: "P1", quantity: 5, unit_cost: 9.0, received_date: "2025-01-01" },
  ]
);
const poRes = poDateRec.reconcile(
  [{ job_id: "J1", customer_name: "C1", status: JobStatus.INVOICED }],
  [{ movement_id: "M1", job_id: "J1", part_number: "P1", quantity: 1, issued_at: "2025-12-02T00:00:00Z" }],
  [{ invoice_id: "I1", job_id: "J1", invoice_date: "2025-12-02", customer_name: "C1", lines: [{ invoice_id: "I1", line_id: "L1", part_number: "P1", description: "Test", quantity: 1, unit_price: 20, unit_cost: 14 }] }]
);
assert.equal(poRes.enriched_records[0].effective_unit_cost, 14.0);
assert.equal(poRes.enriched_records[0].discrepancy, null);

// --- 3. Bug 2 & 3 fix: Multiple invoices, duplicate invoice & unknown part emitted ---
const multiRec = new Reconciler(
  [{ part_number: "P1", description: "Known", unit_cost: 10, unit_price: 25 }],
  []
);
const multiRes = multiRec.reconcile(
  [{ job_id: "J2", customer_name: "Acme", status: JobStatus.INVOICED }],
  [{ movement_id: "MV1", job_id: "J2", part_number: "P1", quantity: 3, issued_at: "2025-12-01T10:00:00Z" }],
  [
    { invoice_id: "INV-A", job_id: "J2", invoice_date: "2025-12-01", customer_name: "Acme", lines: [{ invoice_id: "INV-A", line_id: "L1", part_number: "P1", description: "Known", quantity: 1, unit_price: 20, unit_cost: 10 }] },
    { invoice_id: "INV-B", job_id: "J2", invoice_date: "2025-12-02", customer_name: "Acme", lines: [
      { invoice_id: "INV-B", line_id: "L1", part_number: "P1", description: "Known", quantity: 2, unit_price: 26, unit_cost: 10 },
      { invoice_id: "INV-B", line_id: "L2", part_number: "MYSTERY-99", description: "Mystery", quantity: 1, unit_price: 50, is_part: true },
    ] },
    // Exact duplicate of INV-A with new ID
    { invoice_id: "INV-A-DUP", job_id: "J2", invoice_date: "2025-12-01", customer_name: "Acme", lines: [{ invoice_id: "INV-A-DUP", line_id: "L1", part_number: "P1", description: "Known", quantity: 1, unit_price: 20, unit_cost: 10 }] },
  ]
);
const p1 = multiRes.enriched_records.find((r) => r.part_number === "P1");
assert.ok(p1);
assert.equal(p1.invoice_qty, 3);
assert.equal(p1.invoice_unit_price, 24); // weighted avg: (1*20 + 2*26) / 3 = 24
assert.equal(multiRes.unknown_parts, 1);
assert.ok(multiRes.enriched_records.some((r) => r.discrepancy === DiscrepancyType.UNKNOWN_PART && r.part_number === "MYSTERY-99"));
assert.ok(multiRes.enriched_records.some((r) => r.discrepancy === DiscrepancyType.DUPLICATE_INVOICE));

// --- 4. Bug 4 fix: Duplicate stock movement deduplicated ---
const dupMovRes = multiRec.reconcile(
  [{ job_id: "J3", customer_name: "Beta", status: JobStatus.OPEN }],
  [
    { movement_id: "M-X", job_id: "J3", part_number: "P1", quantity: 2, issued_at: "2025-12-01T10:00:00Z", technician: "T1" },
    { movement_id: "M-X-2", job_id: "J3", part_number: "P1", quantity: 2, issued_at: "2025-12-01T10:00:00Z", technician: "T1" },
  ],
  []
);
const j3Usage = dupMovRes.enriched_records.find((r) => r.record_key.endsWith("|usage"));
assert.ok(j3Usage);
assert.equal(j3Usage.quantity_used, 2); // NOT 4
assert.equal(dupMovRes.total_estimated_leakage, 50); // 2 * 25, NOT 100
assert.equal(dupMovRes.duplicates_detected, 1);

// --- 5. Bug 6 & 10 fix: Missing cost, currency mismatch & normalized/fuzzy matching ---
const fuzzyRes = new Reconciler(
  [{ part_number: "FIL-2040", description: "Oil Filter", unit_cost: 10, unit_price: 20 }],
  [],
  { currency: "USD", enable_fuzzy_matching: true }
).reconcile(
  [{ job_id: "J4", customer_name: "Gamma", status: JobStatus.INVOICED }],
  [
    { movement_id: "MF1", job_id: "J4", part_number: "fil 2040", quantity: 1, issued_at: "2025-12-01T00:00:00Z" },
    { movement_id: "MF2", job_id: "J4", part_number: "NO-COST-ITEM", quantity: 1, issued_at: "2025-12-01T00:00:00Z" },
  ],
  [
    { invoice_id: "INV-EUR", job_id: "J4", invoice_date: "2025-12-01", customer_name: "Gamma", currency: "EUR", lines: [
      { invoice_id: "INV-EUR", line_id: "L1", part_number: "FIL2040", description: "Oil Filter", quantity: 1, unit_price: 20, unit_cost: 10 },
    ] },
  ]
);
const filFuzzy = fuzzyRes.enriched_records.find((r) => r.part_number === "FIL-2040");
assert.ok(filFuzzy);
assert.ok(filFuzzy.flags.includes(DiscrepancyType.CURRENCY_MISMATCH));
assert.equal(filFuzzy.calculation_trace.matched_via, "normalized");
const noCost = fuzzyRes.enriched_records.find((r) => r.part_number === "NO-COST-ITEM");
assert.ok(noCost);
assert.ok(noCost.flags.includes(DiscrepancyType.ZERO_COST));

// --- 6. Empty dataset safety ---
const emptyRes = reconciler.reconcile([], [], []);
assert.equal(emptyRes.jobs_processed, 0);
assert.equal(emptyRes.total_estimated_leakage, 0);
assert.equal(emptyRes.reconciliation_accuracy_pct, 100);

// --- 7. CSV import validation & duplicate rejection ---
const imp = previewImport(
  "movements",
  "csv",
  "movement_id,job_id,part_number,quantity,issued_at\nM-001,JOB-1001,FIL-2040,1,2025-12-01T00:00:00Z\nM-200,JOB-1001,FIL-2040,-5,2025-12-01T00:00:00Z\nM-201,JOB-1001,FIL-2040,2,2025-12-01T00:00:00Z",
  new Set(["M-001"])
);
assert.equal(imp.total_rows, 3);
assert.equal(imp.duplicate_rows, 1);
assert.equal(imp.error_rows, 1);
assert.equal(imp.valid_rows, 1);

// --- 8. Auth scrypt claim/login/bearer/logout ---
const auth = new AuthService();
assert.equal(auth.getStatus().needs_initial_claim, true);
const claimed = auth.claimInitialAdmin("SecurePass123!", "Lead Admin");
assert.ok(auth.verifyBearer(`Bearer ${claimed.token}`));
assert.throws(() => auth.login("WrongPass", "Lead Admin"));
const loggedIn = auth.login("SecurePass123!", "Lead Admin");
assert.ok(auth.verifyBearer(`Bearer ${loggedIn.token}`));
auth.logout(`Bearer ${loggedIn.token}`);
assert.equal(auth.verifyBearer(`Bearer ${loggedIn.token}`), null);

// --- 9. Store workflows: recovery, transfer, PO receipt, paid invoice protection ---
const store = new MarginGuardStore();
store.resolveDiscrepancy("JOB-1001|SPARK-IR|usage", "recovered", 66, "Invoiced", "Admin", "finance_manager");
assert.equal(store.latest_result.recovered_revenue, 66);
assert.equal(store.latest_result.pending_recovery, 101.48);

store.transferStock("FIL-2040", "Central Warehouse", "Truck T-01", 3, "Replenish", "Admin", "inventory_manager");
assert.throws(() => store.transitionInvoiceStatus("INV-5004", "draft", "Admin", "finance_manager"));
store.receivePurchaseOrder("PO-8820", "Admin", "inventory_manager");
assert.equal(store.purchase_orders.find((p) => p.po_number === "PO-8820")?.status, "received");

async function runExtendedTests() {
  // --- 10. CSV formula injection neutralization ---
  const injRec = new Reconciler(
    [{ part_number: "INJ-1", description: "Formula test", unit_cost: 10, unit_price: 20 }],
    []
  );
  const injRes = injRec.reconcile(
    [{ job_id: "=SUM(1,2)", customer_name: "+CMD", status: JobStatus.OPEN }],
    [{ movement_id: "@EVIL", job_id: "=SUM(1,2)", part_number: "INJ-1", quantity: 1, issued_at: "2025-12-01T00:00:00Z" }],
    []
  );
  const csvOut = recordsToCsv(injRes);
  assert.ok(csvOut.includes("'=SUM(1,2)"), "Expected CSV formula starting with '=' to be neutralized with leading apostrophe");
  assert.ok(csvOut.includes("'@EVIL"), "Expected CSV formula starting with '@' to be neutralized with leading apostrophe");

  // --- 11. Multi-sheet Excel (.xlsx) export verification ---
  const xlsxBuf = await buildExcelReport(store);
  assert.ok(xlsxBuf.byteLength > 2000, "Expected non-trivial XLSX buffer");
  assert.equal(xlsxBuf[0], 0x50); // 'P'
  assert.equal(xlsxBuf[1], 0x4b); // 'K' (ZIP signature)
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlsxBuf as unknown as ArrayBuffer);
  const sheetNames = wb.worksheets.map((ws) => ws.name);
  assert.deepEqual(sheetNames, [
    "Executive Summary",
    "Reconciliation Detail",
    "Jobs Profitability",
    "Inventory Valuation",
    "Supplier PPV",
    "Audit Trail",
  ]);

  // --- 12. Workspace backup & restore round-trip + schema rejection ---
  const backup = store.exportBackup();
  assert.equal(backup.schema_version, "marginguard-backup-v2");
  const restoredStore = new MarginGuardStore();
  restoredStore.resetToSample("Tester", "admin");
  restoredStore.restoreBackup(backup as unknown as Record<string, unknown>, "Tester", "admin");
  assert.equal(restoredStore.latest_result.recovered_revenue, store.latest_result.recovered_revenue);
  assert.equal(
    restoredStore.purchase_orders.find((p) => p.po_number === "PO-8820")?.status,
    "received"
  );
  assert.throws(() => restoredStore.restoreBackup({ schema_version: "bad-v0" }, "Tester", "admin"));

  // --- 13. Deterministic What-If Scenario Simulator (non-mutating) ---
  const beforeRev = store.latest_result.total_revenue;
  const beforeGP = store.latest_result.total_gross_profit;
  const sim = store.runScenario({
    cost_inflation_pct: 5,
    recovery_rate_pct: 70,
    price_fallback_markup: 1.5,
    margin_threshold_pct: 25,
  });
  assert.equal(sim.cases.length, 3);
  assert.equal(sim.cases[0].name, "Best Case");
  assert.equal(sim.cases[1].name, "Expected Case");
  assert.equal(sim.cases[2].name, "Worst Case");
  assert.ok(sim.cases[0].gross_profit >= sim.cases[2].gross_profit);
  assert.equal(store.latest_result.total_revenue, beforeRev);
  assert.equal(store.latest_result.total_gross_profit, beforeGP);

  // --- 14. Automation execution log & manual trigger ---
  const runBefore = store.automation_runs.length;
  const runEntry = store.runScheduledJob("QA", "operations_manager", "manual");
  assert.equal(runEntry.status, "succeeded");
  assert.equal(store.automation_runs.length, runBefore + 1);
  assert.ok(runEntry.records_processed > 0);

  // --- 15. Real scale benchmark: 1,000 jobs / 5,000 movements / 1,000 invoices ---
  const benchCatalog = Array.from({ length: 50 }, (_, i) => ({
    part_number: `PART-${String(i + 1).padStart(3, "0")}`,
    description: `Benchmark Part ${i + 1}`,
    unit_cost: 10 + i * 0.5,
    unit_price: 20 + i,
  }));
  const benchPOs = benchCatalog.map((c, i) => ({
    po_number: `PO-B${i + 1}`,
    part_number: c.part_number,
    quantity: 500,
    unit_cost: c.unit_cost - 0.25,
    received_date: "2025-11-01",
  }));
  const benchJobs = Array.from({ length: 1000 }, (_, i) => ({
    job_id: `BJOB-${i + 1}`,
    customer_name: `Customer ${(i % 25) + 1}`,
    status: JobStatus.INVOICED,
  }));
  const benchMovements = Array.from({ length: 5000 }, (_, i) => {
    const jobIdx = Math.floor(i / 5);
    const partIdx = (jobIdx * 5 + (i % 5)) % benchCatalog.length;
    return {
      movement_id: `BMOV-${i + 1}`,
      job_id: `BJOB-${jobIdx + 1}`,
      part_number: benchCatalog[partIdx].part_number,
      quantity: 1 + (i % 3),
      issued_at: `2025-12-01T${String(Math.floor(i / 300) % 24).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00Z`,
    };
  });
  const benchInvoices = Array.from({ length: 1000 }, (_, jobIdx) => ({
    invoice_id: `BINV-${jobIdx + 1}`,
    job_id: `BJOB-${jobIdx + 1}`,
    invoice_date: "2025-12-02",
    customer_name: `Customer ${(jobIdx % 25) + 1}`,
    lines: Array.from({ length: jobIdx % 5 === 0 ? 4 : 5 }, (_, j) => {
      const partIdx = (jobIdx * 5 + j) % benchCatalog.length;
      const c = benchCatalog[partIdx];
      return {
        invoice_id: `BINV-${jobIdx + 1}`,
        line_id: `L-${j + 1}`,
        part_number: c.part_number,
        description: c.description,
        quantity: 1 + ((jobIdx * 5 + j) % 3),
        unit_price: c.unit_price,
        unit_cost: c.unit_cost - 0.25,
      };
    }),
  }));

  const benchRec = new Reconciler(benchCatalog, benchPOs);
  const t0 = performance.now();
  const benchRes = benchRec.reconcile(benchJobs, benchMovements, benchInvoices);
  const elapsedMs = performance.now() - t0;
  assert.equal(benchRes.jobs_processed, 1000);
  assert.equal(benchRes.total_usage_lines, 5000);
  assert.equal(benchRes.missed_billables, 200);
  const movPerSec = Math.round(5000 / (elapsedMs / 1000));
  console.log(
    `Scale benchmark (1,000 jobs / 5,000 movements / 1,000 invoices): ${elapsedMs.toFixed(1)} ms (${movPerSec.toLocaleString()} movements/sec)`
  );

  // --- 16. Filtered CSV & JSON export verification ---
  const filteredCsv = recordsToCsv(result, { job_id: "JOB-1003", discrepancy_only: true });
  const csvLines = filteredCsv.trim().split("\n");
  assert.equal(csvLines.length, 3); // header + HOSE-RAD + WPR-22
  assert.ok(filteredCsv.includes("HOSE-RAD") && filteredCsv.includes("WPR-22"));
  assert.ok(!filteredCsv.includes("SPARK-IR"));

  // --- 17. Backup restore strict Zod validation rejects corrupt rules ---
  const badBackup = structuredClone(backup) as unknown as Record<string, unknown>;
  (badBackup.settings as Record<string, unknown>).rules = { rounding_mode: "INVALID_MODE" };
  assert.throws(() => restoredStore.restoreBackup(badBackup, "Tester", "admin"));

  // --- 18. Authoritative getExistingKeys & import history tracking ---
  const existingMovs = store.getExistingKeys("movements");
  assert.ok(existingMovs.has("M-001"));
  const recheck = previewImport("movements", "json", JSON.stringify([
    { movement_id: "M-001", job_id: "JOB-1001", part_number: "FIL-2040", quantity: 1, issued_at: "2025-12-01T00:00:00Z" },
    { movement_id: "M-999", job_id: "JOB-1001", part_number: "FIL-2040", quantity: -3, issued_at: "2025-12-01T00:00:00Z" },
    { movement_id: "M-NEW", job_id: "JOB-1001", part_number: "FIL-2040", quantity: 1, issued_at: "2025-12-01T00:00:00Z" },
  ]), existingMovs);
  assert.equal(recheck.duplicate_rows, 1);
  assert.equal(recheck.error_rows, 1);
  assert.equal(recheck.valid_rows, 1);
  const impEntry = store.recordImport("movements", 3, 1, 1, 1, "QA", "finance_manager");
  assert.ok(store.import_history.some((h) => h.import_id === impEntry.import_id));

  // --- 19. Least-privilege RBAC checks across roles ---
  assert.equal(auth.hasPermission("super_admin", "org:manage"), true);
  assert.equal(auth.hasPermission("org_admin", "org:manage"), true);
  assert.equal(auth.hasPermission("finance_manager", "org:manage"), false);
  assert.equal(auth.hasPermission("finance_manager", "invoice:approve"), true);
  assert.equal(auth.hasPermission("technician", "movements:write"), true);
  assert.equal(auth.hasPermission("technician", "invoice:approve"), false);
  assert.equal(auth.hasPermission("auditor", "audit:read"), true);
  assert.equal(auth.hasPermission("auditor", "inventory:manage"), false);
  assert.equal(auth.hasPermission("inventory_manager", "po:receive"), true);

  console.log("All 19 MarginGuard Enterprise test suites passed!");
}

runExtendedTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
