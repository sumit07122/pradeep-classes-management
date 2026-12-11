import React from "react";
import { AlertTriangle, RefreshCw, Home, RotateCcw } from "lucide-react";
import { recordMonitoredError } from "../../utils/errorMonitoring";

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorId?: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[ErrorBoundary]", error, info.componentStack);
    const event = recordMonitoredError(error, {
      source: "error_boundary",
      severity: "fatal",
      componentStack: info.componentStack || undefined,
    });
    this.setState({ errorId: event.fingerprint });
  }

  handleRecoverView = () => {
    this.setState({ hasError: false, errorMessage: "", errorId: undefined });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f5f7fb] dark:bg-[#0b1320] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <AlertTriangle size={24} />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-[#102f50] dark:text-slate-100">
                Something went wrong
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                {this.state.errorMessage}
              </p>
              {this.state.errorId && (
                <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500 mt-1.5">
                  Reference: {this.state.errorId}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={this.handleRecoverView}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                <RotateCcw size={14} />
                Try Recovering View
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#102f50] hover:bg-[#16466f] text-white text-xs font-bold cursor-pointer"
              >
                <RefreshCw size={14} />
                Reload Page
              </button>
              <button
                type="button"
                onClick={() => {
                  window.location.href = "/";
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                <Home size={14} />
                Home
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
