import {
  getConfiguredModelName,
  isGeminiKeyConfigured,
} from '../../src/lib/wasteGeminiService.ts';
import {
  corsPreflightResponse,
  jsonResponse,
  methodNotAllowedResponse,
  toGeminiRuntimeEnv,
  type PagesContext,
} from '../_shared/http.ts';

export function onRequestOptions(): Response {
  return corsPreflightResponse();
}

export function onRequestGet(context: PagesContext): Response {
  const envConfig = toGeminiRuntimeEnv(context.env);
  return jsonResponse(200, {
    ok: true,
    service: 'wastewise-api',
    runtime: 'cloudflare-pages-functions',
    geminiConfigured: isGeminiKeyConfigured(envConfig),
    model: getConfiguredModelName(envConfig),
  });
}

export function onRequest(context: PagesContext): Response {
  return methodNotAllowedResponse(context.request.method, 'GET');
}
