import type { GeminiRuntimeEnv } from '../../src/lib/wasteGeminiService.ts';

export interface PagesEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

export interface PagesContext {
  request: Request;
  env: PagesEnv;
}

const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

export function toGeminiRuntimeEnv(env: PagesEnv | undefined): GeminiRuntimeEnv {
  return {
    geminiApiKey:
      typeof env?.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY : undefined,
    geminiModel:
      typeof env?.GEMINI_MODEL === 'string' ? env.GEMINI_MODEL : undefined,
  };
}

export function jsonResponse(
  status: number,
  payload: Record<string, unknown>
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: JSON_HEADERS,
  });
}

export function corsPreflightResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: JSON_HEADERS,
  });
}

export function methodNotAllowedResponse(
  method: string,
  expected: 'GET' | 'POST'
): Response {
  return jsonResponse(405, {
    error: `Method ${method.toUpperCase()} not allowed. Expected ${expected}.`,
    source: 'validation',
  });
}

export async function parseRequestJsonBody(
  request: Request
): Promise<{ ok: true; body: unknown } | { ok: false; response: Response }> {
  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return {
      ok: false,
      response: jsonResponse(400, {
        error: 'Unable to read request body.',
        source: 'validation',
      }),
    };
  }

  if (!rawText || rawText.trim().length === 0) {
    return {
      ok: false,
      response: jsonResponse(400, {
        error: 'Request body is required.',
        source: 'validation',
      }),
    };
  }

  if (rawText.length > 6_000_000) {
    return {
      ok: false,
      response: jsonResponse(413, {
        error:
          'Uploaded image payload exceeds the Cloudflare Pages Function size limit. Please upload a smaller image.',
        source: 'validation',
      }),
    };
  }

  try {
    return { ok: true, body: JSON.parse(rawText) };
  } catch {
    return {
      ok: false,
      response: jsonResponse(400, {
        error: 'Invalid JSON request payload.',
        source: 'validation',
      }),
    };
  }
}
