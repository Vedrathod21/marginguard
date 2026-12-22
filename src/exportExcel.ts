/**
 * Real Multi-Sheet Excel (.xlsx) Workbook Export using ExcelJS.
 * Generates 6 audit-ready sheets directly from authoritative MarginGuard store state.
 */

import ExcelJS from "exceljs";
import type { MarginGuardStore } from "./store.js";

function styleHeaderRow(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
  row.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F172A" },
  };
  row.alignment = { vertical: "middle" };
  row.height = 22;
}

export async function buildExcelReport(store: MarginGuardStore): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "MarginGuard — Cloud Dynasty";
  wb.created = new Date();

  const snapshot = store.getDashboardSnapshot();
  const { summary, summary_by_job, records, config } = snapshot.reconciliation;

  // Sheet 1: Executive Summary
  const s1 = wb.addWorksheet("Executive Summary", { views: [{ state: "frozen", ySplit: 1 }] });
  s1.columns = [
    { header: "Metric", key: "metric", width: 32 },
    { header: "Value", key: "value", width: 22 },
    { header: "Notes", key: "notes", width: 42 },
  ];
  styleHeaderRow(s1.getRow(1));
  const summaryRows = [
    { metric: "Organization", value: snapshot.settings.organization_name, notes: "Active entity" },
    { metric: "Run ID", value: snapshot.reconciliation.run_id, notes: snapshot.reconciliation.run_at },
    { metric: "Base Currency / Rounding", value: `${config.currency} / ${config.rounding_mode}`, notes: "Configured reconciliation standard" },
    { metric: "Jobs Processed", value: summary.jobs_processed, notes: "Unique jobs with stock movements" },
    { metric: "Total Usage Lines", value: summary.total_usage_lines, notes: "Deduplicated job + part groups" },
    { metric: "Matched Lines", value: summary.matched_lines, notes: `Accuracy: ${summary.reconciliation_accuracy_pct}%` },
    { metric: "Missed Billables", value: summary.missed_billables, notes: "Used on job, omitted from invoice" },
    { metric: "Under-Billed Lines", value: summary.under_billed, notes: "Invoice qty < usage qty" },
    { metric: "Over-Billed Lines", value: summary.over_billed, notes: "Invoice qty > usage qty" },
    { metric: "Cost Variances", value: summary.cost_variances, notes: "Effective PO/catalog cost != invoice cost" },
    { metric: "Unknown Parts", value: summary.unknown_parts, notes: "On invoice, not in catalog/stock" },
    { metric: "Duplicates Detected", value: summary.duplicates_detected, notes: "Excluded prior to summation" },
    { metric: "Total Revenue", value: summary.total_revenue, notes: "Authoritative non-void invoices" },
    { metric: "Total Cost", value: summary.total_cost, notes: "PO/catalog/invoice enriched cost" },
    { metric: "Gross Profit", value: summary.total_gross_profit, notes: `Margin: ${summary.gross_margin_pct}%` },
    { metric: "Estimated Revenue Leakage", value: summary.total_estimated_leakage, notes: "Total missed + under-billed value" },
    { metric: "Recovered Revenue", value: summary.recovered_revenue, notes: "Marked recovered in workflow" },
    { metric: "Pending Recovery", value: summary.pending_recovery, notes: "Actionable open recovery opportunity" },
    { metric: "Inventory Valuation", value: snapshot.inventory_intelligence.total_value, notes: `${snapshot.inventory_intelligence.low_stock_count} reorder alerts` },
  ];
  s1.addRows(summaryRows);

  // Sheet 2: Reconciliation Detail
  const s2 = wb.addWorksheet("Reconciliation Detail", { views: [{ state: "frozen", ySplit: 1 }] });
  s2.columns = [
    { header: "Priority", key: "priority", width: 12 },
    { header: "Discrepancy", key: "discrepancy", width: 18 },
    { header: "All Flags", key: "flags", width: 28 },
    { header: "Job ID", key: "job_id", width: 12 },
    { header: "Part Number", key: "part_number", width: 14 },
    { header: "Qty Used", key: "qty_used", width: 10 },
    { header: "Inv Qty", key: "inv_qty", width: 10 },
    { header: "Cat Cost", key: "cat_cost", width: 11 },
    { header: "PO Cost", key: "po_cost", width: 11 },
    { header: "Eff Cost", key: "eff_cost", width: 11 },
    { header: "Inv Cost", key: "inv_cost", width: 11 },
    { header: "Margin %", key: "margin_pct", width: 11 },
    { header: "Missed Rev", key: "missed", width: 13 },
    { header: "Formula Trace", key: "formula", width: 38 },
    { header: "Explanation", key: "explanation", width: 48 },
  ];
  styleHeaderRow(s2.getRow(1));
  for (const r of records) {
    s2.addRow({
      priority: r.priority.toUpperCase(),
      discrepancy: r.discrepancy ?? "matched",
      flags: r.flags.join(", "),
      job_id: r.job_id,
      part_number: r.part_number,
      qty_used: Number(r.quantity_used),
      inv_qty: r.invoice_qty !== null ? Number(r.invoice_qty) : null,
      cat_cost: r.catalog_unit_cost !== null ? Number(r.catalog_unit_cost) : null,
      po_cost: r.po_unit_cost !== null ? Number(r.po_unit_cost) : null,
      eff_cost: r.effective_unit_cost !== null ? Number(r.effective_unit_cost) : null,
      inv_cost: r.invoice_unit_cost !== null ? Number(r.invoice_unit_cost) : null,
      margin_pct: r.margin_pct !== null ? Number(r.margin_pct) : null,
      missed: r.estimated_missed_revenue !== null ? Number(r.estimated_missed_revenue) : null,
      formula: r.calculation_trace.formula,
      explanation: r.explanation,
    });
  }

  // Sheet 3: Jobs Profitability
  const s3 = wb.addWorksheet("Jobs Profitability", { views: [{ state: "frozen", ySplit: 1 }] });
  s3.columns = [
    { header: "Job ID", key: "job_id", width: 12 },
    { header: "Customer", key: "customer_name", width: 22 },
    { header: "Site", key: "site", width: 14 },
    { header: "Status", key: "status", width: 14 },
    { header: "Revenue", key: "revenue", width: 13 },
    { header: "Cost", key: "cost", width: 13 },
    { header: "Gross Profit", key: "gross_profit", width: 13 },
    { header: "Margin %", key: "margin_pct", width: 11 },
    { header: "Leakage", key: "leakage", width: 13 },
    { header: "Invoices", key: "invoices", width: 20 },
  ];
  styleHeaderRow(s3.getRow(1));
  for (const j of Object.values(summary_by_job).sort((a, b) => a.job_id.localeCompare(b.job_id))) {
    s3.addRow({
      ...j,
      invoices: j.invoice_ids.join(", "),
    });
  }

  // Sheet 4: Inventory Valuation
  const s4 = wb.addWorksheet("Inventory Valuation", { views: [{ state: "frozen", ySplit: 1 }] });
  s4.columns = [
    { header: "Part Number", key: "part_number", width: 14 },
    { header: "Description", key: "description", width: 26 },
    { header: "Category", key: "category", width: 14 },
    { header: "Warehouse Qty", key: "warehouse_qty", width: 14 },
    { header: "Truck Qty", key: "truck_qty", width: 12 },
    { header: "Total Qty", key: "total_qty", width: 12 },
    { header: "Reorder Level", key: "reorder_level", width: 13 },
    { header: "Eff Unit Cost", key: "effective_unit_cost", width: 13 },
    { header: "Value", key: "inventory_value", width: 14 },
    { header: "Velocity", key: "velocity", width: 11 },
    { header: "Status", key: "status", width: 12 },
  ];
  styleHeaderRow(s4.getRow(1));
  s4.addRows(snapshot.inventory_intelligence.items);

  // Sheet 5: Supplier PPV
  const s5 = wb.addWorksheet("Supplier PPV", { views: [{ state: "frozen", ySplit: 1 }] });
  s5.columns = [
    { header: "PO Number", key: "po_number", width: 13 },
    { header: "Supplier", key: "supplier", width: 20 },
    { header: "Part Number", key: "part_number", width: 14 },
    { header: "Qty", key: "quantity", width: 10 },
    { header: "PO Unit Cost", key: "po_unit_cost", width: 13 },
    { header: "Catalog Cost", key: "catalog_unit_cost", width: 13 },
    { header: "Unit Variance", key: "variance_per_unit", width: 13 },
    { header: "Total Variance", key: "total_variance", width: 14 },
    { header: "Variance %", key: "variance_pct", width: 12 },
    { header: "Received Date", key: "received_date", width: 14 },
  ];
  styleHeaderRow(s5.getRow(1));
  s5.addRows(snapshot.supplier_intelligence.ppv);

  // Sheet 6: Audit Trail
  const s6 = wb.addWorksheet("Audit Trail", { views: [{ state: "frozen", ySplit: 1 }] });
  s6.columns = [
    { header: "Audit ID", key: "audit_id", width: 15 },
    { header: "Timestamp", key: "timestamp", width: 24 },
    { header: "Actor", key: "actor", width: 20 },
    { header: "Role", key: "role", width: 18 },
    { header: "Action", key: "action", width: 20 },
    { header: "Entity Type", key: "entity_type", width: 14 },
    { header: "Entity ID", key: "entity_id", width: 18 },
    { header: "Summary", key: "summary", width: 52 },
  ];
  styleHeaderRow(s6.getRow(1));
  s6.addRows(snapshot.audit_logs);

  const arrayBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuf);
}
