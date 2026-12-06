import type { WasteCategory } from '../types';

export interface MaterialScienceEntry {
  id: string;
  name: string;
  code: string;
  category: WasteCategory;
  chemicalFormula: string;
  densityRange: string;
  thermalBehavior: string;
  degradationRange: string;
  recyclingEnergySavings: string;
  recyclabilityTier:
    | 'High Circularity'
    | 'Moderate / Downcycled'
    | 'Specialized Recovery'
    | 'Biological Loop'
    | 'Hazardous / Controlled Disposal';
  molecularSummary: string;
  recyclingProcess: string;
  environmentalImpact: string;
  contaminationRisks: string[];
  comparisonScores: {
    circularity: number;
    energyRetention: number;
    marinePersistence: number;
    sortingDifficulty: number;
  };
}

export const MATERIAL_ENCYCLOPEDIA: MaterialScienceEntry[] = [
  {
    id: 'pet-1',
    name: 'Polyethylene Terephthalate (PET)',
    code: 'Resin #1',
    category: 'Plastic Waste',
    chemicalFormula: '(C₁₀H₈O₄)ₙ',
    densityRange: '1.33 – 1.40 g/cm³',
    thermalBehavior: 'Tg ≈ 70–80 °C · Tm ≈ 250–260 °C',
    degradationRange: 'Decades to centuries (UV photo-oxidation + slow hydrolysis; non-biodegradable in ambient soil)',
    recyclingEnergySavings: '~75–84% lower primary energy vs. virgin petrochemical PET (EPA WARM)',
    recyclabilityTier: 'High Circularity',
    molecularSummary:
      'A semi-crystalline thermoplastic polyester formed by polycondensation of terephthalic acid and ethylene glycol. Its aromatic terephthalate ring provides gas-barrier stiffness for carbonated beverage bottles.',
    recyclingProcess:
      'Optical NIR sorting → hot caustic wash → density sink-float separation (sinks while polyolefin caps float) → solid-state polycondensation (SSP) to restore intrinsic viscosity for food-grade rPET.',
    environmentalImpact:
      'Fragments mechanically into secondary microplastics under solar UV embrittlement; hydrophobic surfaces can adsorb persistent organic pollutants in aquatic food webs.',
    contaminationRisks: [
      'PVC (#3) sleeves melt at PET processing temperatures and release corrosive HCl.',
      'Residual sugar or dairy accelerates hydrolytic chain scission during remelting.',
      'Carbon-black pigments absorb NIR sorting lasers and cause sorting misidentification.',
    ],
    comparisonScores: {
      circularity: 84,
      energyRetention: 79,
      marinePersistence: 88,
      sortingDifficulty: 28,
    },
  },
  {
    id: 'hdpe-2',
    name: 'High-Density Polyethylene (HDPE)',
    code: 'Resin #2',
    category: 'Plastic Waste',
    chemicalFormula: '(C₂H₄)ₙ (linear chains)',
    densityRange: '0.94 – 0.97 g/cm³',
    thermalBehavior: 'Tg ≈ -110 °C · Tm ≈ 130–137 °C',
    degradationRange: 'Centuries in landfill/marine settings due to saturated C–C backbone resistance',
    recyclingEnergySavings: '~70–88% energy reduction vs. virgin ethylene polymerization',
    recyclabilityTier: 'High Circularity',
    molecularSummary:
      'Minimal chain branching enables tight crystalline packing, yielding high tensile strength-to-density ratio and chemical resistance for detergent jugs, milk cartons, and pressure piping.',
    recyclingProcess:
      'Shredding → sink-float separation (HDPE floats at ρ < 1.0 g/cm³) → friction washing → melt filtration → pelletizing into pipe, lumber, or closed-loop blow-molded bottles.',
    environmentalImpact:
      'Buoyant in freshwater and marine systems; persistent macro-debris poses entanglement hazards while weathering produces micro-fragments.',
    contaminationRisks: [
      'Silicone or automotive oil bottles contaminate aqueous wash baths.',
      'Mixed dark pigments reduce market value compared to natural unpigmented HDPE.',
    ],
    comparisonScores: {
      circularity: 86,
      energyRetention: 82,
      marinePersistence: 91,
      sortingDifficulty: 24,
    },
  },
  {
    id: 'pvc-3',
    name: 'Polyvinyl Chloride (PVC)',
    code: 'Resin #3',
    category: 'Plastic Waste',
    chemicalFormula: '(C₂H₃Cl)ₙ',
    densityRange: '1.30 – 1.45 g/cm³',
    thermalBehavior: 'Tg ≈ 80 °C · Degrades > 140 °C releasing HCl gas',
    degradationRange: 'Extremely persistent (> 200+ years); photodegrades slowly',
    recyclingEnergySavings: 'Limited curbside recycling; industrial vinyl compounding only',
    recyclabilityTier: 'Specialized Recovery',
    molecularSummary:
      'Chlorine atoms on alternating carbons create strong dipole-dipole attraction. Rigid unplasticized PVC serves piping; flexible PVC incorporates phthalate or alternative plasticizers.',
    recyclingProcess:
      'Requires dedicated industrial mono-stream grinding or solvent-based Vinyloop recovery; excluded from standard municipal mixed-plastics streams.',
    environmentalImpact:
      'Uncontrolled open burning generates dioxins/furans and hydrogen chloride. Legacy plasticizers and lead/cadmium stabilizers can leach in unmanaged landfills.',
    contaminationRisks: [
      'Even < 0.1% PVC mixed into PET batches ruins clarity and corrodes extruders.',
      'Legacy additives restrict food-contact reuse.',
    ],
    comparisonScores: {
      circularity: 22,
      energyRetention: 45,
      marinePersistence: 95,
      sortingDifficulty: 89,
    },
  },
  {
    id: 'ldpe-4',
    name: 'Low-Density Polyethylene (LDPE / LLDPE)',
    code: 'Resin #4',
    category: 'Plastic Waste',
    chemicalFormula: '(C₂H₄)ₙ (branched chains)',
    densityRange: '0.91 – 0.94 g/cm³',
    thermalBehavior: 'Tg ≈ -120 °C · Tm ≈ 105–115 °C',
    degradationRange: 'Decades to centuries; fragments into persistent film microplastics',
    recyclingEnergySavings: '~60–75% energy savings when recovered via clean film drop-off',
    recyclabilityTier: 'Moderate / Downcycled',
    molecularSummary:
      'Long and short alkyl side-branches prevent tight crystal packing, producing flexible, puncture-resistant films used in grocery bags, shrink wrap, and squeeze bottles.',
    recyclingProcess:
      'Storefront dry film collection (never loose in curbside carts) → air classification → dry/wet shredding → agglomerating → extrusion into composite decking lumber or trash bags.',
    environmentalImpact:
      'Lightweight films blow easily from open bins into waterways, posing acute ingestion and entanglement hazards for marine wildlife.',
    contaminationRisks: [
      'Loose plastic films wrap around MRF disc-screen shafts and halt sorting lines.',
      'Multilayer laminated pouches (PE + nylon/EVOH) look like LDPE but cannot be re-extruded together.',
    ],
    comparisonScores: {
      circularity: 46,
      energyRetention: 66,
      marinePersistence: 92,
      sortingDifficulty: 78,
    },
  },
  {
    id: 'pp-5',
    name: 'Polypropylene (PP)',
    code: 'Resin #5',
    category: 'Plastic Waste',
    chemicalFormula: '(C₃H₆)ₙ',
    densityRange: '0.89 – 0.91 g/cm³',
    thermalBehavior: 'Tg ≈ -10 °C · Tm ≈ 160–166 °C',
    degradationRange: 'Decades to centuries; susceptible to tertiary-carbon UV oxidation',
    recyclingEnergySavings: '~65–78% energy reduction compared with virgin propylene cracking',
    recyclabilityTier: 'Moderate / Downcycled',
    molecularSummary:
      'Isotactic methyl groups confer fatigue resistance (living hinges) and high heat deflection, ideal for yogurt tubs, bottle caps, and microwavable containers.',
    recyclingProcess:
      'NIR optical sorting → flake washing → density flotation (floats in water alongside LDPE/HDPE, requiring NIR or hydrocyclone separation) → extrusion into automotive parts or bins.',
    environmentalImpact:
      'Low density keeps PP floating near sunlit ocean surface waters, accelerating UV fragmentation into microplastics.',
    contaminationRisks: [
      'Multilayer barrier films or aluminum foil lidding adhere strongly to PP tubs.',
      'Density overlap with PE complicates purely gravity-based sorting.',
    ],
    comparisonScores: {
      circularity: 61,
      energyRetention: 71,
      marinePersistence: 84,
      sortingDifficulty: 54,
    },
  },
  {
    id: 'ps-6',
    name: 'Polystyrene & Expanded Foam (PS / EPS)',
    code: 'Resin #6',
    category: 'Plastic Waste',
    chemicalFormula: '(C₈H₈)ₙ',
    densityRange: '1.04 – 1.06 g/cm³ (solid) · 0.015 – 0.05 g/cm³ (EPS foam)',
    thermalBehavior: 'Tg ≈ 95–105 °C (amorphous rigid or pentane-expanded foam)',
    degradationRange: 'Extremely persistent (> 500 years); brittle UV cleavage into micro-beads',
    recyclingEnergySavings: 'Low curbside viability; specialized densification saves ~70% vs. virgin styrene',
    recyclabilityTier: 'Specialized Recovery',
    molecularSummary:
      'Bulky phenyl side rings create a stiff, glassy amorphous polymer used in rigid cutlery and expanded thermal insulation or food clamshells (~95% trapped air in EPS).',
    recyclingProcess:
      'Excluded from most curbside bins due to low mass-to-volume ratio and food grease; requires dedicated cold-compaction densifiers or solvent purification into picture frames and insulation.',
    environmentalImpact:
      'Expanded EPS beads crumble into wind-borne spheres that persist in sediments and adsorb hydrophobic organic contaminants.',
    contaminationRisks: [
      'EPS shatters inside MRF compactors and contaminates paper bales.',
      'Residual grease/sauce renders food-service foam unrecoverable mechanically.',
    ],
    comparisonScores: {
      circularity: 18,
      energyRetention: 38,
      marinePersistence: 96,
      sortingDifficulty: 91,
    },
  },
  {
    id: 'pla-7',
    name: 'Polylactic Acid (PLA) & Bioplastics',
    code: 'Resin #7 · Bioplastic',
    category: 'Plastic Waste',
    chemicalFormula: '(C₃H₄O₂)ₙ',
    densityRange: '1.24 – 1.27 g/cm³',
    thermalBehavior: 'Tg ≈ 55–60 °C · Tm ≈ 150–175 °C (softens in hot water)',
    degradationRange: '60 – 180 days ONLY in industrial > 58 °C composting; persists years in home compost or ocean',
    recyclingEnergySavings: 'Biogenic feedstock, but contaminates #1 PET mechanical recycling',
    recyclabilityTier: 'Specialized Recovery',
    molecularSummary:
      'An aliphatic polyester fermented from plant dextrose (corn/sugarcane) and polymerized via lactide ring-opening. Although bio-based, PLA is a rigid synthetic-behavior thermoplastic—NOT backyard compostable.',
    recyclingProcess:
      'Must be routed strictly to certified industrial composting facilities (ASTM D6400 / EN 13432) or specialized chemical depolymerization; keep completely out of #1 PET recycling and home compost heaps.',
    environmentalImpact:
      '"Biodegradable" marketing misleads consumers into littering or home composting PLA, where ambient temperatures below Tg (58 °C) prevent abiotic hydrolysis and microbial mineralization.',
    contaminationRisks: [
      'PLA resembles clear PET #1 cups visually and causes haze/clumping at PET melt temperatures.',
      'Home compost piles rarely stay above 58 °C long enough to depolymerize PLA.',
    ],
    comparisonScores: {
      circularity: 35,
      energyRetention: 52,
      marinePersistence: 78,
      sortingDifficulty: 86,
    },
  },
  {
    id: 'alu-metal',
    name: 'Aluminum Alloy (Beverage & Foil Stock)',
    code: 'ALU 41',
    category: 'Metal Waste',
    chemicalFormula: 'Al (Alloys 3004 / 5182, < 2% Mg/Mn)',
    densityRange: '2.70 g/cm³',
    thermalBehavior: 'Melting Point 660 °C (pure Al)',
    degradationRange: 'Non-biodegradable; protected by passivating Al₂O₃ surface film (~4 nm)',
    recyclingEnergySavings: '~92–95% energy savings vs. primary bauxite Hall–Héroult electrolysis',
    recyclabilityTier: 'High Circularity',
    molecularSummary:
      'Metallic crystal lattice permits infinite remelting without polymer-chain degradation. Passivating oxide film resists corrosion while preserving light weight.',
    recyclingProcess:
      'Eddy-current non-ferrous ejection → shredding → thermal decoating of internal epoxy/polymer liners (500 °C) → reverberatory furnace melting → ingot casting for can-to-can loops.',
    environmentalImpact:
      'Primary smelting is electricity- and PFC-intensive and creates caustic red-mud bauxite tailings; high recycling recovery dramatically cuts lifecycle GHG emissions.',
    contaminationRisks: [
      'Thin soiled aluminum foil often burns away during furnace decoating unless baled densely.',
      'Free moisture inside crushed cans risks molten-metal steam explosions at smelters.',
    ],
    comparisonScores: {
      circularity: 96,
      energyRetention: 95,
      marinePersistence: 45,
      sortingDifficulty: 15,
    },
  },
  {
    id: 'soda-glass',
    name: 'Soda-Lime Silicate Glass',
    code: 'GL 70–72',
    category: 'Glass Waste',
    chemicalFormula: 'SiO₂ (~72%) · Na₂O (~14%) · CaO (~10%)',
    densityRange: '2.48 – 2.52 g/cm³',
    thermalBehavior: 'Tg ≈ 560 °C · Working Melt ≈ 1,450 °C',
    degradationRange: 'Inert mineral matrix; persists geologically (> 1,000+ years without toxicity)',
    recyclingEnergySavings: 'Every 10% cullet in furnace batch lowers melting energy ~2.5–3%',
    recyclabilityTier: 'High Circularity',
    molecularSummary:
      'Amorphous silicate network stabilized by calcium ions. Chemically inert against contents, infinitely remeltable without structural fatigue when color-separated.',
    recyclingProcess:
      'Crushing → optical color sorting (flint/clear, amber, emerald green) → magnetic/eddy removal of caps → fine cullet remelting in glass furnaces.',
    environmentalImpact:
      'Heavy transport mass elevates haul emissions if shipped long distances; non-toxic if landfilled, though broken glass lowers MRF paper/plastic bale quality.',
    contaminationRisks: [
      'Borosilicate (Pyrex) and ceramics have higher melting points and create fatal stone defects in bottle cullet.',
      'Mixed-color cullet cannot produce clear flint containers.',
    ],
    comparisonScores: {
      circularity: 88,
      energyRetention: 64,
      marinePersistence: 30,
      sortingDifficulty: 42,
    },
  },
  {
    id: 'cellulose-paper',
    name: 'Corrugated Cardboard & Kraft Cellulose',
    code: 'PAP 20–22',
    category: 'Paper and Cardboard',
    chemicalFormula: '(C₆H₁₀O₅)ₙ + residual lignin',
    densityRange: '0.65 – 0.90 g/cm³ (bulk sheet)',
    thermalBehavior: 'Thermal charring > 230 °C (non-thermoplastic)',
    degradationRange: '2 – 6 months under aerobic soil/compost moisture; anaerobic landfill generates CH₄',
    recyclingEnergySavings: '~50–65% lower energy and ~70% lower water vs. virgin Kraft pulping',
    recyclabilityTier: 'High Circularity',
    molecularSummary:
      'Hydrogen-bonded β-(1→4)-linked D-glucose cellulose fibers. Fiber length shortens slightly during each mechanical repulping cycle (typically 5–7 reuse cycles before downcycling).',
    recyclingProcess:
      'Hydrapulping in water → centrifugal cleaning of staples/tape → screening → de-inking (for white paper) → pressing and steam-drum drying into containerboard.',
    environmentalImpact:
      'High landfill diversion value: buried wet paper decomposes anaerobically into methane (GWP₁₀₀ ≈ 27–30× CO₂) if landfill gas capture is incomplete.',
    contaminationRisks: [
      'Cooking grease and cheese oil saturate fibers and prevent hydrogen re-bonding in pulp.',
      'Polyethylene or PFAS moisture barriers in hot-drink cups require specialized repulpers.',
    ],
    comparisonScores: {
      circularity: 82,
      energyRetention: 68,
      marinePersistence: 12,
      sortingDifficulty: 22,
    },
  },
  {
    id: 'ewaste-pcb',
    name: 'Printed Circuit Boards & E-Waste',
    code: 'WEEE / PCB',
    category: 'Electronic Waste',
    chemicalFormula: 'FR-4 Epoxy + Fiberglass + Cu, Sn, Ag, Au, Pd, Br',
    densityRange: '1.85 – 2.20 g/cm³',
    thermalBehavior: 'Epoxy Tg ≈ 130–180 °C · Solder melt 183–227 °C',
    degradationRange: 'Non-biodegradable; toxic heavy metals & brominated flame retardants persist indefinitely',
    recyclingEnergySavings: 'Urban mining recovers > 10× higher gold concentration than primary ore',
    recyclabilityTier: 'Specialized Recovery',
    molecularSummary:
      'Heterogeneous composite laminating brominated flame-retardant FR-4 fiberglass epoxy with multi-layer copper traces, lead-free or legacy Sn-Pb solder, and precious-metal contacts.',
    recyclingProcess:
      'Manual battery/capacitor removal → mechanical shredding & magnetic/electrostatic separation → specialized pyrometallurgical smelting + hydrometallurgical refining of Au, Pd, Cu, Ag.',
    environmentalImpact:
      'Informal acid leaching or open burning releases dioxins, lead, cadmium, and mercury into groundwater and respiratory airsheds. Lithium cells pose severe thermal-runaway fire hazards in regular compactor trucks.',
    contaminationRisks: [
      'Swollen or punctured Li-ion batteries ignite inside municipal MRF shredders.',
      'Legacy pre-RoHS boards contain lead solder and regulated brominated compounds.',
    ],
    comparisonScores: {
      circularity: 54,
      energyRetention: 85,
      marinePersistence: 98,
      sortingDifficulty: 92,
    },
  },
  {
    id: 'organic-bio',
    name: 'Food Scraps & Compostable Organics',
    code: 'BIO / FOR',
    category: 'Organic / Biodegradable Waste',
    chemicalFormula: 'Carbohydrates, Proteins, Lipids, Lignocellulose',
    densityRange: '0.50 – 1.05 g/cm³ (moisture-dependent)',
    thermalBehavior: 'Thermophilic composting peaks at 55–65 °C via microbial respiration',
    degradationRange: '4 – 16 weeks in balanced aerobic composting (C:N ≈ 25:1 – 30:1)',
    recyclingEnergySavings: 'Produces biogas (CH₄ capture in AD) or offsets synthetic NPK fertilizer',
    recyclabilityTier: 'Biological Loop',
    molecularSummary:
      'Nitrogen-rich "greens" (food scraps, coffee grounds) balanced with carbon-rich "browns" (dry leaves, wood chips) fuel thermophilic bacteria, actinomycetes, and fungi.',
    recyclingProcess:
      'Source separation → aerobic windrow/in-vessel composting (55 °C pathogen kill) OR sealed anaerobic digestion capturing renewable biomethane + nutrient digestate.',
    environmentalImpact:
      'Food waste in anoxic landfills decomposes rapidly into fugitive methane within the first few years before gas wells are fully capped, making organic diversion one of the fastest near-term climate levers.',
    contaminationRisks: [
      'Conventional plastic film bags and glass shards ruin finished compost soil quality.',
      'PLA (#7) bioplastics require > 58 °C industrial composting and fail to break down in cool backyard piles.',
    ],
    comparisonScores: {
      circularity: 90,
      energyRetention: 74,
      marinePersistence: 5,
      sortingDifficulty: 36,
    },
  },
  {
    id: 'cotton-textile',
    name: 'Cotton & Blended Apparel Textiles',
    code: 'TEX 60–62',
    category: 'Textile Waste',
    chemicalFormula: '(C₆H₁₀O₅)ₙ (Cellulose) + PET/Elastane/Dyes',
    densityRange: '1.50 – 1.54 g/cm³ (cotton) · 1.38 g/cm³ (PET)',
    thermalBehavior: 'Cotton chars > 250 °C · Polyester blends melt ~250 °C',
    degradationRange: 'Months (untreated fiber) to centuries (polyester threads, reactive dyes & blends)',
    recyclingEnergySavings: 'Textile reuse/fiber recovery cuts agricultural water & dye effluent by > 80%',
    recyclabilityTier: 'Moderate / Downcycled',
    molecularSummary:
      'Even "organic cotton" garments undergo scouring, bleaching, reactive/azo dyeing, resin finishing, and assembly with polyester sewing thread or elastane—placing apparel in Textile Waste rather than food/garden compost.',
    recyclingProcess:
      'Wearable reuse grading → mechanical shredding into insulation/wiping rags → emerging chemical solvent pulping (cellulose regeneration) where pure mono-fibers can be verified.',
    environmentalImpact:
      'Synthetic microfibers shed during laundering enter waterways, while dyes and softeners in blended clothing leach into compost or landfill leachates.',
    contaminationRisks: [
      'Mixed cotton-polyester blends cannot be cleanly regenerated by single-solvent chemical recyclers.',
      'Metal zippers, buttons, and printed plastisol graphics must be removed before shredding.',
    ],
    comparisonScores: {
      circularity: 48,
      energyRetention: 62,
      marinePersistence: 64,
      sortingDifficulty: 79,
    },
  },
  {
    id: 'vulcanized-rubber',
    name: 'Vulcanized Natural & Synthetic Rubber',
    code: 'ELAST / SBR',
    category: 'Rubber Waste',
    chemicalFormula: 'Polyisoprene / SBR + Sulfur Cross-links + Carbon Black',
    densityRange: '1.10 – 1.25 g/cm³ (compounded)',
    thermalBehavior: 'Thermoset elastomer (chars/pyrolyzes > 300 °C; does not remelt)',
    degradationRange: 'Centuries; tire wear particles leach 6PPD-quinone & zinc additives',
    recyclingEnergySavings: 'Crumb rubber & retreading displace virgin synthetic elastomer energy',
    recyclabilityTier: 'Specialized Recovery',
    molecularSummary:
      'Covalent disulfide bridges created during vulcanization prevent chains from flowing upon heating, distinguishing thermoset rubbers from remeltable thermoplastics.',
    recyclingProcess:
      'Ambient/cryogenic grinding into crumb rubber for athletic turf, molded mats, or rubberized asphalt; retreading for intact tire casings.',
    environmentalImpact:
      'Uncontrolled tire fires emit dense polycyclic aromatic hydrocarbons (PAHs) and toxic oil runoff; outdoor stockpiles collect rainwater and breed disease vectors.',
    contaminationRisks: [
      'Rubberized coatings bonded to steel or brass hardware create mixed composites.',
      'Vulcanized elastomers contaminate thermoplastic recycling extruders.',
    ],
    comparisonScores: {
      circularity: 32,
      energyRetention: 49,
      marinePersistence: 93,
      sortingDifficulty: 84,
    },
  },
  {
    id: 'tetrapak-composite',
    name: 'Tetra Pak & Plastic-Lined Paperboard',
    code: 'C/PAP 81–84',
    category: 'Mixed / Composite Waste',
    chemicalFormula: 'Kraft Paperboard (~70–75%) + LDPE (~20–25%) + Al Foil (~5%)',
    densityRange: '0.85 – 1.05 g/cm³ (laminated sheet)',
    thermalBehavior: 'Cellulose chars > 230 °C · LDPE liner softens ~110 °C',
    degradationRange: 'Cellulose decomposes slowly while LDPE/aluminum barrier persists indefinitely',
    recyclingEnergySavings: 'Specialized hydrapulping recovers ~70% high-grade virgin Kraft fiber',
    recyclabilityTier: 'Specialized Recovery',
    molecularSummary:
      'Multi-layer barrier laminate bonding bleached paperboard to internal/external LDPE moisture films (and aluminum foil in shelf-stable aseptic cartons) to block oxygen and UV light.',
    recyclingProcess:
      'Requires high-shear rotary hydrapulpers in carton-certified mills to separate cellulose fibers from poly-aluminum ("polyAl") rejects; NOT accepted in home compost.',
    environmentalImpact:
      'Putting laminated cartons or PE-coated coffee cups into compost leaves persistent LDPE film fragments; standard dry paper mills reject them when capacity is unavailable.',
    contaminationRisks: [
      'Incomplete rinsing causes fermented dairy/juice mold in collection bales.',
      'PolyAl residual layer requires separate downstream composite molding.',
    ],
    comparisonScores: {
      circularity: 44,
      energyRetention: 58,
      marinePersistence: 72,
      sortingDifficulty: 81,
    },
  },
  {
    id: 'thermal-receipt',
    name: 'Thermal Receipt Paper (BPA / BPS Coated)',
    code: 'CHEM / PAP',
    category: 'Mixed / Composite Waste',
    chemicalFormula: 'Cellulose Base + Leuco Dye + Bisphenol A/S Developer',
    densityRange: '0.75 – 0.90 g/cm³',
    thermalBehavior: 'Coating darkens irreversibly at 70–110 °C via dye-acid reaction',
    degradationRange: 'Cellulose decays slowly; bisphenol developer leaches into water/compost',
    recyclingEnergySavings: 'Negative value if mixed into paper mills (introduces BPA/BPS to recycled tissue)',
    recyclabilityTier: 'Hazardous / Controlled Disposal',
    molecularSummary:
      'Unlike plain office paper, point-of-sale thermal paper carries a heat-reactive surface coating of fluoran leuco dyes and free bisphenol A (BPA) or bisphenol S (BPS) endocrine-disrupting developers.',
    recyclingProcess:
      'Excluded from paper recycling and composting. Dispose in residual solid waste (or refuse paper receipts when digital options exist) so bisphenols do not enter recycled paper pulp.',
    environmentalImpact:
      'Recycling thermal receipts transfers BPA/BPS into recycled paper towels, food cartons, and mill wastewater effluent.',
    contaminationRisks: [
      'Visually resembles ordinary white paper yet contaminates clean office-paper bales.',
      'Never add thermal receipts to worm bins or home compost.',
    ],
    comparisonScores: {
      circularity: 8,
      energyRetention: 15,
      marinePersistence: 48,
      sortingDifficulty: 90,
    },
  },
  {
    id: 'li-ion-battery',
    name: 'Lithium-Ion & Household Batteries',
    code: 'HHW / UN3480',
    category: 'Hazardous Household Waste',
    chemicalFormula: 'LiCoO₂/NMC/LFP + Graphite + LiPF₆ Carbonate Electrolyte',
    densityRange: '2.10 – 2.80 g/cm³ (cell package)',
    thermalBehavior: 'Thermal runaway onset 130–180 °C upon short circuit or crush',
    degradationRange: 'Non-biodegradable; reactive metals & fluorinated electrolytes leach rapidly',
    recyclingEnergySavings: 'Hydrometallurgical/direct recycling saves > 50–70% Co, Ni, Li mining',
    recyclabilityTier: 'Hazardous / Controlled Disposal',
    molecularSummary:
      'High-energy electrochemical cells pairing lithium-intercalated transition metal oxides with flammable organic carbonate electrolytes. Never discard in municipal trash or curbside recycling.',
    recyclingProcess:
      'Tape exposed terminals individually → place in non-conductive container → deliver to certified battery drop-off or HHW center for safe discharge, shredding under inert atmosphere, and black-mass refining.',
    environmentalImpact:
      'Crushing inside garbage or MRF compactor trucks triggers exothermic thermal runaway fires; unmanaged disposal leaches cobalt, nickel, copper, cadmium, or mercury.',
    contaminationRisks: [
      'Swollen, dented, or punctured lithium cells pose immediate fire and toxic HF gas risk.',
      'Button/coin cells and NiMH/alkaline cells should never enter household compost or glass/metal bins.',
    ],
    comparisonScores: {
      circularity: 62,
      energyRetention: 80,
      marinePersistence: 99,
      sortingDifficulty: 95,
    },
  },
  {
    id: 'hhw-cfl-aerosol-treated',
    name: 'CFL Bulbs, Aerosols, Paints & Treated Wood',
    code: 'HHW / UNIV',
    category: 'Hazardous Household Waste',
    chemicalFormula: 'Hg Vapor · Hydrocarbon Propellants · Solvents · Cu/Cr/As Preservatives',
    densityRange: '0.50 – 2.60 g/cm³ (stream-dependent)',
    thermalBehavior: 'Pressurized rupture risk (aerosols) · Toxic volatilization if burned',
    degradationRange: 'Heavy metals (Hg, As, Cr, Cu, Pb) and synthetic biocides persist indefinitely',
    recyclingEnergySavings: 'Controlled recovery captures Hg/solvents and salvages steel aerosol shells',
    recyclabilityTier: 'Hazardous / Controlled Disposal',
    molecularSummary:
      'Regulated Household Hazardous & Universal Wastes including mercury-bearing CFL lamps, pressurized paint/solvent aerosols, waste motor/cooking oils, and CCA/ACQ/creosote pressure-treated lumber.',
    recyclingProcess:
      'Transport intact to municipal HHW or universal waste drop-off centers (keep CFLs unbroken in sealed sleeves; never puncture pressurized cans, pour oils down drains, or burn/compost treated wood).',
    environmentalImpact:
      'Improper disposal releases neurotoxic mercury vapor, groundwater-contaminating hydrocarbon solvents, or arsenic/copper ash and leachate.',
    contaminationRisks: [
      'Pressure-treated wood (greenish tint/incising marks) looks like natural lumber yet poisons compost and wood-ash.',
      'Partially full aerosol cans explode in landfill compactors or scrap metal shredders.',
    ],
    comparisonScores: {
      circularity: 28,
      energyRetention: 42,
      marinePersistence: 97,
      sortingDifficulty: 94,
    },
  },
  {
    id: 'uncertain-specimen',
    name: 'Visually Ambiguous & Unmarked Fractions',
    code: 'UNC / AUDIT',
    category: 'Other / Uncertain Waste',
    chemicalFormula: 'Unconfirmed Polymer / Alloy / Composite Matrix',
    densityRange: 'Requires sink-float or gravimetric test',
    thermalBehavior: 'Requires DSC/FTIR or embossed identification before thermal handling',
    degradationRange: 'Unknown until primary composition and coatings are verified',
    recyclingEnergySavings: 'Preventing contamination preserves value of verified clean bales',
    recyclabilityTier: 'Specialized Recovery',
    molecularSummary:
      'Items lacking embossed resin codes, distinct cellular/crystalline cues, or unobstructed lighting cannot be safely assigned to high-purity recycling or compost streams from pixels alone.',
    recyclingProcess:
      'Inspect base/seams for SPI/DIN/WEEE markings, check for metallic foil backing or chemical odors, and keep unmarked ambiguous objects out of clean recycling and home compost bins ("when in doubt, keep it out of recycling/compost").',
    environmentalImpact:
      'Misclassifying an unknown laminated or chemical-treated item into clean compost or single-stream recycling ruins whole batches via "wishcycling" contamination.',
    contaminationRisks: [
      'Dark pigments, glare, or motion blur obscure plastic resin triangles and hazard labels.',
      'Unknown coatings (PFAS, PVC, BPA) cannot be confirmed visually.',
    ],
    comparisonScores: {
      circularity: 20,
      energyRetention: 25,
      marinePersistence: 65,
      sortingDifficulty: 96,
    },
  },
];

