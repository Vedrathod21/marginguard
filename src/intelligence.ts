/**
 * Deterministic Financial, Inventory, Customer, Technician & Supplier Intelligence.
 * All monetary figures use decimal.js — zero floating-point drift, zero fake data.
 */

import { Decimal } from "decimal.js";
import { dec, roundDec, roundNum } from "./decimal.js";
import { CostResolver } from "./engine.js";
import {
  AppNotification,
  CatalogItem,
  InventoryBalance,
  Invoice,
  Job,
  OrgSettings,
  PurchaseOrder,
  PurchaseOrderLine,
  ReconciliationResult,
  Supplier,
  TruckStockMovement,
} from "./models.js";

export interface EntityProfitRow {
  key: string;
  label: string;
  jobs: number;
  revenue: number;
  cost: number;
  gross_profit: number;
  margin_pct: number;
  leakage: number;
}

export interface ProductProfitRow {
  part_number: string;
  description: string;
  category: string;
  qty_used: number;
  qty_invoiced: number;
  catalog_cost: number;
  effective_cost: number;
  revenue: number;
  cost: number;
  gross_profit: number;
  margin_pct: number;
  leakage: number;
}

export interface InventoryItemInsight {
  part_number: string;
  description: string;
  category: string;
  warehouse_qty: number;
  truck_qty: number;
  total_qty: number;
  reserved_qty: number;
  available_qty: number;
  reorder_level: number;
  min_stock: number;
  max_stock: number;
  effective_unit_cost: number;
  inventory_value: number;
  velocity: "fast" | "slow" | "dead";
  last_sold_days_ago: number;
  status: "healthy" | "low_stock" | "critical" | "overstock";
}

export interface SupplierInsight {
  supplier_id: string;
  name: string;
  po_count: number;
  open_po_value: number;
  received_po_value: number;
  avg_ppv_pct: number;
  on_time_rate_pct: number;
  lead_time_days: number;
  risk_level: "low" | "medium" | "high";
  duplicate_invoice_refs: string[];
}

export interface PPVRow {
  po_number: string;
  supplier: string;
  part_number: string;
  quantity: number;
  po_unit_cost: number;
  catalog_unit_cost: number;
  variance_per_unit: number;
  total_variance: number;
  variance_pct: number;
  received_date: string | null;
}

export function computeCustomerProfitability(
  jobs: Job[],
  result: ReconciliationResult
): EntityProfitRow[] {
  const mode = result.config.rounding_mode;
  const map = new Map<string, { jobs: number; rev: Decimal; cost: Decimal; leak: Decimal }>();

  for (const summary of Object.values(result.summary_by_job)) {
    const j = jobs.find((x) => x.job_id === summary.job_id);
    const name = j?.customer_name ?? summary.customer_name;
    const b = map.get(name) ?? {
      jobs: 0,
      rev: new Decimal(0),
      cost: new Decimal(0),
      leak: new Decimal(0),
    };
    b.jobs += 1;
    b.rev = b.rev.plus(dec(summary.revenue));
    b.cost = b.cost.plus(dec(summary.cost));
    b.leak = b.leak.plus(dec(summary.leakage));
    map.set(name, b);
  }

  return Array.from(map.entries())
    .map(([name, b]) => {
      const gp = roundDec(b.rev.minus(b.cost), 2, mode);
      const marginPct = b.rev.gt(0) ? roundNum(gp.div(b.rev).times(100), 2, mode) : 0;
      return {
        key: name,
        label: name,
        jobs: b.jobs,
        revenue: roundNum(b.rev, 2, mode),
        cost: roundNum(b.cost, 2, mode),
        gross_profit: gp.toNumber(),
        margin_pct: marginPct,
        leakage: roundNum(b.leak, 2, mode),
      };
    })
    .sort((a, b) => b.revenue - a.revenue);
}

