/**
 * Upgraded Multi-Level Reconciliation & Cost Enrichment Engine.
 * Fixes all 10 audited weaknesses from the initial MarginGuard implementation:
 * 1. Date-aware PO cost resolution (latest received_date wins, deterministic tie-breaker).
 * 2. Multi-invoice-per-job support + duplicate invoice detection.
 * 3. Explicit records for invoice-only and unknown parts.
 * 4. Duplicate truck stock movement detection & deduplication before summing.
 * 5. Weighted-average unit price/cost across multiple invoice lines for the same part.
 * 6. Explicit distinction between missing cost and zero cost with source attribution.
 * 7. Coexisting flags array (cost_variance, margin_alert, price_variance, etc.).
 * 8. Authoritative counters and job summaries computed directly from enriched records.
 * 9. Full calculation trace, human explanation, and discrepancy priority per line.
 * 10. Multi-currency checks, configurable rounding, tolerances, normalized & fuzzy matching.
 */

import { randomUUID } from "node:crypto";
import { Decimal } from "decimal.js";
import { dec, formatFixed, formatMoney, roundDec, roundNum } from "./decimal.js";
import {
  CatalogItem,
  DiscrepancyPriority,
  DiscrepancyResolution,
  DiscrepancyType,
  EnrichedUsage,
  Invoice,
  Job,
  JobSummary,
  PurchaseOrderLine,
  ReconciliationResult,
  ReconciliationRuleConfig,
  TruckStockMovement,
} from "./models.js";

export const DEFAULT_CONFIG: ReconciliationRuleConfig = {
  currency: "USD",
  rounding_mode: "HALF_UP",
  tax_rate_pct: 0,
  margin_threshold_pct: 20,
  price_fallback_markup: 1.35,
  cost_variance_tolerance_abs: 0.01,
  cost_variance_tolerance_pct: 0,
  enable_fuzzy_matching: true,
  fuzzy_match_threshold: 0.85,
};

export function normalizePartNumber(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function similarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(a, b) / maxLen;
}

function parseDateKey(dateStr?: string | null): number {
  if (!dateStr) return -1;
  const ms = Date.parse(dateStr);
  return Number.isFinite(ms) ? ms : -1;
}

function fmtQty(value: Decimal | number): string {
  const d = dec(value);
  return d.isInteger() ? d.toFixed(0) : d.toString();
}

export interface ResolvedCost {
  catalogCost: Decimal | null;
  poCost: Decimal | null;
  poRef: string | null;
  effectiveCost: Decimal | null;
  costSource: "po_by_date" | "catalog" | "missing";
}

/**
 * Resolve effective unit cost preferring the most recent Purchase Order by received_date.
 * Undated POs only beat other undated POs (later list order), never dated POs.
 */
export class CostResolver {
  private readonly catalog: Map<string, CatalogItem>;
  private readonly poByPart: Map<string, { cost: Decimal; ref: string; dateMs: number; idx: number }>;

  constructor(catalog: Map<string, CatalogItem>, poLines: PurchaseOrderLine[]) {
    this.catalog = catalog;
    this.poByPart = new Map();

    poLines.forEach((line, idx) => {
      if (line.unit_cost === null || line.unit_cost === undefined) return;
      const key = line.part_number;
      const dateMs = parseDateKey(line.received_date);
      const cost = dec(line.unit_cost);
      const ref = line.received_date
        ? `${line.po_number} (${line.received_date})`
        : line.po_number;

      const existing = this.poByPart.get(key);
      if (!existing) {
        this.poByPart.set(key, { cost, ref, dateMs, idx });
        return;
      }

      // Compare by received_date first (dated > undated, newer > older), then po_number, then list order
      if (dateMs > existing.dateMs) {
        this.poByPart.set(key, { cost, ref, dateMs, idx });
      } else if (dateMs === existing.dateMs) {
        if (ref.localeCompare(existing.ref) > 0 || (ref === existing.ref && idx > existing.idx)) {
          this.poByPart.set(key, { cost, ref, dateMs, idx });
        }
      }
    });
  }

  resolve(partNumber: string): ResolvedCost {
    const cat = this.catalog.get(partNumber);
    const catCost =
      cat !== undefined && cat.unit_cost !== null && cat.unit_cost !== undefined
        ? dec(cat.unit_cost)
        : null;
    const poEntry = this.poByPart.get(partNumber);
    const poCost = poEntry ? poEntry.cost : null;

    if (poCost !== null) {
      return {
        catalogCost: catCost,
        poCost,
        poRef: poEntry!.ref,
        effectiveCost: poCost,
        costSource: "po_by_date",
      };
    }
    if (catCost !== null) {
      return {
        catalogCost: catCost,
        poCost: null,
        poRef: `Catalog:${partNumber}`,
        effectiveCost: catCost,
        costSource: "catalog",
      };
    }
    return {
      catalogCost: null,
      poCost: null,
      poRef: null,
      effectiveCost: null,
      costSource: "missing",
    };
  }
}

interface AggregatedInvoicePart {
  qty: Decimal;
  weightedPrice: Decimal | null;
  weightedCost: Decimal | null;
  lineIds: string[];
  invoiceIds: string[];
  matchedVia: "exact" | "normalized" | "fuzzy";
  currencyMismatch: boolean;
}

function classifyPriority(
  discrepancy: DiscrepancyType | null,
  missedRev: Decimal,
  flags: DiscrepancyType[]
): DiscrepancyPriority {
  if (
    discrepancy === DiscrepancyType.DUPLICATE_INVOICE ||
    discrepancy === DiscrepancyType.UNKNOWN_PART
  ) {
    return "high";
  }
  if (
    discrepancy === DiscrepancyType.MISSED_BILLABLE ||
    discrepancy === DiscrepancyType.UNDER_BILLED
  ) {
    if (missedRev.gte(50)) return "critical";
    return "high";
  }
  if (discrepancy === DiscrepancyType.OVER_BILLED) return "high";
  if (
    discrepancy === DiscrepancyType.CURRENCY_MISMATCH ||
    discrepancy === DiscrepancyType.ZERO_COST ||
    flags.includes(DiscrepancyType.MARGIN_ALERT)
  ) {
    return "medium";
  }
  if (
    discrepancy === DiscrepancyType.COST_VARIANCE ||
    discrepancy === DiscrepancyType.PRICE_VARIANCE ||
    discrepancy === DiscrepancyType.DUPLICATE_MOVEMENT
  ) {
    return "medium";
  }
  return "low";
}

