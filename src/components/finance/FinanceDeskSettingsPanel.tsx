import React from "react";
import { Link } from "react-router-dom";
import {
  Sliders,
  Layers,
  FileSpreadsheet,
  KeyRound,
  CheckCircle2,
} from "lucide-react";
import { Button } from "../common";
import type { FinanceDeskSettings } from "../../utils/roleCapabilities";

interface FinanceDeskSettingsPanelProps {
  financePrefs: FinanceDeskSettings;
  onChange: React.Dispatch<React.SetStateAction<FinanceDeskSettings>>;
  onSave: (e: React.FormEvent) => void;
  onOpenFeeStructures: () => void;
  onExportStatement: () => void;
}

export const FinanceDeskSettingsPanel: React.FC<FinanceDeskSettingsPanelProps> = ({
  financePrefs,
  onChange,
  onSave,
  onOpenFeeStructures,
  onExportStatement,
}) => {
  return (
    <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Sliders size={16} className="text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 font-['Manrope']">
              Finance Officer Settings, Billing Rules &amp; Counter Configuration
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure receipt numbering, counter UPI handle, opening cash drawer float, late fee rules, and course fee templates.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={onOpenFeeStructures}
            className="px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/50 text-xs font-bold text-[#16466f] dark:text-blue-300 hover:bg-blue-100/70 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Layers size={13} />
            <span>Course Fee Templates</span>
          </button>
          <button
            type="button"
            onClick={onExportStatement}
            className="px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/50 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet size={13} />
            <span>Export P&amp;L CSV</span>
          </button>
          <Link
            to="/settings"
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <KeyRound size={13} />
            <span>Profile &amp; Password</span>
          </Link>
        </div>
      </div>

      <form onSubmit={onSave} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
            <label
              htmlFor="finance-receipt-prefix"
              className="block text-[11px] font-bold text-slate-700 dark:text-slate-200"
            >
              Official Receipt Prefix
            </label>
            <input
              id="finance-receipt-prefix"
              type="text"
              value={financePrefs.receiptPrefix}
              onChange={(e) => onChange((p) => ({ ...p, receiptPrefix: e.target.value }))}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-mono font-bold text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
            <label
              htmlFor="finance-payment-mode"
              className="block text-[11px] font-bold text-slate-700 dark:text-slate-200"
            >
              Default Payment Mode
            </label>
            <select
              id="finance-payment-mode"
              value={financePrefs.defaultPaymentMode}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  defaultPaymentMode: e.target.value as "cash" | "upi" | "bank_transfer",
                }))
              }
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold text-slate-900 dark:text-slate-100"
            >
              <option value="upi">UPI QR / Instant</option>
              <option value="cash">Physical Cash Counter</option>
              <option value="bank_transfer">NEFT / IMPS Bank</option>
            </select>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
            <label
              htmlFor="finance-upi-id"
              className="block text-[11px] font-bold text-slate-700 dark:text-slate-200"
            >
              Official Campus UPI ID
            </label>
            <input
              id="finance-upi-id"
              type="text"
              value={financePrefs.instituteUpiId}
              onChange={(e) => onChange((p) => ({ ...p, instituteUpiId: e.target.value }))}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-mono font-bold text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
            <label
              htmlFor="finance-opening-float"
              className="block text-[11px] font-bold text-slate-700 dark:text-slate-200"
            >
              Opening Cash Float (₹)
            </label>
            <input
              id="finance-opening-float"
              type="number"
              min={0}
              value={financePrefs.cashDrawerOpeningBalance}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  cashDrawerOpeningBalance: Number(e.target.value) || 0,
                }))
              }
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
            <label
              htmlFor="finance-late-fee"
              className="block text-[11px] font-bold text-slate-700 dark:text-slate-200"
            >
              Overdue Late Fine (₹/Day)
            </label>
            <input
              id="finance-late-fee"
              type="number"
              min={0}
              value={financePrefs.lateFeePerDay}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  lateFeePerDay: Number(e.target.value) || 0,
                }))
              }
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={financePrefs.autoReceiptWhatsApp}
              onChange={(e) =>
                onChange((p) => ({ ...p, autoReceiptWhatsApp: e.target.checked }))
              }
              className="rounded border-slate-300 text-[#16466f]"
            />
            <span>Auto-prompt WhatsApp digital receipt dispatch after collecting fees</span>
          </label>

          <Button type="submit" variant="primary" size="sm" icon={<CheckCircle2 size={14} />}>
            Save Finance Settings
          </Button>
        </div>
      </form>
    </div>
  );
};
