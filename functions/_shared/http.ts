import {
  validateAiEndpointPayload,
  type GeminiRuntimeEnv,
} from '../../src/lib/wasteGeminiService.ts';
import {
  authenticateFirebaseRequest,
  type FirebaseAuthEnv,
  type VerifiedFirebaseUser,
} from './firebaseAuth.ts';
import {
  enforceRateLimit,
  type RateLimitEnv,
  type RateLimitedEndpoint,
} from './rateLimit.ts';

export interface PagesEnv extends FirebaseAuthEnv, RateLimitEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_TIMEOUT_MS?: string;
  ALLOWED_ORIGINS?: string;
  APP_URL?: string;
  ALLOW_LOCALHOST_CORS?: string;
}

export interface PagesContext {
  request: Request;
  env: PagesEnv;
}

const BASE_SECURITY_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

const LOCAL_DEV_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:8788',
  'http://127.0.0.1:8788',
];

function readEnvVal(env: PagesEnv | undefined, key: keyof PagesEnv): string {
  const fromBinding = env && typeof env[key] === 'string' ? (env[key] as string).trim() : '';
  if (fromBinding) return fromBinding;
  if (typeof process !== 'undefined' && process.env) {
    const fromProc = process.env[key];
    return typeof fromProc === 'string' ? fromProc.trim() : '';
  }
  return '';
}

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'MY_APP_URL') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function isLocalhostUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export function buildAllowedOrigins(requestUrl: string, env?: PagesEnv): Set<string> {
  const allowed = new Set<string>();

  const requestOrigin = normalizeOrigin(requestUrl);
  if (requestOrigin) {
    allowed.add(requestOrigin);
  }

  const cfPagesUrl = normalizeOrigin(readEnvVal(env, 'CF_PAGES_URL'));
  if (cfPagesUrl) {
    allowed.add(cfPagesUrl);
  }

  const appUrl = normalizeOrigin(readEnvVal(env, 'APP_URL'));
  if (appUrl) {
    allowed.add(appUrl);
  }

  const configuredOrigins = readEnvVal(env, 'ALLOWED_ORIGINS');
  if (configuredOrigins) {
    for (const candidate of configuredOrigins.split(',')) {
      const normalized = normalizeOrigin(candidate);
      if (normalized) {
        allowed.add(normalized);
      }
    }
  }

  const nodeEnv = readEnvVal(env, 'NODE_ENV');
  const allowLocalCors =
    readEnvVal(env, 'ALLOW_LOCALHOST_CORS').toLowerCase() === 'true' ||
    isLocalhostUrl(requestUrl) ||
    (nodeEnv !== 'production' && !readEnvVal(env, 'CF_PAGES'));

  if (allowLocalCors) {
    for (const devOrigin of LOCAL_DEV_ORIGINS) {
      allowed.add(devOrigin);
    }
  }

  return allowed;
}

export interface CorsResolution {
  allowed: boolean;
  headers: Record<string, string>;
}

export function resolveCorsHeaders(
  originHeader: string | null | undefined,
  requestUrl: string,
  env?: PagesEnv
): CorsResolution {
  if (!originHeader || originHeader.trim() === '') {
    // Non-CORS same-origin or server-to-server call without Origin header
    return {
      allowed: true,
      headers: { Vary: 'Origin' },
    };
  }

  const normalizedOrigin = normalizeOrigin(originHeader);
  if (!normalizedOrigin) {
    return { allowed: false, headers: { Vary: 'Origin' } };
  }

  const allowlist = buildAllowedOrigins(requestUrl, env);
  if (!allowlist.has(normalizedOrigin)) {
    return { allowed: false, headers: { Vary: 'Origin' } };
  }

  return {
    allowed: true,
    headers: {
      'Access-Control-Allow-Origin': normalizedOrigin,
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Expose-Headers':
        'Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    },
  };
}

export function toGeminiRuntimeEnv(env: PagesEnv | undefined): GeminiRuntimeEnv {
  return {
    geminiApiKey:
      typeof env?.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY : undefined,
    geminiModel:
      typeof env?.GEMINI_MODEL === 'string' ? env.GEMINI_MODEL : undefined,
    geminiTimeoutMs:
      typeof env?.GEMINI_TIMEOUT_MS === 'string'
        ? env.GEMINI_TIMEOUT_MS
        : undefined,
  };
}

export function jsonResponse(
  status: number,
  payload: Record<string, unknown>,
  extraHeaders?: Record<string, string>,
  corsHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...BASE_SECURITY_HEADERS,
      ...(corsHeaders ?? {}),
      ...(extraHeaders ?? {}),
    },
  });
}

export function corsForbiddenResponse(): Response {
  return jsonResponse(403, {
    error: 'Origin not permitted by CLEANWISE CORS policy.',
    source: 'cors',
  });
}