export type DisposalPathway =
  | 'recycling'
  | 'composting'
  | 'anaerobic_digestion'
  | 'wte_incineration'
  | 'sanitary_landfill'
  | 'open_dumping';

export interface PathwayFactor {
  label: string;
  co2ePerKg: number; // Net kg CO2e per kg material (negative = avoided virgin production credit)
  energyMjPerKg: number; // Positive = energy consumed/lost, Negative = energy saved/recovered
  waterLitersPerKg: number; // Positive = water consumed/polluted, Negative = water saved
  landfillVolumeLitersPerKg: number;
  note: string;
}

// Transparent literature-grounded factors (modeled after US EPA WARM v16, IPCC 2019 Waste Chapter, and EU JRC LCA ranges)
export const IMPACT_FACTORS: Record<
  'plastic_pet' | 'aluminum' | 'paper_cardboard' | 'glass' | 'organic_food' | 'ewaste',
  {
    name: string;
    unitNote: string;
    pathways: Partial<Record<DisposalPathway, PathwayFactor>>;
  }
> = {
  plastic_pet: {
    name: 'Plastic Polymer (PET / HDPE Average)',
    unitNote: 'Modeled on EPA WARM v16 virgin-displacement net factors',
    pathways: {
      recycling: {
        label: 'Closed-Loop Mechanical Recycling',
        co2ePerKg: -1.12,
        energyMjPerKg: -48.5,
        waterLitersPerKg: -28.0,
        landfillVolumeLitersPerKg: 0.12,
        note: 'Net credit from displacing virgin petrochemical resin synthesis.',
      },
      wte_incineration: {
        label: 'Waste-to-Energy Combustion',
        co2ePerKg: 1.85,
        energyMjPerKg: -14.2,
        waterLitersPerKg: 2.1,
        landfillVolumeLitersPerKg: 0.08,
        note: 'Fossil-carbon stack CO₂ partially offset by electricity/heat recovery.',
      },
      sanitary_landfill: {
        label: 'Sanitary Lined Landfill',
        co2ePerKg: 0.04,
        energyMjPerKg: 0.8,
        waterLitersPerKg: 1.2,
        landfillVolumeLitersPerKg: 2.8,
        note: 'Slow degradation stores carbon physically but loses material value permanently.',
      },
      open_dumping: {
        label: 'Unmanaged / Open Dumping',
        co2ePerKg: 0.35,
        energyMjPerKg: 0.0,
        waterLitersPerKg: 9.5,
        landfillVolumeLitersPerKg: 3.1,
        note: 'High risk of macroplastic leakage, microplastic fragmentation, and open burning.',
      },
    },
  },
  aluminum: {
    name: 'Aluminum Packaging & Cans',
    unitNote: 'Reflects 92–95% smelting electricity avoidance vs. bauxite ore',
    pathways: {
      recycling: {
        label: 'Secondary Aluminum Remelting',
        co2ePerKg: -9.1,
        energyMjPerKg: -154.0,
        waterLitersPerKg: -65.0,
        landfillVolumeLitersPerKg: 0.05,
        note: 'Avoids energy-intensive Hall–Héroult primary aluminum electrolysis.',
      },
      wte_incineration: {
        label: 'Incineration (Bottom-Ash Recovery)',
        co2ePerKg: 0.15,
        energyMjPerKg: 1.4,
        waterLitersPerKg: 1.5,
        landfillVolumeLitersPerKg: 0.45,
        note: 'Thin foils oxidize in furnace; thicker scrap can be eddy-separated from ash.',
      },
      sanitary_landfill: {
        label: 'Sanitary Lined Landfill',
        co2ePerKg: 0.03,
        energyMjPerKg: 0.7,
        waterLitersPerKg: 0.9,
        landfillVolumeLitersPerKg: 1.4,
        note: 'Inert burial forfeits high embodied metallurgical energy.',
      },
      open_dumping: {
        label: 'Unmanaged / Open Dumping',
        co2ePerKg: 0.08,
        energyMjPerKg: 0.0,
        waterLitersPerKg: 2.0,
        landfillVolumeLitersPerKg: 1.5,
        note: 'Persistent litter; forfeits 100% of secondary scrap value.',
      },
    },
  },
  paper_cardboard: {
    name: 'Cardboard & Paper Fiber',
    unitNote: 'Includes avoided forestry sequestration + anaerobic landfill CH₄',
    pathways: {
      recycling: {
        label: 'Fiber Repulping & Recycling',
        co2ePerKg: -2.45,
        energyMjPerKg: -18.5,
        waterLitersPerKg: -26.0,
        landfillVolumeLitersPerKg: 0.15,
        note: 'Preserves tree carbon stocks and cuts pulping water/steam demand.',
      },
      composting: {
        label: 'Aerobic Composting (Brown Carbon)',
        co2ePerKg: -0.18,
        energyMjPerKg: 0.9,
        waterLitersPerKg: 1.8,
        landfillVolumeLitersPerKg: 0.1,
        note: 'Ideal for grease-soiled paper that cannot be repulped.',
      },
      wte_incineration: {
        label: 'Waste-to-Energy (Biogenic Carbon)',
        co2ePerKg: -0.32,
        energyMjPerKg: -9.5,
        waterLitersPerKg: 1.1,
        landfillVolumeLitersPerKg: 0.09,
        note: 'Biogenic CO₂ neutral baseline minus displaced fossil grid electricity.',
      },
      sanitary_landfill: {
        label: 'Sanitary Landfill (Methane Risk)',
        co2ePerKg: 0.88,
        energyMjPerKg: 0.6,
        waterLitersPerKg: 3.4,
        landfillVolumeLitersPerKg: 2.1,
        note: 'Anaerobic cellulose decay releases methane despite partial gas capture.',
      },
      open_dumping: {
        label: 'Unmanaged / Open Dumping',
        co2ePerKg: 1.25,
        energyMjPerKg: 0.0,
        waterLitersPerKg: 6.2,
        landfillVolumeLitersPerKg: 2.3,
        note: 'Uncontrolled anaerobic pockets and leachate BOD runoff.',
      },
    },
  },
  glass: {
    name: 'Container Glass (Soda-Lime)',
    unitNote: 'Furnace energy reduction + inert mineral baseline',
    pathways: {
      recycling: {
        label: 'Cullet Furnace Remelting',
        co2ePerKg: -0.31,
        energyMjPerKg: -3.8,
        waterLitersPerKg: -4.2,
        landfillVolumeLitersPerKg: 0.06,
        note: 'Displaces soda-ash calcination CO₂ and lowers furnace melt temperature.',
      },
      sanitary_landfill: {
        label: 'Sanitary Lined Landfill',
        co2ePerKg: 0.02,
        energyMjPerKg: 0.4,
        waterLitersPerKg: 0.2,
        landfillVolumeLitersPerKg: 0.85,
        note: 'Chemically inert, though consumes permanent landfill volume.',
      },
      open_dumping: {
        label: 'Unmanaged / Open Dumping',
        co2ePerKg: 0.03,
        energyMjPerKg: 0.0,
        waterLitersPerKg: 0.4,
        landfillVolumeLitersPerKg: 0.9,
        note: 'Physical injury hazard in ecosystems and recreational waterways.',
      },
    },
  },
  organic_food: {
    name: 'Food Scraps & Organic Matter',
    unitNote: 'Reflects high fugitive methane potential in anoxic landfills',
    pathways: {
      composting: {
        label: 'Aerated Aerobic Composting',
        co2ePerKg: -0.22,
        energyMjPerKg: 1.2,
        waterLitersPerKg: 2.0,
        landfillVolumeLitersPerKg: 0.05,
        note: 'Builds soil organic carbon and avoids anaerobic landfill methane.',
      },
      anaerobic_digestion: {
        label: 'Anaerobic Digestion + Biogas',
        co2ePerKg: -0.58,
        energyMjPerKg: -4.6,
        waterLitersPerKg: 1.5,
        landfillVolumeLitersPerKg: 0.04,
        note: 'Captures methane as renewable energy plus nutrient-rich digestate.',
      },
      wte_incineration: {
        label: 'Incineration (High Moisture Penalty)',
        co2ePerKg: 0.12,
        energyMjPerKg: 1.5,
        waterLitersPerKg: 1.0,
        landfillVolumeLitersPerKg: 0.08,
        note: 'High water content reduces net boiler thermal efficiency.',
      },
      sanitary_landfill: {
        label: 'Sanitary Landfill (Early CH₄)',
        co2ePerKg: 1.18,
        energyMjPerKg: 0.6,
        waterLitersPerKg: 4.5,
        landfillVolumeLitersPerKg: 1.3,
        note: 'Decomposes rapidly before final landfill caps are installed.',
      },
      open_dumping: {
        label: 'Unmanaged / Open Dumping',
        co2ePerKg: 1.75,
        energyMjPerKg: 0.0,
        waterLitersPerKg: 8.8,
        landfillVolumeLitersPerKg: 1.4,
        note: 'Uncaptured methane, odor vectors, and high-BOD leachate.',
      },
    },
  },
  ewaste: {
    name: 'Small Electronics & Circuitry',
    unitNote: 'Precious/base metal displacement & toxic heavy-metal risk',
    pathways: {
      recycling: {
        label: 'Certified E-Waste Urban Mining',
        co2ePerKg: -3.6,
        energyMjPerKg: -42.0,
        waterLitersPerKg: -35.0,
        landfillVolumeLitersPerKg: 0.1,
        note: 'Recovers Cu, Au, Pd, Co and safely neutralizes flame retardants/batteries.',
      },
      sanitary_landfill: {
        label: 'Sanitary Landfill (Improper Disposal)',
        co2ePerKg: 0.45,
        energyMjPerKg: 0.9,
        waterLitersPerKg: 14.0,
        landfillVolumeLitersPerKg: 1.1,
        note: 'Risk of heavy-metal leachate & lithium battery thermal-runaway fires.',
      },
      open_dumping: {
        label: 'Informal Burning / Open Dumping',
        co2ePerKg: 3.4,
        energyMjPerKg: 0.0,
        waterLitersPerKg: 48.0,
        landfillVolumeLitersPerKg: 1.2,
        note: 'Severe dioxin, lead, and brominated toxin contamination.',
      },
    },
  },
};

