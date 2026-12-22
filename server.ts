import express, { Request, Response } from "express";
import path from "node:path";
import { Reconciler, formatReport, toReportPayload } from "./src/engine.js";
import { ReconciliationInput, ReconciliationResult } from "./src/models.js";
import { buildSample } from "./src/sampleData.js";

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

app.use(express.json({ limit: "2mb" }));

// In-memory store for the latest reconciliation run (seeded with demo on boot)
function runDemoReconciliation(): {
  result: ReconciliationResult;
  reportText: string;
  payload: ReturnType<typeof toReportPayload>;
} {
  const sample = buildSample();
  const reconciler = new Reconciler(sample.catalog, sample.po_lines);
  const result = reconciler.reconcile(
    sample.jobs,
    sample.movements,
    sample.invoices
  );
  return {
    result,
    reportText: formatReport(result),
    payload: toReportPayload(result),
  };
}

let latestRun = runDemoReconciliation();

// API Routes
app.get("/api/sample", (_req: Request, res: Response) => {
  res.json(buildSample());
});

app.get("/api/reconcile/demo", (_req: Request, res: Response) => {
  latestRun = runDemoReconciliation();
  res.json({
    ...latestRun.payload,
    report_text: latestRun.reportText,
  });
});

app.post("/api/reconcile", (req: Request, res: Response) => {
  const body = req.body as Partial<ReconciliationInput>;
  if (
    !body ||
    !Array.isArray(body.catalog) ||
    !Array.isArray(body.po_lines) ||
    !Array.isArray(body.jobs) ||
    !Array.isArray(body.movements) ||
    !Array.isArray(body.invoices)
  ) {
    res.status(400).json({
      error:
        "Invalid input: expected arrays for catalog, po_lines, jobs, movements, and invoices.",
    });
    return;
  }

  const marginThreshold =
    typeof body.margin_threshold_pct === "number" &&
    Number.isFinite(body.margin_threshold_pct)
      ? body.margin_threshold_pct
      : 20;
  const priceMarkup =
    typeof body.price_fallback_markup === "number" &&
    Number.isFinite(body.price_fallback_markup) &&
    body.price_fallback_markup > 0
      ? body.price_fallback_markup
      : 1.35;

  const reconciler = new Reconciler(
    body.catalog,
    body.po_lines,
    marginThreshold,
    priceMarkup
  );
  const result = reconciler.reconcile(body.jobs, body.movements, body.invoices);
  const reportText = formatReport(result);
  const payload = toReportPayload(result);

  latestRun = { result, reportText, payload };
  res.json({
    ...payload,
    report_text: reportText,
  });
});

app.get("/api/reports/latest", (_req: Request, res: Response) => {
  res.json({
    ...latestRun.payload,
    report_text: latestRun.reportText,
  });
});

app.get("/api/reports/latest.json", (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.send(JSON.stringify(latestRun.payload, null, 2));
});

app.get("/api/reports/latest.txt", (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.send(latestRun.reportText);
});

// Serve static web interface
const publicDir = path.join(process.cwd(), "public");
app.use(express.static(publicDir));

app.get("*", (_req: Request, res: Response) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`MarginGuard running at http://${HOST}:${PORT}`);
  console.log(latestRun.reportText);
});
