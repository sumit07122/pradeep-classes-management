import React, { useState, useEffect } from 'react';
import { Package, Plus, Trash2, BookOpen, AlertCircle, CheckCircle } from 'lucide-react';
import { Modal, Button, LoadingSpinner, confirmAction } from '../common';
import { feesService } from '../../services/feesService';
import { isValidUuid } from '../../utils/financeHelpers';
import type { SyllabusPackage } from '../../types/fees';

interface SyllabusPackageModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPackageSelected?: (pkg: SyllabusPackage) => void;
}

export const SyllabusPackageModal: React.FC<SyllabusPackageModalProps> = ({
  isOpen,
  onClose,
  onPackageSelected,
}) => {
  const [packages, setPackages] = useState<SyllabusPackage[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [courseName, setCourseName] = useState('Foundation 9th');
  const [subjectsInput, setSubjectsInput] = useState('');
  const [fee, setFee] = useState<number>(8000);
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (isOpen) {
      loadPackages();
      setError(null);
      setSuccessMsg(null);
    }
  }, [isOpen]);

  const loadPackages = async () => {
    setLoading(true);
    try {
      const data = await feesService.getSyllabusPackages();
      setPackages(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load syllabus packages');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!name.trim()) {
      setError('Please provide a package name');
      return;
    }
    if (!Number.isFinite(fee) || fee <= 0) {
      setError('Package fee must be greater than zero');
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);

    const subjectsArray = subjectsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await feesService.createSyllabusPackage({
        name: name.trim(),
        course_name: courseName.trim(),
        subjects: subjectsArray.length > 0 ? subjectsArray : ['General Syllabus'],
        package_fee: fee,
        description: description.trim() || undefined,
      });

      if (res.error) throw new Error(res.error);

      setSuccessMsg('Custom syllabus package created successfully!');
      setName('');
      setSubjectsInput('');
      setDescription('');
      await loadPackages();
      if (res.data && onPackageSelected) {
        onPackageSelected(res.data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create package');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (pkgId: string, pkgName: string) => {
    const ok = await confirmAction({
      title: 'Delete Syllabus Package',
      message: `Are you sure you want to delete "${pkgName}"?`,
      confirmLabel: 'Delete',
      variant: 'danger',
    });
    if (!ok) return;

    setError(null);
    try {
      const res = await feesService.deleteSyllabusPackage(pkgId);
      if (!res.success) {
        throw new Error(res.error || 'Failed to delete package');
      }
      setPackages((prev) => prev.filter((p) => p.id !== pkgId));
    } catch (err: any) {
      setError(err.message || 'Failed to delete package');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Custom Syllabus & Package Fee Engine"
    >
      <div className="space-y-6">
        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
            <CheckCircle size={15} className="shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Existing Custom Packages */}
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5 flex items-center gap-1.5">
            <Package size={14} className="text-[#16466f]" />
            Active Syllabus Packages & Pricing
          </h4>

          {loading ? (
            <div className="py-6 flex justify-center">
              <LoadingSpinner size="md" />
            </div>
          ) : (
            <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
              {packages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-100/70 transition flex items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{pkg.name}</span>
                      {pkg.course_name && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-100 text-[#16466f] text-[10px] font-semibold">
                          {pkg.course_name}
                        </span>
                      )}
                    </div>
                    {pkg.subjects?.length > 0 && (
                      <p className="text-[11px] text-slate-500 truncate">
                        📚 Subjects: {pkg.subjects.join(', ')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm font-extrabold text-emerald-600">
                      ₹{pkg.package_fee.toLocaleString('en-IN')}
                    </span>
                    {onPackageSelected && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          onPackageSelected(pkg);
                          onClose();
                        }}
                        className="text-xs py-1 px-2 text-[#16466f] border-[#16466f]"
                      >
                        Apply
                      </Button>
                    )}
                    {isValidUuid(pkg.id) ? (
                      <button
                        type="button"
                        onClick={() => handleDelete(pkg.id, pkg.name)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded transition"
                        title="Delete package"
                      >
                        <Trash2 size={13} />
                      </button>
                    ) : (
                      <span
                        className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600 text-[10px] font-semibold"
                        title="Starter template — add your own custom package below to customize"
                      >
                        Starter
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Create New Custom Package Form */}
        <form onSubmit={handleCreate} className="p-4 rounded-xl border border-[#16466f]/20 bg-[#16466f]/5 space-y-3 text-xs">
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <BookOpen size={14} className="text-[#16466f]" />
            Define New Custom Syllabus Package
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Package Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Science & Maths Crash"
                required
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Target Course / Category</label>
              <input
                type="text"
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="e.g. Foundation 9th, Target 11th"
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Included Subjects <span className="text-slate-400 font-normal">(comma-separated)</span>
              </label>
              <input
                type="text"
                value={subjectsInput}
                onChange={(e) => setSubjectsInput(e.target.value)}
                placeholder="Physics, Chemistry, Mathematics"
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Package Fee (₹) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="100"
                value={fee || ''}
                onChange={(e) => setFee(Number(e.target.value))}
                required
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800 font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Description / Notes</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Custom tailored 3-month board prep syllabus package"
              className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800"
            />
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={submitting}
              icon={<Plus size={13} />}
            >
              Add Syllabus Package
            </Button>
          </div>
        </form>

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
};
