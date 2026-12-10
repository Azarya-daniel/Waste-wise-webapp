import React, { useState, useEffect } from 'react';
import { Play, Pause, SkipForward, RotateCcw, AlertTriangle } from 'lucide-react';

type SimMaterialId = 'pet' | 'aluminum' | 'cardboard' | 'organic' | 'glass';
type SimProcessId = 'recycling' | 'composting' | 'reuse' | 'landfill';

interface ProcessStage {
  title: string;
  mechanism: string;
  chemistryOrPhysics: string;
  massRetentionPct: number;
}

interface SimScenario {
  materialName: string;
  processName: string;
  viable: boolean;
  viabilityNote: string;
  stages: ProcessStage[];
}

const MATERIAL_OPTIONS: { id: SimMaterialId; label: string }[] = [
  { id: 'pet', label: 'PET (#1) Plastic Bottle' },
  { id: 'aluminum', label: 'Aluminum Beverage Can' },
  { id: 'cardboard', label: 'Corrugated Cardboard' },
  { id: 'organic', label: 'Food & Yard Organics' },
  { id: 'glass', label: 'Soda-Lime Glass Bottle' },
];

const PROCESS_OPTIONS: { id: SimProcessId; label: string }[] = [
  { id: 'recycling', label: 'Industrial Recycling' },
  { id: 'composting', label: 'Aerobic Composting' },
  { id: 'reuse', label: 'Sanitized Reuse Loop' },
  { id: 'landfill', label: 'Sanitary Landfill Disposal' },
];

