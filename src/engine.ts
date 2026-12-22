/**
 * Core reconciliation + cost enrichment engine.
 * MarginGuard | Cloud Dynasty
 */

import { randomUUID } from "node:crypto";
import {
  CatalogItem,
  DiscrepancyType,
  EnrichedUsage,
  Invoice,
  Job,
  JobSummary,
  PurchaseOrderLine,
  ReconciliationResult,
  TruckStockMovement,
} from "./models.js";

/** Round to 2 decimal places using ROUND_HALF_UP matching Python Decimal. */
export function roundHalfUp(value: number, places = 2): number {
  const factor = Math.pow(10, places);
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.floor(Math.abs(value) * factor + 0.5 + 1e-12)) / factor;
}

function fmtMoney(value: number): string {
  return roundHalfUp(value, 2).toFixed(2);
}

function fmtCurrencyWithCommas(value: number): string {
  return roundHalfUp(value, 2).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtQty(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value);
}

/** Resolve effective unit cost: prefer recent PO cost, else catalog. */
export class CostResolver {
  private readonly catalog: Map<string, CatalogItem>;
  private readonly poCost: Map<string, number>;

  constructor(catalog: Map<string, CatalogItem>, poLines: PurchaseOrderLine[]) {
    this.catalog = catalog;
    this.poCost = new Map<string, number>();
    // latest PO cost per part (order of list)
    for (const line of poLines) {
      this.poCost.set(line.part_number, Number(line.unit_cost));
    }
  }

  /** Returns [catalogCost, poCost, effectiveCost]. */
  resolve(partNumber: string): [number | null, number | null, number | null] {
    const cat = this.catalog.get(partNumber);
    const catCost = cat !== undefined ? Number(cat.unit_cost) : null;
    const poCost = this.poCost.has(partNumber) ? this.poCost.get(partNumber)! : null;
    const effective = poCost !== null ? poCost : catCost;
    return [catCost, poCost, effective];
  }
}

/**
 * Matches truck-stock / job usage -> invoice lines,
 * enriches costs, flags missed billables and margin issues.
 */
export class Reconciler {
  private readonly catalogMap: Map<string, CatalogItem>;
  private readonly costResolver: CostResolver;
  private readonly marginThreshold: number;
  private readonly priceFallbackMarkup: number;

  constructor(
    catalog: CatalogItem[],
    poLines: PurchaseOrderLine[],
    marginThresholdPct = 20,
    priceFallbackMarkup = 1.35
  ) {
    this.catalogMap = new Map<string, CatalogItem>();
    for (const c of catalog) {
      this.catalogMap.set(c.part_number, c);
    }
    this.costResolver = new CostResolver(this.catalogMap, poLines);
    this.marginThreshold = marginThresholdPct;
    this.priceFallbackMarkup = priceFallbackMarkup;
  }

  private usageByJobPart(
    movements: TruckStockMovement[]
  ): Map<string, { jobId: string; partNumber: string; movs: TruckStockMovement[] }> {
    const idx = new Map<string, { jobId: string; partNumber: string; movs: TruckStockMovement[] }>();
    for (const m of movements) {
      const key = `${m.job_id}\0${m.part_number}`;
      const existing = idx.get(key);
      if (existing) {
        existing.movs.push(m);
      } else {
        idx.set(key, { jobId: m.job_id, partNumber: m.part_number, movs: [m] });
      }
    }
    return idx;
  }

  private invoiceQtyForPart(
    inv: Invoice,
    partNumber: string
  ): [number, number | null, number | null] {
    let qty = 0;
    let price: number | null = null;
    let cost: number | null = null;
    for (const line of inv.lines) {
      const isPart = line.is_part !== false;
      if (line.part_number && line.part_number === partNumber && isPart) {
        qty += Number(line.quantity);
        if (price === null) {
          price = Number(line.unit_price);
        }
        if (cost === null && line.unit_cost !== undefined && line.unit_cost !== null) {
          cost = Number(line.unit_cost);
        }
      }
    }
    return [qty, price, cost];
  }

