import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  CONFIDENCE_LEVELS,
  WASTE_CATEGORIES,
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
  | 'model'
  | 'upstream'
  | 'timeout'
  | 'parse';

export interface FormattedGeminiError {
  status: number;
  message: string;
  source: ApiErrorSource;
}

export interface GeminiRuntimeEnv {
  geminiApiKey?: string;
  geminiModel?: string;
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

export function isGeminiKeyConfigured(envConfig?: GeminiRuntimeEnv): boolean {
  const apiKey = resolveApiKey(envConfig);
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

export function normalizeImageMimeType(rawMime: unknown): string | null {
  if (typeof rawMime !== 'string') {
    return null;
  }
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'image/jpg' || base === 'image/pjpeg') {
    return 'image/jpeg';
  }
  return ALLOWED_MIME_TYPES.has(base) ? base : null;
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
  const raw = err instanceof Error ? err.message : String(err);

  if (raw.includes('GEMINI_API_KEY_MISSING') || raw.includes('is not configured')) {
    return {
      status: 503,
      source: 'config',
      message:
        'Server Gemini API key is not configured. Set GEMINI_API_KEY in your server environment variables (Cloudflare Pages Settings > Environment variables or local .env) and redeploy.',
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
        'Gemini API authentication failed. Please verify that your server GEMINI_API_KEY is valid and enabled for the Gemini API.',
    };
  }

  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED') || raw.includes('quota')) {
    return {
      status: 429,
      source: 'quota',
      message:
        'Gemini API quota or rate limit exceeded. Please wait a moment and try again, or check your billing/quota settings.',
    };
  }

  if (raw.includes('NOT_FOUND') || raw.includes('404') || raw.includes('is not found')) {
    return {
      status: 502,
      source: 'model',
      message: `The configured Gemini model (${getConfiguredModelName(envConfig)}) is unavailable for this API key or endpoint.`,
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
    raw.includes('timeout')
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
      description: 'Concise name of the observed object or specimen.',
    },
    material: {
      type: Type.STRING,
      description:
        'Specific primary material (e.g. Polyethylene Terephthalate (PET), Aluminum Alloy 3004/5182, Soda-Lime Glass, Cellulose & Lignin Fiber).',
    },
    wasteCategory: {
      type: Type.STRING,
      enum: [...WASTE_CATEGORIES],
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
        'Chemical composition, monomer/polymer structure, alloy makeup, or layered material structure.',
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
        '4 to 5 concise scientific properties such as Density, Thermal Behavior, Chemical Resistance, Barrier Layers.',
    },
    environmentalConsequences: {
      type: Type.STRING,
      description:
        'Established ecological risks, microplastic shedding, heavy metal leaching, methane generation, or energy loss if mismanaged.',
    },
    biodegradability: {
      type: Type.STRING,
      description:
        'Scientifically established degradation behavior and persistence timescales under ambient vs industrial conditions.',
    },
    recyclingOrReuseOptions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        '3 to 4 practical, scientifically grounded recovery, recycling, or reuse pathways.',
    },
    recommendedAction: {
      type: Type.STRING,
      description:
        'Step-by-step recommended preparation and disposal/recovery action (e.g., empty, rinse, check local MRF guidelines, dedicated e-waste drop-off).',
    },
    uncertaintyNotes: {
      type: Type.STRING,
      description:
        'Clear explanation of visual ambiguities, hidden additives/coatings, or verification steps the user should take.',
    },
  },
  required: [
    'objectName',
    'material',
    'wasteCategory',
    'resinCode',
    'confidence',
    'confidenceScore',
    'summary',
    'composition',
    'physicalChemicalProperties',
    'environmentalConsequences',
    'biodegradability',
    'recyclingOrReuseOptions',
    'recommendedAction',
    'uncertaintyNotes',
  ],
};

export type ServiceResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; source: ApiErrorSource; error: string };

