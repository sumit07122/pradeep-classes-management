import type { InstituteUser } from "../types/user";
import type { UserRole } from "../types/auth";

/**
 * Determine whether the signed-in management user can impersonate ("Login As")
 * a target institute account without privilege escalation.
 */
export function canImpersonateUser(
  callerRole: UserRole | string | undefined,
  callerUserId: string | undefined,
  target: Pick<InstituteUser, "id" | "role" | "is_active">
): boolean {
  if (!target.is_active) return false;
  const isSelf = Boolean(callerUserId && target.id === callerUserId);
  if (isSelf) return false;
  if (callerRole !== "admin") return false;
  return true;
}

export type AccountManagementAction =
  | "edit_username"
  | "reset_password"
  | "toggle_status"
  | "delete";

export function canManageTargetAccount(
  callerRole: UserRole | string | undefined,
  callerUserId: string | undefined,
  target: Pick<InstituteUser, "id" | "role">,
  action: AccountManagementAction
): boolean {
  if (callerRole !== "admin" && callerRole !== "manager") return false;
  const isSelf = Boolean(callerUserId && target.id === callerUserId);

  if (callerRole === "manager") {
    if (target.role === "teacher" || target.role === "admin" || target.role === "accountant") {
      return false;
    }
    return true;
  }

  if (action === "delete") {
    if (isSelf) return false;
    return true;
  }

  if (action === "toggle_status") {
    if (isSelf) return false;
    return true;
  }

  return true;
}

export function getPrimaryLoginId(u: InstituteUser): string {
  if (u.role === "student") {
    return u.linked_admission_no || u.email.split("@")[0].toUpperCase();
  }
  if (u.role === "teacher") {
    return u.linked_teacher_name || u.full_name;
  }
  if (u.role === "manager") {
    return u.email.split("@")[0] || u.full_name;
  }
  return u.email;
}

/**
 * Generate a strong, secure random password containing uppercase,
 * lowercase, numbers, and symbols.
 */
export function generateSecurePassword(length = 10): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const numbers = "23456789";
  const symbols = "!@#$%&*";
  const all = upper + lower + numbers + symbols;

  const guaranteed = [
    upper[Math.floor(Math.random() * upper.length)],
    lower[Math.floor(Math.random() * lower.length)],
    numbers[Math.floor(Math.random() * numbers.length)],
    symbols[Math.floor(Math.random() * symbols.length)],
  ];

  const remaining: string[] = [];
  for (let i = 0; i < Math.max(0, length - 4); i++) {
    remaining.push(all[Math.floor(Math.random() * all.length)]);
  }

  return [...guaranteed, ...remaining]
    .sort(() => 0.5 - Math.random())
    .join("");
}

/**
 * Clean phone number and construct a WhatsApp direct messaging URL.
 * Automatically adds the 91 country code prefix if 10 digits are supplied.
 */
export function formatWhatsAppUrl(phone: string, text: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  const cleanPhone = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
}

/**
 * Build formatted credentials notification text for clipboard and WhatsApp dispatch.
 */
export function buildCredentialsMessage(params: {
  name: string;
  username: string;
  password: string;
  portalUrl: string;
  isReset?: boolean;
}): string {
  if (params.isReset) {
    return `*Pradeep Classes - Password Reset*

Hello ${params.name},
Your login password for the Pradeep Classes Portal has been successfully updated:

*Portal URL:* ${params.portalUrl}
*Login Username / Reg No:* ${params.username}
*New Password:* ${params.password}

Please log in and keep your password secure. Do not share your login credentials with anyone.`;
  }

  return `*Pradeep Classes - Account Credentials*

Hello ${params.name},
Your login credentials for the Pradeep Classes Portal have been set up:

*Portal URL:* ${params.portalUrl}
*Login Username / Reg No:* ${params.username}
*Password:* ${params.password}

Please log in and update your password if desired. Do not share your login credentials with anyone.`;
}

/**
 * Filter users by role pill and search keyword across name, email, phone, and linked records.
 */
export function filterUsers(
  users: InstituteUser[],
  roleFilter: string,
  searchQuery: string,
  callerRole?: UserRole | string
): InstituteUser[] {
  let filtered = [...users];

  if (callerRole === "manager") {
    filtered = filtered.filter((u) => u.role === "student" || u.role === "teacher");
  }

  const rf = roleFilter.toLowerCase();
  if (rf === "teachers") {
    filtered = filtered.filter((u) => u.role === "teacher");
  } else if (rf === "students") {
    filtered = filtered.filter((u) => u.role === "student");
  } else if (rf === "finance") {
    filtered = filtered.filter((u) => u.role === "accountant");
  } else if (rf === "admins") {
    filtered = filtered.filter((u) => ["admin", "manager"].includes(u.role));
  }

  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase().trim();
    filtered = filtered.filter((u) => {
      const name = (u.full_name || "").toLowerCase();
      const email = (u.email || "").toLowerCase();
      const phone = (u.phone || "").toLowerCase();
      const studentName = (
        u.linked_student_name ||
        u.linked_student?.full_name ||
        ""
      ).toLowerCase();
      const teacherName = (
        u.linked_teacher_name ||
        u.linked_teacher?.full_name ||
        ""
      ).toLowerCase();
      const admissionNo = (
        u.linked_admission_no ||
        u.linked_student?.admission_no ||
        ""
      ).toLowerCase();

      return (
        name.includes(q) ||
        email.includes(q) ||
        phone.includes(q) ||
        studentName.includes(q) ||
        teacherName.includes(q) ||
        admissionNo.includes(q)
      );
    });
  }

  const getKey = (u: InstituteUser) =>
    (u.linked_admission_no || u.linked_student?.admission_no || u.full_name || u.email || "").trim();

  filtered.sort((a, b) => {
    const keyCmp = getKey(a).localeCompare(getKey(b), "en", { numeric: true, sensitivity: "base" });
    if (keyCmp !== 0) return keyCmp;
    return (a.full_name || "").localeCompare(b.full_name || "", "en", { sensitivity: "base" });
  });

  return filtered;
}