  reconcile(
    _jobs: Job[],
    movements: TruckStockMovement[],
    invoices: Invoice[]
  ): ReconciliationResult {
    const jobToInv = new Map<string, Invoice>();
    for (const inv of invoices) {
      jobToInv.set(inv.job_id, inv);
    }

    const usageIdx = this.usageByJobPart(movements);
    const enriched: EnrichedUsage[] = [];
    const counters = {
      matched: 0,
      missed_billables: 0,
      under_billed: 0,
      over_billed: 0,
      cost_variances: 0,
      unknown: 0,
    };
    let totalLeakage = 0;
    const summaryByJob = new Map<string, JobSummary>();

    const getJobSummary = (jobId: string): JobSummary => {
      let s = summaryByJob.get(jobId);
      if (!s) {
        s = { usage_lines: 0, missed: 0, leakage: 0, matched: 0 };
        summaryByJob.set(jobId, s);
      }
      return s;
    };

    for (const { jobId, partNumber, movs } of usageIdx.values()) {
      const qtyUsed = movs.reduce((sum, m) => sum + Number(m.quantity), 0);
      const primary = movs[0];
      const [catCost, poCost, effectiveCost] = this.costResolver.resolve(partNumber);

      const inv = jobToInv.get(jobId) ?? null;
      const invId = inv ? inv.invoice_id : null;
      const [invQty, invPrice, invCost] = inv
        ? this.invoiceQtyForPart(inv, partNumber)
        : [0, null, null];

      let discrepancy: DiscrepancyType | null = null;
      let missedRev = 0;
      let marginPct: number | null = null;
      const notesParts: string[] = [];

      if (inv === null || invQty === 0) {
        discrepancy = DiscrepancyType.MISSED_BILLABLE;
        counters.missed_billables += 1;
        const cat = this.catalogMap.get(partNumber);
        let unitSell = 0;
        if (cat && cat.unit_price !== undefined && cat.unit_price !== null) {
          unitSell = Number(cat.unit_price);
        } else if (effectiveCost !== null) {
          unitSell = roundHalfUp(effectiveCost * this.priceFallbackMarkup);
        }
        missedRev = roundHalfUp(qtyUsed * unitSell);
        totalLeakage += missedRev;
        notesParts.push(`Part used (${fmtQty(qtyUsed)}) but not present on invoice.`);
      } else if (invQty < qtyUsed) {
        discrepancy = DiscrepancyType.UNDER_BILLED;
        counters.under_billed += 1;
        const delta = qtyUsed - invQty;
        const cat = this.catalogMap.get(partNumber);
        const unitSell =
          invPrice !== null
            ? invPrice
            : cat && cat.unit_price !== undefined && cat.unit_price !== null
              ? Number(cat.unit_price)
              : effectiveCost !== null
                ? effectiveCost * this.priceFallbackMarkup
                : 0;
        missedRev = roundHalfUp(delta * unitSell);
        totalLeakage += missedRev;
        notesParts.push(`Under-billed: used ${fmtQty(qtyUsed)}, invoiced ${fmtQty(invQty)}.`);
      } else if (invQty > qtyUsed) {
        discrepancy = DiscrepancyType.OVER_BILLED;
        counters.over_billed += 1;
        notesParts.push(`Over-billed: used ${fmtQty(qtyUsed)}, invoiced ${fmtQty(invQty)}.`);
      } else {
        counters.matched += 1;
      }

      // Cost variance / enrichment
      if (effectiveCost !== null && invCost !== null) {
        if (Math.abs(effectiveCost - invCost) > 0.01) {
          if (discrepancy === null) {
            discrepancy = DiscrepancyType.COST_VARIANCE;
          }
          counters.cost_variances += 1;
          notesParts.push(
            `Cost variance: effective ${fmtMoney(effectiveCost)} vs invoice ${fmtMoney(invCost)}.`
          );
        }
      } else if (effectiveCost === null || effectiveCost === 0) {
        if (discrepancy === null) {
          discrepancy = DiscrepancyType.ZERO_COST;
        }
        notesParts.push("No reliable cost found in catalog or PO.");
      }

      // Margin (if we have sell price and cost)
      let sell = invPrice;
      const cat = this.catalogMap.get(partNumber);
      if (sell === null && cat && cat.unit_price !== undefined && cat.unit_price !== null) {
        sell = Number(cat.unit_price);
      }
      const costForMargin = invCost !== null ? invCost : effectiveCost;
      if (sell !== null && costForMargin !== null && sell > 0) {
        marginPct = roundHalfUp(((sell - costForMargin) / sell) * 100);
        if (marginPct < this.marginThreshold && discrepancy === null) {
          discrepancy = DiscrepancyType.MARGIN_ALERT;
          notesParts.push(
            `Margin ${fmtMoney(marginPct)}% below threshold ${this.marginThreshold}%.`
          );
        }
      }

      const rec: EnrichedUsage = {
        movement_id: primary.movement_id,
        job_id: jobId,
        part_number: partNumber,
        quantity_used: qtyUsed,
        catalog_unit_cost: catCost !== null ? roundHalfUp(catCost) : null,
        po_unit_cost: poCost !== null ? roundHalfUp(poCost) : null,
        effective_unit_cost: effectiveCost !== null ? roundHalfUp(effectiveCost) : null,
        invoice_id: invId,
        invoice_qty: inv !== null ? invQty : null,
        invoice_unit_price: invPrice !== null ? roundHalfUp(invPrice) : null,
        invoice_unit_cost: invCost !== null ? roundHalfUp(invCost) : null,
        discrepancy,
        margin_pct: marginPct,
        estimated_missed_revenue: missedRev > 0 ? missedRev : null,
        notes: notesParts.length > 0 ? notesParts.join("; ") : null,
      };
      enriched.push(rec);

      const sj = getJobSummary(jobId);
      sj.usage_lines += 1;
      if (
        discrepancy === DiscrepancyType.MISSED_BILLABLE ||
        discrepancy === DiscrepancyType.UNDER_BILLED
      ) {
        sj.missed += 1;
        sj.leakage = roundHalfUp(sj.leakage + missedRev);
      } else if (
        discrepancy === null ||
        discrepancy === DiscrepancyType.COST_VARIANCE
      ) {
        sj.matched += 1;
      }
    }

    // Also flag invoice lines that have no matching usage (pure unknown)
    for (const inv of invoices) {
      const usedParts = new Set<string>();
      for (const entry of usageIdx.values()) {
        if (entry.jobId === inv.job_id) {
          usedParts.add(entry.partNumber);
        }
      }
      for (const line of inv.lines) {
        const isPart = line.is_part !== false;
        if (isPart && line.part_number && !usedParts.has(line.part_number)) {
          if (!this.catalogMap.has(line.part_number)) {
            counters.unknown += 1;
          }
        }
      }
    }

    const summaryRecord: Record<string, JobSummary> = {};
    for (const [k, v] of summaryByJob.entries()) {
      summaryRecord[k] = {
        usage_lines: v.usage_lines,
        missed: v.missed,
        leakage: roundHalfUp(v.leakage),
        matched: v.matched,
      };
    }

    const uniqueJobs = new Set(movements.map((m) => m.job_id));

    return {
      run_id: randomUUID().slice(0, 8),
      run_at: new Date().toISOString(),
      jobs_processed: uniqueJobs.size,
      total_usage_lines: enriched.length,
      matched_lines: counters.matched,
      missed_billables: counters.missed_billables,
      over_billed: counters.over_billed,
      under_billed: counters.under_billed,
      cost_variances: counters.cost_variances,
      unknown_parts: counters.unknown,
      total_estimated_leakage: roundHalfUp(totalLeakage),
      enriched_records: enriched,
      summary_by_job: summaryRecord,
    };
  }
}

