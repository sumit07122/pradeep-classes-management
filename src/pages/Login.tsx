import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { Input, Button, AlertNotice, Modal, ThemeToggle } from "../components/common";
import { PWAInstallPrompt } from "../components/common/PWAInstallPrompt";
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
import { SeoHead } from "../components/common/SeoHead";
import { resolveWorkspacePath } from "../utils/financeHelpers";
import { rateLimiter } from "../utils/rateLimiter";
import { sanitizeText } from "../utils/sanitize";
import { VALID_APP_ROLES } from "../services/authService";
import {
  getRememberedLogin,
  saveRememberedLogin,
  clearRememberedLogin,
} from "../utils/rememberedCredentials";

const LOGIN_RATE_LIMIT_KEY = "auth_signin";

export const Login: React.FC = () => {
  const initialRemembered = getRememberedLogin();
  const [identifier, setIdentifier] = useState(initialRemembered.identifier);
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState<boolean>(initialRemembered.rememberMe);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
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
      : state?.from?.pathname || "";

  const handleReturnToWorkspace = () => {
    navigate(resolveWorkspacePath(currentRole), { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanInput = sanitizeText(identifier, 120);
    if (!cleanInput || !password.trim()) {
      setFormError("Please enter both your login ID and password.");
      return;
    }

    const currentStatus = rateLimiter.getStatus(LOGIN_RATE_LIMIT_KEY, 5, 60_000);
    if (!currentStatus.allowed) {
      setLockoutSeconds(currentStatus.retryAfterSeconds);
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    clearError();

    let result: Awaited<ReturnType<typeof signIn>>;
    try {
      // Server-side identifier resolution & rate limiting via auth-login Edge Function
      result = await signIn(cleanInput, password);
    } finally {
      setIsSubmitting(false);
    }

    if (result.success) {
      if (rememberMe) {
        saveRememberedLogin(cleanInput);
      } else {
        clearRememberedLogin();
      }
      rateLimiter.reset(LOGIN_RATE_LIMIT_KEY);
      setLockoutSeconds(0);

      // Fail closed if backend returned an unrecognized or missing role
      const resolvedRole = result.role || result.user?.role;
      if (!resolvedRole || !VALID_APP_ROLES.has(resolvedRole)) {
        navigate("/unauthorized", { replace: true });
        return;
      }

      const destination = resolveWorkspacePath(resolvedRole, from);
      navigate(destination, { replace: true });
    } else {
      const serverLock =
        typeof result.retryAfterSeconds === "number" && result.retryAfterSeconds > 0
          ? result.retryAfterSeconds
          : 0;
      const consumed = rateLimiter.consume(LOGIN_RATE_LIMIT_KEY, {
        maxAttempts: 5,
        windowMs: 60_000,
        lockoutMs: 60_000,
      });
      const lockSecs = Math.max(serverLock, consumed.retryAfterSeconds);
      if (lockSecs > 0) {
        setLockoutSeconds(lockSecs);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7fb] dark:bg-[#0b1220] text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200">
      <SeoHead
        title="Portal Login | Pradeep Classes"
        description="Sign in to Pradeep Classes Management Portal for students, faculty, finance, and administration."
        robots="noindex, nofollow"
      />

      {/* Top Navigation Bar */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4 flex items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 sm:gap-2 h-10 px-3 sm:px-3.5 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 shadow-sm text-xs sm:text-sm font-bold text-[#102f50] hover:bg-slate-50 hover:border-slate-300 dark:text-slate-200 dark:hover:bg-slate-800 transition active:scale-95 whitespace-nowrap shrink-0"
        >
          <ArrowLeft size={15} />
          <span className="sm:hidden">Website</span>
          <span className="hidden sm:inline">Back to Website</span>
        </Link>

        <div className="flex items-center gap-2">
          <PWAInstallPrompt />
          <a
            href="tel:+918126180408"
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 shadow-sm text-xs font-semibold text-slate-700 hover:text-[#102f50] hover:bg-slate-50 dark:text-slate-300 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition active:scale-95"
          >
            <Phone size={14} className="text-[#16466f] dark:text-amber-300" />
            <span className="sm:hidden">Help</span>
            <span className="hidden sm:inline">Helpdesk: +91 81261 80408</span>
          </a>
          <ThemeToggle className="w-10 h-10 rounded-xl" />
        </div>
      </header>

      {/* Main Calm Split-Screen Sign-In */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-6 sm:py-10">
        <div className="w-full max-w-5xl bg-white dark:bg-[#111c2e] rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-xl shadow-[#102f50]/5 dark:shadow-black/30 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Institutional Context Panel (Left) */}
          <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-[#102f50] dark:bg-[#0f1d33] text-white p-8 xl:p-10 border-r border-white/10">
            <div className="space-y-7">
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
                    Academic &amp; Finance Management
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <h1 className="text-2xl font-extrabold font-['Manrope'] leading-snug tracking-tight text-white">
                  Unified workspace sign-in
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Students, faculty members, finance officers, and campus administrators sign in from one verified portal.
                </p>
              </div>

              <div className="space-y-3.5 pt-5 border-t border-white/15 text-xs sm:text-sm">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Accepted Login Formats
                </div>
                <div className="flex items-start gap-2.5 text-slate-200">
                  <CheckCircle2 size={16} className="text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Students:</strong> Admission ID or registered mobile number
                  </span>
                </div>
                <div className="flex items-start gap-2.5 text-slate-200">
                  <CheckCircle2 size={16} className="text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Faculty:</strong> Assigned username or official email
                  </span>
                </div>
                <div className="flex items-start gap-2.5 text-slate-200">
                  <CheckCircle2 size={16} className="text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Finance &amp; Admin:</strong> Official institute email
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-white/15 space-y-2 text-xs text-slate-300">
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

          {/* Sign-In Form Column (Right / Mobile Full) */}
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center">
            <div className="w-full max-w-md mx-auto">
              {/* Compact Mobile Brand Header */}
              <div className="flex items-center gap-3 mb-6 lg:hidden">
                <img
                  src="/logo.webp"
                  alt="Pradeep Classes"
                  width={44}
                  height={44}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 object-contain bg-white rounded-xl p-1 border border-slate-200 dark:border-slate-700"
                />
                <div>
                  <h1 className="text-lg font-extrabold text-[#102f50] dark:text-slate-100 font-['Manrope'] tracking-tight leading-tight">
                    Pradeep Classes
                  </h1>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Institute Management Portal
                  </p>
                </div>
              </div>

              <div className="mb-6">
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope'] tracking-tight">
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

              {(formError || authError) && (
                <AlertNotice
                  type="error"
                  message={formError || authError || ""}
                  onDismiss={() => {
                    setFormError(null);
                    clearError();
                  }}
                  className="mb-5"
                />
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <Input
                  label="Username, Admission ID, or Email"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="Admission ID, username, or email"
                  icon={<User size={16} />}
                />

                <Input
                  label="Password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (formError) setFormError(null);
                  }}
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
                    <span>Remember login ID</span>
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

              <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
                © {new Date().getFullYear()} Pradeep Classes · Sonkh Road Campus, Mathura
              </div>
            </div>
          </div>
        </div>
      </main>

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
                Use the credentials printed on your official admission/joining slip, then update your password immediately inside <b>Settings &amp; Profile</b>.
              </p>
            </div>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2">
            <p className="font-bold text-slate-800 dark:text-slate-100">Need your password reset or changed?</p>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              For account security, student and faculty credentials are reset directly by the Institute Administration. Please reach out to reception:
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
