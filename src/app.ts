import express, { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { askFinancialQuery, generateExecutiveSummary } from "./ai.js";
import { AuthService, ROLE_MATRIX } from "./auth.js";
import { Reconciler, RecordFilterOptions, formatReport, recordsToCsv, toReportPayload } from "./engine.js";
import { buildExcelReport } from "./exportExcel.js";
import { previewImport } from "./importer.js";
import {
  CatalogItem,
  Invoice,
  InvoiceStatus,
  Job,
  JobStatus,
  PurchaseOrderLine,
  ReconciliationRuleConfig,
  ResolutionStatus,
  TruckStockMovement,
  UserRole,
} from "./models.js";
import { buildSample } from "./sampleData.js";
import { MarginGuardStore } from "./store.js";

export const app = express();
app.set("trust proxy", 1);

app.use(express.json({ limit: "3mb" }));

// Minimal security headers compatible with AI Studio iframe preview
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

const store = new MarginGuardStore();
const auth = new AuthService();

// Simple in-memory rate limiter for auth & AI endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxPerMin: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip ?? "anon"}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= maxPerMin) {
      res.status(429).json({ error: "Too many requests. Please try again in a minute." });
      return;
    }
    bucket.count += 1;
    next();
  };
}

function getActor(req: Request): { name: string; role: UserRole; authenticated: boolean } {
  const session = auth.verifyBearer(req.headers.authorization);
  if (session) {
    return { name: session.user, role: session.role, authenticated: true };
  }
  return { name: "Workspace Operator", role: "finance_manager", authenticated: false };
}

function requireAdminIfConfigured(req: Request, res: Response, next: NextFunction) {
  const session = auth.verifyBearer(req.headers.authorization);
  const status = auth.getStatus();
  if (session) {
    if (!auth.hasPermission(session.role, "org:manage")) {
      res.status(403).json({ error: "Insufficient permissions for this action." });
      return;
    }
    next();
    return;
  }
  // If admin passcode or claimed hash exists, require Bearer authentication
  if (!status.needs_initial_claim) {
    res.status(401).json({ error: "Authentication required. Sign in under Administration." });
    return;
  }
  res.status(401).json({ error: "Claim the administrator password in Administration first." });
}

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "marginguard",
    run_id: store.latest_result.run_id,
    timestamp: new Date().toISOString(),
  });
});

// Full dashboard snapshot
app.get("/api/dashboard", (_req, res) => {
  res.json(store.getDashboardSnapshot());
});

// Auth & RBAC
app.get("/api/roles", (_req, res) => {
  res.json({ roles: ROLE_MATRIX });
});

app.get("/api/auth/status", (req, res) => {
  const session = auth.verifyBearer(req.headers.authorization);
  res.json({
    ...auth.getStatus(),
    authenticated: session !== null,
    user: session?.user ?? null,
    role: session?.role ?? null,
  });
});

