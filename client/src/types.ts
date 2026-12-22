export type NavSection =
  | "overview"
  | "reconciliation"
  | "jobs"
  | "invoices"
  | "inventory"
  | "procurement"
  | "intelligence"
  | "reports"
  | "ai"
  | "notifications"
  | "admin";

export interface ReconciliationRecord {
  record_key: string;
  movement_id: string;
  job_id: string;
  part_number: string;
  quantity_used: string;
  catalog_unit_cost: string | null;
  po_unit_cost: string | null;
  effective_unit_cost: string | null;
  cost_source: "po_by_date" | "catalog" | "missing";
  invoice_id: string | null;
  invoice_ids: string[];
  invoice_qty: string | null;
  invoice_unit_price: string | null;
  invoice_unit_cost: string | null;
  discrepancy: string | null;
  flags: string[];
  priority: "critical" | "high" | "medium" | "low";
  margin_pct: string | null;
  gross_profit: string | null;
  estimated_missed_revenue: string | null;
  notes: string | null;
  explanation: string;
  calculation_trace: {
    cost_source: string;
    cost_ref: string | null;
    sell_source: string;
    matched_via: string;
    matched_invoice_lines: string[];
    formula: string;
  };
}

export interface JobSummaryRow {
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

export interface RuleConfig {
  currency: string;
  rounding_mode: "HALF_UP" | "HALF_EVEN" | "UP" | "DOWN";
  tax_rate_pct: number;
  margin_threshold_pct: number;
  price_fallback_markup: number;
  cost_variance_tolerance_abs: number;
  cost_variance_tolerance_pct: number;
  enable_fuzzy_matching: boolean;
  fuzzy_match_threshold: number;
}

export interface DashboardSnapshot {
  reconciliation: {
    run_id: string;
    run_at: string;
    config: RuleConfig;
    summary: {
      jobs_processed: number;
      total_usage_lines: number;
      total_records: number;
      matched_lines: number;
      missed_billables: number;
      under_billed: number;
      over_billed: number;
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
    };
    summary_by_job: Record<string, JobSummaryRow>;
    records: ReconciliationRecord[];
    report_text: string;
  };
  resolutions: Record<
    string,
    {
      record_key: string;
      status: "open" | "recovered" | "disputed" | "resolved";
      recovered_amount: number;
      comment?: string;
      updated_by: string;
      updated_at: string;
    }
  >;
  financial_intelligence: {
    customers: Array<{
      key: string;
      label: string;
      jobs: number;
      revenue: number;
      cost: number;
      gross_profit: number;
      margin_pct: number;
      leakage: number;
    }>;
    technicians: Array<{
      key: string;
      label: string;
      jobs: number;
      revenue: number;
      cost: number;
      gross_profit: number;
      margin_pct: number;
      leakage: number;
    }>;
    products: Array<{
      part_number: string;
      description: string;
      category: string;
      qty_used: number;
      qty_invoiced: number;
      catalog_cost: number;
      effective_cost: number;
      revenue: number;
      cost: number;
      gross_profit: number;
      margin_pct: number;
      leakage: number;
    }>;
    forecast_30d: {
      projected_revenue: number;
      projected_gross_profit: number;
      projected_leakage_if_unfixed: number;
      basis: string;
    };
  };
  inventory_intelligence: {
    total_value: number;
    low_stock_count: number;
    dead_stock_count: number;
    items: Array<{
      part_number: string;
      description: string;
      category: string;
      warehouse_qty: number;
      truck_qty: number;
      total_qty: number;
      reserved_qty: number;
      available_qty: number;
      reorder_level: number;
      min_stock: number;
      max_stock: number;
      effective_unit_cost: number;
      inventory_value: number;
      velocity: "fast" | "slow" | "dead";
      last_sold_days_ago: number;
      status: "healthy" | "low_stock" | "critical" | "overstock";
    }>;
  };
  supplier_intelligence: {
    suppliers: Array<{
      supplier_id: string;
      name: string;
      po_count: number;
      open_po_value: number;
      received_po_value: number;
      avg_ppv_pct: number;
      on_time_rate_pct: number;
      lead_time_days: number;
      risk_level: "low" | "medium" | "high";
      duplicate_invoice_refs: string[];
    }>;
    ppv: Array<{
      po_number: string;
      supplier: string;
      part_number: string;
      quantity: number;
      po_unit_cost: number;
      catalog_unit_cost: number;
      variance_per_unit: number;
      total_variance: number;
      variance_pct: number;
      received_date: string | null;
    }>;
  };
  notifications: Array<{
    id: string;
    severity: "critical" | "warning" | "info";
    category: string;
    title: string;
    detail: string;
    entity_ref: string;
    created_at: string;
    read: boolean;
  }>;
  automation_runs: AutomationRunEntry[];
  import_history: ImportHistoryEntry[];
  catalog: Array<{ part_number: string; description: string; unit_cost: number; unit_price?: number | null }>;
  customers: Array<{ customer_id: string; name: string; account_tier: string; site: string; payment_terms: string }>;
  jobs: Array<{ job_id: string; customer_name: string; status: string; site?: string | null; technician?: string | null }>;
  invoices: Array<{
    invoice_id: string;
    job_id: string;
    invoice_date: string;
    customer_name: string;
    status?: string;
    currency?: string;
    lines: Array<{
      line_id: string;
      part_number?: string | null;
      description: string;
      quantity: number;
      unit_price: number;
      unit_cost?: number | null;
      is_part?: boolean;
    }>;
  }>;
  credit_debit_notes: Array<{
    note_id: string;
    invoice_id: string;
    job_id: string;
    type: "credit" | "debit";
    amount: number;
    reason: string;
    created_by: string;
    created_at: string;
  }>;
  inventory: Array<{
    part_number: string;
    location: string;
    location_type: "warehouse" | "truck";
    quantity_on_hand: number;
    reserved_qty: number;
    batch_number?: string | null;
    last_movement_at: string;
  }>;
  transfers: Array<{
    transfer_id: string;
    part_number: string;
    from_location: string;
    to_location: string;
    quantity: number;
    reason: string;
    created_by: string;
    created_at: string;
  }>;
  adjustments: Array<{
    adjustment_id: string;
    part_number: string;
    location: string;
    delta_qty: number;
    reason: string;
    created_by: string;
    created_at: string;
  }>;
  purchase_orders: Array<{
    po_number: string;
    supplier_id: string;
    supplier_name: string;
    status: string;
    order_date: string;
    expected_date?: string | null;
    received_date?: string | null;
    currency: string;
    supplier_invoice_ref?: string | null;
    lines: Array<{ part_number: string; quantity: number; received_qty: number; unit_cost: number }>;
  }>;
  settings: {
    organization_name: string;
    locations: string[];
    rules: RuleConfig;
    schedule_enabled: boolean;
    schedule_cron: string;
    alert_thresholds: {
      low_stock_enabled: boolean;
      supplier_price_hike_pct: number;
      min_margin_alert_pct: number;
      leakage_alert_amount: number;
    };
  };
  audit_logs: Array<{
    audit_id: string;
    timestamp: string;
    actor: string;
    role: string;
    action: string;
    entity_type: string;
    entity_id: string;
    summary: string;
  }>;
}

export interface AuthState {
  env_passcode_configured: boolean;
  admin_claimed: boolean;
  needs_initial_claim: boolean;
  authenticated: boolean;
  user: string | null;
  role: string | null;
}

export interface RoleDefinition {
  role: string;
  label: string;
  description: string;
  permissions: string[];
}

export interface AutomationRunEntry {
  execution_id: string;
  job_name: string;
  trigger: "manual" | "scheduled";
  status: "succeeded" | "failed";
  started_at: string;
  duration_ms: number;
  records_processed: number;
  leakage_detected: number;
  retries: number;
  message: string;
}

export interface ScenarioCase {
  name: "Best Case" | "Expected Case" | "Worst Case";
  revenue: number;
  cost: number;
  gross_profit: number;
  gross_margin_pct: number;
  leakage: number;
  recovered: number;
  net_profit_impact: number;
  margin_alerts: number;
}

export interface ScenarioResult {
  cost_inflation_pct: number;
  recovery_rate_pct: number;
  price_fallback_markup: number;
  margin_threshold_pct: number;
  cases: ScenarioCase[];
  disclaimer: string;
}

export interface ImportHistoryEntry {
  import_id: string;
  timestamp: string;
  dataset_type: "catalog" | "po_lines" | "jobs" | "movements" | "invoices";
  actor: string;
  role: string;
  total_rows: number;
  imported_rows: number;
  duplicate_rows: number;
  error_rows: number;
}

