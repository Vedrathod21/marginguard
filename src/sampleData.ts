/**
 * Deterministic sample dataset preserving all original MarginGuard scenarios:
 * - JOB-1001: SPARK-IR missed billable ($66.00)
 * - JOB-1002: BELT-6PK under-billed ($39.50) + AIR-CABIN cost variance
 * - JOB-1003: HOSE-RAD ($32.00) + WPR-22 ($29.98) missed billables
 * - JOB-1004: BULB-H11 over-billed + FIL-2040 matched with PO cost (11.80)
 * Extended with suppliers, full purchase orders, customers, and warehouse/truck inventory.
 */

import {
  CatalogItem,
  Customer,
  InventoryBalance,
  Invoice,
  Job,
  JobStatus,
  PurchaseOrder,
  PurchaseOrderLine,
  Supplier,
  TruckStockMovement,
} from "./models.js";

export interface SampleDataset {
  catalog: CatalogItem[];
  suppliers: Supplier[];
  po_lines: PurchaseOrderLine[];
  purchase_orders: PurchaseOrder[];
  customers: Customer[];
  inventory: InventoryBalance[];
  jobs: Job[];
  movements: TruckStockMovement[];
  invoices: Invoice[];
}

export function buildSample(): SampleDataset {
  const catalog: CatalogItem[] = [
    { part_number: "FIL-2040", description: "Oil Filter 2040", unit_cost: 12.5, unit_price: 24.0, category: "Filters", uom: "EA", min_stock: 10, max_stock: 80, reorder_level: 20, last_sold_days_ago: 2 },
    { part_number: "BRK-PAD-F", description: "Front Brake Pads", unit_cost: 45.0, unit_price: 89.0, category: "Brakes", uom: "EA", min_stock: 6, max_stock: 40, reorder_level: 10, last_sold_days_ago: 4 },
    { part_number: "BELT-6PK", description: "Serpentine Belt 6PK", unit_cost: 18.75, unit_price: 39.5, category: "Belts", uom: "EA", min_stock: 8, max_stock: 40, reorder_level: 12, last_sold_days_ago: 3 },
    { part_number: "SPARK-IR", description: "Iridium Spark Plug", unit_cost: 8.2, unit_price: 16.5, category: "Ignition", uom: "EA", min_stock: 20, max_stock: 160, reorder_level: 36, last_sold_days_ago: 1 },
    { part_number: "AIR-CABIN", description: "Cabin Air Filter", unit_cost: 9.4, unit_price: 22.0, category: "Filters", uom: "EA", min_stock: 8, max_stock: 50, reorder_level: 14, last_sold_days_ago: 5 },
    { part_number: "HOSE-RAD", description: "Radiator Hose Upper", unit_cost: 14.0, unit_price: 32.0, category: "Cooling", uom: "EA", min_stock: 4, max_stock: 25, reorder_level: 8, last_sold_days_ago: 12 },
    { part_number: "WPR-22", description: "Wiper Blade 22in", unit_cost: 6.5, unit_price: 14.99, category: "Wipers", uom: "EA", min_stock: 10, max_stock: 60, reorder_level: 16, last_sold_days_ago: 9 },
    { part_number: "BULB-H11", description: "Headlight Bulb H11", unit_cost: 11.0, unit_price: 24.5, category: "Lighting", uom: "EA", min_stock: 6, max_stock: 30, reorder_level: 10, last_sold_days_ago: 98 },
  ];

  const suppliers: Supplier[] = [
    { supplier_id: "SUP-01", name: "AutoParts Co", contact_email: "orders@autopartsco.example", lead_time_days: 3, on_time_rate_pct: 96.2, payment_terms: "Net 30", risk_level: "low" },
    { supplier_id: "SUP-02", name: "DriveLine Inc", contact_email: "billing@driveline.example", lead_time_days: 5, on_time_rate_pct: 89.5, payment_terms: "Net 30", risk_level: "medium" },
    { supplier_id: "SUP-03", name: "Ignite Supply", contact_email: "ar@ignitesupply.example", lead_time_days: 2, on_time_rate_pct: 98.1, payment_terms: "Net 15", risk_level: "low" },
  ];

  const po_lines: PurchaseOrderLine[] = [
    { po_number: "PO-8801", part_number: "FIL-2040", quantity: 50, received_qty: 50, unit_cost: 11.8, received_date: "2025-11-02", supplier: "AutoParts Co", supplier_id: "SUP-01", currency: "USD" },
    { po_number: "PO-8801", part_number: "BRK-PAD-F", quantity: 20, received_qty: 20, unit_cost: 42.5, received_date: "2025-11-02", supplier: "AutoParts Co", supplier_id: "SUP-01", currency: "USD" },
    { po_number: "PO-8810", part_number: "BELT-6PK", quantity: 30, received_qty: 30, unit_cost: 17.9, received_date: "2025-11-15", supplier: "DriveLine Inc", supplier_id: "SUP-02", currency: "USD" },
    { po_number: "PO-8812", part_number: "SPARK-IR", quantity: 100, received_qty: 100, unit_cost: 7.95, received_date: "2025-11-18", supplier: "Ignite Supply", supplier_id: "SUP-03", currency: "USD" },
  ];

  const purchase_orders: PurchaseOrder[] = [
    {
      po_number: "PO-8801",
      supplier_id: "SUP-01",
      supplier_name: "AutoParts Co",
      status: "received",
      order_date: "2025-10-28",
      expected_date: "2025-11-01",
      received_date: "2025-11-02",
      currency: "USD",
      supplier_invoice_ref: "SINV-4401",
      lines: [
        { part_number: "FIL-2040", quantity: 50, received_qty: 50, unit_cost: 11.8 },
        { part_number: "BRK-PAD-F", quantity: 20, received_qty: 20, unit_cost: 42.5 },
      ],
    },
    {
      po_number: "PO-8810",
      supplier_id: "SUP-02",
      supplier_name: "DriveLine Inc",
      status: "received",
      order_date: "2025-11-10",
      expected_date: "2025-11-15",
      received_date: "2025-11-15",
      currency: "USD",
      supplier_invoice_ref: "SINV-4418",
      lines: [
        { part_number: "BELT-6PK", quantity: 30, received_qty: 30, unit_cost: 17.9 },
      ],
    },
    {
      po_number: "PO-8812",
      supplier_id: "SUP-03",
      supplier_name: "Ignite Supply",
      status: "received",
      order_date: "2025-11-16",
      expected_date: "2025-11-18",
      received_date: "2025-11-18",
      currency: "USD",
      supplier_invoice_ref: "SINV-4422",
      lines: [
        { part_number: "SPARK-IR", quantity: 100, received_qty: 100, unit_cost: 7.95 },
      ],
    },
    {
      po_number: "PO-8820",
      supplier_id: "SUP-01",
      supplier_name: "AutoParts Co",
      status: "approved",
      order_date: "2025-12-03",
      expected_date: "2025-12-07",
      received_date: null,
      currency: "USD",
      notes: "Replenishment for Depot A low stock",
      lines: [
        { part_number: "HOSE-RAD", quantity: 12, received_qty: 0, unit_cost: 14.5 },
        { part_number: "AIR-CABIN", quantity: 20, received_qty: 0, unit_cost: 9.8 },
      ],
    },
  ];

  const customers: Customer[] = [
    { customer_id: "CUST-01", name: "Northside Fleet", account_tier: "enterprise", site: "Depot A", payment_terms: "Net 30", contact_email: "ap@northside.example" },
    { customer_id: "CUST-02", name: "City Transit", account_tier: "enterprise", site: "Yard B", payment_terms: "Net 45", contact_email: "finance@citytransit.example" },
    { customer_id: "CUST-03", name: "Green Logistics", account_tier: "commercial", site: "Hub C", payment_terms: "Net 30", contact_email: "accounts@greenlogistics.example" },
    { customer_id: "CUST-04", name: "Metro Services", account_tier: "standard", site: "Depot A", payment_terms: "Net 15", contact_email: "billing@metroservices.example" },
  ];

  const base = new Date("2025-12-01T08:00:00Z").getTime();
  const hour = 3600 * 1000;
  const day = 24 * hour;
  const iso = (offsetMs: number) => new Date(base + offsetMs).toISOString();

  const inventory: InventoryBalance[] = [
    { part_number: "FIL-2040", location: "Central Warehouse", location_type: "warehouse", quantity_on_hand: 38, reserved_qty: 4, batch_number: "B-2511-F", last_movement_at: iso(3 * day + 1 * hour) },
    { part_number: "FIL-2040", location: "Truck T-01", location_type: "truck", quantity_on_hand: 9, reserved_qty: 0, batch_number: "B-2511-F", last_movement_at: iso(3 * day + 1 * hour) },
    { part_number: "BRK-PAD-F", location: "Central Warehouse", location_type: "warehouse", quantity_on_hand: 15, reserved_qty: 2, batch_number: "B-2511-B", last_movement_at: iso(1 * hour) },
    { part_number: "BRK-PAD-F", location: "Truck T-01", location_type: "truck", quantity_on_hand: 4, reserved_qty: 0, batch_number: "B-2511-B", last_movement_at: iso(1 * hour) },
    { part_number: "BELT-6PK", location: "Central Warehouse", location_type: "warehouse", quantity_on_hand: 7, reserved_qty: 1, batch_number: "B-2511-D", last_movement_at: iso(1 * day) },
    { part_number: "BELT-6PK", location: "Truck T-02", location_type: "truck", quantity_on_hand: 3, reserved_qty: 0, batch_number: "B-2511-D", last_movement_at: iso(1 * day) },
    { part_number: "SPARK-IR", location: "Central Warehouse", location_type: "warehouse", quantity_on_hand: 76, reserved_qty: 8, batch_number: "B-2511-S", last_movement_at: iso(2 * hour) },
    { part_number: "SPARK-IR", location: "Truck T-01", location_type: "truck", quantity_on_hand: 20, reserved_qty: 0, batch_number: "B-2511-S", last_movement_at: iso(2 * hour) },
    { part_number: "AIR-CABIN", location: "Central Warehouse", location_type: "warehouse", quantity_on_hand: 11, reserved_qty: 0, batch_number: "B-2510-A", last_movement_at: iso(1 * day + 1 * hour) },
    { part_number: "HOSE-RAD", location: "Central Warehouse", location_type: "warehouse", quantity_on_hand: 3, reserved_qty: 0, batch_number: "B-2510-H", last_movement_at: iso(2 * day) },
    { part_number: "WPR-22", location: "Central Warehouse", location_type: "warehouse", quantity_on_hand: 14, reserved_qty: 0, batch_number: "B-2510-W", last_movement_at: iso(2 * day + 1 * hour) },
    { part_number: "BULB-H11", location: "Central Warehouse", location_type: "warehouse", quantity_on_hand: 22, reserved_qty: 0, batch_number: "B-2508-L", last_movement_at: iso(3 * day) },
  ];

  const jobs: Job[] = [
    { job_id: "JOB-1001", customer_name: "Northside Fleet", customer_id: "CUST-01", status: JobStatus.INVOICED, completed_at: iso(1 * day), invoice_id: "INV-5001", site: "Depot A", technician: "T. Reyes", labour_cost: 0 },
    { job_id: "JOB-1002", customer_name: "City Transit", customer_id: "CUST-02", status: JobStatus.INVOICED, completed_at: iso(2 * day), invoice_id: "INV-5002", site: "Yard B", technician: "A. Khan", labour_cost: 0 },
    { job_id: "JOB-1003", customer_name: "Green Logistics", customer_id: "CUST-03", status: JobStatus.COMPLETED, completed_at: iso(3 * day), invoice_id: "INV-5003", site: "Hub C", technician: "J. Park", labour_cost: 0 },
    { job_id: "JOB-1004", customer_name: "Metro Services", customer_id: "CUST-04", status: JobStatus.INVOICED, completed_at: iso(4 * day), invoice_id: "INV-5004", site: "Depot A", technician: "T. Reyes", labour_cost: 0 },
  ];

  const movements: TruckStockMovement[] = [
    { movement_id: "M-001", job_id: "JOB-1001", part_number: "FIL-2040", quantity: 2, issued_at: iso(0), technician: "T. Reyes", location: "Truck T-01" },
    { movement_id: "M-002", job_id: "JOB-1001", part_number: "BRK-PAD-F", quantity: 1, issued_at: iso(1 * hour), technician: "T. Reyes", location: "Truck T-01" },
    { movement_id: "M-003", job_id: "JOB-1001", part_number: "SPARK-IR", quantity: 4, issued_at: iso(2 * hour), technician: "T. Reyes", location: "Truck T-01" },
    { movement_id: "M-004", job_id: "JOB-1002", part_number: "BELT-6PK", quantity: 2, issued_at: iso(1 * day), technician: "A. Khan", location: "Truck T-02" },
    { movement_id: "M-005", job_id: "JOB-1002", part_number: "AIR-CABIN", quantity: 1, issued_at: iso(1 * day + 1 * hour), technician: "A. Khan", location: "Truck T-02" },
    { movement_id: "M-006", job_id: "JOB-1003", part_number: "HOSE-RAD", quantity: 1, issued_at: iso(2 * day), technician: "J. Park", location: "Central Warehouse" },
    { movement_id: "M-007", job_id: "JOB-1003", part_number: "WPR-22", quantity: 2, issued_at: iso(2 * day + 1 * hour), technician: "J. Park", location: "Central Warehouse" },
    { movement_id: "M-008", job_id: "JOB-1004", part_number: "BULB-H11", quantity: 1, issued_at: iso(3 * day), technician: "T. Reyes", location: "Truck T-01" },
    { movement_id: "M-009", job_id: "JOB-1004", part_number: "FIL-2040", quantity: 1, issued_at: iso(3 * day + 1 * hour), technician: "T. Reyes", location: "Truck T-01" },
  ];

  const invoices: Invoice[] = [
    {
      invoice_id: "INV-5001",
      job_id: "JOB-1001",
      invoice_date: "2025-12-02",
      customer_name: "Northside Fleet",
      status: "issued",
      currency: "USD",
      tax_rate_pct: 0,
      discount_amount: 0,
      lines: [
        { invoice_id: "INV-5001", line_id: "L1", part_number: "FIL-2040", description: "Oil Filter 2040", quantity: 2, unit_price: 24.0, unit_cost: 12.5, is_part: true },
        { invoice_id: "INV-5001", line_id: "L2", part_number: "BRK-PAD-F", description: "Front Brake Pads", quantity: 1, unit_price: 89.0, unit_cost: 45.0, is_part: true },
      ],
    },
    {
      invoice_id: "INV-5002",
      job_id: "JOB-1002",
      invoice_date: "2025-12-03",
      customer_name: "City Transit",
      status: "issued",
      currency: "USD",
      tax_rate_pct: 0,
      discount_amount: 0,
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
      status: "pending_approval",
      currency: "USD",
      tax_rate_pct: 0,
      discount_amount: 0,
      lines: [
        { invoice_id: "INV-5003", line_id: "L1", part_number: null, description: "Diagnostic labour", quantity: 1.5, unit_price: 120.0, is_part: false },
      ],
    },
    {
      invoice_id: "INV-5004",
      job_id: "JOB-1004",
      invoice_date: "2025-12-05",
      customer_name: "Metro Services",
      status: "paid",
      currency: "USD",
      tax_rate_pct: 0,
      discount_amount: 0,
      lines: [
        { invoice_id: "INV-5004", line_id: "L1", part_number: "BULB-H11", description: "Headlight Bulb H11", quantity: 2, unit_price: 24.5, unit_cost: 11.0, is_part: true },
        { invoice_id: "INV-5004", line_id: "L2", part_number: "FIL-2040", description: "Oil Filter 2040", quantity: 1, unit_price: 24.0, unit_cost: 11.8, is_part: true },
      ],
    },
  ];

  return {
    catalog,
    suppliers,
    po_lines,
    purchase_orders,
    customers,
    inventory,
    jobs,
    movements,
    invoices,
  };
}