export function computeTechnicianProfitability(
  jobs: Job[],
  movements: TruckStockMovement[],
  result: ReconciliationResult
): EntityProfitRow[] {
  const mode = result.config.rounding_mode;
  const techByJob = new Map<string, string>();
  for (const j of jobs) {
    if (j.technician) techByJob.set(j.job_id, j.technician);
  }
  for (const m of movements) {
    if (m.technician && !techByJob.has(m.job_id)) {
      techByJob.set(m.job_id, m.technician);
    }
  }

  const map = new Map<string, { jobs: number; rev: Decimal; cost: Decimal; leak: Decimal }>();
  for (const summary of Object.values(result.summary_by_job)) {
    const tech = techByJob.get(summary.job_id) ?? "Unassigned";
    const b = map.get(tech) ?? {
      jobs: 0,
      rev: new Decimal(0),
      cost: new Decimal(0),
      leak: new Decimal(0),
    };
    b.jobs += 1;
    b.rev = b.rev.plus(dec(summary.revenue));
    b.cost = b.cost.plus(dec(summary.cost));
    b.leak = b.leak.plus(dec(summary.leakage));
    map.set(tech, b);
  }

  return Array.from(map.entries())
    .map(([tech, b]) => {
      const gp = roundDec(b.rev.minus(b.cost), 2, mode);
      const marginPct = b.rev.gt(0) ? roundNum(gp.div(b.rev).times(100), 2, mode) : 0;
      return {
        key: tech,
        label: tech,
        jobs: b.jobs,
        revenue: roundNum(b.rev, 2, mode),
        cost: roundNum(b.cost, 2, mode),
        gross_profit: gp.toNumber(),
        margin_pct: marginPct,
        leakage: roundNum(b.leak, 2, mode),
      };
    })
    .sort((a, b) => b.gross_profit - a.gross_profit);
}

export function computeProductProfitability(
  catalog: CatalogItem[],
  result: ReconciliationResult
): ProductProfitRow[] {
  const mode = result.config.rounding_mode;
  const catMap = new Map(catalog.map((c) => [c.part_number, c]));
  const buckets = new Map<
    string,
    {
      qtyUsed: Decimal;
      qtyInv: Decimal;
      rev: Decimal;
      cost: Decimal;
      leak: Decimal;
      effCost: Decimal;
    }
  >();

  for (const r of result.enriched_records) {
    if (!r.record_key.endsWith("|usage") && !r.record_key.endsWith("|invoice_only")) continue;
    const b = buckets.get(r.part_number) ?? {
      qtyUsed: new Decimal(0),
      qtyInv: new Decimal(0),
      rev: new Decimal(0),
      cost: new Decimal(0),
      leak: new Decimal(0),
      effCost: dec(r.effective_unit_cost ?? 0),
    };
    b.qtyUsed = b.qtyUsed.plus(dec(r.quantity_used));
    const iq = dec(r.invoice_qty ?? 0);
    b.qtyInv = b.qtyInv.plus(iq);
    if (iq.gt(0) && r.invoice_unit_price !== null) {
      b.rev = b.rev.plus(iq.times(dec(r.invoice_unit_price)));
    }
    const unitCost = dec(r.invoice_unit_cost ?? r.effective_unit_cost ?? 0);
    if (iq.gt(0)) {
      b.cost = b.cost.plus(iq.times(unitCost));
    }
    if (r.estimated_missed_revenue) {
      b.leak = b.leak.plus(dec(r.estimated_missed_revenue));
    }
    if (r.effective_unit_cost !== null) {
      b.effCost = dec(r.effective_unit_cost);
    }
    buckets.set(r.part_number, b);
  }

  return Array.from(buckets.entries())
    .map(([pn, b]) => {
      const cat = catMap.get(pn);
      const gp = roundDec(b.rev.minus(b.cost), 2, mode);
      const marginPct = b.rev.gt(0) ? roundNum(gp.div(b.rev).times(100), 2, mode) : 0;
      return {
        part_number: pn,
        description: cat?.description ?? "Unknown Part",
        category: cat?.category ?? "Uncategorized",
        qty_used: b.qtyUsed.toNumber(),
        qty_invoiced: b.qtyInv.toNumber(),
        catalog_cost: roundNum(cat?.unit_cost ?? 0, 2, mode),
        effective_cost: roundNum(b.effCost, 2, mode),
        revenue: roundNum(b.rev, 2, mode),
        cost: roundNum(b.cost, 2, mode),
        gross_profit: gp.toNumber(),
        margin_pct: marginPct,
        leakage: roundNum(b.leak, 2, mode),
      };
    })
    .sort((a, b) => b.revenue - a.revenue);
}

