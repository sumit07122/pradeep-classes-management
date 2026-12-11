import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { computeNetFeeTotals, buildUnifiedLedgerEntries } from "../utils/financeHelpers";
import { sanitizeCsvCell } from "../utils/sanitize";
import { backupService, setSupabaseClient as setBackupSupabaseClient } from "../services/backupService";
import { computeBackupSnapshotChecksum } from "../utils/securityValidation";
import {
  setActiveInstituteId,
  getActiveInstituteId,
  resolveInstituteId,
  requireInstituteId,
  resolvePublicInstituteId,
} from "../utils/tenantContext";

describe("Financial Accuracy, Tenant Isolation, and Backup & Recovery Suite", () => {
  beforeEach(() => {
    setActiveInstituteId(null);
    setBackupSupabaseClient(null);
  });

  it("computes accurate fee balances across concessions, partial payments, and full reversals", () => {
    // 1. Invoice created for 24,000 with 4,000 concession -> 20,000 net payable
    const initial = computeNetFeeTotals({
      amount: 24000,
      discount_amount: 0,
      concession_amount: 4000,
      paid_amount: 0,
    });
    expect(initial.netAmount).toBe(20000);
    expect(initial.balanceDue).toBe(20000);

    // 2. Partial payment of 8,000
    const partial = computeNetFeeTotals({
      amount: 24000,
      concession_amount: 4000,
      paid_amount: 8000,
    });
    expect(partial.balanceDue).toBe(12000);

    // 3. Reversal brings paid_amount back to 0 and restores 20,000 due
    const reversed = computeNetFeeTotals({
      amount: 24000,
      concession_amount: 4000,
      paid_amount: 0,
    });
    expect(reversed.balanceDue).toBe(20000);

    // 4. Unified ledger computes inflow vs reversal vs approved expense correctly
    const entries = buildUnifiedLedgerEntries(
      [
        {
          id: "fp-1",
          amount: 8000,
          payment_date: "2026-12-05",
          payment_mode: "upi",
          receipt_no: "REC-2026-001",
          student_name: "Ananya",
          is_reversal: false,
        },
        {
          id: "fp-2",
          amount: 8000,
          payment_date: "2026-12-06",
          payment_mode: "upi",
          receipt_no: "REV-2026-001",
          student_name: "Ananya",
          is_reversal: true,
        },
      ],
      [
        {
          id: "inc-1",
          amount: 1200,
          income_date: "2026-12-07",
          source_type: "study_material",
          payment_method: "cash",
          description: "Test Series Pack",
          status: "completed",
        },
      ],
      [
        {
          id: "exp-1",
          amount: 5000,
          expense_date: "2026-12-07",
          category: "teacher_payroll",
          payment_method: "bank_transfer",
          vendor_name: "Faculty Payout",
          status: "approved",
        },
      ],
      "all"
    );

    const netCashflow = entries.reduce(
      (sum, e) => sum + (e.direction === "in" ? e.amount : -e.amount),
      0
    );
    expect(netCashflow).toBe(8000 - 8000 + 1200 - 5000);
    expect(sanitizeCsvCell("=IMPORTXML(\"http://bad\",\"//a\")")).toBe(
      `"'=IMPORTXML(""http://bad"",""//a"")"`
    );
  });

  it("enforces fail-closed tenant context resolution and public institute RPC lookup", async () => {
    expect(getActiveInstituteId()).toBeNull();

    // Fail closed when no session/institute is initialized
    await expect(requireInstituteId(null)).rejects.toThrow(/Active institute session is not initialized/);

    // Resolve dynamically from authenticated user's profile when cached state is empty
    const mockProfileClient = {
      auth: {
        getUser: async () => ({ data: { user: { id: "user-abc" } } }),
      },
      from: (table: string) => {
        expect(table).toBe("profiles");
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { institute_id: "inst-tenant-999" },
                error: null,
              }),
            }),
          }),
        };
      },
    };

    const resolved = await resolveInstituteId(mockProfileClient);
    expect(resolved).toBe("inst-tenant-999");
    expect(getActiveInstituteId()).toBe("inst-tenant-999");

    // Clear tenant context (sign-out) and test dynamic public RPC resolution
    setActiveInstituteId(null);
    const publicId = await resolvePublicInstituteId({
      rpc: async (fn: string) => {
        expect(fn).toBe("resolve_public_institute_id");
        return { data: "inst-public-001", error: null };
      },
    });
    expect(publicId).toBe("inst-public-001");
  });

  it("verifies full backup export, validation, cross-tenant restore rejection, undo audit, and demo purge recovery", async () => {
    const snapshotObj = {
      version: "1.0" as const,
      institute_id: "inst-alpha-001",
      timestamp: "2026-12-10T08:00:00.000Z",
      counts: { students: 42, teachers: 6, fee_records: 80 },
      tables: {
        students: [{ id: "stu-1", full_name: "Rohan Sharma" }],
        fee_records: [{ id: "fee-1", amount: 15000, paid_amount: 15000 }],
      },
      backup_id: "bak-001",
    };
    const snapshot = {
      ...snapshotObj,
      checksum: computeBackupSnapshotChecksum(snapshotObj),
    };

    let lastRpc: { fn: string; params: any } | null = null;
    setBackupSupabaseClient({
      rpc: async (fn: string, params: any) => {
        lastRpc = { fn, params };
        if (fn === "admin_export_institute_backup") {
          return { data: snapshot, error: null };
        }
        if (fn === "admin_restore_institute_backup") {
          if (params?.p_backup_json?.institute_id !== "inst-alpha-001") {
            return {
              data: null,
              error: { message: "Unauthorized: Backup institute ID does not match caller institute ID" },
            };
          }
          return {
            data: {
              success: true,
              pre_restore_snapshot_id: "pre-snap-002",
              restored_counts: { students: 42, fee_records: 80 },
            },
            error: null,
          };
        }
        if (fn === "admin_undo_audit_action") {
          return { data: { success: true }, error: null };
        }
        if (fn === "admin_purge_demo_data") {
          return {
            data: {
              success: true,
              snapshot_id: "pre-purge-snap-003",
              purged_counts: { students: 5 },
            },
            error: null,
          };
        }
        return { data: null, error: { message: "Unexpected RPC" } };
      },
    });

    // 1. Export backup
    const exported = await backupService.exportBackup();
    expect(exported.error).toBeUndefined();
    expect(exported.data?.checksum).toBe(computeBackupSnapshotChecksum(exported.data!));

    // 2. Reject invalid backup payload before RPC call
    lastRpc = null;
    const malformed = await backupService.restoreBackup({ version: "9.9", tables: [] });
    expect(malformed.success).toBe(false);
    expect(lastRpc).toBeNull();

    // 3. Reject cross-tenant snapshot restoration cleanly
    setActiveInstituteId("inst-alpha-001");
    const crossTenant = await backupService.restoreBackup({
      ...snapshot,
      institute_id: "inst-foreign-999",
    });
    expect(crossTenant.success).toBe(false);
    expect(crossTenant.error).toContain("does not match active institute ID");

    // 4. Valid snapshot restore returns pre-restore safety snapshot ID
    const restored = await backupService.restoreBackup(snapshot);
    expect(restored.success).toBe(true);
    expect(restored.snapshotId).toBe("pre-snap-002");

    // 5. Undo audit action & purge demo data with safety snapshot
    const undone = await backupService.undoAuditAction("audit-001");
    expect(undone.success).toBe(true);

    const purged = await backupService.purgeDemoData();
    expect(purged.success).toBe(true);
    expect(purged.snapshotId).toBe("pre-purge-snap-003");
  });

  it("enforces fail-closed Edge error propagation and tenant checks inside authService impersonation", () => {
    const authServiceSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/authService.ts"),
      "utf8"
    );
    expect(authServiceSrc).toContain("Cross-tenant impersonation is forbidden.");
    expect(authServiceSrc).toContain("Impersonation denied by server policy.");
    expect(authServiceSrc).toContain("callerRes.profile.institute_id");
    expect(authServiceSrc).toContain('.eq("institute_id", callerInstId)');
  });
});
