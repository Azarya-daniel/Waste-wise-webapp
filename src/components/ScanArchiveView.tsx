import React, { useMemo, useState } from 'react';
import { deleteDoc, doc } from 'firebase/firestore';
import {
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  ScanLine,
  Search,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  normalizeResinCode,
  normalizeWasteCategory,
  normalizeWasteNature,
  SCANNER_WASTE_CATEGORIES,
} from '../lib/wasteAnalysisSchema';
import { extractTimestampMs } from '../lib/dashboardAnalytics';
import type { SavedScanRecord, WasteNature } from '../types';

interface ScanArchiveViewProps {
  scans: SavedScanRecord[];
  loading: boolean;
  onOpenInScanner: (scan: SavedScanRecord) => void;
  onStartNewScan: () => void;
  embedded?: boolean;
}

export const ScanArchiveView: React.FC<ScanArchiveViewProps> = ({
  scans,
  loading,
  onOpenInScanner,
  onStartNewScan,
  embedded = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [natureFilter, setNatureFilter] = useState<'all' | WasteNature>('all');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const normalizedScans = useMemo(() => {
    return scans.map((scan) => {
      const ctx = {
        objectName: scan.objectName,
        material: scan.material,
        primaryMaterial: scan.primaryMaterial,
        secondaryMaterials: scan.secondaryMaterials,
        isComposite: scan.isComposite,
        subCategory: scan.subCategory,
        summary: scan.summary,
      };
      const category = normalizeWasteCategory(scan.wasteCategory, ctx);
      const nature = normalizeWasteNature(scan.wasteNature, category, ctx);
      const resinCode = normalizeResinCode(scan.resinCode, category, ctx);
      const createdMs = extractTimestampMs(scan.createdAt);
      return {
        raw: scan,
        category,
        nature,
        resinCode,
        createdMs,
      };
    });
  }, [scans]);

  const filteredScans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return normalizedScans.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) {
        return false;
      }
      if (natureFilter !== 'all' && item.nature !== natureFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        item.raw.objectName,
        item.raw.material,
        item.raw.primaryMaterial,
        item.category,
        item.resinCode,
        item.raw.subCategory,
        item.raw.summary,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [normalizedScans, searchQuery, categoryFilter, natureFilter]);

  const handleConfirmDelete = async (id: string) => {
    setDeleteError(null);
    setDeletingId(id);
    try {
      await deleteDoc(doc(db, 'scans', id));
      setPendingDeleteId(null);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `scans/${id}`);
      } catch {
        setDeleteError('Unable to delete archived scan record.');
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className={embedded ? 'space-y-6' : 'max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6'}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-1.5">
            Personal Specimen Repository
          </p>
          {embedded ? (
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C] dark:text-white">
              Saved Scan Archive
            </h2>
          ) : (
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C] dark:text-white">
              Saved Scan Archive
            </h1>
          )}
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            Search, filter, and reopen any material analysis saved to your
            account. Open any record in the Scanner to inspect full chemical
            properties or ask follow-up questions.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartNewScan}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ScanLine className="w-4 h-4" />
          New Waste Scan
        </button>
      </div>

      {/* Filters Bar */}
      <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by object, polymer, resin (#1 PET), or summary..."
            aria-label="Search saved scans"
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-[#0F2138] text-[#0B192C] dark:text-slate-100 placeholder:text-slate-400 border border-slate-200 dark:border-[#243B5E] rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
          />
        </div>

        <div className="md:col-span-3">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by waste category"
            className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0F2138] text-[#0B192C] dark:text-slate-100 border border-slate-200 dark:border-[#243B5E] rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
          >
            <option value="ALL">All 11 Categories</option>
            {SCANNER_WASTE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <select
            value={natureFilter}
            onChange={(e) =>
              setNatureFilter(e.target.value as 'all' | WasteNature)
            }
            aria-label="Filter by waste nature"
            className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0F2138] text-[#0B192C] dark:text-slate-100 border border-slate-200 dark:border-[#243B5E] rounded-lg focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
          >
            <option value="all">All Material Natures</option>
            <option value="organic">Organic</option>
            <option value="inorganic">Inorganic</option>
            <option value="mixed">Mixed / Composite</option>
            <option value="uncertain">Uncertain</option>
          </select>
        </div>
      </div>

      {deleteError && (
        <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
          {deleteError}
        </div>
      )}

      {/* Results Summary */}
      <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
        <span>
          Showing {filteredScans.length} of {scans.length} saved scan
          {scans.length === 1 ? '' : 's'}
        </span>
        {(categoryFilter !== 'ALL' || natureFilter !== 'all' || searchQuery) && (
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('ALL');
              setNatureFilter('all');
              setSearchQuery('');
            }}
            className="text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-44 rounded-xl bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] animate-pulse"
            />
          ))}
        </div>
      ) : scans.length === 0 ? (
        <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-10 text-center">
          <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
            No Saved Scans Yet
          </p>
          <h2 className="font-display text-xl font-semibold text-[#0B192C] dark:text-white">
            Your Scan Archive is ready for your first specimen
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            Analyze a photograph or lab specimen in the AI Waste Scanner and
            click Save to Archive to build your personal material library.
          </p>
          <button
            type="button"
            onClick={onStartNewScan}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            <ScanLine className="w-4 h-4" />
            Launch AI Waste Scanner
          </button>
        </div>
      ) : filteredScans.length === 0 ? (
        <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-8 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            No archived scans match your active search or filters.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredScans.map(({ raw, category, nature, resinCode, createdMs }) => {
            const dateLabel = createdMs
              ? new Date(createdMs).toLocaleDateString([], {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })
              : 'Saved';
            const isConfirming = pendingDeleteId === raw.id;

            return (
              <div
                key={raw.id}
                className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-emerald-700 dark:text-emerald-300">
                        {category}
                        {resinCode !== 'N/A' ? ` · ${resinCode}` : ''}
                        {` · ${nature}`}
                      </p>
                      <h3 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mt-1 truncate">
                        {raw.objectName}
                      </h3>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                      {raw.confidence === 'high' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      )}
                      {raw.confidence}
                    </span>
                  </div>

                  <p className="mt-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    Material: {raw.primaryMaterial || raw.material}
                  </p>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-3">
                    {raw.summary}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-[#1E3252] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                    {dateLabel}
                  </span>

                  {isConfirming ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-rose-700 dark:text-rose-300">
                        Delete scan?
                      </span>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(null)}
                        className="px-2.5 py-1 text-xs rounded-md bg-slate-100 dark:bg-[#0F2138] text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === raw.id}
                        onClick={() => void handleConfirmDelete(raw.id)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-md bg-rose-600 hover:bg-rose-500 text-white cursor-pointer disabled:opacity-50"
                      >
                        {deletingId === raw.id ? 'Deleting...' : 'Confirm'}
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(raw.id)}
                        aria-label={`Delete ${raw.objectName}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenInScanner(raw)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-lg border border-emerald-200 dark:border-emerald-500/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Open Report
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
