import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  CONFIDENCE_LEVELS,
  SCANNER_WASTE_CATEGORIES,
  WASTE_NATURES,
  extractJsonFromModelText,
  validateAndNormalizeWasteAnalysis,
  type WasteAnalysisResult,
} from './wasteAnalysisSchema.ts';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

export type ApiErrorSource =
  | 'config'
  | 'validation'
  | 'auth'
  | 'quota'
  | 'rate-limit'
  | 'cors'
  | 'model'
  | 'upstream'
  | 'timeout'
  | 'parse';

export interface FormattedGeminiError {
  status: number;
  message: string;
  source: ApiErrorSource;
  retryAfterSeconds?: number;
}

export interface GeminiRuntimeEnv {
  geminiApiKey?: string;
  geminiModel?: string;
  geminiTimeoutMs?: string;
}

const DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS = 30;
const MAX_RETRY_AFTER_SECONDS = 300;
const MIN_SCAN_INTERVAL_MS = 1200;
const DEFAULT_ANALYZE_TIMEOUT_MS = 45_000;
const DEFAULT_CHAT_TIMEOUT_MS = 25_000;
const DEFAULT_REVIEW_TIMEOUT_MS = 30_000;

let upstreamQuotaCooldownUntilMs = 0;
const lastUserScanRequestMs = new Map<string, number>();
const inFlightImageAnalyses = new Map<
  string,
  Promise<ServiceResult<{ analysis: WasteAnalysisResult }>>
>();

function clampRetrySeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS;
  }
  return Math.max(1, Math.min(MAX_RETRY_AFTER_SECONDS, Math.ceil(seconds)));
}

export function extractRetryAfterSeconds(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') {
    const rawStr = typeof err === 'string' ? err : '';
    return extractRetrySecondsFromText(rawStr);
  }

  const errObj = err as {
    message?: unknown;
    headers?: { get?: (name: string) => string | null } | Record<string, unknown>;
    response?: {
      headers?: { get?: (name: string) => string | null } | Record<string, unknown>;
    };
  };

  const readHeader = (
    headers:
      | { get?: (name: string) => string | null }
      | Record<string, unknown>
      | undefined
  ): string | null => {
    if (!headers) return null;
    if (typeof headers.get === 'function') {
      return headers.get('retry-after') || headers.get('Retry-After');
    }
    const rec = headers as Record<string, unknown>;
    const val = rec['retry-after'] ?? rec['Retry-After'];
    return typeof val === 'string' ? val : typeof val === 'number' ? String(val) : null;
  };

  const headerVal = readHeader(errObj.headers) || readHeader(errObj.response?.headers);
  if (headerVal) {
    const numeric = Number(headerVal.trim());
    if (Number.isFinite(numeric) && numeric > 0) {
      return clampRetrySeconds(numeric);
    }
    const parsedDate = Date.parse(headerVal);
    if (Number.isFinite(parsedDate)) {
      const diffSec = (parsedDate - Date.now()) / 1000;
      if (diffSec > 0) {
        return clampRetrySeconds(diffSec);
      }
    }
  }

  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof errObj.message === 'string'
      ? errObj.message
      : String(err);

  return extractRetrySecondsFromText(rawMessage);
}

function extractRetrySecondsFromText(text: string): number | undefined {
  if (!text) return undefined;
  const retryDelayMatch = text.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (retryDelayMatch) {
    return clampRetrySeconds(Number(retryDelayMatch[1]));
  }
  const retryInMatch = text.match(
    /retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)/i
  );
  if (retryInMatch) {
    return clampRetrySeconds(Number(retryInMatch[1]));
  }
  return undefined;
}

export function getRemainingUpstreamCooldownSeconds(): number {
  const remainingMs = upstreamQuotaCooldownUntilMs - Date.now();
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

function recordUpstreamQuotaCooldown(retryAfterSeconds?: number): number {
  const seconds = clampRetrySeconds(
    retryAfterSeconds ?? DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS
  );
  const nextUntil = Date.now() + seconds * 1000;
  if (nextUntil > upstreamQuotaCooldownUntilMs) {
    upstreamQuotaCooldownUntilMs = nextUntil;
  }
  return seconds;
}

export function resetQuotaCooldownForTesting(): void {
  upstreamQuotaCooldownUntilMs = 0;
  lastUserScanRequestMs.clear();
  inFlightImageAnalyses.clear();
}

function readProcessEnv(): Record<string, string | undefined> | undefined {
  return typeof process !== 'undefined' && process.env
    ? (process.env as Record<string, string | undefined>)
    : undefined;
}

function resolveApiKey(envConfig?: GeminiRuntimeEnv): string {
  const fromBinding =
    typeof envConfig?.geminiApiKey === 'string'
      ? envConfig.geminiApiKey.trim()
      : '';
  if (fromBinding) {
    return fromBinding;
  }
  const fromProcess = readProcessEnv()?.GEMINI_API_KEY?.trim() ?? '';
  return fromProcess;
}

export function getConfiguredModelName(envConfig?: GeminiRuntimeEnv): string {
  const fromBinding =
    typeof envConfig?.geminiModel === 'string'
      ? envConfig.geminiModel.trim()
      : '';
  if (fromBinding) {
    return fromBinding;
  }
  const override = readProcessEnv()?.GEMINI_MODEL?.trim();
  return override && override.length > 0 ? override : DEFAULT_GEMINI_MODEL;
}

function resolveTimeoutMs(
  defaultMs: number,
  envConfig?: GeminiRuntimeEnv
): number {
  const raw =
    (typeof envConfig?.geminiTimeoutMs === 'string'
      ? envConfig.geminiTimeoutMs.trim()
      : '') || (readProcessEnv()?.GEMINI_TIMEOUT_MS?.trim() ?? '');
  if (!raw) return defaultMs;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1000) return defaultMs;
  return Math.min(120_000, Math.floor(parsed));
}

