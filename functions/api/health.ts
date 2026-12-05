import { isGeminiKeyConfigured } from '../../src/lib/wasteGeminiService.ts';
import {
  corsForbiddenResponse,
  corsPreflightResponse,
  jsonResponse,
  methodNotAllowedResponse,
  resolveCorsHeaders,
  toGeminiRuntimeEnv,
  type PagesContext,
} from '../_shared/http.ts';
import { getRateLimiterMode } from '../_shared/rateLimit.ts';

export function onRequestOptions(context: PagesContext): Response {
  return corsPreflightResponse(context.request, context.env);
}

export function onRequestGet(context: PagesContext): Response {
  const cors = resolveCorsHeaders(
    context.request.headers.get('origin'),
    context.request.url,
    context.env
  );
  if (!cors.allowed) {
    return corsForbiddenResponse();
  }

  const envConfig = toGeminiRuntimeEnv(context.env);
  const rateLimitMode = getRateLimiterMode(context.env);

  return jsonResponse(
    200,
    {
      ok: true,
      service: 'wastewise-api',
      runtime: 'cloudflare-pages-functions',
      geminiConfigured: isGeminiKeyConfigured(envConfig),
      authVerificationReady: true,
      sharedRateLimitConfigured:
        rateLimitMode === 'durable-object' || rateLimitMode === 'kv',
    },
    undefined,
    cors.headers
  );
}

export function onRequest(context: PagesContext): Response {
  const cors = resolveCorsHeaders(
    context.request.headers.get('origin'),
    context.request.url,
    context.env
  );
  if (!cors.allowed) {
    return corsForbiddenResponse();
  }
  return methodNotAllowedResponse(context.request.method, 'GET', cors.headers);
}
