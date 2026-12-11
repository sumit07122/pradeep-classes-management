import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { requireInstituteId } from "../utils/tenantContext";
import { schoolsService } from "./schoolsService";

export interface OnboardingDataSnapshot {
  instituteName: string;
  institutePhone: string;
  instituteAddress: string;
  academicSession: string;
  schoolsCount: number;
  batchesCount: number;
  feeStructuresCount: number;
  feeRecordsCount: number;
  teachersCount: number;
  studentsCount: number;
  timetablesCount: number;
  attendanceCount: number;
  whatsappConfigured: boolean;
  backupVerified: boolean;
}

export interface OnboardingStepResult {
  id: string;
  title: string;
  description: string;
  required: boolean;
  completed: boolean;
  detail: string;
  actionLabel: string;
  actionPath: string;
}

export interface OnboardingChecklistEvaluation {
  steps: OnboardingStepResult[];
  requiredCompleted: number;
  requiredTotal: number;
  optionalCompleted: number;
  optionalTotal: number;
  allRequiredComplete: boolean;
  progressPercent: number;
}

export interface OnboardingState {
  isCompleted: boolean;
  completedAt: string | null;
  persistedToTable: boolean;
  evaluation: OnboardingChecklistEvaluation;
}

/**
 * Pure, database-truth evaluation of Institute Onboarding progress.
 * Completion is computed strictly from persisted DB records — never from merely opening a page.
 */
export function evaluateOnboardingChecklist(
  snapshot: OnboardingDataSnapshot
): OnboardingChecklistEvaluation {
  const hasProfile =
    snapshot.instituteName.trim().length >= 2 &&
    snapshot.institutePhone.replace(/\D/g, "").length >= 7 &&
    snapshot.instituteAddress.trim().length >= 5;
  const hasSession = snapshot.academicSession.trim().length >= 4;
  const hasSchools = snapshot.schoolsCount > 0;
  const hasBatches = snapshot.batchesCount > 0;
  const hasFees = snapshot.feeStructuresCount > 0 || snapshot.feeRecordsCount > 0;
  const hasTeachers = snapshot.teachersCount > 0;
  const hasStudents = snapshot.studentsCount > 0;
  const hasTimetable = snapshot.timetablesCount > 0;
  const hasAttendance = snapshot.attendanceCount > 0;

  const coreRequiredDone =
    hasProfile && hasSession && hasSchools && hasBatches && hasFees && hasTeachers && hasStudents;

  const steps: OnboardingStepResult[] = [
    {
      id: "institute_profile",
      title: "Institute Profile & Contact Details",
      description: "Verify institute name, primary phone number, and campus address.",
      required: true,
      completed: hasProfile,
      detail: hasProfile
        ? `${snapshot.instituteName} · ${snapshot.institutePhone}`
        : "Update name, phone, and address in Settings > My Profile.",
      actionLabel: "Edit Profile",
      actionPath: "/settings",
    },
    {
      id: "academic_session",
      title: "Academic Session Configuration",
      description: "Set the active academic year for admissions, batches, and receipts.",
      required: true,
      completed: hasSession,
      detail: hasSession
        ? `Active session: ${snapshot.academicSession}`
        : "Set active academic year (e.g. 2026-2027).",
      actionLabel: "Configure Session",
      actionPath: "/settings",
    },
    {
      id: "school_master",
      title: "School Master List",
      description: "Maintain verified local schools for standardized student admissions.",
      required: true,
      completed: hasSchools,
      detail: hasSchools
        ? `${snapshot.schoolsCount} verified school(s) available`
        : "Add at least one school to the School Master List.",
      actionLabel: "Manage Schools",
      actionPath: "/settings",
    },
    {
      id: "courses_batches",
      title: "Courses & Batches",
      description: "Create active coaching batches with seat capacity and timings.",
      required: true,
      completed: hasBatches,
      detail: hasBatches
        ? `${snapshot.batchesCount} active batch(es) configured`
        : "Create at least one active batch before admitting students.",
      actionLabel: "Setup Batches",
      actionPath: "/batches",
    },
    {
      id: "fee_structures",
      title: "Fee Structures & Billing",
      description: "Configure course fee plans or initial student fee records.",
      required: true,
      completed: hasFees,
      detail: hasFees
        ? `${snapshot.feeStructuresCount} fee plan(s) · ${snapshot.feeRecordsCount} invoice(s)`
        : "Create at least one fee plan or student fee record.",
      actionLabel: "Configure Fees",
      actionPath: "/fees",
    },
    {
      id: "teachers_staff",
      title: "Teachers & Faculty",
      description: "Register teaching staff so lectures and attendance can be assigned.",
      required: true,
      completed: hasTeachers,
      detail: hasTeachers
        ? `${snapshot.teachersCount} active faculty member(s)`
        : "Add at least one teacher record.",
      actionLabel: "Add Faculty",
      actionPath: "/teachers",
    },
    {
      id: "students_directory",
      title: "Student Admissions / Import",
      description: "Admit students individually or import verified student records.",
      required: true,
      completed: hasStudents,
      detail: hasStudents
        ? `${snapshot.studentsCount} student record(s) enrolled`
        : "Admit your first student or run CSV/PDF Data Migration.",
      actionLabel: "Admit / Import",
      actionPath: "/students",
    },
    {
      id: "timetable_schedule",
      title: "Weekly Timetable Slots",
      description: "Schedule batch lectures with room and teacher conflict checking.",
      required: false,
      completed: hasTimetable,
      detail: hasTimetable
        ? `${snapshot.timetablesCount} scheduled slot(s)`
        : "Optional: Add weekly batch lecture timings.",
      actionLabel: "Open Timetable",
      actionPath: "/timetable",
    },
    {
      id: "attendance_rollcall",
      title: "First Attendance Roll Call",
      description: "Verify daily attendance marking for students and faculty.",
      required: false,
      completed: hasAttendance,
      detail: hasAttendance
        ? `${snapshot.attendanceCount} attendance log(s) recorded`
        : "Optional: Mark your first batch roll call.",
      actionLabel: "Mark Attendance",
      actionPath: "/attendance",
    },
    {
      id: "whatsapp_integration",
      title: "WhatsApp Cloud Alerts",
      description: "Connect encrypted Meta WhatsApp token for automated parent alerts.",
      required: false,
      completed: snapshot.whatsappConfigured,
      detail: snapshot.whatsappConfigured
        ? "WhatsApp Cloud API configured"
        : "Optional: Enable WhatsApp notifications in Settings.",
      actionLabel: "Configure WhatsApp",
      actionPath: "/settings",
    },
    {
      id: "backup_readiness",
      title: "Backup & Recovery Readiness",
      description: "Review institute backup export and disaster recovery procedures.",
      required: false,
      completed: snapshot.backupVerified,
      detail: snapshot.backupVerified
        ? "Backup snapshot verified"
        : "Optional: Export an initial backup from Settings > Backup.",
      actionLabel: "Backup Center",
      actionPath: "/settings",
    },
    {
      id: "final_review",
      title: "Final Launch Verification",
      description: "All mandatory institute data verified ready for daily operations.",
      required: false,
      completed: coreRequiredDone,
      detail: coreRequiredDone
        ? "All 7 mandatory requirements verified in database"
        : "Complete the remaining required items above first.",
      actionLabel: "Review Setup",
      actionPath: "/settings",
    },
  ];

  const requiredSteps = steps.filter((s) => s.required);
  const optionalSteps = steps.filter((s) => !s.required);
  const requiredCompleted = requiredSteps.filter((s) => s.completed).length;
  const optionalCompleted = optionalSteps.filter((s) => s.completed).length;
  const totalDone = requiredCompleted + optionalCompleted;
  const progressPercent = Math.round((totalDone / steps.length) * 100);

  return {
    steps,
    requiredCompleted,
    requiredTotal: requiredSteps.length,
    optionalCompleted,
    optionalTotal: optionalSteps.length,
    allRequiredComplete: requiredCompleted === requiredSteps.length,
    progressPercent,
  };
}

