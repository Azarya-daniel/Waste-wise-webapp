import {
  corsForbiddenResponse,
  corsPreflightResponse,
  jsonResponse,
  resolveCorsHeaders,
  type PagesContext,
} from '../_shared/http.ts';

export function onRequestOptions(context: PagesContext): Response {
  return corsPreflightResponse(context.request, context.env);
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
  return jsonResponse(
    404,
    {
      error: 'Requested WasteWise API endpoint not found.',
      source: 'validation',
    },
    undefined,
    cors.headers
  );
}