// Verified Global Reference Datasets (World Bank What a Waste 2.0 & UNEP GWMO 2024)
export const VERIFIED_GLOBAL_COMPOSITION = [
  { category: 'Food & Green Organics', sharePct: 44, source: 'World Bank What a Waste 2.0' },
  { category: 'Paper & Cardboard', sharePct: 17, source: 'World Bank What a Waste 2.0' },
  { category: 'Plastics', sharePct: 12, source: 'World Bank What a Waste 2.0' },
  { category: 'Glass', sharePct: 5, source: 'World Bank What a Waste 2.0' },
  { category: 'Metal', sharePct: 4, source: 'World Bank What a Waste 2.0' },
  { category: 'Wood, Rubber, Leather & Other', sharePct: 18, source: 'World Bank What a Waste 2.0' },
];

export const VERIFIED_REGIONAL_GENERATION = [
  { region: 'East Asia & Pacific', tonnesMillions: 468, perCapitaKgDay: 0.56 },
  { region: 'Europe & Central Asia', tonnesMillions: 392, perCapitaKgDay: 1.18 },
  { region: 'North America', tonnesMillions: 289, perCapitaKgDay: 2.21 },
  { region: 'South Asia', tonnesMillions: 334, perCapitaKgDay: 0.52 },
  { region: 'Latin America & Caribbean', tonnesMillions: 231, perCapitaKgDay: 0.99 },
  { region: 'Sub-Saharan Africa', tonnesMillions: 174, perCapitaKgDay: 0.46 },
  { region: 'Middle East & North Africa', tonnesMillions: 129, perCapitaKgDay: 0.81 },
];