export const onboardingService = {
  async getOnboardingState(): Promise<OnboardingState> {
    const emptyEval = evaluateOnboardingChecklist({
      instituteName: "",
      institutePhone: "",
      instituteAddress: "",
      academicSession: "",
      schoolsCount: 0,
      batchesCount: 0,
      feeStructuresCount: 0,
      feeRecordsCount: 0,
      teachersCount: 0,
      studentsCount: 0,
      timetablesCount: 0,
      attendanceCount: 0,
      whatsappConfigured: false,
      backupVerified: false,
    });

    if (!isSupabaseConfigured || !supabase) {
      return {
        isCompleted: false,
        completedAt: null,
        persistedToTable: false,
        evaluation: emptyEval,
      };
    }

    const [
      settingsRes,
      schoolsRes,
      batchesRes,
      feeStructRes,
      feeRecordsRes,
      teachersRes,
      studentsRes,
      timetableRes,
      attendanceRes,
      whatsappRes,
      backupsRes,
      progressRes,
    ] = await Promise.all([
      supabase.from("institute_settings").select("*").maybeSingle(),
      schoolsService.getSchools(),
      supabase.from("batches").select("id", { count: "exact", head: true }),
      supabase.from("fee_structures").select("id", { count: "exact", head: true }),
      supabase.from("fee_records").select("id", { count: "exact", head: true }),
      supabase.from("teachers").select("id", { count: "exact", head: true }),
      supabase.from("students").select("id", { count: "exact", head: true }),
      supabase.from("timetables").select("id", { count: "exact", head: true }),
      supabase.from("attendance").select("id", { count: "exact", head: true }),
      supabase
        .from("whatsapp_settings")
        .select("is_enabled, has_api_token")
        .maybeSingle(),
      supabase
        .from("activity_logs")
        .select("id", { count: "exact", head: true })
        .ilike("action", "%backup%"),
      supabase.from("institute_onboarding_progress").select("*").maybeSingle(),
    ]);

    const settings = settingsRes.data || {};
    const snapshot: OnboardingDataSnapshot = {
      instituteName: String(settings.institute_name || ""),
      institutePhone: String(settings.phone || ""),
      instituteAddress: String(settings.address || ""),
      academicSession: String(settings.academic_year || settings.current_academic_year || ""),
      schoolsCount: (schoolsRes.data || []).length,
      batchesCount: batchesRes.count || 0,
      feeStructuresCount: feeStructRes.count || 0,
      feeRecordsCount: feeRecordsRes.count || 0,
      teachersCount: teachersRes.count || 0,
      studentsCount: studentsRes.count || 0,
      timetablesCount: timetableRes.count || 0,
      attendanceCount: attendanceRes.count || 0,
      whatsappConfigured: Boolean(whatsappRes.data?.is_enabled && whatsappRes.data?.has_api_token),
      backupVerified: (backupsRes.count || 0) > 0,
    };

    const evaluation = evaluateOnboardingChecklist(snapshot);

    // Check dedicated table first, then workspace_preferences fallback
    const tableMissing = Boolean(
      progressRes.error &&
        (progressRes.error.code === "42P01" ||
          progressRes.error.code === "PGRST205" ||
          /institute_onboarding_progress|does not exist/i.test(progressRes.error.message || ""))
    );

    if (!tableMissing && progressRes.data) {
      return {
        isCompleted: Boolean(progressRes.data.is_completed),
        completedAt: progressRes.data.completed_at || null,
        persistedToTable: true,
        evaluation,
      };
    }

    const prefOnboarding = settings.workspace_preferences?.onboarding;
    return {
      isCompleted: Boolean(prefOnboarding?.is_completed),
      completedAt: prefOnboarding?.completed_at || null,
      persistedToTable: !tableMissing,
      evaluation,
    };
  },

  async completeOnboarding(): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }

    const currentState = await this.getOnboardingState();
    if (!currentState.evaluation.allRequiredComplete) {
      const missing = currentState.evaluation.steps
        .filter((s) => s.required && !s.completed)
        .map((s) => s.title);
      return {
        success: false,
        error: `Cannot finish onboarding until required setup steps are completed: ${missing.join(", ")}.`,
      };
    }

    try {
      const instituteId = await requireInstituteId(supabase);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const now = new Date().toISOString();
      const completedStepIds = currentState.evaluation.steps
        .filter((s) => s.completed)
        .map((s) => s.id);

      const { error } = await supabase.from("institute_onboarding_progress").upsert(
        {
          institute_id: instituteId,
          is_completed: true,
          completed_at: now,
          completed_by: user?.id || null,
          completed_steps: completedStepIds,
          updated_at: now,
        },
        { onConflict: "institute_id" }
      );

      if (!error) {
        return { success: true };
      }

      // Graceful fallback into institute_settings.workspace_preferences if Migration 0043 is pending
      const { data: settingsRow } = await supabase
        .from("institute_settings")
        .select("id, workspace_preferences")
        .eq("institute_id", instituteId)
        .maybeSingle();

      if (settingsRow?.id) {
        const prevPrefs =
          settingsRow.workspace_preferences && typeof settingsRow.workspace_preferences === "object"
            ? settingsRow.workspace_preferences
            : {};
        const { error: prefErr } = await supabase
          .from("institute_settings")
          .update({
            workspace_preferences: {
              ...prevPrefs,
              onboarding: {
                is_completed: true,
                completed_at: now,
                completed_steps: completedStepIds,
              },
            },
            updated_at: now,
          })
          .eq("id", settingsRow.id);

        if (!prefErr) {
          return { success: true };
        }
      }

      return { success: false, error: error.message };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to save onboarding completion." };
    }
  },

  async reopenOnboarding(): Promise<{ success: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database service is not configured." };
    }

    try {
      const instituteId = await requireInstituteId(supabase);
      const now = new Date().toISOString();

      const { error } = await supabase.from("institute_onboarding_progress").upsert(
        {
          institute_id: instituteId,
          is_completed: false,
          completed_at: null,
          updated_at: now,
        },
        { onConflict: "institute_id" }
      );

      if (!error) {
        return { success: true };
      }

      const { data: settingsRow } = await supabase
        .from("institute_settings")
        .select("id, workspace_preferences")
        .eq("institute_id", instituteId)
        .maybeSingle();

      if (settingsRow?.id) {
        const prevPrefs =
          settingsRow.workspace_preferences && typeof settingsRow.workspace_preferences === "object"
            ? settingsRow.workspace_preferences
            : {};
        await supabase
          .from("institute_settings")
          .update({
            workspace_preferences: {
              ...prevPrefs,
              onboarding: {
                is_completed: false,
                completed_at: null,
              },
            },
            updated_at: now,
          })
          .eq("id", settingsRow.id);
        return { success: true };
      }

      return { success: false, error: error.message };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to reopen onboarding checklist." };
    }
  },
};
