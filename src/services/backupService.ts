import type {
  InstituteBackupSnapshot,
  InstituteBackupRow,
  BackupOperationResult,
} from "../types/backup";
import { supabase } from "../lib/supabase";
import { getActiveInstituteId, resolveInstituteId } from "../utils/tenantContext";
import {
  verifyBackupSnapshotIntegrity,
  computeBackupSnapshotChecksum,
} from "../utils/securityValidation";

let mockClient: any = null;

/**
 * For testing purposes: inject a mock Supabase client
 */
export function setSupabaseClient(client: any) {
  mockClient = client;
}

function getClient(): any {
  return mockClient || supabase;
}

/**
 * Dry-run verification of a backup snapshot object or JSON string.
 * Validates version "1.0", table structure, prototype-pollution safety,
 * tenant match (when activeInstituteId is set), and deterministic checksum.
 */
export function verifyBackupFile(
  backupJson: unknown,
  expectedInstituteId?: string | null
): {
  valid: boolean;
  error?: string;
  tableCount: number;
  totalRecords: number;
  computedChecksum?: string;
  parsed?: InstituteBackupSnapshot;
} {
  if (!backupJson) {
    return {
      valid: false,
      error: "Backup data is required.",
      tableCount: 0,
      totalRecords: 0,
    };
  }

  let parsed: any = backupJson;
  if (typeof backupJson === "string") {
    try {
      parsed = JSON.parse(backupJson);
    } catch (e: any) {
      return {
        valid: false,
        error: `Invalid JSON format: ${e?.message || "parse error"}`,
        tableCount: 0,
        totalRecords: 0,
      };
    }
  }

  const check = verifyBackupSnapshotIntegrity(parsed, {
    expectedInstituteId: expectedInstituteId ?? getActiveInstituteId(),
  });

  if (!check.valid) {
    return check;
  }

  return {
    ...check,
    parsed: parsed as InstituteBackupSnapshot,
  };
}

/**
 * Trigger server-side institute backup generation via admin_export_institute_backup RPC.
 * Creates a persisted snapshot record and returns the complete snapshot JSON.
 */
export async function exportBackup(): Promise<{
  data?: InstituteBackupSnapshot;
  error?: string;
}> {
  try {
    const client = await getClient();
    if (!client) {
      return { error: "Supabase client is not configured." };
    }

    const { data, error } = await client.rpc("admin_export_institute_backup");

    if (error) {
      return { error: error.message };
    }

    if (!data) {
      return { error: "No backup data returned from server." };
    }

    const snapshot = data as InstituteBackupSnapshot;
    if (!snapshot.checksum && snapshot.tables) {
      snapshot.checksum = computeBackupSnapshotChecksum({
        version: snapshot.version,
        institute_id: snapshot.institute_id,
        tables: snapshot.tables as Record<string, unknown[]>,
      });
    }

    return { data: snapshot };
  } catch (err: any) {
    return { error: err?.message || "Failed to export institute backup." };
  }
}

/**
 * Downloads a snapshot as a formatted JSON file.
 * If snapshot is not provided, exports a new backup first.
 */
export async function downloadBackupFile(
  snapshot?: InstituteBackupSnapshot
): Promise<{ success: boolean; error?: string }> {
  try {
    let payload = snapshot;
    if (!payload) {
      const exportRes = await exportBackup();
      if (exportRes.error || !exportRes.data) {
        return {
          success: false,
          error: exportRes.error || "Failed to export backup for download.",
        };
      }
      payload = exportRes.data;
    }

    const jsonStr = JSON.stringify(payload, null, 2);
    const dateStr = payload.timestamp
      ? payload.timestamp.replace(/[:.]/g, "-")
      : new Date().toISOString().replace(/[:.]/g, "-");
    const fileName = `pradeep_classes_backup_${dateStr}.json`;

    if (typeof window !== "undefined" && typeof document !== "undefined") {
      const blob = new Blob([jsonStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      const container = document.body || document.documentElement;
      if (container && typeof container.appendChild === "function") {
        container.appendChild(link);
        link.click();
        container.removeChild(link);
      } else {
        link.click();
      }
      setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch (_) {}
      }, 100);
    }

    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to download backup file.",
    };
  }
}

/**
 * Restores institute database from a valid JSON backup snapshot.
 * Performs deep client-side structural validation before invoking admin_restore_institute_backup.
 */
