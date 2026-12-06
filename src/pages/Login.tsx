import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { Input, Button, AlertNotice, Modal, ThemeToggle } from "../components/common";
import {
  User,
  Lock,
  ShieldCheck,
  Eye,
  EyeOff,
  Info,
  Phone,
  Building2,
  ArrowLeft,
  CheckCircle2,
  MapPin,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { AnimatedLoginMascot } from "../components/auth/AnimatedLoginMascot";
import { SeoHead } from "../components/common/SeoHead";
import { resolveWorkspacePath } from "../utils/financeHelpers";
import { rateLimiter } from "../utils/rateLimiter";
import { sanitizeText } from "../utils/sanitize";
import {
  getRememberedLogin,
  saveRememberedLogin,
  clearRememberedLogin,
} from "../utils/rememberedCredentials";

const LOGIN_RATE_LIMIT_KEY = "auth_signin";

export const Login: React.FC = () => {
  const initialRemembered = getRememberedLogin();
  const [email, setEmail] = useState(initialRemembered.identifier);
  const [password, setPassword] = useState(initialRemembered.password);
  const [rememberMe, setRememberMe] = useState<boolean>(initialRemembered.rememberMe);
  const [showPassword, setShowPassword] = useState(false);
  const [isEmailFocused, setIsEmailFocused] = useState(false);
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(() => {
    return rateLimiter.getStatus(LOGIN_RATE_LIMIT_KEY, 5, 60_000).retryAfterSeconds;
  });
  const { signIn, authError, clearError } = useAuth();

  React.useEffect(() => {
    const tick = () => {
      const status = rateLimiter.getStatus(LOGIN_RATE_LIMIT_KEY, 5, 60_000);
      setLockoutSeconds(status.retryAfterSeconds);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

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
    navigate(resolveWorkspacePath(currentRole), { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanInput = sanitizeText(email, 120);
    if (!cleanInput || !password.trim()) return;

    const currentStatus = rateLimiter.getStatus(LOGIN_RATE_LIMIT_KEY, 5, 60_000);
    if (!currentStatus.allowed) {
      setLockoutSeconds(currentStatus.retryAfterSeconds);
      return;
    }

    setIsSubmitting(true);
    clearError();

    let authIdentifier = cleanInput;
    if (!authIdentifier.includes("@")) {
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

      if (!authIdentifier.includes("@")) {
        const lower = authIdentifier.toLowerCase();
        if (lower.startsWith("pc") || /^[0-9]+$/.test(lower)) {
          const digits = lower.replace(/[^0-9]/g, "");
          const padded = digits ? digits.padStart(4, "0") : "0001";
          authIdentifier = `pc-2025-${padded}@student.pradeepclasses.in`;
        } else if (["finance", "accountant", "accounts", "cashier"].includes(lower)) {
          authIdentifier = "finance@pradeepclasses.in";
        } else if (["admin", "owner", "administrator"].includes(lower)) {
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
      if (rememberMe) {
        saveRememberedLogin(cleanInput, password);
      } else {
        clearRememberedLogin();
      }
      rateLimiter.reset(LOGIN_RATE_LIMIT_KEY);
      setLockoutSeconds(0);
      const userRole =
        (result as any).role ||
        (authIdentifier.toLowerCase().includes("student")
          ? "student"
          : authIdentifier.toLowerCase().includes("finance")
          ? "accountant"
          : "admin");
      const destination = resolveWorkspacePath(userRole, from);
      navigate(destination, { replace: true });
    } else {
      const consumed = rateLimiter.consume(LOGIN_RATE_LIMIT_KEY, {
        maxAttempts: 5,
        windowMs: 60_000,
        lockoutMs: 30_000,
      });
      if (consumed.retryAfterSeconds > 0) {
        setLockoutSeconds(consumed.retryAfterSeconds);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#f0f4f9] dark:bg-[#0b1220] text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200">
      <SeoHead
        title="Portal Login | Pradeep Classes"
        description="Sign in to Pradeep Classes Management Portal for students, faculty, finance, and administration."
        robots="noindex, nofollow"
      />

      {/* Minimal Top Back Link */}
      <div className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5 flex items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 sm:gap-2 min-h-[44px] px-1 text-xs sm:text-sm font-bold text-[#102f50] hover:text-[#16466f] dark:text-slate-200 dark:hover:text-blue-300 transition"
        >
          <ArrowLeft size={16} />
          <span>Back to Website</span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          <a
            href="tel:+918126180408"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 sm:px-0 rounded-xl bg-white/80 dark:bg-slate-800/80 sm:bg-transparent sm:dark:bg-transparent border border-slate-200/80 dark:border-slate-700 sm:border-0 text-xs font-semibold text-slate-700 hover:text-[#102f50] dark:text-slate-300 dark:hover:text-slate-100 transition"
          >
            <Phone size={14} />
            <span className="sm:hidden">Help</span>
            <span className="hidden sm:inline">Helpdesk: +91 81261 80408</span>
          </a>
          <ThemeToggle className="w-10 h-10" />
        </div>
      </div>

      {/* Main Responsive Split Container */}
      <div className="flex-1 flex items-center justify-center px-4 sm:px-6 py-4 sm:py-8 lg:py-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Desktop Institutional Panel (Left) */}
          <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-[#102f50] dark:bg-[#0f1d33] dark:border dark:border-slate-800 text-white rounded-3xl p-8 min-h-[540px] shadow-sm">
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <img
                  src="/logo.webp"
                  alt="Pradeep Classes"
                  width={44}
                  height={44}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl bg-white p-1 object-contain"
                />
                <div>
                  <div className="font-extrabold text-lg font-['Manrope'] leading-tight">
                    Pradeep Classes
                  </div>
                  <div className="text-xs text-slate-300">
                    Unified Academic &amp; Finance Portal
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 pt-2">
                <h1 className="text-2xl font-extrabold font-['Manrope'] leading-snug text-white">
                  One secure sign-in for every campus role
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Students, parents, teachers, accountants, and administrators are automatically routed to their dedicated workspace.
                </p>
              </div>

              <div className="space-y-3 pt-2 border-t border-white/15 text-xs sm:text-sm">
                <div className="text-xs font-bold text-amber-300">
                  Accepted Login Formats
                </div>
                <div className="flex items-start gap-2.5 text-slate-200">
                  <CheckCircle2 size={16} className="text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Students &amp; Parents:</strong> Admission ID (e.g.{" "}
                    <span className="font-mono text-amber-200">PC-2025-0001</span>) or registered mobile
                  </span>
                </div>
                <div className="flex items-start gap-2.5 text-slate-200">
                  <CheckCircle2 size={16} className="text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Faculty:</strong> Faculty username or email address
                  </span>
                </div>
                <div className="flex items-start gap-2.5 text-slate-200">
                  <CheckCircle2 size={16} className="text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Administration &amp; Finance:</strong> Official staff email
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-white/15 space-y-1.5 text-xs text-slate-300">
              <div className="flex items-start gap-2">
                <MapPin size={14} className="text-amber-300 shrink-0 mt-0.5" />
                <span>Narsi Vihar, Transport Nagar, Sonkh Road, Mathura</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone size={14} className="text-amber-300 shrink-0" />
                <span>+91 81261 80408 · Mon–Sat, 4:00 PM – 8:00 PM</span>
              </div>
            </div>
          </aside>

          {/* Login Form Column (Right / Full on Mobile) */}
          <div className="lg:col-span-7 w-full max-w-md mx-auto">
            {/* Compact Mobile Brand Header */}
            <div className="text-center mb-3 lg:hidden">
              <img
                src="/logo.webp"
                alt="Pradeep Classes"
                width={56}
                height={56}
                referrerPolicy="no-referrer"
                className="w-14 h-14 object-contain mx-auto mb-2 bg-white rounded-2xl p-1 shadow-sm border border-slate-200 dark:border-slate-700"
              />
              <h1 className="text-xl font-extrabold text-[#102f50] dark:text-slate-100 font-['Manrope'] tracking-tight">
                Pradeep Classes
              </h1>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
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

            {/* Crisp Sign-In Card */}
            <div className="bg-white dark:bg-[#111c2e] rounded-2xl p-6 sm:p-8 border border-slate-200/90 dark:border-slate-800 shadow-lg shadow-slate-200/60 dark:shadow-slate-950/60 relative z-20">
              <div className="mb-6">
                <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope'] tracking-tight">
                  Sign in to your account
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Enter your Admission ID, username, or official email.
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
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onFocus={() => setIsEmailFocused(true)}
                  onBlur={() => setIsEmailFocused(false)}
                  placeholder="e.g. PC001, Avinash Sir, or email"
                  icon={<User size={16} />}
                />

                <Input
                  label="Password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onFocus={() => setIsPasswordFocused(true)}
                  onBlur={() => setIsPasswordFocused(false)}
                  placeholder="Enter your password"
                  icon={<Lock size={16} />}
                  rightElement={
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="min-w-[40px] min-h-[40px] rounded-xl text-slate-400 hover:text-[#16466f] dark:hover:text-blue-400 flex items-center justify-center transition"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      title={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  }
                />

                <div className="flex items-center justify-between text-xs sm:text-sm pt-0.5 gap-2">
                  <label className="flex items-center gap-2.5 min-h-[44px] cursor-pointer text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100 transition select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setRememberMe(checked);
                        if (!checked) {
                          clearRememberedLogin();
                        }
                      }}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 dark:bg-slate-800 text-[#16466f] focus:ring-[#16466f] cursor-pointer"
                    />
                    <span>Remember ID &amp; password</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(true)}
                    className="min-h-[44px] px-1 text-[#16466f] dark:text-blue-400 font-bold hover:underline bg-transparent border-0 cursor-pointer whitespace-nowrap"
                  >
                    Forgot password?
                  </button>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="w-full mt-1"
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

            <div className="text-center mt-5 text-xs text-slate-500 dark:text-slate-400">
              © {new Date().getFullYear()} Pradeep Classes · Sonkh Road Campus, Mathura
            </div>
          </div>
        </div>
      </div>

      {/* Forgot Password Assistance Modal */}
      <Modal
        isOpen={showForgotModal}
        onClose={() => setShowForgotModal(false)}
        title="Account Login & Password Help"
        subtitle="INSTITUTE CREDENTIALS DESK"
        maxWidth="sm"
      >
        <div className="space-y-4 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
          <div className="p-3.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl text-blue-900 dark:text-blue-100 flex items-start gap-2.5">
            <Info size={18} className="text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <strong>First-Time Login &amp; Security Notice:</strong>
              <p className="leading-relaxed">
                Use the temporary credentials printed on your official admission/joining slip, then update your password immediately inside <b>Settings &amp; Profile</b>.
              </p>
            </div>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2">
            <p className="font-bold text-slate-800 dark:text-slate-100">Need your password reset or changed?</p>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              For account security, student and teacher credentials are reset directly by the Institute Administration. Please reach out to reception:
            </p>
            <div className="space-y-2 pt-1 font-semibold text-slate-800 dark:text-slate-100">
              <div className="flex items-center gap-2">
                <Phone size={15} className="text-[#16466f] dark:text-blue-400" />
                <span>Call / WhatsApp: <b>+91 81261 80408</b></span>
              </div>
              <div className="flex items-center gap-2">
                <Building2 size={15} className="text-[#16466f] dark:text-blue-400" />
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
    </div>
  );
};
