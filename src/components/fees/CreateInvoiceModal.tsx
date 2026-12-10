import React, { useState, useEffect } from 'react';
import { PlusCircle, AlertCircle, Settings } from 'lucide-react';
import { Modal, Button, LoadingSpinner } from '../common';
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
      setConcessionReason('');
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

  const netPayable = Math.max(0, amount - (enableConcession ? concessionAmount : 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentId) {
      setError('Please select an enrolled student.');
      return;
    }
    if (amount <= 0 || netPayable <= 0) {
      setError('Invoice amount must be greater than zero.');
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
        amount: netPayable,
        due_date: dueDate,
        notes: notes.trim() || undefined,
        fee_structure_id: selectedStructureId || undefined,
        syllabus_package_id: selectedPackageId || undefined,
        concession_amount: enableConcession ? concessionAmount : 0,
        concession_reason: enableConcession ? concessionReason : undefined,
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
    >
      {loadingInitial ? (
        <div className="py-12 flex justify-center">
          <LoadingSpinner size="lg" />
        </div>
      ) : students.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500">
          <AlertCircle size={28} className="mx-auto text-amber-500 mb-2" />
          <b className="font-bold block text-slate-800 text-sm">No Active Students Found</b>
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
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Student Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Select Student <span className="text-rose-500">*</span>
            </label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              required
              className="w-full px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.admission_no}) — {s.batch_name}
                </option>
              ))}
            </select>
          </div>

          {/* Billing Basis: Standard Course vs Custom Syllabus Package */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Standard Course Template
              </label>
              <select
                value={selectedStructureId}
                onChange={(e) => handleStructureSelect(e.target.value)}
                className="w-full px-3 py-2 text-xs text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
              >
                <option value="">-- None / Custom Fee --</option>
                {feeStructures.map((fs) => (
                  <option key={fs.id} value={fs.id}>
                    {fs.course_name} — ₹{fs.total_fee.toLocaleString('en-IN')}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-slate-700">
                  Custom Syllabus Package
                </label>
                <button
                  type="button"
                  onClick={() => setIsPackageModalOpen(true)}
                  className="text-[11px] font-bold text-[#16466f] hover:underline flex items-center gap-0.5"
                >
                  <Settings size={11} /> + Create Package
                </button>
              </div>
              <select
                value={selectedPackageId}
                onChange={(e) => handlePackageSelect(e.target.value)}
                className="w-full px-3 py-2 text-xs text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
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

          {/* Fee Title */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Invoice Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Term 1 Tuition, Science & Maths Syllabus Fee"
              required
              className="w-full px-3 py-2 text-xs text-slate-800 border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
            />
          </div>

          {/* Amount & Due Date row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Base Fee Amount (₹) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-slate-400">₹</span>
                <input
                  type="number"
                  min="1"
                  value={amount || ''}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  required
                  className="w-full pl-8 pr-3 py-2 text-sm font-bold text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Due Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs text-slate-800 border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
              />
            </div>
          </div>

          {/* Custom Student Concession / Scholarship Override */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={enableConcession}
                  onChange={(e) => setEnableConcession(e.target.checked)}
                  className="w-4 h-4 text-[#16466f] rounded border-slate-300 focus:ring-[#16466f]"
                />
                <span>Apply Custom Fee Concession / Scholarship Waiver</span>
              </label>
              {enableConcession && (
                <span className="text-[11px] font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  Concession Active
                </span>
              )}
            </div>

            {enableConcession && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-200/60">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Concession Discount (₹)
                  </label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-xs">₹</span>
                    <input
                      type="number"
                      min="0"
                      max={amount}
                      value={concessionAmount || ''}
                      onChange={(e) => setConcessionAmount(Number(e.target.value))}
                      placeholder="0"
                      className="w-full pl-7 pr-3 py-1.5 text-xs font-bold text-slate-900 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#16466f]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Concession Category / Reason
                  </label>
                  <select
                    value={concessionReason}
                    onChange={(e) => setConcessionReason(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
                  >
                    <option value="Sibling Concession">Sibling Concession (500-1000 OFF)</option>
                    <option value="Merit Scholarship">Merit Scholarship (Top Ranker)</option>
                    <option value="Economically Weaker Section (EWS)">Economically Weaker Section (EWS)</option>
                    <option value="Early Bird Admission">Early Bird Admission Discount</option>
                    <option value="Director Discretion">Director / Management Special Waiver</option>
                  </select>
                </div>

                <div className="sm:col-span-2 flex items-center justify-between p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  <span className="font-semibold">Net Payable by Student:</span>
                  <span className="font-extrabold text-sm text-emerald-700">
                    ₹{netPayable.toLocaleString('en-IN')}
                    {concessionAmount > 0 && (
                      <span className="ml-1 text-[11px] font-normal text-slate-500 line-through">
                        ₹{amount.toLocaleString('en-IN')}
                      </span>
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Remarks */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Notes / Instructions <span className="text-slate-400">(Optional)</span>
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="e.g. Installment 1 of 2. Payment due before start of classes."
              className="w-full px-3 py-1.5 text-xs text-slate-800 border border-slate-300 rounded-lg focus:outline-none focus:border-[#16466f]"
            />
          </div>

          {/* Form Actions */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              isLoading={submitting}
              icon={<PlusCircle size={14} />}
            >
              Issue Invoice
            </Button>
          </div>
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
