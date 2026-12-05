import { authenticateFirebaseRequest } from '../../_shared/firebaseAuth.ts';
import {
  corsForbiddenResponse,
  corsPreflightResponse,
  jsonResponse,
  methodNotAllowedResponse,
  resolveCorsHeaders,
  type PagesContext,
} from '../../_shared/http.ts';
import { getNonPiiUsageSummary } from '../../_shared/rateLimit.ts';

export function onRequestOptions(context: PagesContext): Response {
  return corsPreflightResponse(context.request, context.env);
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const cors = resolveCorsHeaders(
    context.request.headers.get('origin'),
    context.request.url,
    context.env
  );
  if (!cors.allowed) {
    return corsForbiddenResponse();
  }

  const authResult = await authenticateFirebaseRequest(
    context.request,
    context.env
  );
  if (!authResult.ok) {
    return jsonResponse(
      authResult.status,
      { error: authResult.error, source: authResult.source },
      undefined,
      cors.headers
    );
  }

  if (!authResult.user.isAdmin) {
    return jsonResponse(
      403,
      {
        error: 'Administrator privileges are required to view usage summaries.',
        source: 'auth',
      },
      undefined,
      cors.headers
    );
  }

  const summary = await getNonPiiUsageSummary(context.env);
  return jsonResponse(200, { ok: true, summary }, undefined, cors.headers);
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