app.post("/api/auth/claim", rateLimit(10), (req, res) => {
  const schema = z.object({
    password: z.string().min(8),
    user: z.string().min(1).max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Password must be at least 8 characters." });
    return;
  }
  try {
    const session = auth.claimInitialAdmin(parsed.data.password, parsed.data.user);
    store.logAudit(session.user, session.role, "auth.claim", "admin", session.user, "Claimed initial administrator credentials.");
    res.json({ token: session.token, user: session.user, role: session.role });
  } catch (err) {
    res.status(409).json({ error: (err as Error).message });
  }
});

app.post("/api/auth/login", rateLimit(15), (req, res) => {
  const schema = z.object({
    password: z.string().min(1),
    user: z.string().min(1).max(80).optional(),
    role: z.enum([
      "super_admin",
      "org_admin",
      "finance_manager",
      "accountant",
      "inventory_manager",
      "operations_manager",
      "technician",
      "auditor",
    ]).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Password is required." });
    return;
  }
  try {
    const session = auth.login(parsed.data.password, parsed.data.user, parsed.data.role);
    store.logAudit(session.user, session.role, "auth.login", "session", session.user, `Signed in as ${session.role}.`);
    res.json({ token: session.token, user: session.user, role: session.role });
  } catch (err) {
    res.status(401).json({ error: (err as Error).message });
  }
});

app.post("/api/auth/logout", (req, res) => {
  auth.logout(req.headers.authorization);
  res.json({ ok: true });
});

// Sample & Core Reconciliation API (preserves v1 endpoints)
app.get("/api/sample", (_req, res) => {
  res.json(buildSample());
});

app.get("/api/reconcile/demo", (req, res) => {
  const actor = getActor(req);
  store.resetToSample(actor.name, actor.role);
  res.json({
    ...toReportPayload(store.latest_result),
    report_text: store.latest_report_text,
  });
});

app.post("/api/reconcile/run", (req, res) => {
  const actor = getActor(req);
  const rulesSchema = z.object({
    currency: z.string().min(3).max(5).optional(),
    rounding_mode: z.enum(["HALF_UP", "HALF_EVEN", "UP", "DOWN"]).optional(),
    tax_rate_pct: z.number().min(0).max(50).optional(),
    margin_threshold_pct: z.number().min(0).max(95).optional(),
    price_fallback_markup: z.number().gt(0).max(10).optional(),
    cost_variance_tolerance_abs: z.number().min(0).max(1000).optional(),
    cost_variance_tolerance_pct: z.number().min(0).max(100).optional(),
    enable_fuzzy_matching: z.boolean().optional(),
    fuzzy_match_threshold: z.number().min(0.5).max(1).optional(),
  }).partial();

  const parsed = rulesSchema.safeParse(req.body?.config ?? req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid reconciliation configuration.", issues: parsed.error.issues });
    return;
  }

  const result = store.runReconciliation(parsed.data as Partial<ReconciliationRuleConfig>, actor.name, actor.role);
  res.json({
    ...toReportPayload(result),
    report_text: store.latest_report_text,
  });
});

app.post("/api/reconcile", (req, res) => {
  const reconcileSchema = z.object({
    catalog: z.array(
      z.object({
        part_number: z.string().min(1),
        description: z.string().min(1),
        unit_cost: z.number().min(0),
        unit_price: z.number().min(0).nullable().optional(),
      }).passthrough()
    ).max(10_000),
    po_lines: z.array(
      z.object({
        po_number: z.string().min(1),
        part_number: z.string().min(1),
        quantity: z.number().min(0),
        unit_cost: z.number().min(0),
      }).passthrough()
    ).max(20_000),
    jobs: z.array(
      z.object({
        job_id: z.string().min(1),
        customer_name: z.string().min(1),
        status: z.string().min(1),
      }).passthrough()
    ).max(10_000),
    movements: z.array(
      z.object({
        movement_id: z.string().min(1),
        job_id: z.string().min(1),
        part_number: z.string().min(1),
        quantity: z.number().min(0),
        issued_at: z.string().min(1),
      }).passthrough()
    ).max(50_000),
    invoices: z.array(
      z.object({
        invoice_id: z.string().min(1),
        job_id: z.string().min(1),
        invoice_date: z.string().min(1),
        customer_name: z.string().min(1),
        lines: z.array(
          z.object({
            line_id: z.string().min(1),
            description: z.string().min(1),
            quantity: z.number(),
            unit_price: z.number().min(0),
          }).passthrough()
        ),
      }).passthrough()
    ).max(10_000),
    config: z.object({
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
    margin_threshold_pct: z.number().min(0).max(95).optional(),
    price_fallback_markup: z.number().gt(0).max(10).optional(),
  });

  const parsed = reconcileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid reconciliation payload.",
      issues: parsed.error.issues.slice(0, 10),
    });
    return;
  }

  const config: Partial<ReconciliationRuleConfig> = {
    ...(parsed.data.config ?? {}),
    ...(typeof parsed.data.margin_threshold_pct === "number" ? { margin_threshold_pct: parsed.data.margin_threshold_pct } : {}),
    ...(typeof parsed.data.price_fallback_markup === "number" ? { price_fallback_markup: parsed.data.price_fallback_markup } : {}),
  };

  const reconciler = new Reconciler(
    parsed.data.catalog as unknown as CatalogItem[],
    parsed.data.po_lines as unknown as PurchaseOrderLine[],
    config
  );
  const result = reconciler.reconcile(
    parsed.data.jobs as unknown as Job[],
    parsed.data.movements as unknown as TruckStockMovement[],
    parsed.data.invoices as unknown as Invoice[]
  );
  const reportText = formatReport(result);
  res.json({ ...toReportPayload(result), report_text: reportText });
});

app.get("/api/reports/latest", (_req, res) => {
  res.json({
    ...toReportPayload(store.latest_result),
    report_text: store.latest_report_text,
  });
});

function parseExportFilters(query: Request["query"]): RecordFilterOptions | undefined {
  const job_id = typeof query.job_id === "string" && query.job_id.trim() ? query.job_id.trim() : undefined;
  const priority = typeof query.priority === "string" && query.priority.trim() ? query.priority.trim() : undefined;
  const flag = typeof query.flag === "string" && query.flag.trim() ? query.flag.trim() : undefined;
  const discrepancy_only = query.discrepancy_only === "true" || query.discrepancy_only === "1";
  if (!job_id && !priority && !flag && !discrepancy_only) return undefined;
  return { job_id, priority, flag, discrepancy_only };
}

app.get("/api/reports/latest.json", (req, res) => {
  const filters = parseExportFilters(req.query);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="reconciliation_result.json"');
  res.send(JSON.stringify(toReportPayload(store.latest_result, filters), null, 2));
});

app.get("/api/reports/latest.txt", (_req, res) => {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="reconciliation_report.txt"');
  res.send(store.latest_report_text);
});

app.get("/api/reports/latest.csv", (req, res) => {
  const filters = parseExportFilters(req.query);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="reconciliation_report.csv"');
  res.send(recordsToCsv(store.latest_result, filters));
});

app.get("/api/reports/latest.xlsx", async (_req, res) => {
  try {
    const buffer = await buildExcelReport(store);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="marginguard_executive_report.xlsx"'
    );
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: `Failed to generate Excel workbook: ${(err as Error).message}` });
  }
});