export const VERIFIED_TREATMENT_GLOBAL = [
  { method: 'Open Dumping (Unmanaged)', sharePct: 33, tier: 'High Risk' },
  { method: 'Unspecified / Controlled Landfill', sharePct: 29, tier: 'Transitional' },
  { method: 'Sanitary Landfill (with Gas Capture)', sharePct: 8, tier: 'Engineered' },
  { method: 'Recycling & Composting', sharePct: 19, tier: 'Circular' },
  { method: 'Incineration / Waste-to-Energy', sharePct: 11, tier: 'Thermal' },
];

export interface EcoChallengeItem {
  id: string;
  title: string;
  pillar: 'Reduce' | 'Reuse' | 'Recycle' | 'Science Audit' | 'Community';
  points: number;
  scientificRationale: string;
  verificationStep: string;
}

export const ECO_CHALLENGES: EcoChallengeItem[] = [
  {
    id: 'zero-single-pet-week',
    title: '7-Day Single-Use PET Bottle Elimination',
    pillar: 'Reduce',
    points: 120,
    scientificRationale: 'Eliminating 7× 500mL PET bottles avoids ~0.18 kg of petrochemical polymer demand and downstream microplastic risk.',
    verificationStep: 'Carry a reusable stainless or glass vessel for 7 consecutive days.',
  },
  {
    id: 'resin-audit-home',
    title: 'Household Polymer Resin Code Audit (#1–#7)',
    pillar: 'Science Audit',
    points: 100,
    scientificRationale: 'Separating non-curbside polymers (#3 PVC, #6 PS, #7 multilayer films) prevents bale contamination at MRFs.',
    verificationStep: 'Inspect and sort 15 packaging items by embossed SPI/ASTM resin triangle.',
  },
  {
    id: 'clean-dry-prep',
    title: 'Zero-Residue Rinse & Dry Protocol',
    pillar: 'Recycle',
    points: 90,
    scientificRationale: 'Food sugars and lipids degrade cellulose pulp fiber bonding and hydrolyze PET during remelt extrusion.',
    verificationStep: 'Empty, lightly rinse, and air-dry all rigid containers for one recycling cycle.',
  },
  {
    id: 'ewaste-battery-safe',
    title: 'Dedicated E-Waste & Lithium Cell Drop-Off',
    pillar: 'Recycle',
    points: 150,
    scientificRationale: 'Diverts heavy metals and prevents lithium-ion thermal runaway fires inside municipal collection trucks.',
    verificationStep: 'Gather dormant cables, batteries, or dead electronics for certified WEEE take-back.',
  },
  {
    id: 'compost-cn-balance',
    title: 'Balanced Carbon-to-Nitrogen Compost Batch',
    pillar: 'Reuse',
    points: 130,
    scientificRationale: 'Maintaining ~25:1–30:1 C:N ratio feeds aerobic thermophiles and avoids anoxic landfill methane generation.',
    verificationStep: 'Combine nitrogen-rich kitchen scraps with 2–3× volume of dry leaves or shredded uncoated paper.',
  },
  {
    id: 'wastewatch-field-map',
    title: 'Community WasteWatch Hotspot Documentation',
    pillar: 'Community',
    points: 140,
    scientificRationale: 'Geotagged citizen observations help quantify illegal dumping corridors and stormwater litter pathways.',
    verificationStep: 'Log one verified neighborhood waste observation in the WasteWatch Community module.',
  },
  {
    id: 'school-audit-record',
    title: 'Scientific Mass-Balance Waste Audit',
    pillar: 'Science Audit',
    points: 160,
    scientificRationale: 'Gravimetric sorting quantifies actual contamination fractions rather than relying on visual estimates.',
    verificationStep: 'Complete and finalize an investigation record in the Scientific Research Laboratory.',
  },
  {
    id: 'glass-jar-upcycle',
    title: 'Closed-Loop Glass Container Reuse',
    pillar: 'Reuse',
    points: 85,
    scientificRationale: 'Direct jar reuse saves 100% of cullet furnace remelting energy (~1,450 °C) and transport fuel.',
    verificationStep: 'Sanitize and repurpose 5 food glass jars for dry pantry or laboratory storage.',
  },
];

export const ACHIEVEMENT_BADGES = [
  { id: 'Polymer Detective', thresholdPoints: 100, description: 'Completed initial material science and resin audits.' },
  { id: 'Circular Steward', thresholdPoints: 300, description: 'Sustained source reduction and zero-contamination habits.' },
  { id: 'Field Observer', thresholdPoints: 500, description: 'Contributed active scientific and community environmental actions.' },
  { id: 'Zero-Waste Researcher', thresholdPoints: 800, description: 'Mastered cross-disciplinary waste science and circular engineering.' },
];
