/**
 * Domain models for MarginGuard Enterprise Profit Protection Platform.
 * Preserves full backward compatibility with original MarginGuard v1 models
 * while adding multi-level reconciliation, financial intelligence, inventory,
 * procurement, invoicing, governance, and RBAC models.
 */

import type { RoundingModeName } from "./decimal.js";

export enum DiscrepancyType {
  MISSED_BILLABLE = "missed_billable",       // Part used on job but not on invoice
  OVER_BILLED = "over_billed",               // Invoice qty > usage qty
  UNDER_BILLED = "under_billed",             // Invoice qty < usage qty
  COST_VARIANCE = "cost_variance",           // Effective cost differs from invoice cost
  PRICE_VARIANCE = "price_variance",         // Invoice sell price differs from catalog price
  UNKNOWN_PART = "unknown_part",             // Part on invoice not in catalog or usage
  ZERO_COST = "zero_cost",                   // Cost missing or zero
  MARGIN_ALERT = "margin_alert",             // Margin below configured threshold
  DUPLICATE_MOVEMENT = "duplicate_movement", // Duplicate stock movement ignored in sum
  DUPLICATE_INVOICE = "duplicate_invoice",   // Duplicate invoice detected for same job
  CURRENCY_MISMATCH = "currency_mismatch",   // Invoice currency differs from base currency
}

export type DiscrepancyPriority = "critical" | "high" | "medium" | "low";

export type ResolutionStatus = "open" | "recovered" | "disputed" | "resolved";

export enum JobStatus {
  OPEN = "open",
  COMPLETED = "completed",
  INVOICED = "invoiced",
  CLOSED = "closed",
}

export type InvoiceStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "issued"
  | "partially_paid"
  | "paid"
  | "disputed"
  | "void";

export type POStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "partially_received"
  | "received"
  | "cancelled";

export type UserRole =
  | "super_admin"
  | "org_admin"
  | "finance_manager"
  | "accountant"
  | "inventory_manager"
  | "operations_manager"
  | "technician"
  | "auditor";

export interface CatalogItem {
  part_number: string;
  description: string;
  unit_cost: number;
  unit_price?: number | null;
  category?: string | null;
  uom?: string;
  min_stock?: number;
  max_stock?: number;
  reorder_level?: number;
  track_serial?: boolean;
  last_sold_days_ago?: number;
}

export interface Supplier {
  supplier_id: string;
  name: string;
  contact_email: string;
  lead_time_days: number;
  on_time_rate_pct: number;
  payment_terms: string;
  risk_level: "low" | "medium" | "high";
}

export interface PurchaseOrderLine {
  po_number: string;
  part_number: string;
  quantity: number;
  unit_cost: number;
  received_date?: string | null;
  received_qty?: number;
  supplier?: string | null;
  supplier_id?: string | null;
  currency?: string;
}

export interface PurchaseOrder {
  po_number: string;
  supplier_id: string;
  supplier_name: string;
  status: POStatus;
  order_date: string;
  expected_date?: string | null;
  received_date?: string | null;
  currency: string;
  supplier_invoice_ref?: string | null;
  notes?: string | null;
  lines: Array<{
    part_number: string;
    quantity: number;
    received_qty: number;
    unit_cost: number;
  }>;
}

export interface InventoryBalance {
  part_number: string;
  location: string; // e.g., "Central Warehouse", "Truck T-01"
  location_type: "warehouse" | "truck";
  quantity_on_hand: number;
  reserved_qty: number;
  batch_number?: string | null;
  last_movement_at: string;
}

export interface StockTransfer {
  transfer_id: string;
  part_number: string;
  from_location: string;
  to_location: string;
  quantity: number;
  reason: string;
  created_by: string;
  created_at: string;
}

export interface StockAdjustment {
  adjustment_id: string;
  part_number: string;
  location: string;
  delta_qty: number;
  reason: string;
  created_by: string;
  created_at: string;
}

export interface TruckStockMovement {
  movement_id: string;
  job_id: string;
  part_number: string;
  quantity: number;
  issued_at: string;
  technician?: string | null;
  location?: string | null;
  batch_number?: string | null;
  notes?: string | null;
}

export interface Customer {
  customer_id: string;
  name: string;
  account_tier: "enterprise" | "commercial" | "standard";
  site: string;
  payment_terms: string;
  contact_email: string;
}

export interface Job {
  job_id: string;
  customer_name: string;
  customer_id?: string | null;
  status: JobStatus;
  completed_at?: string | null;
  invoice_id?: string | null;
  site?: string | null;
  technician?: string | null;
  labour_cost?: number;
}

export interface InvoiceLine {
  invoice_id: string;
  line_id: string;
  part_number?: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  unit_cost?: number | null;
  discount_pct?: number;
  tax_rate_pct?: number;
  is_part?: boolean;
}

export interface CreditDebitNote {
  note_id: string;
  invoice_id: string;
  job_id: string;
  type: "credit" | "debit";
  amount: number;
  reason: string;
  created_by: string;
  created_at: string;
}