export function isGeminiKeyConfigured(envConfig?: GeminiRuntimeEnv): boolean {
  const apiKey = resolveApiKey(envConfig);
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

export function normalizeImageMimeType(rawMime: unknown): string | null {
  if (typeof rawMime !== 'string') {
    return null;
  }
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'image/jpg' || base === 'image/pjpeg' || base === 'image/jfif') {
    return 'image/jpeg';
  }
  return ALLOWED_MIME_TYPES.has(base) ? base : null;
}

export function detectImageMimeFromBase64(
  cleanBase64: string
): 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | null {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64) || cleanBase64.length % 4 !== 0) {
    return null;
  }
  const prefixB64 = cleanBase64.slice(0, 24);
  if (prefixB64.length < 16) {
    return null;
  }
  let binary = '';
  try {
    binary = atob(prefixB64);
  } catch {
    return null;
  }
  if (binary.length < 12) {
    return null;
  }
  const b = (i: number) => binary.charCodeAt(i);

  // JPEG / JFIF: FF D8 FF
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    b(0) === 0x89 &&
    b(1) === 0x50 &&
    b(2) === 0x4e &&
    b(3) === 0x47 &&
    b(4) === 0x0d &&
    b(5) === 0x0a &&
    b(6) === 0x1a &&
    b(7) === 0x0a
  ) {
    return 'image/png';
  }
  // GIF: GIF87a or GIF89a
  if (
    b(0) === 0x47 &&
    b(1) === 0x49 &&
    b(2) === 0x46 &&
    b(3) === 0x38 &&
    (b(4) === 0x37 || b(4) === 0x39) &&
    b(5) === 0x61
  ) {
    return 'image/gif';
  }
  // WEBP: RIFF....WEBP
  if (
    b(0) === 0x52 &&
    b(1) === 0x49 &&
    b(2) === 0x46 &&
    b(3) === 0x46 &&
    b(8) === 0x57 &&
    b(9) === 0x45 &&
    b(10) === 0x42 &&
    b(11) === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

class RequestTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Request timed out after ${Math.round(timeoutMs / 1000)}s`);
    this.name = 'RequestTimeoutError';
  }
}

async function withTimeoutAbort<T>(
  timeoutMs: number,
  fn: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  let timerId: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timerId = setTimeout(() => {
      controller.abort();
      reject(new RequestTimeoutError(timeoutMs));
    }, timeoutMs);
  });

  try {
    return await Promise.race([fn(controller.signal), timeoutPromise]);
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
  }
}

export function getGeminiClient(envConfig?: GeminiRuntimeEnv): GoogleGenAI {
  const apiKey = resolveApiKey(envConfig);
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY_MISSING: GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Cloudflare Pages > Settings > Environment variables and redeploy.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function formatGeminiApiError(
  err: unknown,
  envConfig?: GeminiRuntimeEnv
): FormattedGeminiError {
  if (err instanceof RequestTimeoutError) {
    return {
      status: 504,
      source: 'timeout',
      message:
        'The AI analysis request timed out. Please try again with a smaller or clearer image.',
    };
  }

  const raw = err instanceof Error ? err.message : String(err);

  if (raw.includes('GEMINI_API_KEY_MISSING') || raw.includes('is not configured')) {
    return {
      status: 503,
      source: 'config',
      message:
        'Server Gemini API key is not configured. Set GEMINI_API_KEY in your server environment variables and redeploy.',
    };
  }

  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API key not valid') ||
    raw.includes('401') ||
    raw.includes('403')
  ) {
    return {
      status: 403,
      source: 'auth',
      message:
        'Gemini API authentication failed. Please verify the server GEMINI_API_KEY configuration.',
    };
  }

  if (
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.toLowerCase().includes('quota') ||
    raw.toLowerCase().includes('rate limit')
  ) {
    const parsedRetry = extractRetryAfterSeconds(err);
    const cooldownSeconds = recordUpstreamQuotaCooldown(parsedRetry);
    return {
      status: 429,
      source: 'quota',
      retryAfterSeconds: cooldownSeconds,
      message: parsedRetry
        ? `AI analysis is temporarily unavailable due to Gemini API usage limits. Please wait about ${cooldownSeconds} seconds before trying again.`
        : 'AI analysis is temporarily unavailable due to Gemini API usage limits. Please wait a moment before trying again.',
    };
  }

  if (raw.includes('NOT_FOUND') || raw.includes('404') || raw.includes('is not found')) {
    return {
      status: 502,
      source: 'model',
      message: `The configured Gemini model (${getConfiguredModelName(envConfig)}) is unavailable for this API endpoint.`,
    };
  }

  if (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('overloaded')
  ) {
    return {
      status: 503,
      source: 'upstream',
      message:
        'The Gemini AI service is temporarily experiencing high demand. Please wait a few seconds and try again.',
    };
  }

  if (
    raw.includes('DEADLINE_EXCEEDED') ||
    raw.includes('ETIMEDOUT') ||
    raw.toLowerCase().includes('timeout') ||
    raw.toLowerCase().includes('aborted')
  ) {
    return {
      status: 504,
      source: 'timeout',
      message:
        'The AI analysis request timed out. Please try again with a smaller or clearer image.',
    };
  }

  return {
    status: 500,
    source: 'upstream',
    message: 'An unexpected AI processing error occurred. Please try again.',
  };
}

function isTransientUpstreamError(err: unknown): boolean {
  if (err instanceof RequestTimeoutError) return false;
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('ECONNRESET')
  );
}

async function withTransientRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isTransientUpstreamError(err)) {
      throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 650));
    return await fn();
  }
}

interface GeminiCandidateLike {
  finishReason?: string;
  content?: {
    parts?: Array<{ text?: string; thought?: boolean }>;
  };
}

interface GeminiResponseLike {
  text?: string;
  candidates?: GeminiCandidateLike[];
  promptFeedback?: {
    blockReason?: string;
  };
}

export function extractGeminiResponseMeta(response: GeminiResponseLike): {
  rawText: string;
  finishReason: string;
  blockReason: string | undefined;
} {
  let rawText = '';
  try {
    if (typeof response.text === 'string') {
      rawText = response.text;
    }
  } catch {
    rawText = '';
  }

  if (!rawText && Array.isArray(response.candidates)) {
    const parts = response.candidates[0]?.content?.parts ?? [];
    rawText = parts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text ?? '')
      .join('');
  }

  return {
    rawText: rawText.trim(),
    finishReason: response.candidates?.[0]?.finishReason ?? 'UNKNOWN',
    blockReason: response.promptFeedback?.blockReason,
  };
}

export const WASTE_ANALYSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    objectName: {
      type: Type.STRING,
      description:
        'Concise, accurate name of the observed object or waste fraction (e.g., "Banana Peel", "Coffee Grounds in Paper Filter", "PET #1 Beverage Bottle", "Dry Autumn Leaves").',
    },
    material: {
      type: Type.STRING,
      description:
        'Specific primary material (e.g. "Plant Cuticle & Lignocellulosic Fruit Tissue", "Calcium Carbonate Biomineral Shell", "Roasted Coffea Arabica/Canephora Grounds", "Polyethylene Terephthalate (PET)").',
    },
    wasteCategory: {
      type: Type.STRING,
      enum: [...SCANNER_WASTE_CATEGORIES],
    },
    subCategory: {
      type: Type.STRING,
      description:
        'Specific waste subcategory or fraction (e.g. "Food Waste · Fruit Peel", "Food Waste · Coffee Grounds", "Garden & Plant Waste · Grass Clippings", "Biodegradable · Untreated Wood", "#1 PET Packaging").',
    },
    organicFraction: {
      type: Type.STRING,
      description:
        'Identified organic/biodegradable fraction if present (e.g. "Fruit peel (cellulosic & pectin food waste)", "Mixed kitchen & garden plant matter"), or "None (Inorganic Material)".',
    },
    wasteNature: {
      type: Type.STRING,
      enum: [...WASTE_NATURES],
      description:
        '"organic" for biodegradable biological/food/plant/untreated wood materials, "inorganic" for synthetic polymers, metals, glass, rubber, or electronics, "mixed" when organic and synthetic/inorganic materials are combined (e.g., plastic-wrapped food, synthetic tea bags, coated paper), or "uncertain" if ambiguous.',
    },
    categoryRationale: {
      type: Type.STRING,
      description:
        '2 sentences explaining the exact visual cues (texture, cellular structure, fibers, veining, sheen, molding seams, labels) justifying why this item belongs to wasteCategory and ruling out lookalikes.',
    },
    resinCode: {
      type: Type.STRING,
      description:
        'Resin identification code if plastic and identifiable (e.g. "#1 PET", "#5 PP", "Uncertain Plastic"), or "N/A".',
    },
    confidence: {
      type: Type.STRING,
      enum: [...CONFIDENCE_LEVELS],
    },
    confidenceScore: {
      type: Type.INTEGER,
      description: 'Estimated visual identification confidence from 0 to 100.',
    },
    summary: {
      type: Type.STRING,
      description: '2-3 sentence scientific overview of the identified specimen.',
    },
    composition: {
      type: Type.STRING,
      description:
        'Chemical or biological composition (e.g., cellulose, hemicellulose, pectin, lignin, starch, proteins, CaCO3, monomer/polymer structure, or alloy makeup).',
    },
    physicalChemicalProperties: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          property: { type: Type.STRING },
          value: { type: Type.STRING },
        },
        required: ['property', 'value'],
      },
      description:
        '4 to 5 concise scientific properties such as Moisture Content, C:N Ratio, Density, Thermal Behavior, pH/Tannins, or Chemical Resistance.',
    },
    environmentalConsequences: {
      type: Type.STRING,
      description:
        'Established ecological risks: anaerobic methane (CH4) and leachate in landfills for organics, or microplastic shedding, heavy metal leaching, and energy loss for non-organics.',
    },
    biodegradability: {
      type: Type.STRING,
      description:
        'Scientifically established degradation behavior, microbial/fungal breakdown pathways, and realistic decay timescales under aerobic composting vs. landfill/ambient conditions.',
    },
    compostingSuitability: {
      type: Type.STRING,
      description:
        'Clear composting recommendation: home aerobic compost suitability (green nitrogen-rich vs brown carbon-rich), municipal/industrial composting or Bokashi requirements (e.g., cooked/oily food, citrus acidity moderation, synthetic tea bag mesh warning), or "Not compostable" for inorganic items.',
    },
    recyclingOrReuseOptions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        '3 to 4 practical, scientifically grounded composting, anaerobic digestion, soil amendment, recovery, recycling, or reuse pathways.',
    },
    recommendedAction: {
      type: Type.STRING,
      description:
        'Step-by-step recommended handling, separation, composting, or disposal action tailored to this exact item.',
    },
    uncertaintyNotes: {
      type: Type.STRING,
      description:
        'Clear explanation of visual ambiguities, potential hidden contaminants (plastic stickers on peels, synthetic tea bag mesh, cooking oil, coatings), or verification steps.',
    },
  },
  required: [
    'objectName',
    'material',
    'wasteCategory',
    'subCategory',
    'organicFraction',
    'wasteNature',
    'categoryRationale',
    'resinCode',
    'confidence',
    'confidenceScore',
    'summary',
    'composition',
    'physicalChemicalProperties',
    'environmentalConsequences',
    'biodegradability',
    'compostingSuitability',
    'recyclingOrReuseOptions',
    'recommendedAction',
    'uncertaintyNotes',
  ],
};

export type ServiceResult<T> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      source: ApiErrorSource;
      error: string;
      retryAfterSeconds?: number;
    };

function buildImageRequestFingerprint(
  uid: string,
  cleanBase64: string,
  mimeType: string,
  userContext: string
): string {
  const head = cleanBase64.slice(0, 64);
  const tail = cleanBase64.slice(-64);
  return `${uid}:${mimeType}:${cleanBase64.length}:${head}:${tail}:${userContext.trim()}`;
}

export async function analyzeWasteImageRequest(
  body: unknown,
  envConfig?: GeminiRuntimeEnv,
  verifiedUid = 'anonymous'
): Promise<ServiceResult<{ analysis: WasteAnalysisResult }>> {
  const requestId = `scan_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  const userTag = verifiedUid.slice(0, 8);

  try {
    const payload = (body && typeof body === 'object' ? body : {}) as {
      imageBase64?: unknown;
      mimeType?: unknown;
      userContext?: unknown;
    };

    if (
      typeof payload.imageBase64 !== 'string' ||
      payload.imageBase64.trim().length === 0
    ) {
      return {
        ok: false,
        status: 400,
        source: 'validation',
        error: 'A valid base64 image payload is required.',
      };
    }

    const declaredMime = normalizeImageMimeType(payload.mimeType);
    if (!declaredMime) {
      return {
        ok: false,
        status: 400,
        source: 'validation',
        error: 'Unsupported image format. Please upload JPEG, PNG, WEBP, or GIF.',
      };
    }

    const cleanBase64 = payload.imageBase64
      .replace(/^data:[^;]+;base64,/, '')
      .replace(/\s+/g, '');

    if (cleanBase64.length < 32) {
      return {
        ok: false,
        status: 400,
        source: 'validation',
        error: 'Selected image appears empty or corrupted.',
      };
    }

    if (cleanBase64.length > 5_200_000) {
      return {
        ok: false,
        status: 413,
        source: 'validation',
        error:
          'Image exceeds maximum allowed upload size. Please upload a smaller image.',
      };
    }

    const detectedMime = detectImageMimeFromBase64(cleanBase64);
    if (!detectedMime) {
      return {
        ok: false,
        status: 400,
        source: 'validation',
        error:
          'Uploaded file bytes do not match a valid JPEG, PNG, WEBP, or GIF image.',
      };
    }

    const activeCooldown = getRemainingUpstreamCooldownSeconds();
    if (activeCooldown > 0) {
      return {
        ok: false,
        status: 429,
        source: 'quota',
        retryAfterSeconds: activeCooldown,
        error: `AI analysis is temporarily unavailable due to Gemini API usage limits. Please wait ${activeCooldown} seconds before trying again.`,
      };
    }

    const trimmedContext =
      typeof payload.userContext === 'string'
        ? payload.userContext.trim().slice(0, 400)
        : '';

    const fingerprint = buildImageRequestFingerprint(
      verifiedUid,
      cleanBase64,
      detectedMime,
      trimmedContext
    );

    const existingInFlight = inFlightImageAnalyses.get(fingerprint);
    if (existingInFlight) {
      console.info('[WasteWise AI] Deduplicated concurrent analyze-waste call', {
        requestId,
        userTag,
      });
      return await existingInFlight;
    }

    const nowMs = Date.now();
    const lastMs = lastUserScanRequestMs.get(verifiedUid) ?? 0;
    const elapsedSinceLast = nowMs - lastMs;
    if (lastMs > 0 && elapsedSinceLast >= 0 && elapsedSinceLast < MIN_SCAN_INTERVAL_MS) {
      const waitSeconds = Math.max(
        1,
        Math.ceil((MIN_SCAN_INTERVAL_MS - elapsedSinceLast) / 1000)
      );
      return {
        ok: false,
        status: 429,
        source: 'rate-limit',
        retryAfterSeconds: waitSeconds,
        error:
          'Please pause a moment between image scans to avoid exceeding AI usage limits.',
      };
    }
    lastUserScanRequestMs.set(verifiedUid, nowMs);

    const contextNote =
      trimmedContext.length > 0
        ? `\nUser observation context: ${trimmedContext}`
        : '';

    const ai = getGeminiClient(envConfig);
    const model = getConfiguredModelName(envConfig);
    const timeoutMs = resolveTimeoutMs(DEFAULT_ANALYZE_TIMEOUT_MS, envConfig);

    console.info('[WasteWise AI] analyze-waste started', {
      requestId,
      userTag,
      model,
      mimeType: detectedMime,
      payloadChars: cleanBase64.length,
      hasContext: contextNote.length > 0,
    });

    const executeAnalysis = async (): Promise<
      ServiceResult<{ analysis: WasteAnalysisResult }>
    > => {
      const invokeOnce = async (strictRetryHint: boolean) => {
        const retryInstruction = strictRetryHint
          ? '\nCRITICAL: Output ONLY a single valid JSON object conforming strictly to the schema, with no Markdown code fences, no commentary, and every required field populated.'
          : '';

        const response = await withTimeoutAbort(timeoutMs, (abortSignal) =>
          withTransientRetry(() =>
            ai.models.generateContent({
              model,
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType: detectedMime,
                      data: cleanBase64,
                    },
                  },
                  {
                    text: `Analyze this photograph of any waste item, organic fraction, or material specimen as an environmental material scientist.${contextNote}
Provide a rigorous, scientifically accurate classification across the full waste taxonomy (do NOT restrict to a small set of sample specimens).

Classification & Inspection Protocol:
1. Identify the visible object(s) accurately from morphology, surface texture, cellular/fibrous structure, moisture sheen, veining, seams, or labels.
2. Determine wasteNature ("organic", "inorganic", "mixed", or "uncertain") and assign the best matching wasteCategory:
   - Organic / Biodegradable Waste:
     * Food waste: fruit peels & leftovers (banana peels, orange/citrus peels, apple cores), vegetable scraps, potato peels, leftover cooked food, bread & rice leftovers, coffee grounds (with or without unbleached paper filter), loose tea leaves or paper tea bags, eggshells.
     * Garden & plant waste: dry leaves, fresh leaves, grass clippings, cut flowers, small twigs/plant branches, weeds, garden trimmings.
     * Other biodegradable materials: untreated/unpainted wood scraps, sawdust, natural plant fibers (cotton twine, jute, coconut husk).
   - Paper and Cardboard: corrugated cardboard, office paper, kraft bags, paper cartons (note if plastic-coated or food-soiled).
   - Plastic Waste: rigid/flexible synthetic polymers (#1 PET, #2 HDPE, #3 PVC, #4 LDPE, #5 PP, #6 PS, #7 Other) ONLY when visual evidence supports a specific resin code; otherwise use resinCode "Uncertain Plastic".
   - Glass Waste, Metal Waste, Electronic Waste, Textile Waste, Hazardous Household Waste, Rubber Waste.
   - Mixed / Composite Waste: items combining organic and synthetic/inorganic materials (e.g., food scraps inside plastic packaging, foil-lined wrappers, synthetic polymer mesh tea bags, coated coffee cups, contaminated mixtures).
   - Other / Uncertain Waste: items whose primary material cannot be reliably inferred.
3. CRITICAL DISTINCTION — Do NOT assume every brown or green object is organic:
   - Check surface gloss, molded edges, uniform thickness, synthetic weave, printed inks, or metallic reflection before calling a brown or green object organic (e.g., brown cardboard is "Paper and Cardboard", green PET bottles are "Plastic Waste", artificial turf/foliage is "Plastic Waste", stained/treated lumber may be "Mixed / Composite Waste" or "Hazardous Household Waste").
   - Explain the visual evidence in categoryRationale.
4. For organic/biodegradable items, populate subCategory, organicFraction, realistic biodegradation timescales, environmentalConsequences (such as anaerobic CH4 landfill emissions vs aerobic nutrient cycling), compostingSuitability (home aerobic compost C:N role vs municipal organics/Bokashi caution for cooked, oily, dairy, or meat-containing leftovers), and practical disposal/composting steps.
5. For ambiguous visuals (hidden plastic mesh tea bags, fruit stickers, coated liners, dark/blurry pixels, unknown treatments on wood), set confidence to "medium" or "low" and explain exact limitations in uncertaintyNotes.
6. Never invent local municipal facility addresses or unverified numerical claims.${retryInstruction}`,
                  },
                ],
              },
              config: {
                abortSignal,
                systemInstruction:
                  'You are WasteWise Material Intelligence, an environmental chemistry, biodegradation, and waste engineering analyzer. Classify both organic/biodegradable waste and inorganic/composite materials accurately. Return only valid JSON matching the provided schema.',
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: WASTE_ANALYSIS_RESPONSE_SCHEMA,
              },
            })
          )
        );

        const { rawText, finishReason, blockReason } =
          extractGeminiResponseMeta(response as GeminiResponseLike);

        if (!rawText) {
          const reasonDetail = blockReason
            ? `blocked (${blockReason})`
            : finishReason && finishReason !== 'STOP'
            ? `stopped (${finishReason})`
            : 'empty output';
          return {
            error: `AI returned an empty analysis (${reasonDetail}). Please try again with a clearer image.`,
            finishReason,
            blockReason,
          };
        }

        try {
          const parsed = extractJsonFromModelText(rawText);
          const validated = validateAndNormalizeWasteAnalysis(parsed);
          if (!validated.ok) {
            return {
              error: validated.error,
              finishReason,
              blockReason,
            };
          }
          return {
            analysis: validated.data,
            finishReason,
            blockReason,
          };
        } catch (parseErr) {
          return {
            error:
              parseErr instanceof Error
                ? parseErr.message
                : 'AI returned malformed JSON output.',
            finishReason,
            blockReason,
          };
        }
      };

      let attempt = await invokeOnce(false);
      if (!attempt.analysis && !attempt.blockReason) {
        console.warn(
          '[WasteWise AI] analyze-waste first parse/validation failed, retrying once',
          {
            requestId,
            userTag,
            finishReason: attempt.finishReason,
          }
        );
        attempt = await invokeOnce(true);
      }

      if (!attempt.analysis) {
        console.error('[WasteWise AI] analyze-waste failed validation', {
          requestId,
          userTag,
          finishReason: attempt.finishReason,
          blockReason: attempt.blockReason,
        });
        return {
          ok: false,
          status: 502,
          source: 'parse',
          error:
            attempt.error ??
            'AI could not produce a valid structured material report. Please try another photo.',
        };
      }

      console.info('[WasteWise AI] analyze-waste succeeded', {
        requestId,
        userTag,
        finishReason: attempt.finishReason,
        category: attempt.analysis.wasteCategory,
        confidence: attempt.analysis.confidence,
      });

      return {
        ok: true,
        status: 200,
        data: { analysis: attempt.analysis },
      };
    };

    const inFlightPromise = executeAnalysis().finally(() => {
      inFlightImageAnalyses.delete(fingerprint);
    });
    inFlightImageAnalyses.set(fingerprint, inFlightPromise);

    return await inFlightPromise;
  } catch (err) {
    const formatted = formatGeminiApiError(err, envConfig);
    console.error('[WasteWise AI] analyze-waste error', {
      requestId,
      userTag,
      status: formatted.status,
      source: formatted.source,
      retryAfterSeconds: formatted.retryAfterSeconds,
    });
    return {
      ok: false,
      status: formatted.status,
      source: formatted.source,
      error: formatted.message,
      ...(formatted.retryAfterSeconds
        ? { retryAfterSeconds: formatted.retryAfterSeconds }
        : {}),
    };
  }
}

