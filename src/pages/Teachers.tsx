import React, { useState, useEffect, useRef } from "react";
import {
  Plus,
  Phone,
  Edit2,
  Trash2,
  CheckCircle2,
  Banknote,
  KeyRound,
  RefreshCw,
  Copy,
  Check,
  Eye,
  EyeOff,
  Sparkles,
} from "lucide-react";
import { teachersService } from "../services/teachersService";
import { userService } from "../services/userService";
import { generateSecurePassword } from "../components/users/UserManagementTab";
import { CredentialsModal, type CredentialsInfo } from "../components/users/CredentialsModal";
import { TeacherStatusModal } from "../components/teachers/TeacherStatusModal";
import { TeacherDeleteModal } from "../components/teachers/TeacherDeleteModal";
import {
  Button,
  Modal,
  Input,
  Select,
  Badge,
  EmptyState,
  LoadingSpinner,
  AlertNotice,
  FormSection,
} from "../components/common";
import { useAuth } from "../hooks/useAuth";
import type { Teacher, TeacherSalaryConfigData } from "../types";

export interface TeachersProps {
  initialShowModal?: boolean;
}

export const Teachers: React.FC<TeachersProps> = ({ initialShowModal = false }) => {
  const { role } = useAuth();
  const canManage = role === "admin";

  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(initialShowModal);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [deletingTeacher, setDeletingTeacher] = useState<Teacher | null>(null);
  const [statusTeacher, setStatusTeacher] = useState<Teacher | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "on_leave" | "relieved">("all");

  const [notice, setNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [pendingLoginTeacher, setPendingLoginTeacher] = useState<Teacher | null>(null);

  const STANDARD_SUBJECTS = [
    "Physics",
    "Chemistry",
    "Mathematics",
    "Biology",
    "Foundation Science",
    "English",
    "Hindi",
    "Social Science",
    "Reasoning & Mental Ability",
    "Computer Science",
    "All Subjects (Junior)",
  ];

  // Form states
  const [fullName, setFullName] = useState("");
  const [subject, setSubject] = useState("Physics");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [calcType, setCalcType] = useState<"monthly_fixed" | "per_lecture" | "hourly">("monthly_fixed");
  const [baseAmount, setBaseAmount] = useState<number | string>(45000);
  const [perLectureRate, setPerLectureRate] = useState<number | string>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Portal Account Provisioning states
  const [generateLogin, setGenerateLogin] = useState(true);
  const [tempPassword, setTempPassword] = useState(() => generateSecurePassword(10));
  const [showPasswordText, setShowPasswordText] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<CredentialsInfo | null>(null);

  const requestSeqRef = useRef(0);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    try {
      const tRes = await teachersService.getTeachers();
      if (reqId !== requestSeqRef.current) return;
      if (tRes.error) {
        setErrorNotice(tRes.error);
      }
      setTeachers(tRes.data);
    } catch (err: any) {
      if (reqId !== requestSeqRef.current) return;
      setErrorNotice(err.message || "Failed to load faculty.");
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const handleCopyPassword = async () => {
    if (!tempPassword) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(tempPassword);
      }
      setCopiedPassword(true);
      setTimeout(() => setCopiedPassword(false), 2000);
    } catch {
      // Fallback
    }
  };

  const resetAddForm = () => {
    setFullName("");
    setEmail("");
    setPhone("");
    setSubject("Physics");
    setCalcType("monthly_fixed");
    setBaseAmount(45000);
    setPerLectureRate(0);
    setGenerateLogin(true);
    setTempPassword(generateSecurePassword(10));
    setShowPasswordText(false);
    setCopiedPassword(false);
    setModalError(null);
    setPendingLoginTeacher(null);
  };

  const openAddModal = () => {
    resetAddForm();
    setShowModal(true);
  };

  const buildTeacherAuthEmail = (name: string, explicitEmail: string): string => {
    if (explicitEmail.trim()) return explicitEmail.trim().toLowerCase();
    const slug = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ".")
      .replace(/^\.+|\.+$/g, "");
    const safeSlug = slug || `faculty.${Date.now()}`;
    return `${safeSlug}@faculty.pradeepclasses.in`;
  };

  const handleAddTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setModalError("Faculty full name is required.");
      return;
    }

    const teacherAuthEmail = buildTeacherAuthEmail(fullName, email);

    if (generateLogin) {
      if (!tempPassword || tempPassword.length < 6) {
        setModalError("Temporary password must be at least 6 characters long.");
        return;
      }
    }

    setIsSubmitting(true);
    setModalError(null);
    setErrorNotice(null);

    try {
      let targetTeacher = pendingLoginTeacher;
      let salaryWarning: string | undefined;

      if (!targetTeacher) {
        const salary_config: TeacherSalaryConfigData = {
          calculation_type: calcType,
          base_amount: calcType === "monthly_fixed" ? Math.max(0, Number(baseAmount) || 0) : 0,
          per_lecture_rate: calcType !== "monthly_fixed" ? Math.max(0, Number(perLectureRate) || 0) : 0,
        };

        const res = await teachersService.createTeacher({
          full_name: fullName.trim(),
          subject,
          phone: phone.trim(),
          assigned_batches: [],
          is_active: true,
          salary_config,
        });

        if (res.error || !res.data) {
          setModalError(res.error || "Failed to save teacher record.");
          return;
        }
        targetTeacher = res.data;
        salaryWarning = res.warning;
      }

      if (generateLogin) {
        const userRes = await userService.createInstituteUser({
          full_name: targetTeacher.full_name,
          email: teacherAuthEmail,
          phone: phone.trim() || undefined,
          password: tempPassword,
          role: "teacher",
          teacher_id: targetTeacher.id,
        });

        if (userRes.error || !userRes.data) {
          setPendingLoginTeacher(targetTeacher);
          setModalError(
            `Faculty ${targetTeacher.full_name} was saved, but creating portal login failed: ${userRes.error || "Unknown error"}. Fix the email or password and click "Retry Login Creation", or close to finish without a portal login.`
          );
          loadData();
          return;
        }

        setShowModal(false);
        setCreatedCredentials({
          name: targetTeacher.full_name,
          username: targetTeacher.full_name,
          password: tempPassword,
          phone: phone.trim() || undefined,
          role: "teacher",
          isReset: false,
        });
        resetAddForm();
        setNotice(
          salaryWarning
            ? `Faculty ${targetTeacher.full_name} registered with portal access. Note: ${salaryWarning}`
            : `Faculty ${targetTeacher.full_name} registered successfully with portal access.`
        );
        loadData();
      } else {
        setShowModal(false);
        resetAddForm();
        setNotice(
          salaryWarning
            ? `Faculty ${targetTeacher.full_name} registered. Note: ${salaryWarning}`
            : `Faculty ${targetTeacher.full_name} registered successfully with salary structure.`
        );
        loadData();
      }
    } catch (err: any) {
      setModalError(err?.message || "Failed to save teacher record.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEdit = (t: Teacher) => {
    setEditingTeacher(t);
    setFullName(t.full_name);
    setSubject(t.subject || "Physics");
    setPhone(t.phone || "");
    setModalError(null);
    if (t.salary_config) {
      setCalcType(t.salary_config.calculation_type);
      setBaseAmount(t.salary_config.base_amount);
      setPerLectureRate(t.salary_config.per_lecture_rate);
    } else {
      setCalcType("monthly_fixed");
      setBaseAmount(0);
      setPerLectureRate(0);
    }
    setShowEditModal(true);
  };

  const handleUpdateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeacher) return;

    if (!fullName.trim()) {
      setModalError("Faculty full name is required.");
      return;
    }

    setIsSubmitting(true);
    setModalError(null);
    setErrorNotice(null);

    try {
      const salary_config: TeacherSalaryConfigData = {
        calculation_type: calcType,
        base_amount: calcType === "monthly_fixed" ? Math.max(0, Number(baseAmount) || 0) : 0,
        per_lecture_rate: calcType !== "monthly_fixed" ? Math.max(0, Number(perLectureRate) || 0) : 0,
      };

      const res = await teachersService.updateTeacher(editingTeacher.id, {
        full_name: fullName.trim(),
        subject,
        phone: phone.trim(),
        salary_config,
      });

      if (res.error) {
        setModalError(res.error);
      } else {
        setNotice(
          res.warning
            ? `Updated faculty details for ${fullName.trim()}. ${res.warning}`
            : `Updated faculty & remuneration details for ${fullName.trim()}.`
        );
        setShowEditModal(false);
        setEditingTeacher(null);
        loadData();
      }
    } catch (err: any) {
      setModalError(err?.message || "Failed to update faculty details.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const subjectOptions = Array.from(
    new Set(subject && !STANDARD_SUBJECTS.includes(subject) ? [subject, ...STANDARD_SUBJECTS] : STANDARD_SUBJECTS)
  ).map((s) => ({ value: s, label: s }));

  const getTeacherEffectiveStatus = (t: Teacher): "active" | "on_leave" | "relieved" => {
    if (t.status === "on_leave") return "on_leave";
    if (t.status === "relieved") return "relieved";
    if (t.status === "active") return "active";
    return t.is_active ? "active" : "relieved";
  };

  const activeCount = teachers.filter((t) => getTeacherEffectiveStatus(t) === "active").length;
  const onLeaveCount = teachers.filter((t) => getTeacherEffectiveStatus(t) === "on_leave").length;
  const relievedCount = teachers.filter((t) => getTeacherEffectiveStatus(t) === "relieved").length;

  const filteredTeachers = teachers.filter((t) => {
    if (statusFilter === "all") return true;
    return getTeacherEffectiveStatus(t) === statusFilter;
  });

  return (
    <div className="space-y-5">
      {notice && (
        <AlertNotice type="success" message={notice} onDismiss={() => setNotice(null)} />
      )}
      {errorNotice && (
        <AlertNotice type="error" message={errorNotice} onDismiss={() => setErrorNotice(null)} />
      )}

      <div className="welcome-row">
        <div>
          <div className="eyebrow">FACULTY DIRECTORY & REMUNERATION</div>
          <h1 className="text-2xl font-extrabold text-[#102f50] dark:text-slate-100">Teaching Team</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage institute faculty members, subjects, salary structures, and assignments.
          </p>
        </div>
        {canManage && (
          <Button
            variant="primary"
            onClick={openAddModal}
            icon={<Plus size={16} />}
          >
            Add teacher
          </Button>
        )}
      </div>

      {/* Lifecycle Status Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-6 text-xs font-semibold overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setStatusFilter("all")}
          className={`pb-2.5 transition border-b-2 cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
            statusFilter === "all"
              ? "border-[#16466f] dark:border-blue-400 text-[#16466f] dark:text-blue-300 font-bold"
              : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <span>All Faculty</span>
          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
            {teachers.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter("active")}
          className={`pb-2.5 transition border-b-2 cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
            statusFilter === "active"
              ? "border-emerald-600 dark:border-emerald-400 text-emerald-800 dark:text-emerald-300 font-bold"
              : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <span>Active</span>
          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 tabular-nums">
            {activeCount}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter("on_leave")}
          className={`pb-2.5 transition border-b-2 cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
            statusFilter === "on_leave"
              ? "border-amber-500 dark:border-amber-400 text-amber-800 dark:text-amber-300 font-bold"
              : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <span>On Leave</span>
          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 tabular-nums">
            {onLeaveCount}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter("relieved")}
          className={`pb-2.5 transition border-b-2 cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
            statusFilter === "relieved"
              ? "border-slate-600 dark:border-slate-400 text-slate-800 dark:text-slate-200 font-bold"
              : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          <span>Relieved / Resigned</span>
          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
            {relievedCount}
          </span>
        </button>
      </div>

      <section className="panel directory-panel">
        <div className="panel-heading">
          <div>
            <h3>
              {statusFilter === "all"
                ? `Faculty Members (${teachers.length})`
                : statusFilter === "active"
                ? `Active Faculty (${activeCount})`
                : statusFilter === "on_leave"
                ? `Faculty On Leave (${onLeaveCount})`
                : `Relieved Faculty (${relievedCount})`}
            </h3>
            <p>Teaching staff and remuneration configurations at Pradeep Classes</p>
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading faculty directory..." />
        ) : filteredTeachers.length === 0 ? (
          <EmptyState
            title="No faculty members found"
            description={
              statusFilter === "all"
                ? "Add your first teacher to assign subjects and batches for attendance tracking."
                : `No faculty members currently matching the "${statusFilter.replace("_", " ")}" filter.`
            }
            actionLabel={canManage && statusFilter === "all" ? "Add teacher" : undefined}
            onAction={canManage && statusFilter === "all" ? openAddModal : undefined}
          />
        ) : (
          <div className="teacher-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 mt-4">
            {filteredTeachers.map((t) => {
              const effStatus = getTeacherEffectiveStatus(t);
              return (
                <div
                  className="teacher-card relative rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111c2e] p-5 shadow-sm hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between gap-3"
                  key={t.id}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="teacher-avatar w-11 h-11 rounded-xl bg-[#16466f] dark:bg-blue-600/90 text-white font-extrabold text-sm flex items-center justify-center shadow-sm shrink-0">
                        {t.full_name
                          .split(" ")
                          .filter(Boolean)
                          .map((x) => x[0])
                          .slice(0, 2)
                          .join("")
                          .toUpperCase()}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => canManage && setStatusTeacher(t)}
                          title="Click to change faculty status"
                          className={canManage ? "cursor-pointer" : ""}
                        >
                          <Badge
                            variant={
                              effStatus === "active"
                                ? "green"
                                : effStatus === "on_leave"
                                ? "amber"
                                : "neutral"
                            }
                            size="sm"
                          >
                            {effStatus === "active"
                              ? "Active"
                              : effStatus === "on_leave"
                              ? "On Leave"
                              : "Relieved"}
                          </Badge>
                        </button>
                        {canManage && (
                          <>
                            <button
                              onClick={() => openEdit(t)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-[#16466f] dark:hover:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                              title="Edit Faculty & Salary"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              onClick={() => setDeletingTeacher(t)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                              title="Delete or Relieve Faculty Member"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 leading-snug">
                      {t.full_name}
                    </h3>
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                      {t.subject}
                    </p>

                    {/* Remuneration Badge */}
                    <div className="mt-3 p-2.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300 font-bold">
                        <Banknote size={14} className="text-emerald-600 dark:text-emerald-400" />
                        <span>Remuneration</span>
                      </div>
                      <span className="font-mono font-extrabold text-emerald-900 dark:text-emerald-200 tabular-nums">
                        {t.salary_config?.calculation_type === "monthly_fixed" && (
                          <>₹{t.salary_config.base_amount.toLocaleString("en-IN")}/mo</>
                        )}
                        {t.salary_config?.calculation_type === "per_lecture" && (
                          <>₹{t.salary_config.per_lecture_rate.toLocaleString("en-IN")}/lec</>
                        )}
                        {t.salary_config?.calculation_type === "hourly" && (
                          <>₹{t.salary_config.per_lecture_rate.toLocaleString("en-IN")}/hr</>
                        )}
                        {!t.salary_config && (
                          <span className="text-slate-400 dark:text-slate-500 font-normal">
                            Not configured
                          </span>
                        )}
                      </span>
                    </div>

                    <div className="teacher-batches mt-3 space-y-1.5">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        ASSIGNED BATCHES
                      </span>
                      {t.assigned_batches && t.assigned_batches.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {t.assigned_batches.map((b) => (
                            <i
                              key={b}
                              className="not-italic inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                            >
                              {b}
                            </i>
                          ))}
                        </div>
                      ) : (
                        <span className="block text-slate-400 dark:text-slate-500 text-xs italic">
                          None assigned
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2">
                    <div className="teacher-phone flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-1.5 tabular-nums">
                        <Phone size={13} />
                        <span>{t.phone || "No phone provided"}</span>
                      </div>

                      {canManage && (
                        <button
                          onClick={() => setStatusTeacher(t)}
                          className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition cursor-pointer"
                          title="Change status or mark relieved"
                        >
                          {effStatus === "active" ? "Deactivate" : "Update Status"}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-100 dark:border-slate-800/70">
                      <div className="flex items-center gap-1.5">
                        <KeyRound
                          size={12}
                          className={
                            t.profile_id
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-slate-400 dark:text-slate-500"
                          }
                        />
                        <span
                          className={
                            t.profile_id
                              ? "text-emerald-700 dark:text-emerald-300 font-semibold"
                              : "text-slate-400 dark:text-slate-500"
                          }
                        >
                          {t.profile_id ? "Portal Login Active" : "No Login Linked"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add Teacher Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          resetAddForm();
        }}
        title="Register Faculty & Remuneration"
        subtitle="FACULTY ONBOARDING"
        maxWidth="lg"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setShowModal(false);
                resetAddForm();
              }}
              disabled={isSubmitting}
            >
              {pendingLoginTeacher ? "Close (Keep Saved Teacher)" : "Cancel"}
            </Button>
            <Button
              type="submit"
              form="add-teacher-form"
              variant="primary"
              isLoading={isSubmitting}
            >
              {pendingLoginTeacher ? "Retry Login Creation" : "Register Teacher"}
            </Button>
          </div>
        }
      >
        <form id="add-teacher-form" onSubmit={handleAddTeacher} className="space-y-4">
          {modalError && (
            <AlertNotice type="error" message={modalError} onDismiss={() => setModalError(null)} />
          )}

          <FormSection
            stepNumber={1}
            title="Faculty Profile & Contact"
            description="Basic personal identity, subject specialization, and contact information."
          >
            <Input
              label="Full name"
              required
              autoFocus
              value={fullName}
              disabled={Boolean(pendingLoginTeacher)}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Dr. Rajesh Sharma"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Primary subject"
                value={subject}
                disabled={Boolean(pendingLoginTeacher)}
                onChange={(e) => setSubject(e.target.value)}
                options={subjectOptions}
              />

              <Input
                label="Phone number"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
              />
            </div>

            <Input
              label="Email Address (Optional)"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Optional reference email (not required for login)"
            />
          </FormSection>

          <FormSection
            stepNumber={2}
            title="Portal Access Login Account"
            description="Provision credentials so faculty can record attendance, homework, and marks."
          >
            <div className="p-3.5 bg-sky-50/70 dark:bg-sky-950/30 rounded-xl border border-sky-200/70 dark:border-sky-800/60 space-y-3">
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={generateLogin}
                  onChange={(e) => setGenerateLogin(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-[#16466f] focus:ring-[#16466f]"
                />
                <div>
                  <span className="text-xs font-bold text-[#1c3045] dark:text-slate-100 flex items-center gap-1.5">
                    <KeyRound size={14} className="text-[#16466f] dark:text-blue-400" />
                    Generate Faculty Portal Login Account
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                    Creates active portal credentials so the faculty member can manage batches, assignments, and attendance.
                  </span>
                </div>
              </label>

              {generateLogin && (
                <div className="space-y-2 pt-2 border-t border-sky-200/70 dark:border-sky-800/60">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Temporary Password *
                    </label>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      Min 6 characters
                    </span>
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Input
                        type={showPasswordText ? "text" : "password"}
                        value={tempPassword}
                        onChange={(e) => setTempPassword(e.target.value)}
                        placeholder="Temporary password"
                        className="font-mono text-xs pr-10"
                        required={generateLogin}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPasswordText(!showPasswordText)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        title={showPasswordText ? "Hide password" : "Show password"}
                      >
                        {showPasswordText ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>

                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setTempPassword(generateSecurePassword(10))}
                      icon={<RefreshCw size={13} />}
                      title="Generate new password"
                    >
                      Generate
                    </Button>

                    <button
                      type="button"
                      onClick={handleCopyPassword}
                      className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition shadow-sm cursor-pointer"
                      title="Copy temporary password"
                    >
                      {copiedPassword ? (
                        <>
                          <Check size={14} className="text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-700 dark:text-emerald-300">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy size={14} className="text-slate-500 dark:text-slate-400" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5 pt-1">
                    <Sparkles size={13} className="text-amber-500 shrink-0" />
                    <span>
                      Faculty members log in directly using their Name (e.g. "{fullName.trim() || "Teacher Name"}"). Share the temporary password shown above after creating the account.
                    </span>
                  </p>
                </div>
              )}
            </div>
          </FormSection>

          <FormSection
            stepNumber={3}
            title="Salary & Remuneration Structure"
            description="Configure payroll calculation method for monthly payouts."
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Salary Type"
                value={calcType}
                onChange={(e) => setCalcType(e.target.value as any)}
                options={[
                  { value: "monthly_fixed", label: "Monthly Fixed Retainer" },
                  { value: "per_lecture", label: "Per Lecture Basis" },
                  { value: "hourly", label: "Hourly Rate" },
                ]}
              />

              {calcType === "monthly_fixed" ? (
                <Input
                  label="Monthly Fixed Base (₹)"
                  type="number"
                  min="0"
                  value={baseAmount}
                  onChange={(e) => setBaseAmount(e.target.value)}
                  placeholder="e.g. 50000"
                />
              ) : (
                <Input
                  label={calcType === "per_lecture" ? "Per Lecture Rate (₹)" : "Hourly Rate (₹)"}
                  type="number"
                  min="0"
                  value={perLectureRate}
                  onChange={(e) => setPerLectureRate(e.target.value)}
                  placeholder="e.g. 1500"
                />
              )}
            </div>
          </FormSection>
        </form>
      </Modal>

      {/* Edit Teacher Modal */}
      {showEditModal && editingTeacher && (
        <Modal
          isOpen={showEditModal}
          onClose={() => {
            setShowEditModal(false);
            setModalError(null);
          }}
          title={`Edit Faculty — ${editingTeacher.full_name}`}
          subtitle="FACULTY PROFILE UPDATE"
          maxWidth="lg"
          footer={
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowEditModal(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="edit-teacher-form"
                variant="primary"
                isLoading={isSubmitting}
                icon={<CheckCircle2 size={16} />}
              >
                Save Changes
              </Button>
            </div>
          }
        >
          <form id="edit-teacher-form" onSubmit={handleUpdateTeacher} className="space-y-4">
            {modalError && (
              <AlertNotice type="error" message={modalError} onDismiss={() => setModalError(null)} />
            )}

            <FormSection stepNumber={1} title="Faculty Identity & Subject">
              <Input
                label="Full name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Primary subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  options={subjectOptions}
                />

                <Input
                  label="Phone number"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </FormSection>

            <FormSection stepNumber={2} title="Remuneration Structure">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Salary Type"
                  value={calcType}
                  onChange={(e) => setCalcType(e.target.value as any)}
                  options={[
                    { value: "monthly_fixed", label: "Monthly Fixed Retainer" },
                    { value: "per_lecture", label: "Per Lecture Basis" },
                    { value: "hourly", label: "Hourly Rate" },
                  ]}
                />

                {calcType === "monthly_fixed" ? (
                  <Input
                    label="Monthly Fixed Base (₹)"
                    type="number"
                    min="0"
                    value={baseAmount}
                    onChange={(e) => setBaseAmount(e.target.value)}
                  />
                ) : (
                  <Input
                    label={calcType === "per_lecture" ? "Per Lecture Rate (₹)" : "Hourly Rate (₹)"}
                    type="number"
                    min="0"
                    value={perLectureRate}
                    onChange={(e) => setPerLectureRate(e.target.value)}
                  />
                )}
              </div>
            </FormSection>
          </form>
        </Modal>
      )}

      {/* Teacher Status Lifecycle Modal */}
      <TeacherStatusModal
        isOpen={Boolean(statusTeacher)}
        onClose={() => setStatusTeacher(null)}
        teacher={statusTeacher}
        onSuccess={(msg) => {
          setNotice(msg);
          loadData();
        }}
      />

      {/* Teacher Delete & Cascade Purge Modal */}
      <TeacherDeleteModal
        isOpen={Boolean(deletingTeacher)}
        onClose={() => setDeletingTeacher(null)}
        teacher={deletingTeacher}
        onSuccess={(msg) => {
          setNotice(msg);
          loadData();
        }}
      />

      {/* Credentials Summary & WhatsApp Dispatch */}
      <CredentialsModal
        isOpen={Boolean(createdCredentials)}
        onClose={() => {
          setCreatedCredentials(null);
          resetAddForm();
        }}
        credentials={createdCredentials}
        whatsAppButtonLabel="Send Faculty Portal Access via WhatsApp"
        title="Faculty Portal Account Provisioned"
        subtitle="FACULTY CREDENTIAL DISPATCH"
      />
    </div>
  );
};
