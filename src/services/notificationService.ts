import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { getQueryCache, setQueryCache } from "../utils/queryCache";
import type { UserRole } from "../types";

export interface AppNotificationItem {
  id: string;
  type: "announcement" | "fee_alert" | "academic" | "diary" | "payroll" | "system";
  title: string;
  message: string;
  created_at: string;
  priority?: "normal" | "high" | "urgent";
  link?: string;
}

const SESSION_START_ISO = "2026-12-02T00:00:00Z";
const SESSION_START_DATE = "2026-12-02";
const READ_KEY_PREFIX = "pc_read_notifications_v2_";

export function getReadNotificationIds(role: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(`${READ_KEY_PREFIX}${role}`) || "[]");
  } catch {
    return [];
  }
}

export function saveReadNotificationIds(role: string, ids: string[]): void {
  try {
    localStorage.setItem(`${READ_KEY_PREFIX}${role}`, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export const ROLE_NOTIFICATION_GUIDE: Record<UserRole, string[]> = {
  owner: [
    "Institute broadcast announcements",
    "Failed WhatsApp dispatches & API status",
    "Daily faculty Class Diary submissions",
  ],
  admin: [
    "Institute broadcast announcements",
    "Failed WhatsApp dispatches & API status",
    "Daily faculty Class Diary submissions",
  ],
  accountant: [
    "Overdue & pending student fee invoices",
    "Pending monthly teacher payroll disbursements",
    "Staff broadcast announcements",
  ],
  teacher: [
    "Staff & batch announcements",
    "Today's scheduled lecture reminders",
    "Recent exam / academic updates",
  ],
  student: [
    "Institute & batch announcements",
    "New Class Diary lessons & homework",
    "New Study Materials & published exam marks",
    "Personal pending / overdue fee alerts",
  ],
};

export const notificationService = {
  async fetchForRole(userRole: UserRole, userId?: string): Promise<AppNotificationItem[]> {
    if (!isSupabaseConfigured || !supabase) return [];

    const cacheKey = `notifications:${userRole}:${userId || "anon"}`;
    const cached = getQueryCache<AppNotificationItem[]>(cacheKey);
    if (cached && cached.isFresh) {
      return cached.data;
    }

    const items: AppNotificationItem[] = [];
    const todayName = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(new Date());

    try {
      // 1. Broadcast announcements (Dec 1+)
      const { data: annData } = await supabase
        .from("announcements")
        .select("id, title, message, content, priority, target_role, target_type, created_at")
        .gte("created_at", SESSION_START_ISO)
        .order("created_at", { ascending: false })
        .limit(10);

      (annData || []).forEach((a: any) => {
        const target = (a.target_role || a.target_type || "all").toLowerCase();
        const visible =
          target === "all" ||
          target === userRole ||
          (["owner", "admin"].includes(userRole) && target !== "student");
        if (!visible) return;
        items.push({
          id: `ann-${a.id}`,
          type: "announcement",
          title: a.title,
          message: a.message || a.content || "",
          created_at: a.created_at,
          priority: (a.priority as any) || "normal",
          link: userRole === "student" ? "/portal" : userRole === "accountant" ? undefined : "/announcements",
        });
      });

      // 2. Role-specific live alerts
      if (userRole === "owner" || userRole === "admin") {
        const [{ count: failedQueueCount }, { count: todayDiaryCount }, { data: waSettings }] =
          await Promise.all([
            supabase
              .from("whatsapp_message_queue")
              .select("id", { count: "exact", head: true })
              .eq("status", "failed"),
            supabase
              .from("class_sessions")
              .select("id", { count: "exact", head: true })
              .gte("session_date", SESSION_START_DATE),
            supabase.from("whatsapp_settings").select("is_enabled, has_api_token").maybeSingle(),
          ]);

        if (failedQueueCount && failedQueueCount > 0) {
          items.push({
            id: `sys-wa-failed-${failedQueueCount}`,
            type: "system",
            title: "WhatsApp Dispatch Alert",
            message: `${failedQueueCount} queued message(s) failed delivery and need attention.`,
            created_at: new Date().toISOString(),
            priority: "high",
            link: "/announcements",
          });
        }

        if (waSettings && !waSettings.is_enabled) {
          items.push({
            id: "sys-wa-not-connected",
            type: "system",
            title: "Connect WhatsApp Cloud API",
            message:
              "Automated attendance alerts, fee receipts, and birthday wishes will send live once WhatsApp credentials are saved.",
            created_at: new Date().toISOString(),
            priority: "normal",
            link: "/settings",
          });
        }

        if (todayDiaryCount && todayDiaryCount > 0) {
          items.push({
            id: `diary-count-${todayDiaryCount}`,
            type: "diary",
            title: "Class Diary Logs Active",
            message: `${todayDiaryCount} lecture diary entry(s) logged since Dec 1.`,
            created_at: new Date().toISOString(),
            priority: "normal",
            link: "/diary",
          });
        }
      } else if (userRole === "accountant") {
        const currentMonth = new Date().toLocaleDateString("en-CA").slice(0, 7);
        const [{ count: overdueCount }, { count: pendingFeeCount }, { count: pendingPayrollCount }] =
          await Promise.all([
            supabase
              .from("fee_records")
              .select("id", { count: "exact", head: true })
              .gte("created_at", SESSION_START_ISO)
              .eq("status", "overdue"),
            supabase
              .from("fee_records")
              .select("id", { count: "exact", head: true })
              .gte("created_at", SESSION_START_ISO)
              .in("status", ["pending", "partial"]),
            supabase
              .from("teacher_payrolls")
              .select("id", { count: "exact", head: true })
              .gte("payroll_month", "2026-12")
              .eq("status", "pending"),
          ]);

        if (overdueCount && overdueCount > 0) {
          items.push({
            id: `fin-overdue-${overdueCount}`,
            type: "fee_alert",
            title: "Overdue Fee Invoices",
            message: `${overdueCount} student invoice(s) are overdue and ready for collection or reminder.`,
            created_at: new Date().toISOString(),
            priority: "urgent",
            link: "/fees",
          });
        } else if (pendingFeeCount && pendingFeeCount > 0) {
          items.push({
            id: `fin-pending-${pendingFeeCount}`,
            type: "fee_alert",
            title: "Pending Student Fee Balances",
            message: `${pendingFeeCount} student fee invoice(s) await collection.`,
            created_at: new Date().toISOString(),
            priority: "normal",
            link: "/fees",
          });
        }

        if (pendingPayrollCount && pendingPayrollCount > 0) {
          items.push({
            id: `fin-payroll-${currentMonth}-${pendingPayrollCount}`,
            type: "payroll",
            title: `Pending Payroll (${currentMonth})`,
            message: `${pendingPayrollCount} faculty salary sheet(s) are awaiting disbursement.`,
            created_at: new Date().toISOString(),
            priority: "high",
            link: "/finance/payroll",
          });
        }
      } else if (userRole === "teacher" && userId) {
        const { data: teacherRow } = await supabase
          .from("teachers")
          .select("id")
          .eq("profile_id", userId)
          .maybeSingle();

        if (teacherRow?.id) {
          const { data: todayClasses } = await supabase
            .from("timetables")
            .select("id, subject, start_time, end_time, room_number, batches(name)")
            .eq("teacher_id", teacherRow.id)
            .eq("day_of_week", todayName)
            .eq("is_active", true)
            .order("start_time");

          if (todayClasses && todayClasses.length > 0) {
            const first: any = todayClasses[0];
            items.push({
              id: `tch-schedule-${SESSION_START_DATE}-${todayName}-${todayClasses.length}`,
              type: "academic",
              title: `${todayClasses.length} Class(es) Today (${todayName})`,
              message: `Next: ${first.subject} (${first.batches?.name || "Batch"}) at ${String(
                first.start_time
              ).slice(0, 5)} in ${first.room_number || "Classroom"}.`,
              created_at: new Date().toISOString(),
              priority: "normal",
              link: "/timetable",
            });
          }
        }
      } else if (userRole === "student" && userId) {
        const { data: stRow } = await supabase
          .from("students")
          .select("id, batch_id")
          .eq("profile_id", userId)
          .maybeSingle();

        if (stRow?.id) {
          const [feeRes, diaryRes, matRes, examRes] = await Promise.all([
            supabase
              .from("fee_records")
              .select("id, title, amount, paid_amount, due_date, status")
              .eq("student_id", stRow.id)
              .gte("created_at", SESSION_START_ISO)
              .neq("status", "paid")
              .limit(3),
            stRow.batch_id
              ? supabase
                  .from("class_sessions")
                  .select("id, subject, session_date, class_diaries(chapter_name, homework_notes)")
                  .eq("batch_id", stRow.batch_id)
                  .gte("session_date", SESSION_START_DATE)
                  .order("session_date", { ascending: false })
                  .limit(3)
              : Promise.resolve({ data: [] } as any),
            stRow.batch_id
              ? supabase
                  .from("study_materials")
                  .select("id, title, subject, created_at")
                  .eq("batch_id", stRow.batch_id)
                  .gte("created_at", SESSION_START_ISO)
                  .order("created_at", { ascending: false })
                  .limit(3)
              : Promise.resolve({ data: [] } as any),
            stRow.batch_id
              ? supabase
                  .from("exams")
                  .select("id, title, subject, exam_date, is_published")
                  .eq("batch_id", stRow.batch_id)
                  .gte("exam_date", SESSION_START_DATE)
                  .order("exam_date", { ascending: true })
                  .limit(3)
              : Promise.resolve({ data: [] } as any),
          ]);

          (feeRes.data || []).forEach((f: any) => {
            const due = Math.max(0, Number(f.amount || 0) - Number(f.paid_amount || 0));
            if (due > 0) {
              items.push({
                id: `st-fee-${f.id}`,
                type: "fee_alert",
                title: f.status === "overdue" ? `Overdue Fee: ${f.title}` : `Fee Due: ${f.title}`,
                message: `Balance ₹${due.toLocaleString("en-IN")} due by ${f.due_date}.`,
                created_at: new Date().toISOString(),
                priority: f.status === "overdue" ? "urgent" : "high",
                link: "/portal",
              });
            }
          });

          (diaryRes.data || []).forEach((d: any) => {
            const cd = Array.isArray(d.class_diaries) ? d.class_diaries[0] : d.class_diaries;
            items.push({
              id: `st-diary-${d.id}`,
              type: "diary",
              title: `New Class Diary: ${d.subject}`,
              message: `${cd?.chapter_name || "Lesson logged"}${
                cd?.homework_notes ? ` • Homework: ${cd.homework_notes}` : ""
              }`,
              created_at: d.session_date,
              priority: "normal",
              link: "/diary",
            });
          });

          (matRes.data || []).forEach((m: any) => {
            items.push({
              id: `st-mat-${m.id}`,
              type: "academic",
              title: `Study Material: ${m.title}`,
              message: `Uploaded for ${m.subject || "your batch"}.`,
              created_at: m.created_at,
              priority: "normal",
              link: "/materials",
            });
          });

          (examRes.data || []).forEach((ex: any) => {
            items.push({
              id: `st-exam-${ex.id}-${ex.is_published}`,
              type: "academic",
              title: ex.is_published ? `Exam Result Published: ${ex.title}` : `Upcoming Exam: ${ex.title}`,
              message: `${ex.subject} • Scheduled for ${ex.exam_date}.`,
              created_at: ex.exam_date,
              priority: ex.is_published ? "high" : "normal",
              link: "/portal",
            });
          });
        }
      }
    } catch (err) {
      console.error("Error fetching notifications:", err);
    }

    setQueryCache(cacheKey, items, 45_000);
    return items;
  },
};