export class Reconciler {
  private readonly catalogMap: Map<string, CatalogItem>;
  private readonly normalizedCatalogMap: Map<string, string>;
  private readonly costResolver: CostResolver;
  private readonly config: ReconciliationRuleConfig;

  constructor(
    catalog: CatalogItem[],
    poLines: PurchaseOrderLine[],
    marginThresholdPctOrConfig?: number | Partial<ReconciliationRuleConfig>,
    priceFallbackMarkup?: number
  ) {
    if (typeof marginThresholdPctOrConfig === "object" && marginThresholdPctOrConfig !== null) {
      this.config = { ...DEFAULT_CONFIG, ...marginThresholdPctOrConfig };
    } else {
      this.config = {
        ...DEFAULT_CONFIG,
        margin_threshold_pct:
          typeof marginThresholdPctOrConfig === "number"
            ? marginThresholdPctOrConfig
            : DEFAULT_CONFIG.margin_threshold_pct,
        price_fallback_markup:
          typeof priceFallbackMarkup === "number"
            ? priceFallbackMarkup
            : DEFAULT_CONFIG.price_fallback_markup,
      };
    }

    this.catalogMap = new Map();
    this.normalizedCatalogMap = new Map();
    for (const c of catalog) {
      this.catalogMap.set(c.part_number, c);
      this.normalizedCatalogMap.set(normalizePartNumber(c.part_number), c.part_number);
    }
    this.costResolver = new CostResolver(this.catalogMap, poLines);
  }

  private resolvePartAlias(
    rawPart: string
  ): { canonical: string; via: "exact" | "normalized" | "fuzzy" } | null {
    if (this.catalogMap.has(rawPart)) {
      return { canonical: rawPart, via: "exact" };
    }
    const norm = normalizePartNumber(rawPart);
    const normHit = this.normalizedCatalogMap.get(norm);
    if (normHit) {
      return { canonical: normHit, via: "normalized" };
    }
    if (this.config.enable_fuzzy_matching && norm.length >= 4) {
      let bestPart: string | null = null;
      let bestScore = 0;
      for (const [normKey, canonical] of this.normalizedCatalogMap.entries()) {
        const score = similarity(norm, normKey);
        if (score >= this.config.fuzzy_match_threshold && score > bestScore) {
          bestScore = score;
          bestPart = canonical;
        }
      }
      if (bestPart) {
        return { canonical: bestPart, via: "fuzzy" };
      }
    }
    return null;
  }