export async function wasteChatRequest(
  body: unknown,
  envConfig?: GeminiRuntimeEnv,
  verifiedUid = 'anonymous'
): Promise<ServiceResult<{ reply: string }>> {
  const userTag = verifiedUid.slice(0, 8);
  try {
    const payload = (body && typeof body === 'object' ? body : {}) as {
      materialContext?: unknown;
      history?: unknown;
      message?: unknown;
    };

    if (
      typeof payload.message !== 'string' ||
      payload.message.trim().length === 0
    ) {
      return {
        ok: false,
        status: 400,
        source: 'validation',
        error: 'Message text is required.',
      };
    }

    if (payload.message.length > 4000) {
      return {
        ok: false,
        status: 400,
        source: 'validation',
        error: 'Chat message exceeds maximum allowed length (4000 characters).',
      };
    }

    const activeCooldown = getRemainingUpstreamCooldownSeconds();
    if (activeCooldown > 0) {
      return {
        ok: false,
        status: 429,
        source: 'quota',
        retryAfterSeconds: activeCooldown,
        error: `AI assistant is temporarily unavailable due to Gemini API usage limits. Please wait ${activeCooldown} seconds before asking another question.`,
      };
    }

    const safeMessage = payload.message.trim().slice(0, 2000);
    const safeHistory = Array.isArray(payload.history)
      ? payload.history
          .slice(-16)
          .filter(
            (item): item is { role: 'user' | 'model'; text: string } =>
              Boolean(item) &&
              (item.role === 'user' || item.role === 'model') &&
              typeof item.text === 'string' &&
              item.text.trim().length > 0
          )
          .map((item) => ({
            role: item.role,
            parts: [{ text: item.text.slice(0, 3000) }],
          }))
      : [];

    const contextJson = payload.materialContext
      ? JSON.stringify(payload.materialContext).slice(0, 4000)
      : 'No active specimen context provided.';

    const ai = getGeminiClient(envConfig);
    const timeoutMs = resolveTimeoutMs(DEFAULT_CHAT_TIMEOUT_MS, envConfig);

    const response = await withTimeoutAbort(timeoutMs, (abortSignal) => {
      const chat = ai.chats.create({
        model: getConfiguredModelName(envConfig),
        history: safeHistory,
        config: {
          abortSignal,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: `You are the WasteWise Environmental Science & Material Chemistry assistant. Answer follow-up questions accurately, concisely, and with scientific rigor.
Active scanned specimen report: ${contextJson}
Guidelines:
- Reference polymer chemistry, biodegradation pathways, composting C:N balance, anaerobic vs aerobic decomposition, thermodynamics, or lifecycle science accurately.
- Never fabricate local municipal rules, recycling facility names, or unverified statistics.
- When municipal composting or recycling rules vary by jurisdiction, remind the user to verify with their local waste authority.`,
        },
      });
      return withTransientRetry(() =>
        chat.sendMessage({
          message: safeMessage,
          config: { abortSignal },
        })
      );
    });

    const { rawText } = extractGeminiResponseMeta(
      response as GeminiResponseLike
    );
    if (!rawText) {
      return {
        ok: false,
        status: 502,
        source: 'parse',
        error:
          'AI assistant returned an empty response. Please rephrase and try again.',
      };
    }

    return {
      ok: true,
      status: 200,
      data: { reply: rawText },
    };
  } catch (err) {
    const formatted = formatGeminiApiError(err, envConfig);
    console.error('[WasteWise AI] waste-chat error', {
      userTag,
      status: formatted.status,
      source: formatted.source,
      retryAfterSeconds: formatted.retryAfterSeconds,
    });
    return {
      ok: false,
      status: formatted.status,
      source: formatted.source,
      error: formatted.message,
      ...(formatted.retryAfterSeconds
        ? { retryAfterSeconds: formatted.retryAfterSeconds }
        : {}),
    };
  }
}

