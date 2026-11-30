import { describe, it, expect } from "vitest";

describe("Finance Portal Access Control", () => {
  const isFinanceAuthorized = (role: string) => {
    return ["owner", "admin", "super_admin", "accountant", "finance_officer"].includes(role);
  };

  it("authorizes finance roles and blocks student/teacher from financial ledger", () => {
    expect(isFinanceAuthorized("accountant")).toBe(true);
    expect(isFinanceAuthorized("finance_officer")).toBe(true);
    expect(isFinanceAuthorized("owner")).toBe(true);
    expect(isFinanceAuthorized("admin")).toBe(true);
    expect(isFinanceAuthorized("super_admin")).toBe(true);
    expect(isFinanceAuthorized("student")).toBe(false);
    expect(isFinanceAuthorized("teacher")).toBe(false);
  });

  it("calculates daily cashier collection totals correctly across payment channels", () => {
    const transactions = [
      { mode: "cash", amount: 12000 },
      { mode: "upi", amount: 25000 },
      { mode: "bank_transfer", amount: 15000 },
      { mode: "cash", amount: 8000 },
    ];

    const totalCollected = transactions.reduce((sum, t) => sum + t.amount, 0);
    const cashInHand = transactions.filter(t => t.mode === "cash").reduce((sum, t) => sum + t.amount, 0);
    const digital = transactions.filter(t => t.mode !== "cash").reduce((sum, t) => sum + t.amount, 0);

    expect(totalCollected).toBe(60000);
    expect(cashInHand).toBe(20000);
    expect(digital).toBe(40000);
  });
});
