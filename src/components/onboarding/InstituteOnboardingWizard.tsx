import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  Circle,
  ChevronRight,
  RefreshCw,
  Rocket,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button, Badge } from "../common";
import { onboardingService, type OnboardingState } from "../../services/onboardingService";

interface InstituteOnboardingWizardProps {
  mode: "dashboard" | "settings";
  canManage?: boolean;
}

export const InstituteOnboardingWizard: React.FC<InstituteOnboardingWizardProps> = ({
  mode,
  canManage = true,
}) => {
  const navigate = useNavigate();
  const [state, setState] = useState<OnboardingState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(mode === "settings");
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const loadState = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const next = await onboardingService.getOnboardingState();
      setState(next);
    } catch (err: any) {
      setMessage({
        type: "error",
        text: err?.message || "Unable to verify live setup status right now.",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadState();
  }, []);

  if (loading) {
    if (mode === "dashboard") return null;
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-5 text-xs text-slate-500">
        Checking live database setup status...
      </div>
    );
  }

  if (!state) return null;

  // On the main dashboard, automatically hide once onboarding is persisted complete in DB
  if (mode === "dashboard" && state.isCompleted) {
    return null;
  }

  const { evaluation } = state;
  const requiredSteps = evaluation.steps.filter((s) => s.required);
  const optionalSteps = evaluation.steps.filter((s) => !s.required);

  const handleComplete = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const res = await onboardingService.completeOnboarding();
      if (!res.success) {
        setMessage({ type: "error", text: res.error || "Could not complete onboarding." });
        return;
      }
      setMessage({
        type: "success",
        text: "Institute setup marked complete in database. Onboarding checklist is now hidden from the main dashboard.",
      });
      await loadState();
    } finally {
      setSaving(false);
    }
  };

  const handleReopen = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const res = await onboardingService.reopenOnboarding();
      if (!res.success) {
        setMessage({ type: "error", text: res.error || "Could not reopen onboarding." });
        return;
      }
      setMessage({
        type: "success",
        text: "Onboarding checklist reopened on the dashboard.",
      });
      await loadState();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-blue-200/80 dark:border-slate-700 p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Rocket size={16} className="text-[#16466f] dark:text-blue-400" />
            <h3 className="text-sm sm:text-base font-extrabold text-[#102f50] dark:text-white">
              Institute Setup &amp; Guided Onboarding
            </h3>
            {state.isCompleted ? (
              <Badge variant="success" size="sm">
                Completed
              </Badge>
            ) : (
              <Badge variant={evaluation.allRequiredComplete ? "blue" : "amber"} size="sm">
                Required: {evaluation.requiredCompleted}/{evaluation.requiredTotal}
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Progress is calculated directly from real database records — never from opening pages.
            {state.completedAt && (
              <span>
                {" "}
                Completed on {new Date(state.completedAt).toLocaleDateString("en-IN")}.
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadState}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw size={12} />
            Verify DB
          </button>
          {mode === "dashboard" && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-[#102f50] dark:text-blue-300 inline-flex items-center gap-1 cursor-pointer"
            >
              {expanded ? (
                <>
                  Hide Steps <ChevronUp size={13} />
                </>
              ) : (
                <>
                  View {evaluation.steps.length} Steps <ChevronDown size={13} />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300">
          <span>
            Overall Readiness ({evaluation.requiredCompleted + evaluation.optionalCompleted}/
            {evaluation.steps.length} verified)
          </span>
          <span>{evaluation.progressPercent}%</span>
        </div>
        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#16466f] to-emerald-500 transition-all duration-500"
            style={{ width: `${evaluation.progressPercent}%` }}
          />
        </div>
      </div>

      {message && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold border ${
            message.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          {message.text}
        </div>
      )}

      {expanded && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          {/* Required Steps */}
          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Mandatory Setup ({evaluation.requiredCompleted}/{evaluation.requiredTotal})
            </div>
            <div className="space-y-2">
              {requiredSteps.map((step) => (
                <div
                  key={step.id}
                  className={`p-3 rounded-xl border flex items-start justify-between gap-2.5 ${
                    step.completed
                      ? "bg-emerald-50/40 border-emerald-200/80 dark:bg-emerald-950/20 dark:border-emerald-900"
                      : "bg-slate-50/70 border-slate-200 dark:bg-slate-900/50 dark:border-slate-800"
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    {step.completed ? (
                      <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <Circle size={16} className="text-amber-500 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {step.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {step.detail}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(step.actionPath)}
                    className="shrink-0 text-[11px] font-bold text-[#16466f] dark:text-blue-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    {step.actionLabel}
                    <ChevronRight size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Optional Steps */}
          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Recommended &amp; Optional ({evaluation.optionalCompleted}/{evaluation.optionalTotal})
            </div>
            <div className="space-y-2">
              {optionalSteps.map((step) => (
                <div
                  key={step.id}
                  className={`p-3 rounded-xl border flex items-start justify-between gap-2.5 ${
                    step.completed
                      ? "bg-blue-50/40 border-blue-200/70 dark:bg-blue-950/20 dark:border-blue-900"
                      : "bg-white border-slate-200 dark:bg-slate-900/40 dark:border-slate-800"
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    {step.completed ? (
                      <CheckCircle2 size={16} className="text-blue-600 shrink-0 mt-0.5" />
                    ) : (
                      <Circle size={16} className="text-slate-300 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {step.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {step.detail}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(step.actionPath)}
                    className="shrink-0 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-[#16466f] inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    {step.actionLabel}
                    <ChevronRight size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Footer Actions */}
      {canManage && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <span className="text-[11px] text-slate-500">
            {evaluation.allRequiredComplete
              ? "All required setup steps are verified in the database."
              : `Complete ${
                  evaluation.requiredTotal - evaluation.requiredCompleted
                } remaining required item(s) to finish onboarding.`}
          </span>

          <div className="flex items-center gap-2">
            {state.isCompleted ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<RotateCcw size={13} />}
                isLoading={saving}
                onClick={handleReopen}
              >
                Reopen Setup on Dashboard
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="sm"
                isLoading={saving}
                disabled={!evaluation.allRequiredComplete}
                onClick={handleComplete}
              >
                Complete Setup &amp; Go to Dashboard
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
