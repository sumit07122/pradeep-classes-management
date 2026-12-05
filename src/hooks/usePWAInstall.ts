import { useState, useEffect, useCallback } from "react";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export interface UsePWAInstallReturn {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isStandalone: boolean;
  canPrompt: boolean;
  triggerInstall: () => Promise<boolean>;
  markAsInstalled: () => void;
}

const INSTALLED_STORAGE_KEY = "pc_pwa_installed";

function getStoredInstalled(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(INSTALLED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function setStoredInstalled(val: boolean): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (val) {
      localStorage.setItem(INSTALLED_STORAGE_KEY, "true");
    } else {
      localStorage.removeItem(INSTALLED_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export function usePWAInstall(): UsePWAInstallReturn {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window !== "undefined" && (window as any).__deferredPWAInstallPrompt) {
      return (window as any).__deferredPWAInstallPrompt;
    }
    return null;
  });

  // Detect standalone mode (already running installed)
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const isStandaloneDisplay = window.matchMedia?.("(display-mode: standalone)").matches ?? false;
    const isNavigatorStandalone = Boolean((window.navigator as unknown as { standalone?: boolean })?.standalone);
    const isAndroidApp = typeof document !== "undefined" && document.referrer.includes("android-app://");
    return isStandaloneDisplay || isNavigatorStandalone || isAndroidApp;
  });

  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (isStandalone) return true;
    if (typeof window !== "undefined" && (window as any).__pwaInstalled) return true;
    return getStoredInstalled();
  });

  // Detect iOS Safari
  const [isIOS] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return false;
    const ua = navigator.userAgent || "";
    const isAppleDevice = /iPad|iPhone|iPod/.test(ua);
    const isMacWithTouch = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
    return isAppleDevice || isMacWithTouch;
  });

  const markAsInstalled = useCallback(() => {
    setIsInstalled(true);
    setDeferredPrompt(null);
    setStoredInstalled(true);
    if (typeof window !== "undefined") {
      (window as any).__deferredPWAInstallPrompt = null;
      (window as any).__pwaInstalled = true;
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (isStandalone) {
      setStoredInstalled(true);
    }

    // Check Chromium getInstalledRelatedApps() API (works even in browser tabs once installed)
    const navAny = window.navigator as any;
    if (typeof navAny?.getInstalledRelatedApps === "function") {
      navAny
        .getInstalledRelatedApps()
        .then((apps: any[]) => {
          if (Array.isArray(apps) && apps.length > 0) {
            markAsInstalled();
          }
        })
        .catch(() => {});
    }

    // Check early captured prompt
    if ((window as any).__deferredPWAInstallPrompt && !deferredPrompt) {
      setDeferredPrompt((window as any).__deferredPWAInstallPrompt);
    }

    // Check display-mode media query changes
    const mediaQuery = window.matchMedia?.("(display-mode: standalone)");
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsStandalone(true);
        markAsInstalled();
      }
    };

    if (mediaQuery?.addEventListener) {
      mediaQuery.addEventListener("change", handleDisplayModeChange);
    } else if (mediaQuery?.addListener) {
      mediaQuery.addListener(handleDisplayModeChange);
    }

    // Capture Chrome/Edge/Android beforeinstallprompt event
    // Note: Browsers only fire this when the PWA is NOT currently installed
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      (window as any).__deferredPWAInstallPrompt = e;
      (window as any).__pwaInstalled = false;
      setStoredInstalled(false);
      setIsInstalled(false);
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    // Listen for successful installation
    const handleAppInstalled = () => {
      markAsInstalled();
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      if (mediaQuery?.removeEventListener) {
        mediaQuery.removeEventListener("change", handleDisplayModeChange);
      } else if (mediaQuery?.removeListener) {
        mediaQuery.removeListener(handleDisplayModeChange);
      }
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, [deferredPrompt, isStandalone, markAsInstalled]);

  const triggerInstall = useCallback(async (): Promise<boolean> => {
    const promptEvent =
      deferredPrompt ||
      (typeof window !== "undefined" ? (window as any).__deferredPWAInstallPrompt : null);
    if (!promptEvent) {
      return false;
    }

    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        markAsInstalled();
        return true;
      }
      return false;
    } catch (err) {
      console.warn("[PWA] Installation prompt failed:", err);
      return false;
    }
  }, [deferredPrompt, markAsInstalled]);

  const isInstallable = !isStandalone && !isInstalled;

  return {
    isInstallable,
    isInstalled,
    isIOS,
    isStandalone,
    canPrompt: Boolean(deferredPrompt),
    triggerInstall,
    markAsInstalled,
  };
}