export interface Invoice {
  invoice_id: string;
  job_id: string;
  invoice_date: string;
  customer_name: string;
  status?: InvoiceStatus;
  currency?: string;
  tax_rate_pct?: number;
  discount_amount?: number;
  po_number?: string | null;
  lines: InvoiceLine[];
  total?: number | null;
  notes?: string | null;
}

export interface CalculationTrace {
  cost_source: "po_by_date" | "catalog" | "invoice" | "missing";
  cost_ref: string | null;
  sell_source: "invoice_price" | "catalog_price" | "cost_markup" | "none";
  matched_via: "exact" | "normalized" | "fuzzy" | "unmatched";
  matched_invoice_lines: string[];
  formula: string;
}

export interface EnrichedUsage {
  record_key: string;
  movement_id: string;
  job_id: string;
  part_number: string;
  quantity_used: number;
  catalog_unit_cost: number | null;
  po_unit_cost: number | null;
  effective_unit_cost: number | null;
  cost_source: "po_by_date" | "catalog" | "missing";
  invoice_id: string | null;
  invoice_ids: string[];
  invoice_qty: number | null;
  invoice_unit_price: number | null;
  invoice_unit_cost: number | null;
  discrepancy: DiscrepancyType | null;
  flags: DiscrepancyType[];
  priority: DiscrepancyPriority;
  margin_pct: number | null;
  gross_profit: number | null;
  estimated_missed_revenue: number | null;
  notes: string | null;
  explanation: string;
  calculation_trace: CalculationTrace;
}

export interface DiscrepancyResolution {
  record_key: string;
  status: ResolutionStatus;
  recovered_amount: number;
  assignee?: string;
  comment?: string;
  updated_by: string;
  updated_at: string;
}

export interface JobSummary {
  job_id: string;
  customer_name: string;
  site: string;
  status: string;
  usage_lines: number;
  matched: number;
  missed: number;
  revenue: number;
  cost: number;
  gross_profit: number;
  margin_pct: number | null;
  leakage: number;
  invoice_ids: string[];
}

export interface ReconciliationRuleConfig {
  currency: string;
  rounding_mode: RoundingModeName;
  tax_rate_pct: number;
  margin_threshold_pct: number;
  price_fallback_markup: number;
  cost_variance_tolerance_abs: number;
  cost_variance_tolerance_pct: number;
  enable_fuzzy_matching: boolean;
  fuzzy_match_threshold: number;
}

export interface ReconciliationResult {
  run_id: string;
  run_at: string;
  config: ReconciliationRuleConfig;
  jobs_processed: number;
  total_usage_lines: number;
  total_records: number;
  matched_lines: number;
  missed_billables: number;
  over_billed: number;
  under_billed: number;
  cost_variances: number;
  price_variances: number;
  unknown_parts: number;
  zero_costs: number;
  margin_alerts: number;
  duplicates_detected: number;
  currency_mismatches: number;
  total_revenue: number;
  total_cost: number;
  total_gross_profit: number;
  gross_margin_pct: number;
  reconciliation_accuracy_pct: number;
  total_estimated_leakage: number;
  recovered_revenue: number;
  pending_recovery: number;
  enriched_records: EnrichedUsage[];
  summary_by_job: Record<string, JobSummary>;
}

export interface ReconciliationInput {
  catalog: CatalogItem[];
  po_lines: PurchaseOrderLine[];
  jobs: Job[];
  movements: TruckStockMovement[];
  invoices: Invoice[];
  config?: Partial<ReconciliationRuleConfig>;
  margin_threshold_pct?: number;
  price_fallback_markup?: number;
}

export interface AuditLogEntry {
  audit_id: string;
  timestamp: string;
  actor: string;
  role: UserRole;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
}

export interface AppNotification {
  id: string;
  severity: "critical" | "warning" | "info";
  category: "reconciliation" | "inventory" | "supplier" | "margin" | "automation";
  title: string;
  detail: string;
  entity_ref: string;
  created_at: string;
  read: boolean;
}

export interface OrgSettings {
  organization_name: string;
  locations: string[];
  rules: ReconciliationRuleConfig;
  schedule_enabled: boolean;
  schedule_cron: string;
  alert_thresholds: {
    low_stock_enabled: boolean;
    supplier_price_hike_pct: number;
    min_margin_alert_pct: number;
    leakage_alert_amount: number;
  };
  last_scheduled_run_at: string | null;
}

export interface ImportError {
  row: number;
  field: string;
  message: string;
}

export interface ImportPreviewResult {
  dataset_type: "catalog" | "po_lines" | "jobs" | "movements" | "invoices";
  total_rows: number;
  valid_rows: number;
  duplicate_rows: number;
  error_rows: number;
  errors: ImportError[];
  preview: Record<string, unknown>[];
  parsed_records: Record<string, unknown>[];
}
