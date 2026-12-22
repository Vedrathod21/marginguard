# MarginGuard — Parts & Cost Reconciler

**Cloud Dynasty** · Beyond Boundaries. Beyond Time.

Automated parts-to-invoice reconciliation and item cost enrichment that connects truck stock, purchase orders, and catalog costs to completed jobs — stopping missed billables and margin leakage.

## Problem

Field service and fleet maintenance teams routinely lose revenue when:

- Parts issued from truck/van stock never appear on the final invoice
- Quantities on invoices diverge from actual usage
- Item costs are missing or stale, so true job margin is invisible
- Manual cross-checking of POs, catalogs, stock movements and invoices is slow and error-prone

## Solution

MarginGuard:

1. **Ingests** catalog, PO lines, truck-stock movements and invoices
2. **Enriches** every usage line with effective unit cost (PO preferred, else catalog)
3. **Reconciles** usage ↔ invoice line items by job + part number
4. **Flags** missed billables, under/over billing, cost variance and low-margin alerts
5. **Estimates** revenue leakage so finance can recover billables before period close

## Quick Start

```bash
# from project root
pip install -e ".[dev]"
pytest -q
python -m marginguard.cli --demo --out reports
```

## Sample Scenarios Covered

| Job       | Scenario                                      |
|-----------|-----------------------------------------------|
| JOB-1001  | SPARK-IR used but omitted from invoice        |
| JOB-1002  | BELT under-billed (2 used / 1 invoiced); cost variance on AIR-CABIN |
| JOB-1003  | HOSE-RAD + WPR-22 completely missing          |
| JOB-1004  | BULB over-billed; FIL matched with PO cost    |

## Brand

Designed under **Cloud Dynasty** architecture — Eternal · Celestial · Sovereign · Intelligent.

Colour tokens, typography and motion language follow the Cloud Dynasty design constitution.

## License

Proprietary — Cloud Dynasty / Infinity Dynasty delivery.