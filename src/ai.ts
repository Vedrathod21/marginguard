/**
 * Server-side Gemini Intelligence Service using @google/genai Interactions API.
 * Strictly advisory: deterministic financial calculations remain authoritative.
 * Never fabricates fallback AI outputs when API key is missing or requests fail.
 */

import { GoogleGenAI } from "@google/genai";
import { ReconciliationResult } from "./models.js";

let cachedClient: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI financial queries and summaries."
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return cachedClient;
}

function buildCompactContext(result: ReconciliationResult): string {
  return JSON.stringify({
    run_id: result.run_id,
    currency: result.config.currency,
    totals: {
      jobs_processed: result.jobs_processed,
      usage_lines: result.total_usage_lines,
      matched_lines: result.matched_lines,
      accuracy_pct: result.reconciliation_accuracy_pct,
      total_revenue: result.total_revenue,
      total_cost: result.total_cost,
      gross_profit: result.total_gross_profit,
      gross_margin_pct: result.gross_margin_pct,
      estimated_leakage: result.total_estimated_leakage,
      recovered_revenue: result.recovered_revenue,
      pending_recovery: result.pending_recovery,
      missed_billables: result.missed_billables,
      under_billed: result.under_billed,
      over_billed: result.over_billed,
      cost_variances: result.cost_variances,
      unknown_parts: result.unknown_parts,
      duplicates_detected: result.duplicates_detected,
    },
    jobs: Object.values(result.summary_by_job),
    discrepancies: result.enriched_records
      .filter((r) => r.discrepancy !== null)
      .slice(0, 40)
      .map((r) => ({
        job_id: r.job_id,
        part_number: r.part_number,
        discrepancy: r.discrepancy,
        flags: r.flags,
        priority: r.priority,
        used: r.quantity_used,
        invoiced: r.invoice_qty,
        effective_cost: r.effective_unit_cost,
        invoice_cost: r.invoice_unit_cost,
        missed_revenue: r.estimated_missed_revenue,
        margin_pct: r.margin_pct,
        explanation: r.explanation,
      })),
  });
}

const SYSTEM_PROMPT = `You are MarginGuard's Financial Intelligence Analyst.
You ONLY analyze and explain the deterministic reconciliation figures provided in the JSON context.
Never invent numbers, never modify records, and always cite exact job IDs, part numbers, and dollar figures from the provided context.
Keep responses crisp, structured, executive-ready, and practical for finance and operations teams.`;

export async function askFinancialQuery(
  question: string,
  result: ReconciliationResult
): Promise<string> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    system_instruction: SYSTEM_PROMPT,
    input: `Context:\n${buildCompactContext(result)}\n\nQuestion: ${question}`,
    store: false,
  });
  return interaction.output_text?.trim() || "No response text returned by model.";
}

export async function generateExecutiveSummary(
  result: ReconciliationResult
): Promise<string> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    system_instruction: SYSTEM_PROMPT,
    input: `Context:\n${buildCompactContext(result)}\n\nProduce a concise executive reconciliation summary with: (1) Financial snapshot, (2) Top leakage & cost risks by job/part, and (3) Prioritized recovery action plan.`,
    store: false,
  });
  return interaction.output_text?.trim() || "No summary returned by model.";
}
