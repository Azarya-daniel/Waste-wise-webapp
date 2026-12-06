export const LEGACY_WASTE_CATEGORIES = [
  'Plastic Polymer',
  'Metal',
  'Glass',
  'Paper & Cardboard',
  'Organic',
  'Electronic Waste',
  'Composite / Multi-Material',
  'Hazardous / Special',
  'Uncertain / Other',
] as const;

export type LegacyWasteCategory = (typeof LEGACY_WASTE_CATEGORIES)[number];

export const SCANNER_WASTE_CATEGORIES = [
  'Organic / Biodegradable Waste',
  'Plastic Waste',
  'Paper and Cardboard',
  'Glass Waste',
  'Metal Waste',
  'Electronic Waste',
  'Textile Waste',
  'Hazardous Household Waste',
  'Rubber Waste',
  'Mixed / Composite Waste',
  'Other / Uncertain Waste',
] as const;

export type ScannerWasteCategory = (typeof SCANNER_WASTE_CATEGORIES)[number];

// Preserve WasteCategory for Material Encyclopedia & saved Firestore records while allowing scanner categories
export type WasteCategory = LegacyWasteCategory | ScannerWasteCategory;

export const WASTE_CATEGORIES = SCANNER_WASTE_CATEGORIES;

export const WASTE_NATURES = ['organic', 'inorganic', 'mixed', 'uncertain'] as const;

export type WasteNature = (typeof WASTE_NATURES)[number];

export const CONFIDENCE_LEVELS = ['high', 'medium', 'low'] as const;

export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];

export const CANONICAL_RESIN_CODES = [
  '#1 PET',
  '#2 HDPE',
  '#3 PVC',
  '#4 LDPE',
  '#5 PP',
  '#6 PS',
  '#7 Other',
  'Uncertain Plastic',
  'N/A',
] as const;

export type CanonicalResinCode = (typeof CANONICAL_RESIN_CODES)[number];

export interface MaterialPropertyItem {
  property: string;
  value: string;
}

export interface WasteAnalysisResult {
  objectName: string;
  material: string;
  primaryMaterial: string;
  secondaryMaterials: string[];
  isComposite: boolean;
  wasteCategory: ScannerWasteCategory;
  subCategory: string;
  organicFraction: string;
  wasteNature: WasteNature;
  categoryRationale: string;
  resinCode: string;
  confidence: ConfidenceLevel;
  confidenceScore: number;
  summary: string;
  composition: string;
  physicalChemicalProperties: MaterialPropertyItem[];
  environmentalConsequences: string;
  biodegradability: string;
  compostingSuitability: string;
  recyclingOrReuseOptions: string[];
  recommendedAction: string;
  uncertaintyNotes: string;
}

export interface WasteClassificationContext {
  objectName?: string;
  material?: string;
  primaryMaterial?: string;
  secondaryMaterials?: string[];
  isComposite?: boolean;
  subCategory?: string;
  summary?: string;
}

function stripTrailingCommasOutsideStrings(jsonText: string): string {
  let out = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < jsonText.length; i++) {
    const ch = jsonText[i];

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === ',') {
      let j = i + 1;
      while (j < jsonText.length && /\s/.test(jsonText[j])) {
        j++;
      }
      if (j < jsonText.length && (jsonText[j] === '}' || jsonText[j] === ']')) {
        continue;
      }
    }

    out += ch;
  }

  return out;
}

function extractFirstBalancedJsonObject(text: string): string | null {
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '{') {
      if (depth === 0) {
        start = i;
      }
      depth++;
    } else if (ch === '}') {
      if (depth > 0) {
        depth--;
        if (depth === 0 && start !== -1) {
          return text.slice(start, i + 1);
        }
      }
    }
  }

  return null;
}

function tryParseJsonCandidate(candidate: string): { ok: true; value: unknown } | { ok: false } {
  const trimmed = candidate.trim();
  if (!trimmed) {
    return { ok: false };
  }
  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    try {
      const cleaned = stripTrailingCommasOutsideStrings(trimmed);
      return { ok: true, value: JSON.parse(cleaned) };
    } catch {
      return { ok: false };
    }
  }
}

