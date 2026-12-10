import { auth } from './firebase';

export class ApiRequestError extends Error {
  status?: number;
  source?: string;
  retryAfterSeconds?: number;

  constructor(
    message: string,
    options?: {
      status?: number;
      source?: string;
      retryAfterSeconds?: number;
    }
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = options?.status;
    this.source = options?.source;
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }
}

export interface PostApiOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  requireAuth?: boolean;
}

const MIN_SCAN_REQUEST_SPACING_MS = 2000;
const DEFAULT_SCAN_TIMEOUT_MS = 55_000;
const DEFAULT_API_TIMEOUT_MS = 30_000;

const endpointCooldownUntilMs = new Map<string, number>();
let upstreamQuotaCooldownUntilMs = 0;
let lastScanRequestSentAtMs = 0;
const inFlightRequests = new Map<string, Promise<unknown>>();

let testAuthProvider:
  | (() => Promise<{ uid: string; token: string } | null>)
  | null = null;

export function setApiClientAuthProviderForTesting(
  provider: (() => Promise<{ uid: string; token: string } | null>) | null
): void {
  testAuthProvider = provider;
}

export function resetClientApiStateForTesting(): void {
  endpointCooldownUntilMs.clear();
  upstreamQuotaCooldownUntilMs = 0;
  lastScanRequestSentAtMs = 0;
  inFlightRequests.clear();
  testAuthProvider = null;
}

function normalizeEndpointKey(pathOrEndpoint: string): string {
  const trimmed = pathOrEndpoint.trim();
  if (!trimmed) return '/';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return new URL(trimmed).pathname;
    }
  } catch {
    // Fall through to relative path normalization
  }
  const noQuery = trimmed.split('?')[0].split('#')[0];
  if (!noQuery.startsWith('/')) {
    return noQuery.startsWith('api/') ? `/${noQuery}` : `/api/${noQuery}`;
  }
  return noQuery;
}

function resolveApiUrl(path: string): string {
  const configuredBase = (
    (import.meta as { env?: Record<string, string | undefined> }).env
      ?.VITE_API_BASE_URL || ''
  )
    .trim()
    .replace(/\/+$/, '');
  if (!configuredBase) {
    return path;
  }
  return `${configuredBase}${path.startsWith('/') ? path : `/${path}`}`;
}

function parseRetryAfterHeader(headerVal: string | null): number | undefined {
  if (!headerVal) return undefined;
  const trimmed = headerVal.trim();
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.ceil(numeric);
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const diffSec = Math.ceil((dateMs - Date.now()) / 1000);
    return diffSec > 0 ? diffSec : undefined;
  }
  return undefined;
}

function getEndpointCooldownStatus(endpointPath?: string): {
  seconds: number;
  source: 'quota' | 'rate-limit' | null;
} {
  const nowMs = Date.now();
  const upstreamRemaining =
    upstreamQuotaCooldownUntilMs > nowMs
      ? Math.ceil((upstreamQuotaCooldownUntilMs - nowMs) / 1000)
      : 0;

  if (!endpointPath) {
    return upstreamRemaining > 0
      ? { seconds: upstreamRemaining, source: 'quota' }
      : { seconds: 0, source: null };
  }

  const key = normalizeEndpointKey(endpointPath);
  const endpointUntil = endpointCooldownUntilMs.get(key) ?? 0;
  const endpointRemaining =
    endpointUntil > nowMs ? Math.ceil((endpointUntil - nowMs) / 1000) : 0;

  if (upstreamRemaining >= endpointRemaining && upstreamRemaining > 0) {
    return { seconds: upstreamRemaining, source: 'quota' };
  }
  if (endpointRemaining > 0) {
    return { seconds: endpointRemaining, source: 'rate-limit' };
  }
  return { seconds: 0, source: null };
}

export function getRemainingClientQuotaCooldownSeconds(
  endpointPath?: string
): number {
  return getEndpointCooldownStatus(endpointPath).seconds;
}

