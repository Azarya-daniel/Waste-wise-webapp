import React, { useState, useEffect, useMemo, useRef } from 'react';
import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Plus,
  Trash2,
  Sparkles,
  CheckCircle2,
  Loader2,
  Download,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { ApiRequestError, postApiJson } from '../lib/apiClient';
import type { ResearchRecord } from '../types';

interface ResearchLaboratoryProps {
  user: User | null;
  onSignIn: () => void;
  externalRecords?: ResearchRecord[];
}

const DEFAULT_FORM = {
  title: 'Cafeteria Gravimetric Waste-Audit Week 1',
  schoolOrLab: 'Environmental Science Lab',
  hypothesis:
    'Separating post-consumer food organics from paper trays will reduce recycling bin moisture contamination by over 40% by mass.',
  methodology:
    'Collect 24-hour cafeteria stream across 3 sorting stations, weigh fractions on calibrated 0.05 kg floor scale, and inspect paper bales for food oil.',
  plasticKg: 6.4,
  paperKg: 14.2,
  organicKg: 28.5,
  metalKg: 2.1,
  glassKg: 1.4,
  ewasteKg: 0.3,
  observations:
    'Beverage PET bottles accounted for most plastic mass; liquid residue remained in ~20% of bottles before signage was added.',
  conclusion: '',
  status: 'Draft' as 'Draft' | 'Completed',
};