export function extractJsonFromModelText(rawText: string): unknown {
  if (typeof rawText !== 'string') {
    throw new Error('AI model did not return textual output.');
  }

  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    throw new Error('AI model returned an empty response.');
  }

  const direct = tryParseJsonCandidate(cleaned);
  if (direct.ok) {
    return direct.value;
  }

  const fenceRegex = /```(?:json|JSON)?\s*([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(cleaned)) !== null) {
    const insideFence = match[1]?.trim() ?? '';
    const parsedFence = tryParseJsonCandidate(insideFence);
    if (parsedFence.ok) {
      return parsedFence.value;
    }
    const balancedInFence = extractFirstBalancedJsonObject(insideFence);
    if (balancedInFence) {
      const parsedObj = tryParseJsonCandidate(balancedInFence);
      if (parsedObj.ok) {
        return parsedObj.value;
      }
    }
  }

  const strippedFences = cleaned
    .replace(/^```(?:json|JSON)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsedStripped = tryParseJsonCandidate(strippedFences);
  if (parsedStripped.ok) {
    return parsedStripped.value;
  }

  const balanced = extractFirstBalancedJsonObject(strippedFences);
  if (balanced) {
    const parsedBalanced = tryParseJsonCandidate(balanced);
    if (parsedBalanced.ok) {
      return parsedBalanced.value;
    }
  }

  throw new Error(
    'AI returned malformed or incomplete structured output that could not be parsed.'
  );
}

function asNonEmptyString(val: unknown): string | null {
  if (typeof val !== 'string') {
    return null;
  }
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeSecondaryMaterials(
  rawSecondary: unknown,
  primaryMaterial: string
): string[] {
  const candidates: string[] = [];
  if (Array.isArray(rawSecondary)) {
    for (const item of rawSecondary) {
      const str = asNonEmptyString(item);
      if (str) candidates.push(str);
    }
  } else if (typeof rawSecondary === 'string') {
    for (const part of rawSecondary.split(/[;,]/)) {
      const str = part.trim();
      if (str) candidates.push(str);
    }
  }

  const primaryLower = primaryMaterial.trim().toLowerCase();
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of candidates) {
    const lower = item.toLowerCase();
    if (
      lower === 'none' ||
      lower === 'n/a' ||
      lower === 'na' ||
      lower === 'null' ||
      lower === 'none detected' ||
      lower === primaryLower ||
      seen.has(lower)
    ) {
      continue;
    }
    seen.add(lower);
    result.push(item.slice(0, 120));
    if (result.length >= 8) break;
  }

  return result;
}

const CATEGORY_SYNONYMS: Record<string, ScannerWasteCategory> = {
  'organic / biodegradable waste': 'Organic / Biodegradable Waste',
  organic: 'Organic / Biodegradable Waste',
  'organic waste': 'Organic / Biodegradable Waste',
  biodegradable: 'Organic / Biodegradable Waste',
  'biodegradable waste': 'Organic / Biodegradable Waste',
  'food waste': 'Organic / Biodegradable Waste',
  'garden waste': 'Organic / Biodegradable Waste',
  compostable: 'Organic / Biodegradable Waste',
  'plastic waste': 'Plastic Waste',
  'plastic polymer': 'Plastic Waste',
  plastic: 'Plastic Waste',
  'paper and cardboard': 'Paper and Cardboard',
  'paper & cardboard': 'Paper and Cardboard',
  paper: 'Paper and Cardboard',
  cardboard: 'Paper and Cardboard',
  'glass waste': 'Glass Waste',
  glass: 'Glass Waste',
  'metal waste': 'Metal Waste',
  metal: 'Metal Waste',
  'electronic waste': 'Electronic Waste',
  'e-waste': 'Electronic Waste',
  ewaste: 'Electronic Waste',
  'textile waste': 'Textile Waste',
  textile: 'Textile Waste',
  fabric: 'Textile Waste',
  'hazardous household waste': 'Hazardous Household Waste',
  'hazardous / special': 'Hazardous Household Waste',
  hazardous: 'Hazardous Household Waste',
  'rubber waste': 'Rubber Waste',
  rubber: 'Rubber Waste',
  'mixed / composite waste': 'Mixed / Composite Waste',
  'composite / multi-material': 'Mixed / Composite Waste',
  composite: 'Mixed / Composite Waste',
  mixed: 'Mixed / Composite Waste',
  'other / uncertain waste': 'Other / Uncertain Waste',
  'uncertain / other': 'Other / Uncertain Waste',
  uncertain: 'Other / Uncertain Waste',
  other: 'Other / Uncertain Waste',
};

function hasAnyKeyword(haystack: string, keywords: string[]): boolean {
  return keywords.some((kw) => haystack.includes(kw));
}

function hasWord(haystack: string, pattern: RegExp): boolean {
  return pattern.test(haystack);
}