export async function restoreBackup(
  backupJson: any
): Promise<BackupOperationResult> {
  try {
    const verification = verifyBackupFile(backupJson);
    if (!verification.valid || !verification.parsed) {
      return {
        success: false,
        error: verification.error || "Invalid backup payload.",
      };
    }

    const client = await getClient();
    if (!client) {
      return { success: false, error: "Supabase client is not configured." };
    }

    const { data, error } = await client.rpc("admin_restore_institute_backup", {
      p_backup_json: verification.parsed,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    if (data && typeof data === "object" && data.success === false) {
      return {
        success: false,
        error: data.error || data.message || "Failed to restore backup.",
      };
    }

    return {
      success: true,
      message: data?.message || "Institute backup restored successfully",
      restoredCounts: data?.restored_counts,
      snapshotId: data?.pre_restore_snapshot_id,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to restore institute backup.",
    };
  }
}

/**
 * Retrieves the historical backup logs for the institute.
 */
export async function listBackups(): Promise<{
  data: InstituteBackupRow[];
  error?: string;
}> {
  try {
    const client = await getClient();
    if (!client) {
      return { data: [], error: "Supabase client is not configured." };
    }

    const { data, error } = await client
      .from("institute_backups")
      .select(
        "id, institute_id, backup_type, created_at, created_by, record_counts, checksum, notes"
      )
      .order("created_at", { ascending: false });

    if (error) {
      return { data: [], error: error.message };
    }

    return { data: (data || []) as InstituteBackupRow[] };
  } catch (err: any) {
    return { data: [], error: err?.message || "Failed to list backups." };
  }
}

/**
 * Fetches full snapshot JSON for a specific backup ID (for download or inspection).
 */
export async function getBackupSnapshot(
  backupId: string
): Promise<{ data?: InstituteBackupSnapshot; error?: string }> {
  try {
    if (!backupId || typeof backupId !== "string" || backupId.trim() === "") {
      return { error: "Backup ID is required." };
    }
    const client = await getClient();
    if (!client) {
      return { error: "Supabase client is not configured." };
    }
    const { data, error } = await client
      .from("institute_backups")
      .select("snapshot_data")
      .eq("id", backupId.trim())
      .maybeSingle();

    if (error) {
      return { error: error.message };
    }
    if (!data) {
      return { error: "Backup snapshot not found." };
    }
    return { data: data.snapshot_data as InstituteBackupSnapshot };
  } catch (err: any) {
    return { error: err?.message || "Failed to fetch backup snapshot." };
  }
}

/**
 * Reverts a destructive or state-changing action using the immutable audit trail snapshot.
 */
export async function undoAuditAction(
  auditId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!auditId || typeof auditId !== "string" || auditId.trim() === "") {
      return { success: false, error: "Audit ID is required." };
    }

    const client = await getClient();
    if (!client) {
      return { success: false, error: "Supabase client is not configured." };
    }

    const { data, error } = await client.rpc("admin_undo_audit_action", {
      p_audit_id: auditId.trim(),
    });

    if (error) {
      return { success: false, error: error.message };
    }

    if (data && typeof data === "object" && data.success === false) {
      return {
        success: false,
        error: data.error || data.message || "Failed to revert action.",
      };
    }

    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to revert audit action.",
    };
  }
}

/**
 * Purges mock/demo data for pristine production clean handover.
 * Automatically takes a safety pre_purge_snapshot before clearing records.
 */
export async function purgeDemoData(): Promise<BackupOperationResult> {
  try {
    const client = await getClient();
    if (!client) {
      return { success: false, error: "Supabase client is not configured." };
    }

    const { data, error } = await client.rpc("admin_purge_demo_data");

    if (error) {
      return { success: false, error: error.message };
    }

    if (data && typeof data === "object" && data.success === false) {
      return {
        success: false,
        error: data.error || data.message || "Failed to purge demo data.",
      };
    }

    return {
      success: true,
      message: data?.message || "Demo data successfully purged",
      snapshotId: data?.snapshot_id,
      purgedCounts: data?.purged_counts,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to purge demo data.",
    };
  }
}

/**
 * Retrieves recent audit logs for the undo/revert hub.
 */
