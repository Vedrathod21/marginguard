import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight, RotateCw, Search } from "lucide-react";
import { fmtCurrency, fmtPct, humanizeLabel, statusTextColor } from "../format";
import { DashboardSnapshot, ReconciliationRecord, RuleConfig } from "../types";

interface Props {
  snapshot: DashboardSnapshot;
  onRunWithRules: (rules: Partial<RuleConfig>) => Promise<void>;
  onResolve: (
    recordKey: string,
    status: "open" | "recovered" | "disputed" | "resolved",
    recoveredAmount: number,
    comment: string
  ) => Promise<void>;
}

const FILTER_OPTIONS = [
  { id: "all", label: "All records" },
  { id: "flagged", label: "Flagged" },
  { id: "missed_billable", label: "Missed" },
  { id: "under_billed", label: "Under-billed" },
  { id: "over_billed", label: "Over-billed" },
  { id: "cost_variance", label: "Cost variance" },
  { id: "unknown_part", label: "Unknown" },
  { id: "duplicate", label: "Duplicates" },
];

export function ReconciliationView({ snapshot, onRunWithRules, onResolve }: Props) {
  const { records, config } = snapshot.reconciliation;
  const currency = config.currency;
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [rules, setRules] = useState<RuleConfig>(config);
  const [showRules, setShowRules] = useState(false);
  const [busy, setBusy] = useState(false);

  const filtered = records.filter((r) => {
    if (filter === "flagged" && r.discrepancy === null && r.flags.length === 0) return false;
    if (filter === "duplicate" && !r.flags.some((f) => f.includes("duplicate"))) return false;
    if (
      filter !== "all" &&
      filter !== "flagged" &&
      filter !== "duplicate" &&
      r.discrepancy !== filter &&
      !r.flags.includes(filter)
    ) {
      return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        r.job_id.toLowerCase().includes(q) ||
        r.part_number.toLowerCase().includes(q) ||
        (r.notes ?? "").toLowerCase().includes(q) ||
        (r.invoice_id ?? "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleApplyRules = async () => {
    setBusy(true);
    try {
      await onRunWithRules(rules);
    } finally {
      setBusy(false);
    }
  };

  const quickResolve = async (
    r: ReconciliationRecord,
    status: "recovered" | "disputed" | "resolved"
  ) => {
    const amt = status === "recovered" ? Number(r.estimated_missed_revenue ?? 0) : 0;
    const comment =
      status === "recovered"
        ? `Recovered via reconciliation workflow (${r.job_id} ${r.part_number})`
        : status === "disputed"
          ? "Flagged for customer or supplier review"
          : "Closed after review";
    await onResolve(r.record_key, status, amt, comment);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="cd-micro text-[10px] text-[#C8A96B]">02 · The Identity · Engine Precision</div>
          <h1 className="cd-heading text-3xl sm:text-4xl font-normal text-[#F4F3EF] mt-1">
            Multi-level reconciliation
          </h1>
          <p className="mt-1 text-sm text-[#929CAB]">
            Job-to-invoice, PO-cost-by-date, duplicate detection, and normalized/fuzzy part matching
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowRules((v) => !v)}
          className="cd-btn-secondary px-4 py-2 text-[11px] cd-micro font-medium cursor-pointer whitespace-nowrap shrink-0"
        >
          {showRules ? "Hide Rules" : "Configure Rules"}
        </button>
      </div>

      {showRules && (
        <section className="cd-card p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="text-xs text-[#929CAB]">
              <span className="block mb-1.5 cd-micro text-[10px]">Base Currency</span>
              <select
                value={rules.currency}
                onChange={(e) => setRules({ ...rules, currency: e.target.value })}
                className="w-full h-9 px-3 cd-input text-sm"
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="CAD">CAD</option>
                <option value="INR">INR</option>
              </select>
            </label>
            <label className="text-xs text-[#929CAB]">
              <span className="block mb-1.5 cd-micro text-[10px]">Rounding Mode</span>
              <select
                value={rules.rounding_mode}
                onChange={(e) =>
                  setRules({ ...rules, rounding_mode: e.target.value as RuleConfig["rounding_mode"] })
                }
                className="w-full h-9 px-3 cd-input text-sm"
              >
                <option value="HALF_UP">Half up (standard)</option>
                <option value="HALF_EVEN">Half even (bankers)</option>
                <option value="UP">Round up</option>
                <option value="DOWN">Round down</option>
              </select>
            </label>
            <label className="text-xs text-[#929CAB]">
              <span className="block mb-1.5 cd-micro text-[10px]">Min Margin Alert (%)</span>
              <input
                type="number"
                value={rules.margin_threshold_pct}
                onChange={(e) =>
                  setRules({ ...rules, margin_threshold_pct: Number(e.target.value) })
                }
                className="w-full h-9 px-3 cd-input text-sm tabular"
              />
            </label>
            <label className="text-xs text-[#929CAB]">
              <span className="block mb-1.5 cd-micro text-[10px]">Cost Variance Tol. ($)</span>
              <input
                type="number"
                step="0.01"
                value={rules.cost_variance_tolerance_abs}
                onChange={(e) =>
                  setRules({ ...rules, cost_variance_tolerance_abs: Number(e.target.value) })
                }
                className="w-full h-9 px-3 cd-input text-sm tabular"
              />
            </label>
            <label className="text-xs text-[#929CAB]">
              <span className="block mb-1.5 cd-micro text-[10px]">Fallback Sell Markup (×)</span>
              <input
                type="number"
                step="0.05"
                value={rules.price_fallback_markup}
                onChange={(e) =>
                  setRules({ ...rules, price_fallback_markup: Number(e.target.value) })
                }
                className="w-full h-9 px-3 cd-input text-sm tabular"
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-[#D9E0E8] pt-6 cursor-pointer">
              <input
                type="checkbox"
                checked={rules.enable_fuzzy_matching}
                onChange={(e) =>
                  setRules({ ...rules, enable_fuzzy_matching: e.target.checked })
                }
              />
              Enable fuzzy part matching
            </label>
            <div className="sm:col-span-2 flex items-end justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={handleApplyRules}
                className="cd-btn-primary px-4 py-2 text-[11px] cd-micro font-medium disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <RotateCw className="w-3.5 h-3.5" />
                {busy ? "Running…" : "Apply Rules & Re-run"}
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#080F1D] border border-[#252F3D] rounded-[12px]">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-3 py-1.5 text-xs cd-nav-font rounded-[8px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === opt.id
                  ? "bg-[#101827] text-[#F4F3EF] border border-[#AAB7C8]/35 font-medium"
                  : "text-[#929CAB] hover:text-[#D9E0E8] border border-transparent"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-[#929CAB] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by job, part, invoice…"
            className="w-full h-9 pl-9 pr-3 text-sm cd-input"
          />
        </div>
      </div>

      <div className="cd-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                <th className="py-3 px-3 w-8"></th>
                <th className="py-3 px-3 font-medium">Discrepancy</th>
                <th className="py-3 px-3 font-medium">Job</th>
                <th className="py-3 px-3 font-medium">Part</th>
                <th className="py-3 px-3 font-medium text-right">Used</th>
                <th className="py-3 px-3 font-medium text-right">Inv Qty</th>
                <th className="py-3 px-3 font-medium text-right">Eff Cost</th>
                <th className="py-3 px-3 font-medium text-right">Inv Cost</th>
                <th className="py-3 px-3 font-medium text-right">Margin</th>
                <th className="py-3 px-3 font-medium text-right">Missed</th>
                <th className="py-3 px-3 font-medium">Workflow</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252F3D]/70">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-sm text-[#929CAB]">
                    No reconciliation lines match the current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const isOpen = expandedKey === r.record_key;
                  const res = snapshot.resolutions[r.record_key];
                  return (
                    <Fragment key={r.record_key}>
                      <tr className="hover:bg-[#101827]/70 transition-colors">
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => setExpandedKey(isOpen ? null : r.record_key)}
                            aria-label="Toggle audit trace"
                            className="text-[#929CAB] hover:text-[#F4F3EF] cursor-pointer"
                          >
                            {isOpen ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className={`font-medium ${statusTextColor(r.discrepancy ?? "matched")}`}>
                            {humanizeLabel(r.discrepancy)}
                          </div>
                          {r.flags.length > 1 && (
                            <div className="text-[11px] text-[#929CAB]">
                              {r.flags.filter((f) => f !== r.discrepancy).map(humanizeLabel).join(" · ")}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 tabular text-[#D9E0E8]">{r.job_id}</td>
                        <td className="py-2.5 px-3 tabular font-medium text-[#F4F3EF]">{r.part_number}</td>
                        <td className="py-2.5 px-3 text-right tabular text-[#D9E0E8]">{r.quantity_used}</td>
                        <td className="py-2.5 px-3 text-right tabular text-[#929CAB]">{r.invoice_qty ?? "—"}</td>
                        <td className="py-2.5 px-3 text-right tabular text-[#D9E0E8]">{r.effective_unit_cost ?? "—"}</td>
                        <td className="py-2.5 px-3 text-right tabular text-[#929CAB]">{r.invoice_unit_cost ?? "—"}</td>
                        <td className="py-2.5 px-3 text-right tabular text-[#D9E0E8]">{fmtPct(r.margin_pct)}</td>
                        <td className="py-2.5 px-3 text-right tabular font-medium text-[#C8A96B]">
                          {r.estimated_missed_revenue
                            ? fmtCurrency(r.estimated_missed_revenue, currency)
                            : "—"}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {r.discrepancy === null ? (
                            <span className="cd-micro text-[10px] text-[#6EE7B7]">Clean</span>
                          ) : res ? (
                            <span className={`cd-micro text-[10px] font-medium ${statusTextColor(res.status)}`}>
                              {humanizeLabel(res.status)}
                            </span>
                          ) : (
                            <div className="flex items-center gap-2.5 text-[11px] cd-nav-font">
                              {r.estimated_missed_revenue && (
                                <button
                                  type="button"
                                  onClick={() => quickResolve(r, "recovered")}
                                  className="text-[#6EE7B7] font-medium hover:underline cursor-pointer"
                                >
                                  Recover
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => quickResolve(r, "disputed")}
                                className="text-[#C8A96B] font-medium hover:underline cursor-pointer"
                              >
                                Dispute
                              </button>
                              <button
                                type="button"
                                onClick={() => quickResolve(r, "resolved")}
                                className="text-[#AAB7C8] font-medium hover:underline cursor-pointer"
                              >
                                Resolve
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-[#080F1D]/90">
                          <td colSpan={11} className="px-6 py-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                              <div>
                                <div className="cd-micro text-[10px] text-[#C8A96B] mb-1.5">
                                  Audit Explanation
                                </div>
                                <p className="text-[#D9E0E8] leading-relaxed">{r.explanation}</p>
                              </div>
                              <div className="space-y-1.5 text-[#929CAB]">
                                <div className="cd-micro text-[10px] text-[#C8A96B] mb-1.5">
                                  Calculation Trace
                                </div>
                                <div>
                                  Formula: <span className="tabular text-[#F4F3EF]">{r.calculation_trace.formula}</span>
                                </div>
                                <div>
                                  Cost source: {r.calculation_trace.cost_source}
                                  {r.calculation_trace.cost_ref ? ` · ${r.calculation_trace.cost_ref}` : ""}
                                </div>
                                <div>
                                  Match method: {r.calculation_trace.matched_via}
                                  {r.calculation_trace.matched_invoice_lines.length > 0
                                    ? ` · Lines: ${r.calculation_trace.matched_invoice_lines.join(", ")}`
                                    : ""}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