  reconcile(
    jobs: Job[],
    movements: TruckStockMovement[],
    invoices: Invoice[],
    resolutions: Record<string, DiscrepancyResolution> = {}
  ): ReconciliationResult {
    const mode = this.config.rounding_mode;
    const baseCurrency = this.config.currency.toUpperCase();
    const jobMap = new Map<string, Job>();
    for (const j of jobs) {
      jobMap.set(j.job_id, j);
    }

    // 1. Group active (non-void) invoices per job and detect duplicate invoices
    const invoicesByJob = new Map<string, Invoice[]>();
    const seenInvoiceIds = new Set<string>();
    const seenInvoiceSignatures = new Map<string, string>();
    const duplicateInvoices: Array<{ invoice: Invoice; duplicateOf: string }> = [];

    for (const inv of invoices) {
      if (inv.status === "void") continue;

      const lineSig = inv.lines
        .map((l) => `${l.part_number ?? "LABOUR"}:${dec(l.quantity).toString()}:${dec(l.unit_price).toString()}`)
        .sort()
        .join("|");
      const contentSig = `${inv.job_id}|${inv.invoice_date}|${inv.customer_name}|${lineSig}`;

      if (seenInvoiceIds.has(inv.invoice_id)) {
        duplicateInvoices.push({ invoice: inv, duplicateOf: inv.invoice_id });
        continue;
      }
      const prevSigInv = seenInvoiceSignatures.get(contentSig);
      if (prevSigInv) {
        duplicateInvoices.push({ invoice: inv, duplicateOf: prevSigInv });
        continue;
      }

      seenInvoiceIds.add(inv.invoice_id);
      seenInvoiceSignatures.set(contentSig, inv.invoice_id);

      const list = invoicesByJob.get(inv.job_id) ?? [];
      list.push(inv);
      invoicesByJob.set(inv.job_id, list);
    }

    // 2. Deduplicate stock movements before grouping
    const seenMovIds = new Set<string>();
    const seenMovSignatures = new Set<string>();
    const validMovements: TruckStockMovement[] = [];
    const duplicateMovements: TruckStockMovement[] = [];

    for (const m of movements) {
      const sig = `${m.job_id}|${normalizePartNumber(m.part_number)}|${dec(m.quantity).toString()}|${m.issued_at}|${m.technician ?? ""}`;
      if (seenMovIds.has(m.movement_id) || seenMovSignatures.has(sig)) {
        duplicateMovements.push(m);
        continue;
      }
      seenMovIds.add(m.movement_id);
      seenMovSignatures.add(sig);
      validMovements.push(m);
    }

    // Group unique movements by (job_id, canonical part_number)
    const usageIdx = new Map<
      string,
      { jobId: string; partNumber: string; movs: TruckStockMovement[]; matchVia: "exact" | "normalized" | "fuzzy" }
    >();
    for (const m of validMovements) {
      const alias = this.resolvePartAlias(m.part_number);
      const partNumber = alias ? alias.canonical : m.part_number;
      const matchVia = alias ? alias.via : "exact";
      const key = `${m.job_id}\0${partNumber}`;
      const existing = usageIdx.get(key);
      if (existing) {
        existing.movs.push(m);
      } else {
        usageIdx.set(key, { jobId: m.job_id, partNumber, movs: [m], matchVia });
      }
    }

    // Pre-aggregate invoice part lines per (job_id, canonical part_number)
    const invoicePartsByJob = new Map<string, Map<string, AggregatedInvoicePart>>();
    for (const [jobId, jobInvs] of invoicesByJob.entries()) {
      const partMap = new Map<string, {
        qty: Decimal;
        priceSum: Decimal;
        priceQty: Decimal;
        costSum: Decimal;
        costQty: Decimal;
        lineIds: string[];
        invoiceIds: Set<string>;
        via: "exact" | "normalized" | "fuzzy";
        currencyMismatch: boolean;
      }>();

      for (const inv of jobInvs) {
        const invCurrency = (inv.currency ?? baseCurrency).toUpperCase();
        const isMismatch = invCurrency !== baseCurrency;

        for (const line of inv.lines) {
          if (line.is_part === false || !line.part_number) continue;
          const alias = this.resolvePartAlias(line.part_number);
          const canonical = alias ? alias.canonical : line.part_number;
          const via = alias ? alias.via : "exact";

          let bucket = partMap.get(canonical);
          if (!bucket) {
            bucket = {
              qty: new Decimal(0),
              priceSum: new Decimal(0),
              priceQty: new Decimal(0),
              costSum: new Decimal(0),
              costQty: new Decimal(0),
              lineIds: [],
              invoiceIds: new Set(),
              via,
              currencyMismatch: false,
            };
            partMap.set(canonical, bucket);
          }

          const lineQty = dec(line.quantity);
          const absQty = lineQty.abs();
          bucket.qty = bucket.qty.plus(lineQty);
          bucket.lineIds.push(`${inv.invoice_id}:${line.line_id}`);
          bucket.invoiceIds.add(inv.invoice_id);
          if (via !== "exact" && bucket.via === "exact") bucket.via = via;
          if (isMismatch) bucket.currencyMismatch = true;

          if (line.unit_price !== null && line.unit_price !== undefined) {
            bucket.priceSum = bucket.priceSum.plus(dec(line.unit_price).times(absQty));
            bucket.priceQty = bucket.priceQty.plus(absQty);
          }
          if (line.unit_cost !== null && line.unit_cost !== undefined) {
            bucket.costSum = bucket.costSum.plus(dec(line.unit_cost).times(absQty));
            bucket.costQty = bucket.costQty.plus(absQty);
          }
        }
      }

      const finalized = new Map<string, AggregatedInvoicePart>();
      for (const [pn, b] of partMap.entries()) {
        finalized.set(pn, {
          qty: b.qty,
          weightedPrice: b.priceQty.gt(0) ? roundDec(b.priceSum.div(b.priceQty), 2, mode) : null,
          weightedCost: b.costQty.gt(0) ? roundDec(b.costSum.div(b.costQty), 2, mode) : null,
          lineIds: b.lineIds,
          invoiceIds: Array.from(b.invoiceIds),
          matchedVia: b.via,
          currencyMismatch: b.currencyMismatch,
        });
      }
      invoicePartsByJob.set(jobId, finalized);
    }

    const enriched: EnrichedUsage[] = [];
    const consumedInvoiceParts = new Set<string>();
    const toleranceAbs = dec(this.config.cost_variance_tolerance_abs);
    const tolerancePct = dec(this.config.cost_variance_tolerance_pct);
    const marginThreshold = dec(this.config.margin_threshold_pct);
    const markup = dec(this.config.price_fallback_markup);

    // 3. Reconcile every truck-stock usage group against all invoices for that job
    for (const { jobId, partNumber, movs } of usageIdx.values()) {
      const qtyUsed = movs.reduce((sum, m) => sum.plus(dec(m.quantity)), new Decimal(0));
      const primary = movs[0];
      const costInfo = this.costResolver.resolve(partNumber);
      const effectiveCost = costInfo.effectiveCost;

      const jobInvs = invoicesByJob.get(jobId) ?? [];
      const jobInvParts = invoicePartsByJob.get(jobId);
      const aggInv = jobInvParts?.get(partNumber) ?? null;

      const invExists = jobInvs.length > 0;
      const invId = aggInv?.invoiceIds[0] ?? (invExists ? jobInvs[0].invoice_id : null);
      const invIds = aggInv ? aggInv.invoiceIds : jobInvs.map((i) => i.invoice_id);
      const invQty = aggInv ? aggInv.qty : invExists ? new Decimal(0) : null;
      const invPrice = aggInv ? aggInv.weightedPrice : null;
      const invCost = aggInv ? aggInv.weightedCost : null;

      if (aggInv) {
        consumedInvoiceParts.add(`${jobId}\0${partNumber}`);
      }

      let discrepancy: DiscrepancyType | null = null;
      const flags: DiscrepancyType[] = [];
      let missedRev = new Decimal(0);
      let marginPct: Decimal | null = null;
      let grossProfit: Decimal | null = null;
      let sellSource: "invoice_price" | "catalog_price" | "cost_markup" | "none" = "none";
      let formula = "";
      const notesParts: string[] = [];

      const cat = this.catalogMap.get(partNumber);
      const catPrice =
        cat && cat.unit_price !== undefined && cat.unit_price !== null
          ? dec(cat.unit_price)
          : null;

      if (!invExists || aggInv === null || aggInv.qty.eq(0)) {
        discrepancy = DiscrepancyType.MISSED_BILLABLE;
        flags.push(DiscrepancyType.MISSED_BILLABLE);
        let unitSell = new Decimal(0);
        if (catPrice !== null) {
          unitSell = catPrice;
          sellSource = "catalog_price";
        } else if (effectiveCost !== null) {
          unitSell = roundDec(effectiveCost.times(markup), 2, mode);
          sellSource = "cost_markup";
        }
        missedRev = roundDec(qtyUsed.times(unitSell), 2, mode);
        formula = `${fmtQty(qtyUsed)} used × $${formatFixed(unitSell, 2, mode)} (${sellSource}) = $${formatFixed(missedRev, 2, mode)} missed`;
        notesParts.push(`Part used (${fmtQty(qtyUsed)}) but not present on invoice.`);
      } else if (aggInv.qty.lt(qtyUsed)) {
        discrepancy = DiscrepancyType.UNDER_BILLED;
        flags.push(DiscrepancyType.UNDER_BILLED);
        const delta = qtyUsed.minus(aggInv.qty);
        let unitSell = new Decimal(0);
        if (invPrice !== null) {
          unitSell = invPrice;
          sellSource = "invoice_price";
        } else if (catPrice !== null) {
          unitSell = catPrice;
          sellSource = "catalog_price";
        } else if (effectiveCost !== null) {
          unitSell = roundDec(effectiveCost.times(markup), 2, mode);
          sellSource = "cost_markup";
        }
        missedRev = roundDec(delta.times(unitSell), 2, mode);
        formula = `(${fmtQty(qtyUsed)} − ${fmtQty(aggInv.qty)}) × $${formatFixed(unitSell, 2, mode)} (${sellSource}) = $${formatFixed(missedRev, 2, mode)} missed`;
        notesParts.push(`Under-billed: used ${fmtQty(qtyUsed)}, invoiced ${fmtQty(aggInv.qty)}.`);
      } else if (aggInv.qty.gt(qtyUsed)) {
        discrepancy = DiscrepancyType.OVER_BILLED;
        flags.push(DiscrepancyType.OVER_BILLED);
        sellSource = invPrice !== null ? "invoice_price" : catPrice !== null ? "catalog_price" : "none";
        formula = `Invoiced ${fmtQty(aggInv.qty)} > used ${fmtQty(qtyUsed)} (excess ${fmtQty(aggInv.qty.minus(qtyUsed))})`;
        notesParts.push(`Over-billed: used ${fmtQty(qtyUsed)}, invoiced ${fmtQty(aggInv.qty)}.`);
      } else {
        sellSource = invPrice !== null ? "invoice_price" : catPrice !== null ? "catalog_price" : "none";
        formula = `Matched qty ${fmtQty(qtyUsed)} = invoiced ${fmtQty(aggInv.qty)}`;
      }

      // Currency mismatch check
      if (aggInv?.currencyMismatch) {
        flags.push(DiscrepancyType.CURRENCY_MISMATCH);
        if (discrepancy === null) discrepancy = DiscrepancyType.CURRENCY_MISMATCH;
        notesParts.push(`Currency mismatch against base currency ${baseCurrency}.`);
      }

      // Cost variance check (coexists with primary quantity discrepancy)
      if (effectiveCost !== null && invCost !== null && !aggInv?.currencyMismatch) {
        const absDiff = effectiveCost.minus(invCost).abs();
        const pctDiff = effectiveCost.gt(0) ? absDiff.div(effectiveCost).times(100) : new Decimal(0);
        const exceedsAbs = absDiff.gt(toleranceAbs);
        const exceedsPct = tolerancePct.gt(0) ? pctDiff.gte(tolerancePct) : true;
        if (exceedsAbs && exceedsPct) {
          flags.push(DiscrepancyType.COST_VARIANCE);
          if (discrepancy === null) {
            discrepancy = DiscrepancyType.COST_VARIANCE;
          }
          notesParts.push(
            `Cost variance: effective ${formatFixed(effectiveCost, 2, mode)} vs invoice ${formatFixed(invCost, 2, mode)}.`
          );
        }
      } else if (effectiveCost === null || effectiveCost.eq(0)) {
        flags.push(DiscrepancyType.ZERO_COST);
        if (discrepancy === null) {
          discrepancy = DiscrepancyType.ZERO_COST;
        }
        notesParts.push(
          effectiveCost === null
            ? "Missing cost in both catalog and purchase orders."
            : "Zero effective cost recorded."
        );
      }

      // Price variance check vs catalog selling price
      if (invPrice !== null && catPrice !== null && !aggInv?.currencyMismatch) {
        const priceDiff = invPrice.minus(catPrice).abs();
        if (priceDiff.gt(dec("0.01"))) {
          flags.push(DiscrepancyType.PRICE_VARIANCE);
          notesParts.push(
            `Price variance: invoice ${formatFixed(invPrice, 2, mode)} vs catalog ${formatFixed(catPrice, 2, mode)}.`
          );
        }
      }

      // Margin & gross profit calculation (authoritative decimal math)
      const sell = invPrice !== null ? invPrice : catPrice;
      const costForMargin = invCost !== null ? invCost : effectiveCost;
      if (sell !== null && costForMargin !== null && sell.gt(0)) {
        marginPct = roundDec(sell.minus(costForMargin).div(sell).times(100), 2, mode);
        if (aggInv && aggInv.qty.gt(0) && !aggInv.currencyMismatch) {
          grossProfit = roundDec(sell.minus(costForMargin).times(aggInv.qty), 2, mode);
        }
        if (marginPct.lt(marginThreshold)) {
          flags.push(DiscrepancyType.MARGIN_ALERT);
          if (discrepancy === null) {
            discrepancy = DiscrepancyType.MARGIN_ALERT;
          }
          notesParts.push(
            `Margin ${formatFixed(marginPct, 2, mode)}% below threshold ${this.config.margin_threshold_pct}%.`
          );
        }
      }

      const explanation =
        notesParts.length > 0
          ? `${notesParts.join(" ")} [${costInfo.costSource === "po_by_date" ? `Cost from ${costInfo.poRef}` : costInfo.costSource === "catalog" ? "Cost from catalog" : "No cost source"}].`
          : `Quantity and pricing reconciled cleanly (${costInfo.costSource === "po_by_date" ? `PO cost ${costInfo.poRef}` : "catalog cost"}).`;

      enriched.push({
        record_key: `${jobId}|${partNumber}|usage`,
        movement_id: primary.movement_id,
        job_id: jobId,
        part_number: partNumber,
        quantity_used: qtyUsed.toNumber(),
        catalog_unit_cost: costInfo.catalogCost !== null ? roundNum(costInfo.catalogCost, 2, mode) : null,
        po_unit_cost: costInfo.poCost !== null ? roundNum(costInfo.poCost, 2, mode) : null,
        effective_unit_cost: effectiveCost !== null ? roundNum(effectiveCost, 2, mode) : null,
        cost_source: costInfo.costSource,
        invoice_id: invId,
        invoice_ids: invIds,
        invoice_qty: invQty !== null ? invQty.toNumber() : null,
        invoice_unit_price: invPrice !== null ? roundNum(invPrice, 2, mode) : null,
        invoice_unit_cost: invCost !== null ? roundNum(invCost, 2, mode) : null,
        discrepancy,
        flags,
        priority: classifyPriority(discrepancy, missedRev, flags),
        margin_pct: marginPct !== null ? marginPct.toNumber() : null,
        gross_profit: grossProfit !== null ? grossProfit.toNumber() : null,
        estimated_missed_revenue: missedRev.gt(0) ? missedRev.toNumber() : null,
        notes: notesParts.length > 0 ? notesParts.join("; ") : null,
        explanation,
        calculation_trace: {
          cost_source: costInfo.costSource,
          cost_ref: costInfo.poRef,
          sell_source: sellSource,
          matched_via: aggInv ? aggInv.matchedVia : "unmatched",
          matched_invoice_lines: aggInv ? aggInv.lineIds : [],
          formula,
        },
      });
    }

    // 4. Emit explicit records for invoice-only and unknown parts (Bug 3 Fix)
    for (const [jobId, partMap] of invoicePartsByJob.entries()) {
      for (const [partNumber, agg] of partMap.entries()) {
        if (consumedInvoiceParts.has(`${jobId}\0${partNumber}`)) continue;
        const inCatalog = this.catalogMap.has(partNumber);
        const type = inCatalog ? DiscrepancyType.OVER_BILLED : DiscrepancyType.UNKNOWN_PART;
        const costInfo = this.costResolver.resolve(partNumber);
        const flags: DiscrepancyType[] = [type];
        if (agg.currencyMismatch) flags.push(DiscrepancyType.CURRENCY_MISMATCH);
        if (!inCatalog && costInfo.effectiveCost === null && agg.weightedCost === null) {
          flags.push(DiscrepancyType.ZERO_COST);
        }
        const notes = inCatalog
          ? `Invoice-only part: invoiced ${fmtQty(agg.qty)} with 0 recorded truck-stock usage.`
          : `Unknown part ${partNumber}: invoiced ${fmtQty(agg.qty)}, not found in catalog or truck stock.`;

        enriched.push({
          record_key: `${jobId}|${partNumber}|invoice_only`,
          movement_id: "INV-ONLY",
          job_id: jobId,
          part_number: partNumber,
          quantity_used: 0,
          catalog_unit_cost: costInfo.catalogCost !== null ? roundNum(costInfo.catalogCost, 2, mode) : null,
          po_unit_cost: costInfo.poCost !== null ? roundNum(costInfo.poCost, 2, mode) : null,
          effective_unit_cost: costInfo.effectiveCost !== null ? roundNum(costInfo.effectiveCost, 2, mode) : null,
          cost_source: costInfo.costSource,
          invoice_id: agg.invoiceIds[0] ?? null,
          invoice_ids: agg.invoiceIds,
          invoice_qty: agg.qty.toNumber(),
          invoice_unit_price: agg.weightedPrice !== null ? roundNum(agg.weightedPrice, 2, mode) : null,
          invoice_unit_cost: agg.weightedCost !== null ? roundNum(agg.weightedCost, 2, mode) : null,
          discrepancy: type,
          flags,
          priority: "high",
          margin_pct: null,
          gross_profit: null,
          estimated_missed_revenue: null,
          notes,
          explanation: `${notes} Verify whether stock movement was missed or part was billed in error.`,
          calculation_trace: {
            cost_source: costInfo.costSource,
            cost_ref: costInfo.poRef,
            sell_source: agg.weightedPrice !== null ? "invoice_price" : "none",
            matched_via: agg.matchedVia,
            matched_invoice_lines: agg.lineIds,
            formula: `Invoiced ${fmtQty(agg.qty)} vs 0 usage recorded`,
          },
        });
      }
    }

    // 5. Emit explicit records for duplicate stock movements (Bug 4 Fix)
    for (const dup of duplicateMovements) {
      enriched.push({
        record_key: `${dup.job_id}|${dup.part_number}|dup_mov|${dup.movement_id}`,
        movement_id: dup.movement_id,
        job_id: dup.job_id,
        part_number: dup.part_number,
        quantity_used: dec(dup.quantity).toNumber(),
        catalog_unit_cost: null,
        po_unit_cost: null,
        effective_unit_cost: null,
        cost_source: "missing",
        invoice_id: null,
        invoice_ids: [],
        invoice_qty: null,
        invoice_unit_price: null,
        invoice_unit_cost: null,
        discrepancy: DiscrepancyType.DUPLICATE_MOVEMENT,
        flags: [DiscrepancyType.DUPLICATE_MOVEMENT],
        priority: "medium",
        margin_pct: null,
        gross_profit: null,
        estimated_missed_revenue: null,
        notes: `Duplicate movement ${dup.movement_id} ignored to prevent inflated usage/leakage.`,
        explanation: `Movement ${dup.movement_id} matched an earlier record for ${dup.job_id} / ${dup.part_number} (qty ${dup.quantity}) and was excluded from totals.`,
        calculation_trace: {
          cost_source: "missing",
          cost_ref: null,
          sell_source: "none",
          matched_via: "exact",
          matched_invoice_lines: [],
          formula: "Excluded from usage sum (duplicate)",
        },
      });
    }

    // 6. Emit explicit records for duplicate invoices (Bug 2 Fix)
    for (const { invoice, duplicateOf } of duplicateInvoices) {
      enriched.push({
        record_key: `${invoice.job_id}|${invoice.invoice_id}|dup_inv`,
        movement_id: "DUP-INV",
        job_id: invoice.job_id,
        part_number: "INVOICE",
        quantity_used: 0,
        catalog_unit_cost: null,
        po_unit_cost: null,
        effective_unit_cost: null,
        cost_source: "missing",
        invoice_id: invoice.invoice_id,
        invoice_ids: [invoice.invoice_id, duplicateOf],
        invoice_qty: null,
        invoice_unit_price: null,
        invoice_unit_cost: null,
        discrepancy: DiscrepancyType.DUPLICATE_INVOICE,
        flags: [DiscrepancyType.DUPLICATE_INVOICE],
        priority: "high",
        margin_pct: null,
        gross_profit: null,
        estimated_missed_revenue: null,
        notes: `Duplicate invoice ${invoice.invoice_id} matches ${duplicateOf}; excluded from reconciliation totals.`,
        explanation: `Invoice ${invoice.invoice_id} has identical job, date, customer, and line items to ${duplicateOf}.`,
        calculation_trace: {
          cost_source: "missing",
          cost_ref: null,
          sell_source: "none",
          matched_via: "exact",
          matched_invoice_lines: [],
          formula: "Excluded from invoice totals (duplicate)",
        },
      });
    }

    // 7. Compute authoritative counters, revenue, cost, profit & job summaries from records + active invoices
    let matchedLines = 0;
    let missedBillables = 0;
    let underBilled = 0;
    let overBilled = 0;
    let costVariances = 0;
    let priceVariances = 0;
    let unknownParts = 0;
    let zeroCosts = 0;
    let marginAlerts = 0;
    let duplicatesDetected = 0;
    let currencyMismatches = 0;
    let totalLeakage = new Decimal(0);
    let recoveredRevenue = new Decimal(0);
    let usageLineCount = 0;

    const summaryMap = new Map<string, {
      job_id: string;
      customer_name: string;
      site: string;
      status: string;
      usage_lines: number;
      matched: number;
      missed: number;
      revenue: Decimal;
      cost: Decimal;
      leakage: Decimal;
      invoice_ids: Set<string>;
    }>();

    const ensureJobSummary = (jobId: string) => {
      let s = summaryMap.get(jobId);
      if (!s) {
        const j = jobMap.get(jobId);
        s = {
          job_id: jobId,
          customer_name: j?.customer_name ?? "Unknown Customer",
          site: j?.site ?? "—",
          status: j?.status ?? "open",
          usage_lines: 0,
          matched: 0,
          missed: 0,
          revenue: new Decimal(0),
          cost: new Decimal(0),
          leakage: new Decimal(0),
          invoice_ids: new Set(),
        };
        summaryMap.set(jobId, s);
      }
      return s;
    };

    // Add real invoiced revenue & labour/parts cost from unique non-void invoices
    for (const [jobId, jobInvs] of invoicesByJob.entries()) {
      const s = ensureJobSummary(jobId);
      for (const inv of jobInvs) {
        s.invoice_ids.add(inv.invoice_id);
        let invSubtotal = new Decimal(0);
        for (const line of inv.lines) {
          const lineQty = dec(line.quantity);
          const lineGross = lineQty.times(dec(line.unit_price));
          const discount = line.discount_pct ? lineGross.times(dec(line.discount_pct)).div(100) : new Decimal(0);
          invSubtotal = invSubtotal.plus(lineGross.minus(discount));

          if (line.is_part !== false && line.part_number) {
            const alias = this.resolvePartAlias(line.part_number);
            const canonical = alias ? alias.canonical : line.part_number;
            const cInfo = this.costResolver.resolve(canonical);
            const unitCost =
              line.unit_cost !== null && line.unit_cost !== undefined
                ? dec(line.unit_cost)
                : cInfo.effectiveCost ?? new Decimal(0);
            s.cost = s.cost.plus(lineQty.times(unitCost));
          }
        }
        const invDiscount = dec(inv.discount_amount ?? 0);
        s.revenue = s.revenue.plus(invSubtotal.minus(invDiscount));
      }
    }

    for (const rec of enriched) {
      const isUsageLine = rec.record_key.endsWith("|usage");
      const s = ensureJobSummary(rec.job_id);

      if (isUsageLine) {
        usageLineCount += 1;
        s.usage_lines += 1;
        if (
          rec.discrepancy === null ||
          rec.discrepancy === DiscrepancyType.COST_VARIANCE ||
          rec.discrepancy === DiscrepancyType.PRICE_VARIANCE ||
          rec.discrepancy === DiscrepancyType.MARGIN_ALERT
        ) {
          matchedLines += 1;
          s.matched += 1;
        }
      }

      if (rec.flags.includes(DiscrepancyType.MISSED_BILLABLE)) {
        missedBillables += 1;
        s.missed += 1;
      }
      if (rec.flags.includes(DiscrepancyType.UNDER_BILLED)) {
        underBilled += 1;
        s.missed += 1;
      }
      if (rec.flags.includes(DiscrepancyType.OVER_BILLED)) overBilled += 1;
      if (rec.flags.includes(DiscrepancyType.COST_VARIANCE)) costVariances += 1;
      if (rec.flags.includes(DiscrepancyType.PRICE_VARIANCE)) priceVariances += 1;
      if (rec.flags.includes(DiscrepancyType.UNKNOWN_PART)) unknownParts += 1;
      if (rec.flags.includes(DiscrepancyType.ZERO_COST)) zeroCosts += 1;
      if (rec.flags.includes(DiscrepancyType.MARGIN_ALERT)) marginAlerts += 1;
      if (
        rec.flags.includes(DiscrepancyType.DUPLICATE_MOVEMENT) ||
        rec.flags.includes(DiscrepancyType.DUPLICATE_INVOICE)
      ) {
        duplicatesDetected += 1;
      }
      if (rec.flags.includes(DiscrepancyType.CURRENCY_MISMATCH)) currencyMismatches += 1;

      if (rec.estimated_missed_revenue && rec.estimated_missed_revenue > 0) {
        const leak = dec(rec.estimated_missed_revenue);
        totalLeakage = totalLeakage.plus(leak);
        s.leakage = s.leakage.plus(leak);

        const res = resolutions[rec.record_key];
        if (res && res.status === "recovered") {
          recoveredRevenue = recoveredRevenue.plus(
            res.recovered_amount > 0 ? dec(res.recovered_amount) : leak
          );
        }
      }
    }

    let totalRevenue = new Decimal(0);
    let totalCost = new Decimal(0);
    const summaryRecord: Record<string, JobSummary> = {};
    for (const [k, v] of summaryMap.entries()) {
      const rev = roundDec(v.revenue, 2, mode);
      const cost = roundDec(v.cost, 2, mode);
      const gp = roundDec(rev.minus(cost), 2, mode);
      const mPct = rev.gt(0) ? roundNum(gp.div(rev).times(100), 2, mode) : null;
      totalRevenue = totalRevenue.plus(rev);
      totalCost = totalCost.plus(cost);

      summaryRecord[k] = {
        job_id: v.job_id,
        customer_name: v.customer_name,
        site: v.site,
        status: v.status,
        usage_lines: v.usage_lines,
        matched: v.matched,
        missed: v.missed,
        revenue: rev.toNumber(),
        cost: cost.toNumber(),
        gross_profit: gp.toNumber(),
        margin_pct: mPct,
        leakage: roundNum(v.leakage, 2, mode),
        invoice_ids: Array.from(v.invoice_ids),
      };
    }

    const totalGP = roundDec(totalRevenue.minus(totalCost), 2, mode);
    const grossMarginPct = totalRevenue.gt(0)
      ? roundNum(totalGP.div(totalRevenue).times(100), 2, mode)
      : 0;
    const accuracyPct = usageLineCount > 0
      ? roundNum(new Decimal(matchedLines).div(usageLineCount).times(100), 2, mode)
      : 100;
    const finalLeakage = roundDec(totalLeakage, 2, mode);
    const finalRecovered = roundDec(Decimal.min(recoveredRevenue, finalLeakage), 2, mode);
    const pendingRecovery = roundDec(Decimal.max(finalLeakage.minus(finalRecovered), 0), 2, mode);

    const uniqueJobs = new Set(validMovements.map((m) => m.job_id));

    return {
      run_id: randomUUID().slice(0, 8),
      run_at: new Date().toISOString(),
      config: this.config,
      jobs_processed: uniqueJobs.size,
      total_usage_lines: usageLineCount,
      total_records: enriched.length,
      matched_lines: matchedLines,
      missed_billables: missedBillables,
      over_billed: overBilled,
      under_billed: underBilled,
      cost_variances: costVariances,
      price_variances: priceVariances,
      unknown_parts: unknownParts,
      zero_costs: zeroCosts,
      margin_alerts: marginAlerts,
      duplicates_detected: duplicatesDetected,
      currency_mismatches: currencyMismatches,
      total_revenue: totalRevenue.toNumber(),
      total_cost: totalCost.toNumber(),
      total_gross_profit: totalGP.toNumber(),
      gross_margin_pct: grossMarginPct,
      reconciliation_accuracy_pct: accuracyPct,
      total_estimated_leakage: finalLeakage.toNumber(),
      recovered_revenue: finalRecovered.toNumber(),
      pending_recovery: pendingRecovery.toNumber(),
      enriched_records: enriched,
      summary_by_job: summaryRecord,
    };
  }
}

