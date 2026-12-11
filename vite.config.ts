import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { createApiMiddlewarePlugin } from "./server/apiMiddleware";

const securityHeaders = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-XSS-Protection": "1; mode=block",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
  plugins: [react(), createApiMiddlewarePlugin(env)],
  esbuild:
    mode === "production"
      ? {
          drop: ["debugger"],
          pure: ["console.log", "console.debug", "console.info", "console.warn"],
        }
      : undefined,
  build: {
    target: "es2020",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-router-dom"],
          "supabase-vendor": ["@supabase/supabase-js"],
          "icons-vendor": ["lucide-react"],
        },
      },
    },
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
    headers: securityHeaders,
  },
  preview: {
    host: "0.0.0.0",
    port: 3000,
    headers: securityHeaders,
  },
  };
});
