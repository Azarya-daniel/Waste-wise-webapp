import { analyzeWasteImageRequest } from '../../src/lib/wasteGeminiService.ts';
import {
  authorizeAndRateLimitAiPost,
  corsForbiddenResponse,
  corsPreflightResponse,
  jsonResponse,
  methodNotAllowedResponse,
  resolveCorsHeaders,
  toGeminiRuntimeEnv,
  type PagesContext,
} from '../_shared/http.ts';

export function onRequestOptions(context: PagesContext): Response {
  return corsPreflightResponse(context.request, context.env);
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const guard = await authorizeAndRateLimitAiPost(context, 'analyze-waste');
  if (!guard.ok) {
    return guard.response;
  }

  try {
    const result = await analyzeWasteImageRequest(
      guard.body,
      toGeminiRuntimeEnv(context.env),
      guard.user.uid,
      context.request.signal
    );
    if (!result.ok) {
      return jsonResponse(
        result.status,
        {
          error: result.error,
          source: result.source,
          ...(result.retryAfterSeconds
            ? { retryAfterSeconds: result.retryAfterSeconds }
            : {}),
        },
        result.retryAfterSeconds
          ? {
              ...guard.responseHeaders,
              'Retry-After': String(result.retryAfterSeconds),
            }
          : guard.responseHeaders
      );
    }
    return jsonResponse(200, result.data, guard.responseHeaders);
  } catch (err) {
    console.error('[WasteWise Cloudflare analyze-waste] Unhandled error', {
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return jsonResponse(
      500,
      {
        error: 'Unexpected serverless execution error while analyzing specimen.',
        source: 'upstream',
      },
      guard.responseHeaders
    );
  }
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
  return methodNotAllowedResponse(context.request.method, 'POST', cors.headers);
}