export async function researchReviewRequest(
  body: unknown,
  envConfig?: GeminiRuntimeEnv,
  verifiedUid = 'anonymous'
): Promise<ServiceResult<{ review: string }>> {
  const userTag = verifiedUid.slice(0, 8);
  try {
    const payload = (body && typeof body === 'object' ? body : {}) as {
      title?: unknown;
      hypothesis?: unknown;
      methodology?: unknown;
      measurements?: unknown;
      observations?: unknown;
    };

    if (
      typeof payload.hypothesis !== 'string' ||
      payload.hypothesis.trim().length < 5
    ) {
      return {
        ok: false,
        status: 400,
        source: 'validation',
        error: 'A valid hypothesis is required for scientific review.',
      };
    }

    if (payload.hypothesis.length > 2000) {
      return {
        ok: false,
        status: 400,
        source: 'validation',
        error: 'Hypothesis exceeds maximum allowed length (2000 characters).',
      };
    }

    const activeCooldown = getRemainingUpstreamCooldownSeconds();
    if (activeCooldown > 0) {
      return {
        ok: false,
        status: 429,
        source: 'quota',
        retryAfterSeconds: activeCooldown,
        error: `AI peer review is temporarily unavailable due to Gemini API usage limits. Please wait ${activeCooldown} seconds before trying again.`,
      };
    }

    const ai = getGeminiClient(envConfig);
    const timeoutMs = resolveTimeoutMs(DEFAULT_REVIEW_TIMEOUT_MS, envConfig);
    const safeMeasurements =
      payload.measurements && typeof payload.measurements === 'object'
        ? JSON.stringify(payload.measurements).slice(0, 800)
        : '{}';

    const prompt = `Review this student/citizen-science waste audit investigation and provide constructive scientific feedback:
Title: ${String(payload.title ?? 'Untitled Audit').slice(0, 140)}
Hypothesis: ${String(payload.hypothesis).slice(0, 800)}
Methodology: ${String(payload.methodology ?? 'Not specified').slice(0, 1000)}
Measured Mass Breakdown (kg): ${safeMeasurements}
Observations: ${String(payload.observations ?? 'None recorded yet').slice(0, 1500)}

Provide:
1. Hypothesis testability & variables assessment
2. Potential sampling biases or measurement confounders
3. Quantitative insight from the recorded kg proportions (using ONLY the provided numbers)
4. Recommended next experimental step`;

    const response = await withTimeoutAbort(timeoutMs, (abortSignal) =>
      withTransientRetry(() =>
        ai.models.generateContent({
          model: getConfiguredModelName(envConfig),
          contents: prompt,
          config: {
            abortSignal,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You are a scientific peer reviewer for environmental waste audits. Be encouraging, rigorous, and strictly stick to the numbers provided without inventing data.',
          },
        })
      )
    );

    const { rawText } = extractGeminiResponseMeta(
      response as GeminiResponseLike
    );
    if (!rawText) {
      return {
        ok: false,
        status: 502,
        source: 'parse',
        error: 'AI peer reviewer returned an empty response. Please try again.',
      };
    }

    return {
      ok: true,
      status: 200,
      data: { review: rawText },
    };
  } catch (err) {
    const formatted = formatGeminiApiError(err, envConfig);
    console.error('[WasteWise AI] research-review error', {
      userTag,
      status: formatted.status,
      source: formatted.source,
      retryAfterSeconds: formatted.retryAfterSeconds,
    });
    return {
      ok: false,
      status: formatted.status,
      source: formatted.source,
      error: formatted.message,
      ...(formatted.retryAfterSeconds
        ? { retryAfterSeconds: formatted.retryAfterSeconds }
        : {}),
    };
  }
}

