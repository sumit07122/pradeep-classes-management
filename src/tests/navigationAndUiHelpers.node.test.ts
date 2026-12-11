import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getBreadcrumbsForRoute,
  getHomePathForRole,
  getPrimaryTopNavForRole,
  getQuickJumpModulesForRole,
  isPrimaryTopNavActive,
} from "../utils/navigationHelpers";
import {
  getQueryCache,
  getQueryCacheStats,
  invalidateQueryCache,
  setQueryCache,
  withQueryCache,
} from "../utils/queryCache";

describe("Navigation Helpers & Breadcrumb Contracts", () => {
  it("resolves canonical home paths per role", () => {
    assert.equal(getHomePathForRole("admin"), "/dashboard");
    assert.equal(getHomePathForRole("admin"), "/dashboard");
    assert.equal(getHomePathForRole("teacher"), "/dashboard");
    assert.equal(getHomePathForRole("accountant"), "/finance");
    assert.equal(getHomePathForRole("student"), "/portal");
  });

  it("provides concise role-scoped primary top navigation links without sidebar", () => {
    for (const role of ["admin", "admin", "teacher", "accountant", "student"] as const) {
      const items = getPrimaryTopNavForRole(role);
      assert.equal(items.length, 5);
      for (const item of items) {
        assert.ok(item.path.startsWith("/"));
        assert.ok(item.label.length > 0 && item.label.length <= 16);
      }
    }

    const ownerNav = getPrimaryTopNavForRole("admin");
    const financeItem = ownerNav.find((i) => i.id === "finance")!;
    assert.equal(isPrimaryTopNavActive(financeItem, "/finance"), true);

    const studentsItem = ownerNav.find((i) => i.id === "students")!;
    assert.equal(isPrimaryTopNavActive(studentsItem, "/students"), true);
    assert.equal(isPrimaryTopNavActive(studentsItem, "/enquiries"), true);
    assert.equal(isPrimaryTopNavActive(studentsItem, "/dashboard"), false);
  });

  it("builds multi-level hierarchical breadcrumbs for nested finance, settings, and student portal routes", () => {
    const payrollCrumbs = getBreadcrumbsForRoute("/finance/payroll", "admin", "Teacher Payroll");
    assert.deepEqual(payrollCrumbs, [
      { label: "Dashboard", path: "/dashboard" },
      { label: "Finance Desk", path: "/finance" },
      { label: "Teacher Payroll" },
    ]);

    // Accountant home is /finance, so Finance Desk should not be duplicated
    const accountantCrumbs = getBreadcrumbsForRoute("/finance/expenses", "accountant", "Expense Ledger");
    assert.deepEqual(accountantCrumbs, [
      { label: "Finance Desk", path: "/finance" },
      { label: "Expense Ledger" },
    ]);

    const studentFeesCrumbs = getBreadcrumbsForRoute("/portal/fees", "student", "Student Fees & Receipts");
    assert.deepEqual(studentFeesCrumbs, [
      { label: "Student Portal", path: "/portal" },
      { label: "Fees & Receipts" },
    ]);
  });

  it("returns single root breadcrumb on the role home route", () => {
    assert.deepEqual(getBreadcrumbsForRoute("/dashboard", "admin", "Overview"), [
      { label: "Dashboard" },
    ]);
    assert.deepEqual(getBreadcrumbsForRoute("/portal", "student", "Student Portal"), [
      { label: "Student Portal" },
    ]);
  });

  it("enforces strict role boundaries in Ctrl+K quick jump modules", () => {
    const teacherModules = getQuickJumpModulesForRole("teacher");
    const teacherPaths = teacherModules.map((m) => m.path);
    assert.equal(teacherPaths.includes("/attendance"), true);
    assert.equal(teacherPaths.includes("/finance"), false);
    assert.equal(teacherPaths.includes("/migration"), false);
    assert.equal(teacherPaths.includes("/settings/backup"), false);

    const ownerBackupHits = getQuickJumpModulesForRole("admin", "backup");
    assert.equal(ownerBackupHits[0]?.path, "/settings/backup");

    const studentFeesHits = getQuickJumpModulesForRole("student", "receipt");
    assert.equal(studentFeesHits.some((m) => m.path === "/portal/fees"), true);
    assert.equal(studentFeesHits.some((m) => m.path === "/fees"), false);
  });
});

describe("Query Cache Deduplication & LRU Eviction", () => {
  it("deduplicates concurrent in-flight promises for the same cache key", async () => {
    invalidateQueryCache();
    let invocations = 0;
    const fetcher = async () => {
      invocations += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { total: 42 };
    };

    const [r1, r2, r3] = await Promise.all([
      withQueryCache("test:dedupe", fetcher),
      withQueryCache("test:dedupe", fetcher),
      withQueryCache("test:dedupe", fetcher),
    ]);

    assert.equal(invocations, 1);
    assert.deepEqual(r1, { total: 42 });
    assert.deepEqual(r2, { total: 42 });
    assert.deepEqual(r3, { total: 42 });

    // Subsequent call within TTL hits memory cache without invoking fetcher
    const r4 = await withQueryCache("test:dedupe", fetcher);
    assert.equal(invocations, 1);
    assert.deepEqual(r4, { total: 42 });
  });

  it("enforces bounded LRU cache size", () => {
    invalidateQueryCache();
    for (let i = 0; i < 200; i++) {
      setQueryCache(`lru:key:${i}`, i);
    }
    const stats = getQueryCacheStats();
    assert.ok(stats.size <= 160);
    assert.equal(getQueryCache("lru:key:0"), null);
    assert.equal(getQueryCache<number>("lru:key:199")?.data, 199);
  });
});
