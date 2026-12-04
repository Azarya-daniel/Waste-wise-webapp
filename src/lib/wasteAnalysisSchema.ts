export const WASTE_CATEGORIES = [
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

export type WasteCategory = (typeof WASTE_CATEGORIES)[number];

export const CONFIDENCE_LEVELS = ['high', 'medium', 'low'] as const;

export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];

export interface MaterialPropertyItem {
  property: string;
  value: string;
}

export interface WasteAnalysisResult {
  objectName: string;
  material: string;
  wasteCategory: WasteCategory;
  resinCode: string;
  confidence: ConfidenceLevel;
  confidenceScore: number;
  summary: string;
  composition: string;
  physicalChemicalProperties: MaterialPropertyItem[];
  environmentalConsequences: string;
  biodegradability: string;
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

function normalizeWasteCategory(val: unknown): WasteCategory {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    const exact = WASTE_CATEGORIES.find((c) => c === trimmed);
    if (exact) {
      return exact;
    }
    const lower = trimmed.toLowerCase();
    const ci = WASTE_CATEGORIES.find((c) => c.toLowerCase() === lower);
    if (ci) {
      return ci;
    }
  }
  return 'Uncertain / Other';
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

  const normalized: WasteAnalysisResult = {
    objectName: asNonEmptyString(record.objectName)!,
    material: asNonEmptyString(record.material)!,
    wasteCategory: normalizeWasteCategory(record.wasteCategory),
    resinCode: asNonEmptyString(record.resinCode) ?? 'N/A',
    confidence,
    confidenceScore,
    summary: asNonEmptyString(record.summary)!,
    composition: asNonEmptyString(record.composition)!,
    physicalChemicalProperties,
    environmentalConsequences: asNonEmptyString(record.environmentalConsequences)!,
    biodegradability: asNonEmptyString(record.biodegradability)!,
    recyclingOrReuseOptions,
    recommendedAction: asNonEmptyString(record.recommendedAction)!,
    uncertaintyNotes: asNonEmptyString(record.uncertaintyNotes)!,
  };

  return { ok: true, data: normalized };
}
