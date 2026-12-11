import React, { useState, useEffect } from 'react';
import { PlusCircle, AlertCircle, Settings } from 'lucide-react';
import { Modal, Button, LoadingSpinner, FormSection, Input, Select } from '../common';
import { feesService } from '../../services/feesService';
import { studentsService } from '../../services/studentsService';
import { getLocalIsoDate } from '../../utils/dateHelpers';
import { SyllabusPackageModal } from './SyllabusPackageModal';
import type { Student, FeeStructure } from '../../types';
import type { SyllabusPackage } from '../../types/fees';

interface CreateInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  defaultStudentId?: string;
}

export const CreateInvoiceModal: React.FC<CreateInvoiceModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  defaultStudentId,
}) => {
  const [students, setStudents] = useState<Student[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);
  const [syllabusPackages, setSyllabusPackages] = useState<SyllabusPackage[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(false);

  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedStructureId, setSelectedStructureId] = useState('');
  const [selectedPackageId, setSelectedPackageId] = useState('');
  const [isPackageModalOpen, setIsPackageModalOpen] = useState(false);

  const [title, setTitle] = useState('Tuition Fee - Installment 1');
  const [amount, setAmount] = useState<number>(20000);

  // Custom concession / scholarship state
  const [enableConcession, setEnableConcession] = useState(false);
  const [concessionAmount, setConcessionAmount] = useState<number>(0);
  const [concessionReason, setConcessionReason] = useState('Sibling Concession');

  // Default due date to 14 days from now
  const getDefaultDueDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return getLocalIsoDate(d);
  };

  const [dueDate, setDueDate] = useState<string>(getDefaultDueDate());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setEnableConcession(false);
      setConcessionAmount(0);
      setConcessionReason('Sibling Concession');
      setNotes('');
      setSelectedPackageId('');
      loadData();
    }
  }, [isOpen]);

  const loadData = async () => {
    setLoadingInitial(true);
    setError(null);
    try {
      const [studentsRes, structuresRes, packagesRes] = await Promise.all([
        studentsService.getStudents({ status: 'Active', pageSize: 500 }),
        feesService.getFeeStructures(),
        feesService.getSyllabusPackages(),
      ]);

      const activeStudents = studentsRes.data || [];
      setStudents(activeStudents);
      setFeeStructures(structuresRes);
      setSyllabusPackages(packagesRes);

      if (defaultStudentId && activeStudents.some((s) => s.id === defaultStudentId)) {
        setSelectedStudentId(defaultStudentId);
      } else if (activeStudents.length > 0) {
        setSelectedStudentId(activeStudents[0].id);
      }
      if (structuresRes.length > 0) {
        setSelectedStructureId(structuresRes[0].id);
        setAmount(structuresRes[0].total_fee);
        setTitle(`${structuresRes[0].course_name} Tuition`);
      }
    } catch (err: any) {
      console.error('Failed to load invoice modal data:', err);
      setError(err.message || 'Failed to load enrolled students and fee catalog.');
    } finally {
      setLoadingInitial(false);
    }
  };

  const handleStructureSelect = (structId: string) => {
    setSelectedStructureId(structId);
    setSelectedPackageId('');
    if (!structId) return;

    const matched = feeStructures.find((f) => f.id === structId);
    if (matched) {
      setTitle(`${matched.course_name} Tuition`);
      setAmount(matched.total_fee);
    }
  };

  const handlePackageSelect = (pkgId: string) => {
    setSelectedPackageId(pkgId);
    setSelectedStructureId('');
    if (!pkgId) return;

    const matched = syllabusPackages.find((p) => p.id === pkgId);
    if (matched) {
      setTitle(`${matched.name} Fee`);
      setAmount(matched.package_fee);
    }
  };

  const effectiveConcession = enableConcession ? Math.max(0, concessionAmount || 0) : 0;
  const netPayable = Math.max(0, amount - effectiveConcession);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!selectedStudentId) {
      setError('Please select an enrolled student.');
      return;
    }
    if (!title.trim()) {
      setError('Invoice title is required.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Base fee amount must be greater than zero.');
      return;
    }
    if (effectiveConcession >= amount || netPayable <= 0) {
      setError('Concession discount must be less than the base fee amount.');
      return;
    }
    if (!dueDate) {
      setError('Please specify an invoice due date.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await feesService.createInvoice({
        student_id: selectedStudentId,
        title: title.trim(),
        amount,
        due_date: dueDate,
        notes: notes.trim() || undefined,
        fee_structure_id: selectedStructureId || undefined,
        syllabus_package_id: selectedPackageId || undefined,
        concession_amount: effectiveConcession,
        concession_reason: effectiveConcession > 0 ? concessionReason : undefined,
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to create invoice:', err);
      setError(err.message || 'Failed to create fee invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Create Student Fee Invoice / Installment"
      subtitle="FEE BILLING & CONCESSIONS"
      maxWidth="lg"
      footer={
        !loadingInitial && students.length > 0 ? (
          <div className="flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              form="create-invoice-form"
              isLoading={submitting}
              icon={<PlusCircle size={14} />}
            >
              Issue Invoice
            </Button>
          </div>
        ) : undefined
      }
    >
      {loadingInitial ? (
        <div className="py-12 flex justify-center">
          <LoadingSpinner size="lg" />
        </div>
      ) : students.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
          <AlertCircle size={28} className="mx-auto text-amber-500 mb-2" />
          <b className="font-bold block text-slate-800 dark:text-slate-100 text-sm">No Active Students Found</b>
          <p className="mt-1">
            You must have enrolled students in Pradeep Classes before creating fee invoices.
          </p>
          <div className="mt-4 flex justify-center">
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      ) : (
        <form id="create-invoice-form" onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <FormSection stepNumber={1} title="Student & Fee Plan Template">
            <Select
              label="Select Student"
              required
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              options={students.map((s) => ({
                value: s.id,
                label: `${s.full_name} (${s.admission_no}) — ${s.batch_name}`,
              }))}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Standard Course Template"
                value={selectedStructureId}
                onChange={(e) => handleStructureSelect(e.target.value)}
                options={[
                  { value: '', label: '-- None / Custom Fee --' },
                  ...feeStructures.map((fs) => ({
                    value: fs.id,
                    label: `${fs.course_name} — ₹${fs.total_fee.toLocaleString('en-IN')}`,
                  })),
                ]}
              />

              <div className="w-full space-y-1.5 text-left">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                    Custom Syllabus Package
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsPackageModalOpen(true)}
                    className="text-[11px] font-bold text-[#16466f] dark:text-blue-400 hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <Settings size={11} /> + Create Package
                  </button>
                </div>
                <select
                  value={selectedPackageId}
                  onChange={(e) => handlePackageSelect(e.target.value)}
                  className="w-full h-12 sm:h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 text-base sm:text-sm px-3.5 outline-none transition focus:border-[#16466f] dark:focus:border-blue-500 focus:ring-2 focus:ring-[#16466f]/20"
                >
                  <option value="">-- None / Select Package --</option>
                  {syllabusPackages.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} — ₹{sp.package_fee.toLocaleString('en-IN')}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </FormSection>

          <FormSection stepNumber={2} title="Invoice Amount & Due Schedule">
            <Input
              label="Invoice Title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Term 1 Tuition, Science & Maths Syllabus Fee"
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Base Fee Amount (₹)"
                type="number"
                min="1"
                value={amount || ''}
                onChange={(e) => setAmount(Number(e.target.value))}
                required
                className="font-bold tabular-nums"
              />

              <Input
                label="Due Date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
              />
            </div>
          </FormSection>

          <FormSection stepNumber={3} title="Custom Concession Waiver & Notes">
            <div className="p-3 bg-white dark:bg-[#0f1a2c] border border-slate-200 dark:border-slate-700 rounded-xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-100">
                  <input
                    type="checkbox"
                    checked={enableConcession}
                    onChange={(e) => setEnableConcession(e.target.checked)}
                    className="w-4 h-4 text-[#16466f] rounded border-slate-300 dark:border-slate-600 focus:ring-[#16466f]"
                  />
                  <span>Apply Custom Fee Concession / Scholarship Waiver</span>
                </label>
                {enableConcession && (
                  <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-800/60">
                    Concession Active
                  </span>
                )}
              </div>

              {enableConcession && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-700">
                  <Input
                    label="Concession Discount (₹)"
                    type="number"
                    min="0"
                    max={amount}
                    value={concessionAmount || ''}
                    onChange={(e) => setConcessionAmount(Number(e.target.value))}
                    placeholder="0"
                    className="font-bold tabular-nums"
                  />

                  <Select
                    label="Concession Category / Reason"
                    value={concessionReason}
                    onChange={(e) => setConcessionReason(e.target.value)}
                    options={[
                      { value: 'Sibling Concession', label: 'Sibling Concession (500-1000 OFF)' },
                      { value: 'Merit Scholarship', label: 'Merit Scholarship (Top Ranker)' },
                      { value: 'Economically Weaker Section (EWS)', label: 'Economically Weaker Section (EWS)' },
                      { value: 'Early Bird Admission', label: 'Early Bird Admission Discount' },
                      { value: 'Director Discretion', label: 'Director / Management Special Waiver' },
                    ]}
                  />

                  <div className="sm:col-span-2 flex items-center justify-between p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200">
                    <span className="font-semibold">Net Payable by Student:</span>
                    <span className="font-extrabold text-sm text-emerald-700 dark:text-emerald-300 tabular-nums">
                      ₹{netPayable.toLocaleString('en-IN')}
                      {concessionAmount > 0 && (
                        <span className="ml-1.5 text-[11px] font-normal text-slate-500 dark:text-slate-400 line-through">
                          ₹{amount.toLocaleString('en-IN')}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Notes / Instructions <span className="text-slate-400 dark:text-slate-500 font-medium">(Optional)</span>
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="e.g. Installment 1 of 2. Payment due before start of classes."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0f1a2c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-[#16466f] dark:focus:border-blue-500 focus:ring-2 focus:ring-[#16466f]/20"
              />
            </div>
          </FormSection>
        </form>
      )}

      {/* Custom Syllabus Package Creator Modal */}
      <SyllabusPackageModal
        isOpen={isPackageModalOpen}
        onClose={() => setIsPackageModalOpen(false)}
        onPackageSelected={(pkg) => {
          setSyllabusPackages((prev) => [pkg, ...prev.filter((p) => p.id !== pkg.id)]);
          setSelectedPackageId(pkg.id);
          setSelectedStructureId('');
          setTitle(`${pkg.name} Fee`);
          setAmount(pkg.package_fee);
        }}
      />
    </Modal>
  );
};
