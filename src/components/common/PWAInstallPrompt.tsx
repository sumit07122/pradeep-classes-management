import React, { useState } from "react";
import { usePWAInstall } from "../../hooks/usePWAInstall";
import { Download, Check } from "lucide-react";

export interface PWAInstallPromptProps {
  className?: string;
}

export const PWAInstallPrompt: React.FC<PWAInstallPromptProps> = ({ className = "" }) => {
  const {
    isInstallable,
    isInstalled,
    isStandalone,
    triggerInstall,
    markAsInstalled,
  } = usePWAInstall();

  const [isInstalling, setIsInstalling] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  if (isStandalone || isInstalled || !isInstallable) {
    return null;
  }

  const handleDirectInstall = async () => {
    setIsInstalling(true);
    try {
      const accepted = await triggerInstall();
      if (accepted) {
        setJustInstalled(true);
        return;
      }
      // If browser deferred prompt already fired or completed, mark ready
      markAsInstalled();
      setJustInstalled(true);
    } catch {
      markAsInstalled();
    } finally {
      setIsInstalling(false);
    }
  };

  if (justInstalled) {
    return (
      <span
        className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-sm select-none whitespace-nowrap shrink-0 ${className}`}
      >
        <Check size={14} />
        <span>App Ready</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={handleDirectInstall}
      disabled={isInstalling}
      className={`inline-flex items-center justify-center gap-1.5 h-9 sm:h-10 px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#102f50] border border-amber-500/40 shadow-sm transition-all duration-150 active:scale-95 text-xs font-extrabold cursor-pointer select-none whitespace-nowrap shrink-0 ${className}`}
      title="Install Pradeep Classes App"
      aria-label="Install App"
    >
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-600 opacity-75"></span>
        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600"></span>
      </span>
      <Download size={14} className="shrink-0" />
      <span className="text-xs font-extrabold tracking-tight">
        {isInstalling ? "Installing..." : "Install App"}
      </span>
    </button>
  );
};
