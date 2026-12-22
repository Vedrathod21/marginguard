# 🧑‍🔬 Frequently Asked Questions (FAQ) — MarginGuard

## General Questions

### What is MarginGuard?
**MarginGuard** (*Cloud Dynasty Edition*) is a full-stack financial reconciliation, cost intelligence, and profit protection platform. It compares issued job parts and purchase order costs against customer invoices to surface missed billables, duplicate entries, cost variances, and margin erosion with complete calculation traces.

### Why was this project created?
Field-service and operations teams often lose money to unbilled parts, outdated supplier costs, split-invoice rounding issues, and fragmented spreadsheets. MarginGuard was created to turn manual reconciliation into a deterministic, auditable, and intelligent workflow.

### Who can use this project?
- **Finance Managers & Accountants** reconciling jobs, invoices, credit/debit notes, and supplier pricing.
- **Operations & Inventory Managers** monitoring warehouse/truck stock movements, transfers, reorder points, and dead stock.
- **Developers & Architects** learning or extending exact-decimal financial engines (`decimal.js`), Express/TypeScript APIs, RBAC, and React 19 dashboards.
- **Learners & Researchers** exploring deterministic analytics paired with optional, strictly advisory AI summaries.

---

## Installation Questions

### How do I install this project?
```bash
git clone https://github.com/Vedrathod21/marginguard.git
cd marginguard
npm install
cp .env.example .env   # Optional
npm run dev
```
Open `http://localhost:3000` in your browser. No external database is required to explore the built-in sample dataset.

### What are the requirements?
- **Node.js** 20+ (recommended)
- **npm** (or **Bun**, as `bun.lock` is included)
- Modern web browser (Chrome, Edge, Firefox, or Safari)
- *(Optional)* `GEMINI_API_KEY` in `.env` if you want to enable the server-side AI Analyst endpoints.
- *(Optional)* `MARGINGUARD_ADMIN_PASSCODE` in `.env` if you prefer presetting the admin password instead of claiming it via the UI on first run.

---

## Technical Questions

### Which technologies are used?
- **Frontend**: React 19, Vite 8, Tailwind CSS v4, TypeScript 5.7, Recharts 3, Lucide React
- **Backend**: Node.js, Express 4, TypeScript, Zod 4
- **Precision & Exports**: `decimal.js` for exact decimal arithmetic, `exceljs` for write-only 6-sheet `.xlsx` workbooks, formula-safe CSV/JSON/TXT generators
- **Security**: Node `crypto` (`scrypt` + `timingSafeEqual`), in-memory Bearer sessions, 8-role RBAC matrix, rate limiting
- **Optional AI**: `@google/genai` (server-side only, strictly advisory)

### Can I modify the source code?
Yes. The codebase is cleanly separated into modular files (`src/` for engine, store, auth, importer, intelligence, Excel export, and AI; `client/src/` for the Cloud Dynasty UI; `server.ts` for Express APIs; `tests/engine.test.ts` for verification). Run `npm test` and `npm run lint` after making changes.

### Does it support APIs?
Yes. MarginGuard exposes a REST JSON API on port `3000`, including:
- Health & snapshot endpoints (`GET /api/health`, `GET /api/dashboard`, `GET /api/sample`)
- Core reconciliation (`GET /api/reconcile/demo`, `POST /api/reconcile/run`, `POST /api/reconcile`)
- Filtered & multi-format exports (`GET /api/reports/latest.{json,txt,csv,xlsx}`)
- Jobs, invoices, credit/debit notes, inventory transfers/adjustments, and PO receiving
- Bulk import preview & server-validated apply (`POST /api/import/preview`, `POST /api/import/apply`)
- What-If simulation (`POST /api/intelligence/simulate`), automation runner (`POST /api/automation/run`), and audit trail (`GET /api/audit`)
- RBAC auth, settings, and backup/restore (`GET /api/backup`, `POST /api/restore`)
- Optional AI analyst routes (`POST /api/ai/query`, `POST /api/ai/summary`)

---

## Contribution Questions

### How can I contribute?
Read [CONTRIBUTING.md](./CONTRIBUTING.md) for the complete fork-branch-test-PR workflow and code guidelines. Always run `npm test`, `npm run lint`, and `npm run build` before submitting a pull request.

### How can I report bugs?
Open an issue on GitHub using the [Bug Report Template](./.github/ISSUE_TEMPLATE/bug_report.md). Include steps to reproduce, expected vs. actual behavior, environment details, and any console or server logs.

---

## Support

- **Documentation**: [README.md](./README.md) · [CONTRIBUTING.md](./CONTRIBUTING.md)
- **Author & Contact**: [AUTHOR/ABOUT.md](./AUTHOR/ABOUT.md)
- **Repository**: [github.com/Vedrathod21/marginguard](https://github.com/Vedrathod21/marginguard)
- **Email**: [vedrathod2003@gmail.com](mailto:vedrathod2003@gmail.com)
