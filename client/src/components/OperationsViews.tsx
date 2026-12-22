import { useState } from "react";
import { fmtCurrency, fmtPct, humanizeLabel, statusTextColor } from "../format";
import { DashboardSnapshot } from "../types";

interface OpsProps {
  snapshot: DashboardSnapshot;
  apiCall: <T>(url: string, opts?: RequestInit) => Promise<T>;
  onSnapshot: (s: DashboardSnapshot) => void;
  onError: (msg: string) => void;
}

export function JobsView({ snapshot, apiCall, onSnapshot, onError }: OpsProps) {
  const currency = snapshot.reconciliation.config.currency;
  const rows = Object.values(snapshot.reconciliation.summary_by_job).sort((a, b) =>
    a.job_id.localeCompare(b.job_id)
  );
  const [form, setForm] = useState({ job_id: "", customer_name: "", site: "Depot A", technician: "T. Reyes" });
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiCall<{ snapshot: DashboardSnapshot }>("/api/jobs", {
        method: "POST",
        body: JSON.stringify({ ...form, status: "open" }),
      });
      onSnapshot(res.snapshot);
      setForm({ job_id: "", customer_name: "", site: "Depot A", technician: "T. Reyes" });
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="cd-micro text-[10px] text-[#C8A96B]">03 · The Empire · Field Operations</div>
        <h1 className="cd-heading text-3xl sm:text-4xl font-normal text-[#F4F3EF] mt-1">
          Jobs and profitability
        </h1>
        <p className="mt-1 text-sm text-[#929CAB]">
          Actual revenue, cost, gross profit, margin, and revenue leakage per job
        </p>
      </div>

      <div className="cd-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                <th className="py-3 px-4 font-medium">Job ID</th>
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium">Site</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Invoices</th>
                <th className="py-3 px-4 font-medium text-right">Revenue</th>
                <th className="py-3 px-4 font-medium text-right">Cost</th>
                <th className="py-3 px-4 font-medium text-right">Gross Profit</th>
                <th className="py-3 px-4 font-medium text-right">Margin</th>
                <th className="py-3 px-4 font-medium text-right">Leakage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252F3D]/70">
              {rows.map((j) => (
                <tr key={j.job_id} className="hover:bg-[#101827]/70 transition-colors">
                  <td className="py-3 px-4 tabular font-medium text-[#F4F3EF]">{j.job_id}</td>
                  <td className="py-3 px-4 text-[#D9E0E8]">{j.customer_name}</td>
                  <td className="py-3 px-4 text-[#929CAB]">{j.site}</td>
                  <td className={`py-3 px-4 cd-micro text-[10px] font-medium ${statusTextColor(j.status)}`}>{humanizeLabel(j.status)}</td>
                  <td className="py-3 px-4 tabular text-xs text-[#929CAB]">{j.invoice_ids.join(", ") || "—"}</td>
                  <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{fmtCurrency(j.revenue, currency)}</td>
                  <td className="py-3 px-4 text-right tabular text-[#929CAB]">{fmtCurrency(j.cost, currency)}</td>
                  <td className="py-3 px-4 text-right tabular font-medium text-[#6EE7B7]">{fmtCurrency(j.gross_profit, currency)}</td>
                  <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{fmtPct(j.margin_pct)}</td>
                  <td className={`py-3 px-4 text-right tabular font-medium ${j.leakage > 0 ? "text-[#C8A96B]" : "text-[#5B6779]"}`}>
                    {j.leakage > 0 ? fmtCurrency(j.leakage, currency) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <form onSubmit={handleCreate} className="cd-card p-6">
        <h2 className="cd-heading text-xl font-medium text-[#F4F3EF] mb-4">Create new job</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            required
            placeholder="Job ID (e.g. JOB-1005)"
            value={form.job_id}
            onChange={(e) => setForm({ ...form, job_id: e.target.value })}
            className="h-9 px-3 cd-input text-sm"
          />
          <input
            required
            placeholder="Customer name"
            value={form.customer_name}
            onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
            className="h-9 px-3 cd-input text-sm"
          />
          <input
            placeholder="Site"
            value={form.site}
            onChange={(e) => setForm({ ...form, site: e.target.value })}
            className="h-9 px-3 cd-input text-sm"
          />
          <input
            placeholder="Technician"
            value={form.technician}
            onChange={(e) => setForm({ ...form, technician: e.target.value })}
            className="h-9 px-3 cd-input text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="h-9 px-4 cd-btn-primary text-[11px] cd-micro font-medium cursor-pointer disabled:opacity-60"
          >
            {busy ? "Saving…" : "Add Job"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function InvoicesView({ snapshot, apiCall, onSnapshot, onError }: OpsProps) {
  const currency = snapshot.reconciliation.config.currency;
  const [noteForm, setNoteForm] = useState({ invoice_id: snapshot.invoices[0]?.invoice_id ?? "", type: "credit", amount: "25.00", reason: "" });
  const [busy, setBusy] = useState(false);

  const changeStatus = async (id: string, status: string) => {
    try {
      const res = await apiCall<{ snapshot: DashboardSnapshot }>(`/api/invoices/${encodeURIComponent(id)}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      onSnapshot(res.snapshot);
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiCall<{ snapshot: DashboardSnapshot }>(
        `/api/invoices/${encodeURIComponent(noteForm.invoice_id)}/notes`,
        {
          method: "POST",
          body: JSON.stringify({
            type: noteForm.type,
            amount: Number(noteForm.amount),
            reason: noteForm.reason || "Reconciliation adjustment",
          }),
        }
      );
      onSnapshot(res.snapshot);
      setNoteForm({ ...noteForm, reason: "" });
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="cd-micro text-[10px] text-[#C8A96B]">03 · The Empire · Billing Integrity</div>
        <h1 className="cd-heading text-3xl sm:text-4xl font-normal text-[#F4F3EF] mt-1">
          Smart invoice management
        </h1>
        <p className="mt-1 text-sm text-[#929CAB]">
          Protected invoice approval workflows, status tracking, and credit/debit notes
        </p>
      </div>

      <div className="cd-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                <th className="py-3 px-4 font-medium">Invoice</th>
                <th className="py-3 px-4 font-medium">Job</th>
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium text-right">Lines</th>
                <th className="py-3 px-4 font-medium text-right">Subtotal</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Workflow</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252F3D]/70">
              {snapshot.invoices.map((inv) => {
                const total = inv.lines.reduce((s, l) => s + l.quantity * l.unit_price, 0);
                return (
                  <tr key={inv.invoice_id} className="hover:bg-[#101827]/70 transition-colors">
                    <td className="py-3 px-4 tabular font-medium text-[#F4F3EF]">{inv.invoice_id}</td>
                    <td className="py-3 px-4 tabular text-[#D9E0E8]">{inv.job_id}</td>
                    <td className="py-3 px-4 text-[#D9E0E8]">{inv.customer_name}</td>
                    <td className="py-3 px-4 tabular text-[#929CAB]">{inv.invoice_date}</td>
                    <td className="py-3 px-4 text-right tabular text-[#929CAB]">{inv.lines.length}</td>
                    <td className="py-3 px-4 text-right tabular font-medium text-[#F4F3EF]">{fmtCurrency(total, inv.currency ?? currency)}</td>
                    <td className={`py-3 px-4 cd-micro text-[10px] font-medium ${statusTextColor(inv.status)}`}>
                      {humanizeLabel(inv.status ?? "draft")}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <select
                        value={inv.status ?? "draft"}
                        onChange={(e) => changeStatus(inv.invoice_id, e.target.value)}
                        className="h-8 px-2.5 cd-input text-xs"
                      >
                        <option value="draft">Draft</option>
                        <option value="pending_approval">Pending approval</option>
                        <option value="approved">Approved</option>
                        <option value="issued">Issued</option>
                        <option value="paid">Paid</option>
                        <option value="disputed">Disputed</option>
                        <option value="void">Void</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <form onSubmit={handleNote} className="cd-card p-6">
        <h2 className="cd-heading text-xl font-medium text-[#F4F3EF] mb-4">Issue credit or debit note</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            value={noteForm.invoice_id}
            onChange={(e) => setNoteForm({ ...noteForm, invoice_id: e.target.value })}
            className="h-9 px-3 cd-input text-sm"
          >
            {snapshot.invoices.map((i) => (
              <option key={i.invoice_id} value={i.invoice_id}>{i.invoice_id} ({i.job_id})</option>
            ))}
          </select>
          <select
            value={noteForm.type}
            onChange={(e) => setNoteForm({ ...noteForm, type: e.target.value })}
            className="h-9 px-3 cd-input text-sm"
          >
            <option value="credit">Credit note</option>
            <option value="debit">Debit note</option>
          </select>
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            value={noteForm.amount}
            onChange={(e) => setNoteForm({ ...noteForm, amount: e.target.value })}
            className="h-9 px-3 cd-input text-sm tabular"
          />
          <input
            placeholder="Reason (required for audit)"
            required
            value={noteForm.reason}
            onChange={(e) => setNoteForm({ ...noteForm, reason: e.target.value })}
            className="h-9 px-3 cd-input text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="h-9 px-4 cd-btn-primary text-[11px] cd-micro font-medium cursor-pointer"
          >
            Issue Note
          </button>
        </div>

        {snapshot.credit_debit_notes.length > 0 && (
          <div className="mt-4 pt-4 border-t border-[#252F3D] space-y-2 text-xs">
            {snapshot.credit_debit_notes.map((n) => (
              <div key={n.note_id} className="flex flex-wrap justify-between text-[#D9E0E8]">
                <span>
                  <strong className="tabular text-[#C8A96B]">{n.note_id}</strong> · {humanizeLabel(n.type)} · {n.invoice_id} · {n.reason}
                </span>
                <span className="tabular font-medium text-[#F4F3EF]">{fmtCurrency(n.amount, currency)}</span>
              </div>
            ))}
          </div>
        )}
      </form>
    </div>
  );
}

export function InventoryView({ snapshot, apiCall, onSnapshot, onError }: OpsProps) {
  const currency = snapshot.reconciliation.config.currency;
  const inv = snapshot.inventory_intelligence;
  const [transfer, setTransfer] = useState({
    part_number: snapshot.catalog[0]?.part_number ?? "",
    from_location: "Central Warehouse",
    to_location: "Truck T-01",
    quantity: "2",
    reason: "Truck replenishment",
  });
  const [busy, setBusy] = useState(false);

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiCall<{ snapshot: DashboardSnapshot }>("/api/inventory/transfer", {
        method: "POST",
        body: JSON.stringify({ ...transfer, quantity: Number(transfer.quantity) }),
      });
      onSnapshot(res.snapshot);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="cd-micro text-[10px] text-[#C8A96B]">04 · The Creation · Material Intelligence</div>
        <h1 className="cd-heading text-3xl sm:text-4xl font-normal text-[#F4F3EF] mt-1">
          Inventory intelligence
        </h1>
        <p className="mt-1 text-sm text-[#929CAB]">
          Total valuation <span className="tabular font-medium text-[#F4F3EF]">{fmtCurrency(inv.total_value, currency)}</span>
          <span className="mx-2 text-[#C8A96B]">·</span>
          {inv.low_stock_count} reorder alerts
          <span className="mx-2 text-[#C8A96B]">·</span>
          {inv.dead_stock_count} dead stock items
        </p>
      </div>

      <div className="cd-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                <th className="py-3 px-4 font-medium">Part</th>
                <th className="py-3 px-4 font-medium">Description</th>
                <th className="py-3 px-4 font-medium text-right">Warehouse</th>
                <th className="py-3 px-4 font-medium text-right">Truck</th>
                <th className="py-3 px-4 font-medium text-right">Reserved</th>
                <th className="py-3 px-4 font-medium text-right">Reorder</th>
                <th className="py-3 px-4 font-medium text-right">Unit Cost</th>
                <th className="py-3 px-4 font-medium text-right">Value</th>
                <th className="py-3 px-4 font-medium">Velocity</th>
                <th className="py-3 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252F3D]/70">
              {inv.items.map((item) => (
                <tr key={item.part_number} className="hover:bg-[#101827]/70 transition-colors">
                  <td className="py-3 px-4 tabular font-medium text-[#F4F3EF]">{item.part_number}</td>
                  <td className="py-3 px-4 text-[#D9E0E8]">{item.description}</td>
                  <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{item.warehouse_qty}</td>
                  <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{item.truck_qty}</td>
                  <td className="py-3 px-4 text-right tabular text-[#929CAB]">{item.reserved_qty}</td>
                  <td className="py-3 px-4 text-right tabular text-[#929CAB]">{item.reorder_level}</td>
                  <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{fmtCurrency(item.effective_unit_cost, currency)}</td>
                  <td className="py-3 px-4 text-right tabular font-medium text-[#F4F3EF]">{fmtCurrency(item.inventory_value, currency)}</td>
                  <td className={`py-3 px-4 cd-micro text-[10px] font-medium ${statusTextColor(item.velocity)}`}>
                    {humanizeLabel(item.velocity)} · {item.last_sold_days_ago}d
                  </td>
                  <td className={`py-3 px-4 cd-micro text-[10px] font-medium ${statusTextColor(item.status)}`}>
                    {humanizeLabel(item.status)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <form onSubmit={handleTransfer} className="cd-card p-6">
        <h2 className="cd-heading text-xl font-medium text-[#F4F3EF] mb-4">
          Transfer stock between warehouse and truck
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            value={transfer.part_number}
            onChange={(e) => setTransfer({ ...transfer, part_number: e.target.value })}
            className="h-9 px-3 cd-input text-sm"
          >
            {snapshot.catalog.map((c) => (
              <option key={c.part_number} value={c.part_number}>{c.part_number}</option>
            ))}
          </select>
          <select
            value={transfer.from_location}
            onChange={(e) => setTransfer({ ...transfer, from_location: e.target.value })}
            className="h-9 px-3 cd-input text-sm"
          >
            <option>Central Warehouse</option>
            <option>Truck T-01</option>
            <option>Truck T-02</option>
          </select>
          <select
            value={transfer.to_location}
            onChange={(e) => setTransfer({ ...transfer, to_location: e.target.value })}
            className="h-9 px-3 cd-input text-sm"
          >
            <option>Truck T-01</option>
            <option>Truck T-02</option>
            <option>Central Warehouse</option>
          </select>
          <input
            type="number"
            min="1"
            required
            value={transfer.quantity}
            onChange={(e) => setTransfer({ ...transfer, quantity: e.target.value })}
            className="h-9 px-3 cd-input text-sm tabular"
          />
          <button
            type="submit"
            disabled={busy}
            className="h-9 px-4 cd-btn-primary text-[11px] cd-micro font-medium cursor-pointer"
          >
            Transfer Stock
          </button>
        </div>

        {snapshot.transfers.length > 0 && (
          <div className="mt-4 pt-4 border-t border-[#252F3D] space-y-1.5 text-xs text-[#D9E0E8]">
            {snapshot.transfers.slice(0, 5).map((t) => (
              <div key={t.transfer_id}>
                <strong className="tabular text-[#C8A96B]">{t.transfer_id}</strong> · {t.quantity} × {t.part_number} · {t.from_location} → {t.to_location}
              </div>
            ))}
          </div>
        )}
      </form>
    </div>
  );
}

export function ProcurementView({ snapshot, apiCall, onSnapshot, onError }: OpsProps) {
  const currency = snapshot.reconciliation.config.currency;
  const { suppliers, ppv } = snapshot.supplier_intelligence;

  const handleReceive = async (poNumber: string) => {
    try {
      const res = await apiCall<{ snapshot: DashboardSnapshot }>(
        `/api/purchase-orders/${encodeURIComponent(poNumber)}/receive`,
        { method: "POST" }
      );
      onSnapshot(res.snapshot);
    } catch (err) {
      onError((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="cd-micro text-[10px] text-[#C8A96B]">04 · The Creation · Supply Sovereignty</div>
        <h1 className="cd-heading text-3xl sm:text-4xl font-normal text-[#F4F3EF] mt-1">
          Purchase orders and suppliers
        </h1>
        <p className="mt-1 text-sm text-[#929CAB]">
          Goods receipt updates inventory and recalculates date-aware PO costs automatically
        </p>
      </div>

      <div className="cd-card overflow-hidden">
        <div className="px-6 py-4 border-b border-[#252F3D] cd-heading text-xl font-medium text-[#F4F3EF]">
          Purchase orders
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                <th className="py-3 px-4 font-medium">PO Number</th>
                <th className="py-3 px-4 font-medium">Supplier</th>
                <th className="py-3 px-4 font-medium">Order Date</th>
                <th className="py-3 px-4 font-medium">Received</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252F3D]/70">
              {snapshot.purchase_orders.map((po) => {
                const total = po.lines.reduce((s, l) => s + l.quantity * l.unit_cost, 0);
                return (
                  <tr key={po.po_number} className="hover:bg-[#101827]/70 transition-colors">
                    <td className="py-3 px-4 tabular font-medium text-[#F4F3EF]">{po.po_number}</td>
                    <td className="py-3 px-4 text-[#D9E0E8]">{po.supplier_name}</td>
                    <td className="py-3 px-4 tabular text-[#929CAB]">{po.order_date}</td>
                    <td className="py-3 px-4 tabular text-[#929CAB]">{po.received_date ?? "—"}</td>
                    <td className="py-3 px-4 text-right tabular font-medium text-[#F4F3EF]">{fmtCurrency(total, po.currency)}</td>
                    <td className={`py-3 px-4 cd-micro text-[10px] font-medium ${statusTextColor(po.status)}`}>{humanizeLabel(po.status)}</td>
                    <td className="py-3 px-4">
                      {po.status !== "received" && po.status !== "cancelled" ? (
                        <button
                          type="button"
                          onClick={() => handleReceive(po.po_number)}
                          className="cd-micro text-[10px] font-medium text-[#C8A96B] hover:underline cursor-pointer"
                        >
                          Receive Goods
                        </button>
                      ) : (
                        <span className="cd-micro text-[10px] text-[#6EE7B7]">Complete</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="cd-card overflow-hidden">
          <div className="px-6 py-4 border-b border-[#252F3D] cd-heading text-xl font-medium text-[#F4F3EF]">
            Supplier performance
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                  <th className="py-3 px-4 font-medium">Supplier</th>
                  <th className="py-3 px-4 font-medium text-right">Received</th>
                  <th className="py-3 px-4 font-medium text-right">Avg PPV</th>
                  <th className="py-3 px-4 font-medium text-right">On-Time</th>
                  <th className="py-3 px-4 font-medium">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252F3D]/70">
                {suppliers.map((s) => (
                  <tr key={s.supplier_id} className="hover:bg-[#101827]/70 transition-colors">
                    <td className="py-3 px-4 font-medium text-[#F4F3EF]">{s.name}</td>
                    <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{fmtCurrency(s.received_po_value, currency)}</td>
                    <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{fmtPct(s.avg_ppv_pct)}</td>
                    <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{fmtPct(s.on_time_rate_pct)}</td>
                    <td className={`py-3 px-4 cd-micro text-[10px] font-medium ${statusTextColor(s.risk_level)}`}>{humanizeLabel(s.risk_level)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="cd-card overflow-hidden">
          <div className="px-6 py-4 border-b border-[#252F3D] cd-heading text-xl font-medium text-[#F4F3EF]">
            Purchase price variance (PO vs catalog)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#252F3D] bg-[#080F1D]/80 text-left cd-micro text-[10px] text-[#929CAB]">
                  <th className="py-3 px-4 font-medium">PO / Part</th>
                  <th className="py-3 px-4 font-medium text-right">PO Cost</th>
                  <th className="py-3 px-4 font-medium text-right">Catalog</th>
                  <th className="py-3 px-4 font-medium text-right">Total Var.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#252F3D]/70">
                {ppv.map((row, idx) => (
                  <tr key={`${row.po_number}-${row.part_number}-${idx}`} className="hover:bg-[#101827]/70 transition-colors">
                    <td className="py-3 px-4 tabular text-xs">
                      <span className="font-medium text-[#F4F3EF]">{row.part_number}</span>
                      <span className="text-[#929CAB]"> · {row.po_number}</span>
                    </td>
                    <td className="py-3 px-4 text-right tabular text-[#D9E0E8]">{fmtCurrency(row.po_unit_cost, currency)}</td>
                    <td className="py-3 px-4 text-right tabular text-[#929CAB]">{fmtCurrency(row.catalog_unit_cost, currency)}</td>
                    <td className={`py-3 px-4 text-right tabular font-medium ${row.total_variance <= 0 ? "text-[#6EE7B7]" : "text-[#F87171]"}`}>
                      {fmtCurrency(row.total_variance, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
