# 🚀 MarginGuard

> **Cloud Dynasty Edition** · *Beyond Boundaries, Beyond Time.*
> Automated parts-to-invoice reconciliation, cost intelligence, revenue recovery, inventory monitoring, procurement oversight, and profit protection.

---

## 📌 What is this project?

**MarginGuard** is a full-stack financial reconciliation, cost intelligence, and profit protection platform built with Node.js, Express, TypeScript, and React. It helps developers, finance teams, and operations managers automatically compare issued field parts and purchase order costs against customer invoices to catch revenue leakage, billing discrepancies, duplicate entries, and shrinking job margins before they erode profitability.

---

## 🎯 Problem Statement

Many field-service businesses, finance teams, and developers face challenges such as:

- **Silent revenue leakage** from parts issued to jobs that never appear on customer invoices.
- **Floating-point rounding errors** in standard financial scripts that distort totals, taxes, and margins.
- **Unreliable cost tracking** when supplier prices change over time or purchase orders arrive out of order.
- **Duplicate records** across split invoices, repeated stock movements, or bulk CSV/JSON imports.
- **Limited auditability** when reconciling discrepancies without calculation traces, role-based controls, or immutable logs.
- **Fragmented reporting** requiring manual spreadsheets across inventory, suppliers, jobs, and invoices.

---

## ✨ Features

- **Exact Financial Reconciliation (`decimal.js`)**: Deterministic arithmetic with configurable rounding modes (`HALF_UP`, `HALF_EVEN`, `UP`, `DOWN`), base currency checks, tax rates, and fallback markup rules.
- **Discrepancy & Anomaly Detection**: Multi-invoice job aggregation, duplicate invoice & stock movement deduplication, unknown/invoice-only part reporting, weighted-average pricing for split invoice lines, normalized + optional Levenshtein fuzzy part matching, and coexisting secondary flags (`cost_variance`, `margin_alert`, `price_variance`, `currency_mismatch`).
- **Per-Line Audit Traces**: Every reconciliation record includes priority, human-readable explanation, `cost_source`, and exact calculation trace.
- **Deterministic Business Intelligence**: Customer, technician, and product profitability, warehouse/truck inventory valuation, reorder & dead-stock alerts, supplier performance, purchase price variance (PPV), duplicate supplier invoice detection, and 30-day run-rate projections.
- **What-If Scenario Simulator**: Non-mutating simulations testing cost inflation, recovery rates, fallback markups, and margin thresholds without altering live workspace data.
- **Multi-Format Exports & Filtered Reports**:
  - 6-sheet Excel executive workbook (`.xlsx` via `exceljs`, strictly write-only)
  - Filtered CSV (with formula-injection neutralization) & JSON exports (`job_id`, `priority`, `flag`, `discrepancy_only`)
  - Plain-text summary report (`.txt`) & print-optimized browser PDF layout
- **Bulk Import with Server-Side Validation**: Preview and apply CSV/JSON datasets (`catalog`, `po_lines`, `jobs`, `movements`, `invoices`) with authoritative server-side re-validation, duplicate skipping, and import history tracking.
- **Security, RBAC & Backup/Restore**: 8-role permission matrix, `scrypt` password hashing with `timingSafeEqual`, in-memory `Authorization: Bearer` sessions, first-run admin password claim (or `MARGINGUARD_ADMIN_PASSCODE`), Zod validation, rate limiting, and authenticated JSON workspace backup/restore.
- **Automation & Audit Trail**: Append-only audit log, manual automation job runner with execution history, and editable alert thresholds/schedule settings.
- **Optional Server-Side AI Analyst**: Advisory executive summaries and natural-language Q&A via `@google/genai` (`GEMINI_API_KEY`) strictly grounded in the deterministic reconciliation snapshot.
- **Cloud Dynasty Design System**: Editorial dark Midnight Glass interface (`#030509` Infinite Black, `#080F1D` Midnight Navy, `#C8A96B` Dynasty Gold, `#AAB7C8` Royal Platinum, `#315D91` Cosmic Blue, `#6550A0` Nebula Violet) with `Cormorant Garamond`, `Instrument Serif`, `Manrope`, `Space Grotesk`, and `IBM Plex Mono` typography, animated geometric emblem, Light Realm contrast section, reduced-motion support, and print overrides.

---

## 🛠️ Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, TypeScript 5.7, Recharts 3, Lucide React |
| **Backend** | Node.js, Express 4, TypeScript (`tsx` in dev, `tsc` for prod), Zod 4 |
| **Financial & Export Engines** | `decimal.js` (exact decimal arithmetic), `exceljs` (write-only `.xlsx` workbooks) |
| **Optional AI Integration** | `@google/genai` (server-side Interactions API, advisory only) |
| **Security** | Node `crypto` (`scrypt` + `timingSafeEqual`), Bearer tokens, Zod validation, rate limiting |
| **Testing & Quality** | `tsx tests/engine.test.ts`, strict TypeScript checks (`npm run lint`) |

