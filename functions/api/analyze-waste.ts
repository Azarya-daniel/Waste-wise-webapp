import { analyzeWasteImageRequest } from '../../src/lib/wasteGeminiService.ts';
import {
  corsPreflightResponse,
  jsonResponse,
  methodNotAllowedResponse,
  parseRequestJsonBody,
  toGeminiRuntimeEnv,
  type PagesContext,
} from '../_shared/http.ts';

export function onRequestOptions(): Response {
  return corsPreflightResponse();
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const parsedBody = await parseRequestJsonBody(context.request);
  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const result = await analyzeWasteImageRequest(
      parsedBody.body,
      toGeminiRuntimeEnv(context.env)
    );
    if (!result.ok) {
      return jsonResponse(result.status, {
        error: result.error,
        source: result.source,
      });
    }
    return jsonResponse(200, result.data);
  } catch (err) {
    console.error('[WasteWise Cloudflare analyze-waste] Unhandled error', {
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return jsonResponse(500, {
      error: 'Unexpected serverless execution error while analyzing specimen.',
      source: 'upstream',
    });
  }
}

export function onRequest(context: PagesContext): Response {
  return methodNotAllowedResponse(context.request.method, 'POST');
}