// Discrepancy recovery / resolution workflow
app.post("/api/discrepancies/resolve", (req, res) => {
  const schema = z.object({
    record_key: z.string().min(1),
    status: z.enum(["open", "recovered", "disputed", "resolved"]),
    recovered_amount: z.number().min(0).default(0),
    comment: z.string().max(400).default(""),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid resolution payload." });
    return;
  }
  const actor = getActor(req);
  const entry = store.resolveDiscrepancy(
    parsed.data.record_key,
    parsed.data.status as ResolutionStatus,
    parsed.data.recovered_amount,
    parsed.data.comment,
    actor.name,
    actor.role
  );
  res.json({ resolution: entry, snapshot: store.getDashboardSnapshot() });
});

// Jobs & Invoices
app.post("/api/jobs", (req, res) => {
  const schema = z.object({
    job_id: z.string().min(2).max(40),
    customer_name: z.string().min(1).max(120),
    status: z.enum(["open", "completed", "invoiced", "closed"]).default("open"),
    site: z.string().max(80).optional(),
    technician: z.string().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid job data." });
    return;
  }
  try {
    const actor = getActor(req);
    const job = store.createJob(
      { ...parsed.data, status: parsed.data.status as JobStatus, completed_at: new Date().toISOString() },
      actor.name,
      actor.role
    );
    res.status(201).json({ job, snapshot: store.getDashboardSnapshot() });
  } catch (err) {
    res.status(409).json({ error: (err as Error).message });
  }
});

app.get("/api/jobs/:jobId", (req, res) => {
  const jobId = req.params.jobId;
  const job = store.jobs.find((j) => j.job_id.toUpperCase() === jobId.toUpperCase());
  if (!job) {
    res.status(404).json({ error: `Job '${jobId}' not found.` });
    return;
  }
  const summary = store.latest_result.summary_by_job[job.job_id] ?? null;
  const records = store.latest_result.enriched_records.filter((r) => r.job_id === job.job_id);
  const invoices = store.invoices.filter((i) => i.job_id === job.job_id);
  const movements = store.movements.filter((m) => m.job_id === job.job_id);
  res.json({ job, summary, records, invoices, movements });
});

app.get("/api/audit", (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
  const action = typeof req.query.action === "string" && req.query.action.trim() ? req.query.action.trim().toLowerCase() : undefined;
  const entries = action
    ? store.audit_logs.filter((a) => a.action.toLowerCase().includes(action))
    : store.audit_logs;
  res.json({ total: entries.length, entries: entries.slice(0, limit) });
});

app.post("/api/invoices", (req, res) => {
  const schema = z.object({
    invoice_id: z.string().min(2).max(40),
    job_id: z.string().min(2).max(40),
    customer_name: z.string().min(1).max(120),
    invoice_date: z.string().min(8).max(20),
    currency: z.string().min(3).max(5).default("USD"),
    lines: z.array(
      z.object({
        line_id: z.string().min(1),
        part_number: z.string().nullable().optional(),
        description: z.string().min(1),
        quantity: z.number(),
        unit_price: z.number().min(0),
        unit_cost: z.number().min(0).nullable().optional(),
        is_part: z.boolean().default(true),
      })
    ).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid invoice payload.", issues: parsed.error.issues });
    return;
  }
  try {
    const actor = getActor(req);
    const inv: Invoice = {
      ...parsed.data,
      status: "draft",
      lines: parsed.data.lines.map((l) => ({ ...l, invoice_id: parsed.data.invoice_id })),
    };
    const created = store.createInvoice(inv, actor.name, actor.role);
    res.status(201).json({ invoice: created, snapshot: store.getDashboardSnapshot() });
  } catch (err) {
    res.status(409).json({ error: (err as Error).message });
  }
});

app.patch("/api/invoices/:id/status", (req, res) => {
  const schema = z.object({
    status: z.enum(["draft", "pending_approval", "approved", "issued", "partially_paid", "paid", "disputed", "void"]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid invoice status." });
    return;
  }
  try {
    const actor = getActor(req);
    const invoice = store.transitionInvoiceStatus(
      req.params.id,
      parsed.data.status as InvoiceStatus,
      actor.name,
      actor.role
    );
    res.json({ invoice, snapshot: store.getDashboardSnapshot() });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/invoices/:id/notes", (req, res) => {
  const schema = z.object({
    type: z.enum(["credit", "debit"]),
    amount: z.number().gt(0),
    reason: z.string().min(1).max(300),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid credit/debit note payload." });
    return;
  }
  try {
    const actor = getActor(req);
    const note = store.createCreditDebitNote(
      req.params.id,
      parsed.data.type,
      parsed.data.amount,
      parsed.data.reason,
      actor.name,
      actor.role
    );
    res.status(201).json({ note, snapshot: store.getDashboardSnapshot() });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Inventory actions
app.post("/api/inventory/transfer", (req, res) => {
  const schema = z.object({
    part_number: z.string().min(1),
    from_location: z.string().min(1),
    to_location: z.string().min(1),
    quantity: z.number().gt(0),
    reason: z.string().max(200).default("Field replenishment"),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid transfer payload." });
    return;
  }
  try {
    const actor = getActor(req);
    const transfer = store.transferStock(
      parsed.data.part_number,
      parsed.data.from_location,
      parsed.data.to_location,
      parsed.data.quantity,
      parsed.data.reason,
      actor.name,
      actor.role
    );
    res.status(201).json({ transfer, snapshot: store.getDashboardSnapshot() });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/inventory/adjust", (req, res) => {
  const schema = z.object({
    part_number: z.string().min(1),
    location: z.string().min(1),
    delta_qty: z.number().refine((v) => v !== 0),
    reason: z.string().max(200).default("Cycle count adjustment"),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid stock adjustment payload." });
    return;
  }
  try {
    const actor = getActor(req);
    const adjustment = store.adjustStock(
      parsed.data.part_number,
      parsed.data.location,
      parsed.data.delta_qty,
      parsed.data.reason,
      actor.name,
      actor.role
    );
    res.status(201).json({ adjustment, snapshot: store.getDashboardSnapshot() });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Purchase Orders
app.post("/api/purchase-orders/:poNumber/receive", (req, res) => {
  try {
    const actor = getActor(req);
    const po = store.receivePurchaseOrder(req.params.poNumber, actor.name, actor.role);
    res.json({ purchase_order: po, snapshot: store.getDashboardSnapshot() });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Data Import (preview & apply)
app.post("/api/import/preview", (req, res) => {
  const schema = z.object({
    dataset_type: z.enum(["catalog", "po_lines", "jobs", "movements", "invoices"]),
    format: z.enum(["csv", "json"]),
    raw_text: z.string().min(1).max(2_000_000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid import request." });
    return;
  }
  const dt = parsed.data.dataset_type;
  const existingKeys = store.getExistingKeys(dt);
  const preview = previewImport(dt, parsed.data.format, parsed.data.raw_text, existingKeys);
  res.json(preview);
});

app.post("/api/import/apply", (req, res) => {
  const schema = z.object({
    dataset_type: z.enum(["catalog", "po_lines", "jobs", "movements", "invoices"]),
    records: z.array(z.record(z.string(), z.unknown())).min(1).max(5_000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid import apply payload." });
    return;
  }
  const actor = getActor(req);
  const { dataset_type, records } = parsed.data;

  // Re-validate authoritatively on the server to prevent bypassing /api/import/preview
  const existingKeys = store.getExistingKeys(dataset_type);
  const recheck = previewImport(dataset_type, "json", JSON.stringify(records), existingKeys);
  if (recheck.parsed_records.length === 0) {
    store.recordImport(dataset_type, recheck.total_rows, 0, recheck.duplicate_rows, recheck.error_rows, actor.name, actor.role);
    res.status(400).json({
      error: "No valid unique records found to import.",
      errors: recheck.errors.slice(0, 10),
    });
    return;
  }

  const clean = recheck.parsed_records;
  if (dataset_type === "catalog") {
    store.catalog.push(...(clean as unknown as CatalogItem[]));
  } else if (dataset_type === "po_lines") {
    store.po_lines.push(...(clean as unknown as PurchaseOrderLine[]));
  } else if (dataset_type === "jobs") {
    store.jobs.push(...(clean as unknown as Job[]));
  } else if (dataset_type === "movements") {
    store.movements.push(...(clean as unknown as TruckStockMovement[]));
  } else if (dataset_type === "invoices") {
    store.invoices.push(...(clean as unknown as Invoice[]));
  }
  store.recordImport(
    dataset_type,
    recheck.total_rows,
    clean.length,
    recheck.duplicate_rows,
    recheck.error_rows,
    actor.name,
    actor.role
  );
  store.runReconciliation(undefined, actor.name, actor.role);
  store.logAudit(
    actor.name,
    actor.role,
    "data.import",
    dataset_type,
    String(clean.length),
    `Imported ${clean.length} server-validated ${dataset_type} record(s) (${recheck.duplicate_rows} dup, ${recheck.error_rows} err skipped).`
  );
  res.json({
    imported: clean.length,
    duplicates_skipped: recheck.duplicate_rows,
    errors_skipped: recheck.error_rows,
    snapshot: store.getDashboardSnapshot(),
  });
});

// Notifications
app.post("/api/notifications/:id/read", (req, res) => {
  store.read_notifications.add(req.params.id);
  res.json({ ok: true });
});

// Protected Administration Settings & Reset
app.put("/api/settings", requireAdminIfConfigured, (req, res) => {
  const actor = getActor(req);
  const schema = z.object({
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
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid settings payload." });
    return;
  }
  if (parsed.data.organization_name) store.settings.organization_name = parsed.data.organization_name;
  if (parsed.data.schedule_enabled !== undefined) store.settings.schedule_enabled = parsed.data.schedule_enabled;
  if (parsed.data.schedule_cron) store.settings.schedule_cron = parsed.data.schedule_cron;
  if (parsed.data.rules) store.settings.rules = { ...store.settings.rules, ...parsed.data.rules };
  if (parsed.data.alert_thresholds) store.settings.alert_thresholds = { ...store.settings.alert_thresholds, ...parsed.data.alert_thresholds };
  store.runReconciliation(undefined, actor.name, actor.role);
  store.logAudit(actor.name, actor.role, "settings.update", "org", "settings", "Updated organization reconciliation and alert settings.");
  res.json({ settings: store.settings, snapshot: store.getDashboardSnapshot() });
});

app.post("/api/reset", requireAdminIfConfigured, (req, res) => {
  const actor = getActor(req);
  store.resetToSample(actor.name, actor.role);
  res.json({ snapshot: store.getDashboardSnapshot() });
});

// Automation runner & execution log
app.post("/api/automation/run", (req, res) => {
  const actor = getActor(req);
  const run = store.runScheduledJob(actor.name, actor.role, "manual");
  res.json({ run, snapshot: store.getDashboardSnapshot() });
});

// Deterministic What-If Scenario Simulator (non-mutating)
app.post("/api/intelligence/simulate", (req, res) => {
  const schema = z.object({
    cost_inflation_pct: z.number().min(-50).max(100).default(5),
    recovery_rate_pct: z.number().min(0).max(100).default(70),
    price_fallback_markup: z.number().gt(0.5).max(10).default(store.settings.rules.price_fallback_markup),
    margin_threshold_pct: z.number().min(0).max(95).default(store.settings.rules.margin_threshold_pct),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid scenario parameters." });
    return;
  }
  const simulation = store.runScenario(parsed.data);
  res.json(simulation);
});

// Workspace Backup & Restore
app.get("/api/backup", requireAdminIfConfigured, (_req, res) => {
  const backup = store.exportBackup();
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="marginguard_backup.json"');
  res.send(JSON.stringify(backup, null, 2));
});

app.post("/api/restore", requireAdminIfConfigured, (req, res) => {
  const actor = getActor(req);
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      res.status(400).json({ error: "Invalid backup JSON object." });
      return;
    }
    store.restoreBackup(req.body as Record<string, unknown>, actor.name, actor.role);
    res.json({ ok: true, snapshot: store.getDashboardSnapshot() });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Gemini AI Intelligence Endpoints (server-side only, strictly advisory)
app.post("/api/ai/query", rateLimit(12), async (req, res) => {
  const schema = z.object({ question: z.string().min(3).max(600) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please enter a question between 3 and 600 characters." });
    return;
  }
  try {
    const answer = await askFinancialQuery(parsed.data.question, store.latest_result);
    res.json({ answer });
  } catch (err) {
    res.status(503).json({ error: (err as Error).message });
  }
});

app.post("/api/ai/summary", rateLimit(6), async (_req, res) => {
  try {
    const summary = await generateExecutiveSummary(store.latest_result);
    res.json({ summary });
  } catch (err) {
    res.status(503).json({ error: (err as Error).message });
  }
});


export default app;