---

## 📥 Installation

### Prerequisites

- **Node.js** 20+ (recommended)
- **npm** (or **Bun**, lockfile included)

### Setup Steps

```bash
# 1. Clone the repository
git clone https://github.com/Vedrathod21/marginguard.git
cd marginguard

# 2. Install dependencies
npm install

# 3. Copy environment template (optional — works out of the box with sample data)
cp .env.example .env

# 4. Run tests and type checks
npm test
npm run lint

# 5. Start the development server
npm run dev
```

The app runs at **`http://0.0.0.0:3000`**.

### Environment Variables (`.env.example`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Server port |
| `GEMINI_API_KEY` | *(empty)* | Optional. Enables server-side AI Analyst summaries & Q&A |
| `MARGINGUARD_ADMIN_PASSCODE` | *(empty)* | Optional. Overrides first-run admin password claim |
| `MARGINGUARD_CURRENCY` | `USD` | Default base currency |
| `MARGINGUARD_TAX_RATE_PCT` | `0` | Default tax rate percentage |
| `MARGINGUARD_MARGIN_THRESHOLD_PCT` | `20` | Minimum target margin alert threshold |
| `MARGINGUARD_PRICE_FALLBACK_MARKUP` | `1.35` | Markup applied when catalog/invoice unit price is missing |

---

## 🚀 How to Use

### NPM Scripts

```bash
npm run dev    # Starts Express + Vite middleware on http://0.0.0.0:3000
npm test       # Runs MarginGuard reconciliation, import, auth, store & scale tests
npm run lint   # Type-checks client and server TypeScript configs
npm run build  # Builds dist/client (Vite) and dist/server.js (tsc)
npm start      # Runs production server from dist/server.js
```

### Main Workspace Views

1. **Overview** — KPI summary, revenue/profit/leakage charts, discrepancy mix, and sovereign audit ledger.
2. **Reconciliation** — Rule configurator, filter tabs, search, expandable calculation traces, and recover/dispute/resolve workflows.
3. **Operations** — Jobs, Invoices (status transitions & credit/debit notes), Inventory (transfers & cycle-count adjustments), and Purchase Orders & Suppliers.
4. **Intelligence & Simulator** — Profitability breakdowns, PPV/reorder alerts, 30-day projections, and non-mutating What-If Scenario Simulator.
5. **AI Analyst** — Optional advisory summaries and financial Q&A when `GEMINI_API_KEY` is configured.
6. **Reports & Import** — 6-sheet Excel export, filtered CSV/JSON exports, TXT report, print PDF, bulk CSV/JSON import preview & apply, and import history.
7. **Notifications & Automation** — Live alert feed, manual automation run trigger, and execution log.
8. **Administration** — First-run admin claim / login, 8-role RBAC matrix, alert thresholds & schedule, authenticated backup/restore, and audit trail.

### Key API Endpoints

| Area | Endpoints |
| --- | --- |
| **Health & Snapshot** | `GET /api/health` · `GET /api/dashboard` · `GET /api/sample` |
| **Reconciliation** | `GET /api/reconcile/demo` · `POST /api/reconcile/run` · `POST /api/reconcile` |
| **Reports & Exports** | `GET /api/reports/latest` · `GET /api/reports/latest.{json,txt,csv,xlsx}` *(JSON/CSV support `?job_id=&priority=&flag=&discrepancy_only=`)* |
| **Discrepancies & Audit** | `POST /api/discrepancies/resolve` · `GET /api/audit` |
| **Jobs & Invoices** | `POST /api/jobs` · `GET /api/jobs/:jobId` · `POST /api/invoices` · `PATCH /api/invoices/:id/status` · `POST /api/invoices/:id/notes` |
| **Inventory & Procurement** | `POST /api/inventory/transfer` · `POST /api/inventory/adjust` · `POST /api/purchase-orders/:poNumber/receive` |
| **Import** | `POST /api/import/preview` · `POST /api/import/apply` |
| **Intelligence & Automation** | `POST /api/intelligence/simulate` · `POST /api/automation/run` · `POST /api/notifications/:id/read` |
| **Auth & Admin** | `GET /api/roles` · `GET /api/auth/status` · `POST /api/auth/claim` · `POST /api/auth/login` · `POST /api/auth/logout` · `PUT /api/settings` · `POST /api/reset` · `GET /api/backup` · `POST /api/restore` |
| **AI Analyst (Optional)** | `POST /api/ai/query` · `POST /api/ai/summary` |

