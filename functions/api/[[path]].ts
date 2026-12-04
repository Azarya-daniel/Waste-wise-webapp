import { corsPreflightResponse, jsonResponse } from '../_shared/http.ts';

export function onRequestOptions(): Response {
  return corsPreflightResponse();
}

export function onRequest(): Response {
  return jsonResponse(404, {
    error: 'Requested WasteWise API endpoint not found.',
    source: 'validation',
  });
}
