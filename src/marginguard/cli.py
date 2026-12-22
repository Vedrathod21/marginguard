"""
CLI entrypoint for MarginGuard demo & batch runs.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .engine import Reconciler, format_report
from .sample_data import build_sample


def run_demo(output_dir: Path) -> int:
    catalog, po_lines, jobs, movements, invoices = build_sample()
    reconciler = Reconciler(catalog=catalog, po_lines=po_lines)
    result = reconciler.reconcile(jobs=jobs, movements=movements, invoices=invoices)

    output_dir.mkdir(parents=True, exist_ok=True)
    report_txt = format_report(result)
    (output_dir / "reconciliation_report.txt").write_text(report_txt, encoding="utf-8")

    # JSON export of enriched records
    payload = {
        "run_id": result.run_id,
        "run_at": result.run_at.isoformat() + "Z",
        "summary": {
            "jobs_processed": result.jobs_processed,
            "total_usage_lines": result.total_usage_lines,
            "matched_lines": result.matched_lines,
            "missed_billables": result.missed_billables,
            "under_billed": result.under_billed,
            "over_billed": result.over_billed,
            "cost_variances": result.cost_variances,
            "total_estimated_leakage": float(result.total_estimated_leakage),
        },
        "summary_by_job": result.summary_by_job,
        "records": [r.model_dump(mode="json") for r in result.enriched_records],
    }
    (output_dir / "reconciliation_result.json").write_text(
        json.dumps(payload, indent=2, default=str), encoding="utf-8"
    )

    print(report_txt)
    print(f"\nReports written to: {output_dir.resolve()}")
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(
        prog="marginguard",
        description="MarginGuard Parts & Cost Reconciler — Cloud Dynasty",
    )
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Run built-in sample dataset and write reports",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=Path("reports"),
        help="Output directory for reports (default: ./reports)",
    )
    args = parser.parse_args(argv)

    if args.demo:
        return run_demo(args.out)

    parser.print_help()
    return 1


if __name__ == "__main__":
    sys.exit(main())