---

## 🏗️ Project Architecture

The project follows a modular full-stack architecture:

- **Input Layer** (`src/models.ts`, `src/sampleData.ts`, `src/importer.ts`, `server.ts` Zod schemas):
  Typed domain contracts for catalog items, PO lines, jobs, stock movements, and invoices; safe CSV/JSON bulk import parsing with preview mode and server-side re-validation; schema-validated REST API payloads; and realistic sample data generation.
- **Processing Layer** (`src/store.ts`, `src/auth.ts`, `src/decimal.ts`):
  Coordinates in-memory state, credit/debit note safeguards, stock transfers/adjustments, goods receipts, import history, automation runs, append-only audit logs, authenticated backup/restore, `scrypt` + Bearer RBAC security, and exact `decimal.js` arithmetic primitives.
- **Logic Layer** (`src/engine.ts`, `src/intelligence.ts`, `src/ai.ts`):
  Executes date-aware PO cost resolution, deduplication, multi-invoice aggregation, fuzzy part matching, discrepancy flagging, profitability analytics, PPV/reorder detection, non-mutating What-If simulations, and optional strictly advisory Gemini AI analysis.
- **Output Layer** (`src/exportExcel.ts`, `client/src/`, `server.ts` report routes):
  Delivers the React 19 Cloud Dynasty dashboard (`OverviewView`, `ReconciliationView`, `OperationsViews`, `IntelligenceViews`, `DynastyEmblem`), 6-sheet `.xlsx` executive workbooks, formula-safe CSV/JSON/TXT exports, print-ready PDF views, and REST JSON responses.

---

## 💡 Why use this project?

- **Accuracy you can audit**: Exact decimal math and transparent calculation traces eliminate black-box spreadsheets.
- **Zero-config local evaluation**: Runs immediately on built-in sample data with no mandatory database or API keys.
- **Production-ready safety patterns**: Strict Zod validation, server-side import re-verification, CSV formula neutralization, RBAC password hashing, and rate-limited auth/AI routes.
- **Executive-ready presentation**: Pairs deep financial controls with a refined Cloud Dynasty design system and multi-sheet Excel reporting.
- **Clear extension path**: Swap the in-memory `MarginGuardStore` with PostgreSQL/Cloud SQL or Firestore for persistent multi-tenant deployments.

> **Current Storage Note**: The default runtime uses an in-memory store (state resets on container restart). Use authenticated **Backup / Restore** in Administration to preserve workspace snapshots.

---

## ❓ Frequently Asked Questions (FAQ)

**What is this project?**
MarginGuard is an automated parts-to-invoice reconciliation, cost intelligence, and profit protection web platform that detects revenue leakage, billing discrepancies, duplicate entries, and margin erosion.

**Is this project free?**
Yes, it is developed as an open-source portfolio and reference project. Check repository licensing details in the [License](#-license) section before commercial redistribution.

**How can I install it?**
Clone the repository, run `npm install`, optionally copy `.env.example` to `.env`, and run `npm run dev` to launch the app at `http://localhost:3000`.

**Can developers contribute?**
Yes! See [CONTRIBUTING.md](./CONTRIBUTING.md) for the fork, branch, test, and pull request workflow.

**Is it suitable for beginners?**
Yes. The modular TypeScript layout, included sample data, clear REST endpoints, and self-contained test suite make it easy to explore and learn full-stack financial engineering.

👉 For more detailed answers, see **[FAQ.md](./FAQ.md)**.

---

## 🤝 Contributing

Contributions are welcome! Please read **[CONTRIBUTING.md](./CONTRIBUTING.md)** for branch guidelines, code standards, testing steps, and pull request instructions.

---

## 🐛 Issues and Feedback

Found a bug or have a feature idea? Open a GitHub Issue using the **[Bug Report Template](./.github/ISSUE_TEMPLATE/bug_report.md)** with clear reproduction steps and logs.

---

## 📄 License

No standalone `LICENSE` file is currently committed in this repository. Please check the [GitHub repository](https://github.com/Vedrathod21/marginguard) or contact the author before commercial redistribution.

---

## ⭐ Support

If you find MarginGuard useful or inspiring:

- Star the repository on GitHub: [github.com/Vedrathod21/marginguard](https://github.com/Vedrathod21/marginguard)
- Read more about the creator: **[AUTHOR/ABOUT.md](./AUTHOR/ABOUT.md)**
- Browse profile & repository keywords: **[.github/PROFILE_KEYWORDS.md](./.github/PROFILE_KEYWORDS.md)**

---

**Built by Rathod Ved Manishkumar** · *Cloud Dynasty — Built on Vision, United by Purpose, Defined by Infinity.*