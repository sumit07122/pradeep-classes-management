import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { getQueryCache, setQueryCache, invalidateQueryCache } from "../utils/queryCache";
import { getLocalIsoDate } from "../utils/dateHelpers";
import { resolveInstituteId } from "../utils/tenantContext";
import type { UserRole } from "../types/auth";

export type NotificationType =
  | "broadcast"
  | "fee_alert"
  | "attendance"
  | "diary"
  | "homework"
  | "payroll"
  | "enquiry"
  | "system";

export interface AppNotificationItem {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  priority: "urgent" | "important" | "normal";
  created_at: string;
  link?: string;
}

export type AppNotification = AppNotificationItem & {
  timestamp?: string;
  read?: boolean;
};

export const ROLE_NOTIFICATION_GUIDE: Record<UserRole, string[]> = {
  admin: [
    "Institute-wide announcements & urgent broadcasts",
    "Unpaid or overdue student fee invoices",
    "Walk-in admission enquiries awaiting follow-up",
    "Daily roll-call attendance & WhatsApp dispatch status",
  ],
  manager: [
    "Coaching operations updates & daily execution alerts",
    "Attendance roll-call completion & defaulter lists",
    "Admission enquiries and lead follow-up queues",
    "Batch capacity and student progress alerts",
  ],
  accountant: [
    "Overdue and partial student fee invoices",
    "Recent fee collection receipts & reversals",
    "Teacher payroll generation and payout reminders",
  ],
  teacher: [
    "Faculty & all-campus announcements",
    "Assigned batch roll-call & class diary status",
    "Upcoming homework deadlines & student doubts",
  ],
  student: [
    "Batch & campus-wide announcements",
    "Assigned homework deadlines & study materials",
    "Fee installment reminders & exam result updates",
  ],
};

function buildStorageKey(role: UserRole, userId?: string): string {
  const effectiveRole = role === "admin" ? "admin" : role;
  return `pc_read_notifications_v2:${effectiveRole}:${userId || "anon"}`;
}

export function getReadNotificationIds(role: UserRole = "admin", userId?: string): string[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) return [];
    const raw = window.localStorage.getItem(buildStorageKey(role, userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveReadNotificationIds(
  role: UserRole = "admin",
  ids: string[],
  userId?: string
): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(
      buildStorageKey(role, userId),
      JSON.stringify(Array.from(new Set(ids)))
    );
  } catch {
    // ignore storage errors
  }
}

async function safeQuery<T>(promiseLike: PromiseLike<T>, fallback: T): Promise<T> {
  try {
    return await promiseLike;
  } catch {
    return fallback;
  }
}

