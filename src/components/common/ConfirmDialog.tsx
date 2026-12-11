import React, { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";

export interface ConfirmDialogOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "primary";
}

interface PendingConfirm {
  options: ConfirmDialogOptions;
  resolve: (value: boolean) => void;
}

type ConfirmListener = (pending: PendingConfirm | null) => void;

const listeners = new Set<ConfirmListener>();
let activeConfirm: PendingConfirm | null = null;

function notify(next: PendingConfirm | null) {
  activeConfirm = next;
  listeners.forEach((fn) => fn(next));
}

/**
 * Iframe-safe, accessible replacement for window.confirm().
 * Resolves to true when the user confirms, or false when cancelled / dismissed via Escape.
 */
export function confirmAction(
  messageOrOptions: string | ConfirmDialogOptions
): Promise<boolean> {
  const options: ConfirmDialogOptions =
    typeof messageOrOptions === "string"
      ? { message: messageOrOptions }
      : messageOrOptions;

  if (typeof window === "undefined" || listeners.size === 0) {
    return Promise.resolve(false);
  }

  return new Promise<boolean>((resolve) => {
    if (activeConfirm) {
      activeConfirm.resolve(false);
    }
    notify({ options, resolve });
  });
}

export const GlobalConfirmDialogHost: React.FC = () => {
  const [pending, setPending] = useState<PendingConfirm | null>(activeConfirm);

  useEffect(() => {
    listeners.add(setPending);
    return () => {
      listeners.delete(setPending);
    };
  }, []);

  useEffect(() => {
    if (!pending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        pending.resolve(false);
        notify(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pending]);

  if (!pending) return null;

  const {
    title = "Confirm Action",
    message,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    variant = "danger",
  } = pending.options;

  const handleClose = (confirmed: boolean) => {
    pending.resolve(confirmed);
    notify(null);
  };

  const confirmBtnClass =
    variant === "danger"
      ? "bg-red-600 hover:bg-red-700 text-white"
      : variant === "warning"
        ? "bg-amber-600 hover:bg-amber-700 text-white"
        : "bg-indigo-600 hover:bg-indigo-700 text-white";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="global-confirm-title"
      aria-describedby="global-confirm-desc"
      onClick={() => handleClose(false)}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                variant === "danger"
                  ? "bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400"
                  : variant === "warning"
                    ? "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400"
                    : "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400"
              }`}
            >
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3
              id="global-confirm-title"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => handleClose(false)}
            aria-label="Close confirmation dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p
          id="global-confirm-desc"
          className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300"
        >
          {message}
        </p>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => handleClose(false)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => handleClose(true)}
            className={`rounded-xl px-4 py-2 text-sm font-semibold shadow-sm transition ${confirmBtnClass}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
