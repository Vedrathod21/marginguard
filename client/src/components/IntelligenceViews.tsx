import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download, Play, Printer, Send, Upload } from "lucide-react";
import { fmtCurrency, fmtPct, humanizeLabel, shortTime, statusTextColor } from "../format";
import { AuthState, DashboardSnapshot, RoleDefinition, ScenarioResult } from "../types";

interface BaseProps {
  snapshot: DashboardSnapshot;
  apiCall: <T>(url: string, opts?: RequestInit) => Promise<T>;
  onSnapshot: (s: DashboardSnapshot) => void;
  onError: (msg: string) => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: "#080F1D",
  border: "1px solid #252F3D",
  borderRadius: "10px",
  color: "#F4F3EF",
  fontSize: "12px",
};

export function IntelligenceView({
  snapshot,
  apiCall,
  onError,
}: {
  snapshot: DashboardSnapshot;
  apiCall: <T>(url: string, opts?: RequestInit) => Promise<T>;
  onError: (msg: string) => void;
}) {
  const currency = snapshot.reconciliation.config.currency;
  const fi = snapshot.financial_intelligence;
  const [costInflation, setCostInflation] = useState(5);
  const [recoveryRate, setRecoveryRate] = useState(70);
  const [markup, setMarkup] = useState(snapshot.reconciliation.config.price_fallback_markup);
  const [marginThreshold, setMarginThreshold] = useState(snapshot.reconciliation.config.margin_threshold_pct);
  const [simResult, setSimResult] = useState<ScenarioResult | null>(null);
  const [simBusy, setSimBusy] = useState(false);

  const runSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimBusy(true);
    try {
      const res = await apiCall<ScenarioResult>("/api/intelligence/simulate", {
        method: "POST",
        body: JSON.stringify({
          cost_inflation_pct: costInflation,
          recovery_rate_pct: recoveryRate,
          price_fallback_markup: markup,
          margin_threshold_pct: marginThreshold,
        }),
      });
      setSimResult(res);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSimBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="cd-micro text-[10px] text-[#C8A96B]">05 · The Vision · Financial Intelligence</div>
        <h1 className="cd-heading text-3xl sm:text-4xl font-normal text-[#F4F3EF] mt-1">
          Financial intelligence and analytics
        </h1>
        <p className="mt-1 text-sm text-[#929CAB]">
          Customer, technician, and product profitability derived strictly from authoritative decimal math
        </p>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="cd-card cd-card-interactive p-6">
          <div className="cd-micro text-[10px] text-[#929CAB]">30-Day Projected Revenue</div>
          <div className="mt-2 text-2xl font-medium tabular text-[#F4F3EF]">
            {fmtCurrency(fi.forecast_30d.projected_revenue, currency)}
          </div>
          <p className="mt-1.5 text-xs text-[#929CAB]">{fi.forecast_30d.basis}</p>
        </div>
        <div className="cd-card cd-card-interactive p-6">
          <div className="cd-micro text-[10px] text-[#929CAB]">30-Day Projected Gross Profit</div>
          <div className="mt-2 text-2xl font-medium tabular text-[#6EE7B7]">
            {fmtCurrency(fi.forecast_30d.projected_gross_profit, currency)}
          </div>
          <p className="mt-1.5 text-xs text-[#929CAB]">Based on current gross margin rate</p>
        </div>
        <div className="cd-card cd-card-interactive p-6">
          <div className="cd-micro text-[10px] text-[#929CAB]">30-Day Leakage Risk if Unfixed</div>
          <div className="mt-2 text-2xl font-medium tabular text-[#C8A96B]">
            {fmtCurrency(fi.forecast_30d.projected_leakage_if_unfixed, currency)}
          </div>
          <p className="mt-1.5 text-xs text-[#929CAB]">Annualized recovery opportunity</p>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="cd-card p-6">
          <h2 className="cd-heading text-xl font-medium text-[#F4F3EF] mb-4">Customer profitability</h2>
          <div className="h-[245px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={fi.customers}>
                <CartesianGrid strokeDasharray="3 3" stroke="#252F3D" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#AAB7C8" }} axisLine={{ stroke: "#252F3D" }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#929CAB" }} axisLine={false} tickLine={false} tickFormatter={(v) => `$${v}`} />
                <Tooltip
                  formatter={(v) => fmtCurrency(typeof v === "number" ? v : Number(v ?? 0), currency)}
                  contentStyle={TOOLTIP_STYLE}
                  cursor={{ fill: "rgba(217, 224, 232, 0.04)" }}
                />
                <Bar dataKey="revenue" name="Revenue" fill="#315D91" radius={[4, 4, 0, 0]} />
                <Bar dataKey="gross_profit" name="Gross Profit" fill="#AAB7C8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="leakage" name="Leakage" fill="#C8A96B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="cd-card overflow-hidden">
          <div className="px-6 py-4 border-b border-[#252F3D] cd-heading text-xl font-medium text-[#F4F3EF]">
            Technician profitability
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                  <th className="py-3 px-4 font-medium">Technician</th>
                  <th className="py-3 px-4 font-medium text-right">Jobs</th>
                  <th className="py-3 px-4 font-medium text-right">Revenue</th>
                  <th className="py-3 px-4 font-medium text-right">Profit</th>
                  <th className="py-3 px-4 font-medium text-right">Leakage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252F3D]/70">
                {fi.technicians.map((t) => (
                  <tr key={t.key} className="hover:bg-[#101827]/70 transition-colors">
                    <td className="py-3 px-4 font-medium text-[#F4F3EF]">{t.label}</td>
                    <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{t.jobs}</td>
                    <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{fmtCurrency(t.revenue, currency)}</td>
                    <td className="py-3 px-4 text-right tabular text-[#6EE7B7]">{fmtCurrency(t.gross_profit, currency)}</td>
                    <td className="py-3 px-4 text-right tabular text-[#C8A96B]">{fmtCurrency(t.leakage, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className="cd-card overflow-hidden">
        <div className="px-6 py-4 border-b border-[#252F3D] cd-heading text-xl font-medium text-[#F4F3EF]">
          Product-wise profitability and leakage
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                <th className="py-3 px-4 font-medium">Part</th>
                <th className="py-3 px-4 font-medium">Description</th>
                <th className="py-3 px-4 font-medium text-right">Used</th>
                <th className="py-3 px-4 font-medium text-right">Invoiced</th>
                <th className="py-3 px-4 font-medium text-right">Revenue</th>
                <th className="py-3 px-4 font-medium text-right">Gross Profit</th>
                <th className="py-3 px-4 font-medium text-right">Margin</th>
                <th className="py-3 px-4 font-medium text-right">Leakage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252F3D]/70">
              {fi.products.map((p) => (
                <tr key={p.part_number} className="hover:bg-[#101827]/70 transition-colors">
                  <td className="py-3 px-4 tabular font-medium text-[#F4F3EF]">{p.part_number}</td>
                  <td className="py-3 px-4 text-[#D9E0E8]">{p.description}</td>
                  <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{p.qty_used}</td>
                  <td className="py-3 px-4 text-right tabular text-[#929CAB]">{p.qty_invoiced}</td>
                  <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{fmtCurrency(p.revenue, currency)}</td>
                  <td className="py-3 px-4 text-right tabular text-[#6EE7B7]">{fmtCurrency(p.gross_profit, currency)}</td>
                  <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{fmtPct(p.margin_pct)}</td>
                  <td className={`py-3 px-4 text-right tabular font-medium ${p.leakage > 0 ? "text-[#C8A96B]" : "text-[#5B6779]"}`}>
                    {p.leakage > 0 ? fmtCurrency(p.leakage, currency) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Deterministic What-If Scenario Simulator */}
      <section className="cd-card p-6 space-y-5">
        <div>
          <div className="cd-micro text-[10px] text-[#C8A96B]">Simulation Lab · Non-Mutating</div>
          <h2 className="cd-heading text-2xl font-medium text-[#F4F3EF] mt-0.5">
            What-if scenario simulator
          </h2>
          <p className="text-xs text-[#929CAB] mt-0.5">
            Compare Best, Expected, and Worst cases deterministically without modifying live ledger records
          </p>
        </div>
        <form onSubmit={runSimulation} className="grid grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <label className="block text-xs text-[#929CAB]">
            <span className="block mb-1.5 cd-micro text-[10px]">Cost Inflation (%)</span>
            <input
              type="number"
              step="0.5"
              min={-50}
              max={100}
              value={costInflation}
              onChange={(e) => setCostInflation(Number(e.target.value))}
              className="w-full h-9 px-3 cd-input text-sm tabular"
            />
          </label>
          <label className="block text-xs text-[#929CAB]">
            <span className="block mb-1.5 cd-micro text-[10px]">Leakage Recovery (%)</span>
            <input
              type="number"
              step="1"
              min={0}
              max={100}
              value={recoveryRate}
              onChange={(e) => setRecoveryRate(Number(e.target.value))}
              className="w-full h-9 px-3 cd-input text-sm tabular"
            />
          </label>
          <label className="block text-xs text-[#929CAB]">
            <span className="block mb-1.5 cd-micro text-[10px]">Fallback Markup (×)</span>
            <input
              type="number"
              step="0.05"
              min={0.6}
              max={10}
              value={markup}
              onChange={(e) => setMarkup(Number(e.target.value))}
              className="w-full h-9 px-3 cd-input text-sm tabular"
            />
          </label>
          <label className="block text-xs text-[#929CAB]">
            <span className="block mb-1.5 cd-micro text-[10px]">Margin Alert (%)</span>
            <input
              type="number"
              step="1"
              min={0}
              max={95}
              value={marginThreshold}
              onChange={(e) => setMarginThreshold(Number(e.target.value))}
              className="w-full h-9 px-3 cd-input text-sm tabular"
            />
          </label>
          <button
            type="submit"
            disabled={simBusy}
            className="h-9 px-4 cd-btn-primary text-[11px] cd-micro font-medium cursor-pointer disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" />
            {simBusy ? "Simulating…" : "Run Simulation"}
          </button>
        </form>

        {simResult && (
          <div className="space-y-2.5 pt-3 border-t border-[#252F3D]">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                    <th className="py-2.5 px-4 font-medium">Scenario</th>
                    <th className="py-2.5 px-4 font-medium text-right">Adj. Revenue</th>
                    <th className="py-2.5 px-4 font-medium text-right">Cost</th>
                    <th className="py-2.5 px-4 font-medium text-right">Gross Profit</th>
                    <th className="py-2.5 px-4 font-medium text-right">Margin</th>
                    <th className="py-2.5 px-4 font-medium text-right">Recovered</th>
                    <th className="py-2.5 px-4 font-medium text-right">Net Impact</th>
                    <th className="py-2.5 px-4 font-medium text-right">Alerts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252F3D]/70">
                  {simResult.cases.map((c) => (
                    <tr key={c.name} className="hover:bg-[#101827]/70 transition-colors">
                      <td className="py-2.5 px-4 font-medium text-[#F4F3EF]">{c.name}</td>
                      <td className="py-2.5 px-4 text-right tabular text-[#D9E0E8]">{fmtCurrency(c.revenue, currency)}</td>
                      <td className="py-2.5 px-4 text-right tabular text-[#929CAB]">{fmtCurrency(c.cost, currency)}</td>
                      <td className="py-2.5 px-4 text-right tabular text-[#F4F3EF]">{fmtCurrency(c.gross_profit, currency)}</td>
                      <td className="py-2.5 px-4 text-right tabular text-[#D9E0E8]">{fmtPct(c.gross_margin_pct)}</td>
                      <td className="py-2.5 px-4 text-right tabular text-[#6EE7B7]">{fmtCurrency(c.recovered, currency)}</td>
                      <td className={`py-2.5 px-4 text-right tabular font-medium ${c.net_profit_impact >= 0 ? "text-[#6EE7B7]" : "text-[#F87171]"}`}>
                        {c.net_profit_impact >= 0 ? "+" : ""}{fmtCurrency(c.net_profit_impact, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular text-[#D9E0E8]">{c.margin_alerts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-[#929CAB]">{simResult.disclaimer}</p>
          </div>
        )}
      </section>
    </div>
  );
}

export function ReportsAndImportView({ snapshot, apiCall, onSnapshot, onError }: BaseProps) {
  const [datasetType, setDatasetType] = useState<"catalog" | "po_lines" | "jobs" | "movements">("movements");
  const [format, setFormat] = useState<"csv" | "json">("csv");
  const [rawText, setRawText] = useState(
    "movement_id,job_id,part_number,quantity,issued_at,technician\nM-099,JOB-1001,WPR-22,1,2025-12-06T09:00:00Z,T. Reyes"
  );
  const [filterJob, setFilterJob] = useState("");
  const [filterPriority, setFilterPriority] = useState("");
  const [discrepancyOnly, setDiscrepancyOnly] = useState(false);
  const [preview, setPreview] = useState<{
    total_rows: number;
    valid_rows: number;
    duplicate_rows: number;
    error_rows: number;
    errors: Array<{ row: number; field: string; message: string }>;
    parsed_records: Record<string, unknown>[];
  } | null>(null);

  const exportParams = new URLSearchParams();
  if (filterJob) exportParams.set("job_id", filterJob);
  if (filterPriority) exportParams.set("priority", filterPriority);
  if (discrepancyOnly) exportParams.set("discrepancy_only", "true");
  const filterQuery = exportParams.toString() ? `?${exportParams.toString()}` : "";

  const handlePreview = async () => {
    try {
      const res = await apiCall<NonNullable<typeof preview>>("/api/import/preview", {
        method: "POST",
        body: JSON.stringify({ dataset_type: datasetType, format, raw_text: rawText }),
      });
      setPreview(res);
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleApply = async () => {
    if (!preview || preview.parsed_records.length === 0) return;
    try {
      const res = await apiCall<{ snapshot: DashboardSnapshot }>("/api/import/apply", {
        method: "POST",
        body: JSON.stringify({ dataset_type: datasetType, records: preview.parsed_records }),
      });
      onSnapshot(res.snapshot);
      setPreview(null);
    } catch (err) {
      onError((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="cd-micro text-[10px] text-[#C8A96B]">06 · The Legacy · Records & Exchange</div>
          <h1 className="cd-heading text-3xl sm:text-4xl font-normal text-[#F4F3EF] mt-1">
            Reports and data import
          </h1>
          <p className="mt-1 text-sm text-[#929CAB]">
            Export audit-ready reports or validate bulk CSV/JSON uploads before importing
          </p>
        </div>
        <div className="flex flex-wrap gap-2 no-print">
          <a href="/api/reports/latest.xlsx" className="cd-btn-secondary px-3 py-2 text-[11px] cd-micro font-medium">
            <Download className="w-3.5 h-3.5 text-[#C8A96B]" /> Excel
          </a>
          <a href={`/api/reports/latest.csv${filterQuery}`} className="cd-btn-secondary px-3 py-2 text-[11px] cd-micro font-medium">
            <Download className="w-3.5 h-3.5" /> CSV{filterQuery ? "*" : ""}
          </a>
          <a href={`/api/reports/latest.json${filterQuery}`} className="cd-btn-secondary px-3 py-2 text-[11px] cd-micro font-medium">
            <Download className="w-3.5 h-3.5" /> JSON{filterQuery ? "*" : ""}
          </a>
          <a href="/api/reports/latest.txt" className="cd-btn-secondary px-3 py-2 text-[11px] cd-micro font-medium">
            <Download className="w-3.5 h-3.5" /> TXT
          </a>
          <button type="button" onClick={() => window.print()} className="cd-btn-primary px-3.5 py-2 text-[11px] cd-micro font-medium cursor-pointer">
            <Printer className="w-3.5 h-3.5" /> Print PDF
          </button>
        </div>
      </div>

      <section className="cd-card px-5 py-3.5 flex flex-wrap items-center gap-3 text-xs no-print">
        <span className="cd-micro text-[10px] text-[#C8A96B]">Export Filters (CSV & JSON)</span>
        <select
          value={filterJob}
          onChange={(e) => setFilterJob(e.target.value)}
          className="h-8 px-2.5 cd-input text-xs"
        >
          <option value="">All jobs</option>
          {snapshot.jobs.map((j) => (
            <option key={j.job_id} value={j.job_id}>{j.job_id}</option>
          ))}
        </select>
        <select
          value={filterPriority}
          onChange={(e) => setFilterPriority(e.target.value)}
          className="h-8 px-2.5 cd-input text-xs"
        >
          <option value="">All priorities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <label className="inline-flex items-center gap-1.5 text-[#D9E0E8] cursor-pointer">
          <input
            type="checkbox"
            checked={discrepancyOnly}
            onChange={(e) => setDiscrepancyOnly(e.target.checked)}
          />
          Discrepancies only
        </label>
        <span className="ml-auto text-[#929CAB]">Excel workbook exports 6 sheets (write-only for archive safety).</span>
      </section>

      <section className="cd-card p-6 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="cd-heading text-xl font-medium text-[#F4F3EF]">
            Bulk data import with validation preview
          </h2>
          <div className="flex items-center gap-2">
            <select
              value={datasetType}
              onChange={(e) => setDatasetType(e.target.value as typeof datasetType)}
              className="h-8 px-2.5 cd-input text-xs"
            >
              <option value="movements">Truck stock movements</option>
              <option value="catalog">Catalog items</option>
              <option value="po_lines">PO lines</option>
              <option value="jobs">Jobs</option>
            </select>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as typeof format)}
              className="h-8 px-2.5 cd-input text-xs"
            >
              <option value="csv">CSV</option>
              <option value="json">JSON</option>
            </select>
          </div>
        </div>
        <textarea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          rows={5}
          className="w-full p-3.5 cd-input text-xs tabular"
        />
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handlePreview}
            className="cd-btn-secondary px-4 py-2 text-[11px] cd-micro font-medium cursor-pointer"
          >
            Validate & Preview
          </button>
          {preview && preview.valid_rows > 0 && (
            <button
              type="button"
              onClick={handleApply}
              className="cd-btn-primary px-4 py-2 text-[11px] cd-micro font-medium cursor-pointer"
            >
              Import {preview.valid_rows} Valid Record(s)
            </button>
          )}
        </div>
        {preview && (
          <div className="border-t border-[#252F3D] pt-3 text-xs space-y-1.5">
            <div className="text-[#D9E0E8]">
              Total rows: <strong className="tabular">{preview.total_rows}</strong> · Valid: <strong className="text-[#6EE7B7] tabular">{preview.valid_rows}</strong> · Duplicates: <strong className="text-[#C8A96B] tabular">{preview.duplicate_rows}</strong> · Errors: <strong className="text-[#F87171] tabular">{preview.error_rows}</strong>
            </div>
            {preview.errors.slice(0, 5).map((err, i) => (
              <div key={i} className="text-[#F87171]">
                Row {err.row} ({err.field}): {err.message}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="cd-card overflow-hidden no-print">
        <div className="px-6 py-4 border-b border-[#252F3D] cd-heading text-xl font-medium text-[#F4F3EF]">
          Import history ({snapshot.import_history.length})
        </div>
        {snapshot.import_history.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#929CAB]">
            No bulk imports applied yet. Validate and import CSV or JSON records above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                  <th className="py-2.5 px-4 font-medium">Import ID</th>
                  <th className="py-2.5 px-4 font-medium">Timestamp</th>
                  <th className="py-2.5 px-4 font-medium">Dataset</th>
                  <th className="py-2.5 px-4 font-medium">Actor</th>
                  <th className="py-2.5 px-4 font-medium text-right">Imported</th>
                  <th className="py-2.5 px-4 font-medium text-right">Duplicates</th>
                  <th className="py-2.5 px-4 font-medium text-right">Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252F3D]/70">
                {snapshot.import_history.map((imp) => (
                  <tr key={imp.import_id} className="hover:bg-[#101827]/70 transition-colors">
                    <td className="py-2.5 px-4 tabular font-medium text-[#F4F3EF]">{imp.import_id}</td>
                    <td className="py-2.5 px-4 tabular text-[#929CAB] whitespace-nowrap">{shortTime(imp.timestamp)}</td>
                    <td className="py-2.5 px-4 text-[#D9E0E8]">{humanizeLabel(imp.dataset_type)}</td>
                    <td className="py-2.5 px-4 text-[#D9E0E8]">{imp.actor}</td>
                    <td className="py-2.5 px-4 text-right tabular text-[#6EE7B7]">{imp.imported_rows}</td>
                    <td className="py-2.5 px-4 text-right tabular text-[#C8A96B]">{imp.duplicate_rows}</td>
                    <td className="py-2.5 px-4 text-right tabular text-[#F87171]">{imp.error_rows}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cd-card overflow-hidden">
        <div className="px-6 py-4 border-b border-[#252F3D] cd-heading text-xl font-medium text-[#F4F3EF]">
          Executive reconciliation report
        </div>
        <pre className="p-6 overflow-x-auto text-xs tabular leading-relaxed text-[#D9E0E8]">
          {snapshot.reconciliation.report_text}
        </pre>
      </section>
    </div>
  );
}

export function AIAnalystView({ apiCall }: { apiCall: <T>(url: string, opts?: RequestInit) => Promise<T> }) {
  const [question, setQuestion] = useState("Which jobs have the highest revenue leakage and what actions should finance take first?");
  const [response, setResponse] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const ask = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await apiCall<{ answer: string }>("/api/ai/query", {
        method: "POST",
        body: JSON.stringify({ question }),
      });
      setResponse(res.answer);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const summarize = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await apiCall<{ summary: string }>("/api/ai/summary", { method: "POST" });
      setResponse(res.summary);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="cd-micro text-[10px] text-[#C8A96B]">05 · The Vision · Advisory Intelligence</div>
        <h1 className="cd-heading text-3xl sm:text-4xl font-normal text-[#F4F3EF] mt-1">
          AI financial analyst
        </h1>
        <p className="mt-1 text-sm text-[#929CAB]">
          Advisory analysis grounded in the deterministic reconciliation snapshot. Calculations remain strictly server-authoritative.
        </p>
      </div>

      <form onSubmit={ask} className="cd-card p-6 space-y-4">
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={3}
          placeholder="Ask about missed billables, supplier variances, or margin erosion…"
          className="w-full p-3.5 cd-input text-sm"
        />
        <div className="flex flex-wrap gap-2.5">
          <button
            type="submit"
            disabled={busy}
            className="cd-btn-primary px-4 py-2 text-[11px] cd-micro font-medium cursor-pointer disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            {busy ? "Analyzing…" : "Ask Analyst"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={summarize}
            className="cd-btn-secondary px-4 py-2 text-[11px] cd-micro font-medium cursor-pointer disabled:opacity-60"
          >
            Generate Executive Summary
          </button>
        </div>

        {error && (
          <div className="p-3.5 bg-[#2A1015]/80 border border-[#F87171]/40 rounded-[10px] text-xs text-[#FECACA]">
            {error}
          </div>
        )}
        {response && (
          <div className="border-t border-[#252F3D] pt-4 text-sm whitespace-pre-wrap leading-relaxed text-[#D9E0E8]">
            {response}
          </div>
        )}
      </form>
    </div>
  );
}

export function NotificationsView({ snapshot, apiCall, onSnapshot, onError }: BaseProps) {
  const [runningJob, setRunningJob] = useState(false);
  const currency = snapshot.reconciliation.config.currency;

  const markRead = async (id: string) => {
    try {
      await apiCall(`/api/notifications/${encodeURIComponent(id)}/read`, { method: "POST" });
      onSnapshot({
        ...snapshot,
        notifications: snapshot.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
      });
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const triggerAutomation = async () => {
    setRunningJob(true);
    try {
      const res = await apiCall<{ snapshot: DashboardSnapshot }>("/api/automation/run", { method: "POST" });
      onSnapshot(res.snapshot);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setRunningJob(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="cd-micro text-[10px] text-[#C8A96B]">06 · The Legacy · Watchtower</div>
          <h1 className="cd-heading text-3xl sm:text-4xl font-normal text-[#F4F3EF] mt-1">
            Alerts and notifications
          </h1>
          <p className="mt-1 text-sm text-[#929CAB]">
            Real alerts generated from leakage, low inventory, dead stock, and supplier price variance
          </p>
        </div>
        <button
          type="button"
          disabled={runningJob}
          onClick={triggerAutomation}
          className="cd-btn-primary px-4 py-2 text-[11px] cd-micro font-medium cursor-pointer disabled:opacity-60"
        >
          <Play className="w-3.5 h-3.5" />
          {runningJob ? "Running Job…" : "Run Job Now"}
        </button>
      </div>

      <div className="cd-card divide-y divide-[#252F3D]/70 overflow-hidden">
        {snapshot.notifications.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#929CAB]">No active alerts.</div>
        ) : (
          snapshot.notifications.map((n) => (
            <div key={n.id} className={`p-5 flex flex-wrap items-start justify-between gap-4 ${n.read ? "opacity-55" : ""}`}>
              <div>
                <div className="flex items-center gap-2 cd-micro text-[10px]">
                  <span className={`font-medium ${statusTextColor(n.severity)}`}>{humanizeLabel(n.severity)}</span>
                  <span className="text-[#5B6779]">·</span>
                  <span className="text-[#929CAB]">{humanizeLabel(n.category)}</span>
                  <span className="text-[#5B6779]">·</span>
                  <span className="tabular text-[#D9E0E8]">{n.entity_ref}</span>
                </div>
                <div className="mt-1.5 text-sm font-medium text-[#F4F3EF]">{n.title}</div>
                <div className="text-xs text-[#929CAB] mt-0.5">{n.detail}</div>
              </div>
              {!n.read && (
                <button
                  type="button"
                  onClick={() => markRead(n.id)}
                  className="cd-micro text-[10px] font-medium text-[#C8A96B] hover:underline cursor-pointer"
                >
                  Mark Read
                </button>
              )}
            </div>
          ))
        )}
      </div>

      <section className="cd-card overflow-hidden">
        <div className="px-6 py-4 border-b border-[#252F3D] flex flex-wrap items-center justify-between gap-2">
          <h2 className="cd-heading text-xl font-medium text-[#F4F3EF]">Automation execution log</h2>
          <span className="cd-micro text-[10px] text-[#929CAB]">
            {snapshot.settings.schedule_enabled ? "Enabled" : "Paused"} · {snapshot.settings.schedule_cron}
          </span>
        </div>
        {snapshot.automation_runs.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#929CAB]">
            No automation executions recorded yet. Click "Run Job Now" to execute and log a reconciliation run.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                  <th className="py-2.5 px-4 font-medium">Execution ID</th>
                  <th className="py-2.5 px-4 font-medium">Started</th>
                  <th className="py-2.5 px-4 font-medium">Trigger</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Duration</th>
                  <th className="py-2.5 px-4 font-medium text-right">Records</th>
                  <th className="py-2.5 px-4 font-medium text-right">Leakage</th>
                  <th className="py-2.5 px-4 font-medium">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252F3D]/70">
                {snapshot.automation_runs.map((run) => (
                  <tr key={run.execution_id} className="hover:bg-[#101827]/70 transition-colors">
                    <td className="py-2.5 px-4 tabular font-medium text-[#F4F3EF]">{run.execution_id}</td>
                    <td className="py-2.5 px-4 tabular text-[#929CAB] whitespace-nowrap">{shortTime(run.started_at)}</td>
                    <td className="py-2.5 px-4 text-[#D9E0E8]">{humanizeLabel(run.trigger)}</td>
                    <td className={`py-2.5 px-4 cd-micro text-[10px] font-medium ${run.status === "succeeded" ? "text-[#6EE7B7]" : "text-[#F87171]"}`}>
                      {humanizeLabel(run.status)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular text-[#D9E0E8]">{run.duration_ms} ms</td>
                    <td className="py-2.5 px-4 text-right tabular text-[#D9E0E8]">{run.records_processed}</td>
                    <td className="py-2.5 px-4 text-right tabular text-[#C8A96B]">{fmtCurrency(run.leakage_detected, currency)}</td>
                    <td className="py-2.5 px-4 text-[#929CAB]">{run.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

interface AdminProps extends BaseProps {
  auth: AuthState | null;
  authToken: string | null;
  roles: RoleDefinition[];
  onAuthChange: (token: string | null, next: AuthState) => void;
}

export function AdminView({ snapshot, auth, authToken, roles, apiCall, onSnapshot, onError, onAuthChange }: AdminProps) {
  const [password, setPassword] = useState("");
  const [userName, setUserName] = useState("Finance Admin");
  const [orgName, setOrgName] = useState(snapshot.settings.organization_name);
  const [scheduleEnabled, setScheduleEnabled] = useState(snapshot.settings.schedule_enabled);
  const [scheduleCron, setScheduleCron] = useState(snapshot.settings.schedule_cron);
  const [lowStockEnabled, setLowStockEnabled] = useState(snapshot.settings.alert_thresholds.low_stock_enabled);
  const [supplierHikePct, setSupplierHikePct] = useState(snapshot.settings.alert_thresholds.supplier_price_hike_pct);
  const [minMarginPct, setMinMarginPct] = useState(snapshot.settings.alert_thresholds.min_margin_alert_pct);
  const [leakageAlertAmt, setLeakageAlertAmt] = useState(snapshot.settings.alert_thresholds.leakage_alert_amount);
  const [restoreJson, setRestoreJson] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const endpoint = auth?.needs_initial_claim ? "/api/auth/claim" : "/api/auth/login";
      const res = await apiCall<{ token: string; user: string; role: string }>(endpoint, {
        method: "POST",
        body: JSON.stringify({ password, user: userName }),
      });
      onAuthChange(res.token, {
        env_passcode_configured: auth?.env_passcode_configured ?? false,
        admin_claimed: true,
        needs_initial_claim: false,
        authenticated: true,
        user: res.user,
        role: res.role,
      });
      setPassword("");
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await apiCall("/api/auth/logout", { method: "POST" });
    onAuthChange(null, {
      ...(auth ?? { env_passcode_configured: false, admin_claimed: true, needs_initial_claim: false }),
      authenticated: false,
      user: null,
      role: null,
    });
  };

  const handleSaveOrg = async () => {
    setStatusMsg("");
    try {
      const res = await apiCall<{ snapshot: DashboardSnapshot }>("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          organization_name: orgName,
          schedule_enabled: scheduleEnabled,
          schedule_cron: scheduleCron,
          alert_thresholds: {
            low_stock_enabled: lowStockEnabled,
            supplier_price_hike_pct: supplierHikePct,
            min_margin_alert_pct: minMarginPct,
            leakage_alert_amount: leakageAlertAmt,
          },
        }),
      });
      onSnapshot(res.snapshot);
      setStatusMsg("Organization settings and alert thresholds saved.");
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleDownloadBackup = async () => {
    setStatusMsg("");
    try {
      const headers = new Headers();
      if (authToken) headers.set("Authorization", `Bearer ${authToken}`);
      const res = await fetch("/api/backup", { headers });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error || `Backup failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "marginguard_backup.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMsg("Backup file downloaded.");
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleRestoreBackup = async () => {
    setStatusMsg("");
    try {
      const parsed = JSON.parse(restoreJson);
      const res = await apiCall<{ snapshot: DashboardSnapshot }>("/api/restore", {
        method: "POST",
        body: JSON.stringify(parsed),
      });
      onSnapshot(res.snapshot);
      setRestoreJson("");
      setStatusMsg("Workspace restored from backup snapshot.");
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRestoreJson(text);
    e.target.value = "";
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="cd-micro text-[10px] text-[#C8A96B]">07 · The Connection · Digital Sovereignty</div>
        <h1 className="cd-heading text-3xl sm:text-4xl font-normal text-[#F4F3EF] mt-1">
          Administration and audit log
        </h1>
        <p className="mt-1 text-sm text-[#929CAB]">
          Enterprise role-based access control, session security, backup/restore, and immutable change history
        </p>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="cd-card p-6 space-y-4">
          <h2 className="cd-heading text-xl font-medium text-[#F4F3EF]">Administrator session</h2>
          {auth?.authenticated ? (
            <div className="space-y-3 text-sm">
              <div className="text-[#D9E0E8]">
                Signed in as <strong className="text-[#F4F3EF]">{auth.user}</strong>
                <span className="mx-2 text-[#C8A96B]">·</span>
                <span className="cd-micro text-[10px] text-[#C8A96B]">{humanizeLabel(auth.role)}</span>
              </div>
              <div className="flex gap-2">
                <input
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="flex-1 h-9 px-3 cd-input text-sm"
                />
                <button
                  type="button"
                  onClick={handleSaveOrg}
                  className="cd-btn-primary px-4 h-9 text-[11px] cd-micro font-medium cursor-pointer"
                >
                  Save Org
                </button>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="cd-micro text-[10px] font-medium text-[#F87171] hover:underline cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <form onSubmit={handleAuth} className="space-y-3">
              <p className="text-xs text-[#929CAB]">
                {auth?.needs_initial_claim
                  ? "First-run setup: claim an administrator password (minimum 8 characters) to unlock protected org settings, backups, and dataset resets."
                  : "Sign in with your administrator password to modify protected organization settings."}
              </p>
              <input
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="Display name"
                className="w-full h-9 px-3 cd-input text-sm"
              />
              <input
                type="password"
                required
                minLength={auth?.needs_initial_claim ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={auth?.needs_initial_claim ? "Create admin password (8+ chars)" : "Administrator password"}
                className="w-full h-9 px-3 cd-input text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="cd-btn-primary px-4 py-2 text-[11px] cd-micro font-medium cursor-pointer"
              >
                {auth?.needs_initial_claim ? "Claim Admin Account" : "Sign In"}
              </button>
            </form>
          )}
        </div>

        <div className="cd-card overflow-hidden">
          <div className="px-6 py-4 border-b border-[#252F3D] cd-heading text-xl font-medium text-[#F4F3EF]">
            RBAC permission matrix
          </div>
          <div className="divide-y divide-[#252F3D]/70 max-h-[280px] overflow-y-auto">
            {roles.map((r) => (
              <div key={r.role} className="px-6 py-3 text-xs">
                <div className="font-semibold text-[#F4F3EF]">{r.label}</div>
                <div className="text-[#929CAB] mt-0.5">{r.description}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="cd-card p-6 space-y-4">
          <div>
            <h2 className="cd-heading text-xl font-medium text-[#F4F3EF]">Alert thresholds and schedule</h2>
            <p className="text-xs text-[#929CAB] mt-0.5">
              Configure automated notification triggers and reconciliation cadence
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="block text-[#929CAB]">
              <span className="block mb-1.5 cd-micro text-[10px]">Supplier Price Hike (%)</span>
              <input
                type="number"
                step="0.5"
                min={0}
                max={100}
                value={supplierHikePct}
                onChange={(e) => setSupplierHikePct(Number(e.target.value))}
                className="w-full h-9 px-3 cd-input text-sm tabular"
              />
            </label>
            <label className="block text-[#929CAB]">
              <span className="block mb-1.5 cd-micro text-[10px]">Min Margin Alert (%)</span>
              <input
                type="number"
                step="1"
                min={0}
                max={95}
                value={minMarginPct}
                onChange={(e) => setMinMarginPct(Number(e.target.value))}
                className="w-full h-9 px-3 cd-input text-sm tabular"
              />
            </label>
            <label className="block text-[#929CAB]">
              <span className="block mb-1.5 cd-micro text-[10px]">Leakage Threshold ($)</span>
              <input
                type="number"
                step="1"
                min={0}
                value={leakageAlertAmt}
                onChange={(e) => setLeakageAlertAmt(Number(e.target.value))}
                className="w-full h-9 px-3 cd-input text-sm tabular"
              />
            </label>
            <label className="block text-[#929CAB]">
              <span className="block mb-1.5 cd-micro text-[10px]">Schedule Cron</span>
              <input
                value={scheduleCron}
                onChange={(e) => setScheduleCron(e.target.value)}
                className="w-full h-9 px-3 cd-input text-sm tabular"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs text-[#D9E0E8]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={lowStockEnabled}
                onChange={(e) => setLowStockEnabled(e.target.checked)}
              />
              Low-stock alerts enabled
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={scheduleEnabled}
                onChange={(e) => setScheduleEnabled(e.target.checked)}
              />
              Scheduled reconciliation enabled
            </label>
          </div>
          <button
            type="button"
            onClick={handleSaveOrg}
            className="cd-btn-primary px-4 py-2 text-[11px] cd-micro font-medium cursor-pointer"
          >
            Save Thresholds & Schedule
          </button>
          {statusMsg && <div className="text-xs text-[#6EE7B7]">{statusMsg}</div>}
        </div>

        <div className="cd-card p-6 space-y-4">
          <div>
            <h2 className="cd-heading text-xl font-medium text-[#F4F3EF]">Workspace backup and restore</h2>
            <p className="text-xs text-[#929CAB] mt-0.5">
              Export or restore the full workspace snapshot (in-memory runtime state)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="cd-btn-secondary px-3.5 py-2 text-[11px] cd-micro font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#C8A96B]" /> Download Backup
            </button>
            <label className="cd-btn-secondary px-3.5 py-2 text-[11px] cd-micro font-medium cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Load Backup File
              <input type="file" accept=".json,application/json" onChange={handleRestoreFile} className="hidden" />
            </label>
          </div>
          <textarea
            value={restoreJson}
            onChange={(e) => setRestoreJson(e.target.value)}
            rows={4}
            placeholder="Paste exported marginguard_backup.json content here or load a file above…"
            className="w-full p-3 cd-input text-xs tabular"
          />
          <button
            type="button"
            disabled={!restoreJson.trim()}
            onClick={handleRestoreBackup}
            className="cd-btn-secondary px-4 py-2 text-[11px] cd-micro font-medium cursor-pointer disabled:opacity-45"
          >
            Restore Workspace Snapshot
          </button>
        </div>
      </section>

      <section className="cd-card overflow-hidden">
        <div className="px-6 py-4 border-b border-[#252F3D] cd-heading text-xl font-medium text-[#F4F3EF]">
          Audit trail ({snapshot.audit_logs.length} recent events)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                <th className="py-2.5 px-4 font-medium">Timestamp</th>
                <th className="py-2.5 px-4 font-medium">Actor</th>
                <th className="py-2.5 px-4 font-medium">Action</th>
                <th className="py-2.5 px-4 font-medium">Entity</th>
                <th className="py-2.5 px-4 font-medium">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252F3D]/70">
              {snapshot.audit_logs.slice(0, 30).map((a) => (
                <tr key={a.audit_id} className="hover:bg-[#101827]/70 transition-colors">
                  <td className="py-2.5 px-4 tabular text-[#929CAB] whitespace-nowrap">{shortTime(a.timestamp)}</td>
                  <td className="py-2.5 px-4 whitespace-nowrap text-[#D9E0E8]">{a.actor} · {humanizeLabel(a.role)}</td>
                  <td className="py-2.5 px-4 tabular font-medium text-[#C8A96B]">{a.action}</td>
                  <td className="py-2.5 px-4 tabular text-[#AAB7C8]">{a.entity_id}</td>
                  <td className="py-2.5 px-4 text-[#D9E0E8]">{a.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
