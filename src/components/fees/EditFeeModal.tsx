import React, { useState, useEffect } from "react";
import { Edit2, AlertCircle } from "lucide-react";
import { Modal, Button } from "../common";
import { feesService } from "../../services/feesService";
import type { FeeRecord } from "../../types/fees";

interface EditFeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: FeeRecord | null;
  onSuccess: () => void;
}

export const EditFeeModal: React.FC<EditFeeModalProps> = ({
  isOpen,
  onClose,
  record,
  onSuccess,
}) => {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState<number>(0);
  const [concessionAmount, setConcessionAmount] = useState<number>(0);
  const [concessionReason, setConcessionReason] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && record) {
      setTitle(record.title || "");
      setAmount(Number(record.amount) || 0);
      setConcessionAmount(Number(record.concession_amount || record.discount_amount) || 0);
      setConcessionReason(record.concession_reason || "");
      setDueDate(record.due_date || "");
      setNotes(record.notes || "");
      setError(null);
    }
  }, [isOpen, record]);

  if (!record) return null;

  const netPayable = Math.max(0, amount - (concessionAmount || 0));
  const paid = Number(record.paid_amount) || 0;
  const newBalance = Math.max(0, netPayable - paid);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!title.trim()) {
      setError("Fee title is required.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Fee amount must be greater than 0.");
      return;
    }
    if (!Number.isFinite(concessionAmount) || concessionAmount < 0 || concessionAmount > amount) {
      setError("Concession must be between 0 and the total fee amount.");
      return;
    }
    if (netPayable < paid) {
      setError(`Net payable (₹${netPayable.toLocaleString("en-IN")}) cannot be less than already collected ₹${paid.toLocaleString("en-IN")}.`);
      return;
    }
    if (!dueDate) {
      setError("Due date is required.");
      return;
    }

    setSaving(true);
    setError(null);

    const res = await feesService.updateFeeRecord(record.id, {
      title: title.trim(),
      amount,
      concession_amount: concessionAmount,
      concession_reason: concessionAmount > 0 ? concessionReason.trim() || null : null,
      due_date: dueDate,
      notes: notes.trim() || null,
      paid_amount: paid,
    });

    setSaving(false);

    if (!res.success) {
      setError(res.error || "Failed to update student fee.");
      return;
    }

    onSuccess();
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Edit Student Fee"
      subtitle={`${record.student_name || "Student"} (${record.admission_no || ""})`}
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Fee Title / Description *
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#16466f]"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Total Fee (₹) *
            </label>
            <input
              type="number"
              required
              min={1}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 font-mono font-bold focus:outline-none focus:border-[#16466f]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Concession / Discount (₹)
            </label>
            <input
              type="number"
              min={0}
              max={amount}
              value={concessionAmount}
              onChange={(e) => setConcessionAmount(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 font-mono focus:outline-none focus:border-[#16466f]"
            />
          </div>
        </div>

        {concessionAmount > 0 && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Concession Reason
            </label>
            <input
              type="text"
              value={concessionReason}
              onChange={(e) => setConcessionReason(e.target.value)}
              placeholder="e.g. Sibling Discount, Scholarship, Custom Deal"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#16466f]"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Due Date *
          </label>
          <input
            type="date"
            required
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#16466f]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Notes
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional remarks..."
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#16466f]"
          />
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-3 gap-2 text-xs">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Net Payable</span>
            <b className="text-slate-900 font-mono">₹{netPayable.toLocaleString("en-IN")}</b>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Already Paid</span>
            <b className="text-emerald-700 font-mono">₹{paid.toLocaleString("en-IN")}</b>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400 block">New Balance</span>
            <b className="text-rose-700 font-mono">₹{newBalance.toLocaleString("en-IN")}</b>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={saving} icon={<Edit2 size={14} />}>
            Save Fee Changes
          </Button>
        </div>
      </form>
    </Modal>
  );
};
