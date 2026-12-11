import React, { useEffect } from "react";
import { X } from "lucide-react";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl" | "4xl";
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = "md",
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const maxWidthClasses = {
    sm: "max-w-sm",
    md: "max-w-md",
    lg: "max-w-lg",
    xl: "max-w-xl",
    "2xl": "max-w-3xl",
    "4xl": "max-w-5xl",
  };

  return (
    <div
      className="fixed inset-0 !mt-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidthClasses[maxWidth]} bg-white dark:bg-[#111c2e] text-slate-900 dark:text-slate-100 rounded-t-3xl md:rounded-2xl shadow-2xl border-t md:border border-slate-200 dark:border-slate-800 overflow-hidden transform transition-all max-h-[92vh] md:max-h-[90vh] flex flex-col`}
      >
        <div className="md:hidden w-11 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mt-3 shrink-0" />
        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            {subtitle && (
              <span className="text-[11px] tracking-wide font-semibold text-slate-500 dark:text-slate-400 block">
                {subtitle}
              </span>
            )}
            <h3 className="text-base sm:text-lg font-extrabold text-[#102f50] dark:text-slate-100 tracking-tight mt-0.5 leading-snug font-['Manrope']">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 flex items-center justify-center transition shrink-0"
            aria-label="Close modal"
          >
            <X size={20} />
          </button>
        </div>
        <div
          className={`px-4 sm:px-6 pt-4 overflow-y-auto overscroll-contain flex-1 ${
            footer ? "pb-4 sm:py-5" : "pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:py-5"
          }`}
        >
          {children}
        </div>
        {footer && (
          <div className="px-4 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0d1626] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