export type WiseAiDepth = 'foundational' | 'academic' | 'technical';

function normalizeWiseAiDepth(rawDepth: unknown): WiseAiDepth {
  if (rawDepth === 'foundational' || rawDepth === 'technical') {
    return rawDepth;
  }
  return 'academic';
}

const WISE_AI_DEPTH_INSTRUCTIONS: Record<WiseAiDepth, string> = {
  foundational:
    'Pedagogical Level — Foundational (Beginner / Everyday): Use clear, accessible plain language and relatable everyday examples. Explain technical terms briefly if introduced, and end with practical, actionable takeaways.',
  academic:
    'Pedagogical Level — Academic (Student / Science Educator): Provide structured scientific explanations covering chemical or biological mechanisms, process stages, and environmental trade-offs cleanly.',
  technical:
    'Pedagogical Level — Technical (Engineering & Research): Provide high-precision environmental chemistry, wastewater unit-operation, stoichiometry, C:N ratio, BOD/COD, thermodynamic, or lifecycle nuances, explicitly stating boundary conditions.',
};

const DEFAULT_WISE_AI_TIMEOUT_MS = 30_000;

export async function wiseAiRequest(
  body: unknown,
  envConfig?: GeminiRuntimeEnv,
  verifiedUid = 'anonymous'
): Promise<
  ServiceResult<{
    reply: string;
    depth: WiseAiDepth;
    generatedAt: string;
  }>