function createLinkedTimeoutController(
  timeoutMs: number,
  externalSignal?: AbortSignal
): {
  signal: AbortSignal;
  didTimeout: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const timerId = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      globalThis.clearTimeout(timerId);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

async function resolveRequestAuth(
  actionLabel: string,
  requireAuth: boolean
): Promise<{ idToken: string | null; uidScope: string }> {
  let idToken: string | null = null;
  let uidScope = 'anon';

  if (testAuthProvider) {
    const authInfo = await testAuthProvider();
    if (authInfo) {
      idToken = authInfo.token;
      uidScope = authInfo.uid;
    } else if (requireAuth) {
      throw new ApiRequestError(
        `Please sign in with Google to run ${actionLabel}.`,
        { status: 401, source: 'auth' }
      );
    }
  } else {
    const currentUser = auth.currentUser;
    if (currentUser) {
      uidScope = currentUser.uid;
      try {
        idToken = await currentUser.getIdToken();
      } catch {
        throw new ApiRequestError(
          'Your sign-in session could not be verified. Please sign in again.',
          { status: 401, source: 'auth' }
        );
      }
    } else if (requireAuth) {
      throw new ApiRequestError(
        `Please sign in with Google to run ${actionLabel}.`,
        { status: 401, source: 'auth' }
      );
    }
  }

  return { idToken, uidScope };
}

function assertNotInCooldown(endpointKey: string, actionLabel: string): void {
  const cooldownStatus = getEndpointCooldownStatus(endpointKey);
  if (cooldownStatus.seconds > 0) {
    const activeSource = cooldownStatus.source ?? 'rate-limit';
    throw new ApiRequestError(
      activeSource === 'quota'
        ? `AI analysis is temporarily unavailable due to API usage limits. Please wait ${cooldownStatus.seconds} seconds before trying again.`
        : `Request limit reached for ${actionLabel}. Please wait ${cooldownStatus.seconds} seconds before trying again.`,
      {
        status: 429,
        source: activeSource,
        retryAfterSeconds: cooldownStatus.seconds,
      }
    );
  }
}

export function recordEndpointCooldownFromResponse(
  endpointKey: string,
  status: number,
  errorSource: string,
  retryAfterSeconds?: number
): void {
  if (status !== 429) return;
  const cooldownSeconds = retryAfterSeconds ?? 30;
  const cooldownUntil = Date.now() + cooldownSeconds * 1000;
  const prevEndpointUntil = endpointCooldownUntilMs.get(endpointKey) ?? 0;
  if (cooldownUntil > prevEndpointUntil) {
    endpointCooldownUntilMs.set(endpointKey, cooldownUntil);
  }
  if (errorSource === 'quota' && cooldownUntil > upstreamQuotaCooldownUntilMs) {
    upstreamQuotaCooldownUntilMs = cooldownUntil;
  }
}

function buildErrorFromTextResponse(params: {
  path: string;
  url: string;
  actionLabel: string;
  endpointKey: string;
  response: Response;
  rawText: string;
}): never {
  const { path, url, actionLabel, endpointKey, response, rawText } = params;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const headerRetryAfter = parseRetryAfterHeader(
    response.headers.get('Retry-After')
  );
  const trimmed = rawText.trim();

  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html');

  if (looksLikeHtml) {
    console.error(`[CLEANWISE Client] Received HTML instead of JSON from ${url}`, {
      status: response.status,
      contentType,
    });

    if (response.status === 413) {
      throw new ApiRequestError(
        'Upload error (HTTP 413): The image payload exceeded the server size limit. Please select a smaller photograph.',
        { status: 413, source: 'validation' }
      );
    }

    if (response.status === 200 || response.status === 404) {
      throw new ApiRequestError(
        `Routing error (HTTP ${response.status}): The API route "${path}" returned an HTML page instead of the backend function.`,
        { status: response.status, source: 'routing' }
      );
    }

    if (response.status === 502 || response.status === 504) {
      throw new ApiRequestError(
        `Gateway error (HTTP ${response.status}): The serverless backend timed out or failed to respond during ${actionLabel}. Please try again.`,
        { status: response.status, source: 'timeout' }
      );
    }

    throw new ApiRequestError(
      `Server routing error (HTTP ${response.status}): Received HTML instead of expected API response from "${path}".`,
      { status: response.status, source: 'routing' }
    );
  }

  if (!trimmed) {
    throw new ApiRequestError(
      `Backend returned an empty response (HTTP ${response.status}) during ${actionLabel}.`,
      { status: response.status, source: 'upstream' }
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    if (response.status === 413) {
      throw new ApiRequestError(
        'Upload error (HTTP 413): The uploaded payload exceeds the server size limit.',
        { status: 413, source: 'validation' }
      );
    }

    throw new ApiRequestError(
      `Invalid server response (HTTP ${response.status}, Content-Type: ${
        contentType || 'unknown'
      }) during ${actionLabel}. Expected JSON.`,
      { status: response.status, source: 'parse' }
    );
  }

  const errObj =
    parsed && typeof parsed === 'object'
      ? (parsed as {
          error?: unknown;
          message?: unknown;
          source?: unknown;
          retryAfterSeconds?: unknown;
        })
      : null;
  const bodyRetryAfter =
    typeof errObj?.retryAfterSeconds === 'number' &&
    Number.isFinite(errObj.retryAfterSeconds) &&
    errObj.retryAfterSeconds > 0
      ? Math.ceil(errObj.retryAfterSeconds)
      : undefined;
  const retryAfterSeconds = headerRetryAfter ?? bodyRetryAfter;

  const serverMessage =
    typeof errObj?.error === 'string' && errObj.error.trim()
      ? errObj.error.trim()
      : typeof errObj?.message === 'string' && errObj.message.trim()
      ? errObj.message.trim()
      : response.status === 401
      ? 'Authentication required. Please sign in with Google to continue.'
      : response.status === 429
      ? 'AI service is temporarily unavailable due to usage limits. Please wait a moment before trying again.'
      : `Backend error (HTTP ${response.status}) during ${actionLabel}.`;

  const errorSource =
    typeof errObj?.source === 'string'
      ? errObj.source
      : response.status === 429
      ? 'rate-limit'
      : 'backend';

  recordEndpointCooldownFromResponse(
    endpointKey,
    response.status,
    errorSource,
    retryAfterSeconds
  );

  console.error(`[CLEANWISE Client] API error from ${url}`, {
    status: response.status,
    source: errorSource,
    retryAfterSeconds,
  });
  throw new ApiRequestError(serverMessage, {
    status: response.status,
    source: errorSource,
    retryAfterSeconds,
  });
}

export async function postApiJson<T>(
  path: string,
  payload: unknown,
  actionLabel = 'request',
  options?: PostApiOptions
): Promise<T> {
  const requireAuth = options?.requireAuth ?? true;
  const { idToken, uidScope } = await resolveRequestAuth(actionLabel, requireAuth);

  const endpointKey = normalizeEndpointKey(path);
  assertNotInCooldown(endpointKey, actionLabel);

  const url = resolveApiUrl(path);
  const serializedBody = JSON.stringify(payload);
  const dedupeKey = `${uidScope}::${url}::${serializedBody}`;

  const existingInFlight = inFlightRequests.get(dedupeKey);
  if (existingInFlight) {
    return (await existingInFlight) as T;
  }

  const nowMs = Date.now();
  if (endpointKey === '/api/analyze-waste') {
    const elapsedMs = nowMs - lastScanRequestSentAtMs;
    if (elapsedMs >= 0 && elapsedMs < MIN_SCAN_REQUEST_SPACING_MS) {
      const waitSec = Math.max(
        1,
        Math.ceil((MIN_SCAN_REQUEST_SPACING_MS - elapsedMs) / 1000)
      );
      throw new ApiRequestError(
        `Please wait ${waitSec}s between image analysis requests.`,
        {
          status: 429,
          source: 'rate-limit',
          retryAfterSeconds: waitSec,
        }
      );
    }
    lastScanRequestSentAtMs = nowMs;
  }

  const timeoutMs =
    options?.timeoutMs ??
    (endpointKey === '/api/analyze-waste'
      ? DEFAULT_SCAN_TIMEOUT_MS
      : DEFAULT_API_TIMEOUT_MS);

  const executeFetch = async (): Promise<T> => {
    const { signal, didTimeout, cleanup } = createLinkedTimeoutController(
      timeoutMs,
      options?.signal
    );

    let response: Response;
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }

      response = await fetch(url, {
        method: 'POST',
        headers,
        body: serializedBody,
        signal,
      });
    } catch (networkErr) {
      if (endpointKey === '/api/analyze-waste' && lastScanRequestSentAtMs === nowMs) {
        lastScanRequestSentAtMs = 0;
      }
      if (didTimeout()) {
        throw new ApiRequestError(
          `Request timed out during ${actionLabel}. Please try again.`,
          { status: 504, source: 'timeout' }
        );
      }
      if (
        (networkErr instanceof DOMException && networkErr.name === 'AbortError') ||
        (networkErr instanceof Error && networkErr.name === 'AbortError')
      ) {
        throw new ApiRequestError(`Request cancelled during ${actionLabel}.`, {
          status: 499,
          source: 'validation',
        });
      }
      console.error(`[CLEANWISE Client] Network error during ${actionLabel}`, {
        url,
        message:
          networkErr instanceof Error ? networkErr.message : String(networkErr),
      });
      throw new ApiRequestError(
        `Network error: Unable to reach the CLEANWISE backend for ${actionLabel}. Check your internet connection and try again.`
      );
    } finally {
      cleanup();
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const rawText = await response.text();
    const trimmed = rawText.trim();

    if (!response.ok) {
      if (
        endpointKey === '/api/analyze-waste' &&
        response.status !== 429 &&
        lastScanRequestSentAtMs === nowMs
      ) {
        lastScanRequestSentAtMs = 0;
      }
      buildErrorFromTextResponse({
        path,
        url,
        actionLabel,
        endpointKey,
        response,
        rawText,
      });
    }

    const looksLikeHtml =
      contentType.includes('text/html') ||
      trimmed.startsWith('<!doctype') ||
      trimmed.startsWith('<!DOCTYPE') ||
      trimmed.startsWith('<html');
    if (looksLikeHtml || !trimmed) {
      buildErrorFromTextResponse({
        path,
        url,
        actionLabel,
        endpointKey,
        response,
        rawText,
      });
    }

    const isJsonContentType =
      contentType.includes('application/json') ||
      contentType.includes('+json');

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new ApiRequestError(
        `Invalid server response (HTTP ${response.status}, Content-Type: ${
          contentType || 'unknown'
        }) during ${actionLabel}. Expected JSON.`,
        { status: response.status, source: 'parse' }
      );
    }

    if (!isJsonContentType && typeof parsed !== 'object') {
      throw new ApiRequestError(
        `Unexpected response format from backend (${contentType || 'unknown'}).`,
        { status: response.status, source: 'parse' }
      );
    }

    return parsed as T;
  };

  const requestPromise = executeFetch().finally(() => {
    inFlightRequests.delete(dedupeKey);
  });
  inFlightRequests.set(dedupeKey, requestPromise);

  return await requestPromise;
}

