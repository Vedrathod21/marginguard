"""
Deterministic sample dataset for demo & tests.
Simulates truck stock issues, POs, catalog, jobs and invoices
with intentional gaps (missed billables, cost variance, under-bill).
"""

from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import List, Tuple

from .models import (
    CatalogItem,
    Invoice,
    InvoiceLine,
    Job,
    JobStatus,
    PurchaseOrderLine,
    TruckStockMovement,
)


def build_sample() -> Tuple[
    List[CatalogItem],
    List[PurchaseOrderLine],
    List[Job],
    List[TruckStockMovement],
    List[Invoice],
]:
    catalog = [
        CatalogItem(part_number="FIL-2040", description="Oil Filter 2040", unit_cost=Decimal("12.50"), unit_price=Decimal("24.00"), category="Filters"),
        CatalogItem(part_number="BRK-PAD-F", description="Front Brake Pads", unit_cost=Decimal("45.00"), unit_price=Decimal("89.00"), category="Brakes"),
        CatalogItem(part_number="BELT-6PK", description="Serpentine Belt 6PK", unit_cost=Decimal("18.75"), unit_price=Decimal("39.50"), category="Belts"),
        CatalogItem(part_number="SPARK-IR", description="Iridium Spark Plug", unit_cost=Decimal("8.20"), unit_price=Decimal("16.50"), category="Ignition"),
        CatalogItem(part_number="AIR-CABIN", description="Cabin Air Filter", unit_cost=Decimal("9.40"), unit_price=Decimal("22.00"), category="Filters"),
        CatalogItem(part_number="HOSE-RAD", description="Radiator Hose Upper", unit_cost=Decimal("14.00"), unit_price=Decimal("32.00"), category="Cooling"),
        CatalogItem(part_number="WPR-22", description="Wiper Blade 22in", unit_cost=Decimal("6.50"), unit_price=Decimal("14.99"), category="Wipers"),
        CatalogItem(part_number="BULB-H11", description="Headlight Bulb H11", unit_cost=Decimal("11.00"), unit_price=Decimal("24.50"), category="Lighting"),
    ]

    po_lines = [
        PurchaseOrderLine(po_number="PO-8801", part_number="FIL-2040", quantity=Decimal("50"), unit_cost=Decimal("11.80"), received_date=date(2025, 11, 2), supplier="AutoParts Co"),
        PurchaseOrderLine(po_number="PO-8801", part_number="BRK-PAD-F", quantity=Decimal("20"), unit_cost=Decimal("42.50"), received_date=date(2025, 11, 2), supplier="AutoParts Co"),
        PurchaseOrderLine(po_number="PO-8810", part_number="BELT-6PK", quantity=Decimal("30"), unit_cost=Decimal("17.90"), received_date=date(2025, 11, 15), supplier="DriveLine Inc"),
        PurchaseOrderLine(po_number="PO-8812", part_number="SPARK-IR", quantity=Decimal("100"), unit_cost=Decimal("7.95"), received_date=date(2025, 11, 18), supplier="Ignite Supply"),
    ]

    base = datetime(2025, 12, 1, 8, 0, 0)
    jobs = [
        Job(job_id="JOB-1001", customer_name="Northside Fleet", status=JobStatus.INVOICED, completed_at=base + timedelta(days=1), invoice_id="INV-5001", site="Depot A"),
        Job(job_id="JOB-1002", customer_name="City Transit", status=JobStatus.INVOICED, completed_at=base + timedelta(days=2), invoice_id="INV-5002", site="Yard B"),
        Job(job_id="JOB-1003", customer_name="Green Logistics", status=JobStatus.COMPLETED, completed_at=base + timedelta(days=3), invoice_id="INV-5003", site="Hub C"),
        Job(job_id="JOB-1004", customer_name="Metro Services", status=JobStatus.INVOICED, completed_at=base + timedelta(days=4), invoice_id="INV-5004", site="Depot A"),
    ]

    # Intentional scenarios:
    # JOB-1001: full match on FIL + BRK; SPARK used but missing from invoice → missed billable
    # JOB-1002: under-billed BELT (used 2, invoiced 1); cost variance on AIR-CABIN
    # JOB-1003: HOSE + WPR fully missing from invoice
    # JOB-1004: perfect match + over-billed BULB (invoiced extra)
    movements = [
        TruckStockMovement(movement_id="M-001", job_id="JOB-1001", part_number="FIL-2040", quantity=Decimal("2"), issued_at=base, technician="T. Reyes"),
        TruckStockMovement(movement_id="M-002", job_id="JOB-1001", part_number="BRK-PAD-F", quantity=Decimal("1"), issued_at=base + timedelta(hours=1), technician="T. Reyes"),
        TruckStockMovement(movement_id="M-003", job_id="JOB-1001", part_number="SPARK-IR", quantity=Decimal("4"), issued_at=base + timedelta(hours=2), technician="T. Reyes"),
        TruckStockMovement(movement_id="M-004", job_id="JOB-1002", part_number="BELT-6PK", quantity=Decimal("2"), issued_at=base + timedelta(days=1), technician="A. Khan"),
        TruckStockMovement(movement_id="M-005", job_id="JOB-1002", part_number="AIR-CABIN", quantity=Decimal("1"), issued_at=base + timedelta(days=1, hours=1), technician="A. Khan"),
        TruckStockMovement(movement_id="M-006", job_id="JOB-1003", part_number="HOSE-RAD", quantity=Decimal("1"), issued_at=base + timedelta(days=2), technician="J. Park"),
        TruckStockMovement(movement_id="M-007", job_id="JOB-1003", part_number="WPR-22", quantity=Decimal("2"), issued_at=base + timedelta(days=2, hours=1), technician="J. Park"),
        TruckStockMovement(movement_id="M-008", job_id="JOB-1004", part_number="BULB-H11", quantity=Decimal("1"), issued_at=base + timedelta(days=3), technician="T. Reyes"),
        TruckStockMovement(movement_id="M-009", job_id="JOB-1004", part_number="FIL-2040", quantity=Decimal("1"), issued_at=base + timedelta(days=3, hours=1), technician="T. Reyes"),
    ]

    invoices = [
        Invoice(
            invoice_id="INV-5001",
            job_id="JOB-1001",
            invoice_date=date(2025, 12, 2),
            customer_name="Northside Fleet",
            lines=[
                InvoiceLine(invoice_id="INV-5001", line_id="L1", part_number="FIL-2040", description="Oil Filter 2040", quantity=Decimal("2"), unit_price=Decimal("24.00"), unit_cost=Decimal("12.50")),
                InvoiceLine(invoice_id="INV-5001", line_id="L2", part_number="BRK-PAD-F", description="Front Brake Pads", quantity=Decimal("1"), unit_price=Decimal("89.00"), unit_cost=Decimal("45.00")),
                # SPARK-IR intentionally omitted → missed billable
            ],
        ),
        Invoice(
            invoice_id="INV-5002",
            job_id="JOB-1002",
            invoice_date=date(2025, 12, 3),
            customer_name="City Transit",
            lines=[
                InvoiceLine(invoice_id="INV-5002", line_id="L1", part_number="BELT-6PK", description="Serpentine Belt 6PK", quantity=Decimal("1"), unit_price=Decimal("39.50"), unit_cost=Decimal("18.75")),  # under-billed qty
                InvoiceLine(invoice_id="INV-5002", line_id="L2", part_number="AIR-CABIN", description="Cabin Air Filter", quantity=Decimal("1"), unit_price=Decimal("22.00"), unit_cost=Decimal("15.00")),  # cost variance vs catalog 9.40 / no PO
            ],
        ),
        Invoice(
            invoice_id="INV-5003",
            job_id="JOB-1003",
            invoice_date=date(2025, 12, 4),
            customer_name="Green Logistics",
            lines=[
                # labour only — parts HOSE + WPR completely missing
                InvoiceLine(invoice_id="INV-5003", line_id="L1", part_number=None, description="Diagnostic labour", quantity=Decimal("1.5"), unit_price=Decimal("120.00"), is_part=False),
            ],
        ),
        Invoice(
            invoice_id="INV-5004",
            job_id="JOB-1004",
            invoice_date=date(2025, 12, 5),
            customer_name="Metro Services",
            lines=[
                InvoiceLine(invoice_id="INV-5004", line_id="L1", part_number="BULB-H11", description="Headlight Bulb H11", quantity=Decimal("2"), unit_price=Decimal("24.50"), unit_cost=Decimal("11.00")),  # over-billed
                InvoiceLine(invoice_id="INV-5004", line_id="L2", part_number="FIL-2040", description="Oil Filter 2040", quantity=Decimal("1"), unit_price=Decimal("24.00"), unit_cost=Decimal("11.80")),
            ],
        ),
    ]

    return catalog, po_lines, jobs, movements, invoices