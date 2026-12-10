import React, { useState, useMemo } from 'react';
import { Plus, Trash2, Download, Info } from 'lucide-react';
import { DisposalPathway, IMPACT_FACTORS } from '../lib/wastewiseData';

type MaterialKey = keyof typeof IMPACT_FACTORS;

interface WasteStreamEntry {
  id: string;
  material: MaterialKey;
  massKg: number;
  pathway: DisposalPathway;
}

const INITIAL_STREAMS: WasteStreamEntry[] = [
  { id: 's1', material: 'plastic_pet', massKg: 4.5, pathway: 'recycling' },
  { id: 's2', material: 'organic_food', massKg: 12.0, pathway: 'composting' },
  { id: 's3', material: 'aluminum', massKg: 1.8, pathway: 'recycling' },
  { id: 's4', material: 'paper_cardboard', massKg: 7.2, pathway: 'sanitary_landfill' },
];

const PRESETS: Record<string, WasteStreamEntry[]> = {
  'Household Weekly': INITIAL_STREAMS,
  'School Cafeteria Day': [
    { id: 'c1', material: 'organic_food', massKg: 42.0, pathway: 'sanitary_landfill' },
    { id: 'c2', material: 'paper_cardboard', massKg: 15.0, pathway: 'recycling' },
    { id: 'c3', material: 'plastic_pet', massKg: 8.5, pathway: 'sanitary_landfill' },
    { id: 'c4', material: 'aluminum', massKg: 2.2, pathway: 'recycling' },
  ],
  'Office E-Waste Cleanout': [
    { id: 'e1', material: 'ewaste', massKg: 24.0, pathway: 'recycling' },
    { id: 'e2', material: 'paper_cardboard', massKg: 35.0, pathway: 'recycling' },
    { id: 'e3', material: 'plastic_pet', massKg: 5.0, pathway: 'recycling' },
  ],
};

interface ImpactIntelligenceProps {
  embedded?: boolean;
}

