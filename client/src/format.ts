export function fmtCurrency(value: number | string | null | undefined, currency = "USD"): string {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}

export function fmtPct(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  return `${num.toFixed(2)}%`;
}

export function humanizeLabel(raw: string | null | undefined): string {
  if (!raw) return "Matched";
  return raw
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Semantic status text colors tuned for high contrast on
 * Cloud Dynasty Midnight Glass (#080F1D / #101827) surfaces.
 */
export function statusTextColor(status: string | null | undefined): string {
  switch (status) {
    case "missed_billable":
    case "critical":
    case "duplicate_invoice":
    case "unknown_part":
    case "disputed":
    case "high":
      return "text-[#F87171]";
    case "under_billed":
    case "warning":
    case "low_stock":
    case "cost_variance":
    case "price_variance":
    case "margin_alert":
    case "pending_approval":
    case "medium":
    case "slow":
    case "duplicate_movement":
    case "currency_mismatch":
      return "text-[#C8A96B]";
    case "over_billed":
    case "info":
    case "issued":
    case "approved":
      return "text-[#8FB4DE]";
    case "matched":
    case "healthy":
    case "paid":
    case "received":
    case "recovered":
    case "resolved":
    case "fast":
    case "low":
      return "text-[#6EE7B7]";
    default:
      return "text-[#929CAB]";
  }
}

export function shortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}