export function formatReport(result: ReconciliationResult): string {
  const mode = result.config.rounding_mode;
  const currency = result.config.currency;
  const rule = "=".repeat(76);
  const dash = "-".repeat(76);
  const lines: string[] = [
    rule,
    "  MARGINGUARD — PARTS & COST RECONCILER",
    "  Cloud Dynasty  ·  Beyond Boundaries. Beyond Time.",
    rule,
    `  Run ID          : ${result.run_id}`,
    `  Run At (UTC)    : ${result.run_at}`,
    `  Base Currency   : ${currency} (Rounding: ${mode})`,
    `  Jobs Processed  : ${result.jobs_processed}`,
    `  Usage Lines     : ${result.total_usage_lines}`,
    `  Matched         : ${result.matched_lines} (${formatFixed(result.reconciliation_accuracy_pct, 2, mode)}%)`,
    `  Missed Billables: ${result.missed_billables}`,
    `  Under-Billed    : ${result.under_billed}`,
    `  Over-Billed     : ${result.over_billed}`,
    `  Cost Variances  : ${result.cost_variances}`,
    `  Unknown Parts   : ${result.unknown_parts}`,
    `  Duplicates Found: ${result.duplicates_detected}`,
    `  Total Revenue   : ${formatMoney(result.total_revenue, currency, mode)}`,
    `  Total Cost      : ${formatMoney(result.total_cost, currency, mode)}`,
    `  Gross Profit    : ${formatMoney(result.total_gross_profit, currency, mode)} (${formatFixed(result.gross_margin_pct, 2, mode)}%)`,
    `  Est. Leakage    : ${formatMoney(result.total_estimated_leakage, currency, mode)}`,
    `  Recovered       : ${formatMoney(result.recovered_revenue, currency, mode)}`,
    `  Pending Recovery: ${formatMoney(result.pending_recovery, currency, mode)}`,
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
      rec.effective_unit_cost !== null
        ? formatFixed(rec.effective_unit_cost, 2, mode)
        : "—";
    const missed =
      rec.estimated_missed_revenue !== null && rec.estimated_missed_revenue > 0
        ? formatFixed(rec.estimated_missed_revenue, 2, mode)
        : "0";
    lines.push(
      `  [${label}] [${rec.priority.toUpperCase().padEnd(8, " ")}] Job ${rec.job_id} | Part ${rec.part_number} | Used ${fmtQty(rec.quantity_used)} | Inv ${invQty} | Eff ${effCost} | Missed $${missed}`
    );
    if (rec.notes) {
      lines.push(`      → ${rec.notes}`);
    }
  }

  lines.push(rule);
  return lines.join("\n");
}

