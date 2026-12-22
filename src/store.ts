/**
 * In-memory MarginGuard Enterprise Store with immutable audit logging,
 * deterministic financial recalculation, and optional snapshot export.
 */

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { dec, roundNum } from "./decimal.js";
import { DEFAULT_CONFIG, Reconciler, formatReport, toReportPayload } from "./engine.js";
import {
  computeCustomerProfitability,
  computeInventoryIntelligence,
  computeProductProfitability,
  computeSupplierAndPPV,
  computeTechnicianProfitability,
  generateNotifications,
} from "./intelligence.js";
import {
  AppNotification,
  AuditLogEntry,
  CatalogItem,
  CreditDebitNote,
  Customer,
  DiscrepancyResolution,
  InventoryBalance,
  Invoice,
  InvoiceStatus,
  Job,
  OrgSettings,
  PurchaseOrder,
  PurchaseOrderLine,
  ReconciliationResult,
  ReconciliationRuleConfig,
  ResolutionStatus,
  StockAdjustment,
  StockTransfer,
  Supplier,
  TruckStockMovement,
  UserRole,
} from "./models.js";
import { buildSample } from "./sampleData.js";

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

export interface ImportHistoryEntry {
  import_id: string;
  timestamp: string;
  dataset_type: "catalog" | "po_lines" | "jobs" | "movements" | "invoices";
  actor: string;
  role: UserRole;
  total_rows: number;
  imported_rows: number;
  duplicate_rows: number;
  error_rows: number;
}

export interface ScenarioResult {
  cost_inflation_pct: number;
  recovery_rate_pct: number;
  price_fallback_markup: number;
  margin_threshold_pct: number;
  cases: Array<{
    name: "Best Case" | "Expected Case" | "Worst Case";
    revenue: number;
    cost: number;
    gross_profit: number;
    gross_margin_pct: number;
    leakage: number;
    recovered: number;
    net_profit_impact: number;
    margin_alerts: number;
  }>;
  disclaimer: string;
}

export class MarginGuardStore {
  catalog: CatalogItem[] = [];
  suppliers: Supplier[] = [];
  po_lines: PurchaseOrderLine[] = [];
  purchase_orders: PurchaseOrder[] = [];
  customers: Customer[] = [];
  inventory: InventoryBalance[] = [];
  transfers: StockTransfer[] = [];
  adjustments: StockAdjustment[] = [];
  jobs: Job[] = [];
  movements: TruckStockMovement[] = [];
  invoices: Invoice[] = [];
  credit_debit_notes: CreditDebitNote[] = [];
  resolutions: Record<string, DiscrepancyResolution> = {};
  audit_logs: AuditLogEntry[] = [];
  automation_runs: AutomationRunEntry[] = [];
  import_history: ImportHistoryEntry[] = [];
  read_notifications = new Set<string>();
  settings: OrgSettings;
  latest_result!: ReconciliationResult;
  latest_report_text!: string;

  constructor() {
    this.settings = {
      organization_name: "Cloud Dynasty Fleet Operations",
      locations: ["Central Warehouse", "Truck T-01", "Truck T-02", "Depot A", "Yard B", "Hub C"],
      rules: {
        ...DEFAULT_CONFIG,
        currency: process.env.MARGINGUARD_CURRENCY || "USD",
        tax_rate_pct: Number(process.env.MARGINGUARD_TAX_RATE_PCT) || 0,
        margin_threshold_pct: Number(process.env.MARGINGUARD_MARGIN_THRESHOLD_PCT) || 20,
        price_fallback_markup: Number(process.env.MARGINGUARD_PRICE_FALLBACK_MARKUP) || 1.35,
      },
      schedule_enabled: true,
      schedule_cron: "0 6 * * *",
      alert_thresholds: {
        low_stock_enabled: true,
        supplier_price_hike_pct: 5,
        min_margin_alert_pct: 20,
        leakage_alert_amount: 50,
      },
      last_scheduled_run_at: null,
    };

    this.resetToSample("System", "super_admin");
  }

