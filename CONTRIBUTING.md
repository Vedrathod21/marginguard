# Contributing Guidelines

Thank you for your interest in contributing to **MarginGuard**!

## How to Contribute

1. Fork the repository.
2. Clone your fork:
   ```bash
   git clone https://github.com/<your-username>/marginguard.git
   cd marginguard
   npm install
   ```
3. Create a new branch:
   ```bash
   git checkout -b feat/your-feature-name
   ```
4. Make your changes.
5. Test your changes:
   ```bash
   npm test       # Reconciliation, importer, auth, store & benchmark suite
   npm run lint   # Client and server TypeScript checks
   npm run build  # Production Vite + server build check
   ```
6. Commit your changes with a clear, descriptive message.
7. Open a Pull Request describing what changed, why it matters, and how it was verified.

## Code Guidelines

- Write clean and readable TypeScript code.
- Follow existing coding conventions and module boundaries (`src/`, `server.ts`, `client/src/`).
- Use `decimal.js` helpers in `src/decimal.ts` for any monetary or quantity calculations—never raw floating-point arithmetic.
- Validate all API inputs with Zod schemas and preserve server-side security checks (RBAC, rate limiting, formula-safe CSV exports, write-only Excel generation).
- Add comments where business rules or non-obvious edge cases need explanation.
- Update documentation (`README.md`, `FAQ.md`) when adding endpoints, scripts, or environment variables.
- Test before submitting changes.

## Reporting Issues

Use GitHub Issues to report bugs or suggest features. For bugs, please use the [Bug Report Template](./.github/ISSUE_TEMPLATE/bug_report.md) and include clear reproduction steps, environment details, and logs.

Thank you for helping improve this project!
