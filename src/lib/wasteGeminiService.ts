import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  CANONICAL_RESIN_CODES,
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
const MAX_TRANSIENT_429_RETRY_MS = 3_000;

export type GeminiEndpointKind =
  | 'analyze-waste'
  | 'waste-chat'
  | 'research-review'
  | 'wise-ai';

export interface GeminiClientLike {
  models: {
    generateContent: (params: Record<string, unknown>) => Promise<unknown>;
  };
  chats: {
    create: (params: Record<string, unknown>) => {
      sendMessage: (params: Record<string, unknown>) => Promise<unknown>;
      sendMessageStream?: (
        params: Record<string, unknown>
      ) => Promise<AsyncIterable<unknown>>;
    };
  };
}

let geminiClientFactoryForTesting:
  | ((envConfig?: GeminiRuntimeEnv) => GeminiClientLike)
  | null = null;

export function setGeminiClientFactoryForTesting(
  factory: ((envConfig?: GeminiRuntimeEnv) => GeminiClientLike) | null
): void {
  geminiClientFactoryForTesting = factory;
}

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

function readHeaderValue(
  headers:
    | { get?: (name: string) => string | null }
    | Record<string, unknown>
    | undefined,
  name: string
): string | null {
  if (!headers) return null;
  if (typeof headers.get === 'function') {
    return headers.get(name.toLowerCase()) || headers.get(name);
  }
  const rec = headers as Record<string, unknown>;
  const val = rec[name.toLowerCase()] ?? rec[name];
  return typeof val === 'string'
    ? val
    : typeof val === 'number'
    ? String(val)
    : null;
}

function extractRetryMsFromText(text: string): number | undefined {
  if (!text) return undefined;
  const retryDelayMatch = text.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (retryDelayMatch) {
    const ms = Number(retryDelayMatch[1]) * 1000;
    return Number.isFinite(ms) && ms > 0 ? Math.round(ms) : undefined;
  }
  const retryInMatch = text.match(
    /retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec|seconds?)/i
  );
  if (retryInMatch) {
    const num = Number(retryInMatch[1]);
    if (!Number.isFinite(num) || num <= 0) return undefined;
    const unit = retryInMatch[2].toLowerCase();
    return unit.startsWith('ms') ? Math.round(num) : Math.round(num * 1000);
  }
  return undefined;
}

export function extractRetryAfterMs(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') {
    const rawStr = typeof err === 'string' ? err : '';
    return extractRetryMsFromText(rawStr);
  }

  const errObj = err as {
    message?: unknown;
    retryAfterMs?: unknown;
    retryAfterSeconds?: unknown;
    headers?: { get?: (name: string) => string | null } | Record<string, unknown>;
    response?: {
      headers?: { get?: (name: string) => string | null } | Record<string, unknown>;
    };
  };

  if (
    typeof errObj.retryAfterMs === 'number' &&
    Number.isFinite(errObj.retryAfterMs) &&
    errObj.retryAfterMs > 0
  ) {
    return Math.round(errObj.retryAfterMs);
  }
  if (
    typeof errObj.retryAfterSeconds === 'number' &&
    Number.isFinite(errObj.retryAfterSeconds) &&
    errObj.retryAfterSeconds > 0
  ) {
    return Math.round(errObj.retryAfterSeconds * 1000);
  }

  const headerVal =
    readHeaderValue(errObj.headers, 'Retry-After') ||
    readHeaderValue(errObj.response?.headers, 'Retry-After');
  if (headerVal) {
    const numeric = Number(headerVal.trim());
    if (Number.isFinite(numeric) && numeric > 0) {
      return Math.round(numeric * 1000);
    }
    const parsedDate = Date.parse(headerVal);
    if (Number.isFinite(parsedDate)) {
      const diffMs = parsedDate - Date.now();
      if (diffMs > 0) {
        return Math.round(diffMs);
      }
    }
  }

  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof errObj.message === 'string'
      ? errObj.message
      : String(err);

  return extractRetryMsFromText(rawMessage);
}

export function extractRetryAfterSeconds(err: unknown): number | undefined {
  const ms = extractRetryAfterMs(err);
  if (ms === undefined || ms <= 0) return undefined;
  return clampRetrySeconds(ms / 1000);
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
  geminiClientFactoryForTesting = null;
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

class RequestAbortedError extends Error {
  constructor() {
    super('The AI request was cancelled.');
    this.name = 'RequestAbortedError';
  }
}

async function withTimeoutAbort<T>(
  timeoutMs: number,
  fn: (signal: AbortSignal, deadlineAtMs: number) => Promise<T>,
  externalSignal?: AbortSignal
): Promise<T> {
  if (externalSignal?.aborted) {
    throw new RequestAbortedError();
  }

  const controller = new AbortController();
  const deadlineAtMs = Date.now() + timeoutMs;
  let timerId: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  let externallyAborted = false;
  let onExternalAbort: (() => void) | undefined;

  const abortPromise = new Promise<never>((_resolve, reject) => {
    timerId = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new RequestTimeoutError(timeoutMs));
    }, timeoutMs);

    if (externalSignal) {
      onExternalAbort = () => {
        externallyAborted = true;
        controller.abort();
        reject(new RequestAbortedError());
      };
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  });

  try {
    return await Promise.race([fn(controller.signal, deadlineAtMs), abortPromise]);
  } catch (err) {
    if (timedOut) {
      throw new RequestTimeoutError(timeoutMs);
    }
    if (externallyAborted || err instanceof RequestAbortedError) {
      throw new RequestAbortedError();
    }
    throw err;
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
    if (externalSignal && onExternalAbort) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export function getGeminiClient(envConfig?: GeminiRuntimeEnv): GeminiClientLike {
  if (geminiClientFactoryForTesting) {
    return geminiClientFactoryForTesting(envConfig);
  }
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
  }) as unknown as GeminiClientLike;
}