export const ImpactIntelligence: React.FC<ImpactIntelligenceProps> = ({
  embedded = false,
}) => {
  const [entries, setEntries] = useState<WasteStreamEntry[]>(INITIAL_STREAMS);
  const [contaminationLossPct, setContaminationLossPct] = useState<number>(8);

  const addRow = () => {
    setEntries((prev) => [
      ...prev,
      {
        id: `row_${Date.now()}`,
        material: 'plastic_pet',
        massKg: 2.0,
        pathway: 'recycling',
      },
    ]);
  };

  const updateRow = (
    id: string,
    patch: Partial<Omit<WasteStreamEntry, 'id'>>
  ) => {
    setEntries((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const nextMaterial = patch.material ?? row.material;
        const allowedPathways = Object.keys(
          IMPACT_FACTORS[nextMaterial].pathways
        ) as DisposalPathway[];
        let nextPathway = patch.pathway ?? row.pathway;
        if (!allowedPathways.includes(nextPathway)) {
          nextPathway = allowedPathways[0];
        }
        return {
          ...row,
          ...patch,
          material: nextMaterial,
          pathway: nextPathway,
        };
      })
    );
  };

  const removeRow = (id: string) => {
    setEntries((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const results = useMemo(() => {
    let totalMassKg = 0;
    let totalCo2eKg = 0;
    let totalEnergyMj = 0;
    let totalWaterL = 0;
    let totalVolumeL = 0;
    let optimalCo2eKg = 0;
    let landfillCo2eKg = 0;

    const perRow = entries.map((entry) => {
      const mat = IMPACT_FACTORS[entry.material];
      const factor =
        mat.pathways[entry.pathway] || Object.values(mat.pathways)[0]!;
      const mass = Math.max(0, Number(entry.massKg) || 0);

      // Contamination penalty applies when recycling/composting diverts contaminated mass to landfill
      const isCircular =
        entry.pathway === 'recycling' ||
        entry.pathway === 'composting' ||
        entry.pathway === 'anaerobic_digestion';
      const landfillFallback = mat.pathways.sanitary_landfill ?? factor;
      const lossFrac = isCircular ? contaminationLossPct / 100 : 0;

      const effectiveCo2Factor =
        factor.co2ePerKg * (1 - lossFrac) +
        landfillFallback.co2ePerKg * lossFrac;

      const co2 = mass * effectiveCo2Factor;
      const energy = mass * factor.energyMjPerKg * (1 - lossFrac);
      const water = mass * factor.waterLitersPerKg * (1 - lossFrac);
      const volume =
        mass *
        (factor.landfillVolumeLitersPerKg * (1 - lossFrac) +
          landfillFallback.landfillVolumeLitersPerKg * lossFrac);

      // Benchmark extremes
      const bestFactor = Object.values(mat.pathways).reduce((best, curr) =>
        curr.co2ePerKg < best.co2ePerKg ? curr : best
      );
      const worstFactor = Object.values(mat.pathways).reduce((worst, curr) =>
        curr.co2ePerKg > worst.co2ePerKg ? curr : worst
      );

      totalMassKg += mass;
      totalCo2eKg += co2;
      totalEnergyMj += energy;
      totalWaterL += water;
      totalVolumeL += volume;
      optimalCo2eKg += mass * bestFactor.co2ePerKg;
      landfillCo2eKg += mass * worstFactor.co2ePerKg;

      return {
        ...entry,
        materialName: mat.name,
        pathwayLabel: factor.label,
        co2,
        energy,
        water,
        volume,
      };
    });

    return {
      totalMassKg,
      totalCo2eKg,
      totalEnergyMj,
      totalWaterL,
      totalVolumeL,
      optimalCo2eKg,
      landfillCo2eKg,
      perRow,
    };
  }, [entries, contaminationLossPct]);

  const exportCsv = () => {
    const header = [
      'Material',
      'Mass (kg)',
      'Disposal Pathway',
      'Net GHG (kg CO2e)',
      'Net Energy (MJ)',
      'Net Water (L)',
      'Landfill Volume (L)',
    ];
    const lines = [
      header.join(','),
      ...results.perRow.map((r) =>
        [
          `"${r.materialName}"`,
          r.massKg.toFixed(2),
          `"${r.pathwayLabel}"`,
          r.co2.toFixed(2),
          r.energy.toFixed(2),
          r.water.toFixed(2),
          r.volume.toFixed(2),
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cleanwise-impact-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxAbsCo2 = Math.max(
    1,
    Math.abs(results.optimalCo2eKg),
    Math.abs(results.landfillCo2eKg),
    Math.abs(results.totalCo2eKg),
    ...results.perRow.map((r) => Math.abs(r.co2))
  );

  return (
    <div className={embedded ? 'space-y-2' : 'max-w-7xl mx-auto px-4 sm:px-6 py-10'}>
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
        <div className="max-w-3xl">
          <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
            Supporting Tool · Lifecycle Carbon, Energy &amp; Water Modeling
          </p>
          {embedded ? (
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C] dark:text-white">
              Environmental Impact Calculator
            </h2>
          ) : (
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B192C] dark:text-white">
              Environmental Impact Calculator
            </h1>
          )}
          <p className="mt-2.5 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Quantify estimated greenhouse gas emissions, embodied energy
            savings, and landfill displacement across waste streams using
            transparent US EPA WARM v16 and IPCC reference factors.
          </p>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0B192C] hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Download CSV Report
        </button>
      </div>

      {/* Presets & Contamination Slider */}
      <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5 mb-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
            Load Audit Preset:
          </span>
          {Object.keys(PRESETS).map((presetKey) => (
            <button
              key={presetKey}
              type="button"
              onClick={() => setEntries(PRESETS[presetKey])}
              className="px-3 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-[#0F2138] hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-emerald-800 dark:hover:text-emerald-300 text-[#0B192C] dark:text-slate-100 border border-slate-200 dark:border-[#243B5E] rounded-md transition-colors cursor-pointer"
            >
              {presetKey}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 min-w-[260px]">
          <label
            htmlFor="contamination-slider"
            className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap"
          >
            MRF Contamination Loss:
            <span className="ml-1.5 font-mono font-semibold text-[#0B192C] dark:text-white tabular-nums">
              {contaminationLossPct}%
            </span>
          </label>
          <input
            id="contamination-slider"
            type="range"
            min={0}
            max={40}
            value={contaminationLossPct}
            onChange={(e) => setContaminationLossPct(Number(e.target.value))}
            className="flex-1 accent-emerald-600 cursor-pointer"
          />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5">
          <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Total Mass Modeled
          </p>
          <p className="mt-2 font-mono tabular-nums text-3xl font-bold text-[#0B192C] dark:text-white">
            {results.totalMassKg.toFixed(1)}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">kg</span>
          </p>
        </div>

        <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5">
          <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Net GHG Balance
          </p>
          <p
            className={`mt-2 font-mono tabular-nums text-3xl font-bold ${
              results.totalCo2eKg <= 0
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {results.totalCo2eKg > 0 ? '+' : ''}
            {results.totalCo2eKg.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">kg CO₂e</span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Negative values indicate net avoided emissions
          </p>
        </div>

        <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5">
          <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Embodied Energy Balance
          </p>
          <p
            className={`mt-2 font-mono tabular-nums text-3xl font-bold ${
              results.totalEnergyMj <= 0
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {results.totalEnergyMj > 0 ? '+' : ''}
            {results.totalEnergyMj.toFixed(1)}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">MJ</span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Equivalent to {(Math.abs(results.totalEnergyMj) / 3.6).toFixed(1)}{' '}
            kWh {results.totalEnergyMj <= 0 ? 'saved' : 'expended'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5">
          <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Landfill Space Consumed
          </p>
          <p className="mt-2 font-mono tabular-nums text-3xl font-bold text-[#0B192C] dark:text-white">
            {results.totalVolumeL.toFixed(1)}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">Liters</span>
          </p>
        </div>
      </div>

      {/* Input Table + Dynamic Visual Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white">
              Waste Stream Inventory
            </h2>
            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-500/40 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Stream
            </button>
          </div>

          <div className="space-y-3">
            {entries.map((row) => {
              const availablePathways = Object.entries(
                IMPACT_FACTORS[row.material].pathways
              ) as [DisposalPathway, { label: string }][];

              return (
                <div
                  key={row.id}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-[#243B5E] bg-slate-50/60 dark:bg-[#0F2138] grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                >
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-mono text-slate-500 dark:text-slate-400 mb-1">
                      Material
                    </label>
                    <select
                      value={row.material}
                      onChange={(e) =>
                        updateRow(row.id, {
                          material: e.target.value as MaterialKey,
                        })
                      }
                      className="w-full px-2.5 py-2 text-xs font-medium bg-white dark:bg-[#0B192C] text-[#0B192C] dark:text-slate-100 border border-slate-300 dark:border-[#243B5E] rounded-md"
                    >
                      {Object.entries(IMPACT_FACTORS).map(([key, val]) => (
                        <option key={key} value={key}>
                          {val.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-mono text-slate-500 dark:text-slate-400 mb-1">
                      Mass (kg)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      step={0.1}
                      value={row.massKg}
                      onChange={(e) =>
                        updateRow(row.id, {
                          massKg: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white dark:bg-[#0B192C] text-[#0B192C] dark:text-slate-100 border border-slate-300 dark:border-[#243B5E] rounded-md"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-mono text-slate-500 dark:text-slate-400 mb-1">
                      Pathway
                    </label>
                    <select
                      value={row.pathway}
                      onChange={(e) =>
                        updateRow(row.id, {
                          pathway: e.target.value as DisposalPathway,
                        })
                      }
                      className="w-full px-2.5 py-2 text-xs font-medium bg-white dark:bg-[#0B192C] text-[#0B192C] dark:text-slate-100 border border-slate-300 dark:border-[#243B5E] rounded-md"
                    >
                      {availablePathways.map(([pKey, pVal]) => (
                        <option key={pKey} value={pKey}>
                          {pVal.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-0">
                    <button
                      type="button"
                      onClick={() => removeRow(row.id)}
                      aria-label="Remove stream"
                      className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Dynamic SVG Divergence Graph */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6">
            <h2 className="font-display text-lg font-semibold text-[#0B192C] dark:text-white mb-1">
              Scenario Comparison (kg CO₂e)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
              Zero line separates net carbon credits (left, emerald) from net
              carbon emissions (right, rose).
            </p>

            <div className="space-y-4">
              {[
                {
                  label: '100% Optimal Recovery Benchmark',
                  value: results.optimalCo2eKg,
                },
                {
                  label: 'Your Current Disposal Scenario',
                  value: results.totalCo2eKg,
                },
                {
                  label: 'Worst-Case Unmanaged Baseline',
                  value: results.landfillCo2eKg,
                },
              ].map((bar) => {
                const widthPct = Math.min(
                  100,
                  (Math.abs(bar.value) / maxAbsCo2) * 50
                );
                const isCredit = bar.value <= 0;
                return (
                  <div key={bar.label}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#0B192C] dark:text-slate-200">
                        {bar.label}
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          isCredit
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {bar.value > 0 ? '+' : ''}
                        {bar.value.toFixed(2)} kg CO₂e
                      </span>
                    </div>
                    <div className="relative h-6 bg-slate-100 dark:bg-[#0F2138] rounded-md overflow-hidden border border-slate-200 dark:border-[#243B5E]">
                      <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-400 dark:bg-slate-500 z-10" />
                      <div
                        className={`absolute top-1 bottom-1 rounded-sm transition-all duration-200 ${
                          isCredit ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-rose-600 dark:bg-rose-500'
                        }`}
                        style={{
                          width: `${widthPct}%`,
                          left: isCredit ? `${50 - widthPct}%` : '50%',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 pt-5 border-t border-slate-200 dark:border-[#1E3252]">
              <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                Stream-by-Stream Contribution
              </h3>
              <div className="space-y-2.5">
                {results.perRow.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-[#1E3252] last:border-0"
                  >
                    <div className="truncate pr-3">
                      <span className="font-medium text-[#0B192C] dark:text-slate-100">
                        {r.materialName}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 ml-1.5">
                        ({r.massKg} kg)
                      </span>
                    </div>
                    <span
                      className={`font-mono tabular-nums font-semibold shrink-0 ${
                        r.co2 <= 0
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {r.co2 > 0 ? '+' : ''}
                      {r.co2.toFixed(2)} kg CO₂e
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-slate-50 dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">
              <Info className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              Transparent Scientific Assumptions
            </div>
            <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <li>
                · Emission and embodied-energy factors follow US EPA WARM v16
                and IPCC 2019 Waste Chapter virgin-material displacement
                accounting.
              </li>
              <li>
                · Recycling credits assume secondary scrap offsets virgin
                production; actual net impact depends on regional electric grid
                mix and haul distances (excluded here).
              </li>
              <li>
                · Contamination loss slider simulates MRF bale rejection routing
                contaminated material to sanitary landfill.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