function inferOverrideFromContext(
  rawCategory: ScannerWasteCategory,
  context?: WasteClassificationContext
): ScannerWasteCategory {
  if (!context) {
    return rawCategory;
  }

  const combined = [
    context.objectName,
    context.primaryMaterial,
    context.material,
    context.subCategory,
    ...(context.secondaryMaterials ?? []),
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .toLowerCase();

  if (!combined) {
    return rawCategory;
  }

  // 1. Standalone batteries, CFL mercury lamps, pressurized aerosols, paints, solvents, treated lumber -> Hazardous Household Waste
  const isWholeElectronicDevice = hasAnyKeyword(combined, [
    'smartphone',
    'laptop',
    'tablet',
    'desktop',
    'monitor',
    'television',
    'circuit board',
    'motherboard',
    'pcb',
    'router',
    'keyboard',
    'mouse',
    'printer',
  ]);

  const isStandaloneBattery =
    (hasAnyKeyword(combined, [
      'lithium-ion',
      'lithium ion',
      'li-ion',
      'alkaline battery',
      'button cell',
      'coin cell',
      'nimh battery',
      'lead-acid',
      'car battery',
      'aa battery',
      'aaa battery',
      '9v battery',
    ]) ||
      /\b(lipo|18650|nicd|batter(?:y|ies))\b/.test(combined)) &&
    !isWholeElectronicDevice;

  const isHazardousChemicalOrLamp =
    hasAnyKeyword(combined, [
      'compact fluorescent',
      'fluorescent tube',
      'mercury thermometer',
      'mercury switch',
      'aerosol can',
      'spray paint',
      'oil-based paint',
      'latex paint',
      'paint can',
      'paint thinner',
      'motor oil',
      'waste oil',
      'used oil',
      'drain cleaner',
      'propane cylinder',
      'lighter fluid',
      'chromated copper arsenate',
    ]) ||
    /\b(cfl|cca|acq|solvent|solvents|acetone|turpentine|pesticide|pesticides|herbicide|insecticide|bleach|ammonia|antifreeze|creosote|pressure-treated|pressure treated|treated wood|treated lumber)\b/.test(
      combined
    );

  if (isStandaloneBattery || isHazardousChemicalOrLamp) {
    // Allow painted/varnished wood if already tagged Mixed / Composite Waste only when non-preservative,
    // otherwise route hazardous items strictly to Hazardous Household Waste.
    if (
      rawCategory !== 'Hazardous Household Waste' &&
      !(
        rawCategory === 'Mixed / Composite Waste' &&
        /\b(painted wood|varnished wood)\b/.test(combined) &&
        !/\b(pressure-treated|pressure treated|creosote|cca|acq)\b/.test(combined)
      )
    ) {
      return 'Hazardous Household Waste';
    }
    return rawCategory;
  }

  // 2. Bioplastics (PLA / CPLA / PHA / "compostable plastic") -> Plastic Waste (never Organic / Biodegradable Waste)
  const isBioplastic =
    /\b(pla|cpla|pha|phb|pbat)\b/.test(combined) ||
    hasAnyKeyword(combined, [
      'polylactic acid',
      'bioplastic',
      'bio-plastic',
      'compostable plastic',
      'biodegradable plastic',
      'cornstarch plastic',
    ]);
  if (isBioplastic && rawCategory === 'Organic / Biodegradable Waste') {
    return 'Plastic Waste';
  }

  // 3. Organic cotton / apparel / fabric textiles -> Textile Waste (never Organic / Biodegradable Waste)
  const hasTextileGarmentCue = hasAnyKeyword(combined, [
    't-shirt',
    'tshirt',
    'shirt',
    'garment',
    'apparel',
    'clothing',
    'clothes',
    'textile',
    'fabric',
    'cloth',
    'denim',
    'jeans',
    'sweater',
    'hoodie',
    'jacket',
    'trouser',
    'pants',
    'sock',
    'socks',
    'towel',
    'bedsheet',
    'linen',
    'canvas',
    'upholstery',
    'polyester',
    'nylon',
    'fleece',
    'spandex',
    'elastane',
    'acrylic yarn',
    'wool sweater',
  ]);
  const isNaturalTwineOrRawPlant = hasAnyKeyword(combined, [
    'twine',
    'cotton ball',
    'cotton swab',
    'raw cotton boll',
    'jute string',
  ]);
  if (
    hasTextileGarmentCue &&
    !isNaturalTwineOrRawPlant &&
    (rawCategory === 'Organic / Biodegradable Waste' ||
      rawCategory === 'Other / Uncertain Waste')
  ) {
    return 'Textile Waste';
  }

  // 4. Laminated cartons, plastic-lined cardboard, rubber-coated metal, thermal receipts -> Mixed / Composite Waste
  const isCompositeAssemblyCue =
    hasAnyKeyword(combined, [
      'tetra pak',
      'tetrapak',
      'aseptic carton',
      'laminated carton',
      'plastic-lined',
      'plastic lined',
      'poly-lined',
      'poly lined',
      'poly-coated',
      'poly coated',
      'pe-coated',
      'pe coated',
      'foil-lined',
      'foil lined',
      'coated coffee cup',
      'paper coffee cup',
      'waxed cardboard',
      'wax-coated cardboard',
      'rubber-coated',
      'rubber coated',
      'rubberized metal',
      'rubberized steel',
      'blister pack',
      'metallized film',
      'chip bag',
      'crisp packet',
      'thermal receipt',
      'thermal paper',
      'bpa receipt',
      'bps receipt',
      'synthetic tea bag',
      'nylon tea bag',
      'polypropylene tea bag',
      'multi-material',
      'composite',
    ]) ||
    (context.isComposite === true &&
      rawCategory !== 'Electronic Waste' &&
      rawCategory !== 'Hazardous Household Waste' &&
      rawCategory !== 'Textile Waste' &&
      rawCategory !== 'Mixed / Composite Waste' &&
      (context.secondaryMaterials?.length ?? 0) > 0);

  if (isCompositeAssemblyCue) {
    return 'Mixed / Composite Waste';
  }

  // 5. Rubber-only items misrouted to Other or Plastic
  if (
    hasAnyKeyword(combined, [
      'vulcanized rubber',
      'natural rubber',
      'synthetic rubber',
      'latex glove',
      'nitrile glove',
      'silicone',
      'neoprene',
      'rubber band',
      'rubber tire',
      'inner tube',
      'elastomer',
    ]) &&
    (rawCategory === 'Other / Uncertain Waste' ||
      rawCategory === 'Organic / Biodegradable Waste')
  ) {
    return 'Rubber Waste';
  }

  return rawCategory;
}

export function normalizeWasteCategory(
  val: unknown,
  context?: WasteClassificationContext
): ScannerWasteCategory {
  let resolved: ScannerWasteCategory = 'Other / Uncertain Waste';

  if (typeof val === 'string') {
    const trimmed = val.trim();
    const exact = SCANNER_WASTE_CATEGORIES.find((c) => c === trimmed);
    if (exact) {
      resolved = exact;
    } else {
      const lower = trimmed.toLowerCase();
      if (CATEGORY_SYNONYMS[lower]) {
        resolved = CATEGORY_SYNONYMS[lower];
      } else if (
        hasAnyKeyword(lower, [
          'tetra pak',
          'tetrapak',
          'laminated',
          'plastic-lined',
          'poly-coated',
          'foil-lined',
          'rubber-coated',
          'thermal receipt',
          'thermal paper',
          'composite',
          'multi-material',
          'multi material',
        ]) ||
        /\bmixed\b/.test(lower)
      ) {
        resolved = 'Mixed / Composite Waste';
      } else if (
        hasAnyKeyword(lower, [
          'hazard',
          'battery',
          'batteries',
          'lithium',
          'li-ion',
          'fluorescent',
          'mercury',
          'aerosol',
          'solvent',
          'pesticide',
          'paint',
          'motor oil',
          'chemical',
        ]) ||
        hasWord(lower, /\b(cfl|cca|acq|treated wood|pressure-treated|creosote)\b/)
      ) {
        resolved = 'Hazardous Household Waste';
      } else if (
        hasAnyKeyword(lower, [
          'textile',
          'fabric',
          'cloth',
          'garment',
          'apparel',
          't-shirt',
          'shirt',
          'denim',
          'cotton',
          'polyester',
          'wool',
          'linen',
        ])
      ) {
        resolved = 'Textile Waste';
      } else if (
        hasAnyKeyword(lower, [
          'rubber',
          'latex',
          'tire',
          'silicone',
          'neoprene',
          'elastomer',
          'nitrile',
        ])
      ) {
        resolved = 'Rubber Waste';
      } else if (
        hasAnyKeyword(lower, [
          'electr',
          'e-waste',
          'ewaste',
          'circuit',
          'pcb',
          'weee',
        ])
      ) {
        resolved = 'Electronic Waste';
      } else if (
        hasAnyKeyword(lower, [
          'plastic',
          'polymer',
          'bioplastic',
          'polylactic',
          'polyethylene',
          'polypropylene',
          'polystyrene',
          'polyvinyl',
          'styrofoam',
        ]) ||
        hasWord(lower, /\b(pet|hdpe|pvc|ldpe|pp|ps|pla)\b/)
      ) {
        resolved = 'Plastic Waste';
      } else if (
        hasAnyKeyword(lower, ['paper', 'cardboard', 'corrugated', 'kraft'])
      ) {
        resolved = 'Paper and Cardboard';
      } else if (hasAnyKeyword(lower, ['glass', 'silicate', 'cullet'])) {
        resolved = 'Glass Waste';
      } else if (
        hasAnyKeyword(lower, [
          'metal',
          'aluminum',
          'aluminium',
          'steel',
          'tinplate',
          'copper',
          'brass',
        ])
      ) {
        resolved = 'Metal Waste';
      } else if (
        hasAnyKeyword(lower, ['organic', 'biodegrad', 'compost', 'food', 'garden', 'plant'])
      ) {
        resolved = 'Organic / Biodegradable Waste';
      }
    }
  }

  return inferOverrideFromContext(resolved, context);
}

export function toFirestoreScanCategory(category: WasteCategory): LegacyWasteCategory {
  const normalized = normalizeWasteCategory(category);
  switch (normalized) {
    case 'Organic / Biodegradable Waste':
      return 'Organic';
    case 'Plastic Waste':
      return 'Plastic Polymer';
    case 'Paper and Cardboard':
      return 'Paper & Cardboard';
    case 'Glass Waste':
      return 'Glass';
    case 'Metal Waste':
      return 'Metal';
    case 'Electronic Waste':
      return 'Electronic Waste';
    case 'Hazardous Household Waste':
      return 'Hazardous / Special';
    case 'Mixed / Composite Waste':
      return 'Composite / Multi-Material';
    case 'Textile Waste':
    case 'Rubber Waste':
    case 'Other / Uncertain Waste':
    default:
      return 'Uncertain / Other';
  }
}

export function normalizeResinCode(
  rawResinCode: unknown,
  category: ScannerWasteCategory,
  context?: WasteClassificationContext
): CanonicalResinCode {
  // Never assign a plastic resin code to non-plastic materials
  if (category !== 'Plastic Waste') {
    return 'N/A';
  }

  const rawText = asNonEmptyString(rawResinCode) ?? '';
  const combinedHint = [
    rawText,
    context?.primaryMaterial,
    context?.material,
    context?.objectName,
    context?.subCategory,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .toLowerCase();

  const matchSource = rawText.trim().toLowerCase();
  const resolveFromText = (text: string): CanonicalResinCode | null => {
    if (!text) return null;
    if (
      /\b(1|pet|pete)\b/.test(text) ||
      text.includes('#1') ||
      text.includes('polyethylene terephthalate')
    ) {
      return '#1 PET';
    }
    if (
      /\b(2|hdpe|pe-hd|pehd)\b/.test(text) ||
      text.includes('#2') ||
      text.includes('high-density polyethylene') ||
      text.includes('high density polyethylene')
    ) {
      return '#2 HDPE';
    }
    if (
      /\b(3|pvc|v)\b/.test(text) ||
      text.includes('#3') ||
      text.includes('polyvinyl chloride')
    ) {
      return '#3 PVC';
    }
    if (
      /\b(4|ldpe|lldpe|pe-ld|peld)\b/.test(text) ||
      text.includes('#4') ||
      text.includes('low-density polyethylene') ||
      text.includes('low density polyethylene')
    ) {
      return '#4 LDPE';
    }
    if (
      /\b(5|pp)\b/.test(text) ||
      text.includes('#5') ||
      text.includes('polypropylene')
    ) {
      return '#5 PP';
    }
    if (
      /\b(6|ps|eps|xps|hips)\b/.test(text) ||
      text.includes('#6') ||
      text.includes('polystyrene') ||
      text.includes('styrofoam')
    ) {
      return '#6 PS';
    }
    if (
      /\b(7|pla|cpla|pha|abs|pc|other)\b/.test(text) ||
      text.includes('#7') ||
      text.includes('polylactic') ||
      text.includes('polycarbonate') ||
      text.includes('bioplastic') ||
      text.includes('acrylic') ||
      text.includes('pmma') ||
      text.includes('nylon')
    ) {
      return '#7 Other';
    }
    return null;
  };

  if (
    matchSource === 'uncertain' ||
    matchSource === 'uncertain plastic' ||
    matchSource === 'unknown'
  ) {
    return 'Uncertain Plastic';
  }

  if (matchSource && matchSource !== 'n/a' && matchSource !== 'na') {
    const fromRaw = resolveFromText(matchSource);
    if (fromRaw) {
      return fromRaw;
    }
  }

  // Fallback to explicit polymer clue in material/object if model left resinCode vague
  const fromContext = resolveFromText(combinedHint);
  if (fromContext) {
    return fromContext;
  }

  return 'Uncertain Plastic';
}

export function normalizeWasteNature(
  rawNature: unknown,
  category: ScannerWasteCategory,
  context?: WasteClassificationContext
): WasteNature {
  const combined = [
    context?.objectName,
    context?.primaryMaterial,
    context?.material,
    context?.subCategory,
    ...(context?.secondaryMaterials ?? []),
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .toLowerCase();

  let parsedRaw: WasteNature | null = null;
  if (typeof rawNature === 'string') {
    const lower = rawNature.trim().toLowerCase();
    if (lower === 'organic' || lower === 'inorganic' || lower === 'mixed' || lower === 'uncertain') {
      parsedRaw = lower;
    } else if (lower.includes('organic') && !lower.includes('inorganic')) {
      parsedRaw = 'organic';
    } else if (lower.includes('inorganic')) {
      parsedRaw = 'inorganic';
    } else if (lower.includes('mix') || lower.includes('composite')) {
      parsedRaw = 'mixed';
    } else if (lower.includes('uncertain')) {
      parsedRaw = 'uncertain';
    }
  }

  // Enforce strict consistency with classified category and material composition
  switch (category) {
    case 'Organic / Biodegradable Waste':
      return 'organic';

    case 'Other / Uncertain Waste':
      return 'uncertain';

    case 'Plastic Waste':
    case 'Glass Waste':
    case 'Metal Waste':
    case 'Electronic Waste':
    case 'Rubber Waste':
      return 'inorganic';

    case 'Hazardous Household Waste':
      if (
        hasAnyKeyword(combined, [
          'wood',
          'lumber',
          'timber',
          'creosote',
          'cca',
          'acq',
        ])
      ) {
        return 'mixed';
      }
      return 'inorganic';

    case 'Textile Waste': {
      const hasNaturalFiber = hasAnyKeyword(combined, [
        'cotton',
        'wool',
        'linen',
        'hemp',
        'silk',
        'jute',
        'bamboo',
        'rayon',
        'viscose',
        'lyocell',
      ]);
      const hasSyntheticFiber = hasAnyKeyword(combined, [
        'polyester',
        'nylon',
        'acrylic',
        'spandex',
        'elastane',
        'polypropylene',
        'fleece',
        'lycra',
      ]);
      if (hasSyntheticFiber && !hasNaturalFiber) {
        return 'inorganic';
      }
      // Dyed/stitched/blended natural apparel is never kitchen/compost "organic"
      return 'mixed';
    }

    case 'Paper and Cardboard': {
      if (
        context?.isComposite ||
        /\b(coated|poly-coated|pe-coated|plastic-coated|wax-coated|tape|glossy|wax|plastic|foil|printed|ink|adhesive)\b/.test(
          combined
        ) ||
        parsedRaw === 'mixed'
      ) {
        return 'mixed';
      }
      return 'organic';
    }

    case 'Mixed / Composite Waste': {
      const hasBiologicalComponent = hasAnyKeyword(combined, [
        'paper',
        'cardboard',
        'paperboard',
        'cellulose',
        'wood',
        'cotton',
        'food',
        'organic',
        'plant',
        'bamboo',
        'cork',
        'tea',
        'coffee',
        'thermal receipt',
        'thermal paper',
        'tetra pak',
        'tetrapak',
        'carton',
      ]);
      const isPurelyInorganicComposite =
        !hasBiologicalComponent &&
        hasAnyKeyword(combined, [
          'rubber',
          'metal',
          'steel',
          'aluminum',
          'aluminium',
          'glass',
          'plastic',
          'polymer',
          'silicone',
          'fiberglass',
          'foil',
          'pvc',
          'ceramic',
        ]);
      if (isPurelyInorganicComposite) {
        return 'inorganic';
      }
      return 'mixed';
    }
  }
}

function defaultSubCategory(
  category: ScannerWasteCategory,
  primaryMaterial: string,
  resinCode: string
): string {
  switch (category) {
    case 'Organic / Biodegradable Waste':
      return `Biodegradable Fraction · ${primaryMaterial}`;
    case 'Paper and Cardboard':
      return `Cellulose Fiber · ${primaryMaterial}`;
    case 'Plastic Waste':
      return resinCode && resinCode !== 'N/A' && resinCode !== 'Uncertain Plastic'
        ? `${resinCode} Polymer · ${primaryMaterial}`
        : `Synthetic Polymer · ${primaryMaterial}`;
    case 'Textile Waste':
      return `Textile Fiber Stream · ${primaryMaterial}`;
    case 'Rubber Waste':
      return `Elastomer / Rubber · ${primaryMaterial}`;
    case 'Hazardous Household Waste':
      return `Regulated HHW · ${primaryMaterial}`;
    case 'Mixed / Composite Waste':
      return `Multi-Material Composite · ${primaryMaterial}`;
    case 'Other / Uncertain Waste':
      return `Unverified Visual Fraction · ${primaryMaterial}`;
    default:
      return `${category} · ${primaryMaterial}`;
  }
}

function defaultOrganicFraction(
  wasteNature: WasteNature,
  category: ScannerWasteCategory,
  primaryMaterial: string,
  secondaryMaterials: string[]
): string {
  if (category === 'Paper and Cardboard') {
    return 'Processed plant cellulose fiber (recyclable; uncoated non-glossy fiber is carbon-rich compostable)';
  }
  if (category === 'Organic / Biodegradable Waste') {
    return primaryMaterial;
  }
  if (category === 'Textile Waste') {
    return wasteNature === 'mixed'
      ? `Processed natural/blended textile fibers (${primaryMaterial}); dyes, finishes, and synthetic threads prevent standard composting`
      : 'None (Synthetic polymer textile fibers)';
  }
  if (wasteNature === 'mixed') {
    const layers = [primaryMaterial, ...secondaryMaterials].join(' + ');
    return `Combined organic and synthetic/treated fraction (${layers})`;
  }
  if (wasteNature === 'uncertain') {
    return 'Unconfirmed from visual evidence alone';
  }
  return 'None (Inorganic or synthetic material)';
}

function defaultCompostingSuitability(
  wasteNature: WasteNature,
  category: ScannerWasteCategory,
  resinCode: string
): string {
  if (category === 'Organic / Biodegradable Waste') {
    return 'Suitable for aerobic composting or municipal green/organics collection depending on moisture balance, C:N ratio, and absence of non-biodegradable contaminants.';
  }
  if (category === 'Paper and Cardboard') {
    return 'Uncoated, food-soiled paper or shredded plain cardboard can serve as carbon-rich brown material in composting; plastic-lined, thermal, or glossy coated paper is not compostable.';
  }
  if (category === 'Plastic Waste' && resinCode === '#7 Other') {
    return 'Not suitable for home composting. Even bio-based PLA (#7) requires controlled industrial thermophilic composting (>58 °C, ASTM D6400/EN 13432) and does not break down in backyard bins or ambient soil.';
  }
  if (category === 'Hazardous Household Waste') {
    return 'Do NOT compost or place in municipal bins. Contains hazardous chemicals, heavy metals, or pressurized/reactive components requiring certified hazardous waste collection.';
  }
  if (category === 'Textile Waste') {
    return 'Not recommended for home composting due to textile dyes, optical brighteners, chemical finishes, and synthetic sewing threads; prioritize reuse, repair, or textile recycling.';
  }
  if (wasteNature === 'mixed' || category === 'Mixed / Composite Waste') {
    return 'Not suitable for home composting unless verified biodegradable components are physically separated from synthetic liners, plastics, foils, or chemical coatings.';
  }
  if (category === 'Other / Uncertain Waste') {
    return 'Composting suitability cannot be verified from visual evidence alone; keep out of compost bins unless material identity is confirmed.';
  }
  return 'Not compostable. Keep out of compost bins and organic waste streams.';
}

function normalizeConfidence(
  rawConfidence: unknown,
  rawScore: unknown,
  category: ScannerWasteCategory,
  wasteNature: WasteNature
): { confidence: ConfidenceLevel; confidenceScore: number } {
  let numericScore =
    typeof rawScore === 'number' && Number.isFinite(rawScore)
      ? Math.max(0, Math.min(100, Math.round(rawScore)))
      : typeof rawScore === 'string' && rawScore.trim() !== '' && Number.isFinite(Number(rawScore))
      ? Math.max(0, Math.min(100, Math.round(Number(rawScore))))
      : null;

  if (numericScore === null && typeof rawConfidence === 'string') {
    const lower = rawConfidence.trim().toLowerCase();
    if (lower === 'high') numericScore = 85;
    else if (lower === 'medium') numericScore = 60;
    else if (lower === 'low') numericScore = 35;
  }

  let resolvedScore = numericScore ?? 50;

  // Enforce uncertainty cap so ambiguous / unknown classifications are never labeled high confidence
  if (category === 'Other / Uncertain Waste' || wasteNature === 'uncertain') {
    resolvedScore = Math.min(resolvedScore, 44);
  }

  // Always derive categorical confidence strictly from resolvedScore so label and score never contradict
  const resolvedConfidence: ConfidenceLevel =
    resolvedScore >= 75 ? 'high' : resolvedScore >= 45 ? 'medium' : 'low';

  return {
    confidence: resolvedConfidence,
    confidenceScore: resolvedScore,
  };
}

export function validateAndNormalizeWasteAnalysis(
  input: unknown
): { ok: true; data: WasteAnalysisResult } | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      ok: false,
      error: 'AI response was not a structured analysis object.',
    };
  }

  const record = input as Record<string, unknown>;

  const primaryCandidate =
    asNonEmptyString(record.primaryMaterial) ?? asNonEmptyString(record.material);
  const materialCandidate =
    asNonEmptyString(record.material) ?? primaryCandidate;

  const requiredStrings: Array<{
    key: keyof Pick<
      WasteAnalysisResult,
      | 'objectName'
      | 'summary'
      | 'composition'
      | 'environmentalConsequences'
      | 'biodegradability'
      | 'recommendedAction'
      | 'uncertaintyNotes'
    >;
    label: string;
  }> = [
    { key: 'objectName', label: 'objectName' },
    { key: 'summary', label: 'summary' },
    { key: 'composition', label: 'composition' },
    { key: 'environmentalConsequences', label: 'environmentalConsequences' },
    { key: 'biodegradability', label: 'biodegradability' },
    { key: 'recommendedAction', label: 'recommendedAction' },
    { key: 'uncertaintyNotes', label: 'uncertaintyNotes' },
  ];

  const missingFields: string[] = [];
  if (!primaryCandidate || !materialCandidate) {
    missingFields.push('material');
  }
  for (const field of requiredStrings) {
    if (!asNonEmptyString(record[field.key])) {
      missingFields.push(field.label);
    }
  }

  if (missingFields.length > 0) {
    return {
      ok: false,
      error: `Incomplete AI material report (missing: ${missingFields.join(', ')}).`,
    };
  }

  const objectName = asNonEmptyString(record.objectName)!;
  const primaryMaterial = primaryCandidate!;
  const material = materialCandidate!;
  const secondaryMaterials = normalizeSecondaryMaterials(
    record.secondaryMaterials,
    primaryMaterial
  );

  const rawProps = Array.isArray(record.physicalChemicalProperties)
    ? record.physicalChemicalProperties
    : [];
  const physicalChemicalProperties: MaterialPropertyItem[] = rawProps
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const entry = item as Record<string, unknown>;
      const property = asNonEmptyString(entry.property);
      const value = asNonEmptyString(entry.value);
      if (!property || !value) return null;
      return { property, value };
    })
    .filter((item): item is MaterialPropertyItem => item !== null);

  const rawOptions = Array.isArray(record.recyclingOrReuseOptions)
    ? record.recyclingOrReuseOptions
    : [];
  const recyclingOrReuseOptions = rawOptions
    .map((opt) => asNonEmptyString(opt))
    .filter((opt): opt is string => opt !== null);

  const explicitComposite =
    typeof record.isComposite === 'boolean' ? record.isComposite : null;
  const rawSubCategory = asNonEmptyString(record.subCategory) ?? undefined;
  const rawSummary = asNonEmptyString(record.summary)!;

  const preliminaryContext: WasteClassificationContext = {
    objectName,
    material,
    primaryMaterial,
    secondaryMaterials,
    isComposite: explicitComposite ?? secondaryMaterials.length > 0,
    subCategory: rawSubCategory,
    summary: rawSummary,
  };

  const wasteCategory = normalizeWasteCategory(
    record.wasteCategory,
    preliminaryContext
  );

  const isComposite =
    explicitComposite !== null
      ? explicitComposite || wasteCategory === 'Mixed / Composite Waste'
      : wasteCategory === 'Mixed / Composite Waste' ||
        secondaryMaterials.length > 0;

  const fullContext: WasteClassificationContext = {
    ...preliminaryContext,
    isComposite,
  };

  const wasteNature = normalizeWasteNature(
    record.wasteNature,
    wasteCategory,
    fullContext
  );

  const resinCode = normalizeResinCode(
    record.resinCode,
    wasteCategory,
    fullContext
  );

  const { confidence, confidenceScore } = normalizeConfidence(
    record.confidence,
    record.confidenceScore,
    wasteCategory,
    wasteNature
  );

  const normalized: WasteAnalysisResult = {
    objectName,
    material,
    primaryMaterial,
    secondaryMaterials,
    isComposite,
    wasteCategory,
    subCategory:
      rawSubCategory ??
      defaultSubCategory(wasteCategory, primaryMaterial, resinCode),
    organicFraction:
      asNonEmptyString(record.organicFraction) ??
      defaultOrganicFraction(
        wasteNature,
        wasteCategory,
        primaryMaterial,
        secondaryMaterials
      ),
    wasteNature,
    categoryRationale:
      asNonEmptyString(record.categoryRationale) ??
      `Classified under ${wasteCategory} (${wasteNature}) based on visual morphology and primary material characteristics of ${objectName}.`,
    resinCode,
    confidence,
    confidenceScore,
    summary: rawSummary,
    composition: asNonEmptyString(record.composition)!,
    physicalChemicalProperties,
    environmentalConsequences: asNonEmptyString(record.environmentalConsequences)!,
    biodegradability: asNonEmptyString(record.biodegradability)!,
    compostingSuitability:
      asNonEmptyString(record.compostingSuitability) ??
      defaultCompostingSuitability(wasteNature, wasteCategory, resinCode),
    recyclingOrReuseOptions,
    recommendedAction: asNonEmptyString(record.recommendedAction)!,
    uncertaintyNotes: asNonEmptyString(record.uncertaintyNotes)!,
  };

  return { ok: true, data: normalized };
}
