import React, { useEffect, useState } from "react";
import { WifiOff, Wifi } from "lucide-react";

export const NetworkStatusBanner: React.FC = () => {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      setJustReconnected(false);
    };
    const handleOnline = () => {
      setIsOnline(true);
      setJustReconnected(true);
      window.setTimeout(() => setJustReconnected(false), 3500);
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (isOnline && !justReconnected) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full shadow-lg border text-xs font-bold flex items-center gap-2 transition-all ${
        isOnline
          ? "bg-emerald-600 text-white border-emerald-500"
          : "bg-slate-900 text-amber-200 border-slate-700"
      }`}
    >
      {isOnline ? (
        <>
          <Wifi size={14} />
          <span>Internet connection restored</span>
        </>
      ) : (
        <>
          <WifiOff size={14} />
          <span>Offline mode — please reconnect to save or sync records</span>
        </>
      )}
    </div>
  );
};