export interface RecordFilterOptions {
  job_id?: string;
  priority?: string;
  flag?: string;
  discrepancy_only?: boolean;
}

export function filterRecords(
  records: ReconciliationResult["enriched_records"],
  filters?: RecordFilterOptions
) {
  if (!filters) return records;
  const jobFilter = filters.job_id?.trim().toUpperCase();
  const priorityFilter = filters.priority?.trim().toLowerCase();
  const flagFilter = filters.flag?.trim().toLowerCase();
  return records.filter((r) => {
    if (jobFilter && r.job_id.toUpperCase() !== jobFilter) return false;
    if (priorityFilter && r.priority.toLowerCase() !== priorityFilter) return false;
    if (flagFilter && !r.flags.some((f) => f.toLowerCase() === flagFilter)) return false;
    if (filters.discrepancy_only && r.discrepancy === null) return false;
    return true;
  });
}

export function toReportPayload(result: ReconciliationResult, filters?: RecordFilterOptions) {
  const mode = result.config.rounding_mode;
  const numStr = (v: number | null): string | null =>
    v === null ? null : formatFixed(v, 2, mode);
  const filtered = filterRecords(result.enriched_records, filters);

  return {
    run_id: result.run_id,
    run_at: result.run_at,
    config: result.config,
    filters: filters ?? null,
    summary: {
      jobs_processed: result.jobs_processed,
      total_usage_lines: result.total_usage_lines,
      total_records: result.total_records,
      matched_lines: result.matched_lines,
      missed_billables: result.missed_billables,
      under_billed: result.under_billed,
      over_billed: result.over_billed,
      cost_variances: result.cost_variances,
      price_variances: result.price_variances,
      unknown_parts: result.unknown_parts,
      zero_costs: result.zero_costs,
      margin_alerts: result.margin_alerts,
      duplicates_detected: result.duplicates_detected,
      currency_mismatches: result.currency_mismatches,
      total_revenue: result.total_revenue,
      total_cost: result.total_cost,
      total_gross_profit: result.total_gross_profit,
      gross_margin_pct: result.gross_margin_pct,
      reconciliation_accuracy_pct: result.reconciliation_accuracy_pct,
      total_estimated_leakage: result.total_estimated_leakage,
      recovered_revenue: result.recovered_revenue,
      pending_recovery: result.pending_recovery,
    },
    summary_by_job: result.summary_by_job,
    records: filtered.map((r) => ({
      record_key: r.record_key,
      movement_id: r.movement_id,
      job_id: r.job_id,
      part_number: r.part_number,
      quantity_used: fmtQty(r.quantity_used),
      catalog_unit_cost: numStr(r.catalog_unit_cost),
      po_unit_cost: numStr(r.po_unit_cost),
      effective_unit_cost: numStr(r.effective_unit_cost),
      cost_source: r.cost_source,
      invoice_id: r.invoice_id,
      invoice_ids: r.invoice_ids,
      invoice_qty: r.invoice_qty !== null ? fmtQty(r.invoice_qty) : null,
      invoice_unit_price: numStr(r.invoice_unit_price),
      invoice_unit_cost: numStr(r.invoice_unit_cost),
      discrepancy: r.discrepancy,
      flags: r.flags,
      priority: r.priority,
      margin_pct: numStr(r.margin_pct),
      gross_profit: numStr(r.gross_profit),
      estimated_missed_revenue: numStr(r.estimated_missed_revenue),
      notes: r.notes,
      explanation: r.explanation,
      calculation_trace: r.calculation_trace,
    })),
  };
}

