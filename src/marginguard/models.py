"""
Domain models for MarginGuard Parts & Cost Reconciler.
Cloud Dynasty — Eternal · Celestial · Sovereign · Intelligent
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import List, Optional
from pydantic import BaseModel, Field, field_validator


class DiscrepancyType(str, Enum):
    MISSED_BILLABLE = "missed_billable"          # Part used on job but not on invoice
    OVER_BILLED = "over_billed"                  # Invoice qty > usage qty
    UNDER_BILLED = "under_billed"                # Invoice qty < usage qty
    COST_VARIANCE = "cost_variance"              # Catalog/PO cost differs from invoice cost
    UNKNOWN_PART = "unknown_part"                # Part on invoice not in catalog/usage
    ZERO_COST = "zero_cost"                      # Cost missing or zero
    MARGIN_ALERT = "margin_alert"                # Margin below threshold


class JobStatus(str, Enum):
    OPEN = "open"
    COMPLETED = "completed"
    INVOICED = "invoiced"
    CLOSED = "closed"


class CatalogItem(BaseModel):
    part_number: str
    description: str
    unit_cost: Decimal = Field(ge=0)
    unit_price: Optional[Decimal] = None
    category: Optional[str] = None
    uom: str = "EA"

    @field_validator("unit_cost", "unit_price", mode="before")
    @classmethod
    def to_decimal(cls, v):
        if v is None:
            return v
        return Decimal(str(v))


class PurchaseOrderLine(BaseModel):
    po_number: str
    part_number: str
    quantity: Decimal
    unit_cost: Decimal
    received_date: Optional[date] = None
    supplier: Optional[str] = None

    @field_validator("quantity", "unit_cost", mode="before")
    @classmethod
    def to_decimal(cls, v):
        return Decimal(str(v))


class TruckStockMovement(BaseModel):
    """Parts issued from truck / van stock to a job."""
    movement_id: str
    job_id: str
    part_number: str
    quantity: Decimal
    issued_at: datetime
    technician: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("quantity", mode="before")
    @classmethod
    def to_decimal(cls, v):
        return Decimal(str(v))


class Job(BaseModel):
    job_id: str
    customer_name: str
    status: JobStatus
    completed_at: Optional[datetime] = None
    invoice_id: Optional[str] = None
    site: Optional[str] = None


class InvoiceLine(BaseModel):
    invoice_id: str
    line_id: str
    part_number: Optional[str] = None
    description: str
    quantity: Decimal
    unit_price: Decimal
    unit_cost: Optional[Decimal] = None  # often missing → enrichment target
    is_part: bool = True

    @field_validator("quantity", "unit_price", "unit_cost", mode="before")
    @classmethod
    def to_decimal(cls, v):
        if v is None:
            return v
        return Decimal(str(v))


class Invoice(BaseModel):
    invoice_id: str
    job_id: str
    invoice_date: date
    customer_name: str
    lines: List[InvoiceLine] = Field(default_factory=list)
    total: Optional[Decimal] = None


class EnrichedUsage(BaseModel):
    """Usage record enriched with cost and linked invoice state."""
    movement_id: str
    job_id: str
    part_number: str
    quantity_used: Decimal
    catalog_unit_cost: Optional[Decimal] = None
    po_unit_cost: Optional[Decimal] = None
    effective_unit_cost: Optional[Decimal] = None
    invoice_id: Optional[str] = None
    invoice_qty: Optional[Decimal] = None
    invoice_unit_price: Optional[Decimal] = None
    invoice_unit_cost: Optional[Decimal] = None
    discrepancy: Optional[DiscrepancyType] = None
    margin_pct: Optional[Decimal] = None
    estimated_missed_revenue: Optional[Decimal] = None
    notes: Optional[str] = None


class ReconciliationResult(BaseModel):
    run_id: str
    run_at: datetime
    jobs_processed: int
    total_usage_lines: int
    matched_lines: int
    missed_billables: int
    over_billed: int
    under_billed: int
    cost_variances: int
    total_estimated_leakage: Decimal
    enriched_records: List[EnrichedUsage]
    summary_by_job: dict = Field(default_factory=dict)