"""
Unit & integration tests for MarginGuard reconciliation engine.
"""

from decimal import Decimal

import pytest

from marginguard.engine import Reconciler, format_report
from marginguard.models import DiscrepancyType
from marginguard.sample_data import build_sample


@pytest.fixture
def sample():
    return build_sample()


@pytest.fixture
def result(sample):
    catalog, po_lines, jobs, movements, invoices = sample
    rec = Reconciler(catalog=catalog, po_lines=po_lines)
    return rec.reconcile(jobs=jobs, movements=movements, invoices=invoices)


def test_sample_produces_expected_counts(result):
    assert result.jobs_processed == 4
    assert result.total_usage_lines == 9  # unique job+part groups
    assert result.missed_billables >= 2   # SPARK on 1001, HOSE+WPR on 1003 (2 groups)
    assert result.under_billed >= 1       # BELT under
    assert result.over_billed >= 1        # BULB over
    assert result.total_estimated_leakage > 0


def test_missed_spark_plugs(result):
    spark = [r for r in result.enriched_records if r.part_number == "SPARK-IR"]
    assert len(spark) == 1
    assert spark[0].discrepancy == DiscrepancyType.MISSED_BILLABLE
    assert spark[0].quantity_used == Decimal("4")
    assert spark[0].estimated_missed_revenue is not None
    assert spark[0].estimated_missed_revenue == Decimal("66.00")  # 4 * 16.50


def test_under_billed_belt(result):
    belt = [r for r in result.enriched_records if r.part_number == "BELT-6PK"]
    assert len(belt) == 1
    assert belt[0].discrepancy == DiscrepancyType.UNDER_BILLED
    assert belt[0].quantity_used == Decimal("2")
    assert belt[0].invoice_qty == Decimal("1")
    assert belt[0].estimated_missed_revenue == Decimal("39.50")


def test_po_cost_preferred_over_catalog(result):
    # FIL-2040 has PO cost 11.80 vs catalog 12.50
    fil = [r for r in result.enriched_records if r.part_number == "FIL-2040" and r.job_id == "JOB-1001"]
    assert len(fil) == 1
    assert fil[0].catalog_unit_cost == Decimal("12.50")
    assert fil[0].po_unit_cost == Decimal("11.80")
    assert fil[0].effective_unit_cost == Decimal("11.80")


def test_cost_variance_flagged(result):
    air = [r for r in result.enriched_records if r.part_number == "AIR-CABIN"]
    assert len(air) == 1
    # invoice cost 15.00 vs effective (catalog 9.40, no PO) → variance
    assert air[0].discrepancy in (DiscrepancyType.COST_VARIANCE, DiscrepancyType.MARGIN_ALERT) or \
           "Cost variance" in (air[0].notes or "")


def test_full_miss_job_1003(result):
    job3 = [r for r in result.enriched_records if r.job_id == "JOB-1003"]
    assert len(job3) == 2
    assert all(r.discrepancy == DiscrepancyType.MISSED_BILLABLE for r in job3)
    leakage = sum((r.estimated_missed_revenue or 0) for r in job3)
    # HOSE 32 + WPR 2*14.99 = 29.98 → ~61.98
    assert leakage >= Decimal("60")


def test_over_billed_bulb(result):
    bulb = [r for r in result.enriched_records if r.part_number == "BULB-H11"]
    assert len(bulb) == 1
    assert bulb[0].discrepancy == DiscrepancyType.OVER_BILLED
    assert bulb[0].invoice_qty == Decimal("2")
    assert bulb[0].quantity_used == Decimal("1")


def test_report_contains_branding(result):
    text = format_report(result)
    assert "MARGINGUARD" in text
    assert "Cloud Dynasty" in text
    assert "MISSED_BILLABLE" in text or "missed_billable" in text.lower()


def test_matched_lines_positive(result):
    assert result.matched_lines >= 2