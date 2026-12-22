import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight } from "lucide-react";
import { fmtCurrency, fmtPct, humanizeLabel, statusTextColor } from "../format";
import { DashboardSnapshot, NavSection } from "../types";
import { LightRealmBanner } from "./DynastyEmblem";

interface Props {
  snapshot: DashboardSnapshot;
  onNavigate: (section: NavSection) => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: "#080F1D",
  border: "1px solid #252F3D",
  borderRadius: "10px",
  color: "#F4F3EF",
  fontSize: "12px",
};

export function OverviewView({ snapshot, onNavigate }: Props) {
  const { summary, summary_by_job, records, config } = snapshot.reconciliation;
  const currency = config.currency;

  const jobChartData = Object.values(summary_by_job)
    .sort((a, b) => a.job_id.localeCompare(b.job_id))
    .map((j) => ({
      job: j.job_id,
      Revenue: j.revenue,
      Profit: j.gross_profit,
      Leakage: j.leakage,
    }));

  const discrepancyChartData = [
    { category: "Missed", count: summary.missed_billables },
    { category: "Under-billed", count: summary.under_billed },
    { category: "Over-billed", count: summary.over_billed },
    { category: "Cost var.", count: summary.cost_variances },
    { category: "Unknown", count: summary.unknown_parts },
    { category: "Duplicates", count: summary.duplicates_detected },
  ];

  const priorityRows = [...records]
    .filter((r) => r.discrepancy !== null)
    .sort((a, b) => Number(b.estimated_missed_revenue ?? 0) - Number(a.estimated_missed_revenue ?? 0))
    .slice(0, 6);

  const kpis = [
    { label: "Total Revenue", value: fmtCurrency(summary.total_revenue, currency), sub: `${summary.jobs_processed} jobs reconciled`, tone: "text-[#F4F3EF]" },
    { label: "Gross Profit", value: fmtCurrency(summary.total_gross_profit, currency), sub: `Margin ${fmtPct(summary.gross_margin_pct)}`, tone: "text-[#D9E0E8]" },
    { label: "Estimated Leakage", value: fmtCurrency(summary.total_estimated_leakage, currency), sub: `${summary.missed_billables} missed · ${summary.under_billed} under`, tone: "text-[#F87171]" },
    { label: "Pending Recovery", value: fmtCurrency(summary.pending_recovery, currency), sub: `Recovered ${fmtCurrency(summary.recovered_revenue, currency)}`, tone: summary.pending_recovery > 0 ? "text-[#C8A96B]" : "text-[#6EE7B7]" },
    { label: "Accuracy", value: fmtPct(summary.reconciliation_accuracy_pct), sub: `${summary.matched_lines} of ${summary.total_usage_lines} matched`, tone: "text-[#8FB4DE]" },
    { label: "Inventory Value", value: fmtCurrency(snapshot.inventory_intelligence.total_value, currency), sub: `${snapshot.inventory_intelligence.low_stock_count} reorder alerts`, tone: "text-[#F4F3EF]" },
  ];

  return (
    <div className="space-y-8">
      {/* Pillar 01 · The Entrance */}
      <section className="flex flex-wrap items-end justify-between gap-6 pb-6 border-b border-[#252F3D]">
        <div className="max-w-3xl">
          <div className="cd-micro text-[10px] text-[#C8A96B]">
            01 · The Entrance · Cloud Dynasty Founding Philosophy
          </div>
          <h1 className="cd-heading mt-2 text-3xl sm:text-4xl lg:text-5xl font-normal leading-[1.08] text-[#F4F3EF]">
            We were never made to fit the sky.{" "}
            <span className="cd-display italic text-[#D9E0E8]">
              We were made to redefine infinity.
            </span>
          </h1>
          <p className="mt-3 text-xs sm:text-sm text-[#929CAB]">
            {snapshot.settings.organization_name}
            <span className="mx-2 text-[#C8A96B]" aria-hidden="true">·</span>
            Run <span className="tabular text-[#D9E0E8]">{snapshot.reconciliation.run_id}</span>
            <span className="mx-2 text-[#C8A96B]" aria-hidden="true">·</span>
            Base currency {currency}
            <span className="mx-2 text-[#C8A96B]" aria-hidden="true">·</span>
            Deterministic decimal reconciliation
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate("reconciliation")}
          className="cd-btn-secondary px-4 py-2 text-[11px] cd-micro font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          Inspect Discrepancies
          <ArrowRight className="w-3.5 h-3.5 text-[#C8A96B]" />
        </button>
      </section>

      {/* Sovereign KPI Band */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="cd-card cd-card-interactive px-4 py-4"
          >
            <div className="cd-micro text-[10px] text-[#929CAB]">{k.label}</div>
            <div className={`mt-2 text-xl font-medium tabular ${k.tone}`}>
              {k.value}
            </div>
            <div className="mt-1.5 text-[11px] text-[#929CAB] truncate">{k.sub}</div>
          </div>
        ))}
      </section>

      {/* Celestial Intelligence Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div className="lg:col-span-3 cd-card p-6">
          <div className="flex items-start justify-between mb-5">
            <div>
              <div className="cd-micro text-[9px] text-[#929CAB]">02 · Financial Horizon</div>
              <h2 className="cd-heading text-2xl font-medium text-[#F4F3EF] mt-0.5">
                Revenue, gross profit, and leakage by job
              </h2>
              <p className="text-xs text-[#929CAB] mt-0.5">
                Traceable directly to reconciled invoices and truck stock issues
              </p>
            </div>
          </div>
          <div className="h-[265px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={jobChartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#252F3D" vertical={false} />
                <XAxis dataKey="job" tick={{ fontSize: 11, fill: "#AAB7C8" }} axisLine={{ stroke: "#252F3D" }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#929CAB" }} axisLine={false} tickLine={false} tickFormatter={(v) => `$${v}`} />
                <Tooltip
                  formatter={(value) => fmtCurrency(typeof value === "number" ? value : Number(value ?? 0), currency)}
                  contentStyle={TOOLTIP_STYLE}
                  cursor={{ fill: "rgba(217, 224, 232, 0.04)" }}
                />
                <Bar dataKey="Revenue" fill="#315D91" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Profit" fill="#AAB7C8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Leakage" fill="#C8A96B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-2 cd-card p-6">
          <div className="cd-micro text-[9px] text-[#929CAB]">03 · Variance Signature</div>
          <h2 className="cd-heading text-2xl font-medium text-[#F4F3EF] mt-0.5">
            Discrepancy mix
          </h2>
          <p className="text-xs text-[#929CAB] mt-0.5 mb-5">
            Counts include coexisting cost and duplicate flags
          </p>
          <div className="h-[265px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={discrepancyChartData} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#252F3D" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#929CAB" }} axisLine={false} tickLine={false} />
                <YAxis dataKey="category" type="category" width={86} tick={{ fontSize: 11, fill: "#D9E0E8" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "rgba(217, 224, 232, 0.04)" }} />
                <Bar dataKey="count" fill="#6550A0" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Priority Discrepancies Ledger */}
      <section className="cd-card overflow-hidden">
        <div className="px-6 py-4 border-b border-[#252F3D] flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="cd-micro text-[9px] text-[#C8A96B]">04 · Sovereign Audit Register</div>
            <h2 className="cd-heading text-xl font-medium text-[#F4F3EF]">
              Highest-priority discrepancies
            </h2>
          </div>
          <span className="cd-micro text-[10px] text-[#929CAB]">
            Top {priorityRows.length} of {records.filter((r) => r.discrepancy !== null).length} flagged
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                <th className="py-3 px-4 font-medium">Type</th>
                <th className="py-3 px-4 font-medium">Priority</th>
                <th className="py-3 px-4 font-medium">Job</th>
                <th className="py-3 px-4 font-medium">Part</th>
                <th className="py-3 px-4 font-medium text-right">Used</th>
                <th className="py-3 px-4 font-medium text-right">Invoiced</th>
                <th className="py-3 px-4 font-medium text-right">Missed Value</th>
                <th className="py-3 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252F3D]/70">
              {priorityRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sm text-[#929CAB]">
                    No active discrepancies detected in the latest reconciliation run.
                  </td>
                </tr>
              ) : (
                priorityRows.map((r) => {
                  const res = snapshot.resolutions[r.record_key];
                  return (
                    <tr key={r.record_key} className="hover:bg-[#101827]/70 transition-colors">
                      <td className={`py-3 px-4 font-medium ${statusTextColor(r.discrepancy)}`}>
                        {humanizeLabel(r.discrepancy)}
                      </td>
                      <td className={`py-3 px-4 cd-micro text-[10px] font-medium ${statusTextColor(r.priority)}`}>
                        {humanizeLabel(r.priority)}
                      </td>
                      <td className="py-3 px-4 tabular text-[#D9E0E8]">{r.job_id}</td>
                      <td className="py-3 px-4 tabular font-medium text-[#F4F3EF]">{r.part_number}</td>
                      <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{r.quantity_used}</td>
                      <td className="py-3 px-4 text-right tabular text-[#929CAB]">{r.invoice_qty ?? "—"}</td>
                      <td className="py-3 px-4 text-right tabular font-medium text-[#C8A96B]">
                        {r.estimated_missed_revenue ? fmtCurrency(r.estimated_missed_revenue, currency) : "—"}
                      </td>
                      <td className={`py-3 px-4 cd-micro text-[10px] ${statusTextColor(res?.status ?? "open")}`}>
                        {humanizeLabel(res?.status ?? "open")}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pillar 05 · Signature Light Realm Contrast Band */}
      <LightRealmBanner onNavigate={onNavigate} />
    </div>
  );
}
