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

export interface MaterialPropertyItem {
  property: string;
  value: string;
}

export interface WasteAnalysisResult {
  objectName: string;
  material: string;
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

export function normalizeWasteCategory(val: unknown): ScannerWasteCategory {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    const exact = SCANNER_WASTE_CATEGORIES.find((c) => c === trimmed);
    if (exact) {
      return exact;
    }
    const lower = trimmed.toLowerCase();
    if (CATEGORY_SYNONYMS[lower]) {
      return CATEGORY_SYNONYMS[lower];
    }
    if (lower.includes('organic') || lower.includes('biodegrad') || lower.includes('compost')) {
      return 'Organic / Biodegradable Waste';
    }
    if (lower.includes('plastic') || lower.includes('polymer')) {
      return 'Plastic Waste';
    }
    if (lower.includes('paper') || lower.includes('cardboard')) {
      return 'Paper and Cardboard';
    }
    if (lower.includes('glass')) {
      return 'Glass Waste';
    }
    if (lower.includes('metal') || lower.includes('aluminum') || lower.includes('steel')) {
      return 'Metal Waste';
    }
    if (lower.includes('electr') || lower.includes('e-waste') || lower.includes('circuit')) {
      return 'Electronic Waste';
    }
    if (lower.includes('textile') || lower.includes('fabric') || lower.includes('cloth')) {
      return 'Textile Waste';
    }
    if (lower.includes('hazard') || lower.includes('battery') || lower.includes('chemical')) {
      return 'Hazardous Household Waste';
    }
    if (lower.includes('rubber') || lower.includes('latex') || lower.includes('tire')) {
      return 'Rubber Waste';
    }
    if (lower.includes('mix') || lower.includes('composite') || lower.includes('multi')) {
      return 'Mixed / Composite Waste';
    }
  }
  return 'Other / Uncertain Waste';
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

export function normalizeWasteNature(
  rawNature: unknown,
  category: ScannerWasteCategory
): WasteNature {
  if (typeof rawNature === 'string') {
    const lower = rawNature.trim().toLowerCase();
    if (lower === 'organic' || lower === 'inorganic' || lower === 'mixed' || lower === 'uncertain') {
      return lower;
    }
    if (lower.includes('organic') && !lower.includes('inorganic')) {
      return 'organic';
    }
    if (lower.includes('inorganic')) {
      return 'inorganic';
    }
    if (lower.includes('mix') || lower.includes('composite')) {
      return 'mixed';
    }
  }
  if (category === 'Organic / Biodegradable Waste') {
    return 'organic';
  }
  if (category === 'Mixed / Composite Waste') {
    return 'mixed';
  }
  if (category === 'Other / Uncertain Waste') {
    return 'uncertain';
  }
  return 'inorganic';
}

function defaultSubCategory(category: ScannerWasteCategory, material: string): string {
  switch (category) {
    case 'Organic / Biodegradable Waste':
      return `Biodegradable Fraction · ${material}`;
    case 'Paper and Cardboard':
      return `Cellulose Fiber · ${material}`;
    case 'Plastic Waste':
      return `Synthetic Polymer · ${material}`;
    case 'Mixed / Composite Waste':
      return `Multi-Material Stream · ${material}`;
    default:
      return `${category} · ${material}`;
  }
}

function defaultOrganicFraction(
  wasteNature: WasteNature,
  category: ScannerWasteCategory,
  material: string
): string {
  if (wasteNature === 'organic' || category === 'Organic / Biodegradable Waste') {
    return material;
  }
  if (wasteNature === 'mixed') {
    return `Partial or mixed fraction (${material})`;
  }
  if (category === 'Paper and Cardboard') {
    return 'Processed plant cellulose fiber (compostable only if uncoated and uncontaminated)';
  }
  return 'None (Inorganic or synthetic material)';
}

function defaultCompostingSuitability(
  wasteNature: WasteNature,
  category: ScannerWasteCategory
): string {
  if (wasteNature === 'organic' || category === 'Organic / Biodegradable Waste') {
    return 'Suitable for aerobic composting or municipal green/organics collection depending on moisture balance, C:N ratio, and absence of non-biodegradable contaminants.';
  }
  if (category === 'Paper and Cardboard') {
    return 'Uncoated, food-soiled paper or shredded plain cardboard can serve as carbon-rich brown material in composting; plastic-lined or glossy coated paper is not compostable.';
  }
  if (wasteNature === 'mixed') {
    return 'Not suitable for home composting unless organic components are physically separated from synthetic liners, plastics, or foils.';
  }
  return 'Not compostable. Keep out of compost bins and organic waste streams.';
}

function normalizeConfidence(
  rawConfidence: unknown,
  rawScore: unknown
): { confidence: ConfidenceLevel; confidenceScore: number } {
  const numericScore =
    typeof rawScore === 'number' && Number.isFinite(rawScore)
      ? Math.max(0, Math.min(100, Math.round(rawScore)))
      : typeof rawScore === 'string' && rawScore.trim() !== '' && Number.isFinite(Number(rawScore))
      ? Math.max(0, Math.min(100, Math.round(Number(rawScore))))
      : null;

  if (typeof rawConfidence === 'string') {
    const lower = rawConfidence.trim().toLowerCase();
    if (lower === 'high' || lower === 'medium' || lower === 'low') {
      const defaultScore = lower === 'high' ? 85 : lower === 'medium' ? 60 : 35;
      return {
        confidence: lower,
        confidenceScore: numericScore ?? defaultScore,
      };
    }
  }

  const resolvedScore = numericScore ?? 50;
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

  const requiredStrings: Array<{
    key: keyof Pick<
      WasteAnalysisResult,
      | 'objectName'
      | 'material'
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
    { key: 'material', label: 'material' },
    { key: 'summary', label: 'summary' },
    { key: 'composition', label: 'composition' },
    { key: 'environmentalConsequences', label: 'environmentalConsequences' },
    { key: 'biodegradability', label: 'biodegradability' },
    { key: 'recommendedAction', label: 'recommendedAction' },
    { key: 'uncertaintyNotes', label: 'uncertaintyNotes' },
  ];

  const missingFields: string[] = [];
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

  const { confidence, confidenceScore } = normalizeConfidence(
    record.confidence,
    record.confidenceScore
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

  const objectName = asNonEmptyString(record.objectName)!;
  const material = asNonEmptyString(record.material)!;
  const wasteCategory = normalizeWasteCategory(record.wasteCategory);
  const wasteNature = normalizeWasteNature(record.wasteNature, wasteCategory);
  const summary = asNonEmptyString(record.summary)!;

  const normalized: WasteAnalysisResult = {
    objectName,
    material,
    wasteCategory,
    subCategory:
      asNonEmptyString(record.subCategory) ?? defaultSubCategory(wasteCategory, material),
    organicFraction:
      asNonEmptyString(record.organicFraction) ??
      defaultOrganicFraction(wasteNature, wasteCategory, material),
    wasteNature,
    categoryRationale:
      asNonEmptyString(record.categoryRationale) ??
      `Classified under ${wasteCategory} (${wasteNature}) based on visual morphology and primary material characteristics of ${objectName}.`,
    resinCode: asNonEmptyString(record.resinCode) ?? 'N/A',
    confidence,
    confidenceScore,
    summary,
    composition: asNonEmptyString(record.composition)!,
    physicalChemicalProperties,
    environmentalConsequences: asNonEmptyString(record.environmentalConsequences)!,
    biodegradability: asNonEmptyString(record.biodegradability)!,
    compostingSuitability:
      asNonEmptyString(record.compostingSuitability) ??
      defaultCompostingSuitability(wasteNature, wasteCategory),
    recyclingOrReuseOptions,
    recommendedAction: asNonEmptyString(record.recommendedAction)!,
    uncertaintyNotes: asNonEmptyString(record.uncertaintyNotes)!,
  };

  return { ok: true, data: normalized };
}