export async function analyzeWasteImageRequest(
  body: unknown,
  envConfig?: GeminiRuntimeEnv
): Promise<ServiceResult<{ analysis: WasteAnalysisResult }>> {
  const requestId = `scan_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;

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

    const normalizedMime = normalizeImageMimeType(payload.mimeType);
    if (!normalizedMime) {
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

    const contextNote =
      typeof payload.userContext === 'string' &&
      payload.userContext.trim().length > 0
        ? `\nUser observation context: ${payload.userContext.trim().slice(0, 400)}`
        : '';

    const ai = getGeminiClient(envConfig);
    const model = getConfiguredModelName(envConfig);

    console.info('[WasteWise AI] analyze-waste started', {
      requestId,
      model,
      mimeType: normalizedMime,
      base64Length: cleanBase64.length,
      hasContext: contextNote.length > 0,
    });

    const invokeOnce = async (strictRetryHint: boolean) => {
      const retryInstruction = strictRetryHint
        ? '\nCRITICAL: Output ONLY a single valid JSON object conforming strictly to the schema, with no Markdown code fences, no commentary, and every required field populated.'
        : '';

      const response = await withTransientRetry(() =>
        ai.models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: normalizedMime,
                  data: cleanBase64,
                },
              },
              {
                text: `Analyze this photograph of a waste item or material specimen as an environmental material scientist.${contextNote}
Provide a rigorous, scientifically accurate classification and material analysis.
Rules:
- Distinguish specific polymer types (#1 PET, #2 HDPE, #3 PVC, #4 LDPE, #5 PP, #6 PS, #7 Other) ONLY when visual evidence (visible resin stamp, characteristic bottle neck/base, translucency, structural flex, packaging type) reasonably supports it.
- If the material cannot be determined with certainty from pixels alone (e.g., coated paper vs laminated foil, black plastic, hidden battery inside casing, ambiguous resin), explicitly set confidence to "medium" or "low" and explain exact limitations in uncertaintyNotes.
- Never invent specific local municipal facility addresses or unverified numerical claims. State established scientific ranges and environmental dependencies clearly.${retryInstruction}`,
              },
            ],
          },
          config: {
            systemInstruction:
              'You are WasteWise Material Intelligence, an environmental chemistry and waste engineering analyzer. Return only valid JSON matching the provided schema. Be precise, scientifically honest about uncertainty, and concise.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: WASTE_ANALYSIS_RESPONSE_SCHEMA,
          },
        })
      );

      const { rawText, finishReason, blockReason } = extractGeminiResponseMeta(
        response as GeminiResponseLike
      );
      const rawSnippet = rawText.slice(0, 240).replace(/\s+/g, ' ');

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
          rawSnippet,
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
            rawSnippet,
          };
        }
        return {
          analysis: validated.data,
          finishReason,
          blockReason,
          rawSnippet,
        };
      } catch (parseErr) {
        return {
          error:
            parseErr instanceof Error
              ? parseErr.message
              : 'AI returned malformed JSON output.',
          finishReason,
          blockReason,
          rawSnippet,
        };
      }
    };

    let attempt = await invokeOnce(false);
    if (!attempt.analysis && !attempt.blockReason) {
      console.warn(
        '[WasteWise AI] analyze-waste first parse/validation failed, retrying once',
        {
          requestId,
          finishReason: attempt.finishReason,
          error: attempt.error,
          rawSnippet: attempt.rawSnippet,
        }
      );
      attempt = await invokeOnce(true);
    }

    if (!attempt.analysis) {
      console.error('[WasteWise AI] analyze-waste failed validation', {
        requestId,
        finishReason: attempt.finishReason,
        blockReason: attempt.blockReason,
        error: attempt.error,
        rawSnippet: attempt.rawSnippet,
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
      finishReason: attempt.finishReason,
      category: attempt.analysis.wasteCategory,
      confidence: attempt.analysis.confidence,
    });

    return {
      ok: true,
      status: 200,
      data: { analysis: attempt.analysis },
    };
  } catch (err) {
    const formatted = formatGeminiApiError(err, envConfig);
    console.error('[WasteWise AI] analyze-waste error', {
      requestId,
      status: formatted.status,
      source: formatted.source,
      message: formatted.message,
    });
    return {
      ok: false,
      status: formatted.status,
      source: formatted.source,
      error: formatted.message,
    };
  }
}

export async function wasteChatRequest(
  body: unknown,
  envConfig?: GeminiRuntimeEnv
): Promise<ServiceResult<{ reply: string }>> {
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
    const chat = ai.chats.create({
      model: getConfiguredModelName(envConfig),
      history: safeHistory,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction: `You are the WasteWise Environmental Science & Material Chemistry assistant. Answer follow-up questions accurately, concisely, and with scientific rigor.
Active scanned specimen report: ${contextJson}
Guidelines:
- Reference polymer chemistry, thermodynamics, biodegradation pathways, or lifecycle science accurately.
- Never fabricate local municipal rules, recycling facility names, or unverified statistics.
- When municipal rules vary by jurisdiction, remind the user to verify with their local waste authority.`,
      },
    });

    const response = await withTransientRetry(() =>
      chat.sendMessage({ message: safeMessage })
    );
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
      status: formatted.status,
      source: formatted.source,
      message: formatted.message,
    });
    return {
      ok: false,
      status: formatted.status,
      source: formatted.source,
      error: formatted.message,
    };
  }
}

export async function researchReviewRequest(
  body: unknown,
  envConfig?: GeminiRuntimeEnv
): Promise<ServiceResult<{ review: string }>> {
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

    const ai = getGeminiClient(envConfig);
    const prompt = `Review this student/citizen-science waste audit investigation and provide constructive scientific feedback:
Title: ${String(payload.title ?? 'Untitled Audit').slice(0, 140)}
Hypothesis: ${String(payload.hypothesis).slice(0, 800)}
Methodology: ${String(payload.methodology ?? 'Not specified').slice(0, 1000)}
Measured Mass Breakdown (kg): ${JSON.stringify(payload.measurements ?? {})}
Observations: ${String(payload.observations ?? 'None recorded yet').slice(0, 1500)}

Provide:
1. Hypothesis testability & variables assessment
2. Potential sampling biases or measurement confounders
3. Quantitative insight from the recorded kg proportions (using ONLY the provided numbers)
4. Recommended next experimental step`;

    const response = await withTransientRetry(() =>
      ai.models.generateContent({
        model: getConfiguredModelName(envConfig),
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a scientific peer reviewer for environmental waste audits. Be encouraging, rigorous, and strictly stick to the numbers provided without inventing data.',
        },
      })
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
      status: formatted.status,
      source: formatted.source,
      message: formatted.message,
    });
    return {
      ok: false,
      status: formatted.status,
      source: formatted.source,
      error: formatted.message,
    };
  }
}