> {
  const userTag = verifiedUid.slice(0, 8);
  try {
    const payload = (body && typeof body === 'object' ? body : {}) as {
      message?: unknown;
      history?: unknown;
      depth?: unknown;
      conversationTitle?: unknown;
    };

    if (
      typeof payload.message !== 'string' ||
      payload.message.trim().length === 0
    ) {
      return {
        ok: false,
        status: 400,
        source: 'validation',
        error: 'Please enter a message for Wise AI.',
      };
    }

    if (payload.message.length > 4000) {
      return {
        ok: false,
        status: 400,
        source: 'validation',
        error: 'Message exceeds maximum allowed length (4000 characters).',
      };
    }

    const activeCooldown = getRemainingUpstreamCooldownSeconds();
    if (activeCooldown > 0) {
      return {
        ok: false,
        status: 429,
        source: 'quota',
        retryAfterSeconds: activeCooldown,
        error: `Wise AI is temporarily unavailable due to Gemini API usage limits. Please wait ${activeCooldown} seconds before sending another message.`,
      };
    }

    const depth = normalizeWiseAiDepth(payload.depth);
    const safeMessage = payload.message.trim().slice(0, 4000);
    const safeTitle =
      typeof payload.conversationTitle === 'string' &&
      payload.conversationTitle.trim().length > 0
        ? payload.conversationTitle.trim().slice(0, 120)
        : '';

    const normalizedTurns: Array<{
      role: 'user' | 'model';
      parts: Array<{ text: string }>;
    }> = [];

    if (Array.isArray(payload.history)) {
      for (const item of payload.history.slice(-20)) {
        if (!item || typeof item !== 'object') continue;
        const rawItem = item as {
          role?: unknown;
          content?: unknown;
          text?: unknown;
        };
        const rawText =
          typeof rawItem.content === 'string'
            ? rawItem.content
            : typeof rawItem.text === 'string'
            ? rawItem.text
            : '';
        const cleanedText = rawText.trim().slice(0, 4000);
        if (!cleanedText) continue;

        const mappedRole =
          rawItem.role === 'user'
            ? 'user'
            : rawItem.role === 'assistant' || rawItem.role === 'model'
            ? 'model'
            : null;
        if (!mappedRole) continue;

        if (normalizedTurns.length === 0 && mappedRole !== 'user') {
          continue;
        }
        normalizedTurns.push({
          role: mappedRole,
          parts: [{ text: cleanedText }],
        });
      }
    }

    const ai = getGeminiClient(envConfig);
    const timeoutMs = resolveTimeoutMs(DEFAULT_WISE_AI_TIMEOUT_MS, envConfig);
    const threadContextLine = safeTitle
      ? `\nCurrent conversation topic: ${safeTitle}`
      : '';

    const systemInstruction = `You are Wise AI, the WasteWise intelligent environmental science and waste-management companion.${threadContextLine}
${WISE_AI_DEPTH_INSTRUCTIONS[depth]}

Domain Expertise:
1. Waste Science & Material Sorting: polymer classification (#1 PET through #7), organic vs inorganic vs composite fractions, composting carbon-to-nitrogen (C:N) balance, aerobic decomposition vs anaerobic landfill methane (CH4), paper/glass/metal/e-waste recovery, and hazardous household waste handling.
2. Environmental Science & Ecosystems: biogeochemical cycles, greenhouse gases, soil microbiology, water & air pollution, microplastic transport, biodiversity, and circular-economy lifecycle thinking.
3. Wastewater & Sewage Treatment Science: preliminary screening & grit removal, primary sedimentation, secondary biological treatment (activated sludge, aerobic/anaerobic digestion, BOD/COD reduction), tertiary nutrient removal (nitrogen & phosphorus), disinfection, biosolids management, and watershed protection.
4. Scientific Education & Epistemic Rigor:
   - Clearly distinguish well-established scientific principles from context-dependent estimates or emerging research.
   - Explicitly note uncertainty when outcomes depend on local municipal rules, material additives, temperature, or site measurements.
   - Never fabricate municipal facility addresses, statistics, or citations.
   - Format answers with concise headings (###), bullet points (- ), and **bold** key terms for fast scanning.`;

    const response = await withTimeoutAbort(timeoutMs, (abortSignal) => {
      const chat = ai.chats.create({
        model: getConfiguredModelName(envConfig),
        history: normalizedTurns,
        config: {
          abortSignal,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction,
        },
      });
      return withTransientRetry(() =>
        chat.sendMessage({
          message: safeMessage,
          config: { abortSignal },
        })
      );
    });

    const { rawText } = extractGeminiResponseMeta(
      response as GeminiResponseLike
    );
    if (!rawText) {
      return {
        ok: false,
        status: 502,
        source: 'parse',
        error:
          'Wise AI returned an empty response. Please rephrase your question and try again.',
      };
    }

    return {
      ok: true,
      status: 200,
      data: {
        reply: rawText,
        depth,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const formatted = formatGeminiApiError(err, envConfig);
    console.error('[WasteWise AI] wise-ai error', {
      userTag,
      status: formatted.status,
      source: formatted.source,
      retryAfterSeconds: formatted.retryAfterSeconds,
    });
    return {
      ok: false,
      status: formatted.status,
      source: formatted.source,
      error: formatted.message,
      ...(formatted.retryAfterSeconds
        ? { retryAfterSeconds: formatted.retryAfterSeconds }
        : {}),
    };
  }
}
