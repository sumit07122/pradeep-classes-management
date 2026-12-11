import React, { useState, useEffect, useMemo, useContext } from "react";
import { useInRouterContext, useNavigate } from "react-router-dom";
import {
  User,
  Users,
  UserPlus,
  Search,
  KeyRound,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  GraduationCap,
  Briefcase,
  Eye,
  EyeOff,
  Sparkles,
  Phone,
  AlertCircle,
  MessageCircle,
  Trash2,
  UserCog,
  LogIn,
  Lock,
} from "lucide-react";
import { Button, Input, Badge, LoadingSpinner, AlertNotice, Modal, confirmAction } from "../common";
import { userService } from "../../services/userService";
import { studentsService } from "../../services/studentsService";
import { teachersService } from "../../services/teachersService";
import { AuthContext } from "../../context/AuthContext";
import { resolveWorkspacePath } from "../../utils/financeHelpers";
import type { InstituteUser, CreateUserDTO } from "../../types/user";
import type { UserRole } from "../../types/auth";

import {
  canImpersonateUser,
  canManageTargetAccount,
  getPrimaryLoginId,
  generateSecurePassword,
  formatWhatsAppUrl,
  buildCredentialsMessage,
  filterUsers,
} from "../../utils/userAccountHelpers";
import type { AccountManagementAction } from "../../utils/userAccountHelpers";

export {
  canImpersonateUser,
  canManageTargetAccount,
  getPrimaryLoginId,
  generateSecurePassword,
  formatWhatsAppUrl,
  buildCredentialsMessage,
  filterUsers,
};
export type { AccountManagementAction };

export interface UserManagementTabProps {
  initialUsers?: InstituteUser[];
}

