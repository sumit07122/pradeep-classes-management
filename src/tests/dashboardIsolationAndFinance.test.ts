import { describe, it } from "node:test";
import assert from "node:assert/strict";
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
    assert.equal(res.grossAmount, 12000);
    assert.equal(res.concession, 2000);
    assert.equal(res.netAmount, 10000);
    assert.equal(res.paidAmount, 6000);
    assert.equal(res.balanceDue, 4000);
  });

  it("clamps balanceDue to zero when paid meets or exceeds net fee", () => {
    const res = computeNetFeeTotals({
      amount: 5000,
      discount_amount: 1000,
      paid_amount: 4500,
    });
    assert.equal(res.netAmount, 4000);
    assert.equal(res.balanceDue, 0);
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
    assert.equal(allEntries.length, 4);
    assert.equal(allEntries[0].id, "inc-inc-1");
    assert.equal(allEntries[allEntries.length - 1].id, "fp-fp-1");

    const reversalEntry = allEntries.find((e) => e.id === "fp-fp-rev");
    assert.equal(reversalEntry?.isReversed, true);
    assert.equal(reversalEntry?.direction, "out");

    const feeOnly = buildUnifiedLedgerEntries(feePayments, incomes, expenses, "fees");
    assert.equal(feeOnly.length, 2);
    assert.ok(feeOnly.every((e) => e.kind === "fee"));

    const expenseOnly = buildUnifiedLedgerEntries(feePayments, incomes, expenses, "expenses");
    assert.equal(expenseOnly.length, 1);
    assert.equal(expenseOnly[0].id, "exp-exp-1");
  });

  it("isolates workspace redirect routes per user role and blocks cross-role deep links", () => {
    assert.equal(resolveWorkspacePath("student"), "/portal");
    assert.equal(resolveWorkspacePath("student", "/finance"), "/portal");
    assert.equal(resolveWorkspacePath("student", "/dashboard"), "/portal");
    assert.equal(resolveWorkspacePath("student", "/diary"), "/diary");

    assert.equal(resolveWorkspacePath("accountant"), "/finance");
    assert.equal(resolveWorkspacePath("accountant", "/students"), "/finance");
    assert.equal(resolveWorkspacePath("accountant", "/fees"), "/fees");

    assert.equal(resolveWorkspacePath("teacher"), "/dashboard");
    assert.equal(resolveWorkspacePath("teacher", "/finance"), "/dashboard");
    assert.equal(resolveWorkspacePath("teacher", "/attendance"), "/attendance");

    assert.equal(resolveWorkspacePath("owner"), "/dashboard");
    assert.equal(resolveWorkspacePath("owner", "/finance"), "/finance");
    assert.equal(resolveWorkspacePath("admin", "/portal"), "/dashboard");
    assert.equal(resolveWorkspacePath("super_admin"), "/platform");
    assert.equal(resolveWorkspacePath(undefined), "/dashboard");
  });
});