function getSimulationScenario(
  material: SimMaterialId,
  process: SimProcessId,
  contaminationPct: number,
  moisturePct: number
): SimScenario {
  const cleanFactor = Math.max(0.4, 1 - contaminationPct / 100);

  if (material === 'pet' && process === 'recycling') {
    return {
      materialName: 'PET (#1) Plastic Bottle',
      processName: 'Mechanical NIR + Solid-State Polycondensation',
      viable: true,
      viabilityNote:
        'Thermoplastic ester bonds allow remelting, though polymer chain length decreases slightly per melt cycle.',
      stages: [
        {
          title: '01. Near-Infrared (NIR) Optical Sorting',
          mechanism:
            '900–1700 nm NIR spectroscopy identifies aromatic terephthalate ester bands within milliseconds, firing air jets to separate PET from PVC and PP.',
          chemistryOrPhysics: 'Vibrational C=O & aromatic C–H overtone absorption',
          massRetentionPct: Math.round(96 * cleanFactor),
        },
        {
          title: '02. Hot Caustic Wash & Density Sink-Float',
          mechanism:
            'Granulated flakes enter an 85 °C NaOH bath; PET (ρ ≈ 1.38 g/cm³) sinks while polyolefin HDPE/PP caps (ρ ≈ 0.91–0.96 g/cm³) float away.',
          chemistryOrPhysics: 'Archimedean density separation (Δρ ≈ 0.42 g/cm³)',
          massRetentionPct: Math.round(89 * cleanFactor),
        },
        {
          title: '03. Vacuum Drying & Melt Extrusion',
          mechanism:
            'Flakes are dried to < 50 ppm water before melting at 265 °C to prevent water molecules from cleaving ester linkages (hydrolysis).',
          chemistryOrPhysics: 'Suppression of hydrolytic chain scission',
          massRetentionPct: Math.round(85 * cleanFactor),
        },
        {
          title: '04. Solid-State Polycondensation (SSP)',
          mechanism:
            'Amorphous pellets are heated under vacuum below Tm (~210 °C), driving off ethylene glycol to re-lengthen polymer chains to food-grade rPET.',
          chemistryOrPhysics: 'Transesterification & intrinsic viscosity restoration',
          massRetentionPct: Math.round(82 * cleanFactor),
        },
      ],
    };
  }

  if (material === 'aluminum' && process === 'recycling') {
    return {
      materialName: 'Aluminum Beverage Can',
      processName: 'Eddy-Current Separation & Closed-Loop Remelt',
      viable: true,
      viabilityNote:
        'Metallic bonding imposes zero molecular degradation across infinite remelt loops.',
      stages: [
        {
          title: '01. Eddy-Current Non-Ferrous Ejection',
          mechanism:
            'A high-speed rotating magnetic rotor induces opposing Lorentz currents in aluminum cans, launching them over a splitter wall.',
          chemistryOrPhysics: 'Faraday induction & repulsive eddy-current torque',
          massRetentionPct: Math.round(98 * cleanFactor),
        },
        {
          title: '02. Shredding & Thermal Decoating (500 °C)',
          mechanism:
            'Shredded chips pass through a controlled kiln that volatilizes exterior ink and internal epoxy barrier coatings before melting.',
          chemistryOrPhysics: 'Pyrolytic lacquer volatilization below 660 °C melt',
          massRetentionPct: Math.round(94 * cleanFactor),
        },
        {
          title: '03. Reverberatory Furnace Melting (750 °C)',
          mechanism:
            'Submerged vortex melting minimizes surface oxidation (dross formation) while alloying Mg/Mn composition is balanced.',
          chemistryOrPhysics: 'Al₂O₃ skim separation + 95% energy savings vs. ore',
          massRetentionPct: Math.round(92 * cleanFactor),
        },
        {
          title: '04. Ingot Casting & Cold Rolling',
          mechanism:
            'Molten aluminum casts into rolling ingots, returning to beverage can sheet within ~60 days.',
          chemistryOrPhysics: 'Face-centered cubic crystal grain recrystallization',
          massRetentionPct: Math.round(91 * cleanFactor),
        },
      ],
    };
  }

  if (material === 'organic' && process === 'composting') {
    const aerationPenalty = moisturePct > 70 || moisturePct < 35 ? 0.78 : 1;
    return {
      materialName: 'Food & Yard Organics',
      processName: 'Thermophilic Aerobic Windrow Composting',
      viable: true,
      viabilityNote:
        moisturePct > 70
          ? 'Excess moisture (>70%) displaces pore oxygen, slowing aerobic microbes and risking odor/methane pockets.'
          : moisturePct < 35
          ? 'Low moisture (<35%) stalls microbial enzyme transport; add water to reach the 45–60% target window.'
          : 'Moisture sits inside the optimal 45–60% aerobic microbial activity zone.',
      stages: [
        {
          title: '01. C:N Blending & Mesophilic Initiation (20–40 °C)',
          mechanism:
            'Nitrogen-rich food scraps are blended with dry woody browns (target C:N ≈ 25–30:1); mesophilic bacteria colonize simple sugars.',
          chemistryOrPhysics: 'Aerobic respiration: C₆H₁₂O₆ + 6O₂ → 6CO₂ + 6H₂O + heat',
          massRetentionPct: Math.round(95 * cleanFactor * aerationPenalty),
        },
        {
          title: '02. Thermophilic Peak (55–65 °C)',
          mechanism:
            'Microbial metabolic heat self-insulates the pile above 55 °C for ≥3 days, inactivating weed seeds and human/plant pathogens.',
          chemistryOrPhysics: 'Thermophilic actinomycetes & protease/cellulase activity',
          massRetentionPct: Math.round(72 * cleanFactor * aerationPenalty),
        },
        {
          title: '03. Active Turning & Moisture Regulation',
          mechanism:
            'Mechanical turning restores interstitial O₂ (>10%) so decomposition avoids anoxic methanogenesis.',
          chemistryOrPhysics: 'Preventing archaeal CH₄ formation via O₂ diffusion',
          massRetentionPct: Math.round(58 * cleanFactor * aerationPenalty),
        },
        {
          title: '04. Mesophilic Curing & Humification',
          mechanism:
            'Temperature drops to ambient as fungi break down recalcitrant lignin into stable humic soil aggregates.',
          chemistryOrPhysics: 'Humic acid synthesis & slow-release nutrient chelation',
          massRetentionPct: Math.round(45 * cleanFactor * aerationPenalty),
        },
      ],
    };
  }

  if (process === 'reuse') {
    return {
      materialName: MATERIAL_OPTIONS.find((m) => m.id === material)?.label || '',
      processName: 'Collection, Thermal Sanitization & Direct Refill',
      viable: material === 'glass' || material === 'aluminum' || material === 'pet',
      viabilityNote:
        material === 'cardboard' || material === 'organic'
          ? 'Single-cycle moisture-sensitive fiber or food scraps cannot enter pressurized sanitization refill loops.'
          : 'Bypassing melting/extrusion retains ~100% of original structural geometry.',
      stages: [
        {
          title: '01. Reverse-Logistics Return & Visual Inspection',
          mechanism:
            'Containers return intact; optical cameras reject chipped rims, stress cracks, or foreign chemical odors.',
          chemistryOrPhysics: 'Non-destructive structural integrity screening',
          massRetentionPct: Math.round(94 * cleanFactor),
        },
        {
          title: '02. Alkaline Caustic Sanitization (75–85 °C)',
          mechanism:
            'High-pressure jets remove labels and biofilms without altering bulk glass or polymer crystallinity.',
          chemistryOrPhysics: 'Thermal pathogen inactivation & surfactant wetting',
          massRetentionPct: Math.round(92 * cleanFactor),
        },
        {
          title: '03. Sniff-Test & Rinse Verification',
          mechanism:
            'Photoionization detectors sample bottle headspace for volatile organic residue before refilling.',
          chemistryOrPhysics: 'Parts-per-billion VOC gas sensor screening',
          massRetentionPct: Math.round(91 * cleanFactor),
        },
        {
          title: '04. Direct Product Refill',
          mechanism:
            'Container re-enters distribution, typically achieving 10–25 reuse cycles for thick returnable glass.',
          chemistryOrPhysics: 'Zero remelt thermodynamic loss',
          massRetentionPct: Math.round(90 * cleanFactor),
        },
      ],
    };
  }

  if (process === 'composting' && material !== 'cardboard' && material !== 'organic') {
    return {
      materialName: MATERIAL_OPTIONS.find((m) => m.id === material)?.label || '',
      processName: 'Aerobic Composting Attempt (Incompatible Stream)',
      viable: false,
      viabilityNote:
        'Conventional PET, aluminum, and glass lack enzymatically cleavable natural biopolymer bonds and persist as physical contaminants in finished compost.',
      stages: [
        {
          title: '01. Pile Feedstock Screening',
          mechanism:
            'Non-biodegradable synthetic polymers, metals, or minerals fail microbial enzymatic recognition.',
          chemistryOrPhysics: 'Zero cellulase/protease bond cleavage',
          massRetentionPct: 100,
        },
        {
          title: '02. Thermophilic Phase (No Breakdown)',
          mechanism:
            '60 °C pile heat softens plastics slightly without mineralizing carbon; glass shards remain sharp hazards.',
          chemistryOrPhysics: 'Inert physical persistence inside organic matrix',
          massRetentionPct: 100,
        },
        {
          title: '03. Trommel Screening Rejection',
          mechanism:
            'Mechanical rotary screens reject residual chunks along with adhered compost, increasing landfill waste.',
          chemistryOrPhysics: 'Mechanical size separation failure',
          massRetentionPct: 0,
        },
        {
          title: '04. Soil Quality Degradation Risk',
          mechanism:
            'Tiny fragments passing the screen contaminate agricultural topsoil permanently.',
          chemistryOrPhysics: 'Microplastic / mineral shard soil persistence',
          massRetentionPct: 0,
        },
      ],
    };
  }

  if (process === 'landfill') {
    return {
      materialName: MATERIAL_OPTIONS.find((m) => m.id === material)?.label || '',
      processName: 'Engineered Sanitary Landfill Entombment',
      viable: true,
      viabilityNote:
        'Permanent burial prevents immediate litter dispersal but forfeits embodied material value and risks methane or leachate.',
      stages: [
        {
          title: '01. Compaction & Daily Cover',
          mechanism:
            'Heavy compactors crush waste to ~700–900 kg/m³ and cover cells with soil/tarps to block windblown litter.',
          chemistryOrPhysics: 'Mechanical volume reduction',
          massRetentionPct: 100,
        },
        {
          title: '02. Oxygen Depletion (Weeks to Months)',
          mechanism:
            'Trapped oxygen is rapidly exhausted, shifting buried cell chemistry to anoxic anaerobic conditions.',
          chemistryOrPhysics: 'Redox shift toward methanogenic archaea',
          massRetentionPct: material === 'organic' || material === 'cardboard' ? 68 : 100,
        },
        {
          title: '03. Leachate & Gas Collection',
          mechanism:
            'Percolating rainwater dissolves ions and organics into leachate above HDPE liners; gas wells capture a fraction of CH₄.',
          chemistryOrPhysics: 'Anaerobic decay: organics → ~50% CH₄ + ~50% CO₂',
          massRetentionPct: material === 'organic' || material === 'cardboard' ? 42 : 99,
        },
        {
          title: '04. Long-Term Geochemical Isolation',
          mechanism:
            'Synthetic polymers, glass, and metals remain entombed for centuries with zero circular material recovery.',
          chemistryOrPhysics: 'Zero material loop recovery',
          massRetentionPct: 0,
        },
      ],
    };
  }

  // Fallback for cardboard / glass mechanical recycling
  return {
    materialName: MATERIAL_OPTIONS.find((m) => m.id === material)?.label || '',
    processName:
      material === 'cardboard'
        ? 'Hydrapulping & Cellulose Fiber Recovery'
        : 'Optical Cullet Sorting & Furnace Remelting',
    viable: true,
    viabilityNote:
      material === 'cardboard'
        ? 'Cellulose fibers shorten ~10–15% per repulp cycle; grease contamination prevents hydrogen re-bonding.'
        : 'Color-sorted soda-lime cullet melts cleanly with ~2.5–3% furnace energy saved per 10% cullet.',
    stages: [
      {
        title: '01. MRF Screening & Optical/Magnetic Separation',
        mechanism:
          material === 'cardboard'
            ? 'Disc screens separate flat corrugated sheets from 3D containers.'
            : 'Crushing and optical sensors separate clear flint, amber, and green cullet.',
        chemistryOrPhysics: 'Mechanical + optical wavelength classification',
        massRetentionPct: Math.round(95 * cleanFactor),
      },
      {
        title:
          material === 'cardboard'
            ? '02. Hydrapulping Slurry'
            : '02. Ceramic & Metal Contaminant Removal',
        mechanism:
          material === 'cardboard'
            ? 'Warm water agitates fibers into slurry while centrifugal cleaners eject staples and plastic tape.'
            : 'Eddy currents and X-ray sensors remove bottle caps and high-melting borosilicate ceramics.',
        chemistryOrPhysics:
          material === 'cardboard'
            ? 'Aqueous fiber dispersion & centrifugal hydrocyclone'
            : 'High-density refractory impurity ejection',
        massRetentionPct: Math.round(88 * cleanFactor),
      },
      {
        title:
          material === 'cardboard'
            ? '03. De-Inking & Fiber Refining'
            : '03. Regenerative Glass Furnace (~1,450 °C)',
        mechanism:
          material === 'cardboard'
            ? 'Air-flotation bubbles lift hydrophobic ink particles from hydrophilic cellulose pulp.'
            : 'Cullet fuses into molten silicate network at lower energy than raw sand + soda ash.',
        chemistryOrPhysics:
          material === 'cardboard'
            ? 'Surface tension froth flotation'
            : 'Amorphous SiO₂–Na₂O–CaO melt fusion',
        massRetentionPct: Math.round(82 * cleanFactor),
      },
      {
        title:
          material === 'cardboard'
            ? '04. Pressing & Sheet Drying'
            : '04. Parison Blow Molding',
        mechanism:
          material === 'cardboard'
            ? 'Pressed pulp dries over steam drums, reforming hydrogen bonds across overlapping fibers.'
            : 'Molten gobs are blow-molded and annealed into new food-safe glass bottles.',
        chemistryOrPhysics:
          material === 'cardboard'
            ? 'Inter-fiber O–H···O hydrogen bonding'
            : 'Controlled annealing to relieve thermal stress',
        massRetentionPct: Math.round(80 * cleanFactor),
      },
    ],
  };
}

