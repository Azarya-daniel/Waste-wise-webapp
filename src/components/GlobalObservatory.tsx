import React, { useState, useMemo } from 'react';
import {
  VERIFIED_GLOBAL_COMPOSITION,
  VERIFIED_REGIONAL_GENERATION,
  VERIFIED_TREATMENT_GLOBAL,
} from '../lib/wastewiseData';
import type { WasteReportRecord } from '../types';

interface GlobalObservatoryProps {
  communityReports: WasteReportRecord[];
  embedded?: boolean;
}

export const GlobalObservatory: React.FC<GlobalObservatoryProps> = ({
  communityReports,
  embedded = false,
}) => {
  const [scenarioRecoveryPct, setScenarioRecoveryPct] = useState<number>(38);

  const communityStats = useMemo(() => {
    const byCategory: Record<string, number> = {};
    let resolved = 0;
    let highSeverity = 0;

    communityReports.forEach((rep) => {
      byCategory[rep.category] = (byCategory[rep.category] || 0) + 1;
      if (rep.status === 'Resolved') resolved += 1;
      if (rep.severity === 'High') highSeverity += 1;
    });

    return {
      total: communityReports.length,
      resolved,
      highSeverity,
      byCategory: Object.entries(byCategory).sort((a, b) => b[1] - a[1]),
    };
  }, [communityReports]);

  // Illustrative diversion model based on 2.01B tonnes World Bank global baseline
  const globalBaselineTonnesB = 2.01;
  const currentRecoveryTonnesB = globalBaselineTonnesB * 0.19;
  const modeledRecoveryTonnesB =
    globalBaselineTonnesB * (scenarioRecoveryPct / 100);
  const additionalDivertedB = Math.max(
    0,
    modeledRecoveryTonnesB - currentRecoveryTonnesB
  );

  return (
    <div className={embedded ? 'space-y-10' : 'max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-10'}>
      <div className="max-w-3xl">
        <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-2">
          Supporting View · Provenance-Labeled Environmental Data Dashboard
        </p>
        {embedded ? (
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C] dark:text-white">
            Global Waste Observatory
          </h2>
        ) : (
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B192C] dark:text-white">
            Global Waste Observatory
          </h1>
        )}
        <p className="mt-2.5 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          Compare verified World Bank &amp; UNEP municipal waste baselines, live
          user-submitted WasteWatch field reports, and clearly marked
          illustrative diversion models.
        </p>
      </div>

      {/* Data Provenance Legend */}
      <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs transition-colors">
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#1E3252]">
          <p className="font-mono font-semibold text-[#0B192C] dark:text-white">
            01. Verified Global Datasets
          </p>
          <p className="text-slate-600 dark:text-slate-300 mt-1">
            Published figures from World Bank <em>What a Waste 2.0</em> and UNEP
            Global Waste Management Outlook baselines.
          </p>
        </div>
        <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30">
          <p className="font-mono font-semibold text-emerald-900 dark:text-emerald-300">
            02. Live User-Submitted Data
          </p>
          <p className="text-emerald-950/80 dark:text-emerald-200/85 mt-1">
            Real-time aggregations computed directly from verified WasteWatch
            Community Firestore records.
          </p>
        </div>
        <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30">
          <p className="font-mono font-semibold text-amber-900 dark:text-amber-300">
            03. Illustrative Demonstration Model
          </p>
          <p className="text-amber-950/80 dark:text-amber-200/85 mt-1">
            Interactive scenario sliders illustrating proportional global
            diversion magnitude—not a predictive forecast.
          </p>
        </div>
      </div>

      {/* Section 1: Verified Global Datasets */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Global Waste Composition */}
        <div className="lg:col-span-6 bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 transition-colors">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Verified Dataset · World Bank What a Waste 2.0
              </p>
              <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mt-0.5">
                Global Municipal Waste Composition (%)
              </h2>
            </div>
          </div>

          <div className="space-y-3.5">
            {VERIFIED_GLOBAL_COMPOSITION.map((row) => (
              <div key={row.category}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-[#0B192C] dark:text-slate-200">
                    {row.category}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#0B192C] dark:text-slate-100">
                    {row.sharePct}%
                  </span>
                </div>
                <div className="h-3 bg-slate-100 dark:bg-[#0F2138] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0B192C] dark:bg-sky-400 rounded-full"
                    style={{ width: `${row.sharePct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Global Treatment & Disposal Methods */}
        <div className="lg:col-span-6 bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 transition-colors">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Verified Dataset · Global Treatment Distribution
          </p>
          <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mt-0.5 mb-5">
            How Global Municipal Waste Is Managed (%)
          </h2>

          <div className="space-y-3.5">
            {VERIFIED_TREATMENT_GLOBAL.map((row) => (
              <div key={row.method}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-[#0B192C] dark:text-slate-200">
                    {row.method}
                    <span className="text-slate-500 dark:text-slate-400 ml-1.5">· {row.tier}</span>
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#0B192C] dark:text-slate-100">
                    {row.sharePct}%
                  </span>
                </div>
                <div className="h-3 bg-slate-100 dark:bg-[#0F2138] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      row.tier === 'Circular'
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : row.tier === 'High Risk'
                        ? 'bg-rose-600 dark:bg-rose-500'
                        : 'bg-slate-600 dark:bg-slate-400'
                    }`}
                    style={{ width: `${row.sharePct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Regional Generation Table */}
      <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 transition-colors">
        <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Verified Dataset · Regional Municipal Waste Output
        </p>
        <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mt-0.5 mb-4">
          Regional Total Output &amp; Per-Capita Generation
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-[#1E3252] text-xs font-mono uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2.5 pr-4">World Region</th>
                <th className="py-2.5 px-4 text-right">Annual Output (Mt)</th>
                <th className="py-2.5 px-4 text-right">
                  Per Capita (kg/day)
                </th>
                <th className="py-2.5 pl-4 w-1/3">Relative Volume</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E3252]">
              {VERIFIED_REGIONAL_GENERATION.map((reg) => (
                <tr key={reg.region}>
                  <td className="py-3 pr-4 font-medium text-[#0B192C] dark:text-slate-100">
                    {reg.region}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {reg.tonnesMillions} Mt
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                    {reg.perCapitaKgDay.toFixed(2)}
                  </td>
                  <td className="py-3 pl-4">
                    <div className="h-2.5 bg-slate-100 dark:bg-[#0F2138] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full"
                        style={{
                          width: `${(reg.tonnesMillions / 480) * 100}%`,
                        }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 2 & 3: Live Community Telemetry + Illustrative Diversion Sandbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-6 bg-white dark:bg-[#0B192C] border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-6 transition-colors">
          <p className="text-[11px] font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Live User-Submitted Data · Firestore WasteWatch
          </p>
          <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mt-0.5 mb-5">
            Community Observation Telemetry
          </h2>

          <div className="grid grid-cols-3 gap-4 mb-6">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#1E3252]">
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Total Reports
              </div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#0B192C] dark:text-white mt-1">
                {communityStats.total}
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#1E3252]">
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                High Severity
              </div>
              <div className="font-mono tabular-nums text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1">
                {communityStats.highSeverity}
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#1E3252]">
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Resolved
              </div>
              <div className="font-mono tabular-nums text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                {communityStats.resolved}
              </div>
            </div>
          </div>

          {communityStats.byCategory.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No community reports submitted yet. Add an observation in
              WasteWatch Community to see live category metrics here.
            </p>
          ) : (
            <div className="space-y-2.5">
              {communityStats.byCategory.map(([cat, count]) => (
                <div
                  key={cat}
                  className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-[#1E3252] last:border-0"
                >
                  <span className="font-medium text-[#0B192C] dark:text-slate-200">{cat}</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                    {count} reports
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-slate-50 dark:bg-[#0B192C] text-[#0B192C] dark:text-white border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 transition-colors">
          <p className="text-[11px] font-mono uppercase tracking-wider text-amber-700 dark:text-amber-300">
            Illustrative Demonstration Model (Non-Predictive)
          </p>
          <h2 className="font-display text-lg font-semibold mt-0.5 mb-2">
            Global Circular Recovery Scale Explorer
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
            Adjust the hypothetical global recycling &amp; composting rate below
            to visualize how much of the verified 2.01B-tonne municipal waste
            baseline would shift out of landfills and open dumps.
          </p>

          <div className="mb-6">
            <div className="flex justify-between text-xs mb-2">
              <span className="text-slate-700 dark:text-slate-300">
                Target Global Recycling &amp; Composting Rate
              </span>
              <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300">
                {scenarioRecoveryPct}%
              </span>
            </div>
            <input
              type="range"
              min={19}
              max={75}
              value={scenarioRecoveryPct}
              onChange={(e) => setScenarioRecoveryPct(Number(e.target.value))}
              className="w-full accent-emerald-600 dark:accent-emerald-500 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1">
              <span>Current Baseline (19%)</span>
              <span>Ambitious Circular Target (75%)</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-[#1E3252]">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Total Recovered Mass
              </div>
              <div className="font-mono tabular-nums text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
                {modeledRecoveryTonnesB.toFixed(2)}B t
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Additional Mass Diverted
              </div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#0B192C] dark:text-white mt-1">
                +{additionalDivertedB.toFixed(2)}B t
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
