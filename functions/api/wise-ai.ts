import {
  formatSseEvent,
  wiseAiRequest,
  wiseAiStreamRequest,
} from '../../src/lib/wasteGeminiService.ts';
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
  const guard = await authorizeAndRateLimitAiPost(context, 'wise-ai');
  if (!guard.ok) {
    return guard.response;
  }

  const wantsStream =
    (guard.body as { stream?: unknown })?.stream === true ||
    (context.request.headers.get('accept') || '')
      .toLowerCase()
      .includes('text/event-stream');

  try {
    if (wantsStream) {
      const streamInit = await wiseAiStreamRequest(
        guard.body,
        toGeminiRuntimeEnv(context.env),
        guard.user.uid,
        context.request.signal
      );

      if (!streamInit.ok) {
        return jsonResponse(
          streamInit.status,
          {
            error: streamInit.error,
            source: streamInit.source,
            ...(streamInit.retryAfterSeconds
              ? { retryAfterSeconds: streamInit.retryAfterSeconds }
              : {}),
          },
          streamInit.retryAfterSeconds
            ? {
                ...guard.responseHeaders,
                'Retry-After': String(streamInit.retryAfterSeconds),
              }
            : guard.responseHeaders
        );
      }

      const encoder = new TextEncoder();
      const readable = new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            for await (const event of streamInit.stream) {
              controller.enqueue(
                encoder.encode(formatSseEvent(event.type, event))
              );
            }
          } catch (streamErr) {
            console.error('[CLEANWISE Cloudflare wise-ai] Stream error', {
              message:
                streamErr instanceof Error ? streamErr.message : 'Unknown error',
            });
            controller.enqueue(
              encoder.encode(
                formatSseEvent('error', {
                  type: 'error',
                  status: 500,
                  source: 'upstream',
                  error: 'Streaming response interrupted unexpectedly.',
                })
              )
            );
          } finally {
            controller.close();
          }
        },
        cancel() {
          streamInit.abort();
        },
      });

      return new Response(readable, {
        status: 200,
        headers: {
          ...guard.responseHeaders,
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, no-transform',
          'X-Accel-Buffering': 'no',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
        },
      });
    }

    const result = await wiseAiRequest(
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
    console.error('[CLEANWISE Cloudflare wise-ai] Unhandled error', {
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return jsonResponse(
      500,
      {
        error: 'Unexpected serverless execution error while running CLEANWISE AI.',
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
