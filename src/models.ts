/**
 * Domain models for MarginGuard Parts & Cost Reconciler.
 * Cloud Dynasty — Eternal · Celestial · Sovereign · Intelligent
 */

export enum DiscrepancyType {
  MISSED_BILLABLE = "missed_billable", // Part used on job but not on invoice
  OVER_BILLED = "over_billed",         // Invoice qty > usage qty
  UNDER_BILLED = "under_billed",       // Invoice qty < usage qty
  COST_VARIANCE = "cost_variance",     // Catalog/PO cost differs from invoice cost
  UNKNOWN_PART = "unknown_part",       // Part on invoice not in catalog/usage
  ZERO_COST = "zero_cost",             // Cost missing or zero
  MARGIN_ALERT = "margin_alert",       // Margin below threshold
}

export enum JobStatus {
  OPEN = "open",
  COMPLETED = "completed",
  INVOICED = "invoiced",
  CLOSED = "closed",
}

export interface CatalogItem {
  part_number: string;
  description: string;
  unit_cost: number;
  unit_price?: number | null;
  category?: string | null;
  uom?: string;
}

export interface PurchaseOrderLine {
  po_number: string;
  part_number: string;
  quantity: number;
  unit_cost: number;
  received_date?: string | null;
  supplier?: string | null;
}

export interface TruckStockMovement {
  movement_id: string;
  job_id: string;
  part_number: string;
  quantity: number;
  issued_at: string;
  technician?: string | null;
  notes?: string | null;
}

export interface Job {
  job_id: string;
  customer_name: string;
  status: JobStatus;
  completed_at?: string | null;
  invoice_id?: string | null;
  site?: string | null;
}

export interface InvoiceLine {
  invoice_id: string;
  line_id: string;
  part_number?: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  unit_cost?: number | null; // often missing -> enrichment target
  is_part?: boolean;
}

export interface Invoice {
  invoice_id: string;
  job_id: string;
  invoice_date: string;
  customer_name: string;
  lines: InvoiceLine[];
  total?: number | null;
}

export interface EnrichedUsage {
  movement_id: string;
  job_id: string;
  part_number: string;
  quantity_used: number;
  catalog_unit_cost: number | null;
  po_unit_cost: number | null;
  effective_unit_cost: number | null;
  invoice_id: string | null;
  invoice_qty: number | null;
  invoice_unit_price: number | null;
  invoice_unit_cost: number | null;
  discrepancy: DiscrepancyType | null;
  margin_pct: number | null;
  estimated_missed_revenue: number | null;
  notes: string | null;
}

export interface JobSummary {
  usage_lines: number;
  missed: number;
  leakage: number;
  matched: number;
}

export interface ReconciliationResult {
  run_id: string;
  run_at: string;
  jobs_processed: number;
  total_usage_lines: number;
  matched_lines: number;
  missed_billables: number;
  over_billed: number;
  under_billed: number;
  cost_variances: number;
  unknown_parts: number;
  total_estimated_leakage: number;
  enriched_records: EnrichedUsage[];
  summary_by_job: Record<string, JobSummary>;
}

export interface ReconciliationInput {
  catalog: CatalogItem[];
  po_lines: PurchaseOrderLine[];
  jobs: Job[];
  movements: TruckStockMovement[];
  invoices: Invoice[];
  margin_threshold_pct?: number;
  price_fallback_markup?: number;
}