export type PostApiSseConnection<T> =
  | {
      kind: 'stream';
      response: Response;
      didTimeout: () => boolean;
      cleanup: () => void;
      endpointKey: string;
    }
  | {
      kind: 'json';
      data: T;
      cleanup: () => void;
    };

export async function postApiSse<T>(
  path: string,
  payload: unknown,
  actionLabel = 'request',
  options?: PostApiOptions
): Promise<PostApiSseConnection<T>> {
  const requireAuth = options?.requireAuth ?? true;
  const { idToken } = await resolveRequestAuth(actionLabel, requireAuth);

  const endpointKey = normalizeEndpointKey(path);
  assertNotInCooldown(endpointKey, actionLabel);

  const url = resolveApiUrl(path);
  const timeoutMs = options?.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
  const { signal, didTimeout, cleanup } = createLinkedTimeoutController(
    timeoutMs,
    options?.signal
  );

  let response: Response;
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
    };
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }

    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal,
    });
  } catch (networkErr) {
    cleanup();
    if (didTimeout()) {
      throw new ApiRequestError(
        `Request timed out during ${actionLabel}. Please try again.`,
        { status: 504, source: 'timeout' }
      );
    }
    if (
      (networkErr instanceof DOMException && networkErr.name === 'AbortError') ||
      (networkErr instanceof Error && networkErr.name === 'AbortError')
    ) {
      throw new ApiRequestError(`Request cancelled during ${actionLabel}.`, {
        status: 499,
        source: 'validation',
      });
    }
    console.error(`[CLEANWISE Client] Network error during ${actionLabel}`, {
      url,
      message:
        networkErr instanceof Error ? networkErr.message : String(networkErr),
    });
    throw new ApiRequestError(
      `Network error: Unable to reach the CLEANWISE backend for ${actionLabel}. Check your internet connection and try again.`
    );
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();

  if (!response.ok) {
    const rawText = await response.text().catch(() => '');
    cleanup();
    buildErrorFromTextResponse({
      path,
      url,
      actionLabel,
      endpointKey,
      response,
      rawText,
    });
  }

  if (contentType.includes('text/event-stream') && response.body) {
    return {
      kind: 'stream',
      response,
      didTimeout,
      cleanup,
      endpointKey,
    };
  }

  const rawText = await response.text().catch(() => '');
  cleanup();

  const looksLikeHtml =
    contentType.includes('text/html') ||
    rawText.trim().startsWith('<!doctype') ||
    rawText.trim().startsWith('<!DOCTYPE') ||
    rawText.trim().startsWith('<html');

  if (looksLikeHtml || !rawText.trim()) {
    buildErrorFromTextResponse({
      path,
      url,
      actionLabel,
      endpointKey,
      response,
      rawText,
    });
  }

  try {
    const parsed = JSON.parse(rawText) as T;
    return { kind: 'json', data: parsed, cleanup: () => {} };
  } catch {
    throw new ApiRequestError(
      `Invalid server response (HTTP ${response.status}) during ${actionLabel}.`,
      { status: response.status, source: 'parse' }
    );
  }
}
