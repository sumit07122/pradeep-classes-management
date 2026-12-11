import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  computeNetFeeTotals,
  buildUnifiedLedgerEntries,
  resolveWorkspacePath,
} from "../utils/financeHelpers";
import {
  getQueryCache,
  setQueryCache,
  invalidateQueryCache,
  invalidateFinanceCache,
} from "../utils/queryCache";
import { setSupabaseClient, createIncome, createExpense } from "../services/financeService";
import { stockService, setStockSupabaseClient } from "../services/stockService";
import { sanitizeCsvCell } from "../utils/sanitize";

describe("financeHelpers & role workspace isolation", () => {
  it("computes netAmount and balanceDue after concessions/discounts", () => {
    const res = computeNetFeeTotals({
      amount: 12000,
      discount_amount: 1500,
      concession_amount: 2000,
      paid_amount: 6000,
    });
    expect(res.grossAmount).toBe(12000);
    expect(res.concession).toBe(2000);
    expect(res.netAmount).toBe(10000);
    expect(res.paidAmount).toBe(6000);
    expect(res.balanceDue).toBe(4000);
  });

  it("clamps balanceDue to zero when paid meets or exceeds net fee", () => {
    const res = computeNetFeeTotals({
      amount: 5000,
      discount_amount: 1000,
      paid_amount: 4500,
    });
    expect(res.netAmount).toBe(4000);
    expect(res.balanceDue).toBe(0);
  });

  it("builds chronological unified ledger and filters by category cleanly", () => {
    const feePayments = [
      {
        id: "fp-1",
        amount: 3000,
        payment_date: "2026-04-10",
        payment_mode: "upi",
        receipt_no: "REC-01",
        student_name: "Aarav",
        is_reversal: false,
      },
      {
        id: "fp-rev",
        amount: 1000,
        payment_date: "2026-04-11",
        payment_mode: "cash",
        is_reversal: true,
      },
    ];
    const incomes = [
      {
        id: "inc-1",
        amount: 500,
        income_date: "2026-04-12",
        source_type: "study_material",
        payment_method: "cash",
        description: "Maths module",
        status: "completed",
      },
    ];
    const expenses = [
      {
        id: "exp-1",
        amount: 2200,
        expense_date: "2026-04-11",
        category: "electricity_utilities",
        payment_method: "bank_transfer",
        vendor_name: "Power Corp",
        status: "approved",
      },
    ];

    const allEntries = buildUnifiedLedgerEntries(feePayments, incomes, expenses, "all");
    expect(allEntries.length).toBe(4);
    expect(allEntries[0].id).toBe("inc-inc-1");
    expect(allEntries[allEntries.length - 1].id).toBe("fp-fp-1");

    const reversalEntry = allEntries.find((e) => e.id === "fp-fp-rev");
    expect(reversalEntry?.isReversed).toBe(true);
    expect(reversalEntry?.direction).toBe("out");

    const feeOnly = buildUnifiedLedgerEntries(feePayments, incomes, expenses, "fees");
    expect(feeOnly.length).toBe(2);
    expect(feeOnly.every((e) => e.kind === "fee")).toBe(true);

    const expenseOnly = buildUnifiedLedgerEntries(feePayments, incomes, expenses, "expenses");
    expect(expenseOnly.length).toBe(1);
    expect(expenseOnly[0].id).toBe("exp-exp-1");
  });

  it("isolates workspace redirect routes per role and fails closed for unknown roles", () => {
    expect(resolveWorkspacePath("student")).toBe("/portal");
    expect(resolveWorkspacePath("student", "/finance")).toBe("/portal");
    expect(resolveWorkspacePath("student", "/dashboard")).toBe("/portal");
    expect(resolveWorkspacePath("student", "/diary")).toBe("/diary");

    expect(resolveWorkspacePath("accountant")).toBe("/finance");
    expect(resolveWorkspacePath("accountant", "/students")).toBe("/finance");
    expect(resolveWorkspacePath("accountant", "/fees")).toBe("/fees");

    expect(resolveWorkspacePath("teacher")).toBe("/dashboard");
    expect(resolveWorkspacePath("teacher", "/finance")).toBe("/dashboard");
    expect(resolveWorkspacePath("teacher", "/attendance")).toBe("/attendance");

    expect(resolveWorkspacePath("admin")).toBe("/dashboard");
    expect(resolveWorkspacePath("admin", "/finance")).toBe("/finance");
    expect(resolveWorkspacePath("admin", "/portal")).toBe("/dashboard");
    expect(resolveWorkspacePath(undefined)).toBe("/unauthorized");
    expect(resolveWorkspacePath("super_admin")).toBe("/unauthorized");
  });

  it("immediately invalidates 60s queryCache on finance mutations instead of serving stale entries", async () => {
    setQueryCache("finance:2026-12-02:open", { summary: { total_fees_collected: 10000 } });
    setQueryCache("dashboard:admin:launch", { metrics: { revenue: 10000 } });
    setQueryCache("fees:all", [{ id: "f-1" }]);
    setQueryCache("portal:stu-1:student", { studentInfo: { id: "stu-1" } });

    expect(getQueryCache("finance:2026-12-02:open")?.isFresh).toBe(true);

    // Mock Supabase client for financeService mutations
    setSupabaseClient({
      auth: {
        getUser: async () => ({ data: { user: { id: "admin-1" } } }),
      },
      from: () => ({
        insert: () => ({
          select: () => ({
            single: async () => ({
              data: { id: "inc-new", amount: 1500, status: "completed" },
              error: null,
            }),
          }),
        }),
      }),
    });

    await createIncome({
      source_type: "study_material",
      amount: 1500,
      income_date: "2026-12-08",
      payment_method: "upi",
      description: "Test Book Sale",
    });

    // Finance, dashboard, and fees caches are purged immediately while unrelated portal cache remains intact
    expect(getQueryCache("finance:2026-12-02:open")).toBeNull();
    expect(getQueryCache("dashboard:admin:launch")).toBeNull();
    expect(getQueryCache("fees:all")).toBeNull();
    expect(getQueryCache("portal:stu-1:student")?.isFresh).toBe(true);

    // Repopulate and verify createExpense also invalidates immediately
    setQueryCache("finance:2026-12-02:open", { summary: { total_expenses: 500 } });
    await createExpense({
      category: "stationery_supplies",
      amount: 400,
      expense_date: "2026-12-08",
      payment_method: "cash",
      description: "Markers",
    });
    expect(getQueryCache("finance:2026-12-02:open")).toBeNull();

    setSupabaseClient(null);
    invalidateFinanceCache();
    invalidateQueryCache();
  });

  it("enforces try/finally execution locks and immediate mutation cache invalidation in FinanceDashboard", () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), "src/pages/FinanceDashboard.tsx"),
      "utf-8"
    );
    expect(source).toContain("fetchLockRef.current = true");
    expect(source).toContain("fetchLockRef.current = false");
    expect(source).toContain("pendingForceRefreshRef.current");
    expect(source).toContain("prefsLockRef.current = true");
    expect(source).toContain("prefsLockRef.current = false");
    expect(source).toContain("invalidateFinanceCache()");
    expect(source).toContain("handleMutationSuccess");
  });

  it("enforces atomic try/finally concurrency lock and compensating rollback in stockService.recordStockMovement", async () => {
    let stockQty = 20;
    const movements: Array<{ id: string; quantity_delta: number }> = [];
    let releaseFirstFetch!: () => void;
    const firstFetchGate = new Promise<void>((resolve) => {
      releaseFirstFetch = resolve;
    });
    let fetchCount = 0;

    const makeMockClient = (opts: { failMovementInsert?: boolean; failIncomeInsert?: boolean }) => ({
      auth: {
        getUser: async () => ({ data: { user: { id: "admin-1" } } }),
      },
      from: (table: string) => {
        if (table === "institute_stock_items") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => {
                  fetchCount++;
                  if (fetchCount === 1) await firstFetchGate;
                  return { data: { quantity_in_stock: stockQty }, error: null };
                },
              }),
            }),
            update: (vals: { quantity_in_stock: number }) => ({
              eq: () => ({
                eq: () => {
                  let applied = false;
                  const applyUpdate = () => {
                    if (!applied) {
                      stockQty = vals.quantity_in_stock;
                      applied = true;
                    }
                    return { data: [{ id: "item-1" }], error: null };
                  };
                  return {
                    select: async () => applyUpdate(),
                    then: (resolve: (v: any) => void, reject?: (e: any) => void) =>
                      Promise.resolve(applyUpdate()).then(resolve, reject),
                  };
                },
              }),
            }),
          };
        }
        if (table === "institute_stock_movements") {
          return {
            insert: (row: any) => ({
              select: () => ({
                single: async () => {
                  if (opts.failMovementInsert) {
                    return { data: null, error: new Error("Movement DB constraint failed") };
                  }
                  const rec = { id: `mov-${movements.length + 1}`, quantity_delta: row.quantity_delta };
                  movements.push(rec);
                  return { data: { id: rec.id }, error: null };
                },
              }),
            }),
            delete: () => ({
              eq: async (_col: string, id: string) => {
                const idx = movements.findIndex((m) => m.id === id);
                if (idx >= 0) movements.splice(idx, 1);
                return { error: null };
              },
            }),
          };
        }
        if (table === "institute_incomes") {
          return {
            insert: () => ({
              select: () => ({
                single: async () => {
                  if (opts.failIncomeInsert) {
                    return { data: null, error: new Error("Finance ledger insert rejected") };
                  }
                  return { data: { id: "inc-ok" }, error: null };
                },
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    });

    const item = {
      id: "item-1",
      institute_id: "11111111-2222-3333-4444-555555555555",
      item_name: "Physics Module Vol 1",
      category: "study_material" as const,
      unit_label: "sets",
      quantity_in_stock: 20,
      min_stock_alert: 5,
      unit_cost: 250,
      selling_price: 400,
      is_active: true,
    };

    const failClient = makeMockClient({ failIncomeInsert: true });
    setStockSupabaseClient(failClient);
    setSupabaseClient(failClient);

    // 1. Concurrent overlapping call on same item must be rejected while first is in flight
    const p1 = stockService.recordStockMovement({
      item,
      movementType: "student_sale",
      quantity: 3,
      unitPrice: 400,
      alsoRecordFinanceLedger: true,
    });
    const p2 = stockService.recordStockMovement({
      item,
      movementType: "student_sale",
      quantity: 2,
      unitPrice: 400,
      alsoRecordFinanceLedger: true,
    });

    const res2 = await p2;
    expect(res2.success).toBe(false);
    expect(res2.error).toContain("already in progress");

    releaseFirstFetch();
    const res1 = await p1;
    // Finance insert failed -> stockQty and movements must be rolled back atomically to initial state
    expect(res1.success).toBe(false);
    expect(res1.error).toContain("Finance ledger insert rejected");
    expect(stockQty).toBe(20);
    expect(movements.length).toBe(0);

    // 2. Lock must have been released in finally -> next valid attempt succeeds
    const okClient = makeMockClient({});
    setStockSupabaseClient(okClient);
    setSupabaseClient(okClient);

    const res3 = await stockService.recordStockMovement({
      item,
      movementType: "student_sale",
      quantity: 4,
      unitPrice: 400,
      alsoRecordFinanceLedger: true,
    });
    expect(res3.success).toBe(true);
    expect(stockQty).toBe(16);
    expect(movements.length).toBe(1);

    setStockSupabaseClient(null);
    setSupabaseClient(null);
  });

  it("neutralizes spreadsheet formula injection in CSV exports and removes fake DataMigration fallback", () => {
    expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe(`"'=CMD|' /C calc'!A0"`);
    expect(sanitizeCsvCell("+SUM(A1:A2)")).toBe(`"'+SUM(A1:A2)"`);
    expect(sanitizeCsvCell("@HYPERLINK(\"http://bad\")")).toBe(`"'@HYPERLINK(""http://bad"")"`);

    const feeSvcSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/feesService.ts"),
      "utf-8"
    );
    expect(feeSvcSource).toContain("sanitizeCsvCell(r.student_name");

    const migrationSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/pages/DataMigration.tsx"),
      "utf-8"
    );
    expect(migrationSource).not.toContain("General fallback simulation");
    expect(migrationSource).toContain('selectedCategory === "timetables"');
    expect(migrationSource).toContain('selectedCategory === "fees"');
  });
});

