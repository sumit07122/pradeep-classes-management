import { describe, it, expect } from "vitest";
import {
  computeNetFeeTotals,
  buildUnifiedLedgerEntries,
  resolveWorkspacePath,
} from "../utils/financeHelpers";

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

    expect(resolveWorkspacePath("owner")).toBe("/dashboard");
    expect(resolveWorkspacePath("owner", "/finance")).toBe("/finance");
    expect(resolveWorkspacePath("admin", "/portal")).toBe("/dashboard");
    expect(resolveWorkspacePath(undefined)).toBe("/unauthorized");
    expect(resolveWorkspacePath("super_admin")).toBe("/unauthorized");
  });
});