interface WasteTransformationSimulatorProps {
  embedded?: boolean;
}

export const WasteTransformationSimulator: React.FC<WasteTransformationSimulatorProps> = ({
  embedded = false,
}) => {
  const [material, setMaterial] = useState<SimMaterialId>('pet');
  const [process, setProcess] = useState<SimProcessId>('recycling');
  const [contaminationPct, setContaminationPct] = useState<number>(6);
  const [moisturePct, setMoisturePct] = useState<number>(52);
  const [activeStageIdx, setActiveStageIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const scenario = getSimulationScenario(
    material,
    process,
    contaminationPct,
    moisturePct
  );

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setActiveStageIdx((prev) => {
        if (prev >= scenario.stages.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1800);
    return () => window.clearInterval(timer);
  }, [isPlaying, scenario.stages.length]);

  const currentStage = scenario.stages[activeStageIdx] || scenario.stages[0];

  return (
    <div className={embedded ? 'space-y-2' : 'max-w-7xl mx-auto px-4 sm:px-6 py-10'}>
      <div className="max-w-3xl mb-6">
        <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
          Supporting Tool · Interactive Educational Process Model
        </p>
        {embedded ? (
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C] dark:text-white">
            Waste Transformation Simulator
          </h2>
        ) : (
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B192C] dark:text-white">
            Waste Transformation Simulator
          </h1>
        )}
        <p className="mt-2.5 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          Step through the physical, thermal, and biological reactions inside
          sorting plants, furnaces, refill lines, compost windrows, and
          landfills.
        </p>
      </div>

      {/* Educational Distinction Notice */}
      <div className="mb-8 p-4 rounded-xl bg-slate-100 dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] flex items-start gap-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
        <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
        <div>
          <strong className="text-[#0B192C] dark:text-white">
            Educational Process Simulation Notice:
          </strong>{' '}
          Stage mass-retention percentages and reaction curves illustrate
          established engineering principles and are not site-specific plant
          yield guarantees.
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Controls Column */}
        <div className="lg:col-span-4 bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 space-y-6">
          <div>
            <label
              htmlFor="sim-material"
              className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2"
            >
              Input Waste Material
            </label>
            <select
              id="sim-material"
              value={material}
              onChange={(e) => {
                setMaterial(e.target.value as SimMaterialId);
                setActiveStageIdx(0);
                setIsPlaying(false);
              }}
              className="w-full px-3 py-2.5 text-sm font-medium bg-slate-50 dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] rounded-lg text-[#0B192C] dark:text-slate-100"
            >
              {MATERIAL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="sim-process"
              className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2"
            >
              Transformation Pathway
            </label>
            <select
              id="sim-process"
              value={process}
              onChange={(e) => {
                setProcess(e.target.value as SimProcessId);
                setActiveStageIdx(0);
                setIsPlaying(false);
              }}
              className="w-full px-3 py-2.5 text-sm font-medium bg-slate-50 dark:bg-[#0F2138] border border-slate-300 dark:border-[#243B5E] rounded-lg text-[#0B192C] dark:text-slate-100"
            >
              {PROCESS_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              <span>Input Contamination</span>
              <span className="font-mono tabular-nums font-semibold text-[#0B192C] dark:text-white">
                {contaminationPct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={35}
              value={contaminationPct}
              onChange={(e) => setContaminationPct(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
          </div>

          {process === 'composting' && (
            <div>
              <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                <span>Windrow Moisture Content</span>
                <span className="font-mono tabular-nums font-semibold text-[#0B192C] dark:text-white">
                  {moisturePct}%
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={85}
                value={moisturePct}
                onChange={(e) => setMoisturePct(Number(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>
          )}

          {/* Playback Controls */}
          <div className="pt-4 border-t border-slate-200 dark:border-[#1E3252] flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (activeStageIdx >= scenario.stages.length - 1) {
                  setActiveStageIdx(0);
                }
                setIsPlaying((p) => !p);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B192C] hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Run Simulation
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setActiveStageIdx((prev) =>
                  Math.min(scenario.stages.length - 1, prev + 1)
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 dark:bg-[#0F2138] hover:bg-slate-200 dark:hover:bg-[#163052] dark:border dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
              Step
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setActiveStageIdx(0);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 dark:bg-[#0F2138] hover:bg-slate-200 dark:hover:bg-[#163052] dark:border dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Interactive Stage Canvas */}
        <div className="lg:col-span-8 bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-[#1E3252]">
            <div>
              <p className="text-xs font-mono text-emerald-700 dark:text-emerald-300">
                {scenario.materialName} → {scenario.processName}
              </p>
              <h2 className="font-display text-2xl font-bold text-[#0B192C] dark:text-white mt-1">
                {currentStage.title}
              </h2>
            </div>
            <span
              className={`font-mono text-xs px-3 py-1.5 rounded-md border ${
                scenario.viable
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-500/40 text-rose-800 dark:text-rose-200'
              }`}
            >
              {scenario.viable ? 'Process Compatible' : 'Incompatible Stream'}
            </span>
          </div>

          {/* 4-Node Process Flow Diagram */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {scenario.stages.map((st, idx) => {
              const isCurrent = idx === activeStageIdx;
              const isPast = idx < activeStageIdx;
              return (
                <button
                  key={st.title}
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setActiveStageIdx(idx);
                  }}
                  className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-[#0B192C] text-white border-[#0B192C] dark:bg-[#163052] dark:border-emerald-400/70'
                      : isPast
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/40 text-[#0B192C] dark:text-slate-100 border-emerald-300 dark:border-emerald-500/40'
                      : 'bg-slate-50 dark:bg-[#0F2138] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#243B5E] hover:border-slate-300 dark:hover:border-slate-500'
                  }`}
                >
                  <div className="font-mono text-[11px] opacity-80">
                    Stage {idx + 1}
                  </div>
                  <div className="text-xs font-semibold mt-1 line-clamp-2">
                    {st.title.replace(/^\d+\.\s*/, '')}
                  </div>
                  <div
                    className={`mt-2 font-mono text-xs tabular-nums font-semibold ${
                      isCurrent
                        ? 'text-emerald-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {st.massRetentionPct}% retained
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Stage Science Detail */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center pt-2">
            <div className="md:col-span-7 space-y-4">
              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Physical &amp; Mechanical Process
                </h3>
                <p className="text-sm sm:text-base text-slate-800 dark:text-slate-200 leading-relaxed">
                  {currentStage.mechanism}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#243B5E]">
                <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Governing Chemistry / Physics
                </p>
                <p className="font-mono text-xs sm:text-sm text-[#0B192C] dark:text-emerald-300">
                  {currentStage.chemistryOrPhysics}
                </p>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {scenario.viabilityNote}
              </p>
            </div>

            {/* Retention Bar / Gauge */}
            <div className="md:col-span-5 bg-slate-50 dark:bg-[#0F2138] border border-slate-200 dark:border-[#243B5E] rounded-xl p-5">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                Simulated Mass Recovery Curve
              </p>
              <svg viewBox="0 0 220 120" className="w-full h-32">
                <line
                  x1="20"
                  y1="100"
                  x2="205"
                  y2="100"
                  strokeWidth="1"
                  className="stroke-slate-300 dark:stroke-[#263E63]"
                />
                <line
                  x1="20"
                  y1="15"
                  x2="20"
                  y2="100"
                  strokeWidth="1"
                  className="stroke-slate-300 dark:stroke-[#263E63]"
                />
                {scenario.stages.map((st, idx) => {
                  const x = 35 + idx * 45;
                  const h = (st.massRetentionPct / 100) * 75;
                  const y = 100 - h;
                  const active = idx === activeStageIdx;
                  return (
                    <g key={st.title}>
                      <rect
                        x={x}
                        y={y}
                        width="26"
                        height={Math.max(2, h)}
                        rx="3"
                        className={
                          active
                            ? 'fill-emerald-600 dark:fill-emerald-500'
                            : 'fill-slate-400 dark:fill-slate-600'
                        }
                      />
                      <text
                        x={x + 13}
                        y="113"
                        textAnchor="middle"
                        className="fill-slate-600 dark:fill-slate-400 font-mono text-[9px]"
                      >
                        S{idx + 1}
                      </text>
                      <text
                        x={x + 13}
                        y={Math.max(12, y - 4)}
                        textAnchor="middle"
                        className="fill-[#0B192C] dark:fill-slate-100 font-mono text-[9px] font-semibold"
                      >
                        {st.massRetentionPct}%
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
