import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  analyzeWasteImageRequest,
  formatSseEvent,
  isGeminiKeyConfigured,
  researchReviewRequest,
  validateAiEndpointPayload,
  wasteChatRequest,
  wiseAiRequest,
  wiseAiStreamRequest,
} from './src/lib/wasteGeminiService.ts';
import {
  extractBearerToken,
  verifyFirebaseIdToken,
} from './functions/_shared/firebaseAuth.ts';
import { resolveCorsHeaders } from './functions/_shared/http.ts';
import {
  enforceRateLimit,
  getNonPiiUsageSummary,
  getRateLimiterMode,
  type RateLimitedEndpoint,
} from './functions/_shared/rateLimit.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getRequestFullUrl(req: Request): string {
  const host = req.get('host') || `localhost:${PORT}`;
  const protocol = req.protocol || 'http';
  return `${protocol}://${host}${req.originalUrl}`;
}

function applyApiCors(req: Request, res: Response): boolean {
  const cors = resolveCorsHeaders(req.get('origin'), getRequestFullUrl(req));
  for (const [k, v] of Object.entries(cors.headers)) {
    res.setHeader(k, v);
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (!cors.allowed) {
    res.status(403).json({
      error: 'Origin not permitted by CLEANWISE CORS policy.',
      source: 'cors',
    });
    return false;
  }
  return true;
}

function rejectWrongMethod(
  expected: 'GET' | 'POST'
): (req: Request, res: Response) => void {
  return (req: Request, res: Response) => {
    if (!applyApiCors(req, res)) return;
    res.setHeader('Allow', `${expected}, OPTIONS`);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(405).json({
      error: `Method ${req.method.toUpperCase()} not allowed. Expected ${expected}.`,
      source: 'validation',
    });
  };
}

function handleJsonAiEndpoint(
  endpoint: RateLimitedEndpoint,
  handler: (
    body: unknown,
    uid: string,
    signal?: AbortSignal
  ) => Promise<{
    ok: boolean;
    status: number;
    data?: Record<string, unknown>;
    error?: string;
    source?: string;
    retryAfterSeconds?: number;
  }>
) {
  return async (req: Request, res: Response) => {
    if (!applyApiCors(req, res)) return;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    const token = extractBearerToken(req.get('authorization'));
    if (!token) {
      res.status(401).json({
        error:
          'Authentication required. Please sign in with Google to use CLEANWISE AI services.',
        source: 'auth',
      });
      return;
    }

    const authResult = await verifyFirebaseIdToken(token);
    if (!authResult.ok) {
      res.status(authResult.status).json({
        error: authResult.error,
        source: authResult.source,
      });
      return;
    }

    const ct = (req.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (ct !== 'application/json' && !ct.endsWith('+json')) {
      res.status(415).json({
        error: 'Unsupported Content-Type. Expected application/json.',
        source: 'validation',
      });
      return;
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({
        error: 'Request payload must be a valid JSON object.',
        source: 'validation',
      });
      return;
    }

    const bodyRecord = req.body as Record<string, unknown>;
    if (
      'apiKey' in bodyRecord ||
      'geminiApiKey' in bodyRecord ||
      'GEMINI_API_KEY' in bodyRecord
    ) {
      res.status(400).json({
        error:
          'Client-supplied API keys are not accepted. AI credentials are managed strictly on the server.',
        source: 'validation',
      });
      return;
    }

    const payloadValidation = validateAiEndpointPayload(endpoint, req.body);
    if (!payloadValidation.ok) {
      res.status(payloadValidation.status).json({
        error: payloadValidation.error,
        source: payloadValidation.source,
      });
      return;
    }

    const rateDecision = await enforceRateLimit(endpoint, authResult.user.uid);
    for (const [k, v] of Object.entries(rateDecision.headers)) {
      res.setHeader(k, v);
    }

    if (!rateDecision.allowed) {
      res.status(rateDecision.status).json({
        error: rateDecision.error,
        source: rateDecision.source,
        scope: rateDecision.scope,
        retryAfterSeconds: rateDecision.retryAfterSeconds,
      });
      return;
    }

    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableFinished) {
        abortController.abort();
      }
    };
    res.on('close', onClose);

    try {
      const result = await handler(
        req.body,
        authResult.user.uid,
        abortController.signal
      );
      if (abortController.signal.aborted || res.writableEnded) {
        return;
      }
      if (!result.ok) {
        if (result.retryAfterSeconds) {
          res.setHeader('Retry-After', String(result.retryAfterSeconds));
        }
        res.status(result.status).json({
          error: result.error,
          source: result.source,
          ...(result.retryAfterSeconds
            ? { retryAfterSeconds: result.retryAfterSeconds }
            : {}),
        });
        return;
      }

      res.status(200).json(result.data);
    } finally {
      res.off('close', onClose);
    }
  };
}