  logAudit(
    actor: string,
    role: UserRole,
    action: string,
    entity_type: string,
    entity_id: string,
    summary: string
  ) {
    this.audit_logs.unshift({
      audit_id: `AUD-${randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      actor,
      role,
      action,
      entity_type,
      entity_id,
      summary,
    });
    if (this.audit_logs.length > 500) {
      this.audit_logs.length = 500;
    }
  }

  getExistingKeys(datasetType: ImportHistoryEntry["dataset_type"]): Set<string> {
    const existingKeys = new Set<string>();
    if (datasetType === "catalog") this.catalog.forEach((c) => existingKeys.add(c.part_number.trim().toUpperCase()));
    if (datasetType === "jobs") this.jobs.forEach((j) => existingKeys.add(j.job_id.trim().toUpperCase()));
    if (datasetType === "movements") this.movements.forEach((m) => existingKeys.add(m.movement_id.trim().toUpperCase()));
    if (datasetType === "invoices") this.invoices.forEach((i) => existingKeys.add(i.invoice_id.trim().toUpperCase()));
    if (datasetType === "po_lines") {
      this.po_lines.forEach((p) =>
        existingKeys.add(`${p.po_number.trim()}|${p.part_number.trim()}|${p.received_date ?? ""}`)
      );
    }
    return existingKeys;
  }

  recordImport(
    datasetType: ImportHistoryEntry["dataset_type"],
    totalRows: number,
    importedRows: number,
    duplicateRows: number,
    errorRows: number,
    actor: string,
    role: UserRole
  ): ImportHistoryEntry {
    const entry: ImportHistoryEntry = {
      import_id: `IMP-${randomUUID().slice(0, 6).toUpperCase()}`,
      timestamp: new Date().toISOString(),
      dataset_type: datasetType,
      actor,
      role,
      total_rows: totalRows,
      imported_rows: importedRows,
      duplicate_rows: duplicateRows,
      error_rows: errorRows,
    };
    this.import_history.unshift(entry);
    if (this.import_history.length > 100) this.import_history.length = 100;
    return entry;
  }

  resetToSample(actor: string, role: UserRole) {
    const sample = buildSample();
    this.catalog = sample.catalog;
    this.suppliers = sample.suppliers;
    this.po_lines = sample.po_lines;
    this.purchase_orders = sample.purchase_orders;
    this.customers = sample.customers;
    this.inventory = sample.inventory;
    this.jobs = sample.jobs;
    this.movements = sample.movements;
    this.invoices = sample.invoices;
    this.transfers = [];
    this.adjustments = [];
    this.credit_debit_notes = [];
    this.resolutions = {};
    this.read_notifications.clear();
    this.runReconciliation(undefined, actor, role);
    this.logAudit(actor, role, "dataset.reset", "system", "sample", "Loaded deterministic MarginGuard baseline dataset.");
  }

  runReconciliation(
    overrideRules?: Partial<ReconciliationRuleConfig>,
    actor = "System",
    role: UserRole = "finance_manager"
  ): ReconciliationResult {
    const activeRules: ReconciliationRuleConfig = overrideRules
      ? { ...this.settings.rules, ...overrideRules }
      : this.settings.rules;
    const reconciler = new Reconciler(this.catalog, this.po_lines, activeRules);
    this.latest_result = reconciler.reconcile(
      this.jobs,
      this.movements,
      this.invoices,
      this.resolutions
    );
    this.latest_report_text = formatReport(this.latest_result);
    this.logAudit(
      actor,
      role,
      "reconciliation.run",
      "run",
      this.latest_result.run_id,
      `Reconciled ${this.latest_result.jobs_processed} jobs, ${this.latest_result.total_usage_lines} usage lines, leakage $${this.latest_result.total_estimated_leakage.toFixed(2)}.`
    );
    return this.latest_result;
  }

  resolveDiscrepancy(
    recordKey: string,
    status: ResolutionStatus,
    recoveredAmount: number,
    comment: string,
    actor: string,
    role: UserRole
  ) {
    this.resolutions[recordKey] = {
      record_key: recordKey,
      status,
      recovered_amount: roundNum(Math.max(0, recoveredAmount), 2, this.settings.rules.rounding_mode),
      comment,
      updated_by: actor,
      updated_at: new Date().toISOString(),
    };
    this.runReconciliation(undefined, actor, role);
    this.logAudit(
      actor,
      role,
      "discrepancy.resolve",
      "discrepancy",
      recordKey,
      `Marked ${recordKey} as ${status} (recovered $${recoveredAmount.toFixed(2)}). ${comment}`
    );
    return this.resolutions[recordKey];
  }

  transferStock(
    partNumber: string,
    fromLocation: string,
    toLocation: string,
    quantity: number,
    reason: string,
    actor: string,
    role: UserRole
  ): StockTransfer {
    if (quantity <= 0) throw new Error("Transfer quantity must be greater than zero.");
    if (fromLocation === toLocation) throw new Error("Source and destination locations must differ.");
    const src = this.inventory.find(
      (b) => b.part_number === partNumber && b.location === fromLocation
    );
    if (!src || src.quantity_on_hand - src.reserved_qty < quantity) {
      throw new Error(`Insufficient available stock for ${partNumber} at ${fromLocation}.`);
    }
    const now = new Date().toISOString();
    src.quantity_on_hand = roundNum(dec(src.quantity_on_hand).minus(quantity), 2);
    src.last_movement_at = now;

    let dst = this.inventory.find(
      (b) => b.part_number === partNumber && b.location === toLocation
    );
    if (dst) {
      dst.quantity_on_hand = roundNum(dec(dst.quantity_on_hand).plus(quantity), 2);
      dst.last_movement_at = now;
    } else {
      const locType = toLocation.toLowerCase().includes("truck") || toLocation.toLowerCase().includes("van") ? "truck" : "warehouse";
      this.inventory.push({
        part_number: partNumber,
        location: toLocation,
        location_type: locType,
        quantity_on_hand: quantity,
        reserved_qty: 0,
        last_movement_at: now,
      });
    }

    const transfer: StockTransfer = {
      transfer_id: `TR-${randomUUID().slice(0, 6).toUpperCase()}`,
      part_number: partNumber,
      from_location: fromLocation,
      to_location: toLocation,
      quantity,
      reason: reason || "Field replenishment",
      created_by: actor,
      created_at: now,
    };
    this.transfers.unshift(transfer);
    this.logAudit(actor, role, "inventory.transfer", "transfer", transfer.transfer_id, `Transferred ${quantity} × ${partNumber} from ${fromLocation} to ${toLocation}.`);
    return transfer;
  }

  adjustStock(
    partNumber: string,
    location: string,
    deltaQty: number,
    reason: string,
    actor: string,
    role: UserRole
  ): StockAdjustment {
    if (deltaQty === 0) throw new Error("Adjustment quantity cannot be zero.");
    const now = new Date().toISOString();
    const bal = this.inventory.find((b) => b.part_number === partNumber && b.location === location);
    if (!bal) {
      if (deltaQty < 0) throw new Error(`Cannot reduce missing stock balance for ${partNumber} at ${location}.`);
      this.inventory.push({
        part_number: partNumber,
        location,
        location_type: location.toLowerCase().includes("truck") ? "truck" : "warehouse",
        quantity_on_hand: deltaQty,
        reserved_qty: 0,
        last_movement_at: now,
      });
    } else {
      const next = dec(bal.quantity_on_hand).plus(deltaQty);
      if (next.lt(0)) throw new Error("Adjustment would result in negative stock on hand.");
      bal.quantity_on_hand = roundNum(next, 2);
      bal.last_movement_at = now;
    }

    const adj: StockAdjustment = {
      adjustment_id: `ADJ-${randomUUID().slice(0, 6).toUpperCase()}`,
      part_number: partNumber,
      location,
      delta_qty: deltaQty,
      reason: reason || "Cycle count adjustment",
      created_by: actor,
      created_at: now,
    };
    this.adjustments.unshift(adj);
    this.logAudit(actor, role, "inventory.adjust", "adjustment", adj.adjustment_id, `Adjusted ${partNumber} at ${location} by ${deltaQty > 0 ? `+${deltaQty}` : deltaQty}.`);
    return adj;
  }

  receivePurchaseOrder(
    poNumber: string,
    actor: string,
    role: UserRole
  ): PurchaseOrder {
    const po = this.purchase_orders.find((p) => p.po_number === poNumber);
    if (!po) throw new Error(`Purchase order ${poNumber} not found.`);
    if (po.status === "received" || po.status === "cancelled") {
      throw new Error(`Purchase order ${poNumber} is already ${po.status}.`);
    }
    const today = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();
    po.status = "received";
    po.received_date = today;

    for (const line of po.lines) {
      const remaining = line.quantity - line.received_qty;
      if (remaining > 0) {
        line.received_qty = line.quantity;
        this.po_lines.push({
          po_number: po.po_number,
          part_number: line.part_number,
          quantity: remaining,
          received_qty: remaining,
          unit_cost: line.unit_cost,
          received_date: today,
          supplier: po.supplier_name,
          supplier_id: po.supplier_id,
          currency: po.currency,
        });
        const bal = this.inventory.find(
          (b) => b.part_number === line.part_number && b.location === "Central Warehouse"
        );
        if (bal) {
          bal.quantity_on_hand = roundNum(dec(bal.quantity_on_hand).plus(remaining), 2);
          bal.last_movement_at = now;
        } else {
          this.inventory.push({
            part_number: line.part_number,
            location: "Central Warehouse",
            location_type: "warehouse",
            quantity_on_hand: remaining,
            reserved_qty: 0,
            last_movement_at: now,
          });
        }
      }
    }

    this.runReconciliation(undefined, actor, role);
    this.logAudit(actor, role, "po.receive", "purchase_order", po.po_number, `Received goods for ${po.po_number} from ${po.supplier_name} and updated inventory & PO costs.`);
    return po;
  }

  transitionInvoiceStatus(
    invoiceId: string,
    nextStatus: InvoiceStatus,
    actor: string,
    role: UserRole
  ): Invoice {
    const inv = this.invoices.find((i) => i.invoice_id === invoiceId);
    if (!inv) throw new Error(`Invoice ${invoiceId} not found.`);
    const prev = inv.status ?? "draft";
    if (prev === "paid" && nextStatus !== "disputed") {
      throw new Error("Paid invoices cannot be altered directly; issue a credit/debit note instead.");
    }
    inv.status = nextStatus;
    this.runReconciliation(undefined, actor, role);
    this.logAudit(actor, role, "invoice.status", "invoice", inv.invoice_id, `Changed invoice ${inv.invoice_id} status from ${prev} to ${nextStatus}.`);
    return inv;
  }

  createCreditDebitNote(
    invoiceId: string,
    type: "credit" | "debit",
    amount: number,
    reason: string,
    actor: string,
    role: UserRole
  ): CreditDebitNote {
    const inv = this.invoices.find((i) => i.invoice_id === invoiceId);
    if (!inv) throw new Error(`Invoice ${invoiceId} not found.`);
    if (amount <= 0) throw new Error("Note amount must be greater than zero.");
    const note: CreditDebitNote = {
      note_id: `${type === "credit" ? "CN" : "DN"}-${randomUUID().slice(0, 6).toUpperCase()}`,
      invoice_id: inv.invoice_id,
      job_id: inv.job_id,
      type,
      amount: roundNum(amount, 2),
      reason: reason || `${type} adjustment`,
      created_by: actor,
      created_at: new Date().toISOString(),
    };
    this.credit_debit_notes.unshift(note);
    this.logAudit(actor, role, `invoice.${type}_note`, "note", note.note_id, `Issued ${type} note ${note.note_id} ($${note.amount.toFixed(2)}) for ${inv.invoice_id}.`);
    return note;
  }

  createInvoice(inv: Invoice, actor: string, role: UserRole): Invoice {
    if (this.invoices.some((i) => i.invoice_id === inv.invoice_id)) {
      throw new Error(`Invoice ${inv.invoice_id} already exists.`);
    }
    this.invoices.push({
      ...inv,
      status: inv.status ?? "draft",
      currency: inv.currency ?? this.settings.rules.currency,
    });
    this.runReconciliation(undefined, actor, role);
    this.logAudit(actor, role, "invoice.create", "invoice", inv.invoice_id, `Created invoice ${inv.invoice_id} for ${inv.job_id}.`);
    return inv;
  }

  createJob(job: Job, actor: string, role: UserRole): Job {
    if (this.jobs.some((j) => j.job_id === job.job_id)) {
      throw new Error(`Job ${job.job_id} already exists.`);
    }
    this.jobs.push(job);
    this.runReconciliation(undefined, actor, role);
    this.logAudit(actor, role, "job.create", "job", job.job_id, `Created job ${job.job_id} for ${job.customer_name}.`);
    return job;
  }

  runScheduledJob(actor = "Scheduler", role: UserRole = "operations_manager", trigger: "manual" | "scheduled" = "manual"): AutomationRunEntry {
    const start = Date.now();
    const startedAt = new Date().toISOString();
    try {
      const res = this.runReconciliation(undefined, actor, role);
      this.settings.last_scheduled_run_at = startedAt;
      const entry: AutomationRunEntry = {
        execution_id: `AUTO-${randomUUID().slice(0, 6).toUpperCase()}`,
        job_name: "Parts-to-Invoice Reconciliation & Alert Refresh",
        trigger,
        status: "succeeded",
        started_at: startedAt,
        duration_ms: Math.max(1, Date.now() - start),
        records_processed: res.total_records,
        leakage_detected: res.total_estimated_leakage,
        retries: 0,
        message: `Processed ${res.jobs_processed} jobs (${res.missed_billables} missed, ${res.under_billed} under-billed).`,
      };
      this.automation_runs.unshift(entry);
      if (this.automation_runs.length > 50) this.automation_runs.length = 50;
      this.logAudit(actor, role, "automation.run", "job", entry.execution_id, entry.message);
      return entry;
    } catch (err) {
      const entry: AutomationRunEntry = {
        execution_id: `AUTO-${randomUUID().slice(0, 6).toUpperCase()}`,
        job_name: "Parts-to-Invoice Reconciliation & Alert Refresh",
        trigger,
        status: "failed",
        started_at: startedAt,
        duration_ms: Math.max(1, Date.now() - start),
        records_processed: 0,
        leakage_detected: 0,
        retries: 1,
        message: (err as Error).message,
      };
      this.automation_runs.unshift(entry);
      return entry;
    }
  }

  exportBackup() {
    return {
      schema_version: "marginguard-backup-v2",
      exported_at: new Date().toISOString(),
      catalog: this.catalog,
      suppliers: this.suppliers,
      po_lines: this.po_lines,
      purchase_orders: this.purchase_orders,
      customers: this.customers,
      inventory: this.inventory,
      transfers: this.transfers,
      adjustments: this.adjustments,
      jobs: this.jobs,
      movements: this.movements,
      invoices: this.invoices,
      credit_debit_notes: this.credit_debit_notes,
      resolutions: this.resolutions,
      import_history: this.import_history,
      settings: this.settings,
    };
  }

  restoreBackup(backup: Record<string, unknown>, actor: string, role: UserRole) {
    if (backup.schema_version !== "marginguard-backup-v2") {
      throw new Error("Unsupported backup schema version.");
    }
    const coreSchema = z.object({
      catalog: z.array(
        z.object({
          part_number: z.string().min(1),
          description: z.string().min(1),
          unit_cost: z.number().min(0),
        }).passthrough()
      ),
      po_lines: z.array(
        z.object({
          po_number: z.string().min(1),
          part_number: z.string().min(1),
          quantity: z.number().min(0),
          unit_cost: z.number().min(0),
        }).passthrough()
      ),
      jobs: z.array(
        z.object({
          job_id: z.string().min(1),
          customer_name: z.string().min(1),
          status: z.string().min(1),
        }).passthrough()
      ),
      movements: z.array(
        z.object({
          movement_id: z.string().min(1),
          job_id: z.string().min(1),
          part_number: z.string().min(1),
          quantity: z.number().min(0),
        }).passthrough()
      ),
      invoices: z.array(
        z.object({
          invoice_id: z.string().min(1),
          job_id: z.string().min(1),
          lines: z.array(z.record(z.string(), z.unknown())),
        }).passthrough()
      ),
      settings: z.object({
        organization_name: z.string().min(1).max(120).optional(),
        schedule_enabled: z.boolean().optional(),
        schedule_cron: z.string().min(5).max(40).optional(),
        rules: z.object({
          currency: z.string().min(3).max(5).optional(),
          rounding_mode: z.enum(["HALF_UP", "HALF_EVEN", "UP", "DOWN"]).optional(),
          tax_rate_pct: z.number().min(0).max(50).optional(),
          margin_threshold_pct: z.number().min(0).max(95).optional(),
          price_fallback_markup: z.number().gt(0).max(10).optional(),
          cost_variance_tolerance_abs: z.number().min(0).max(1000).optional(),
          cost_variance_tolerance_pct: z.number().min(0).max(100).optional(),
          enable_fuzzy_matching: z.boolean().optional(),
          fuzzy_match_threshold: z.number().min(0.5).max(1).optional(),
        }).optional(),
        alert_thresholds: z.object({
          low_stock_enabled: z.boolean().optional(),
          supplier_price_hike_pct: z.number().min(0).max(100).optional(),
          min_margin_alert_pct: z.number().min(0).max(95).optional(),
          leakage_alert_amount: z.number().min(0).optional(),
        }).optional(),
      }).optional(),
    });
    const parsed = coreSchema.safeParse(backup);
    if (!parsed.success) {
      throw new Error(`Invalid backup payload: ${parsed.error.issues[0]?.path.join(".") || "schema"} ${parsed.error.issues[0]?.message || "check failed"}.`);
    }

    this.catalog = backup.catalog as CatalogItem[];
    this.suppliers = Array.isArray(backup.suppliers) ? (backup.suppliers as Supplier[]) : this.suppliers;
    this.po_lines = backup.po_lines as PurchaseOrderLine[];
    this.purchase_orders = Array.isArray(backup.purchase_orders) ? (backup.purchase_orders as PurchaseOrder[]) : this.purchase_orders;
    this.customers = Array.isArray(backup.customers) ? (backup.customers as Customer[]) : this.customers;
    this.inventory = Array.isArray(backup.inventory) ? (backup.inventory as InventoryBalance[]) : this.inventory;
    this.transfers = Array.isArray(backup.transfers) ? (backup.transfers as StockTransfer[]) : [];
    this.adjustments = Array.isArray(backup.adjustments) ? (backup.adjustments as StockAdjustment[]) : [];
    this.jobs = backup.jobs as Job[];
    this.movements = backup.movements as TruckStockMovement[];
    this.invoices = backup.invoices as Invoice[];
    this.credit_debit_notes = Array.isArray(backup.credit_debit_notes) ? (backup.credit_debit_notes as CreditDebitNote[]) : [];
    this.import_history = Array.isArray(backup.import_history) ? (backup.import_history as ImportHistoryEntry[]) : [];
    this.resolutions = (backup.resolutions && typeof backup.resolutions === "object" && !Array.isArray(backup.resolutions))
      ? (backup.resolutions as Record<string, DiscrepancyResolution>)
      : {};
    if (parsed.data.settings) {
      this.settings = {
        ...this.settings,
        ...(parsed.data.settings.organization_name ? { organization_name: parsed.data.settings.organization_name } : {}),
        ...(parsed.data.settings.schedule_enabled !== undefined ? { schedule_enabled: parsed.data.settings.schedule_enabled } : {}),
        ...(parsed.data.settings.schedule_cron ? { schedule_cron: parsed.data.settings.schedule_cron } : {}),
        rules: parsed.data.settings.rules
          ? { ...this.settings.rules, ...parsed.data.settings.rules }
          : this.settings.rules,
        alert_thresholds: parsed.data.settings.alert_thresholds
          ? { ...this.settings.alert_thresholds, ...parsed.data.settings.alert_thresholds }
          : this.settings.alert_thresholds,
      };
    }
    this.runReconciliation(undefined, actor, role);
    this.logAudit(actor, role, "backup.restore", "system", "snapshot", `Restored backup exported at ${String(backup.exported_at ?? "unknown")}.`);
  }

  /**
   * Pure deterministic what-if scenario simulation (never mutates live store).
   */
  runScenario(params: {
    cost_inflation_pct: number;
    recovery_rate_pct: number;
    price_fallback_markup: number;
    margin_threshold_pct: number;
  }): ScenarioResult {
    const mode = this.settings.rules.rounding_mode;
    const evalCase = (
      name: "Best Case" | "Expected Case" | "Worst Case",
      inflationPct: number,
      recoveryPct: number
    ) => {
      const factor = dec(1).plus(dec(inflationPct).div(100));
      const simCatalog = this.catalog.map((c) => ({
        ...c,
        unit_cost: roundNum(dec(c.unit_cost).times(factor), 2, mode),
      }));
      const simPo = this.po_lines.map((p) => ({
        ...p,
        unit_cost: roundNum(dec(p.unit_cost).times(factor), 2, mode),
      }));
      const simInv = this.invoices.map((inv) => ({
        ...inv,
        lines: inv.lines.map((l) => ({
          ...l,
          unit_cost:
            l.unit_cost !== null && l.unit_cost !== undefined
              ? roundNum(dec(l.unit_cost).times(factor), 2, mode)
              : l.unit_cost,
        })),
      }));
      const rec = new Reconciler(simCatalog, simPo, {
        ...this.settings.rules,
        price_fallback_markup: params.price_fallback_markup,
        margin_threshold_pct: params.margin_threshold_pct,
      });
      const r = rec.reconcile(this.jobs, this.movements, simInv);
      const recovered = roundNum(dec(r.total_estimated_leakage).times(dec(recoveryPct).div(100)), 2, mode);
      const adjRev = roundNum(dec(r.total_revenue).plus(recovered), 2, mode);
      const adjGP = roundNum(dec(r.total_gross_profit).plus(recovered), 2, mode);
      const adjMargin = dec(adjRev).gt(0) ? roundNum(dec(adjGP).div(adjRev).times(100), 2, mode) : 0;
      const baseGP = dec(this.latest_result.total_gross_profit);
      const netImpact = roundNum(dec(adjGP).minus(baseGP), 2, mode);

      return {
        name,
        revenue: adjRev,
        cost: r.total_cost,
        gross_profit: adjGP,
        gross_margin_pct: adjMargin,
        leakage: r.total_estimated_leakage,
        recovered,
        net_profit_impact: netImpact,
        margin_alerts: r.margin_alerts,
      };
    };

    return {
      ...params,
      cases: [
        evalCase("Best Case", Math.max(-5, params.cost_inflation_pct - 5), Math.min(100, params.recovery_rate_pct + 20)),
        evalCase("Expected Case", params.cost_inflation_pct, params.recovery_rate_pct),
        evalCase("Worst Case", params.cost_inflation_pct + 8, Math.max(0, params.recovery_rate_pct - 30)),
      ],
      disclaimer: "Simulated scenario calculated deterministically with decimal.js. Does not modify authoritative ledger records.",
    };
  }

  getDashboardSnapshot() {
    const result = this.latest_result;
    const customerProf = computeCustomerProfitability(this.jobs, result);
    const techProf = computeTechnicianProfitability(this.jobs, this.movements, result);
    const productProf = computeProductProfitability(this.catalog, result);
    const invIntel = computeInventoryIntelligence(this.catalog, this.po_lines, this.inventory);
    const supplierIntel = computeSupplierAndPPV(
      this.catalog,
      this.suppliers,
      this.purchase_orders,
      this.po_lines
    );
    const notifications: AppNotification[] = generateNotifications(
      result,
      invIntel,
      supplierIntel,
      this.settings,
      this.invoices
    ).map((n) => ({
      ...n,
      read: this.read_notifications.has(n.id),
    }));

    return {
      reconciliation: {
        ...toReportPayload(result),
        report_text: this.latest_report_text,
      },
      resolutions: this.resolutions,
      financial_intelligence: {
        customers: customerProf,
        technicians: techProf,
        products: productProf,
        forecast_30d: {
          projected_revenue: roundNum(dec(result.total_revenue).times(7.5), 2),
          projected_gross_profit: roundNum(dec(result.total_gross_profit).times(7.5), 2),
          projected_leakage_if_unfixed: roundNum(dec(result.pending_recovery).times(7.5), 2),
          basis: "Deterministic 30-day projection from 4-day sample job window (7.5× run-rate).",
        },
      },
      inventory_intelligence: invIntel,
      supplier_intelligence: supplierIntel,
      notifications,
      automation_runs: this.automation_runs,
      import_history: this.import_history,
      catalog: this.catalog,
      customers: this.customers,
      jobs: this.jobs,
      invoices: this.invoices,
      credit_debit_notes: this.credit_debit_notes,
      inventory: this.inventory,
      transfers: this.transfers,
      adjustments: this.adjustments,
      purchase_orders: this.purchase_orders,
      po_lines: this.po_lines,
      movements: this.movements,
      settings: this.settings,
      audit_logs: this.audit_logs.slice(0, 100),
    };
  }
}
