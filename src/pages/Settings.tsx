import React, { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import {
  MessageSquare,
  Save,
  User,
  KeyRound,
  ShieldCheck,
  GraduationCap,
  Users,
  Database,
  Activity,
  Building2,
  Sliders,
  ChevronRight,
} from "lucide-react";
import { Button, Input, Badge, LoadingSpinner, AlertNotice } from "../components/common";
import { settingsService } from "../services/settingsService";
import { useAuth } from "../hooks/useAuth";
import { supabase } from "../lib/supabase";
import type { InstituteSettings, WhatsAppSettings } from "../types/settings";
import { UserManagementTab } from "../components/users/UserManagementTab";
import { BackupAndRecoveryTab } from "../components/settings/BackupAndRecoveryTab";
import { OwnerActivityLogTab } from "../components/settings/OwnerActivityLogTab";
import { SchoolMasterTab } from "../components/settings/SchoolMasterTab";
import { InstituteOnboardingWizard } from "../components/onboarding/InstituteOnboardingWizard";
import {
  getRoleSpecification,
  canUseRolePreviewFallback,
  getAdminSettings,
  saveAdminSettings,
  getFinanceSettings,
  saveFinanceSettings,
  getTeacherSettings,
  saveTeacherSettings,
  getStudentSettings,
  saveStudentSettings,
  type AdminGovernanceSettings,
  type FinanceDeskSettings,
  type TeacherWorkspaceSettings,
  type StudentPortalSettings,
} from "../utils/roleCapabilities";

const DEFAULT_INSTITUTE_FALLBACK = {
  name: "Pradeep Classes",
  tagline: "Excellence in Coaching for Entrance Exams & Board Preparations",
  session: "2026-2027",
  phone: "+91 81261 80408",
  email: "pradeepclasses.in@gmail.com",
  address: "Narsi Vihar, Transport Nagar, Sonkh Road, Mathura, Uttar Pradesh - 281001",
  website: "https://pradeepclasses.in",
};

const EMPTY_WHATSAPP_SETTINGS: WhatsAppSettings = {
  id: "",
  institute_id: "",
  is_enabled: false,
  phone_number_id: "",
  waba_id: "",
  business_account_id: "",
  access_token: "",
  has_api_token: false,
  token_last4: null,
  test_mode: true,
  verified_number: "",
  sender_phone_number: "",
  send_present_alert: true,
  notify_on_present: true,
  send_absent_alert: true,
  notify_on_absent: true,
  send_late_alert: true,
  notify_on_late: true,
  send_leave_alert: true,
  notify_on_leave: true,
  send_fee_receipt_alert: true,
  send_exam_result_alert: true,
  created_at: "",
  updated_at: "",
};

export interface SettingsProps {
  initialLoading?: boolean;
  initialTab?: "my-profile" | "setup" | "whatsapp" | "users" | "activity" | "backup";
}

export const Settings: React.FC<SettingsProps> = ({
  initialLoading = true,
  initialTab = "my-profile",
}) => {
  const { role, user, isOwner, isAdmin, impersonation } = useAuth();
  const isManagement = Boolean(
    isOwner ||
    isAdmin ||
    ["admin"].includes(role || "")
  );

  const [activeTab, setActiveTab] = useState<
    "my-profile" | "setup" | "whatsapp" | "users" | "activity" | "backup"
  >(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [instituteProfile, setInstituteProfile] = useState<InstituteSettings | null>(null);
  const [editingInstitute, setEditingInstitute] = useState(false);
  const [instForm, setInstForm] = useState({
    institute_name: DEFAULT_INSTITUTE_FALLBACK.name,
    tagline: DEFAULT_INSTITUTE_FALLBACK.tagline,
    academic_year: DEFAULT_INSTITUTE_FALLBACK.session,
    phone: DEFAULT_INSTITUTE_FALLBACK.phone,
    email: DEFAULT_INSTITUTE_FALLBACK.email,
    address: DEFAULT_INSTITUTE_FALLBACK.address,
    city: "Mathura",
    state: "Uttar Pradesh",
    pincode: "281001",
    website: DEFAULT_INSTITUTE_FALLBACK.website,
  });
  const [whatsappSettings, setWhatsappSettings] = useState<WhatsAppSettings | null>(null);
  const [linkedDetails, setLinkedDetails] = useState<any | null>(null);

  const roleSpec = getRoleSpecification(role);
  const [adminPrefs, setAdminPrefs] = useState<AdminGovernanceSettings>(() => getAdminSettings());
  const [financePrefs, setFinancePrefs] = useState<FinanceDeskSettings>(() => getFinanceSettings());
  const [teacherPrefs, setTeacherPrefs] = useState<TeacherWorkspaceSettings>(() => getTeacherSettings());
  const [studentPrefs, setStudentPrefs] = useState<StudentPortalSettings>(() => getStudentSettings());

  // Security / Password State
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  const [loading, setLoading] = useState(initialLoading);
  const [isSaving, setIsSaving] = useState(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const handleSaveRolePreferences = (e: React.FormEvent) => {
    e.preventDefault();
    if (isManagement) {
      saveAdminSettings(adminPrefs);
      saveFinanceSettings(financePrefs);
      void settingsService.syncWorkspacePreferences();
    } else if (role === "accountant") {
      saveFinanceSettings(financePrefs);
    } else if (role === "teacher") {
      saveTeacherSettings(teacherPrefs);
    } else if (role === "student") {
      saveStudentSettings(studentPrefs);
    }
    setSuccessNotice(`${roleSpec.displayTitle} workspace settings saved.`);
  };

  const settingsSeqRef = useRef(0);

  useEffect(() => {
    loadSettings();
  }, [user?.id, user?.role, impersonation?.isActive]);

  const loadSettings = async () => {
    const reqId = ++settingsSeqRef.current;
    setLoading(true);
    try {
      if (user) {
        const allowPreviewFallback = canUseRolePreviewFallback(impersonation);
        if (role === "student" && supabase) {
          let { data: sData } = await supabase
            .from("students")
            .select("*, batches(name, course_name)")
            .eq("profile_id", user.id)
            .maybeSingle();
          if (!sData && allowPreviewFallback) {
            const { data: fallbackStudent } = await supabase
              .from("students")
              .select("*, batches(name, course_name)")
              .eq("status", "active")
              .order("created_at", { ascending: true })
              .limit(1)
              .maybeSingle();
            sData = fallbackStudent;
          }
          if (reqId !== settingsSeqRef.current) return;
          setLinkedDetails(sData || null);
        } else if (role === "teacher" && supabase) {
          let { data: tData } = await supabase
            .from("teachers")
            .select("*")
            .eq("profile_id", user.id)
            .maybeSingle();
          if (!tData && allowPreviewFallback) {
            const { data: fallbackTeacher } = await supabase
              .from("teachers")
              .select("*")
              .eq("is_active", true)
              .order("created_at", { ascending: true })
              .limit(1)
              .maybeSingle();
            tData = fallbackTeacher;
          }
          if (reqId !== settingsSeqRef.current) return;
          setLinkedDetails(tData || null);
        } else {
          if (reqId !== settingsSeqRef.current) return;
          setLinkedDetails(null);
        }
      }

      const instRes = await settingsService.getInstituteSettings();
      if (reqId !== settingsSeqRef.current) return;
      if (instRes.error) {
        setErrorNotice(instRes.error);
      } else if (instRes.data) {
        setInstituteProfile(instRes.data);
        setInstForm({
          institute_name: instRes.data.institute_name || DEFAULT_INSTITUTE_FALLBACK.name,
          tagline: instRes.data.tagline || DEFAULT_INSTITUTE_FALLBACK.tagline,
          academic_year: instRes.data.academic_year || DEFAULT_INSTITUTE_FALLBACK.session,
          phone: instRes.data.phone || DEFAULT_INSTITUTE_FALLBACK.phone,
          email: instRes.data.email || DEFAULT_INSTITUTE_FALLBACK.email,
          address: instRes.data.address || DEFAULT_INSTITUTE_FALLBACK.address,
          city: instRes.data.city || "Mathura",
          state: instRes.data.state || "Uttar Pradesh",
          pincode: instRes.data.pincode || "281001",
          website: instRes.data.website || DEFAULT_INSTITUTE_FALLBACK.website,
        });
      }

      if (isManagement) {
        const waRes = await settingsService.getWhatsAppSettings();
        if (reqId !== settingsSeqRef.current) return;
        if (waRes.error) {
          setErrorNotice((prev) => prev || waRes.error || "Failed to load WhatsApp configuration.");
        } else {
          setWhatsappSettings(waRes.data ?? { ...EMPTY_WHATSAPP_SETTINGS });
        }
      }
    } catch (err: any) {
      if (reqId !== settingsSeqRef.current) return;
      setErrorNotice(err.message || "Failed to load settings.");
    } finally {
      if (reqId === settingsSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      setErrorNotice("Password must be at least 6 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorNotice("Passwords do not match.");
      return;
    }

    if (!supabase) return;

    setIsUpdatingPassword(true);
    setErrorNotice(null);
    setSuccessNotice(null);

    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) throw error;
      if (user?.id) {
        localStorage.setItem(`pc_pwd_changed_${user.id}`, "true");
      }
      setSuccessNotice("Your password has been changed securely.");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: any) {
      setErrorNotice(err.message || "Failed to update password.");
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleSaveWhatsAppSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whatsappSettings || isSaving) return;

    if (whatsappSettings.is_enabled) {
      if (!whatsappSettings.phone_number_id?.trim()) {
        setErrorNotice("WhatsApp Phone Number ID is required to activate notifications.");
        return;
      }
      if (!whatsappSettings.has_api_token && !whatsappSettings.access_token?.trim()) {
        setErrorNotice("Permanent System User Access Token is required to activate WhatsApp notifications.");
        return;
      }
    }

    setIsSaving(true);
    setErrorNotice(null);
    setSuccessNotice(null);

    try {
      const res = await settingsService.updateWhatsAppSettings({
        is_enabled: whatsappSettings.is_enabled,
        phone_number_id: whatsappSettings.phone_number_id,
        waba_id: whatsappSettings.waba_id,
        access_token: whatsappSettings.access_token,
        test_mode: whatsappSettings.test_mode,
        verified_number: whatsappSettings.verified_number,
        send_present_alert: whatsappSettings.send_present_alert,
        send_absent_alert: whatsappSettings.send_absent_alert,
        send_late_alert: whatsappSettings.send_late_alert,
        send_leave_alert: whatsappSettings.send_leave_alert,
        send_fee_receipt_alert: whatsappSettings.send_fee_receipt_alert,
        send_exam_result_alert: whatsappSettings.send_exam_result_alert,
      });

      if (res.error) {
        setErrorNotice(res.error);
      } else {
        setSuccessNotice("WhatsApp Cloud API configuration saved.");
        setWhatsappSettings(res.data ?? { ...EMPTY_WHATSAPP_SETTINGS });
      }
    } catch (err: any) {
      setErrorNotice(err?.message || "Failed to save WhatsApp settings.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveInstituteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isManagement || isSaving) return;
    if (!instForm.institute_name.trim()) {
      setErrorNotice("Institute name cannot be empty.");
      return;
    }
    setIsSaving(true);
    setErrorNotice(null);
    setSuccessNotice(null);
    try {
      const res = await settingsService.updateInstituteSettings({
        institute_name: instForm.institute_name,
        tagline: instForm.tagline,
        academic_year: instForm.academic_year,
        phone: instForm.phone,
        email: instForm.email,
        address: instForm.address,
        city: instForm.city,
        state: instForm.state,
        pincode: instForm.pincode,
        website: instForm.website,
      });
      if (res.error || !res.data) {
        setErrorNotice(res.error || "Failed to update institute profile.");
        return;
      }
      setInstituteProfile(res.data);
      setEditingInstitute(false);
      setSuccessNotice("Institute profile updated in database.");
    } catch (err: any) {
      setErrorNotice(err?.message || "Failed to update institute profile.");
    } finally {
      setIsSaving(false);
    }
  };

  if (loading) {
    return <LoadingSpinner label="Loading settings & profile..." size="lg" />;
  }

  return (
    <div className="space-y-6 w-full max-w-7xl mx-auto">
      {/* Top Header */}
      <div>
        <div className="eyebrow">
          {isManagement ? "PRADEEP CLASSES • SYSTEM & SECURITY" : "PRADEEP CLASSES • MY ACCOUNT"}
        </div>
        <h1 className="text-2xl font-extrabold text-[#102f50]">
          {isManagement ? "Settings & Security" : "Account & Password Settings"}
        </h1>
        <p className="text-sm text-slate-500">
          {isManagement
            ? "Manage user logins, WhatsApp automation, audit logs, and account password for Pradeep Classes."
            : "View your Pradeep Classes account details and update your password securely."}
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 gap-1">
        <button
          onClick={() => setActiveTab("my-profile")}
          className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === "my-profile"
              ? "border-[#16466f] text-[#16466f]"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <User size={16} />
          My Profile &amp; Security
        </button>

        {isManagement && (
          <>
            <button
              onClick={() => setActiveTab("setup")}
              className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === "setup"
                  ? "border-[#16466f] text-[#16466f]"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Building2 size={16} />
              Setup &amp; Schools
            </button>
            <button
              onClick={() => setActiveTab("users")}
              className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === "users"
                  ? "border-[#16466f] text-[#16466f]"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Users size={16} />
              User Accounts &amp; Logins
            </button>
            <button
              onClick={() => setActiveTab("whatsapp")}
              className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === "whatsapp"
                  ? "border-[#16466f] text-[#16466f]"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <MessageSquare size={16} />
              WhatsApp Integration
            </button>
            <button
              onClick={() => setActiveTab("activity")}
              className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === "activity"
                  ? "border-[#16466f] text-[#16466f]"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Activity size={16} />
              Activity &amp; Audit Log
            </button>
            {role === "admin" && (
              <button
                onClick={() => setActiveTab("backup")}
                className={`px-3.5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                  activeTab === "backup"
                    ? "border-[#16466f] text-[#16466f]"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Database size={16} />
                Backup &amp; Recovery
              </button>
            )}
          </>
        )}
      </div>

      {errorNotice && (
        <AlertNotice
          type="error"
          message={errorNotice}
          onDismiss={() => setErrorNotice(null)}
        />
      )}

      {successNotice && (
        <AlertNotice
          type="success"
          message={successNotice}
          onDismiss={() => setSuccessNotice(null)}
        />
      )}

      {/* TAB 1: Read-Only Profile Bento + Password Security */}
      {activeTab === "my-profile" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Account Identity Card (Read-Only, Hardcoded Campus) */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="border-b border-slate-100 pb-3 flex justify-between items-center gap-3">
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Account Identity</h3>
                  <p className="text-xs text-slate-500">
                    Managed by Pradeep Classes Administration Desk.
                  </p>
                </div>
                <Badge
                  variant={
                  role === "admin"
                    ? "amber"
                    : role === "manager"
                    ? "info"
                    : role === "accountant"
                    ? "success"
                    : role === "teacher"
                    ? "warning"
                    : "neutral"
                  }
                  size="md"
                >
                  {role === "accountant" ? "FINANCE OFFICER" : role.toUpperCase()}
                </Badge>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Full Name</span>
                  <b className="text-slate-900 mt-0.5 block truncate">{user?.full_name || "Institute User"}</b>
                </div>
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Login ID</span>
                  <b className="text-slate-900 font-mono mt-0.5 block truncate">
                    {role === "student"
                      ? linkedDetails?.admission_no || "PC-Student"
                      : role === "teacher"
                      ? linkedDetails?.full_name || user?.full_name || "Faculty"
                      : user?.email || "admin"}
                  </b>
                </div>
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Contact Phone</span>
                  <b className="text-slate-900 mt-0.5 block truncate">
                    {user?.phone || instituteProfile?.phone || DEFAULT_INSTITUTE_FALLBACK.phone}
                  </b>
                </div>
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Campus</span>
                  <b className="text-slate-900 mt-0.5 block truncate">
                    {instituteProfile?.city || "Mathura Main"}
                  </b>
                </div>
              </div>

              {role === "student" && linkedDetails && (
                <div className="bg-blue-50/60 p-3.5 rounded-xl border border-blue-100 text-xs space-y-2">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5 text-sm">
                    <GraduationCap size={16} className="text-[#16466f]" />
                    Enrolled Student Record
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-slate-700">
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-bold">Admission No</span>
                      <b className="font-mono">{linkedDetails.admission_no || "N/A"}</b>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-bold">Batch</span>
                      <b>{linkedDetails.batches?.name || "Assigned Batch"}</b>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-bold">Parent Phone</span>
                      <b>{linkedDetails.parent_phone || "Not set"}</b>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-bold">Status</span>
                      <Badge variant={linkedDetails.status === "active" ? "success" : "neutral"} size="sm">
                        {linkedDetails.status || "Active"}
                      </Badge>
                    </div>
                  </div>
                </div>
              )}

              {role === "teacher" && linkedDetails && (
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs grid grid-cols-3 gap-3 text-slate-700">
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-bold">Specialization</span>
                    <b>{linkedDetails.specialization || "Senior Faculty"}</b>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-bold">Qualification</span>
                    <b>{linkedDetails.qualification || "M.Sc., B.Ed."}</b>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-bold">Status</span>
                    <Badge variant="success" size="sm">Active Faculty</Badge>
                  </div>
                </div>
              )}

              {role === "accountant" && (
                <div className="bg-emerald-50/70 p-3.5 rounded-xl border border-emerald-200 text-xs flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 font-bold text-emerald-950">
                    <ShieldCheck size={16} className="text-emerald-700" />
                    Finance &amp; Accounts Officer — Fees, Expenses &amp; Payroll
                  </div>
                  <Badge variant="success" size="sm">Active Officer</Badge>
                </div>
              )}
            </div>

            {/* Live Database-Backed Official Institute Profile Card */}
            <div className="lg:col-span-5 bg-gradient-to-br from-[#102f50] to-[#1d5284] rounded-2xl p-5 text-white shadow-sm flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                    <Building2 size={20} className="text-amber-300" />
                  </div>
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
                      Official Institute Profile
                    </div>
                    <h3 className="text-lg font-extrabold leading-tight">
                      {instituteProfile?.institute_name || instForm.institute_name}
                    </h3>
                  </div>
                </div>
                {isManagement && (
                  <button
                    type="button"
                    onClick={() => setEditingInstitute((v) => !v)}
                    className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-bold text-white transition cursor-pointer"
                  >
                    {editingInstitute ? "Close" : "Edit"}
                  </button>
                )}
              </div>

              {editingInstitute && isManagement ? (
                <form onSubmit={handleSaveInstituteProfile} className="space-y-2 text-xs text-slate-900 bg-white/95 rounded-xl p-3">
                  <input
                    value={instForm.institute_name}
                    onChange={(e) => setInstForm({ ...instForm, institute_name: e.target.value })}
                    placeholder="Institute Name"
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs font-semibold"
                  />
                  <input
                    value={instForm.tagline}
                    onChange={(e) => setInstForm({ ...instForm, tagline: e.target.value })}
                    placeholder="Tagline"
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={instForm.academic_year}
                      onChange={(e) => setInstForm({ ...instForm, academic_year: e.target.value })}
                      placeholder="Academic Session"
                      className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs"
                    />
                    <input
                      value={instForm.phone}
                      onChange={(e) => setInstForm({ ...instForm, phone: e.target.value })}
                      placeholder="Phone"
                      className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs"
                    />
                  </div>
                  <input
                    value={instForm.email}
                    onChange={(e) => setInstForm({ ...instForm, email: e.target.value })}
                    placeholder="Email"
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs"
                  />
                  <input
                    value={instForm.address}
                    onChange={(e) => setInstForm({ ...instForm, address: e.target.value })}
                    placeholder="Campus Address"
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs"
                  />
                  <div className="flex justify-end gap-2 pt-1">
                    <Button type="submit" variant="primary" size="sm" isLoading={isSaving} icon={<Save size={12} />}>
                      Save Profile
                    </Button>
                  </div>
                </form>
              ) : (
                <>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {instituteProfile?.tagline || instForm.tagline}
                  </p>
                  <div className="space-y-1 text-xs text-slate-200 border-t border-white/15 pt-3">
                    <div>
                      <b className="text-white">Session:</b>{" "}
                      {instituteProfile?.academic_year || instForm.academic_year}
                    </div>
                    <div>
                      <b className="text-white">Phone:</b>{" "}
                      {instituteProfile?.phone || instForm.phone}
                    </div>
                    <div>
                      <b className="text-white">Email:</b>{" "}
                      {instituteProfile?.email || instForm.email}
                    </div>
                    <div>
                      <b className="text-white">Campus:</b>{" "}
                      {instituteProfile?.address || instForm.address}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Specified Role Actions & Workspace Settings Desk */}
          <form
            onSubmit={handleSaveRolePreferences}
            className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <Sliders size={18} className="text-[#16466f] dark:text-blue-400 shrink-0" />
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base">
                    {roleSpec.displayTitle} — Defined Actions &amp; Role Settings
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {roleSpec.scopeSummary}
                  </p>
                </div>
              </div>
              <Link
                to={roleSpec.primaryDashboardPath}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-extrabold text-[#16466f] dark:text-blue-300 hover:bg-slate-200 transition"
              >
                <span>Open Role Dashboard</span>
                <ChevronRight size={14} />
              </Link>
            </div>

            {/* Quick Links to Role's Specified Actions */}
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                Specified Dashboard Actions for {roleSpec.shortBadge}
              </div>
              <div className="flex flex-wrap gap-2">
                {roleSpec.dashboardActions.map((act) => (
                  <Link
                    key={act.id}
                    to={act.targetPath || roleSpec.primaryDashboardPath}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 hover:border-blue-300 text-xs font-bold text-slate-800 dark:text-slate-100 transition"
                  >
                    <span>{act.label}</span>
                    <span className="text-[10px] text-slate-400 hidden sm:inline">• {act.description}</span>
                  </Link>
                ))}
              </div>
            </div>

            {/* Role-Specific Editable Settings Grid */}
            {isManagement && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Defaulter Attendance Threshold (%)
                  </label>
                  <input
                    type="number"
                    min={40}
                    max={95}
                    value={adminPrefs.attendanceThresholdPct}
                    onChange={(e) =>
                      setAdminPrefs({
                        ...adminPrefs,
                        attendanceThresholdPct: Math.max(40, Math.min(95, Number(e.target.value) || 75)),
                      })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Admission Number Prefix
                  </label>
                  <input
                    type="text"
                    value={adminPrefs.admissionPrefix}
                    onChange={(e) =>
                      setAdminPrefs({ ...adminPrefs, admissionPrefix: e.target.value.toUpperCase() })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Fee Receipt Series Prefix
                  </label>
                  <input
                    type="text"
                    value={financePrefs.receiptPrefix}
                    onChange={(e) =>
                      setFinancePrefs({ ...financePrefs, receiptPrefix: e.target.value.toUpperCase() })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Official Campus UPI ID
                  </label>
                  <input
                    type="text"
                    value={financePrefs.instituteUpiId}
                    onChange={(e) => setFinancePrefs({ ...financePrefs, instituteUpiId: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {role === "accountant" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Receipt Prefix
                  </label>
                  <input
                    type="text"
                    value={financePrefs.receiptPrefix}
                    onChange={(e) =>
                      setFinancePrefs({ ...financePrefs, receiptPrefix: e.target.value.toUpperCase() })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Default Payment Mode
                  </label>
                  <select
                    value={financePrefs.defaultPaymentMode}
                    onChange={(e) =>
                      setFinancePrefs({
                        ...financePrefs,
                        defaultPaymentMode: e.target.value as FinanceDeskSettings["defaultPaymentMode"],
                      })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100"
                  >
                    <option value="cash">Cash Counter</option>
                    <option value="upi">UPI QR / VPA</option>
                    <option value="bank_transfer">NEFT / IMPS Bank</option>
                  </select>
                </div>
                <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Counter Opening Cash Float (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={financePrefs.cashDrawerOpeningBalance}
                    onChange={(e) =>
                      setFinancePrefs({
                        ...financePrefs,
                        cashDrawerOpeningBalance: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Official Campus UPI ID
                  </label>
                  <input
                    type="text"
                    value={financePrefs.instituteUpiId}
                    onChange={(e) => setFinancePrefs({ ...financePrefs, instituteUpiId: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {role === "teacher" && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Default Roll-Call Status
                  </label>
                  <select
                    value={teacherPrefs.defaultRollCallStatus}
                    onChange={(e) =>
                      setTeacherPrefs({
                        ...teacherPrefs,
                        defaultRollCallStatus: e.target.value as "present" | "absent",
                      })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100"
                  >
                    <option value="present">Mark All Present by Default</option>
                    <option value="absent">Mark All Absent by Default</option>
                  </select>
                </div>
                <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Homework Due Window (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={teacherPrefs.defaultHomeworkDueDays}
                    onChange={(e) =>
                      setTeacherPrefs({
                        ...teacherPrefs,
                        defaultHomeworkDueDays: Math.max(1, Number(e.target.value) || 2),
                      })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Default Test Max Marks
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={720}
                    value={teacherPrefs.defaultExamMaxMarks}
                    onChange={(e) =>
                      setTeacherPrefs({
                        ...teacherPrefs,
                        defaultExamMaxMarks: Math.max(10, Number(e.target.value) || 100),
                      })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {role === "student" && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Default Portal Start View
                  </label>
                  <select
                    value={studentPrefs.defaultPortalLandingTab}
                    onChange={(e) =>
                      setStudentPrefs({
                        ...studentPrefs,
                        defaultPortalLandingTab: e.target.value as StudentPortalSettings["defaultPortalLandingTab"],
                      })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100"
                  >
                    <option value="overview">Portal Overview Hub</option>
                    <option value="homework">Homework &amp; Assignments</option>
                    <option value="attendance">Attendance Calendar</option>
                    <option value="exams">Exams &amp; Report Cards</option>
                    <option value="fees">Fee Dues &amp; Receipts</option>
                  </select>
                </div>
                <label className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800 flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={studentPrefs.parentWhatsAppAlerts}
                    onChange={(e) =>
                      setStudentPrefs({ ...studentPrefs, parentWhatsAppAlerts: e.target.checked })
                    }
                    className="rounded border-slate-300 text-[#16466f]"
                  />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Parent Check-In &amp; Fee Alerts
                  </span>
                </label>
                <label className="bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800 flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={studentPrefs.homeworkReminderBanner}
                    onChange={(e) =>
                      setStudentPrefs({ ...studentPrefs, homeworkReminderBanner: e.target.checked })
                    }
                    className="rounded border-slate-300 text-[#16466f]"
                  />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Show Pending Homework Banner
                  </span>
                </label>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <Button type="submit" variant="primary" icon={<Save size={15} />}>
                Save {roleSpec.shortBadge} Preferences
              </Button>
            </div>
          </form>

          {/* Security & Password Reset */}
          <form
            onSubmit={handleUpdatePassword}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4"
          >
            <div className="border-b border-slate-100 pb-3 flex items-center gap-2">
              <KeyRound size={18} className="text-[#16466f]" />
              <div>
                <h3 className="font-bold text-slate-800 text-base">Account Security & Password</h3>
                <p className="text-xs text-slate-500">Update your login credentials securely.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="New Password"
                type="password"
                placeholder="At least 6 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <Input
                label="Confirm New Password"
                type="password"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>

            <div className="flex justify-end pt-2">
              <Button
                type="submit"
                variant="secondary"
                isLoading={isUpdatingPassword}
                icon={<ShieldCheck size={16} />}
              >
                Update Password
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: WhatsApp Cloud API */}
      {activeTab === "whatsapp" && isManagement && whatsappSettings && (
        <form onSubmit={handleSaveWhatsAppSettings} className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-4 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-slate-800 text-base">Meta WhatsApp Cloud API Configuration</h3>
              <p className="text-xs text-slate-500">Official business messaging credentials and automated dispatch triggers.</p>
            </div>
            <Badge variant={whatsappSettings.is_enabled ? "green" : "amber"} size="lg">
              {whatsappSettings.is_enabled ? "Notifications Active" : "Paused"}
            </Badge>
          </div>

          <div className="space-y-3">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={whatsappSettings.is_enabled}
                onChange={(e) => setWhatsappSettings({ ...whatsappSettings, is_enabled: e.target.checked })}
                className="w-4 h-4 text-[#16466f] rounded border-slate-300 focus:ring-[#16466f]"
              />
              <span className="text-sm font-bold text-slate-800">
                Activate Automatic Notifications System
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label="WhatsApp Phone Number ID"
              placeholder="e.g. 104829104829102"
              value={whatsappSettings.phone_number_id || ""}
              onChange={(e) => setWhatsappSettings({ ...whatsappSettings, phone_number_id: e.target.value })}
            />
            <Input
              label="WhatsApp Business Account ID (WABA ID)"
              placeholder="e.g. 10394820194829"
              value={whatsappSettings.waba_id || ""}
              onChange={(e) => setWhatsappSettings({ ...whatsappSettings, waba_id: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label={
                whatsappSettings.has_api_token
                  ? `Rotate Access Token (Saved: ••••${whatsappSettings.token_last4 || "****"})`
                  : "Permanent System User Access Token"
              }
              type="password"
              placeholder={
                whatsappSettings.has_api_token
                  ? "Leave blank to keep existing encrypted token"
                  : "EAAG...."
              }
              value={whatsappSettings.access_token || ""}
              onChange={(e) => setWhatsappSettings({ ...whatsappSettings, access_token: e.target.value })}
            />
            <Input
              label="Verified Sender Phone Number"
              placeholder="+91 98765 43210"
              value={whatsappSettings.verified_number || ""}
              onChange={(e) => setWhatsappSettings({ ...whatsappSettings, verified_number: e.target.value })}
            />
          </div>

          <div className="border-t border-slate-100 pt-5">
            <h4 className="font-bold text-slate-800 text-sm mb-3">Automated Trigger Events</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-700">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={whatsappSettings.send_present_alert}
                  onChange={(e) => setWhatsappSettings({ ...whatsappSettings, send_present_alert: e.target.checked })}
                  className="rounded border-slate-300 text-[#16466f]"
                />
                <span>Send WhatsApp message on <b>PRESENT</b> attendance</span>
              </label>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={whatsappSettings.send_absent_alert}
                  onChange={(e) => setWhatsappSettings({ ...whatsappSettings, send_absent_alert: e.target.checked })}
                  className="rounded border-slate-300 text-[#16466f]"
                />
                <span>Send WhatsApp alert on <b>ABSENT</b> attendance</span>
              </label>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={whatsappSettings.send_late_alert}
                  onChange={(e) => setWhatsappSettings({ ...whatsappSettings, send_late_alert: e.target.checked })}
                  className="rounded border-slate-300 text-[#16466f]"
                />
                <span>Send WhatsApp alert on <b>LATE</b> arrival</span>
              </label>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={whatsappSettings.send_fee_receipt_alert}
                  onChange={(e) => setWhatsappSettings({ ...whatsappSettings, send_fee_receipt_alert: e.target.checked })}
                  className="rounded border-slate-300 text-[#16466f]"
                />
                <span>Send receipt confirmation on fee payment</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-100">
            <Button
              type="submit"
              variant="primary"
              isLoading={isSaving}
              icon={<Save size={16} />}
            >
              Save WhatsApp Settings
            </Button>
          </div>
        </form>
      )}

      {/* TAB 2: Institute Onboarding & School Master List */}
      {isManagement && activeTab === "setup" && (
        <div className="space-y-6">
          <InstituteOnboardingWizard mode="settings" canManage={role === "admin"} />
          <SchoolMasterTab />
        </div>
      )}

      {/* TAB 4: User Accounts & Logins (Admin, Owner, Super Admin) */}
      {isManagement && activeTab === "users" && (
        <UserManagementTab />
      )}

      {/* TAB 5: Owner Activity & Audit Log (Owner, Admin, Super Admin) */}
      {isManagement && activeTab === "activity" && (
        <OwnerActivityLogTab />
      )}

      {/* TAB 6: Backup, Crisis Recovery & Clean Handover (Owner Only) */}
      {role === "admin" && isManagement && activeTab === "backup" && (
        <BackupAndRecoveryTab />
      )}
    </div>
  );
};
