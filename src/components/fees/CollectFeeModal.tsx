import React, { useState, useEffect } from 'react';
import { CreditCard, AlertCircle } from 'lucide-react';
import { Modal, Button, FormSection, Input, Select } from '../common';
import { feesService } from '../../services/feesService';
import type { FeeRecord, PaymentMode } from '../../types/fees';

interface CollectFeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: FeeRecord | null;
  onSuccess: (receiptData: any) => void;
}

export const CollectFeeModal: React.FC<CollectFeeModalProps> = ({
  isOpen,
  onClose,
  record,
  onSuccess,
}) => {
  const [amount, setAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('upi');
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (record) {
      setAmount(record.balance_due);
      setPaymentMode('upi');
      setTransactionRef('');
      setNotes('');
      setError(null);
    }
  }, [record, isOpen]);

  if (!record) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Payment amount must be greater than zero.');
      return;
    }
    if (amount > record.balance_due) {
      setError(`Payment cannot exceed the outstanding balance of ₹${record.balance_due.toLocaleString('en-IN')}.`);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const res = await feesService.collectPayment({
        record_id: record.id,
        amount,
        payment_mode: paymentMode,
        transaction_ref: transactionRef.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      onSuccess({
        ...res,
        student_name: record.student_name,
        admission_no: record.admission_no,
        batch_name: record.batch_name,
        title: record.title,
      });
      onClose();
    } catch (err: any) {
      console.error('Failed to collect fee:', err);
      setError(err.message || 'Payment processing failed. Please check connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Record Fee Payment & Issue Receipt"
      subtitle="FEE COLLECTION & RECEIPT"
      maxWidth="lg"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            type="submit"
            form="collect-fee-form"
            isLoading={submitting}
            icon={<CreditCard size={14} />}
          >
            Confirm & Issue Receipt
          </Button>
        </div>
      }
    >
      <form id="collect-fee-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Student & Invoice Overview */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0d1626] border border-slate-200/80 dark:border-slate-800 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400 font-medium">Student:</span>
            <span className="font-bold text-slate-800 dark:text-slate-100">{record.student_name}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400 font-medium">Admission No:</span>
            <span className="font-mono text-slate-700 dark:text-slate-300 tabular-nums">{record.admission_no}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400 font-medium">Fee Title / Batch:</span>
            <span className="font-semibold text-slate-800 dark:text-slate-200 text-right">
              {record.title} • {record.batch_name}
            </span>
          </div>
          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between font-['Manrope'] text-sm">
            <span className="font-bold text-slate-700 dark:text-slate-200">Outstanding Balance:</span>
            <span className="font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
              ₹{record.balance_due.toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        <FormSection title="Payment Collection Details">
          <div>
            <Input
              label="Payment Amount (₹)"
              type="number"
              min="1"
              max={record.balance_due}
              value={amount || ''}
              onChange={(e) => setAmount(Number(e.target.value))}
              required
              className="font-bold tabular-nums"
            />
            <div className="flex items-center justify-between mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Enter partial amount or leave full balance</span>
              <button
                type="button"
                onClick={() => setAmount(record.balance_due)}
                className="text-[#16466f] dark:text-blue-400 font-semibold hover:underline cursor-pointer tabular-nums"
              >
                Full Balance (₹{record.balance_due.toLocaleString('en-IN')})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Payment Mode"
              required
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
              options={[
                { value: 'upi', label: 'UPI (GPay / PhonePe / Paytm)' },
                { value: 'cash', label: 'Cash in Hand' },
                { value: 'bank_transfer', label: 'Direct Bank Transfer (NEFT/IMPS)' },
                { value: 'cheque', label: 'Cheque' },
                { value: 'card', label: 'Debit / Credit Card' },
              ]}
            />

            <Input
              label={`Transaction Reference / Cheque No. ${paymentMode !== 'cash' ? '(Recommended)' : ''}`}
              type="text"
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              placeholder={
                paymentMode === 'upi'
                  ? 'e.g. UPI Ref / UTR number'
                  : paymentMode === 'cheque'
                  ? 'Cheque No. & Bank Name'
                  : 'Transaction / Slip ID'
              }
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              Remark / Notes <span className="text-slate-400 dark:text-slate-500 font-medium">(Optional)</span>
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="e.g. Collected by front desk, parent promised remainder on 10th..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-[#16466f] dark:focus:border-blue-500 focus:ring-2 focus:ring-[#16466f]/20"
            />
          </div>
        </FormSection>
      </form>
    </Modal>
  );
};