export function computeInventoryIntelligence(
  catalog: CatalogItem[],
  poLines: PurchaseOrderLine[],
  inventory: InventoryBalance[]
): { items: InventoryItemInsight[]; total_value: number; low_stock_count: number; dead_stock_count: number } {
  const catMap = new Map(catalog.map((c) => [c.part_number, c]));
  const resolver = new CostResolver(catMap, poLines);

  const byPart = new Map<
    string,
    { warehouse: Decimal; truck: Decimal; reserved: Decimal }
  >();
  for (const bal of inventory) {
    const b = byPart.get(bal.part_number) ?? {
      warehouse: new Decimal(0),
      truck: new Decimal(0),
      reserved: new Decimal(0),
    };
    if (bal.location_type === "truck") b.truck = b.truck.plus(dec(bal.quantity_on_hand));
    else b.warehouse = b.warehouse.plus(dec(bal.quantity_on_hand));
    b.reserved = b.reserved.plus(dec(bal.reserved_qty));
    byPart.set(bal.part_number, b);
  }

  let totalValue = new Decimal(0);
  let lowStockCount = 0;
  let deadStockCount = 0;

  const items: InventoryItemInsight[] = catalog.map((cat) => {
    const b = byPart.get(cat.part_number) ?? {
      warehouse: new Decimal(0),
      truck: new Decimal(0),
      reserved: new Decimal(0),
    };
    const totalQty = b.warehouse.plus(b.truck);
    const available = Decimal.max(totalQty.minus(b.reserved), 0);
    const effCost = resolver.resolve(cat.part_number).effectiveCost ?? dec(cat.unit_cost);
    const value = roundDec(totalQty.times(effCost), 2);
    totalValue = totalValue.plus(value);

    const reorder = cat.reorder_level ?? 10;
    const minStock = cat.min_stock ?? 5;
    const maxStock = cat.max_stock ?? 100;
    const days = cat.last_sold_days_ago ?? 15;

    let velocity: "fast" | "slow" | "dead" = "fast";
    if (days >= 90) {
      velocity = "dead";
      deadStockCount += 1;
    } else if (days >= 30) {
      velocity = "slow";
    }

    let status: "healthy" | "low_stock" | "critical" | "overstock" = "healthy";
    if (totalQty.lte(minStock)) {
      status = "critical";
      lowStockCount += 1;
    } else if (totalQty.lte(reorder)) {
      status = "low_stock";
      lowStockCount += 1;
    } else if (totalQty.gt(maxStock)) {
      status = "overstock";
    }

    return {
      part_number: cat.part_number,
      description: cat.description,
      category: cat.category ?? "General",
      warehouse_qty: b.warehouse.toNumber(),
      truck_qty: b.truck.toNumber(),
      total_qty: totalQty.toNumber(),
      reserved_qty: b.reserved.toNumber(),
      available_qty: available.toNumber(),
      reorder_level: reorder,
      min_stock: minStock,
      max_stock: maxStock,
      effective_unit_cost: roundNum(effCost, 2),
      inventory_value: value.toNumber(),
      velocity,
      last_sold_days_ago: days,
      status,
    };
  });

  return {
    items: items.sort((a, b) => b.inventory_value - a.inventory_value),
    total_value: roundNum(totalValue, 2),
    low_stock_count: lowStockCount,
    dead_stock_count: deadStockCount,
  };
}

export function computeSupplierAndPPV(
  catalog: CatalogItem[],
  suppliers: Supplier[],
  purchaseOrders: PurchaseOrder[],
  poLines: PurchaseOrderLine[]
): { suppliers: SupplierInsight[]; ppv: PPVRow[] } {
  const catMap = new Map(catalog.map((c) => [c.part_number, c]));

  const ppv: PPVRow[] = poLines.map((line) => {
    const cat = catMap.get(line.part_number);
    const catCost = dec(cat?.unit_cost ?? line.unit_cost);
    const poCost = dec(line.unit_cost);
    const diff = roundDec(poCost.minus(catCost), 2);
    const totalVar = roundDec(diff.times(dec(line.quantity)), 2);
    const pct = catCost.gt(0) ? roundNum(diff.div(catCost).times(100), 2) : 0;
    return {
      po_number: line.po_number,
      supplier: line.supplier ?? "Unknown",
      part_number: line.part_number,
      quantity: line.quantity,
      po_unit_cost: roundNum(poCost, 2),
      catalog_unit_cost: roundNum(catCost, 2),
      variance_per_unit: diff.toNumber(),
      total_variance: totalVar.toNumber(),
      variance_pct: pct,
      received_date: line.received_date ?? null,
    };
  });

  // Detect duplicate supplier invoice refs across POs
  const invRefCount = new Map<string, number>();
  for (const po of purchaseOrders) {
    if (po.supplier_invoice_ref) {
      invRefCount.set(po.supplier_invoice_ref, (invRefCount.get(po.supplier_invoice_ref) ?? 0) + 1);
    }
  }

  const insights: SupplierInsight[] = suppliers.map((s) => {
    const sPOs = purchaseOrders.filter((p) => p.supplier_id === s.supplier_id);
    let openVal = new Decimal(0);
    let recVal = new Decimal(0);
    const dupRefs: string[] = [];

    for (const po of sPOs) {
      const poTotal = po.lines.reduce(
        (acc, l) => acc.plus(dec(l.quantity).times(dec(l.unit_cost))),
        new Decimal(0)
      );
      if (po.status === "received") recVal = recVal.plus(poTotal);
      else if (po.status !== "cancelled") openVal = openVal.plus(poTotal);
      if (po.supplier_invoice_ref && (invRefCount.get(po.supplier_invoice_ref) ?? 0) > 1) {
        dupRefs.push(po.supplier_invoice_ref);
      }
    }

    const sPpv = ppv.filter((p) => p.supplier === s.name);
    const avgPpvPct =
      sPpv.length > 0
        ? roundNum(
            sPpv.reduce((acc, r) => acc.plus(dec(r.variance_pct)), new Decimal(0)).div(sPpv.length),
            2
          )
        : 0;

    return {
      supplier_id: s.supplier_id,
      name: s.name,
      po_count: sPOs.length,
      open_po_value: roundNum(openVal, 2),
      received_po_value: roundNum(recVal, 2),
      avg_ppv_pct: avgPpvPct,
      on_time_rate_pct: s.on_time_rate_pct,
      lead_time_days: s.lead_time_days,
      risk_level: dupRefs.length > 0 ? "high" : s.risk_level,
      duplicate_invoice_refs: Array.from(new Set(dupRefs)),
    };
  });

  return { suppliers: insights, ppv };
}

