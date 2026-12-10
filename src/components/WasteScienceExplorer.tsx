import React, { useState, useMemo } from 'react';
import { FlaskConical, Globe2, RefreshCw } from 'lucide-react';
import { MATERIAL_ENCYCLOPEDIA, MaterialScienceEntry } from '../lib/wastewiseData';
import { SCANNER_WASTE_CATEGORIES } from '../lib/wasteAnalysisSchema';
import { GlobalObservatory } from './GlobalObservatory';
import { WasteTransformationSimulator } from './WasteTransformationSimulator';
import type { WasteCategory, WasteReportRecord } from '../types';

const CATEGORIES: ('All' | WasteCategory)[] = [
  'All',
  ...SCANNER_WASTE_CATEGORIES,
];

function SpiderRadarChart({
  primary,
  secondary,
}: {
  primary: MaterialScienceEntry;
  secondary: MaterialScienceEntry;
}) {
  const axes = [
    { key: 'circularity' as const, label: 'CIRCULARITY' },
    { key: 'energyRetention' as const, label: 'ENERGY SAVED' },
    { key: 'marinePersistence' as const, label: 'PERSISTENCE' },
    { key: 'sortingDifficulty' as const, label: 'SORT COMPLEXITY' },
  ];

  const cx = 140;
  const cy = 135;
  const radius = 84;
  const levels = [25, 50, 75, 100];

  const pointAt = (angleIdx: number, pct: number) => {
    const angle = (Math.PI * 2 * angleIdx) / axes.length - Math.PI / 2;
    const r = (pct / 100) * radius;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const polygonPoints = (scores: MaterialScienceEntry['comparisonScores']) =>
    axes
      .map((a, idx) => {
        const pt = pointAt(idx, scores[a.key]);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(' ');

  return (
    <svg
      viewBox="0 0 280 270"
      className="w-full max-w-[300px] mx-auto select-none"
      role="img"
      aria-label={`Parameter radar comparison between ${primary.name} and ${secondary.name}`}
    >
      {levels.map((lvl) => {
        const ring = axes
          .map((_, idx) => {
            const pt = pointAt(idx, lvl);
            return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
          })
          .join(' ');
        return (
          <polygon
            key={lvl}
            points={ring}
            fill="none"
            strokeWidth="1"
            className="stroke-slate-300 dark:stroke-[#263E63]"
          />
        );
      })}

      {axes.map((axis, idx) => {
        const end = pointAt(idx, 100);
        const labelPt = pointAt(idx, 122);
        return (
          <g key={axis.key}>
            <line
              x1={cx}
              y1={cy}
              x2={end.x}
              y2={end.y}
              strokeWidth="1"
              className="stroke-slate-300 dark:stroke-[#263E63]"
            />
            <text
              x={labelPt.x}
              y={labelPt.y}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-slate-600 dark:fill-slate-400 font-mono text-[9px] font-semibold"
            >
              {axis.label}
            </text>
          </g>
        );
      })}

      <polygon
        points={polygonPoints(secondary.comparisonScores)}
        strokeWidth="1.75"
        strokeDasharray="4 3"
        className="fill-[#0B192C]/12 stroke-[#0B192C] dark:fill-sky-400/20 dark:stroke-sky-400"
      />
      <polygon
        points={polygonPoints(primary.comparisonScores)}
        strokeWidth="2"
        className="fill-emerald-600/25 stroke-emerald-600 dark:fill-emerald-400/25 dark:stroke-emerald-400"
      />
    </svg>
  );
}

interface WasteScienceExplorerProps {
  communityReports?: WasteReportRecord[];
}

type ExplorerSubView = 'encyclopedia' | 'simulator' | 'observatory';

export const WasteScienceExplorer: React.FC<WasteScienceExplorerProps> = ({
  communityReports = [],
}) => {
  const [activeView, setActiveView] = useState<ExplorerSubView>('encyclopedia');
  const [categoryFilter, setCategoryFilter] = useState<'All' | WasteCategory>('All');
  const [selectedId, setSelectedId] = useState<string>(MATERIAL_ENCYCLOPEDIA[0].id);
  const [compareId, setCompareId] = useState<string>('alu-metal');

  const filteredMaterials = useMemo(() => {
    if (categoryFilter === 'All') return MATERIAL_ENCYCLOPEDIA;
    return MATERIAL_ENCYCLOPEDIA.filter((m) => m.category === categoryFilter);
  }, [categoryFilter]);

  const activeMaterial =
    MATERIAL_ENCYCLOPEDIA.find((m) => m.id === selectedId) ||
    MATERIAL_ENCYCLOPEDIA[0];

  const compareMaterial =
    MATERIAL_ENCYCLOPEDIA.find((m) => m.id === compareId) ||
    MATERIAL_ENCYCLOPEDIA.find((m) => m.id === 'alu-metal') ||
    MATERIAL_ENCYCLOPEDIA[0];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="max-w-3xl mb-6">
        <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
          Core Feature 05 · Material Chemistry, Transformations &amp; Global Baselines
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B192C] dark:text-white">
          Waste Science Explorer
        </h1>
        <p className="mt-2.5 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          Investigate molecular structures, thermal transitions, and degradation
          kinetics across all 11 CLEANWISE categories, simulate industrial
          recovery pathways, or compare verified global waste baselines.
        </p>
      </div>

      {/* Sub-view switcher: Material Encyclopedia | Transformation Simulator | Global Observatory */}
      <div
        role="tablist"
        aria-label="Waste Science Explorer sections"
        className="inline-flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100 dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-lg mb-8"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'encyclopedia'}
          onClick={() => setActiveView('encyclopedia')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === 'encyclopedia'
              ? 'bg-white dark:bg-emerald-600 text-[#0B192C] dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white'
          }`}
        >
          <FlaskConical className="w-3.5 h-3.5" />
          Material Encyclopedia
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'simulator'}
          onClick={() => setActiveView('simulator')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === 'simulator'
              ? 'bg-white dark:bg-emerald-600 text-[#0B192C] dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white'
          }`}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Transformation Simulator
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'observatory'}
          onClick={() => setActiveView('observatory')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === 'observatory'
              ? 'bg-white dark:bg-emerald-600 text-[#0B192C] dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white'
          }`}
        >
          <Globe2 className="w-3.5 h-3.5" />
          Global Observatory
        </button>
      </div>

      {activeView === 'simulator' ? (
        <WasteTransformationSimulator embedded />
      ) : activeView === 'observatory' ? (
        <GlobalObservatory embedded communityReports={communityReports} />
      ) : (
        <>
          {/* Category Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100 dark:bg-[#0B192C] dark:border dark:border-[#1E3252] rounded-lg mb-8 w-full">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => {
              setCategoryFilter(cat);
              const firstMatch =
                cat === 'All'
                  ? MATERIAL_ENCYCLOPEDIA[0]
                  : MATERIAL_ENCYCLOPEDIA.find((m) => m.category === cat);
              if (firstMatch) setSelectedId(firstMatch.id);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              categoryFilter === cat
                ? 'bg-white dark:bg-emerald-600 text-[#0B192C] dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#0B192C] dark:hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left List */}
        <div className="lg:col-span-4 space-y-2.5">
          {filteredMaterials.map((item) => {
            const active = item.id === activeMaterial.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0B192C] text-white border-[#0B192C] dark:bg-[#11223A] dark:border-emerald-400/60'
                    : 'bg-white dark:bg-[#0B192C] text-[#0B192C] dark:text-slate-100 border-slate-200 dark:border-[#1E3252] hover:border-emerald-500 dark:hover:border-emerald-400'
                }`}
              >
                <div
                  className={`text-xs font-mono ${
                    active ? 'text-emerald-300' : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {item.code} · {item.category}
                </div>
                <div className="font-display text-base font-semibold mt-1">
                  {item.name}
                </div>
                <div
                  className={`text-xs font-mono mt-1 ${
                    active ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.chemicalFormula}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Detail & Comparison */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-[#1E3252]">
              <div>
                <p className="text-xs font-mono text-emerald-700 dark:text-emerald-300">
                  {activeMaterial.code} · {activeMaterial.recyclabilityTier}
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C] dark:text-white mt-1">
                  {activeMaterial.name}
                </h2>
              </div>
              <div className="font-mono text-sm bg-slate-100 dark:bg-[#0F2138] dark:border dark:border-[#243B5E] px-3.5 py-2 rounded-lg text-[#0B192C] dark:text-emerald-300">
                {activeMaterial.chemicalFormula}
              </div>
            </div>

            {/* Key Scientific Specs Table */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#243B5E]">
                <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Density Range
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#0B192C] dark:text-white tabular-nums">
                  {activeMaterial.densityRange}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#243B5E]">
                <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Thermal Transitions
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#0B192C] dark:text-white tabular-nums">
                  {activeMaterial.thermalBehavior}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#243B5E]">
                <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Degradation Timescale
                </p>
                <p className="mt-1 text-sm text-[#0B192C] dark:text-slate-100">
                  {activeMaterial.degradationRange}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30">
                <p className="text-xs font-mono uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Recycling Energy Balance
                </p>
                <p className="mt-1 text-sm font-medium text-[#0B192C] dark:text-emerald-100">
                  {activeMaterial.recyclingEnergySavings}
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Molecular Architecture
                </h3>
                <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                  {activeMaterial.molecularSummary}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Industrial Recovery &amp; Reprocessing Sequence
                </h3>
                <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                  {activeMaterial.recyclingProcess}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Environmental &amp; Ecotoxicological Effects
                </h3>
                <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                  {activeMaterial.environmentalImpact}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-amber-800 dark:text-amber-300 mb-2">
                  Contamination &amp; Sorting Failure Modes
                </h3>
                <ul className="space-y-2">
                  {activeMaterial.contaminationRisks.map((risk) => (
                    <li
                      key={risk}
                      className="text-sm text-slate-700 dark:text-amber-100 bg-amber-50/60 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/35 rounded-lg px-3.5 py-2.5"
                    >
                      {risk}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Interactive Material Radar Comparison */}
          <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#0B192C] dark:text-white">
                  Multi-Parameter Material Comparison
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Relative engineering indices (0–100 scale) comparing{' '}
                  {activeMaterial.code} against a reference material.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="compare-material"
                  className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
                >
                  Compare with:
                </label>
                <select
                  id="compare-material"
                  value={compareId}
                  onChange={(e) => setCompareId(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] rounded-lg text-[#0B192C] dark:text-slate-100"
                >
                  {MATERIAL_ENCYCLOPEDIA.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-6">
                <SpiderRadarChart
                  primary={activeMaterial}
                  secondary={compareMaterial}
                />
                <div className="mt-2 flex items-center justify-center gap-6 text-xs">
                  <span className="inline-flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-medium">
                    <span className="w-3 h-0.5 bg-emerald-600 dark:bg-emerald-400 inline-block" />
                    {activeMaterial.code}
                  </span>
                  <span className="inline-flex items-center gap-2 text-[#0B192C] dark:text-sky-300 font-medium">
                    <span className="w-3 h-0.5 border-t-2 border-dashed border-[#0B192C] dark:border-sky-400 inline-block" />
                    {compareMaterial.code}
                  </span>
                </div>
              </div>

              <div className="md:col-span-6">
                <table className="w-full text-xs sm:text-sm border border-slate-200 dark:border-[#1E3252] rounded-lg overflow-hidden">
                  <thead className="bg-slate-50 dark:bg-[#0F2138] text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2 px-3 text-left font-medium">Index</th>
                      <th className="py-2 px-3 text-right font-mono">
                        {activeMaterial.code}
                      </th>
                      <th className="py-2 px-3 text-right font-mono">
                        {compareMaterial.code}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#1E3252] font-mono tabular-nums">
                    <tr>
                      <td className="py-2 px-3 font-sans text-slate-700 dark:text-slate-300">
                        Circularity Potential
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-300 font-semibold">
                        {activeMaterial.comparisonScores.circularity}
                      </td>
                      <td className="py-2 px-3 text-right text-[#0B192C] dark:text-sky-300">
                        {compareMaterial.comparisonScores.circularity}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-sans text-slate-700 dark:text-slate-300">
                        Embodied Energy Retained
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-300 font-semibold">
                        {activeMaterial.comparisonScores.energyRetention}
                      </td>
                      <td className="py-2 px-3 text-right text-[#0B192C] dark:text-sky-300">
                        {compareMaterial.comparisonScores.energyRetention}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-sans text-slate-700 dark:text-slate-300">
                        Marine Persistence Risk
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-300 font-semibold">
                        {activeMaterial.comparisonScores.marinePersistence}
                      </td>
                      <td className="py-2 px-3 text-right text-[#0B192C] dark:text-sky-300">
                        {compareMaterial.comparisonScores.marinePersistence}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-sans text-slate-700 dark:text-slate-300">
                        Sorting Complexity
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-300 font-semibold">
                        {activeMaterial.comparisonScores.sortingDifficulty}
                      </td>
                      <td className="py-2 px-3 text-right text-[#0B192C] dark:text-sky-300">
                        {compareMaterial.comparisonScores.sortingDifficulty}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