function getTimeoutMessageForEndpoint(endpoint: GeminiEndpointKind): string {
  switch (endpoint) {
    case 'waste-chat':
      return 'The follow-up science assistant request timed out. Please try asking your question again.';
    case 'research-review':
      return 'The AI peer-review request timed out. Please try submitting your audit review again.';
    case 'wise-ai':
      return 'CLEANWISE AI took too long to respond and the request timed out. Please try sending your message again.';
    case 'analyze-waste':
    default:
      return 'The AI analysis request timed out. Please try again with a smaller or clearer image.';
  }
}

function asValidHttpStatus(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isInteger(val) && val >= 100 && val <= 599) {
    return val;
  }
  if (typeof val === 'string' && /^\d{3}$/.test(val.trim())) {
    const parsed = Number(val.trim());
    if (parsed >= 100 && parsed <= 599) return parsed;
  }
  return undefined;
}

export function extractStructuredHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') {
    return undefined;
  }
  const rec = err as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    response?: { status?: unknown; statusCode?: unknown };
    error?: { code?: unknown; status?: unknown };
    cause?: unknown;
  };

  const direct =
    asValidHttpStatus(rec.status) ??
    asValidHttpStatus(rec.statusCode) ??
    asValidHttpStatus(rec.response?.status) ??
    asValidHttpStatus(rec.response?.statusCode) ??
    asValidHttpStatus(rec.error?.code) ??
    asValidHttpStatus(rec.error?.status) ??
    asValidHttpStatus(rec.code);
  if (direct !== undefined) {
    return direct;
  }

  if (rec.cause && typeof rec.cause === 'object') {
    return extractStructuredHttpStatus(rec.cause);
  }

  return undefined;
}

function extractNetworkErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const rec = err as { code?: unknown; cause?: unknown };
  if (typeof rec.code === 'string' && rec.code.trim()) {
    return rec.code.trim().toUpperCase();
  }
  if (rec.cause && typeof rec.cause === 'object') {
    return extractNetworkErrorCode(rec.cause);
  }
  return undefined;
}

function isNetworkFailureError(err: unknown): boolean {
  const netCode = extractNetworkErrorCode(err);
  if (
    netCode &&
    (netCode === 'ECONNRESET' ||
      netCode === 'ECONNREFUSED' ||
      netCode === 'EPIPE' ||
      netCode === 'ENOTFOUND' ||
      netCode === 'EAI_AGAIN' ||
      netCode === 'UND_ERR_SOCKET' ||
      netCode === 'UND_ERR_HEADERS_TIMEOUT' ||
      netCode === 'UND_ERR_BODY_TIMEOUT')
  ) {
    return true;
  }

  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  return (
    lower.includes('fetch failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('network error') ||
    lower.includes('networkerror') ||
    lower.includes('socket hang up') ||
    lower.includes('econnreset')
  );
}

function isNetworkTimeoutError(err: unknown): boolean {
  const netCode = extractNetworkErrorCode(err);
  if (netCode === 'ETIMEDOUT' || netCode === 'UND_ERR_CONNECT_TIMEOUT') {
    return true;
  }
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('DEADLINE_EXCEEDED') ||
    raw.includes('ETIMEDOUT') ||
    /\b504\b/.test(raw) ||
    raw.toLowerCase().includes('timed out') ||
    raw.toLowerCase().includes('timeout')
  );
}