export function formatReport(result: ReconciliationResult): string {
  const rule = "=".repeat(72);
  const dash = "-".repeat(72);
  const lines: string[] = [
    rule,
    "  MARGINGUARD — PARTS & COST RECONCILER",
    "  Cloud Dynasty  ·  Beyond Boundaries. Beyond Time.",
    rule,
    `  Run ID          : ${result.run_id}`,
    `  Run At (UTC)    : ${result.run_at}`,
    `  Jobs Processed  : ${result.jobs_processed}`,
    `  Usage Lines     : ${result.total_usage_lines}`,
    `  Matched         : ${result.matched_lines}`,
    `  Missed Billables: ${result.missed_billables}`,
    `  Under-Billed    : ${result.under_billed}`,
    `  Over-Billed     : ${result.over_billed}`,
    `  Cost Variances  : ${result.cost_variances}`,
    `  Est. Leakage    : $${fmtCurrencyWithCommas(result.total_estimated_leakage)}`,
    dash,
    "  DISCREPANCY DETAIL",
    dash,
  ];

  const sorted = [...result.enriched_records].sort((a, b) => {
    const aNull = a.discrepancy === null ? 1 : 0;
    const bNull = b.discrepancy === null ? 1 : 0;
    if (aNull !== bNull) return aNull - bNull;
    if (a.job_id !== b.job_id) return a.job_id.localeCompare(b.job_id);
    return a.part_number.localeCompare(b.part_number);
  });

  for (const rec of sorted) {
    if (rec.discrepancy === null) continue;
    const label = rec.discrepancy.toUpperCase().padEnd(18, " ");
    const invQty = rec.invoice_qty !== null ? fmtQty(rec.invoice_qty) : "0";
    const effCost =
      rec.effective_unit_cost !== null ? fmtMoney(rec.effective_unit_cost) : "—";
    const missed =
      rec.estimated_missed_revenue !== null && rec.estimated_missed_revenue > 0
        ? fmtMoney(rec.estimated_missed_revenue)
        : "0";
    lines.push(
      `  [${label}] Job ${rec.job_id} | Part ${rec.part_number} | Qty used ${fmtQty(rec.quantity_used)} | Inv qty ${invQty} | Eff cost ${effCost} | Missed $${missed}`
    );
    if (rec.notes) {
      lines.push(`      → ${rec.notes}`);
    }
  }

  lines.push(rule);
  return lines.join("\n");
}