export function corsPreflightResponse(
  request?: Request,
  env?: PagesEnv
): Response {
  if (!request) {
    return new Response(null, {
      status: 204,
      headers: { Vary: 'Origin' },
    });
  }
  const cors = resolveCorsHeaders(
    request.headers.get('origin'),
    request.url,
    env
  );
  if (!cors.allowed) {
    return corsForbiddenResponse();
  }
  return new Response(null, {
    status: 204,
    headers: {
      ...cors.headers,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function methodNotAllowedResponse(
  method: string,
  expected: 'GET' | 'POST',
  corsHeaders?: Record<string, string>
): Response {
  return jsonResponse(
    405,
    {
      error: `Method ${method.toUpperCase()} not allowed. Expected ${expected}.`,
      source: 'validation',
    },
    { Allow: `${expected}, OPTIONS` },
    corsHeaders
  );
}

export function validateJsonContentType(
  request: Request,
  corsHeaders?: Record<string, string>
): Response | null {
  const contentType = (request.headers.get('content-type') || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (contentType !== 'application/json' && !contentType.endsWith('+json')) {
    return jsonResponse(
      415,
      {
        error: 'Unsupported Content-Type. Expected application/json.',
        source: 'validation',
      },
      undefined,
      corsHeaders
    );
  }
  return null;
}

export async function parseRequestJsonBody(
  request: Request,
  corsHeaders?: Record<string, string>
): Promise<{ ok: true; body: unknown } | { ok: false; response: Response }> {
  const ctError = validateJsonContentType(request, corsHeaders);
  if (ctError) {
    return { ok: false, response: ctError };
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        400,
        {
          error: 'Unable to read request body.',
          source: 'validation',
        },
        undefined,
        corsHeaders
      ),
    };
  }

  if (!rawText || rawText.trim().length === 0) {
    return {
      ok: false,
      response: jsonResponse(
        400,
        {
          error: 'Request body is required.',
          source: 'validation',
        },
        undefined,
        corsHeaders
      ),
    };
  }

  if (rawText.length > 6_000_000) {
    return {
      ok: false,
      response: jsonResponse(
        413,
        {
          error:
            'Uploaded image payload exceeds the Cloudflare Pages Function size limit. Please upload a smaller image.',
          source: 'validation',
        },
        undefined,
        corsHeaders
      ),
    };
  }

  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        response: jsonResponse(
          400,
          {
            error: 'Request payload must be a valid JSON object.',
            source: 'validation',
          },
          undefined,
          corsHeaders
        ),
      };
    }

    const record = parsed as Record<string, unknown>;
    if (
      'apiKey' in record ||
      'geminiApiKey' in record ||
      'GEMINI_API_KEY' in record
    ) {
      return {
        ok: false,
        response: jsonResponse(
          400,
          {
            error:
              'Client-supplied API keys are not accepted. AI credentials are managed strictly on the server.',
            source: 'validation',
          },
          undefined,
          corsHeaders
        ),
      };
    }

    return { ok: true, body: parsed };
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        400,
        {
          error: 'Invalid JSON request payload.',
          source: 'validation',
        },
        undefined,
        corsHeaders
      ),
    };
  }
}

export async function authorizeAndRateLimitAiPost(
  context: PagesContext,
  endpoint: RateLimitedEndpoint
): Promise<
  | {
      ok: true;
      user: VerifiedFirebaseUser;
      body: unknown;
      responseHeaders: Record<string, string>;
    }
  | {
      ok: false;
      response: Response;
    }
> {
  const cors = resolveCorsHeaders(
    context.request.headers.get('origin'),
    context.request.url,
    context.env
  );
  if (!cors.allowed) {
    return { ok: false, response: corsForbiddenResponse() };
  }

  const authResult = await authenticateFirebaseRequest(
    context.request,
    context.env
  );
  if (!authResult.ok) {
    return {
      ok: false,
      response: jsonResponse(
        authResult.status,
        {
          error: authResult.error,
          source: authResult.source,
        },
        undefined,
        cors.headers
      ),
    };
  }

  const parsedBody = await parseRequestJsonBody(context.request, cors.headers);
  if (!parsedBody.ok) {
    return { ok: false, response: parsedBody.response };
  }

  const payloadValidation = validateAiEndpointPayload(
    endpoint,
    parsedBody.body
  );
  if (!payloadValidation.ok) {
    return {
      ok: false,
      response: jsonResponse(
        payloadValidation.status,
        {
          error: payloadValidation.error,
          source: payloadValidation.source,
        },
        undefined,
        cors.headers
      ),
    };
  }

  const rateResult = await enforceRateLimit(
    endpoint,
    authResult.user.uid,
    context.env
  );
  if (!rateResult.allowed) {
    return {
      ok: false,
      response: jsonResponse(
        rateResult.status,
        {
          error: rateResult.error,
          source: rateResult.source,
          scope: rateResult.scope,
          retryAfterSeconds: rateResult.retryAfterSeconds,
        },
        rateResult.headers,
        cors.headers
      ),
    };
  }

  return {
    ok: true,
    user: authResult.user,
    body: parsedBody.body,
    responseHeaders: {
      ...cors.headers,
      ...rateResult.headers,
    },
  };
}
