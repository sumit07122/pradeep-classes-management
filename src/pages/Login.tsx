import React, { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { Input, Button, AlertNotice, Modal } from "../components/common";
import { User, Lock, ShieldCheck, Eye, EyeOff, Info, Phone, Building2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import { AnimatedLoginMascot } from "../components/auth/AnimatedLoginMascot";
import { SeoHead } from "../components/common/SeoHead";

export const Login: React.FC = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isEmailFocused, setIsEmailFocused] = useState(false);
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(0);
  const { signIn, authError, clearError } = useAuth();

  React.useEffect(() => {
    if (!lockoutUntil) {
      setLockoutSeconds(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((lockoutUntil - Date.now()) / 1000));
      setLockoutSeconds(rem);
      if (rem === 0) setLockoutUntil(0);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutUntil]);
  const navigate = useNavigate();
  const location = useLocation();

  const state = location.state as {
    from?: { pathname?: string } | string;
    unauthorized?: boolean;
    requiredRoles?: string[];
    currentRole?: string;
  } | null;

  const isUnauthorized = Boolean(state?.unauthorized);
  const currentRole = state?.currentRole || "user";
  const requiredRoles = state?.requiredRoles || [];
  const requiredRolesText =
    requiredRoles.length > 0 ? requiredRoles.join(" or ") : "authorized";

  const from =
    typeof state?.from === "string"
      ? state.from
      : state?.from?.pathname || "/dashboard";

  const handleReturnToWorkspace = () => {
    if (currentRole === "student") {
      navigate("/portal", { replace: true });
    } else if (currentRole === "super_admin") {
      navigate("/platform", { replace: true });
    } else {
      navigate("/dashboard", { replace: true });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    if (lockoutUntil > Date.now()) return;

    setIsSubmitting(true);
    clearError();

    let authIdentifier = email.trim();
    if (!authIdentifier.includes("@")) {
      // 1. Try to resolve via universal database resolver RPC
      try {
        if (supabase) {
          const { data: resolvedEmail } = await supabase.rpc("resolve_login_identifier", {
            p_input: authIdentifier,
          });
          if (resolvedEmail && typeof resolvedEmail === "string") {
            authIdentifier = resolvedEmail;
          }
        }
      } catch {
        // Fallback to offline heuristic
      }

      // 2. Client fallback heuristic if RPC did not resolve
      if (!authIdentifier.includes("@")) {
        const lower = authIdentifier.toLowerCase();
        if (lower.startsWith("pc") || /^[0-9]+$/.test(lower)) {
          const digits = lower.replace(/[^0-9]/g, "");
          const padded = digits ? digits.padStart(4, "0") : "0001";
          authIdentifier = `pc-2025-${padded}@student.pradeepclasses.in`;
        } else if (["finance", "accountant", "accounts", "cashier"].includes(lower)) {
          authIdentifier = "finance@pradeepclasses.in";
        } else if (["admin", "owner", "superadmin", "administrator"].includes(lower)) {
          authIdentifier = "admin@pradeepclasses.in";
        } else {
          const cleanName = lower
            .replace(/(^mr\.?\s+|^dr\.?\s+|\s+sir$)/gi, "")
            .trim()
            .replace(/\s+/g, ".");
          authIdentifier = `${cleanName}.sir@faculty.pradeepclasses.in`;
        }
      }
    }

    const result = await signIn(authIdentifier, password);
    setIsSubmitting(false);

    if (result.success) {
      setFailedAttempts(0);
      setLockoutUntil(0);
      const userRole = (result as any).role || (authIdentifier.toLowerCase().includes("student") ? "student" : (authIdentifier.toLowerCase().includes("finance") ? "accountant" : "admin"));
      let destination = from;

      if (userRole === "student") {
        // Students are restricted to /portal and /settings
        destination = (from && (from.startsWith("/portal") || from.startsWith("/settings"))) ? from : "/portal";
      } else if (userRole === "accountant" || userRole === "finance_officer") {
        destination = (from && from.startsWith("/finance")) ? from : "/finance";
      } else if (userRole === "super_admin") {
        destination = (from && !from.includes("login") && from !== "/") ? from : "/platform";
      } else {
        // Owner, Admin, Teacher
        destination = (from && from !== "/" && from !== "/unauthorized" && from !== "/login") ? from : "/dashboard";
      }

      navigate(destination, { replace: true });
    } else {
      const nextFails = failedAttempts + 1;
      setFailedAttempts(nextFails);
      if (nextFails >= 5) {
        setLockoutUntil(Date.now() + 30000);
        setFailedAttempts(0);
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center bg-[#f0f4f9] px-4 py-12">
      <SeoHead
        title="Portal Login | Pradeep Classes"
        description="Sign in to Pradeep Classes Management Portal for students, faculty, finance, and administration."
        robots="noindex, nofollow"
      />
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-4">
          <img
            src="/logo.webp"
            alt="Pradeep Classes"
            width={64}
            height={64}
            className="w-16 h-16 object-contain mx-auto mb-2 bg-white rounded-2xl p-1 shadow-md border border-slate-200"
          />
          <h1 className="text-2xl font-extrabold text-[#102f50] font-['Manrope'] tracking-tight">
            Pradeep Classes
          </h1>
          <p className="text-xs uppercase tracking-widest font-bold text-slate-500 mt-0.5">
            Institute Management Portal
          </p>
        </div>

        {/* Animated Scholar Mascot Peeking Over Login Card */}
        <div className="relative -mb-3 z-10">
          <AnimatedLoginMascot
            isEmailFocused={isEmailFocused}
            isPasswordFocused={isPasswordFocused}
            showPassword={showPassword}
            hasPassword={password.length > 0}
            textLength={email.length}
          />
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl p-8 border border-slate-200/80 shadow-xl shadow-slate-200/50 relative z-20">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-slate-800">Sign in to your account</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter your username, admission ID, or email and password.
            </p>
          </div>

          {isUnauthorized && (
            <div className="mb-5 space-y-3">
              <AlertNotice
                type="warning"
                message={`Access Restricted: You are currently signed in as '${currentRole}'. That section requires ${requiredRolesText} clearance.`}
              />
              <Button
                type="button"
                variant="outline"
                size="md"
                className="w-full justify-center"
                onClick={handleReturnToWorkspace}
              >
                ← Return to Authorized Workspace
              </Button>
            </div>
          )}

          {authError && (
            <AlertNotice
              type="error"
              message={authError}
              onDismiss={clearError}
              className="mb-5"
            />
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Username, Admission ID, or Email"
              type="text"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onFocus={() => setIsEmailFocused(true)}
              onBlur={() => setIsEmailFocused(false)}
              placeholder="e.g. PC001, Avinash Sir, or admin@pradeepclasses.in"
              icon={<User size={16} />}
            />

            <Input
              label="Password"
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onFocus={() => setIsPasswordFocused(true)}
              onBlur={() => setIsPasswordFocused(false)}
              placeholder="••••••••"
              icon={<Lock size={16} />}
              rightElement={
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="p-1 rounded text-slate-400 hover:text-[#16466f] transition focus:outline-none"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              }
            />

            <div className="flex items-center justify-between text-xs pt-1">
              <label
                className="flex items-center gap-1.5 cursor-pointer text-slate-600 hover:text-slate-800 transition select-none"
                onMouseDown={(e) => e.preventDefault()}
              >
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(e) => setShowPassword(e.target.checked)}
                  className="rounded border-slate-300 text-[#16466f] focus:ring-[#16466f] cursor-pointer"
                />
                <span>Show password</span>
              </label>
              <button
                type="button"
                onClick={() => setShowForgotModal(true)}
                className="text-[#16466f] font-semibold hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                Forgot password?
              </button>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="w-full mt-2"
              isLoading={isSubmitting}
              disabled={lockoutSeconds > 0}
              icon={<ShieldCheck size={18} />}
            >
              {lockoutSeconds > 0
                ? `Too many attempts — wait ${lockoutSeconds}s`
                : "Sign in securely"}
            </Button>
          </form>
        </div>

        {/* Forgot Password Assistance Modal */}
        <Modal
          isOpen={showForgotModal}
          onClose={() => setShowForgotModal(false)}
          title="Account Login & Password Help"
          subtitle="INSTITUTE CREDENTIALS DESK"
          maxWidth="sm"
        >
          <div className="space-y-4 text-xs text-slate-700">
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-900 flex items-start gap-2.5">
              <Info size={18} className="text-blue-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <strong>First-Time Login &amp; Security Notice:</strong>
                <p className="leading-relaxed">
                  Use the temporary credentials printed on your official admission/joining slip, then update your password immediately inside <b>Settings &amp; Profile</b>.
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <p className="font-bold text-slate-800">Need your password reset or changed?</p>
              <p className="text-slate-600 leading-relaxed">
                For account security, student and teacher credentials are reset directly by the Institute Administration. Please reach out to reception or administration:
              </p>
              <div className="space-y-1.5 pt-1 font-semibold text-slate-800">
                <div className="flex items-center gap-2">
                  <Phone size={14} className="text-[#16466f]" />
                  <span>Call / WhatsApp: <b>+91 8126180408</b></span>
                </div>
                <div className="flex items-center gap-2">
                  <Building2 size={14} className="text-[#16466f]" />
                  <span>Desk: <b>Pradeep Classes Administrative Office</b></span>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Button variant="primary" onClick={() => setShowForgotModal(false)}>
                Understood, Close
              </Button>
            </div>
          </div>
        </Modal>

        {/* Footer */}
        <div className="text-center mt-6 text-xs text-slate-400">
          <span>© 2026 Pradeep Classes • Authorized personnel only</span>
        </div>
      </div>
    </div>
  );
};