export async function listAuditLogs(
  limit: number = 20
): Promise<{ data: any[]; error?: string }> {
  try {
    const client = await getClient();
    if (!client) {
      return { data: [], error: "Supabase client is not configured." };
    }
    const { data, error } = await client
      .from("audit_logs")
      .select(
        "id, action, table_name, record_id, before_data, after_data, previous_state, new_state, is_reverted, created_at, actor_id, reverted_at, reverted_by"
      )
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return { data: [], error: error.message };
    }
    const normalized = (data || []).map((row: any) => ({
      ...row,
      entity_type: row.table_name || "system",
      entity_id: row.record_id || null,
      performed_at: row.created_at,
      performed_by: row.actor_id || null,
      previous_state: row.previous_state ?? row.before_data ?? null,
      new_state: row.new_state ?? row.after_data ?? null,
    }));
    return { data: normalized };
  } catch (err: any) {
    return { data: [], error: err?.message || "Failed to list audit logs." };
  }
}

/**
 * Records an explicit security/operational audit event via RPC with graceful direct insert fallback.
 */
export async function recordAuditEvent(params: {
  action: string;
  tableName: string;
  recordId?: string | null;
  previousState?: Record<string, any> | null;
  newState?: Record<string, any> | null;
}): Promise<{ success: boolean; auditId?: string; error?: string }> {
  try {
    const client = await getClient();
    if (!client) {
      return { success: false, error: "Supabase client is not configured." };
    }

    if (typeof client.rpc === "function") {
      const rpcRes = await client
        .rpc("record_security_audit_event", {
          p_action: params.action,
          p_table_name: params.tableName,
          p_record_id: params.recordId || null,
          p_previous_state: params.previousState || null,
          p_new_state: params.newState || null,
        })
        .then(
          (res: any) => res,
          () => ({ data: null, error: { message: "RPC unavailable" } })
        );

      if (!rpcRes?.error && rpcRes?.data) {
        return { success: true, auditId: String(rpcRes.data) };
      }
    }

    const instituteId = await resolveInstituteId(client);
    if (!instituteId || typeof client.from !== "function") {
      return { success: false, error: "Active institute context is not available." };
    }

    let actorId: string | null = null;
    if (typeof client.auth?.getUser === "function") {
      const { data: userData } = await client.auth.getUser();
      actorId = userData?.user?.id || null;
    }

    const { data, error } = await client
      .from("audit_logs")
      .insert({
        institute_id: instituteId,
        actor_id: actorId,
        action: params.action,
        table_name: params.tableName,
        record_id: params.recordId || null,
        before_data: params.previousState || null,
        after_data: params.newState || null,
        previous_state: params.previousState || null,
        new_state: params.newState || null,
      })
      .select("id")
      .maybeSingle();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, auditId: data?.id };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to record audit event.",
    };
  }
}

/**
 * Executes a non-destructive backup export & restoration verification drill.
 * Attempts a live snapshot export first (when connected to Supabase), and runs
 * the 5-stage cryptographic round-trip, tamper, cross-tenant, and prototype-pollution
 * verification suite.
 */
export async function runBackupRestoreVerificationTest(): Promise<{
  passed: boolean;
  usedLiveSnapshot: boolean;
  tableCount: number;
  totalRecords: number;
  checksum: string;
  checks: { name: string; passed: boolean; detail: string }[];
}> {
  const { verifyBackupRestorationRoundTrip } = await import(
    "../utils/productionReadiness"
  );
  let liveSnapshot: InstituteBackupSnapshot | undefined;
  try {
    const exported = await exportBackup();
    if (exported.data && exported.data.version === "1.0") {
      liveSnapshot = exported.data;
    }
  } catch {
    // Fallback to synthetic schema-complete snapshot if offline/unauthenticated
  }

  const report = verifyBackupRestorationRoundTrip(
    liveSnapshot,
    liveSnapshot?.institute_id || getActiveInstituteId() || undefined
  );

  return {
    passed: report.passed,
    usedLiveSnapshot: Boolean(liveSnapshot),
    tableCount: report.tableCount,
    totalRecords: report.totalRecords,
    checksum: report.checksum,
    checks: report.checks,
  };
}

export const backupService = {
  verifyBackupFile,
  exportBackup,
  downloadBackupFile,
  restoreBackup,
  listBackups,
  getBackupSnapshot,
  undoAuditAction,
  purgeDemoData,
  listAuditLogs,
  recordAuditEvent,
  runBackupRestoreVerificationTest,
  setSupabaseClient,
};