export const ResearchLaboratory: React.FC<ResearchLaboratoryProps> = ({
  user,
  onSignIn,
  externalRecords,
}) => {
  const [localRecords, setLocalRecords] = useState<ResearchRecord[]>([]);
  const records = externalRecords ?? localRecords;
  const [activeId, setActiveId] = useState<string | null>(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [aiReview, setAiReview] = useState<string | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const savingLockRef = useRef(false);
  const reviewLockRef = useRef(false);
  const reviewAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      reviewAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (externalRecords !== undefined) {
      return;
    }
    if (!user) {
      setLocalRecords([]);
      return;
    }
    const q = query(
      collection(db, 'researchRecords'),
      where('uid', '==', user.uid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ResearchRecord[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ResearchRecord, 'id'>),
          }))
          .sort((a, b) => {
            const ta = (a.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const tb = (b.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return tb - ta;
          });
        setLocalRecords(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'researchRecords');
        } catch {
          // Logged by handleFirestoreError; avoid unhandled async exception in listener
        }
      }
    );
    return () => unsub();
  }, [user, externalRecords]);

  const massSummary = useMemo(() => {
    const items = [
      { label: 'Organics', kg: Number(form.organicKg) || 0, color: 'bg-emerald-600 dark:bg-emerald-500' },
      { label: 'Paper & Fiber', kg: Number(form.paperKg) || 0, color: 'bg-[#0B192C] dark:bg-sky-400' },
      { label: 'Plastics', kg: Number(form.plasticKg) || 0, color: 'bg-sky-600 dark:bg-cyan-400' },
      { label: 'Metals', kg: Number(form.metalKg) || 0, color: 'bg-slate-600 dark:bg-slate-400' },
      { label: 'Glass', kg: Number(form.glassKg) || 0, color: 'bg-teal-600 dark:bg-teal-400' },
      { label: 'E-Waste', kg: Number(form.ewasteKg) || 0, color: 'bg-amber-600 dark:bg-amber-400' },
    ];
    const total = items.reduce((acc, i) => acc + Math.max(0, i.kg), 0);
    return { items, total };
  }, [form]);

  const activeRecord = records.find((r) => r.id === activeId) || null;
  const isLocked = activeRecord?.status === 'Completed';

  const handleSelectRecord = (rec: ResearchRecord) => {
    setActiveId(rec.id);
    setForm({
      title: rec.title,
      schoolOrLab: rec.schoolOrLab,
      hypothesis: rec.hypothesis,
      methodology: rec.methodology,
      plasticKg: rec.plasticKg,
      paperKg: rec.paperKg,
      organicKg: rec.organicKg,
      metalKg: rec.metalKg,
      glassKg: rec.glassKg,
      ewasteKg: rec.ewasteKg,
      observations: rec.observations,
      conclusion: rec.conclusion,
      status: rec.status,
    });
    setSaveMessage(null);
    setFormError(null);
    setAiReview(null);
  };

  const handleNewInvestigation = () => {
    setActiveId(null);
    setForm({
      ...DEFAULT_FORM,
      title: '',
      hypothesis: '',
      methodology: '',
      observations: '',
      conclusion: '',
      plasticKg: 0,
      paperKg: 0,
      organicKg: 0,
      metalKg: 0,
      glassKg: 0,
      ewasteKg: 0,
      status: 'Draft',
    });
    setSaveMessage(null);
    setFormError(null);
    setAiReview(null);
  };

  const handleSaveRecord = async (targetStatus: 'Draft' | 'Completed') => {
    if (savingLockRef.current) return;
    if (!user) {
      onSignIn();
      return;
    }
    setFormError(null);
    setSaveMessage(null);

    if (form.title.trim().length < 3 || form.hypothesis.trim().length < 5) {
      setFormError('Please provide a valid title (3+ chars) and hypothesis (5+ chars).');
      return;
    }
    if (form.schoolOrLab.trim().length < 2 || form.methodology.trim().length < 5) {
      setFormError('Please provide school/lab name and methodology (5+ chars).');
      return;
    }

    savingLockRef.current = true;
    setSaving(true);
    try {
      const payload = {
        uid: user.uid,
        title: form.title.trim().slice(0, 140),
        schoolOrLab: form.schoolOrLab.trim().slice(0, 120),
        hypothesis: form.hypothesis.trim().slice(0, 800),
        methodology: form.methodology.trim().slice(0, 1000),
        plasticKg: Math.max(0, Number(form.plasticKg) || 0),
        paperKg: Math.max(0, Number(form.paperKg) || 0),
        organicKg: Math.max(0, Number(form.organicKg) || 0),
        metalKg: Math.max(0, Number(form.metalKg) || 0),
        glassKg: Math.max(0, Number(form.glassKg) || 0),
        ewasteKg: Math.max(0, Number(form.ewasteKg) || 0),
        observations: form.observations.trim().slice(0, 1500),
        conclusion: form.conclusion.trim().slice(0, 1200),
        status: targetStatus,
        updatedAt: serverTimestamp(),
      };

      if (activeId) {
        await updateDoc(doc(db, 'researchRecords', activeId), payload);
        setForm((prev) => ({ ...prev, status: targetStatus }));
        setSaveMessage(
          targetStatus === 'Completed'
            ? 'Investigation finalized and locked.'
            : 'Draft updated in your lab notebook.'
        );
      } else {
        const ref = await addDoc(collection(db, 'researchRecords'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        setActiveId(ref.id);
        setForm((prev) => ({ ...prev, status: targetStatus }));
        setSaveMessage('Investigation saved to your lab notebook.');
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, 'researchRecords');
      } catch {
        setFormError(
          'Unable to save research record. Verify your account is signed in and all fields meet validation limits.'
        );
      }
    } finally {
      savingLockRef.current = false;
      setSaving(false);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    setFormError(null);
    try {
      await deleteDoc(doc(db, 'researchRecords', id));
      if (activeId === id) {
        handleNewInvestigation();
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `researchRecords/${id}`);
      } catch {
        setFormError('Unable to delete investigation record.');
      }
    }
  };

  const handleRequestPeerReview = async () => {
    if (reviewLockRef.current) return;
    if (!user) {
      setReviewError('Please sign in with Google to run an AI scientific peer review.');
      onSignIn();
      return;
    }

    reviewLockRef.current = true;
    reviewAbortRef.current?.abort();
    const controller = new AbortController();
    reviewAbortRef.current = controller;

    setReviewError(null);
    setReviewLoading(true);
    try {
      const data = await postApiJson<{ review?: string }>(
        '/api/research-review',
        {
          title: form.title,
          hypothesis: form.hypothesis,
          methodology: form.methodology,
          measurements: {
            plasticKg: form.plasticKg,
            paperKg: form.paperKg,
            organicKg: form.organicKg,
            metalKg: form.metalKg,
            glassKg: form.glassKg,
            ewasteKg: form.ewasteKg,
          },
          observations: form.observations,
        },
        'AI scientific review',
        { signal: controller.signal }
      );
      setAiReview(data.review || '');
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 499) {
        return;
      }
      setReviewError(
        err instanceof Error ? err.message : 'Unable to generate scientific review.'
      );
    } finally {
      reviewLockRef.current = false;
      setReviewLoading(false);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Title', `"${form.title.replace(/"/g, '""')}"`],
      ['Institution', `"${form.schoolOrLab.replace(/"/g, '""')}"`],
      ['Status', form.status],
      ['Hypothesis', `"${form.hypothesis.replace(/"/g, '""')}"`],
      ['Category', 'Mass (kg)'],
      ...massSummary.items.map((i) => [i.label, i.kg.toFixed(2)]),
      ['Total Mass (kg)', massSummary.total.toFixed(2)],
    ];
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wastewise-school-audit.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
        <div className="max-w-3xl">
          <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-2">
            Module 06 · Citizen Science &amp; School Waste-Audit Workbench
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B192C] dark:text-white">
            Scientific Research Laboratory
          </h1>
          <p className="mt-2.5 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Formulate testable waste-reduction hypotheses, record gravimetric
            school audit measurements, inspect mass-balance distributions, and
            request AI peer review.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0B192C] dark:bg-emerald-600 hover:bg-emerald-700 dark:hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Export Audit CSV
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Notebook List */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5 transition-colors">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="font-display text-base font-semibold text-[#0B192C] dark:text-white">
                Lab Notebook
              </h2>
              <button
                type="button"
                onClick={handleNewInvestigation}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-500/40 rounded-md cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                New Audit
              </button>
            </div>

            {!user ? (
              <div className="text-xs text-slate-600 dark:text-slate-300 space-y-3">
                <p>
                  You can draft and graph measurements immediately, or sign in
                  to save lab investigations permanently.
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="w-full py-2 bg-[#0B192C] dark:bg-emerald-600 hover:bg-emerald-700 dark:hover:bg-emerald-500 text-white font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Sign In to Save Notebook
                </button>
              </div>
            ) : records.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No saved investigations yet. Save the active audit on the right
                to archive it here.
              </p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {records.map((rec) => (
                  <div
                    key={rec.id}
                    className={`p-3 rounded-lg border flex items-start justify-between gap-2 transition-colors ${
                      activeId === rec.id
                        ? 'border-emerald-600 bg-emerald-50/50 dark:border-emerald-400/60 dark:bg-emerald-950/35'
                        : 'border-slate-200 dark:border-[#1E3252] bg-slate-50/60 dark:bg-[#0F2138] hover:border-slate-300 dark:hover:border-[#2C4770]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectRecord(rec)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#0B192C] dark:text-slate-100 truncate">
                        {rec.title}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        {rec.status} · {rec.schoolOrLab}
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${rec.title}`}
                      onClick={() => void handleDeleteRecord(rec.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Mass-Balance Chart */}
          <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5 transition-colors">
            <div className="flex items-baseline justify-between mb-4">
              <h3 className="font-display text-base font-semibold text-[#0B192C] dark:text-white">
                Gravimetric Breakdown
              </h3>
              <span className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {massSummary.total.toFixed(1)} kg
              </span>
            </div>

            <div className="space-y-3">
              {massSummary.items.map((item) => {
                const pct =
                  massSummary.total > 0 ? (item.kg / massSummary.total) * 100 : 0;
                return (
                  <div key={item.label}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {item.label}
                      </span>
                      <span className="font-mono tabular-nums text-[#0B192C] dark:text-slate-100">
                        {item.kg.toFixed(1)} kg ({pct.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 dark:bg-[#0F2138] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${item.color}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Investigation Editor + Gemini Peer Review */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 space-y-5 transition-colors">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-[#1E3252]">
              <div>
                <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                  Status: {form.status}
                  {isLocked ? ' (Finalized)' : ''}
                </span>
                <h2 className="font-display text-xl font-bold text-[#0B192C] dark:text-white">
                  Experimental Protocol &amp; Measurements
                </h2>
              </div>

              <div className="flex flex-wrap gap-2">
                {!isLocked && (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveRecord('Draft')}
                      className="px-3.5 py-2 text-xs font-semibold bg-slate-100 dark:bg-[#0F2138] hover:bg-slate-200 dark:hover:bg-[#163052] text-[#0B192C] dark:text-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveRecord('Completed')}
                      className="px-3.5 py-2 text-xs font-semibold bg-emerald-700 dark:bg-emerald-600 hover:bg-emerald-600 dark:hover:bg-emerald-500 text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Finalize Study
                    </button>
                  </>
                )}
              </div>
            </div>

            {formError && (
              <p className="text-xs text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 rounded-lg p-3">
                {formError}
              </p>
            )}
            {saveMessage && (
              <div className="text-xs text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 rounded-lg p-3 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                {saveMessage}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Investigation Title
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F2138] disabled:bg-slate-50 dark:disabled:bg-[#081322] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  School / Research Group
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={form.schoolOrLab}
                  onChange={(e) =>
                    setForm({ ...form, schoolOrLab: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F2138] disabled:bg-slate-50 dark:disabled:bg-[#081322] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Testable Hypothesis
              </label>
              <textarea
                rows={2}
                disabled={isLocked}
                value={form.hypothesis}
                onChange={(e) =>
                  setForm({ ...form, hypothesis: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F2138] disabled:bg-slate-50 dark:disabled:bg-[#081322] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Audit Methodology &amp; Controls
              </label>
              <textarea
                rows={2}
                disabled={isLocked}
                value={form.methodology}
                onChange={(e) =>
                  setForm({ ...form, methodology: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F2138] disabled:bg-slate-50 dark:disabled:bg-[#081322] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
              />
            </div>

            {/* Gravimetric Inputs */}
            <div>
              <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                Measured Mass by Fraction (kg)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { key: 'organicKg' as const, label: 'Organics (kg)' },
                  { key: 'paperKg' as const, label: 'Paper / Fiber (kg)' },
                  { key: 'plasticKg' as const, label: 'Plastics (kg)' },
                  { key: 'metalKg' as const, label: 'Metals (kg)' },
                  { key: 'glassKg' as const, label: 'Glass (kg)' },
                  { key: 'ewasteKg' as const, label: 'E-Waste (kg)' },
                ].map((field) => (
                  <div key={field.key}>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {field.label}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={0.1}
                      disabled={isLocked}
                      value={form[field.key]}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          [field.key]: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0F2138] disabled:bg-slate-50 dark:disabled:bg-[#081322] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Field Observations
              </label>
              <textarea
                rows={3}
                disabled={isLocked}
                value={form.observations}
                onChange={(e) =>
                  setForm({ ...form, observations: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F2138] disabled:bg-slate-50 dark:disabled:bg-[#081322] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Scientific Conclusion
              </label>
              <textarea
                rows={3}
                disabled={isLocked}
                value={form.conclusion}
                onChange={(e) =>
                  setForm({ ...form, conclusion: e.target.value })
                }
                placeholder="Summarize whether measurements supported or refuted your hypothesis..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0F2138] disabled:bg-slate-50 dark:disabled:bg-[#081322] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
              />
            </div>
          </div>

          {/* Gemini AI Scientific Peer Review */}
          <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 transition-colors">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white">
                  AI Scientific Methodology Review
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Evaluate hypothesis testability, sampling bias, and
                  mass-balance proportions using Gemini AI.
                </p>
              </div>
              <button
                type="button"
                disabled={reviewLoading}
                onClick={() => void handleRequestPeerReview()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0B192C] dark:bg-emerald-600 hover:bg-emerald-700 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {reviewLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {reviewLoading ? 'Reviewing...' : 'Run AI Peer Review'}
              </button>
            </div>

            {reviewError && (
              <p className="text-xs text-rose-700 dark:text-rose-300 mb-3">{reviewError}</p>
            )}

            {aiReview ? (
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#243B5E] text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                {aiReview}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click "Run AI Peer Review" to critique your experimental setup
                and mass-balance proportions.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