export async function createWasteWiseApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', express.json({ limit: '6mb' }));

  app.options('/api/*', (req: Request, res: Response) => {
    if (!applyApiCors(req, res)) return;
    res.status(204).end();
  });

  app.get('/api/health', (req: Request, res: Response) => {
    if (!applyApiCors(req, res)) return;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const mode = getRateLimiterMode();
    res.json({
      ok: true,
      service: 'wastewise-api',
      runtime: 'express',
      geminiConfigured: isGeminiKeyConfigured(),
      authVerificationReady: true,
      sharedRateLimitConfigured:
        mode === 'durable-object' || mode === 'kv' || mode === 'memory',
    });
  });
  app.all('/api/health', rejectWrongMethod('GET'));

  app.get('/api/admin/usage', async (req: Request, res: Response) => {
    if (!applyApiCors(req, res)) return;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    const token = extractBearerToken(req.get('authorization'));
    if (!token) {
      res.status(401).json({
        error: 'Authentication required.',
        source: 'auth',
      });
      return;
    }

    const authResult = await verifyFirebaseIdToken(token);
    if (!authResult.ok) {
      res.status(authResult.status).json({
        error: authResult.error,
        source: authResult.source,
      });
      return;
    }

    if (!authResult.user.isAdmin) {
      res.status(403).json({
        error: 'Administrator privileges are required to view usage summaries.',
        source: 'auth',
      });
      return;
    }

    const summary = await getNonPiiUsageSummary();
    res.json({ ok: true, summary });
  });
  app.all('/api/admin/usage', rejectWrongMethod('GET'));

  app.post(
    '/api/analyze-waste',
    handleJsonAiEndpoint('analyze-waste', (body, uid, signal) =>
      analyzeWasteImageRequest(body, undefined, uid, signal)
    )
  );
  app.all('/api/analyze-waste', rejectWrongMethod('POST'));

  app.post(
    '/api/waste-chat',
    handleJsonAiEndpoint('waste-chat', (body, uid, signal) =>
      wasteChatRequest(body, undefined, uid, signal)
    )
  );
  app.all('/api/waste-chat', rejectWrongMethod('POST'));

  app.post(
    '/api/research-review',
    handleJsonAiEndpoint('research-review', (body, uid, signal) =>
      researchReviewRequest(body, undefined, uid, signal)
    )
  );
  app.all('/api/research-review', rejectWrongMethod('POST'));

  app.post('/api/wise-ai', async (req: Request, res: Response) => {
    if (!applyApiCors(req, res)) return;

    const token = extractBearerToken(req.get('authorization'));
    if (!token) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.status(401).json({
        error:
          'Authentication required. Please sign in with Google to use CLEANWISE AI services.',
        source: 'auth',
      });
      return;
    }

    const authResult = await verifyFirebaseIdToken(token);
    if (!authResult.ok) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.status(authResult.status).json({
        error: authResult.error,
        source: authResult.source,
      });
      return;
    }

    const ct = (req.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (ct !== 'application/json' && !ct.endsWith('+json')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.status(415).json({
        error: 'Unsupported Content-Type. Expected application/json.',
        source: 'validation',
      });
      return;
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.status(400).json({
        error: 'Request payload must be a valid JSON object.',
        source: 'validation',
      });
      return;
    }

    const bodyRecord = req.body as Record<string, unknown>;
    if (
      'apiKey' in bodyRecord ||
      'geminiApiKey' in bodyRecord ||
      'GEMINI_API_KEY' in bodyRecord
    ) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.status(400).json({
        error:
          'Client-supplied API keys are not accepted. AI credentials are managed strictly on the server.',
        source: 'validation',
      });
      return;
    }

    const payloadValidation = validateAiEndpointPayload('wise-ai', req.body);
    if (!payloadValidation.ok) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.status(payloadValidation.status).json({
        error: payloadValidation.error,
        source: payloadValidation.source,
      });
      return;
    }

    const rateDecision = await enforceRateLimit('wise-ai', authResult.user.uid);
    for (const [k, v] of Object.entries(rateDecision.headers)) {
      res.setHeader(k, v);
    }

    if (!rateDecision.allowed) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.status(rateDecision.status).json({
        error: rateDecision.error,
        source: rateDecision.source,
        scope: rateDecision.scope,
        retryAfterSeconds: rateDecision.retryAfterSeconds,
      });
      return;
    }

    const wantsStream =
      bodyRecord.stream === true ||
      (req.get('accept') || '').toLowerCase().includes('text/event-stream');

    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableFinished) {
        abortController.abort();
      }
    };
    res.on('close', onClose);

    try {
      if (!wantsStream) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        const result = await wiseAiRequest(
          req.body,
          undefined,
          authResult.user.uid,
          abortController.signal
        );
        if (abortController.signal.aborted || res.writableEnded) {
          return;
        }
        if (!result.ok) {
          if (result.retryAfterSeconds) {
            res.setHeader('Retry-After', String(result.retryAfterSeconds));
          }
          res.status(result.status).json({
            error: result.error,
            source: result.source,
            ...(result.retryAfterSeconds
              ? { retryAfterSeconds: result.retryAfterSeconds }
              : {}),
          });
          return;
        }
        res.status(200).json(result.data);
        return;
      }

      const streamInit = await wiseAiStreamRequest(
        req.body,
        undefined,
        authResult.user.uid,
        abortController.signal
      );

      if (abortController.signal.aborted || res.writableEnded) {
        if (streamInit.ok) streamInit.abort();
        return;
      }

      if (!streamInit.ok) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (streamInit.retryAfterSeconds) {
          res.setHeader('Retry-After', String(streamInit.retryAfterSeconds));
        }
        res.status(streamInit.status).json({
          error: streamInit.error,
          source: streamInit.source,
          ...(streamInit.retryAfterSeconds
            ? { retryAfterSeconds: streamInit.retryAfterSeconds }
            : {}),
        });
        return;
      }

      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      try {
        for await (const event of streamInit.stream) {
          if (abortController.signal.aborted || res.writableEnded) {
            streamInit.abort();
            break;
          }
          res.write(formatSseEvent(event.type, event));
        }
      } finally {
        if (!res.writableEnded) {
          res.end();
        }
      }
    } finally {
      res.off('close', onClose);
    }
  });
  app.all('/api/wise-ai', rejectWrongMethod('POST'));

  // Never let unknown /api/* routes fall through to SPA index.html
  app.use('/api', (req: Request, res: Response) => {
    if (!applyApiCors(req, res)) return;
    res
      .status(404)
      .type('application/json; charset=utf-8')
      .json({
        error: 'Requested CLEANWISE API endpoint not found.',
        source: 'validation',
      });
  });

  // Guarantee JSON error responses for malformed JSON bodies, oversized uploads, or /api errors
  app.use(
    (err: unknown, req: Request, res: Response, next: NextFunction) => {
      if (!req.path.startsWith('/api')) {
        next(err);
        return;
      }
      applyApiCors(req, res);
      const typedErr = err as { type?: string; status?: number; message?: string };
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (typedErr?.type === 'entity.too.large' || typedErr?.status === 413) {
        res.status(413).json({
          error:
            'Uploaded image payload is too large. Please choose a smaller image or allow automatic resizing.',
          source: 'validation',
        });
        return;
      }
      if (
        typedErr instanceof SyntaxError ||
        typedErr?.type === 'entity.parse.failed'
      ) {
        res.status(400).json({
          error: 'Invalid JSON request payload sent to the CLEANWISE API.',
          source: 'validation',
        });
        return;
      }
      console.error('[CLEANWISE Express] Unhandled middleware error', {
        path: req.path,
        status: typedErr?.status ?? 500,
      });
      res
        .status(typedErr?.status && typedErr.status >= 400 ? typedErr.status : 500)
        .json({
          error: 'Unexpected server error.',
          source: 'upstream',
        });
    }
  );

  return app;
}

async function startServer() {
  const app = await createWasteWiseApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
    }
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtmlPath)) {
        res.sendFile(indexHtmlPath);
      } else {
        res.status(503).send('CLEANWISE production bundle not built yet.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CLEANWISE server running at http://localhost:${PORT}`);
  });
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename)
) {
  startServer().catch((err) => {
    console.error('Failed to start CLEANWISE server:', err);
    process.exit(1);
  });
}