/** Serialize ReconciliationResult into the JSON report payload format. */
export function toReportPayload(result: ReconciliationResult) {
  const numStr = (v: number | null, fixed = true): string | null => {
    if (v === null) return null;
    return fixed ? fmtMoney(v) : String(v);
  };

  return {
    run_id: result.run_id,
    run_at: result.run_at,
    summary: {
      jobs_processed: result.jobs_processed,
      total_usage_lines: result.total_usage_lines,
      matched_lines: result.matched_lines,
      missed_billables: result.missed_billables,
      under_billed: result.under_billed,
      over_billed: result.over_billed,
      cost_variances: result.cost_variances,
      unknown_parts: result.unknown_parts,
      total_estimated_leakage: result.total_estimated_leakage,
    },
    summary_by_job: result.summary_by_job,
    records: result.enriched_records.map((r) => ({
      movement_id: r.movement_id,
      job_id: r.job_id,
      part_number: r.part_number,
      quantity_used: fmtQty(r.quantity_used),
      catalog_unit_cost: numStr(r.catalog_unit_cost),
      po_unit_cost: numStr(r.po_unit_cost),
      effective_unit_cost: numStr(r.effective_unit_cost),
      invoice_id: r.invoice_id,
      invoice_qty: r.invoice_qty !== null ? fmtQty(r.invoice_qty) : null,
      invoice_unit_price: numStr(r.invoice_unit_price),
      invoice_unit_cost: numStr(r.invoice_unit_cost),
      discrepancy: r.discrepancy,
      margin_pct: numStr(r.margin_pct),
      estimated_missed_revenue: numStr(r.estimated_missed_revenue),
      notes: r.notes,
    })),
  };
}
