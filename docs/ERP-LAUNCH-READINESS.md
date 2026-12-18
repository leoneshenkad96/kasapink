# ERP launch readiness

This release candidate changes application behavior, not business data or the database schema.

## Implementation
- Waste locks the affected inventory row while checking availability. Archived items and quantities greater than current stock are rejected without reducing stock or recording a charge. The UI shows available stock and prevents duplicate clicks in the same form.
- Archive ingredient requires zero stock and no direct or preparation recipe references. It preserves recipes and historical records. Stock exports exclude ordinary archived rows and separately label previous archived items with a non-zero balance; these are not included in active inventory valuation.
- F&B waste and operating expenses have independent transaction dates. Report filters no longer set these dates. New business dates default to WIB.
- The earlier audit corrections are retained: active-only low stock counts, explicit product/ingredient selection, sales stock/HPP checks before submit, and incomplete estimated HPP is not shown as full margin.

## Verification
1. `pnpm typecheck` and `pnpm build` must pass.
2. `node scripts/demo-single-menu.mjs`: runs actual route handlers on a disposable in-memory database and asserts stock, prep, sales, HPP, finance, export, role, and archive/waste results.
3. `PG_BIN=/path/to/postgresql/bin node --test scripts/erp-postgres.test.mjs`: starts a distinct PostgreSQL instance and verifies integration, including two simultaneous waste requests where only one may commit.
4. `pnpm exec playwright test audit-input-safety.spec.ts` against a local development server. Requests are intercepted and never sent to production.
5. Use the encrypted backup/restore runbook and prove a recent production-sourced encrypted backup can restore into an isolated database. A dummy restore or JSON export is not a substitute.

## Production gate
- Confirm which products are offered at launch. Verify their recipe components, quantities, unit conversions, yields and portion sizes. Reconcile opening inventory and actual unit costs against counted stock and purchase documents.
- Reconcile any legacy negative or archived balances before using inventory valuation as a business figure. Preserve the history; do not invent purchases or rewrite earlier HPP.
- Use a recently backed-up deployment. Record its deployment ID and the previous healthy deployment alias. Deploy only the reviewed source and use the normal promotion process; no database migration is required by this patch.
- After promotion, confirm dashboard, active inventory, latest period reports and permissions without creating fake production transactions. Start with a real small pilot transaction approved by the operator, compare product cost, stock movements and finance report before launch.