export const UserManagementTab: React.FC<UserManagementTabProps> = ({
  initialUsers,
}) => {
  const authCtx = useContext(AuthContext);
  const inRouter = useInRouterContext();
  const navigate = inRouter ? useNavigate() : null;
  const callerRole: UserRole = authCtx?.role ?? "admin";
  const callerUserId = authCtx?.user?.id;

  const [users, setUsers] = useState<InstituteUser[]>(initialUsers || []);
  const [loading, setLoading] = useState<boolean>(!initialUsers);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "teachers" | "students" | "finance" | "admins">("all");
  const [sortBy, setSortBy] = useState<"id_asc" | "name_asc" | "role">("id_asc");
  const [alertNotice, setAlertNotice] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  // Linkable records for dropdowns
  const [availableStudents, setAvailableStudents] = useState<
    Array<{ id: string; full_name: string; admission_no?: string; phone?: string; parent_phone?: string; email?: string }>
  >([]);
  const [availableTeachers, setAvailableTeachers] = useState<
    Array<{ id: string; full_name: string; subject?: string; phone?: string; email?: string }>
  >([]);

  // Create User Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createRole, setCreateRole] = useState<UserRole>("student");
  const [createFullName, setCreateFullName] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createPhone, setCreatePhone] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [showCreatePassword, setShowCreatePassword] = useState(true);
  const [createModalError, setCreateModalError] = useState<string | null>(null);
  const [isCreatingUser, setIsCreatingUser] = useState(false);

  // Password Reset Modal State
  const [resetTargetUser, setResetTargetUser] = useState<InstituteUser | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(true);
  const [resetModalError, setResetModalError] = useState<string | null>(null);
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // Memory-only password map for passwords created/reset during the current live session
  const [sessionIssuedPasswords, setSessionIssuedPasswords] = useState<Record<string, string>>({});

  // View Account Credentials Modal State
  const [viewCredentialsUser, setViewCredentialsUser] = useState<InstituteUser | null>(null);
  const [showSessionPassword, setShowSessionPassword] = useState(false);
  const [copiedCredentialField, setCopiedCredentialField] = useState<string | null>(null);

  // Login As (Impersonation) Confirmation Modal State
  const [impersonateTargetUser, setImpersonateTargetUser] = useState<InstituteUser | null>(null);
  const [isImpersonating, setIsImpersonating] = useState(false);
  const [impersonateError, setImpersonateError] = useState<string | null>(null);

  // Credentials Summary Popup
  const [createdCredentials, setCreatedCredentials] = useState<{
    name: string;
    username: string;
    password: string;
    phone?: string;
    role: string;
    isReset?: boolean;
  } | null>(null);
  const [copiedState, setCopiedState] = useState(false);

  // Toggling status state
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  // Delete User Modal State
  const [deleteTargetUser, setDeleteTargetUser] = useState<InstituteUser | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Edit Username Modal State
  const [editUsernameTargetUser, setEditUsernameTargetUser] = useState<InstituteUser | null>(null);
  const [newUsernameValue, setNewUsernameValue] = useState("");
  const [isUpdatingUsername, setIsUpdatingUsername] = useState(false);
  const [editUsernameError, setEditUsernameError] = useState<string | null>(null);

  const handleOpenEditUsernameModal = (u: InstituteUser) => {
    setEditUsernameTargetUser(u);
    setEditUsernameError(null);
    let defaultVal = "";
    if (u.role === "student") {
      defaultVal = u.linked_admission_no || u.email.split("@")[0].toUpperCase();
    } else if (u.role === "teacher") {
      defaultVal = u.linked_teacher_name || u.full_name;
    } else {
      defaultVal = u.email.split("@")[0];
    }
    setNewUsernameValue(defaultVal);
  };

  const handleUpdateUsernameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUsernameTargetUser || isUpdatingUsername) return;
    if (!newUsernameValue.trim()) {
      setEditUsernameError("Username / Registration Code cannot be empty.");
      return;
    }

    setIsUpdatingUsername(true);
    setEditUsernameError(null);
    try {
      const res = await userService.updateUserUsername(
        editUsernameTargetUser.id,
        newUsernameValue.trim()
      );
      if (!res.success) {
        setEditUsernameError(res.error || "Failed to update username.");
      } else {
        const updatedNewHandle = newUsernameValue.trim();
        setUsers((prev) =>
          prev.map((u) => {
            if (u.id === editUsernameTargetUser.id) {
              const updated = { ...u };
              if (u.role === "student") {
                updated.linked_admission_no = updatedNewHandle.toUpperCase();
                updated.email = `${updatedNewHandle.toLowerCase()}@pradeepclasses.in`;
                if (updated.linked_student) {
                  updated.linked_student = {
                    ...updated.linked_student,
                    admission_no: updatedNewHandle.toUpperCase(),
                  };
                }
              } else {
                updated.email = updatedNewHandle.includes("@")
                  ? updatedNewHandle.toLowerCase()
                  : `${updatedNewHandle.toLowerCase().replace(/[^a-z0-9]/g, "")}@pradeepclasses.in`;
              }
              return updated;
            }
            return u;
          })
        );
        setAlertNotice({
          type: "success",
          message: `Username for ${editUsernameTargetUser.full_name} has been updated to "${updatedNewHandle}"!`,
        });
        setEditUsernameTargetUser(null);
      }
    } catch (err: any) {
      setEditUsernameError(err?.message || "Failed to update username.");
    } finally {
      setIsUpdatingUsername(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTargetUser || isDeletingUser) return;
    if (!canManageTargetAccount(callerRole, callerUserId, deleteTargetUser, "delete")) {
      setDeleteError("You do not have permission to delete this account.");
      return;
    }
    setIsDeletingUser(true);
    setDeleteError(null);
    try {
      const res = await userService.deleteInstituteUser(deleteTargetUser.id);
      if (res.error) {
        setDeleteError(res.error);
      } else {
        setUsers((prev) => prev.filter((u) => u.id !== deleteTargetUser.id));
        setAlertNotice({
          type: "success",
          message: `User account for ${deleteTargetUser.full_name} (${deleteTargetUser.email}) was deleted and unlinked successfully.`,
        });
        setDeleteTargetUser(null);
      }
    } catch (err: any) {
      setDeleteError(err?.message || "Failed to delete user account.");
    } finally {
      setIsDeletingUser(false);
    }
  };

  // Load users from service if not initially provided
  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await userService.listInstituteUsers();
      if (res.error) {
        setAlertNotice({ type: "error", message: res.error });
      } else {
        setUsers(res.data || []);
      }
    } catch (err: any) {
      setAlertNotice({
        type: "error",
        message: err?.message || "Failed to load user accounts.",
      });
    } finally {
      setLoading(false);
    }
  };

  // Load linkable students and teachers for creation modal
  const loadLinkables = async () => {
    try {
      const [studentsRes, teachersRes] = await Promise.all([
        studentsService.getStudents({ pageSize: 300 }),
        teachersService.getTeachers(),
      ]);

      if (studentsRes?.data) {
        setAvailableStudents(
          studentsRes.data.map((s) => ({
            id: s.id,
            full_name: s.full_name,
            admission_no: s.admission_no,
            phone: s.phone || s.parent_phone,
            parent_phone: s.parent_phone,
            email: s.email,
          }))
        );
      }

      if (teachersRes?.data) {
        setAvailableTeachers(
          teachersRes.data.map((t) => ({
            id: t.id,
            full_name: t.full_name,
            subject: t.subject,
            phone: t.phone,
            email: (t as any).email || "",
          }))
        );
      }
    } catch {
      // Non-blocking if offline/demo
    }
  };

  useEffect(() => {
    if (!initialUsers) {
      loadUsers();
    }
    loadLinkables();
  }, []);

  const portalUrl = useMemo(() => {
    if (typeof window !== "undefined" && window.location?.origin) {
      return `${window.location.origin}/login`;
    }
    return "https://pradeepclasses.in/login";
  }, []);

  // Filtered & sorted users calculation
  const filteredUsers = useMemo(() => {
    const list = filterUsers(users, roleFilter, searchQuery, callerRole);
    if (sortBy === "name_asc") {
      return [...list].sort((a, b) =>
        (a.full_name || "").localeCompare(b.full_name || "", "en", { sensitivity: "base" })
      );
    }
    if (sortBy === "role") {
      const rank: Record<string, number> = { admin: 1, manager: 2, accountant: 3, teacher: 4, student: 5 };
      return [...list].sort((a, b) => {
        const r = (rank[a.role] ?? 9) - (rank[b.role] ?? 9);
        return r !== 0 ? r : (a.full_name || "").localeCompare(b.full_name || "");
      });
    }
    return list;
  }, [users, roleFilter, searchQuery, sortBy]);

  // Counts for pills
  const counts = useMemo(() => {
    return {
      all: users.length,
      teachers: users.filter((u) => u.role === "teacher").length,
      students: users.filter((u) => u.role === "student").length,
      finance: users.filter((u) => u.role === "accountant").length,
      admins: users.filter((u) => ["admin", "manager"].includes(u.role)).length,
    };
  }, [users]);

  // Handle open create user modal
  const handleOpenCreateModal = () => {
    setCreateRole("student");
    setCreateFullName("");
    setCreateEmail("");
    setCreatePassword(generateSecurePassword(10));
    setCreatePhone("");
    setSelectedStudentId("");
    setSelectedTeacherId("");
    setShowCreatePassword(true);
    setCreateModalError(null);
    setIsCreateModalOpen(true);
  };

  // When student selection changes in modal
  const handleSelectStudent = (studentId: string) => {
    setSelectedStudentId(studentId);
    if (!studentId) return;

    const student = availableStudents.find((s) => s.id === studentId);
    if (student) {
      setCreateFullName(student.full_name);
      setCreatePhone(student.phone || "");
      const cleanAdm = student.admission_no
        ? student.admission_no.toLowerCase().replace(/[^a-z0-9]/g, "")
        : "";
      setCreateEmail(
        student.email || (cleanAdm ? `${cleanAdm}@pradeepclasses.in` : "")
      );
    }
  };

  // When teacher selection changes in modal
  const handleSelectTeacher = (teacherId: string) => {
    setSelectedTeacherId(teacherId);
    if (!teacherId) return;

    const teacher = availableTeachers.find((t) => t.id === teacherId);
    if (teacher) {
      setCreateFullName(teacher.full_name);
      setCreatePhone(teacher.phone || "");
      setCreateEmail(teacher.email || "");
    }
  };

  // Submit Create User
  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreatingUser) return;
    setCreateModalError(null);

    if (createRole === "admin" && callerRole !== "admin") {
      setCreateModalError("Only an Institute Owner can provision another Owner account.");
      return;
    }
    if (!createFullName.trim()) {
      setCreateModalError("Please provide a full name for the user.");
      return;
    }
    if (!createPassword || createPassword.length < 6) {
      setCreateModalError("Password must be at least 6 characters long.");
      return;
    }
    let effectiveEmail = createEmail.trim();
    if (!effectiveEmail) {
      if (createRole === "teacher") {
        const cleanSlug =
          createFullName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ".")
            .replace(/^\.+|\.+$/g, "") || "faculty";
        effectiveEmail = `${cleanSlug}@faculty.pradeepclasses.in`;
      } else if (createRole === "student" && !selectedStudentId) {
        setCreateModalError("Please select a student record to link or enter a registration number.");
        return;
      } else if (createRole === "manager") {
        const cleanSlug =
          createFullName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ".")
            .replace(/^\.+|\.+$/g, "") || "manager";
        effectiveEmail = `${cleanSlug}@manager.pradeepclasses.in`;
      } else if (createRole === "admin" || createRole === "accountant") {
        setCreateModalError("Username or email is required for staff/admin accounts.");
        return;
      }
    } else if (createRole === "manager" && !effectiveEmail.includes("@")) {
      effectiveEmail = `${effectiveEmail.toLowerCase().replace(/[^a-z0-9._-]/g, "")}@manager.pradeepclasses.in`;
    }

    setIsCreatingUser(true);

    try {
      const dto: CreateUserDTO = {
        role: createRole,
        full_name: createFullName.trim(),
        email: effectiveEmail || undefined,
        password: createPassword,
        phone: createPhone.trim() || undefined,
        student_id: createRole === "student" && selectedStudentId ? selectedStudentId : undefined,
        teacher_id: createRole === "teacher" && selectedTeacherId ? selectedTeacherId : undefined,
      };

      const res = await userService.createInstituteUser(dto);

      if (res.error) {
        setCreateModalError(res.error);
        setIsCreatingUser(false);
        return;
      }

      const created = res.data;
      if (created) {
        setUsers((prev) => [created, ...prev]);
        setSessionIssuedPasswords((prev) => ({ ...prev, [created.id]: createPassword }));
        setIsCreateModalOpen(false);

        const displayUsername = getPrimaryLoginId(created);

        // Open Credentials Summary Modal
        setCreatedCredentials({
          name: created.full_name,
          username: displayUsername,
          password: createPassword,
          phone: created.phone || createPhone || undefined,
          role: created.role,
          isReset: false,
        });

        setAlertNotice({
          type: "success",
          message: `User account for ${created.full_name} (${displayUsername}) created successfully!`,
        });
      }
    } catch (err: any) {
      setCreateModalError(err?.message || "Failed to create user account.");
    } finally {
      setIsCreatingUser(false);
    }
  };

  // Open Reset Password Modal
  const handleOpenResetModal = (user: InstituteUser) => {
    setResetTargetUser(user);
    setResetPasswordValue(generateSecurePassword(10));
    setShowResetPassword(true);
    setResetModalError(null);
  };

  // Submit Reset Password
  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetUser || isResettingPassword) return;
    setResetModalError(null);

    if (!canManageTargetAccount(callerRole, callerUserId, resetTargetUser, "reset_password")) {
      setResetModalError("You do not have permission to reset this account's password.");
      return;
    }
    if (!resetPasswordValue || resetPasswordValue.length < 6) {
      setResetModalError("Password must be at least 6 characters long.");
      return;
    }

    setIsResettingPassword(true);

    try {
      const res = await userService.resetUserPassword({
        userId: resetTargetUser.id,
        newPassword: resetPasswordValue,
      });

      if (res.error) {
        setResetModalError(res.error);
        setIsResettingPassword(false);
        return;
      }

      const target = resetTargetUser;
      setSessionIssuedPasswords((prev) => ({ ...prev, [target.id]: resetPasswordValue }));
      setResetTargetUser(null);

      // Open Credentials Summary modal for sharing
      setCreatedCredentials({
        name: target.full_name,
        username: getPrimaryLoginId(target),
        password: resetPasswordValue,
        phone: target.phone || undefined,
        role: target.role,
        isReset: true,
      });

      setAlertNotice({
        type: "success",
        message: `Password reset successfully for ${target.full_name}!`,
      });
    } catch (err: any) {
      setResetModalError(err?.message || "Failed to reset password.");
    } finally {
      setIsResettingPassword(false);
    }
  };

  const handleCopyField = async (key: string, value: string) => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      setCopiedCredentialField(key);
      setTimeout(() => setCopiedCredentialField(null), 2000);
    } catch {
      // Ignore clipboard write errors
    }
  };

  const handleConfirmImpersonate = async () => {
    if (!impersonateTargetUser) return;
    if (!authCtx?.impersonateUser) {
      setImpersonateError("Session switching is unavailable in standalone view.");
      return;
    }

    setIsImpersonating(true);
    setImpersonateError(null);
    const res = await authCtx.impersonateUser(impersonateTargetUser.id);
    setIsImpersonating(false);

    if (!res.success) {
      setImpersonateError(res.error || "Unable to log in as this user.");
      return;
    }

    const dest = resolveWorkspacePath(res.role || impersonateTargetUser.role);
    setImpersonateTargetUser(null);
    if (navigate) {
      navigate(dest, { replace: true });
    }
  };

  // Toggle User Status (Deactivate / Reactivate)
  const handleToggleStatus = async (user: InstituteUser) => {
    if (togglingUserId === user.id) return;
    if (!canManageTargetAccount(callerRole, callerUserId, user, "toggle_status")) {
      setAlertNotice({
        type: "error",
        message: "You cannot deactivate your own account or an elevated Owner/Admin account.",
      });
      return;
    }
    const newStatus = !user.is_active;
    const actionLabel = newStatus ? "activate" : "deactivate";

    if (!newStatus) {
      const confirmed = await confirmAction({
        title: "Deactivate Account",
        message: `Are you sure you want to deactivate ${user.full_name}? They will not be able to log in to the portal.`,
        confirmLabel: "Deactivate",
        variant: "warning",
      });
      if (!confirmed) return;
    }

    setTogglingUserId(user.id);
    try {
      const res = await userService.toggleUserStatus(user.id, newStatus);
      if (res.error) {
        setAlertNotice({ type: "error", message: res.error });
      } else {
        setUsers((prev) =>
          prev.map((u) => (u.id === user.id ? { ...u, is_active: newStatus } : u))
        );
        setAlertNotice({
          type: "success",
          message: `User ${user.full_name} has been ${newStatus ? "activated" : "deactivated"} successfully.`,
        });
      }
    } catch (err: any) {
      setAlertNotice({
        type: "error",
        message: err?.message || `Failed to ${actionLabel} user.`,
      });
    } finally {
      setTogglingUserId(null);
    }
  };

  // Copy full credentials to clipboard
  const handleCopyCredentials = async () => {
    if (!createdCredentials) return;
    const msg = buildCredentialsMessage({
      name: createdCredentials.name,
      username: createdCredentials.username,
      password: createdCredentials.password,
      portalUrl,
      isReset: createdCredentials.isReset,
    });

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(msg);
      }
      setCopiedState(true);
      setTimeout(() => setCopiedState(false), 2500);
    } catch {
      // Fallback
    }
  };

  const getRoleBadgeVariant = (role: UserRole) => {
    switch (role) {
      case "student":
        return "info";
      case "teacher":
        return "warning";
      case "accountant":
        return "success";
      case "admin":
        return "violet";
      case "manager":
        return "amber";
      default:
        return "neutral";
    }
  };

  return (
    <div className="space-y-6">
      {/* Alert Notice */}
      {alertNotice && (
        <AlertNotice
          type={alertNotice.type}
          message={alertNotice.message}
          onDismiss={() => setAlertNotice(null)}
        />
      )}

      {/* Top Header Card */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-blue-950/60 text-[#16466f] dark:text-blue-400 flex items-center justify-center font-bold shrink-0">
              <Users size={20} />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#1c3045] dark:text-slate-100 tracking-tight font-['Manrope']">
                User Accounts &amp; Access Management
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Inspect login IDs, issue temporary passwords, switch into any account view, and dispatch WhatsApp access.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={loadUsers}
            icon={<RefreshCw size={14} className={loading ? "animate-spin" : ""} />}
            disabled={loading}
          >
            Refresh
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={handleOpenCreateModal}
            icon={<UserPlus size={15} />}
          >
            Create New User
          </Button>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Role Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setRoleFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
              roleFilter === "all"
                ? "bg-[#16466f] dark:bg-blue-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <span>All</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                roleFilter === "all"
                  ? "bg-white/20 text-white"
                  : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
              }`}
            >
              {counts.all}
            </span>
          </button>

          <button
            onClick={() => setRoleFilter("teachers")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
              roleFilter === "teachers"
                ? "bg-[#16466f] dark:bg-blue-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <Briefcase size={12} />
            <span>Teachers</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                roleFilter === "teachers"
                  ? "bg-white/20 text-white"
                  : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
              }`}
            >
              {counts.teachers}
            </span>
          </button>

          <button
            onClick={() => setRoleFilter("students")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
              roleFilter === "students"
                ? "bg-[#16466f] dark:bg-blue-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <GraduationCap size={13} />
            <span>Students</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                roleFilter === "students"
                  ? "bg-white/20 text-white"
                  : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
              }`}
            >
              {counts.students}
            </span>
          </button>

          <button
            onClick={() => setRoleFilter("finance")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
              roleFilter === "finance"
                ? "bg-[#16466f] dark:bg-blue-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <Briefcase size={12} />
            <span>Finance</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                roleFilter === "finance"
                  ? "bg-white/20 text-white"
                  : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
              }`}
            >
              {counts.finance}
            </span>
          </button>

          <button
            onClick={() => setRoleFilter("admins")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
              roleFilter === "admins"
                ? "bg-[#16466f] dark:bg-blue-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <Shield size={12} />
            <span>Admins</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                roleFilter === "admins"
                  ? "bg-white/20 text-white"
                  : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
              }`}
            >
              {counts.admins}
            </span>
          </button>
        </div>

        {/* Sort & Search Controls */}
        <div className="flex items-center gap-2 w-full lg:w-auto shrink-0">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#0f1a2c] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-[#16466f]"
            title="Sort user accounts ascending"
          >
            <option value="id_asc">Sort: ID / Code (Asc)</option>
            <option value="name_asc">Sort: Name (A–Z)</option>
            <option value="role">Sort: Role</option>
          </select>

          <div className="relative flex-1 lg:w-56">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, ID, phone..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0f1a2c] focus:bg-white dark:focus:bg-[#111c2e] focus:outline-none focus:ring-1 focus:ring-[#16466f] text-slate-800 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* User Directory Card (Mobile Cards + Sticky Desktop Table) */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16">
            <LoadingSpinner label="Loading institute user accounts..." />
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 mx-auto flex items-center justify-center">
              <Users size={24} />
            </div>
            <h4 className="font-bold text-slate-700 dark:text-slate-200 text-sm">No User Accounts Found</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {searchQuery || roleFilter !== "all"
                ? "No user accounts match the current filter and search query."
                : "No accounts have been provisioned yet. Click Create New User to get started."}
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleOpenCreateModal}
              icon={<UserPlus size={14} />}
            >
              Create New User
            </Button>
          </div>
        ) : (
          <>
            {/* Mobile Card View (< md) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredUsers.map((u) => {
                const primaryLoginId = getPrimaryLoginId(u);
                const allowImpersonate = canImpersonateUser(callerRole, callerUserId, u);
                const allowEditId = canManageTargetAccount(callerRole, callerUserId, u, "edit_username");
                const allowResetPwd = canManageTargetAccount(callerRole, callerUserId, u, "reset_password");
                const allowToggle = canManageTargetAccount(callerRole, callerUserId, u, "toggle_status");
                const allowDelete = canManageTargetAccount(callerRole, callerUserId, u, "delete");
                return (
                  <div key={u.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                          {u.full_name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                          ID: {primaryLoginId}
                        </div>
                        {u.phone && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {u.phone}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <Badge variant={getRoleBadgeVariant(u.role)} size="sm">
                          {u.role.replace("_", " ")}
                        </Badge>
                        <Badge variant={u.is_active ? "success" : "neutral"} size="sm" showDot>
                          {u.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setViewCredentialsUser(u);
                          setShowSessionPassword(false);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-sky-200 dark:border-sky-800 text-[#16466f] dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50"
                      >
                        <Eye size={12} />
                        <span>Creds</span>
                      </button>

                      {allowImpersonate && (
                        <button
                          type="button"
                          onClick={() => {
                            setImpersonateError(null);
                            setImpersonateTargetUser(u);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50"
                        >
                          <LogIn size={12} />
                          <span>Login As</span>
                        </button>
                      )}

                      {allowResetPwd && (
                        <button
                          type="button"
                          onClick={() => handleOpenResetModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800"
                        >
                          <KeyRound size={12} className="text-amber-600" />
                          <span>Reset</span>
                        </button>
                      )}

                      {allowEditId && (
                        <button
                          type="button"
                          onClick={() => handleOpenEditUsernameModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800"
                        >
                          <UserCog size={12} />
                          <span>ID</span>
                        </button>
                      )}

                      {allowToggle && (
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(u)}
                          disabled={togglingUserId === u.id}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border ${
                            u.is_active
                              ? "border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40"
                              : "border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40"
                          }`}
                        >
                          {u.is_active ? (
                            <>
                              <ShieldAlert size={12} />
                              <span>Disable</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck size={12} />
                              <span>Enable</span>
                            </>
                          )}
                        </button>
                      )}

                      {allowDelete && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTargetUser(u);
                            setDeleteError(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 bg-white dark:bg-slate-800"
                          aria-label={`Delete ${u.full_name}`}
                        >
                          <Trash2 size={12} />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Sticky-Header Table (>= md) */}
            <div className="hidden md:block max-h-[65vh] overflow-auto">
              <table className="data-table w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                    <th className="py-2.5 px-3">User</th>
                    <th className="py-2.5 px-3">Login ID</th>
                    <th className="py-2.5 px-3">Role</th>
                    <th className="py-2.5 px-3">Linked Record</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredUsers.map((u) => {
                    const initials = u.full_name
                      ? u.full_name
                          .split(" ")
                          .map((n) => n[0])
                          .slice(0, 2)
                          .join("")
                          .toUpperCase()
                      : "U";

                    const linkedStudentName =
                      u.linked_student_name || u.linked_student?.full_name;
                    const linkedAdmNo =
                      u.linked_admission_no || u.linked_student?.admission_no;
                    const linkedTeacherName =
                      u.linked_teacher_name || u.linked_teacher?.full_name;
                    const allowImpersonate = canImpersonateUser(callerRole, callerUserId, u);

                    return (
                      <tr
                        key={u.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition group text-slate-700 dark:text-slate-300"
                      >
                        {/* Name & Avatar */}
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[#16466f] dark:text-blue-400 flex items-center justify-center font-bold text-[11px] shrink-0">
                              {initials}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 dark:text-slate-100 truncate max-w-[140px]" title={u.full_name}>{u.full_name}</div>
                              {u.phone && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5 tabular-nums">
                                  <Phone size={10} className="text-slate-400 shrink-0" />
                                  <span>{u.phone}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Login Username / Reg No */}
                        <td className="py-2.5 px-3 text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1 font-semibold bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md tabular-nums">
                            <User size={11} className="text-[#16466f] dark:text-blue-400 shrink-0" />
                            <span className="truncate max-w-[155px]" title={u.email}>
                              {getPrimaryLoginId(u)}
                            </span>
                          </div>
                        </td>

                        {/* Role Badge */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <Badge variant={getRoleBadgeVariant(u.role)} size="sm">
                            {u.role.replace("_", " ")}
                          </Badge>
                        </td>

                        {/* Linked Record */}
                        <td className="py-2.5 px-3">
                          {linkedStudentName ? (
                            <div
                              className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-200 max-w-[165px]"
                              title={linkedAdmNo ? `${linkedStudentName} (${linkedAdmNo})` : linkedStudentName}
                            >
                              <GraduationCap size={13} className="text-sky-600 dark:text-sky-400 shrink-0" />
                              <span className="font-semibold truncate">{linkedStudentName}</span>
                            </div>
                          ) : linkedTeacherName ? (
                            <div className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-200 max-w-[165px]" title={linkedTeacherName}>
                              <Briefcase size={13} className="text-amber-600 dark:text-amber-400 shrink-0" />
                              <span className="font-semibold truncate">{linkedTeacherName}</span>
                            </div>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500 text-[11px] whitespace-nowrap">
                              Direct Account
                            </span>
                          )}
                        </td>

                        {/* Status */}
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <Badge
                            variant={u.is_active ? "success" : "neutral"}
                            size="sm"
                            showDot
                          >
                            {u.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </td>

                        {/* Actions */}
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setViewCredentialsUser(u);
                                setShowSessionPassword(false);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-sky-200 dark:border-sky-800 text-[#16466f] dark:text-sky-300 bg-sky-50/80 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition cursor-pointer"
                              title="View login credentials and password status"
                              aria-label="View Account Credentials"
                            >
                              <Eye size={12} />
                              <span>Creds</span>
                            </button>

                            {allowImpersonate && (
                              <button
                                type="button"
                                onClick={() => {
                                  setImpersonateError(null);
                                  setImpersonateTargetUser(u);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition cursor-pointer"
                                title="Log in as this user to preview their workspace"
                                aria-label="Login As User"
                              >
                                <LogIn size={12} />
                                <span>Login As</span>
                              </button>
                            )}

                            {canManageTargetAccount(callerRole, callerUserId, u, "edit_username") && (
                              <button
                                type="button"
                                onClick={() => handleOpenEditUsernameModal(u)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
                                title="Edit login username / registration handle"
                              >
                                <UserCog size={12} className="text-[#16466f] dark:text-blue-400" />
                                <span>ID</span>
                              </button>
                            )}

                            {canManageTargetAccount(callerRole, callerUserId, u, "reset_password") && (
                              <button
                                type="button"
                                onClick={() => handleOpenResetModal(u)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
                                title="Reset password and dispatch credentials"
                                aria-label="Reset Password"
                              >
                                <KeyRound size={12} className="text-amber-600 dark:text-amber-400" />
                                <span>Reset</span>
                              </button>
                            )}

                            {canManageTargetAccount(callerRole, callerUserId, u, "toggle_status") && (
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(u)}
                                disabled={togglingUserId === u.id}
                                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border transition cursor-pointer ${
                                  u.is_active
                                    ? "border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/40 hover:bg-amber-100/70"
                                    : "border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/40 hover:bg-emerald-100/70"
                                }`}
                                title={u.is_active ? "Deactivate user login" : "Activate user login"}
                                aria-label={u.is_active ? "Deactivate" : "Activate"}
                              >
                                {u.is_active ? (
                                  <>
                                    <ShieldAlert size={12} />
                                    <span>Disable</span>
                                  </>
                                ) : (
                                  <>
                                    <ShieldCheck size={12} />
                                    <span>Enable</span>
                                  </>
                                )}
                              </button>
                            )}

                            {canManageTargetAccount(callerRole, callerUserId, u, "delete") && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteTargetUser(u);
                                  setDeleteError(null);
                                }}
                                className="p-1.5 rounded-md border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition cursor-pointer"
                                title="Delete login account (unlinks record without deleting data)"
                                aria-label="Delete user"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* MODAL 1: Create New User */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => !isCreatingUser && setIsCreateModalOpen(false)}
        title="Create New User Account"
        subtitle="ADMINISTRATIVE PROVISIONING"
        maxWidth="md"
      >
        <form onSubmit={handleCreateUserSubmit} className="space-y-4">
          {createModalError && (
            <AlertNotice
              type="error"
              message={createModalError}
              onDismiss={() => setCreateModalError(null)}
            />
          )}

          {/* Role Selection */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Account Role <span className="text-rose-500">*</span>
            </label>
            <select
              value={createRole}
              onChange={(e) => {
                const newRole = e.target.value as UserRole;
                setCreateRole(newRole);
                setSelectedStudentId("");
                setSelectedTeacherId("");
                setCreateFullName("");
                setCreatePhone("");
                setCreateEmail("");
                setCreateModalError(null);
              }}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:ring-1 focus:ring-[#16466f]"
            >
              <option value="student">Student (Portal Access)</option>
              {callerRole !== "manager" && (
                <>
                  <option value="teacher">Teacher (Faculty Portal & Diary)</option>
                  <option value="manager">Manager (Coaching Operations)</option>
                  <option value="accountant">Accountant (Fees, Accounts & Ledger)</option>
                  <option value="admin">Admin (Branch Administrator / Full Management)</option>
                </>
              )}
            </select>
          </div>

          {/* Link to existing student if role === student */}
          {createRole === "student" && availableStudents.length > 0 && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Link to Registered Student (Optional)
              </label>
              <select
                value={selectedStudentId}
                onChange={(e) => handleSelectStudent(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:ring-1 focus:ring-[#16466f]"
              >
                <option value="">-- Direct Student Account (Not Linked) --</option>
                {availableStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} {s.admission_no ? `(${s.admission_no})` : ""}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 mt-1">
                Linking auto-populates the student's name, phone, and admission ID login email.
              </p>
            </div>
          )}

          {/* Link to existing teacher if role === teacher */}
          {createRole === "teacher" && availableTeachers.length > 0 && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Link to Registered Teacher (Optional)
              </label>
              <select
                value={selectedTeacherId}
                onChange={(e) => handleSelectTeacher(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:ring-1 focus:ring-[#16466f]"
              >
                <option value="">-- Direct Teacher Account (Not Linked) --</option>
                {availableTeachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name} {t.subject ? `(${t.subject})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Full Name */}
          <Input
            label="Full Name"
            required
            value={createFullName}
            onChange={(e) => setCreateFullName(e.target.value)}
            placeholder="e.g. Rahul Sharma"
          />

          {/* Login Username / Identifier */}
          <div>
            <Input
              label={
                createRole === "student"
                  ? "Registration Number (Optional if student selected)"
                  : createRole === "teacher"
                  ? "Faculty Login Name (Optional: auto-uses teacher name)"
                  : createRole === "manager"
                  ? "Manager Login Username"
                  : "Admin Login Username"
              }
              type="text"
              value={createEmail}
              onChange={(e) => setCreateEmail(e.target.value)}
              placeholder={
                createRole === "student"
                  ? "e.g. PC001 (auto-derived from admission no if empty)"
                  : createRole === "teacher"
                  ? "e.g. Avinash Sir (auto-derived from teacher name if empty)"
                  : createRole === "manager"
                  ? "e.g. Manager or Pragati"
                  : "admin@pradeepclasses.in"
              }
            />
            <p className="text-[10px] text-slate-500 mt-0.5">
              {createRole === "student"
                ? "Students log in via registration number (e.g. PC001 or PC-2025-0001)."
                : createRole === "teacher"
                ? "Faculty log in directly using their name (e.g. Avinash Sir)."
                : createRole === "manager"
                ? "Managers log in using their username (e.g. manager) or full email."
                : "Enter administrator username or email."}
            </p>
          </div>

          {/* Phone Number */}
          <Input
            label="Phone Number (for WhatsApp Credential Sharing)"
            type="tel"
            value={createPhone}
            onChange={(e) => setCreatePhone(e.target.value)}
            placeholder="e.g. 9876543210"
          />

          {/* Password with Generator Button */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Temporary Password <span className="text-rose-500">*</span>
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showCreatePassword ? "text" : "password"}
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  className="w-full h-9 pl-3 pr-8 rounded-lg border border-slate-300 text-xs font-mono text-slate-800 bg-white focus:outline-none focus:ring-1 focus:ring-[#16466f]"
                  placeholder="Min 6 characters"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowCreatePassword(!showCreatePassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showCreatePassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setCreatePassword(generateSecurePassword(10))}
                icon={<Sparkles size={13} className="text-amber-500" />}
                title="Generate Secure Password"
              >
                Auto-Generate
              </Button>
            </div>
          </div>

          {/* Modal Actions */}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="secondary"
              disabled={isCreatingUser}
              onClick={() => setIsCreateModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isCreatingUser}
            >
              Create Account
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL 2: Reset Password Modal */}
      <Modal
        isOpen={Boolean(resetTargetUser)}
        onClose={() => !isResettingPassword && setResetTargetUser(null)}
        title="Reset User Password"
        subtitle={
          resetTargetUser
            ? `USER: ${resetTargetUser.full_name} (${resetTargetUser.email})`
            : "SECURITY CREDENTIAL RESET"
        }
        maxWidth="md"
      >
        <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
          {resetModalError && (
            <AlertNotice
              type="error"
              message={resetModalError}
              onDismiss={() => setResetModalError(null)}
            />
          )}

          <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
            <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Resetting account login password</p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                The new password will be encrypted in the database. You will be able to copy or dispatch it via WhatsApp immediately after saving.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              New Password <span className="text-rose-500">*</span>
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showResetPassword ? "text" : "password"}
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  className="w-full h-9 pl-3 pr-8 rounded-lg border border-slate-300 text-xs font-mono text-slate-800 bg-white focus:outline-none focus:ring-1 focus:ring-[#16466f]"
                  placeholder="Min 6 characters"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowResetPassword(!showResetPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showResetPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setResetPasswordValue(generateSecurePassword(10))}
                icon={<Sparkles size={13} className="text-amber-500" />}
              >
                Auto-Generate
              </Button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="secondary"
              disabled={isResettingPassword}
              onClick={() => setResetTargetUser(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isResettingPassword}
              icon={<KeyRound size={14} />}
            >
              Update Password
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL 3: Credentials Summary & WhatsApp Dispatch */}
      <Modal
        isOpen={Boolean(createdCredentials)}
        onClose={() => setCreatedCredentials(null)}
        title={
          createdCredentials?.isReset
            ? "Password Updated Successfully"
            : "User Account Provisioned"
        }
        subtitle="CREDENTIAL DISPATCH HUB"
        maxWidth="md"
      >
        {createdCredentials && (
          <div className="space-y-4">
            <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
              <Check size={16} className="text-emerald-600 shrink-0" />
              <span>
                {createdCredentials.isReset
                  ? "The password has been securely updated."
                  : "The user account is now active and ready for login."}
              </span>
            </div>

            {/* Credentials Card */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200 font-sans">
                <span className="text-slate-500 font-bold text-[11px] uppercase tracking-wider">
                  Account Details
                </span>
                <Badge variant={getRoleBadgeVariant(createdCredentials.role as UserRole)} size="sm">
                  {createdCredentials.role}
                </Badge>
              </div>

              <div>
                <span className="text-[11px] text-slate-500 block font-sans">Full Name:</span>
                <span className="font-bold text-slate-800 text-sm font-sans">
                  {createdCredentials.name}
                </span>
              </div>

              <div>
                <span className="text-[11px] text-slate-500 block font-sans">Portal URL:</span>
                <span className="font-semibold text-[#16466f] select-all break-all">
                  {portalUrl}
                </span>
              </div>

              <div>
                <span className="text-[11px] text-slate-500 block font-sans">Login Username / Reg No:</span>
                <span className="font-bold text-slate-900 select-all break-all">
                  {createdCredentials.username}
                </span>
              </div>

              <div>
                <span className="text-[11px] text-slate-500 block font-sans">Password:</span>
                <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 select-all inline-block">
                  {createdCredentials.password}
                </span>
              </div>

              {createdCredentials.phone && (
                <div>
                  <span className="text-[11px] text-slate-500 block font-sans">Phone Number:</span>
                  <span className="text-slate-800">{createdCredentials.phone}</span>
                </div>
              )}
            </div>

            {/* Dispatch Action Buttons */}
            <div className="space-y-2 pt-2">
              {/* Copy Button */}
              <button
                type="button"
                onClick={handleCopyCredentials}
                className="w-full h-10 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs flex items-center justify-center gap-2 transition shadow-sm"
              >
                {copiedState ? (
                  <>
                    <Check size={16} className="text-emerald-600" />
                    <span className="text-emerald-700">Copied to Clipboard!</span>
                  </>
                ) : (
                  <>
                    <Copy size={15} className="text-slate-500" />
                    <span>Copy Credentials to Clipboard</span>
                  </>
                )}
              </button>

              {/* WhatsApp Share Button */}
              {createdCredentials.phone ? (
                <a
                  href={formatWhatsAppUrl(
                    createdCredentials.phone,
                    buildCredentialsMessage({
                      name: createdCredentials.name,
                      username: createdCredentials.username,
                      password: createdCredentials.password,
                      portalUrl,
                      isReset: createdCredentials.isReset,
                    })
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition shadow-sm"
                >
                  <MessageCircle size={16} />
                  <span>Send via WhatsApp ({createdCredentials.phone})</span>
                  <ExternalLink size={13} className="opacity-75" />
                </a>
              ) : (
                <div className="p-2.5 rounded-lg bg-slate-100 text-slate-500 text-xs text-center">
                  <span>No phone number registered for WhatsApp delivery. You can copy the credentials above.</span>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <Button
                variant="primary"
                onClick={() => setCreatedCredentials(null)}
              >
                Done
              </Button>
            </div>
          </div>
        )}
      </Modal>
      {/* MODAL: Delete User Confirmation */}
      <Modal
        isOpen={Boolean(deleteTargetUser)}
        onClose={() => !isDeletingUser && setDeleteTargetUser(null)}
        title="Delete User Login Account"
        subtitle="IMMUTABLE RECORD PRESERVATION"
        maxWidth="md"
      >
        <div className="space-y-4">
          {deleteError && (
            <AlertNotice
              type="error"
              message={deleteError}
              onDismiss={() => setDeleteError(null)}
            />
          )}

          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 flex items-start gap-2.5">
            <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <strong>Confirm Login Account Removal:</strong>
              <p className="leading-relaxed">
                Are you sure you want to delete the login account for <b>{deleteTargetUser?.full_name}</b> ({deleteTargetUser?.email})?
              </p>
            </div>
          </div>

          <div className="text-xs text-slate-600 space-y-2 bg-slate-50 p-3 rounded-lg border border-slate-200">
            <p className="font-semibold text-slate-800">What happens when you delete this account:</p>
            <ul className="list-disc list-inside space-y-1">
              <li>Portal login access and credentials for this user will be permanently revoked.</li>
              <li>Any linked student profile or teacher records will remain <b>completely safe and intact</b>.</li>
              <li>Past attendance, historical fee collections, test marks, and academic diaries are <b>100% preserved</b>.</li>
              <li>You can create a new login account for this person at any time.</li>
            </ul>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteTargetUser(null)}
              disabled={isDeletingUser}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={handleDeleteUser}
              isLoading={isDeletingUser}
              icon={<Trash2 size={14} />}
            >
              Yes, Delete Account
            </Button>
          </div>
        </div>
      </Modal>

      {/* MODAL: Edit Username */}
      <Modal
        isOpen={Boolean(editUsernameTargetUser)}
        onClose={() => !isUpdatingUsername && setEditUsernameTargetUser(null)}
        title="Edit Login Username"
        subtitle="ADMINISTRATIVE CREDENTIAL MANAGEMENT"
        maxWidth="md"
      >
        {editUsernameTargetUser && (
          <form onSubmit={handleUpdateUsernameSubmit} className="space-y-4">
            {editUsernameError && (
              <AlertNotice
                type="error"
                message={editUsernameError}
                onDismiss={() => setEditUsernameError(null)}
              />
            )}

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 text-sm">
                  {editUsernameTargetUser.full_name}
                </span>
                <Badge variant={getRoleBadgeVariant(editUsernameTargetUser.role)} size="sm">
                  {editUsernameTargetUser.role}
                </Badge>
              </div>
              <p className="text-slate-500 text-[11px]">
                {editUsernameTargetUser.role === "student"
                  ? "Changing this username automatically updates their student Admission / Registration Number (e.g. PC001) and student portal login handle."
                  : editUsernameTargetUser.role === "teacher"
                  ? "Changing this username updates the faculty member's login name handle (e.g. Avinash Sir)."
                  : "Changing this username updates the admin or staff member's direct login handle."}
              </p>
            </div>

            <Input
              label={
                editUsernameTargetUser.role === "student"
                  ? "New Registration Number / Username"
                  : editUsernameTargetUser.role === "teacher"
                  ? "New Faculty Login Name"
                  : "New Login Username"
              }
              required
              value={newUsernameValue}
              onChange={(e) => setNewUsernameValue(e.target.value)}
              placeholder={
                editUsernameTargetUser.role === "student"
                  ? "e.g. PC001 or PC082"
                  : editUsernameTargetUser.role === "teacher"
                  ? "e.g. Avinash Sir"
                  : "e.g. admin or staff_account"
              }
              helperText={
                editUsernameTargetUser.role === "student"
                  ? "Students can log into the student portal using either their full code or short number."
                  : "Teachers and staff can log in directly using this exact name."
              }
            />

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditUsernameTargetUser(null)}
                disabled={isUpdatingUsername}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isUpdatingUsername}
                icon={<UserCog size={14} />}
              >
                Save Username
              </Button>
            </div>
          </form>
        )}
      </Modal>
      {/* MODAL: View Account Credentials & Password Access */}
      <Modal
        isOpen={Boolean(viewCredentialsUser)}
        onClose={() => setViewCredentialsUser(null)}
        title="Account Credentials & Access"
        subtitle="VERIFIED LOGIN DETAILS"
        maxWidth="md"
      >
        {viewCredentialsUser && (() => {
          const primaryId = getPrimaryLoginId(viewCredentialsUser);
          const sessionPwd = sessionIssuedPasswords[viewCredentialsUser.id];
          return (
            <div className="space-y-4">
              <div className="bg-slate-50 dark:bg-[#0f1a2c] border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-700">
                  <div>
                    <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                      {viewCredentialsUser.full_name}
                    </div>
                    {viewCredentialsUser.phone && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {viewCredentialsUser.phone}
                      </div>
                    )}
                  </div>
                  <Badge variant={getRoleBadgeVariant(viewCredentialsUser.role)} size="sm">
                    {viewCredentialsUser.role}
                  </Badge>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Primary Login ID</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100 break-all">
                      {primaryId}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyField("loginId", primaryId)}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 shrink-0"
                  >
                    {copiedCredentialField === "loginId" ? "Copied" : "Copy ID"}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Account Email</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300 break-all">
                      {viewCredentialsUser.email}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyField("email", viewCredentialsUser.email)}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 shrink-0"
                  >
                    {copiedCredentialField === "email" ? "Copied" : "Copy Email"}
                  </button>
                </div>
              </div>

              {/* Password Status Box */}
              <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-200">
                  <Lock size={14} className="shrink-0" />
                  <span>Current Password Status</span>
                </div>

                {sessionPwd ? (
                  <div className="space-y-2">
                    <p className="text-[11px] text-amber-800 dark:text-amber-300">
                      Issued during this active admin session (cleared automatically on page reload or sign-out):
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0f1a2c] border border-amber-200 dark:border-amber-800 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">
                        {showSessionPassword ? sessionPwd : "••••••••••"}
                      </code>
                      <button
                        type="button"
                        onClick={() => setShowSessionPassword((v) => !v)}
                        className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-800 text-[11px] font-semibold"
                      >
                        {showSessionPassword ? "Hide" : "Show"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyField("pwd", sessionPwd)}
                        className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-800 text-[11px] font-semibold"
                      >
                        {copiedCredentialField === "pwd" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                    Existing passwords are protected with one-way bcrypt encryption and cannot be decrypted for security. Issue a new temporary password below to share instant portal access.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                {canImpersonateUser(callerRole, callerUserId, viewCredentialsUser) ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={<LogIn size={14} />}
                    onClick={() => {
                      const target = viewCredentialsUser;
                      setViewCredentialsUser(null);
                      setImpersonateError(null);
                      setImpersonateTargetUser(target);
                    }}
                  >
                    Login As User
                  </Button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setViewCredentialsUser(null)}
                  >
                    Close
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    icon={<KeyRound size={14} />}
                    onClick={() => {
                      const target = viewCredentialsUser;
                      setViewCredentialsUser(null);
                      handleOpenResetModal(target);
                    }}
                  >
                    Set Temporary Password
                  </Button>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* MODAL: Login As (Admin Impersonation) */}
      <Modal
        isOpen={Boolean(impersonateTargetUser)}
        onClose={() => !isImpersonating && setImpersonateTargetUser(null)}
        title="Log In As Account"
        subtitle="AUDITED WORKSPACE IMPERSONATION"
        maxWidth="md"
      >
        {impersonateTargetUser && (
          <div className="space-y-4">
            {impersonateError && (
              <AlertNotice
                type="error"
                message={impersonateError}
                onDismiss={() => setImpersonateError(null)}
              />
            )}

            <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-950 dark:text-indigo-100 space-y-1.5">
              <div className="font-bold text-sm">
                Switch workspace to {impersonateTargetUser.full_name}
              </div>
              <p className="text-[11px] text-indigo-800 dark:text-indigo-200 leading-relaxed">
                You will view the app as <b>{impersonateTargetUser.role}</b> ({getPrimaryLoginId(impersonateTargetUser)}) with their live database permissions. This switch is logged in the audit trail, and a top banner lets you return to your Admin session in one click.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setImpersonateTargetUser(null)}
                disabled={isImpersonating}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={handleConfirmImpersonate}
                isLoading={isImpersonating}
                icon={<LogIn size={14} />}
              >
                Switch to Account
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
