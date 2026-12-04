import React, { useState, useMemo } from 'react';
import { MATERIAL_ENCYCLOPEDIA, MaterialScienceEntry } from '../lib/wastewiseData';
import type { WasteCategory } from '../types';

const CATEGORIES: ('All' | WasteCategory)[] = [
  'All',
  'Plastic Polymer',
  'Metal',
  'Glass',
  'Paper & Cardboard',
  'Electronic Waste',
  'Organic',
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
            stroke="#CBD5E1"
            strokeWidth="1"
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
              stroke="#CBD5E1"
              strokeWidth="1"
            />
            <text
              x={labelPt.x}
              y={labelPt.y}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-slate-600 font-mono text-[9px] font-semibold"
            >
              {axis.label}
            </text>
          </g>
        );
      })}

      <polygon
        points={polygonPoints(secondary.comparisonScores)}
        fill="rgba(11, 25, 44, 0.12)"
        stroke="#0B192C"
        strokeWidth="1.75"
        strokeDasharray="4 3"
      />
      <polygon
        points={polygonPoints(primary.comparisonScores)}
        fill="rgba(5, 150, 105, 0.24)"
        stroke="#059669"
        strokeWidth="2"
      />
    </svg>
  );
}

export const WasteScienceExplorer: React.FC = () => {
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
    MATERIAL_ENCYCLOPEDIA[4];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="max-w-3xl mb-8">
        <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 mb-2">
          Module 02 · Material Chemistry &amp; Engineering Reference
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B192C]">
          Waste Science Explorer
        </h1>
        <p className="mt-2.5 text-base text-slate-600 leading-relaxed">
          Investigate molecular structures, thermal melting transitions,
          degradation kinetics, and industrial recovery workflows across plastic
          polymers, metals, glass, cellulose fibers, organics, and e-waste.
        </p>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg overflow-x-auto mb-8 w-fit max-w-full">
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
                ? 'bg-white text-[#0B192C] shadow-sm'
                : 'text-slate-600 hover:text-[#0B192C]'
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
                    ? 'bg-[#0B192C] text-white border-[#0B192C]'
                    : 'bg-white text-[#0B192C] border-slate-200 hover:border-emerald-500'
                }`}
              >
                <div
                  className={`text-xs font-mono ${
                    active ? 'text-emerald-300' : 'text-emerald-700'
                  }`}
                >
                  {item.code} · {item.category}
                </div>
                <div className="font-display text-base font-semibold mt-1">
                  {item.name}
                </div>
                <div
                  className={`text-xs font-mono mt-1 ${
                    active ? 'text-slate-300' : 'text-slate-500'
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
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
              <div>
                <p className="text-xs font-mono text-emerald-700">
                  {activeMaterial.code} · {activeMaterial.recyclabilityTier}
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C] mt-1">
                  {activeMaterial.name}
                </h2>
              </div>
              <div className="font-mono text-sm bg-slate-100 px-3.5 py-2 rounded-lg text-[#0B192C]">
                {activeMaterial.chemicalFormula}
              </div>
            </div>

            {/* Key Scientific Specs Table */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-xs font-mono uppercase tracking-wider text-slate-500">
                  Density Range
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#0B192C] tabular-nums">
                  {activeMaterial.densityRange}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-xs font-mono uppercase tracking-wider text-slate-500">
                  Thermal Transitions
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#0B192C] tabular-nums">
                  {activeMaterial.thermalBehavior}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-xs font-mono uppercase tracking-wider text-slate-500">
                  Degradation Timescale
                </p>
                <p className="mt-1 text-sm text-[#0B192C]">
                  {activeMaterial.degradationRange}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-emerald-50/70 border border-emerald-200">
                <p className="text-xs font-mono uppercase tracking-wider text-emerald-800">
                  Recycling Energy Balance
                </p>
                <p className="mt-1 text-sm font-medium text-[#0B192C]">
                  {activeMaterial.recyclingEnergySavings}
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-1.5">
                  Molecular Architecture
                </h3>
                <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                  {activeMaterial.molecularSummary}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-1.5">
                  Industrial Recovery &amp; Reprocessing Sequence
                </h3>
                <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                  {activeMaterial.recyclingProcess}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 mb-1.5">
                  Environmental &amp; Ecotoxicological Effects
                </h3>
                <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                  {activeMaterial.environmentalImpact}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-amber-800 mb-2">
                  Contamination &amp; Sorting Failure Modes
                </h3>
                <ul className="space-y-2">
                  {activeMaterial.contaminationRisks.map((risk) => (
                    <li
                      key={risk}
                      className="text-sm text-slate-700 bg-amber-50/60 border border-amber-200 rounded-lg px-3.5 py-2.5"
                    >
                      {risk}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Interactive Material Radar Comparison */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#0B192C]">
                  Multi-Parameter Material Comparison
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Relative engineering indices (0–100 scale) comparing{' '}
                  {activeMaterial.code} against a reference material.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="compare-material"
                  className="text-xs font-medium text-slate-600 whitespace-nowrap"
                >
                  Compare with:
                </label>
                <select
                  id="compare-material"
                  value={compareId}
                  onChange={(e) => setCompareId(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg text-[#0B192C]"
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
                  <span className="inline-flex items-center gap-2 text-emerald-800 font-medium">
                    <span className="w-3 h-0.5 bg-emerald-600 inline-block" />
                    {activeMaterial.code}
                  </span>
                  <span className="inline-flex items-center gap-2 text-[#0B192C] font-medium">
                    <span className="w-3 h-0.5 border-t-2 border-dashed border-[#0B192C] inline-block" />
                    {compareMaterial.code}
                  </span>
                </div>
              </div>

              <div className="md:col-span-6">
                <table className="w-full text-xs sm:text-sm border border-slate-200 rounded-lg overflow-hidden">
                  <thead className="bg-slate-50 text-slate-600">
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
                  <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                    <tr>
                      <td className="py-2 px-3 font-sans text-slate-700">
                        Circularity Potential
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-700 font-semibold">
                        {activeMaterial.comparisonScores.circularity}
                      </td>
                      <td className="py-2 px-3 text-right text-[#0B192C]">
                        {compareMaterial.comparisonScores.circularity}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-sans text-slate-700">
                        Embodied Energy Retained
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-700 font-semibold">
                        {activeMaterial.comparisonScores.energyRetention}
                      </td>
                      <td className="py-2 px-3 text-right text-[#0B192C]">
                        {compareMaterial.comparisonScores.energyRetention}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-sans text-slate-700">
                        Marine Persistence Risk
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-700 font-semibold">
                        {activeMaterial.comparisonScores.marinePersistence}
                      </td>
                      <td className="py-2 px-3 text-right text-[#0B192C]">
                        {compareMaterial.comparisonScores.marinePersistence}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-sans text-slate-700">
                        Sorting Complexity
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-700 font-semibold">
                        {activeMaterial.comparisonScores.sortingDifficulty}
                      </td>
                      <td className="py-2 px-3 text-right text-[#0B192C]">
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
    </div>
  );
};
