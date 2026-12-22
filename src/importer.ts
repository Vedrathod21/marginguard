/**
 * Safe CSV & JSON Import Validation Engine.
 * Supports import previews, duplicate detection, and row-level error reporting.
 */

import { ImportError, ImportPreviewResult } from "./models.js";

type DatasetType = ImportPreviewResult["dataset_type"];

const REQUIRED_FIELDS: Record<DatasetType, string[]> = {
  catalog: ["part_number", "description", "unit_cost"],
  po_lines: ["po_number", "part_number", "quantity", "unit_cost"],
  jobs: ["job_id", "customer_name", "status"],
  movements: ["movement_id", "job_id", "part_number", "quantity", "issued_at"],
  invoices: ["invoice_id", "job_id", "invoice_date", "customer_name", "lines"],
};

const UNIQUE_KEYS: Record<DatasetType, (r: Record<string, unknown>) => string> = {
  catalog: (r) => String(r.part_number ?? "").trim().toUpperCase(),
  po_lines: (r) => `${String(r.po_number ?? "").trim()}|${String(r.part_number ?? "").trim()}|${String(r.received_date ?? "")}`,
  jobs: (r) => String(r.job_id ?? "").trim().toUpperCase(),
  movements: (r) => String(r.movement_id ?? "").trim().toUpperCase(),
  invoices: (r) => String(r.invoice_id ?? "").trim().toUpperCase(),
};

const NUMERIC_FIELDS: Record<DatasetType, string[]> = {
  catalog: ["unit_cost", "unit_price", "min_stock", "max_stock", "reorder_level"],
  po_lines: ["quantity", "unit_cost"],
  jobs: ["labour_cost"],
  movements: ["quantity"],
  invoices: ["discount_amount", "tax_rate_pct"],
};

export function parseCsvText(csv: string): Array<Record<string, string>> {
  const lines: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (ch === '"') {
      if (inQuotes && csv[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && csv[i + 1] === "\n") i++;
      if (current.trim().length > 0) lines.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) lines.push(current);
  if (lines.length < 2) return [];

  const splitRow = (row: string): string[] => {
    const cols: string[] = [];
    let val = "";
    let q = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        if (q && row[i + 1] === '"') {
          val += '"';
          i++;
        } else {
          q = !q;
        }
      } else if (ch === "," && !q) {
        cols.push(val.trim());
        val = "";
      } else {
        val += ch;
      }
    }
    cols.push(val.trim());
    return cols;
  };

  const headers = splitRow(lines[0]).map((h) => h.trim().toLowerCase());
  return lines.slice(1).map((line) => {
    const cols = splitRow(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = cols[idx] ?? "";
    });
    return obj;
  });
}

export function previewImport(
  datasetType: DatasetType,
  format: "csv" | "json",
  rawText: string,
  existingKeys: Set<string>
): ImportPreviewResult {
  let rows: Array<Record<string, unknown>> = [];
  const errors: ImportError[] = [];

  if (format === "csv") {
    rows = parseCsvText(rawText);
    if (rows.length === 0) {
      errors.push({ row: 0, field: "file", message: "CSV requires a header row and at least one data row." });
    }
  } else {
    try {
      const parsed = JSON.parse(rawText);
      if (Array.isArray(parsed)) {
        rows = parsed.filter((r): r is Record<string, unknown> => r !== null && typeof r === "object" && !Array.isArray(r));
      } else {
        errors.push({ row: 0, field: "file", message: "JSON payload must be an array of record objects." });
      }
    } catch {
      errors.push({ row: 0, field: "file", message: "Invalid JSON syntax." });
    }
  }

  const required = REQUIRED_FIELDS[datasetType];
  const numericFields = NUMERIC_FIELDS[datasetType];
  const seen = new Set<string>(existingKeys);
  const parsedRecords: Record<string, unknown>[] = [];
  let duplicateRows = 0;
  let errorRows = 0;

  rows.forEach((rawRow, idx) => {
    const rowNum = idx + 1;
    const row: Record<string, unknown> = { ...rawRow };
    let hasError = false;

    for (const field of required) {
      const val = row[field];
      if (val === undefined || val === null || String(val).trim() === "") {
        errors.push({ row: rowNum, field, message: `Missing required field '${field}'.` });
        hasError = true;
      }
    }

    for (const nf of numericFields) {
      if (row[nf] !== undefined && row[nf] !== null && String(row[nf]).trim() !== "") {
        const num = Number(row[nf]);
        if (!Number.isFinite(num) || num < 0) {
          errors.push({ row: rowNum, field: nf, message: `Field '${nf}' must be a non-negative number.` });
          hasError = true;
        } else {
          row[nf] = num;
        }
      }
    }

    const uKey = UNIQUE_KEYS[datasetType](row);
    if (uKey && seen.has(uKey)) {
      duplicateRows += 1;
      errors.push({ row: rowNum, field: "key", message: `Duplicate key '${uKey}' already exists or appeared earlier.` });
      return;
    }

    if (hasError) {
      errorRows += 1;
      return;
    }

    if (uKey) seen.add(uKey);
    parsedRecords.push(row);
  });

  return {
    dataset_type: datasetType,
    total_rows: rows.length,
    valid_rows: parsedRecords.length,
    duplicate_rows: duplicateRows,
    error_rows: errorRows,
    errors,
    preview: parsedRecords.slice(0, 10),
    parsed_records: parsedRecords,
  };
}
