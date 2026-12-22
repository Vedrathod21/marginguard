"""
Core reconciliation + cost enrichment engine.
MarginGuard | Cloud Dynasty
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Dict, List, Optional, Tuple
from uuid import uuid4

from .models import (
    CatalogItem,
    DiscrepancyType,
    EnrichedUsage,
    Invoice,
    InvoiceLine,
    Job,
    PurchaseOrderLine,
    ReconciliationResult,
    TruckStockMovement,
)


def _d(v) -> Decimal:
    if v is None:
        return Decimal("0")
    return Decimal(str(v))


def _round(v: Decimal, places: int = 2) -> Decimal:
    return v.quantize(Decimal(10) ** -places, rounding=ROUND_HALF_UP)


class CostResolver:
    """Resolve effective unit cost: prefer recent PO cost, else catalog."""

    def __init__(
        self,
        catalog: Dict[str, CatalogItem],
        po_lines: List[PurchaseOrderLine],
    ):
        self.catalog = catalog
        # latest PO cost per part (by received_date if present, else order of list)
        self.po_cost: Dict[str, Decimal] = {}
        for line in po_lines:
            self.po_cost[line.part_number] = line.unit_cost

    def resolve(self, part_number: str) -> Tuple[Optional[Decimal], Optional[Decimal], Optional[Decimal]]:
        """Returns (catalog_cost, po_cost, effective_cost)."""
        cat = self.catalog.get(part_number)
        cat_cost = cat.unit_cost if cat else None
        po_cost = self.po_cost.get(part_number)
        effective = po_cost if po_cost is not None else cat_cost
        return cat_cost, po_cost, effective


class Reconciler:
    """
    Matches truck-stock / job usage → invoice lines,
    enriches costs, flags missed billables and margin issues.
    """

    def __init__(
        self,
        catalog: List[CatalogItem],
        po_lines: List[PurchaseOrderLine],
        margin_threshold_pct: Decimal = Decimal("20"),
        price_fallback_markup: Decimal = Decimal("1.35"),
    ):
        self.catalog_map = {c.part_number: c for c in catalog}
        self.cost_resolver = CostResolver(self.catalog_map, po_lines)
        self.margin_threshold = margin_threshold_pct
        self.price_fallback_markup = price_fallback_markup

    def _index_invoices(self, invoices: List[Invoice]) -> Dict[str, Invoice]:
        return {inv.invoice_id: inv for inv in invoices}

    def _usage_by_job_part(
        self, movements: List[TruckStockMovement]
    ) -> Dict[Tuple[str, str], List[TruckStockMovement]]:
        idx: Dict[Tuple[str, str], List[TruckStockMovement]] = defaultdict(list)
        for m in movements:
            idx[(m.job_id, m.part_number)].append(m)
        return idx

    def _invoice_qty_for_part(self, inv: Invoice, part_number: str) -> Tuple[Decimal, Optional[Decimal], Optional[Decimal]]:
        """Sum qty, first unit_price, first unit_cost for part on invoice."""
        qty = Decimal("0")
        price = None
        cost = None
        for line in inv.lines:
            if line.part_number and line.part_number == part_number and line.is_part:
                qty += line.quantity
                if price is None:
                    price = line.unit_price
                if cost is None and line.unit_cost is not None:
                    cost = line.unit_cost
        return qty, price, cost

    def reconcile(
        self,
        jobs: List[Job],
        movements: List[TruckStockMovement],
        invoices: List[Invoice],
    ) -> ReconciliationResult:
        inv_by_id = self._index_invoices(invoices)
        # also map job → invoice
        job_to_inv: Dict[str, Invoice] = {}
        for inv in invoices:
            job_to_inv[inv.job_id] = inv

        usage_idx = self._usage_by_job_part(movements)
        enriched: List[EnrichedUsage] = []
        counters = defaultdict(int)
        total_leakage = Decimal("0")
        summary_by_job: Dict[str, dict] = defaultdict(
            lambda: {
                "usage_lines": 0,
                "missed": 0,
                "leakage": Decimal("0"),
                "matched": 0,
            }
        )

        # Process every usage group (job + part)
        for (job_id, part_number), movs in usage_idx.items():
            qty_used = sum((m.quantity for m in movs), Decimal("0"))
            primary = movs[0]
            cat_cost, po_cost, effective_cost = self.cost_resolver.resolve(part_number)

            inv = job_to_inv.get(job_id)
            inv_id = inv.invoice_id if inv else None
            inv_qty, inv_price, inv_cost = (
                self._invoice_qty_for_part(inv, part_number) if inv else (Decimal("0"), None, None)
            )

            discrepancy: Optional[DiscrepancyType] = None
            missed_rev = Decimal("0")
            margin_pct: Optional[Decimal] = None
            notes_parts: List[str] = []

            if inv is None or inv_qty == 0:
                discrepancy = DiscrepancyType.MISSED_BILLABLE
                counters["missed_billables"] += 1
                # estimate revenue using catalog price or cost * markup
                cat = self.catalog_map.get(part_number)
                if cat and cat.unit_price is not None:
                    unit_sell = cat.unit_price
                elif effective_cost is not None:
                    unit_sell = _round(effective_cost * self.price_fallback_markup)
                else:
                    unit_sell = Decimal("0")
                missed_rev = _round(qty_used * unit_sell)
                total_leakage += missed_rev
                notes_parts.append(f"Part used ({qty_used}) but not present on invoice.")
            elif inv_qty < qty_used:
                discrepancy = DiscrepancyType.UNDER_BILLED
                counters["under_billed"] += 1
                delta = qty_used - inv_qty
                unit_sell = inv_price or (
                    self.catalog_map[part_number].unit_price
                    if part_number in self.catalog_map and self.catalog_map[part_number].unit_price
                    else (effective_cost * self.price_fallback_markup if effective_cost else Decimal("0"))
                )
                missed_rev = _round(delta * unit_sell)
                total_leakage += missed_rev
                notes_parts.append(f"Under-billed: used {qty_used}, invoiced {inv_qty}.")
            elif inv_qty > qty_used:
                discrepancy = DiscrepancyType.OVER_BILLED
                counters["over_billed"] += 1
                notes_parts.append(f"Over-billed: used {qty_used}, invoiced {inv_qty}.")
            else:
                counters["matched"] += 1

            # Cost variance / enrichment
            if effective_cost is not None and inv_cost is not None:
                if abs(effective_cost - inv_cost) > Decimal("0.01"):
                    if discrepancy is None:
                        discrepancy = DiscrepancyType.COST_VARIANCE
                    counters["cost_variances"] += 1
                    notes_parts.append(
                        f"Cost variance: effective {effective_cost} vs invoice {inv_cost}."
                    )
            elif effective_cost is None or effective_cost == 0:
                if discrepancy is None:
                    discrepancy = DiscrepancyType.ZERO_COST
                notes_parts.append("No reliable cost found in catalog or PO.")

            # Margin (if we have sell price and cost)
            sell = inv_price
            if sell is None and part_number in self.catalog_map:
                sell = self.catalog_map[part_number].unit_price
            cost_for_margin = inv_cost if inv_cost is not None else effective_cost
            if sell and cost_for_margin and sell > 0:
                margin_pct = _round(((sell - cost_for_margin) / sell) * 100)
                if margin_pct < self.margin_threshold and discrepancy is None:
                    discrepancy = DiscrepancyType.MARGIN_ALERT
                    notes_parts.append(f"Margin {margin_pct}% below threshold {self.margin_threshold}%.")

            rec = EnrichedUsage(
                movement_id=primary.movement_id,
                job_id=job_id,
                part_number=part_number,
                quantity_used=qty_used,
                catalog_unit_cost=cat_cost,
                po_unit_cost=po_cost,
                effective_unit_cost=effective_cost,
                invoice_id=inv_id,
                invoice_qty=inv_qty if inv else None,
                invoice_unit_price=inv_price,
                invoice_unit_cost=inv_cost,
                discrepancy=discrepancy,
                margin_pct=margin_pct,
                estimated_missed_revenue=missed_rev if missed_rev > 0 else None,
                notes="; ".join(notes_parts) if notes_parts else None,
            )
            enriched.append(rec)

            sj = summary_by_job[job_id]
            sj["usage_lines"] += 1
            if discrepancy == DiscrepancyType.MISSED_BILLABLE or discrepancy == DiscrepancyType.UNDER_BILLED:
                sj["missed"] += 1
                sj["leakage"] += missed_rev
            elif discrepancy is None or discrepancy == DiscrepancyType.COST_VARIANCE:
                sj["matched"] += 1

        # Also flag invoice lines that have no matching usage (optional, counted as over / unknown)
        for inv in invoices:
            used_parts = {pn for (jid, pn) in usage_idx if jid == inv.job_id}
            for line in inv.lines:
                if line.is_part and line.part_number and line.part_number not in used_parts:
                    # already covered by over_billed logic if qty mismatch; pure unknown
                    if line.part_number not in self.catalog_map:
                        counters["unknown"] = counters.get("unknown", 0) + 1

        result = ReconciliationResult(
            run_id=str(uuid4())[:8],
            run_at=datetime.now(timezone.utc),
            jobs_processed=len({m.job_id for m in movements}),
            total_usage_lines=len(enriched),
            matched_lines=counters["matched"],
            missed_billables=counters["missed_billables"],
            over_billed=counters["over_billed"],
            under_billed=counters["under_billed"],
            cost_variances=counters["cost_variances"],
            total_estimated_leakage=_round(total_leakage),
            enriched_records=enriched,
            summary_by_job={k: {**v, "leakage": float(v["leakage"])} for k, v in summary_by_job.items()},
        )
        return result


def format_report(result: ReconciliationResult) -> str:
    lines = [
        "=" * 72,
        "  MARGINGUARD — PARTS & COST RECONCILER",
        "  Cloud Dynasty  ·  Beyond Boundaries. Beyond Time.",
        "=" * 72,
        f"  Run ID          : {result.run_id}",
        f"  Run At (UTC)    : {result.run_at.isoformat()}Z",
        f"  Jobs Processed  : {result.jobs_processed}",
        f"  Usage Lines     : {result.total_usage_lines}",
        f"  Matched         : {result.matched_lines}",
        f"  Missed Billables: {result.missed_billables}",
        f"  Under-Billed    : {result.under_billed}",
        f"  Over-Billed     : {result.over_billed}",
        f"  Cost Variances  : {result.cost_variances}",
        f"  Est. Leakage    : ${result.total_estimated_leakage:,.2f}",
        "-" * 72,
        "  DISCREPANCY DETAIL",
        "-" * 72,
    ]
    for rec in sorted(
        result.enriched_records,
        key=lambda r: (r.discrepancy is None, r.job_id, r.part_number),
    ):
        if rec.discrepancy is None:
            continue
        lines.append(
            f"  [{rec.discrepancy.value.upper():18}] Job {rec.job_id} | "
            f"Part {rec.part_number} | Qty used {rec.quantity_used} | "
            f"Inv qty {rec.invoice_qty or 0} | "
            f"Eff cost {rec.effective_unit_cost or '—'} | "
            f"Missed ${rec.estimated_missed_revenue or 0}"
        )
        if rec.notes:
            lines.append(f"      → {rec.notes}")
    lines.append("=" * 72)
    return "\n".join(lines)