export function formatGeminiApiError(
  err: unknown,
  envConfig?: GeminiRuntimeEnv,
  endpoint: GeminiEndpointKind = 'analyze-waste'
): FormattedGeminiError {
  if (err instanceof RequestAbortedError) {
    return {
      status: 499,
      source: 'validation',
      message: 'The AI request was cancelled.',
    };
  }

  if (err instanceof RequestTimeoutError) {
    return {
      status: 504,
      source: 'timeout',
      message: getTimeoutMessageForEndpoint(endpoint),
    };
  }

  if (err instanceof Error && err.name === 'AbortError') {
    return {
      status: 499,
      source: 'validation',
      message: 'The AI request was cancelled.',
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

  // 1. Prefer structured HTTP status codes from SDK/response objects
  const structuredStatus = extractStructuredHttpStatus(err);
  if (structuredStatus !== undefined) {
    if (structuredStatus === 401 || structuredStatus === 403) {
      return {
        status: 403,
        source: 'auth',
        message:
          'Gemini API authentication failed. Please verify the server GEMINI_API_KEY configuration.',
      };
    }
    if (structuredStatus === 429) {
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
    if (structuredStatus === 404) {
      return {
        status: 502,
        source: 'model',
        message: `The configured Gemini model (${getConfiguredModelName(envConfig)}) is unavailable for this API endpoint.`,
      };
    }
    if (structuredStatus === 503) {
      return {
        status: 503,
        source: 'upstream',
        message:
          'The Gemini AI service is temporarily experiencing high demand. Please wait a few seconds and try again.',
      };
    }
    if (structuredStatus === 502) {
      return {
        status: 502,
        source: 'upstream',
        message:
          'The Gemini AI upstream gateway returned a temporary error (HTTP 502). Please try again.',
      };
    }
    if (structuredStatus === 504) {
      return {
        status: 504,
        source: 'timeout',
        message: getTimeoutMessageForEndpoint(endpoint),
      };
    }
  }

  // 2. Fallback to token-safe message & semantic error checks
  if (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API key not valid') ||
    /\b401\b/.test(raw) ||
    /\b403\b/.test(raw)
  ) {
    return {
      status: 403,
      source: 'auth',
      message:
        'Gemini API authentication failed. Please verify the server GEMINI_API_KEY configuration.',
    };
  }

  if (
    /\b429\b/.test(raw) ||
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

  if (raw.includes('NOT_FOUND') || /\b404\b/.test(raw) || raw.includes('is not found')) {
    return {
      status: 502,
      source: 'model',
      message: `The configured Gemini model (${getConfiguredModelName(envConfig)}) is unavailable for this API endpoint.`,
    };
  }

  if (
    /\b503\b/.test(raw) ||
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

  if (/\b502\b/.test(raw) || raw.includes('BAD_GATEWAY')) {
    return {
      status: 502,
      source: 'upstream',
      message:
        'The Gemini AI upstream gateway returned a temporary error (HTTP 502). Please try again.',
    };
  }

  if (isNetworkTimeoutError(err)) {
    return {
      status: 504,
      source: 'timeout',
      message: getTimeoutMessageForEndpoint(endpoint),
    };
  }

  if (isNetworkFailureError(err)) {
    return {
      status: 502,
      source: 'upstream',
      message:
        'Unable to reach the Gemini AI service due to a temporary network error. Please try again.',
    };
  }

  return {
    status: 500,
    source: 'upstream',
    message: 'An unexpected AI processing error occurred. Please try again.',
  };
}

function sleepWithAbort(delayMs: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new RequestAbortedError());
  }
  if (delayMs <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);

    const onAbort = () => {
      clearTimeout(timer);
      reject(new RequestAbortedError());
    };

    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function classifyRetryDelayMs(
  err: unknown,
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
  randomFn: () => number
): { retryable: boolean; delayMs: number } {
  if (
    err instanceof RequestTimeoutError ||
    err instanceof RequestAbortedError ||
    (err instanceof Error && err.name === 'AbortError')
  ) {
    return { retryable: false, delayMs: 0 };
  }

  const structuredStatus = extractStructuredHttpStatus(err);
  const raw = err instanceof Error ? err.message : String(err);

  // Never retry auth, bad-request, or missing-model errors
  if (
    structuredStatus === 400 ||
    structuredStatus === 401 ||
    structuredStatus === 403 ||
    structuredStatus === 404
  ) {
    return { retryable: false, delayMs: 0 };
  }

  // Handle 429: retry ONCE only if upstream explicitly gave a short retry delay
  const is429 =
    structuredStatus === 429 ||
    /\b429\b/.test(raw) ||
    raw.includes('RESOURCE_EXHAUSTED');
  if (is429) {
    if (attempt >= 1) {
      return { retryable: false, delayMs: 0 };
    }
    const retryMs = extractRetryAfterMs(err);
    if (
      retryMs !== undefined &&
      retryMs > 0 &&
      retryMs <= MAX_TRANSIENT_429_RETRY_MS
    ) {
      const jitter = Math.round(Math.max(0, Math.min(1, randomFn())) * 150);
      return { retryable: true, delayMs: retryMs + jitter };
    }
    return { retryable: false, delayMs: 0 };
  }

  const isTransient =
    structuredStatus === 503 ||
    structuredStatus === 502 ||
    /\b503\b/.test(raw) ||
    /\b502\b/.test(raw) ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('BAD_GATEWAY') ||
    isNetworkFailureError(err);

  if (!isTransient) {
    return { retryable: false, delayMs: 0 };
  }

  const expDelay = baseDelayMs * Math.pow(2, attempt);
  const jitter = Math.round(Math.max(0, Math.min(1, randomFn())) * baseDelayMs * 0.5);
  return {
    retryable: true,
    delayMs: Math.min(maxDelayMs, Math.round(expDelay + jitter)),
  };
}

export interface TransientRetryOptions {
  signal: AbortSignal;
  deadlineAtMs: number;
  totalTimeoutMs: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  randomFn?: () => number;
}

export async function withTransientRetry<T>(
  fn: () => Promise<T>,
  options: TransientRetryOptions
): Promise<T> {
  const maxRetries = options.maxRetries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 450;
  const maxDelayMs = options.maxDelayMs ?? 4_000;
  const randomFn = options.randomFn ?? Math.random;
  const minAttemptBudgetMs = Math.min(
    1_500,
    Math.max(100, Math.floor(options.totalTimeoutMs * 0.2))
  );

  for (let attempt = 0; ; attempt++) {
    if (options.signal.aborted) {
      throw new RequestAbortedError();
    }
    if (Date.now() >= options.deadlineAtMs) {
      throw new RequestTimeoutError(options.totalTimeoutMs);
    }

    try {
      return await fn();
    } catch (err) {
      if (options.signal.aborted) {
        throw err instanceof RequestTimeoutError || err instanceof RequestAbortedError
          ? err
          : new RequestAbortedError();
      }
      if (attempt >= maxRetries) {
        throw err;
      }

      const decision = classifyRetryDelayMs(
        err,
        attempt,
        baseDelayMs,
        maxDelayMs,
        randomFn
      );
      if (!decision.retryable) {
        throw err;
      }

      const remainingMs = options.deadlineAtMs - Date.now();
      if (remainingMs <= decision.delayMs + minAttemptBudgetMs) {
        throw err;
      }

      await sleepWithAbort(decision.delayMs, options.signal);
    }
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
        'Concise, accurate name of the observed object or waste fraction (e.g., "Banana Peel", "Tetra Pak Aseptic Beverage Carton", "Organic Cotton T-Shirt", "Lithium-Ion Battery Pack", "PET #1 Beverage Bottle").',
    },
    material: {
      type: Type.STRING,
      description:
        'Specific primary material (matches primaryMaterial, e.g., "Polyethylene Terephthalate (PET)", "Bleached Kraft Paperboard", "Woven Cotton Textile Fiber", "Lithium-Ion Electrochemical Cell").',
    },
    primaryMaterial: {
      type: Type.STRING,
      description:
        'Dominant structural material identified from visual morphology or markings (without inventing unobservable percentages).',
    },
    secondaryMaterials: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Distinct secondary layers, coatings, liners, fasteners, or co-mingled materials (e.g., ["Low-Density Polyethylene (LDPE) moisture liner", "Aluminum foil barrier"] for Tetra Pak, or ["Polyester sewing thread", "Textile dye/finish"]). Return [] for mono-material items.',
    },
    isComposite: {
      type: Type.BOOLEAN,
      description:
        'True when the object combines multiple bonded or inseparable materials (e.g., plastic-lined cardboard, Tetra Pak, rubber-coated metal, thermal-coated receipt, fiberglass PCB), false for single-material items.',
    },
    wasteCategory: {
      type: Type.STRING,
      enum: [...SCANNER_WASTE_CATEGORIES],
    },
    subCategory: {
      type: Type.STRING,
      description:
        'Specific waste subcategory or fraction (e.g. "Food Waste · Fruit Peel", "Aseptic Laminated Carton", "#7 Bioplastic (PLA)", "Lithium-Ion Battery", "Apparel · Woven Cotton Textile").',
    },
    organicFraction: {
      type: Type.STRING,
      description:
        'Identified biological/organic fraction if present (e.g. "Fruit peel (cellulosic & pectin food waste)", "Kraft paperboard cellulose layer (bound to LDPE liner)"), or "None (Inorganic or synthetic material)".',
    },
    wasteNature: {
      type: Type.STRING,
      enum: [...WASTE_NATURES],
      description:
        '"organic" ONLY for biodegradable food, plant/garden, or untreated biological matter (plus pure uncoated cellulose paper); "inorganic" for synthetic polymers (including PLA #7), metals, glass, rubber, electronics, batteries/CFLs, and all-inorganic composites; "mixed" when biological/cellulose material is combined with synthetic liners, coatings, dyes, or preservatives; "uncertain" if ambiguous.',
    },
    categoryRationale: {
      type: Type.STRING,
      description:
        '2 sentences citing exact visual cues (texture, weave, gloss, layered edges, seams, labels, warning symbols) justifying wasteCategory and ruling out lookalikes.',
    },
    resinCode: {
      type: Type.STRING,
      enum: [...CANONICAL_RESIN_CODES],
      description:
        'Canonical plastic resin code ONLY when wasteCategory is "Plastic Waste" ("#1 PET", "#2 HDPE", "#3 PVC", "#4 LDPE", "#5 PP", "#6 PS", "#7 Other", or "Uncertain Plastic" if cues are insufficient). MUST be "N/A" for every non-plastic wasteCategory.',
    },
    confidence: {
      type: Type.STRING,
      enum: [...CONFIDENCE_LEVELS],
      description:
        'Must match confidenceScore thresholds: "high" (75-100), "medium" (45-74), or "low" (0-44). Never "high" for "Other / Uncertain Waste".',
    },
    confidenceScore: {
      type: Type.INTEGER,
      description:
        'Estimated visual identification confidence from 0 to 100 (75-100 high, 45-74 medium, 0-44 low).',
    },
    summary: {
      type: Type.STRING,
      description: '2-3 sentence scientific overview distinguishing visually confirmed features from inferred material identity.',
    },
    composition: {
      type: Type.STRING,
      description:
        'Chemical or biological composition distinguishing confirmed visual structure from typical formulation (e.g., cellulose, lignin, polymer repeat unit, alloy class, electrolyte/cathode chemistry).',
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
        '4 to 5 concise scientific properties such as Density, Thermal Behavior (Tg/Tm), Moisture/C:N Ratio, Chemical Resistance, or Hazard Class.',
    },
    environmentalConsequences: {
      type: Type.STRING,
      description:
        'Established ecological risks: anaerobic CH4 and leachate for organics; microplastic fragmentation for polymers; heavy-metal/BPA/preservative leaching or thermal-runaway fire risk for hazardous/composite items.',
    },
    biodegradability: {
      type: Type.STRING,
      description:
        'Scientifically established breakdown pathways and realistic timescales. Explicitly distinguish marketing "biodegradable" claims from industrial (>58 °C) vs. home compostability.',
    },
    compostingSuitability: {
      type: Type.STRING,
      description:
        'Evidence-based composting verdict: home aerobic suitability (C:N role) for clean food/plant organics, industrial-only caution for PLA (#7), and explicit DO NOT COMPOST warnings for textiles, thermal paper, treated wood, plastics, composites, and hazardous items.',
    },
    recyclingOrReuseOptions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        '3 to 4 practical, scientifically grounded recovery, recycling, hazardous drop-off, composting, or reuse pathways.',
    },
    recommendedAction: {
      type: Type.STRING,
      description:
        'Step-by-step safe handling, separation, drop-off, or disposal action tailored to this exact item without inventing local facility names.',
    },
    uncertaintyNotes: {
      type: Type.STRING,
      description:
        'Clear disclosure of visual ambiguities, unconfirmed additives/blends/coatings, or verification checks (e.g., checking embossed SPI resin triangle or garment fiber tag).',
    },
  },
  required: [
    'objectName',
    'material',
    'primaryMaterial',
    'secondaryMaterials',
    'isComposite',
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

export interface ValidatedAnalyzeWastePayload {
  cleanBase64: string;
  detectedMime: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  trimmedContext: string;
}

export function validateAnalyzeWastePayload(
  body: unknown
): ServiceResult<ValidatedAnalyzeWastePayload> {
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

  const trimmedContext =
    typeof payload.userContext === 'string'
      ? payload.userContext.trim().slice(0, 400)
      : '';

  return {
    ok: true,
    status: 200,
    data: {
      cleanBase64,
      detectedMime,
      trimmedContext,
    },
  };
}

export function validateAiEndpointPayload(
  endpoint: GeminiEndpointKind,
  body: unknown
): ServiceResult<unknown> {
  if (endpoint === 'analyze-waste') {
    return validateAnalyzeWastePayload(body);
  }
  if (endpoint === 'waste-chat') {
    const payload = (body && typeof body === 'object' ? body : {}) as {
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
    return { ok: true, status: 200, data: payload };
  }
  if (endpoint === 'research-review') {
    const payload = (body && typeof body === 'object' ? body : {}) as {
      hypothesis?: unknown;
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
    return { ok: true, status: 200, data: payload };
  }
  const payload = (body && typeof body === 'object' ? body : {}) as {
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
      error: 'Please enter a message for CLEANWISE AI.',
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
  return { ok: true, status: 200, data: payload };
}

export async function analyzeWasteImageRequest(
  body: unknown,
  envConfig?: GeminiRuntimeEnv,
  verifiedUid = 'anonymous',
  requestSignal?: AbortSignal
): Promise<ServiceResult<{ analysis: WasteAnalysisResult }>> {
  const requestId = `scan_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  const userTag = verifiedUid.slice(0, 8);

  try {
    const validatedInput = validateAnalyzeWastePayload(body);
    if (!validatedInput.ok) {
      return validatedInput;
    }

    const { cleanBase64, detectedMime, trimmedContext } = validatedInput.data;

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

    const fingerprint = buildImageRequestFingerprint(
      verifiedUid,
      cleanBase64,
      detectedMime,
      trimmedContext
    );

    const existingInFlight = inFlightImageAnalyses.get(fingerprint);
    if (existingInFlight) {
      console.info('[CLEANWISE AI] Deduplicated concurrent analyze-waste call', {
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
    const minStrictRetryBudgetMs = Math.min(
      8_000,
      Math.max(400, Math.floor(timeoutMs * 0.2))
    );

    console.info('[CLEANWISE AI] analyze-waste started', {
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
      const attempt = await withTimeoutAbort(
        timeoutMs,
        async (abortSignal, deadlineAtMs) => {
          const invokeOnce = async (strictRetryHint: boolean) => {
            const retryInstruction = strictRetryHint
              ? '\nCRITICAL: Output ONLY a single valid JSON object conforming strictly to the schema, with no Markdown code fences, no commentary, and every required field populated.'
              : '';

            const response = await withTransientRetry(
              () =>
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
                        text: `Analyze this photograph of any waste item, organic fraction, composite packaging, textile, elastomer, or hazardous household item as an environmental material scientist.${contextNote}
Provide a rigorous, scientifically accurate classification across all 11 CLEANWISE taxonomy categories.

Classification & Scientific Rules:
1. Visual vs. Confirmed Evidence:
   - Distinguish directly visible morphological cues (texture, weave, sheen, layered cross-section, molding seams, embossed codes, warning labels) from unconfirmed chemical claims.
   - Never fabricate exact blend percentages, polymer grades, or alloy formulations when they cannot be observed directly.
   - Populate primaryMaterial (dominant material), secondaryMaterials (distinct liners, coatings, foils, threads, or attachments; [] if mono-material), and isComposite (true for bonded multi-material items).
2. Strict Category & Edge-Case Accuracy:
   - Organic / Biodegradable Waste: food scraps, peels, coffee grounds, unbleached paper filters, loose tea/paper tea bags, leaves, grass, weeds, untreated/unpainted wood scraps.
   - Textile Waste: ALL woven/knitted fabrics and garments, INCLUDING organic cotton clothing/T-shirts/denim/towels. Never classify finished cotton garments as "Organic / Biodegradable Waste" — textile dyes, optical brighteners, finishes, and synthetic sewing threads make garments Textile Waste (wasteNature "mixed" for cotton/blends, "inorganic" for pure synthetics).
   - Mixed / Composite Waste (isComposite: true): plastic-lined cardboard, PE-coated paper coffee cups, Tetra Pak / aseptic laminated cartons (paperboard + LDPE + aluminum foil), rubber-coated metal parts (wasteNature "inorganic" if both layers are inorganic), foil-lined chip bags, synthetic polymer tea bags, blister packs, and thermal receipts (BPA/BPS chemical-coated paper — warn NOT to recycle with paper or compost).
   - Plastic Waste: synthetic polymers #1 PET, #2 HDPE, #3 PVC, #4 LDPE, #5 PP, #6 PS, #7 Other (including PLA / CPLA bioplastics). Assign resinCode ONLY for "Plastic Waste" using canonical codes ("#1 PET", "#2 HDPE", "#3 PVC", "#4 LDPE", "#5 PP", "#6 PS", "#7 Other", or "Uncertain Plastic" when visual evidence is insufficient). Set resinCode to "N/A" for ALL non-plastic categories.
   - Bioplastics & "Biodegradable" Claims: Classify PLA/bioplastic cups or utensils as "Plastic Waste" (resinCode "#7 Other", wasteNature "inorganic"). NEVER equate "biodegradable" marketing with home compostable — explain that PLA requires industrial thermophilic composting (>58 °C, ASTM D6400/EN 13432) and contaminates PET #1 recycling.
   - Hazardous Household Waste: lithium-ion & household batteries (thermal-runaway fire hazard & heavy metals — NEVER classify as "Other / Uncertain Waste" or trash), CFL mercury bulbs (universal waste), pressurized aerosol cans (especially partially full or containing paints/solvents), paints, waste motor/cooking oil, solvents, pesticides, and preservative/pressure-treated wood (CCA/ACQ/creosote — NEVER recommend composting or burning).
   - Electronic Waste: circuit boards, phones, laptops, chargers, appliances (note internal battery removal precautions).
   - Paper and Cardboard, Glass Waste, Metal Waste, Rubber Waste: classify cleanly; never assume brown/green items are organic without checking gloss, print, or synthetic structure.
   - Other / Uncertain Waste: use when visual evidence cannot reliably identify the material; set wasteNature to "uncertain", confidence to "low" (confidenceScore <= 44), and explain verification steps in uncertaintyNotes.
3. Consistency Invariants:
   - confidence ("high": 75-100, "medium": 45-74, "low": 0-44) MUST match confidenceScore.
   - Never recommend home composting for plastics (including PLA), textiles, thermal paper, treated wood, composites, or hazardous items.
   - Never invent local municipal facility addresses or unverified statistics.${retryInstruction}`,
                      },
                    ],
                  },
                  config: {
                    abortSignal,
                    systemInstruction:
                      'You are CLEANWISE Material Intelligence, an environmental chemistry, polymer engineering, and hazardous-waste taxonomy analyzer. Classify organic, synthetic, composite, textile, rubber, electronic, and hazardous household materials with strict scientific rigor and honest uncertainty disclosure. Return only valid JSON matching the provided schema.',
                    thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                    responseMimeType: 'application/json',
                    responseSchema: WASTE_ANALYSIS_RESPONSE_SCHEMA,
                  },
                }),
              {
                signal: abortSignal,
                deadlineAtMs,
                totalTimeoutMs: timeoutMs,
              }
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

          const firstAttempt = await invokeOnce(false);
          if (firstAttempt.analysis || firstAttempt.blockReason) {
            return firstAttempt;
          }

          const remainingMs = deadlineAtMs - Date.now();
          if (abortSignal.aborted || remainingMs < minStrictRetryBudgetMs) {
            console.warn(
              '[CLEANWISE AI] analyze-waste skipping strict JSON retry due to remaining deadline budget',
              {
                requestId,
                userTag,
                remainingMs,
              }
            );
            return firstAttempt;
          }

          console.warn(
            '[CLEANWISE AI] analyze-waste first parse/validation failed, retrying once within shared deadline',
            {
              requestId,
              userTag,
              finishReason: firstAttempt.finishReason,
              remainingMs,
            }
          );
          return await invokeOnce(true);
        },
        requestSignal
      );

      if (!attempt.analysis) {
        console.error('[CLEANWISE AI] analyze-waste failed validation', {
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

      console.info('[CLEANWISE AI] analyze-waste succeeded', {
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
    const formatted = formatGeminiApiError(err, envConfig, 'analyze-waste');
    if (
      formatted.status === 502 ||
      formatted.status === 503 ||
      formatted.status === 504 ||
      formatted.status === 499
    ) {
      lastUserScanRequestMs.delete(verifiedUid);
    }
    console.error('[CLEANWISE AI] analyze-waste error', {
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
  verifiedUid = 'anonymous',
  requestSignal?: AbortSignal
): Promise<ServiceResult<{ reply: string }>> {
  const userTag = verifiedUid.slice(0, 8);
  try {
    const payload = (body && typeof body === 'object' ? body : {}) as {
      materialContext?: unknown;
      history?: unknown;
      message?: unknown;
    };

    const validation = validateAiEndpointPayload('waste-chat', payload);
    if (!validation.ok) {
      return validation as ServiceResult<{ reply: string }>;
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

    const safeMessage = (payload.message as string).trim().slice(0, 2000);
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

    const response = await withTimeoutAbort(
      timeoutMs,
      (abortSignal, deadlineAtMs) => {
        const chat = ai.chats.create({
          model: getConfiguredModelName(envConfig),
          history: safeHistory,
          config: {
            abortSignal,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction: `You are CLEANWISE AI (Specimen Science Mode), the CLEANWISE Environmental Science & Material Chemistry assistant. Answer follow-up questions accurately, concisely, and with scientific rigor.
Active scanned specimen report: ${contextJson}
Guidelines:
- Reference polymer chemistry, biodegradation pathways, composting C:N balance, anaerobic vs aerobic decomposition, thermodynamics, or lifecycle science accurately.
- Never fabricate local municipal rules, recycling facility names, or unverified statistics.
- When municipal composting or recycling rules vary by jurisdiction, remind the user to verify with their local waste authority.`,
          },
        });
        return withTransientRetry(
          () =>
            chat.sendMessage({
              message: safeMessage,
              config: { abortSignal },
            }),
          {
            signal: abortSignal,
            deadlineAtMs,
            totalTimeoutMs: timeoutMs,
          }
        );
      },
      requestSignal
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
    const formatted = formatGeminiApiError(err, envConfig, 'waste-chat');
    console.error('[CLEANWISE AI] waste-chat error', {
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
  verifiedUid = 'anonymous',
  requestSignal?: AbortSignal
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

    const validation = validateAiEndpointPayload('research-review', payload);
    if (!validation.ok) {
      return validation as ServiceResult<{ review: string }>;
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

    const response = await withTimeoutAbort(
      timeoutMs,
      (abortSignal, deadlineAtMs) =>
        withTransientRetry(
          () =>
            ai.models.generateContent({
              model: getConfiguredModelName(envConfig),
              contents: prompt,
              config: {
                abortSignal,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                systemInstruction:
                  'You are a scientific peer reviewer for environmental waste audits. Be encouraging, rigorous, and strictly stick to the numbers provided without inventing data.',
              },
            }),
          {
            signal: abortSignal,
            deadlineAtMs,
            totalTimeoutMs: timeoutMs,
          }
        ),
      requestSignal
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
    const formatted = formatGeminiApiError(err, envConfig, 'research-review');
    console.error('[CLEANWISE AI] research-review error', {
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

export type WiseAiStreamEvent =
  | { type: 'meta'; depth: WiseAiDepth; model: string }
  | { type: 'delta'; text: string }
  | { type: 'done'; reply: string; depth: WiseAiDepth; generatedAt: string }
  | {
      type: 'error';
      status: number;
      source: ApiErrorSource;
      error: string;
      retryAfterSeconds?: number;
    };

export function formatSseEvent(eventName: string, data: unknown): string {
  return `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
}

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

interface PreparedWiseAiContext {
  ai: GeminiClientLike;
  model: string;
  depth: WiseAiDepth;
  safeMessage: string;
  normalizedTurns: Array<{
    role: 'user' | 'model';
    parts: Array<{ text: string }>;
  }>;
  systemInstruction: string;
  timeoutMs: number;
}

function buildCleanwiseAiSystemInstruction(
  depth: WiseAiDepth,
  safeTitle: string
): string {
  const threadContextLine = safeTitle
    ? `\nCurrent conversation topic: ${safeTitle}`
    : '';

  return `You are CLEANWISE AI, the intelligent environmental science, sustainability, and waste-management companion for CLEANWISE ("Smarter Thinking. Cleaner Living.").${threadContextLine}
${WISE_AI_DEPTH_INSTRUCTIONS[depth]}

Domain Expertise:
1. Waste Science & Material Sorting: polymer classification (#1 PET through #7), organic vs inorganic vs composite fractions, composting carbon-to-nitrogen (C:N) balance, aerobic decomposition vs anaerobic landfill methane (CH4), paper/glass/metal/e-waste recovery, and hazardous household waste handling.
2. Environmental Science & Ecosystems: biogeochemical cycles, climate & greenhouse gases, soil microbiology, water & air pollution, microplastic transport, biodiversity, and circular-economy lifecycle thinking.
3. Wastewater & Sewage Treatment Science: preliminary screening & grit removal, primary sedimentation, secondary biological treatment (activated sludge, aerobic/anaerobic digestion, BOD/COD reduction), tertiary nutrient removal (nitrogen & phosphorus), disinfection, biosolids management, and watershed protection.
4. Environmental Research, Innovation & Practical Action: gravimetric waste audits, experimental hypotheses, sustainable solutions, and community environmental action.
5. Scientific Rigor & Honesty:
   - Clearly distinguish well-established scientific principles from context-dependent estimates or emerging research.
   - Explicitly state uncertainty when outcomes depend on local municipal rules, material additives, temperature, or site measurements.
   - Never fabricate municipal facility addresses, statistics, or citations.
   - Format answers cleanly with concise headings (###), bullet points (- ), **bold** key terms, and code/formula blocks (\`\`\`) only when genuinely helpful.`;
}

function prepareWiseAiExecution(
  body: unknown,
  envConfig?: GeminiRuntimeEnv
): ServiceResult<PreparedWiseAiContext> {
  const payload = (body && typeof body === 'object' ? body : {}) as {
    message?: unknown;
    history?: unknown;
    depth?: unknown;
    conversationTitle?: unknown;
  };

  const validation = validateAiEndpointPayload('wise-ai', payload);
  if (!validation.ok) {
    return validation as ServiceResult<PreparedWiseAiContext>;
  }

  const activeCooldown = getRemainingUpstreamCooldownSeconds();
  if (activeCooldown > 0) {
    return {
      ok: false,
      status: 429,
      source: 'quota',
      retryAfterSeconds: activeCooldown,
      error: `CLEANWISE AI is temporarily unavailable due to API usage limits. Please wait ${activeCooldown} seconds before sending another message.`,
    };
  }

  const depth = normalizeWiseAiDepth(payload.depth);
  const safeMessage = (payload.message as string).trim().slice(0, 4000);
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
  const model = getConfiguredModelName(envConfig);
  const timeoutMs = resolveTimeoutMs(DEFAULT_WISE_AI_TIMEOUT_MS, envConfig);
  const systemInstruction = buildCleanwiseAiSystemInstruction(depth, safeTitle);

  return {
    ok: true,
    status: 200,
    data: {
      ai,
      model,
      depth,
      safeMessage,
      normalizedTurns,
      systemInstruction,
      timeoutMs,
    },
  };
}

function extractGeminiChunkDelta(chunk: unknown): string {
  if (!chunk || typeof chunk !== 'object') return '';
  const rec = chunk as GeminiResponseLike;
  const parts = rec.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts) && parts.length > 0) {
    const joined = parts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text ?? '')
      .join('');
    if (joined) return joined;
  }
  try {
    if (typeof rec.text === 'string') {
      return rec.text;
    }
  } catch {
    // Ignore SDK getter edge cases on empty thought-only chunks
  }
  return '';
}

export async function wiseAiRequest(
  body: unknown,
  envConfig?: GeminiRuntimeEnv,
  verifiedUid = 'anonymous',
  requestSignal?: AbortSignal
): Promise<
  ServiceResult<{
    reply: string;
    depth: WiseAiDepth;
    generatedAt: string;
  }>
> {
  const userTag = verifiedUid.slice(0, 8);
  try {
    const prepared = prepareWiseAiExecution(body, envConfig);
    if (!prepared.ok) {
      return prepared as ServiceResult<{
        reply: string;
        depth: WiseAiDepth;
        generatedAt: string;
      }>;
    }

    const {
      ai,
      model,
      depth,
      safeMessage,
      normalizedTurns,
      systemInstruction,
      timeoutMs,
    } = prepared.data;

    const response = await withTimeoutAbort(
      timeoutMs,
      (abortSignal, deadlineAtMs) => {
        const chat = ai.chats.create({
          model,
          history: normalizedTurns,
          config: {
            abortSignal,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction,
          },
        });
        return withTransientRetry(
          () =>
            chat.sendMessage({
              message: safeMessage,
              config: { abortSignal },
            }),
          {
            signal: abortSignal,
            deadlineAtMs,
            totalTimeoutMs: timeoutMs,
          }
        );
      },
      requestSignal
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
          'CLEANWISE AI returned an empty response. Please rephrase your question and try again.',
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
    const formatted = formatGeminiApiError(err, envConfig, 'wise-ai');
    console.error('[CLEANWISE AI] wise-ai error', {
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

export async function wiseAiStreamRequest(
  body: unknown,
  envConfig?: GeminiRuntimeEnv,
  verifiedUid = 'anonymous',
  requestSignal?: AbortSignal
): Promise<
  | {
      ok: true;
      status: 200;
      depth: WiseAiDepth;
      model: string;
      abort: () => void;
      stream: AsyncGenerator<WiseAiStreamEvent>;
    }
  | {
      ok: false;
      status: number;
      source: ApiErrorSource;
      error: string;
      retryAfterSeconds?: number;
    }
> {
  const userTag = verifiedUid.slice(0, 8);
  const controller = new AbortController();
  let timerId: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  let externallyAborted = false;
  let onExternalAbort: (() => void) | undefined;

  const cleanupControls = () => {
    if (timerId !== undefined) {
      clearTimeout(timerId);
      timerId = undefined;
    }
    if (requestSignal && onExternalAbort) {
      requestSignal.removeEventListener('abort', onExternalAbort);
      onExternalAbort = undefined;
    }
  };

  try {
    const prepared = prepareWiseAiExecution(body, envConfig);
    if (!prepared.ok) {
      cleanupControls();
      return prepared;
    }

    if (requestSignal?.aborted) {
      cleanupControls();
      return {
        ok: false,
        status: 499,
        source: 'validation',
        error: 'The AI request was cancelled.',
      };
    }

    const {
      ai,
      model,
      depth,
      safeMessage,
      normalizedTurns,
      systemInstruction,
      timeoutMs,
    } = prepared.data;

    const deadlineAtMs = Date.now() + timeoutMs;
    timerId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    if (requestSignal) {
      onExternalAbort = () => {
        externallyAborted = true;
        controller.abort();
      };
      requestSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const chat = ai.chats.create({
      model,
      history: normalizedTurns,
      config: {
        abortSignal: controller.signal,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction,
      },
    });

    const streamIterable: AsyncIterable<unknown> | null =
      typeof chat.sendMessageStream === 'function'
        ? await withTransientRetry(
            () =>
              chat.sendMessageStream!({
                message: safeMessage,
                config: { abortSignal: controller.signal },
              }),
            {
              signal: controller.signal,
              deadlineAtMs,
              totalTimeoutMs: timeoutMs,
            }
          )
        : null;

    const fallbackResponsePromise =
      streamIterable === null
        ? withTransientRetry(
            () =>
              chat.sendMessage({
                message: safeMessage,
                config: { abortSignal: controller.signal },
              }),
            {
              signal: controller.signal,
              deadlineAtMs,
              totalTimeoutMs: timeoutMs,
            }
          )
        : null;

    async function* generateEvents(): AsyncGenerator<WiseAiStreamEvent> {
      let accumulated = '';
      try {
        yield { type: 'meta', depth, model };

        if (streamIterable) {
          for await (const chunk of streamIterable) {
            if (timedOut) {
              throw new RequestTimeoutError(timeoutMs);
            }
            if (externallyAborted || controller.signal.aborted) {
              throw new RequestAbortedError();
            }
            const delta = extractGeminiChunkDelta(chunk);
            if (delta) {
              accumulated += delta;
              yield { type: 'delta', text: delta };
            }
          }
        } else if (fallbackResponsePromise) {
          const singleResponse = await fallbackResponsePromise;
          if (timedOut) {
            throw new RequestTimeoutError(timeoutMs);
          }
          if (externallyAborted || controller.signal.aborted) {
            throw new RequestAbortedError();
          }
          const { rawText } = extractGeminiResponseMeta(
            singleResponse as GeminiResponseLike
          );
          if (rawText) {
            accumulated = rawText;
            yield { type: 'delta', text: rawText };
          }
        }

        if (timedOut) {
          throw new RequestTimeoutError(timeoutMs);
        }
        if (externallyAborted || controller.signal.aborted) {
          return;
        }

        const finalReply = accumulated.trim();
        if (!finalReply) {
          yield {
            type: 'error',
            status: 502,
            source: 'parse',
            error:
              'CLEANWISE AI returned an empty response. Please rephrase your question and try again.',
          };
          return;
        }

        yield {
          type: 'done',
          reply: finalReply,
          depth,
          generatedAt: new Date().toISOString(),
        };
      } catch (err) {
        if (externallyAborted || err instanceof RequestAbortedError) {
          return;
        }
        const effectiveErr = timedOut ? new RequestTimeoutError(timeoutMs) : err;
        const formatted = formatGeminiApiError(
          effectiveErr,
          envConfig,
          'wise-ai'
        );
        console.error('[CLEANWISE AI] wise-ai stream error', {
          userTag,
          status: formatted.status,
          source: formatted.source,
          retryAfterSeconds: formatted.retryAfterSeconds,
        });
        yield {
          type: 'error',
          status: formatted.status,
          source: formatted.source,
          error: formatted.message,
          ...(formatted.retryAfterSeconds
            ? { retryAfterSeconds: formatted.retryAfterSeconds }
            : {}),
        };
      } finally {
        cleanupControls();
      }
    }

    return {
      ok: true,
      status: 200,
      depth,
      model,
      abort: () => {
        externallyAborted = true;
        controller.abort();
        cleanupControls();
      },
      stream: generateEvents(),
    };
  } catch (err) {
    cleanupControls();
    const effectiveErr = timedOut
      ? new RequestTimeoutError(
          resolveTimeoutMs(DEFAULT_WISE_AI_TIMEOUT_MS, envConfig)
        )
      : err;
    const formatted = formatGeminiApiError(effectiveErr, envConfig, 'wise-ai');
    console.error('[CLEANWISE AI] wise-ai stream init error', {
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