export function recordsToCsv(result: ReconciliationResult, filters?: RecordFilterOptions): string {
  const esc = (v: unknown) => {
    let s = String(v ?? "");
    // Guard against spreadsheet formula injection for untrusted text fields
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const headers = [
    "record_key",
    "priority",
    "discrepancy",
    "flags",
    "job_id",
    "part_number",
    "movement_id",
    "quantity_used",
    "invoice_qty",
    "catalog_unit_cost",
    "po_unit_cost",
    "effective_unit_cost",
    "cost_source",
    "invoice_unit_price",
    "invoice_unit_cost",
    "margin_pct",
    "gross_profit",
    "estimated_missed_revenue",
    "notes",
  ];
  const filtered = filterRecords(result.enriched_records, filters);
  const rows = filtered.map((r) =>
    [
      r.record_key,
      r.priority,
      r.discrepancy ?? "matched",
      r.flags.join("|"),
      r.job_id,
      r.part_number,
      r.movement_id,
      r.quantity_used,
      r.invoice_qty ?? "",
      r.catalog_unit_cost ?? "",
      r.po_unit_cost ?? "",
      r.effective_unit_cost ?? "",
      r.cost_source,
      r.invoice_unit_price ?? "",
      r.invoice_unit_cost ?? "",
      r.margin_pct ?? "",
      r.gross_profit ?? "",
      r.estimated_missed_revenue ?? "",
      r.notes ?? "",
    ]
      .map(esc)
      .join(",")
  );
  return [headers.join(","), ...rows].join("\n");
}