export function generateNotifications(
  result: ReconciliationResult,
  invIntel: ReturnType<typeof computeInventoryIntelligence>,
  supplierIntel: ReturnType<typeof computeSupplierAndPPV>,
  settings: OrgSettings,
  invoices: Invoice[]
): AppNotification[] {
  const now = result.run_at;
  const alerts: AppNotification[] = [];

  if (result.pending_recovery >= settings.alert_thresholds.leakage_alert_amount) {
    alerts.push({
      id: `notif-leak-${result.run_id}`,
      severity: "critical",
      category: "reconciliation",
      title: `Pending revenue recovery: $${result.pending_recovery.toFixed(2)}`,
      detail: `${result.missed_billables} missed billable line(s) and ${result.under_billed} under-billed line(s) require invoice correction.`,
      entity_ref: `RUN-${result.run_id}`,
      created_at: now,
      read: false,
    });
  }

  for (const r of result.enriched_records) {
    if (r.flags.includes("margin_alert" as never)) {
      alerts.push({
        id: `notif-margin-${r.record_key}`,
        severity: "warning",
        category: "margin",
        title: `Low margin on ${r.job_id} / ${r.part_number}`,
        detail: `Recorded margin ${r.margin_pct ?? 0}% is below threshold ${settings.rules.margin_threshold_pct}%.`,
        entity_ref: r.job_id,
        created_at: now,
        read: false,
      });
    }
  }

  if (settings.alert_thresholds.low_stock_enabled) {
    for (const item of invIntel.items) {
      if (item.status === "critical" || item.status === "low_stock") {
        alerts.push({
          id: `notif-stock-${item.part_number}`,
          severity: item.status === "critical" ? "critical" : "warning",
          category: "inventory",
          title: `${item.status === "critical" ? "Critical" : "Low"} stock: ${item.part_number}`,
          detail: `${item.total_qty} units on hand (${item.available_qty} available) vs reorder level ${item.reorder_level}.`,
          entity_ref: item.part_number,
          created_at: now,
          read: false,
        });
      }
      if (item.velocity === "dead") {
        alerts.push({
          id: `notif-dead-${item.part_number}`,
          severity: "info",
          category: "inventory",
          title: `Dead stock detected: ${item.part_number}`,
          detail: `No movement recorded for ${item.last_sold_days_ago} days ($${item.inventory_value.toFixed(2)} tied up).`,
          entity_ref: item.part_number,
          created_at: now,
          read: false,
        });
      }
    }
  }

  for (const p of supplierIntel.ppv) {
    if (Math.abs(p.variance_pct) >= settings.alert_thresholds.supplier_price_hike_pct && p.variance_pct > 0) {
      alerts.push({
        id: `notif-ppv-${p.po_number}-${p.part_number}`,
        severity: "warning",
        category: "supplier",
        title: `Supplier price increase: ${p.part_number}`,
        detail: `${p.supplier} billed $${p.po_unit_cost.toFixed(2)} (+${p.variance_pct}%) vs catalog $${p.catalog_unit_cost.toFixed(2)}.`,
        entity_ref: p.po_number,
        created_at: now,
        read: false,
      });
    }
  }

  const pendingInv = invoices.filter((i) => i.status === "pending_approval" || i.status === "disputed");
  for (const inv of pendingInv) {
    alerts.push({
      id: `notif-inv-${inv.invoice_id}`,
      severity: "info",
      category: "reconciliation",
      title: `Invoice ${inv.invoice_id} is ${inv.status?.replace("_", " ")}`,
      detail: `Review before finalizing period close for ${inv.customer_name} (${inv.job_id}).`,
      entity_ref: inv.invoice_id,
      created_at: now,
      read: false,
    });
  }

  return alerts;
}
