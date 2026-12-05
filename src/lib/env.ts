const meta = (typeof import.meta !== "undefined" ? (import.meta as any).env : undefined) || {};
const procEnv =
  typeof globalThis !== "undefined" && (globalThis as any).process?.env
    ? (globalThis as any).process.env
    : {};

export const env = {
  supabaseUrl: String(meta.VITE_SUPABASE_URL || procEnv.VITE_SUPABASE_URL || "").trim(),
  supabaseAnonKey: String(
    meta.VITE_SUPABASE_ANON_KEY || procEnv.VITE_SUPABASE_ANON_KEY || ""
  ).trim(),
  appUrl: String(
    meta.VITE_APP_URL ||
      procEnv.VITE_APP_URL ||
      (meta.PROD ? "https://app.pradeepclasses.in" : "http://localhost:3000")
  ).trim(),
  instituteWebsite: "https://pradeepclasses.in",
  isDev: Boolean(meta.DEV),
  isProd: Boolean(meta.PROD),
  mode: (meta.MODE as string) || procEnv.NODE_ENV || "development",
  // Strictly disabled across all builds
  enableDevRoleSwitch: false,
};

export const isSupabaseConfigured: boolean = Boolean(
  env.supabaseUrl &&
    env.supabaseAnonKey &&
    !env.supabaseUrl.includes("YOUR_PROJECT") &&
    !env.supabaseAnonKey.includes("YOUR_SUPABASE_ANON_KEY") &&
    env.supabaseUrl.startsWith("https://")
);
