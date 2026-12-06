import fs from "fs";
import path from "path";
import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PWAInstallPrompt } from "../components/common/PWAInstallPrompt";
import { Topbar } from "../components/layout/Topbar";

function setGlobalNavigator(navObj: any) {
  Object.defineProperty(globalThis, "navigator", {
    value: navObj,
    configurable: true,
    writable: true,
  });
}

function setupMockWindow(navObj: any) {
  const mockListeners: Record<string, EventListenerOrEventListenerObject[]> = {};
  const mockWindow: any = {
    addEventListener: (event: string, cb: any) => {
      mockListeners[event] = mockListeners[event] || [];
      mockListeners[event].push(cb);
    },
    removeEventListener: (event: string, cb: any) => {
      mockListeners[event] = (mockListeners[event] || []).filter((l) => l !== cb);
    },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    navigator: navObj,
  };

  (globalThis as any).window = mockWindow;
  setGlobalNavigator(navObj);
  (globalThis as any).document = { referrer: "" };
  return mockWindow;
}

describe("PWA, Service Worker Security & Install Prompt", () => {
  beforeEach(() => {
    setupMockWindow({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0",
      platform: "Win32",
      standalone: false,
      maxTouchPoints: 0,
    });
  });

  it("caches static shell only and strictly bypasses Supabase/API calls in public/sw.js", () => {
    const swPath = path.resolve(process.cwd(), "public", "sw.js");
    expect(fs.existsSync(swPath)).toBe(true);

    const swContent = fs.readFileSync(swPath, "utf-8");
    expect(swContent).toContain("pradeep-classes-static-");
    expect(swContent).toContain("STATIC_SHELL");
    expect(swContent).toContain("'/index.html'");
    expect(swContent).toContain("'/manifest.json'");
    expect(swContent).toContain("'/theme-init.js'");
    expect(swContent).toContain("'/pwa-init.js'");
    expect(swContent).toContain("'/logo.png'");
    expect(swContent).toContain("'/favicon.svg'");

    // Security hardening checks: never cache private Supabase/API traffic, clear on sign-out
    expect(swContent).toContain("isSensitiveOrApiRequest");
    expect(swContent).toContain("supabase.co");
    expect(swContent).toContain("/rest/v1/");
    expect(swContent).toContain("CLEAR_USER_CACHES");
    expect(swContent).toContain("SIGN_OUT");

    // Static assets cache-first + SPA navigation fallback
    expect(swContent).toContain("isStaticAsset");
    expect(swContent).toContain("caches.match(request)");
    expect(swContent).toContain("request.mode === 'navigate'");
  });

  it("configures valid PWA manifest with navy #102f50 theme", () => {
    const manifestPath = path.resolve(process.cwd(), "public", "manifest.json");
    expect(fs.existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
    expect(manifest.short_name).toBe("Pradeep Classes");
    expect(manifest.theme_color).toBe("#102f50");
    expect(manifest.display).toBe("standalone");
    expect(Array.isArray(manifest.icons) && manifest.icons.length >= 2).toBe(true);
  });

  it("detects desktop, iOS, and standalone states in usePWAInstall", async () => {
    const { usePWAInstall } = await import("../hooks/usePWAInstall");

    let hookState: any = null;
    function TestHookComponent() {
      hookState = usePWAInstall();
      return React.createElement("div", null, hookState.isInstallable ? "installable" : "not-installable");
    }

    const initialMarkup = renderToStaticMarkup(React.createElement(TestHookComponent));
    expect(initialMarkup).toContain("installable");
    expect(hookState.isStandalone).toBe(false);
    expect(hookState.isInstalled).toBe(false);
    expect(hookState.isIOS).toBe(false);
    expect(hookState.canPrompt).toBe(false);

    setupMockWindow({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
      platform: "iPhone",
      standalone: false,
      maxTouchPoints: 5,
    });
    const iosMarkup = renderToStaticMarkup(React.createElement(TestHookComponent));
    expect(iosMarkup).toContain("installable");
    expect(hookState.isIOS).toBe(true);

    setupMockWindow({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0",
      platform: "Win32",
      standalone: true,
      maxTouchPoints: 0,
    });
    const standaloneMarkup = renderToStaticMarkup(React.createElement(TestHookComponent));
    expect(standaloneMarkup).toContain("not-installable");
    expect(hookState.isStandalone).toBe(true);
    expect(hookState.isInstallable).toBe(false);
  });

  it("renders Install App only on PWAInstallPrompt (and never in Topbar)", () => {
    const promptMarkup = renderToStaticMarkup(React.createElement(PWAInstallPrompt));
    expect(promptMarkup).toContain("Install App");
    expect(promptMarkup).toContain("animate-ping");

    const topbarMarkup = renderToStaticMarkup(
      React.createElement(Topbar, {
        onOpenMobileNav: () => {},
        pageTitle: "Dashboard",
        userRole: "admin",
        onSignOut: () => {},
      })
    );
    expect(topbarMarkup).not.toContain("Install App");
    expect(topbarMarkup).toContain("Dashboard");

    setupMockWindow({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0",
      platform: "Win32",
      standalone: true,
      maxTouchPoints: 0,
    });
    const standalonePromptMarkup = renderToStaticMarkup(React.createElement(PWAInstallPrompt));
    expect(standalonePromptMarkup).toBe("");
  });
});
