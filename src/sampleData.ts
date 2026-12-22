/**
 * Deterministic sample dataset for demo & tests.
 * Simulates truck stock issues, POs, catalog, jobs and invoices
 * with intentional gaps (missed billables, cost variance, under-bill).
 */

import {
  CatalogItem,
  Invoice,
  Job,
  JobStatus,
  PurchaseOrderLine,
  TruckStockMovement,
} from "./models.js";

export interface SampleDataset {
  catalog: CatalogItem[];
  po_lines: PurchaseOrderLine[];
  jobs: Job[];
  movements: TruckStockMovement[];
  invoices: Invoice[];
}

export function buildSample(): SampleDataset {
  const catalog: CatalogItem[] = [
    { part_number: "FIL-2040", description: "Oil Filter 2040", unit_cost: 12.5, unit_price: 24.0, category: "Filters", uom: "EA" },
    { part_number: "BRK-PAD-F", description: "Front Brake Pads", unit_cost: 45.0, unit_price: 89.0, category: "Brakes", uom: "EA" },
    { part_number: "BELT-6PK", description: "Serpentine Belt 6PK", unit_cost: 18.75, unit_price: 39.5, category: "Belts", uom: "EA" },
    { part_number: "SPARK-IR", description: "Iridium Spark Plug", unit_cost: 8.2, unit_price: 16.5, category: "Ignition", uom: "EA" },
    { part_number: "AIR-CABIN", description: "Cabin Air Filter", unit_cost: 9.4, unit_price: 22.0, category: "Filters", uom: "EA" },
    { part_number: "HOSE-RAD", description: "Radiator Hose Upper", unit_cost: 14.0, unit_price: 32.0, category: "Cooling", uom: "EA" },
    { part_number: "WPR-22", description: "Wiper Blade 22in", unit_cost: 6.5, unit_price: 14.99, category: "Wipers", uom: "EA" },
    { part_number: "BULB-H11", description: "Headlight Bulb H11", unit_cost: 11.0, unit_price: 24.5, category: "Lighting", uom: "EA" },
  ];

  const po_lines: PurchaseOrderLine[] = [
    { po_number: "PO-8801", part_number: "FIL-2040", quantity: 50, unit_cost: 11.8, received_date: "2025-11-02", supplier: "AutoParts Co" },
    { po_number: "PO-8801", part_number: "BRK-PAD-F", quantity: 20, unit_cost: 42.5, received_date: "2025-11-02", supplier: "AutoParts Co" },
    { po_number: "PO-8810", part_number: "BELT-6PK", quantity: 30, unit_cost: 17.9, received_date: "2025-11-15", supplier: "DriveLine Inc" },
    { po_number: "PO-8812", part_number: "SPARK-IR", quantity: 100, unit_cost: 7.95, received_date: "2025-11-18", supplier: "Ignite Supply" },
  ];

  const base = new Date("2025-12-01T08:00:00Z").getTime();
  const hour = 3600 * 1000;
  const day = 24 * hour;
  const iso = (offsetMs: number) => new Date(base + offsetMs).toISOString();

  const jobs: Job[] = [
    { job_id: "JOB-1001", customer_name: "Northside Fleet", status: JobStatus.INVOICED, completed_at: iso(1 * day), invoice_id: "INV-5001", site: "Depot A" },
    { job_id: "JOB-1002", customer_name: "City Transit", status: JobStatus.INVOICED, completed_at: iso(2 * day), invoice_id: "INV-5002", site: "Yard B" },
    { job_id: "JOB-1003", customer_name: "Green Logistics", status: JobStatus.COMPLETED, completed_at: iso(3 * day), invoice_id: "INV-5003", site: "Hub C" },
    { job_id: "JOB-1004", customer_name: "Metro Services", status: JobStatus.INVOICED, completed_at: iso(4 * day), invoice_id: "INV-5004", site: "Depot A" },
  ];

  // Intentional scenarios:
  // JOB-1001: full match on FIL + BRK; SPARK used but missing from invoice -> missed billable
  // JOB-1002: under-billed BELT (used 2, invoiced 1); cost variance on AIR-CABIN
  // JOB-1003: HOSE + WPR fully missing from invoice
  // JOB-1004: perfect match + over-billed BULB (invoiced extra)
  const movements: TruckStockMovement[] = [
    { movement_id: "M-001", job_id: "JOB-1001", part_number: "FIL-2040", quantity: 2, issued_at: iso(0), technician: "T. Reyes" },
    { movement_id: "M-002", job_id: "JOB-1001", part_number: "BRK-PAD-F", quantity: 1, issued_at: iso(1 * hour), technician: "T. Reyes" },
    { movement_id: "M-003", job_id: "JOB-1001", part_number: "SPARK-IR", quantity: 4, issued_at: iso(2 * hour), technician: "T. Reyes" },
    { movement_id: "M-004", job_id: "JOB-1002", part_number: "BELT-6PK", quantity: 2, issued_at: iso(1 * day), technician: "A. Khan" },
    { movement_id: "M-005", job_id: "JOB-1002", part_number: "AIR-CABIN", quantity: 1, issued_at: iso(1 * day + 1 * hour), technician: "A. Khan" },
    { movement_id: "M-006", job_id: "JOB-1003", part_number: "HOSE-RAD", quantity: 1, issued_at: iso(2 * day), technician: "J. Park" },
    { movement_id: "M-007", job_id: "JOB-1003", part_number: "WPR-22", quantity: 2, issued_at: iso(2 * day + 1 * hour), technician: "J. Park" },
    { movement_id: "M-008", job_id: "JOB-1004", part_number: "BULB-H11", quantity: 1, issued_at: iso(3 * day), technician: "T. Reyes" },
    { movement_id: "M-009", job_id: "JOB-1004", part_number: "FIL-2040", quantity: 1, issued_at: iso(3 * day + 1 * hour), technician: "T. Reyes" },
  ];

  const invoices: Invoice[] = [
    {
      invoice_id: "INV-5001",
      job_id: "JOB-1001",
      invoice_date: "2025-12-02",
      customer_name: "Northside Fleet",
      lines: [
        { invoice_id: "INV-5001", line_id: "L1", part_number: "FIL-2040", description: "Oil Filter 2040", quantity: 2, unit_price: 24.0, unit_cost: 12.5, is_part: true },
        { invoice_id: "INV-5001", line_id: "L2", part_number: "BRK-PAD-F", description: "Front Brake Pads", quantity: 1, unit_price: 89.0, unit_cost: 45.0, is_part: true },
        // SPARK-IR intentionally omitted -> missed billable
      ],
    },
    {
      invoice_id: "INV-5002",
      job_id: "JOB-1002",
      invoice_date: "2025-12-03",
      customer_name: "City Transit",
      lines: [
        { invoice_id: "INV-5002", line_id: "L1", part_number: "BELT-6PK", description: "Serpentine Belt 6PK", quantity: 1, unit_price: 39.5, unit_cost: 18.75, is_part: true },
        { invoice_id: "INV-5002", line_id: "L2", part_number: "AIR-CABIN", description: "Cabin Air Filter", quantity: 1, unit_price: 22.0, unit_cost: 15.0, is_part: true },
      ],
    },
    {
      invoice_id: "INV-5003",
      job_id: "JOB-1003",
      invoice_date: "2025-12-04",
      customer_name: "Green Logistics",
      lines: [
        // labour only — parts HOSE + WPR completely missing
        { invoice_id: "INV-5003", line_id: "L1", part_number: null, description: "Diagnostic labour", quantity: 1.5, unit_price: 120.0, is_part: false },
      ],
    },
    {
      invoice_id: "INV-5004",
      job_id: "JOB-1004",
      invoice_date: "2025-12-05",
      customer_name: "Metro Services",
      lines: [
        { invoice_id: "INV-5004", line_id: "L1", part_number: "BULB-H11", description: "Headlight Bulb H11", quantity: 2, unit_price: 24.5, unit_cost: 11.0, is_part: true },
        { invoice_id: "INV-5004", line_id: "L2", part_number: "FIL-2040", description: "Oil Filter 2040", quantity: 1, unit_price: 24.0, unit_cost: 11.8, is_part: true },
      ],
    },
  ];

  return { catalog, po_lines, jobs, movements, invoices };
}