export const notificationService = {
  async fetchForRole(
    role: UserRole = "admin",
    userId?: string,
    forceRefresh = false
  ): Promise<AppNotificationItem[]> {
    const effectiveRole = role === "admin" ? "admin" : role;
    const cacheKey = `notifications:v2:${effectiveRole}:${userId || "anon"}`;

    if (!forceRefresh) {
      const cached = getQueryCache<AppNotificationItem[]>(cacheKey);
      if (cached?.data && cached.isFresh) {
        return cached.data;
      }
    }

    if (!isSupabaseConfigured || !supabase) {
      return [];
    }

    const items: AppNotificationItem[] = [];
    const todayStr = getLocalIsoDate();
    const nowIso = new Date().toISOString();

    try {
      const instituteId = await resolveInstituteId(supabase);
      const applyTenant = (q: any): any =>
        instituteId && q && typeof q.eq === "function" ? q.eq("institute_id", instituteId) : q;

      // 1. Live Institute Announcements (schema-safe select("*"))
      const annRes = await safeQuery(
        applyTenant(
          supabase
            .from("announcements")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(10)
        ),
        { data: null, error: null } as any
      );

      (annRes.data || []).forEach((ann: any) => {
        const target = String(ann.target_role || ann.target_type || "all").toLowerCase();
        const isMatch =
          target === "all" ||
          role === "admin" ||
          (role === "teacher" && (target === "teachers" || target === "teacher")) ||
          (role === "student" && (target === "students" || target === "student"));

        if (isMatch) {
          items.push({
            id: `ann-${ann.id}`,
            title: ann.title || "Campus Broadcast",
            message: ann.message || ann.content || "Open the Notice Board to view full announcement.",
            type: "broadcast",
            priority:
              ann.priority === "urgent"
                ? "urgent"
                : ann.priority === "important"
                ? "important"
                : "normal",
            created_at: ann.created_at || nowIso,
            link: role === "student" ? "/portal/notices" : "/announcements",
          });
        }
      });

      // 2. Role-specific live operational alerts
      if (role === "admin") {
        const [unpaidFeesRes, newLeadsRes, todaySessionsRes, recentDiaryRes, waQueueRes] =
          await Promise.all([
            safeQuery(
              applyTenant(
                supabase
                  .from("fee_records")
                  .select("id", { count: "exact", head: true })
                  .in("status", ["unpaid", "partial", "overdue"])
              ),
              { count: 0 } as any
            ),
            safeQuery(
              applyTenant(
                supabase
                  .from("admission_enquiries")
                  .select("id", { count: "exact", head: true })
                  .in("status", ["new", "contacted", "follow_up"])
              ),
              { count: 0 } as any
            ),
            safeQuery(
              applyTenant(
                supabase
                  .from("class_sessions")
                  .select("id", { count: "exact", head: true })
                  .eq("session_date", todayStr)
              ),
              { count: 0 } as any
            ),
            safeQuery(
              applyTenant(
                supabase
                  .from("class_diary")
                  .select("id, subject, topics_covered, lecture_date, created_at")
                  .order("lecture_date", { ascending: false })
                  .limit(2)
              ),
              { data: [] } as any
            ),
            safeQuery(
              applyTenant(
                supabase
                  .from("whatsapp_message_queue")
                  .select("id", { count: "exact", head: true })
                  .eq("status", "failed")
              ),
              { count: 0 } as any
            ),
          ]);

        if ((unpaidFeesRes.count || 0) > 0) {
          items.push({
            id: `admin-fees-${todayStr}`,
            title: `${unpaidFeesRes.count} Pending Student Fee Invoice(s)`,
            message:
              "Student fee installments are awaiting collection or receipt verification in the Finance & Fee Desk.",
            type: "fee_alert",
            priority: "important",
            created_at: nowIso,
            link: "/fees",
          });
        }

        if ((newLeadsRes.count || 0) > 0) {
          items.push({
            id: `admin-enquiries-${todayStr}`,
            title: `${newLeadsRes.count} Walk-In Admission Enquir${
              newLeadsRes.count === 1 ? "y" : "ies"
            }`,
            message:
              "Prospective student enquiries are awaiting counselor follow-up or admission conversion.",
            type: "enquiry",
            priority: "normal",
            created_at: nowIso,
            link: "/enquiries",
          });
        }

        if ((todaySessionsRes.count || 0) === 0) {
          items.push({
            id: `admin-att-pending-${todayStr}`,
            title: "Today's Roll Call Attendance Pending",
            message: "No batch attendance sessions have been recorded yet for today.",
            type: "attendance",
            priority: "important",
            created_at: nowIso,
            link: "/attendance",
          });
        } else {
          items.push({
            id: `admin-att-logged-${todayStr}`,
            title: `${todaySessionsRes.count} Roll Call Session(s) Logged Today`,
            message: "Daily batch attendance registers have been updated for today's classes.",
            type: "attendance",
            priority: "normal",
            created_at: nowIso,
            link: "/attendance",
          });
        }

        (recentDiaryRes.data || []).forEach((dl: any) => {
          items.push({
            id: `diary-${dl.id}`,
            title: `Class Diary: ${dl.subject || "Lecture"}`,
            message: dl.topics_covered || "Syllabus progress logged in class diary.",
            type: "diary",
            priority: "normal",
            created_at: dl.created_at || dl.lecture_date || nowIso,
            link: "/diary",
          });
        });

        if ((waQueueRes.count || 0) > 0) {
          items.push({
            id: `wa-failed-${todayStr}`,
            title: `${waQueueRes.count} Failed WhatsApp Alert(s)`,
            message: "Some automated parent notifications failed to deliver. Check WhatsApp settings.",
            type: "system",
            priority: "urgent",
            created_at: nowIso,
            link: "/settings/whatsapp",
          });
        }
      } else if (role === "accountant") {
        const overdueRes = await safeQuery(
          applyTenant(
            supabase
              .from("fee_records")
              .select("id, amount, paid_amount")
              .in("status", ["unpaid", "partial", "overdue"])
          ),
          { data: [] } as any
        );

        const overdueRows = overdueRes.data || [];
        if (overdueRows.length > 0) {
          const totalDue = overdueRows.reduce(
            (acc: number, r: any) =>
              acc + Math.max(0, (Number(r.amount) || 0) - (Number(r.paid_amount) || 0)),
            0
          );
          items.push({
            id: `fin-overdue-${todayStr}`,
            title: `${overdueRows.length} Unpaid / Partial Fee Invoices`,
            message: `₹${totalDue.toLocaleString("en-IN")} in pending fee dues require collection or reminders.`,
            type: "fee_alert",
            priority: "important",
            created_at: nowIso,
            link: "/fees",
          });
        }
      } else if (role === "teacher") {
        const hwRes = await safeQuery(
          applyTenant(
            supabase
              .from("homework_assignments")
              .select("id, title, subject, due_date, created_at")
              .order("created_at", { ascending: false })
              .limit(4)
          ),
          { data: [] } as any
        );

        (hwRes.data || []).forEach((hw: any) => {
          items.push({
            id: `hw-${hw.id}`,
            title: `Homework: ${hw.title}`,
            message: `${hw.subject || "Subject"} assignment due on ${hw.due_date || todayStr}.`,
            type: "homework",
            priority: "normal",
            created_at: hw.created_at || nowIso,
            link: "/materials/homework",
          });
        });
      } else if (role === "student") {
        const hwRes = await safeQuery(
          applyTenant(
            supabase
              .from("homework_assignments")
              .select("id, title, subject, due_date, created_at")
              .order("created_at", { ascending: false })
              .limit(4)
          ),
          { data: [] } as any
        );

        (hwRes.data || []).forEach((hw: any) => {
          items.push({
            id: `st-hw-${hw.id}`,
            title: `Assignment: ${hw.title}`,
            message: `${hw.subject || "Class"} homework due by ${hw.due_date || todayStr}.`,
            type: "homework",
            priority: "important",
            created_at: hw.created_at || nowIso,
            link: "/portal/homework",
          });
        });
      }
    } catch {
      // Non-fatal fallback
    }

    setQueryCache(cacheKey, items, 45_000);
    return items;
  },

  async getNotifications(
    role: UserRole = "admin",
    userId?: string,
    forceRefresh = false
  ): Promise<AppNotificationItem[]> {
    return this.fetchForRole(role, userId, forceRefresh);
  },

  invalidate() {
    invalidateQueryCache("notifications:");
  },
};
