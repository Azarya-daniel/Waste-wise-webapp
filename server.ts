import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  analyzeWasteImageRequest,
  getConfiguredModelName,
  isGeminiKeyConfigured,
  researchReviewRequest,
  wasteChatRequest,
} from './src/lib/wasteGeminiService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.json({
      ok: true,
      service: 'wastewise-api',
      runtime: 'express',
      geminiConfigured: isGeminiKeyConfigured(),
      model: getConfiguredModelName(),
    });
  });

  app.post('/api/analyze-waste', async (req: Request, res: Response) => {
    const result = await analyzeWasteImageRequest(req.body);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        source: result.source,
      });
      return;
    }
    res.status(200).json(result.data);
  });

  app.post('/api/waste-chat', async (req: Request, res: Response) => {
    const result = await wasteChatRequest(req.body);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        source: result.source,
      });
      return;
    }
    res.status(200).json(result.data);
  });

  app.post('/api/research-review', async (req: Request, res: Response) => {
    const result = await researchReviewRequest(req.body);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        source: result.source,
      });
      return;
    }
    res.status(200).json(result.data);
  });

  // Never let unknown /api/* routes fall through to SPA index.html
  app.use('/api', (_req: Request, res: Response) => {
    res
      .status(404)
      .type('application/json; charset=utf-8')
      .json({
        error: 'Requested WasteWise API endpoint not found.',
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
          error: 'Invalid JSON request payload sent to the WasteWise API.',
          source: 'validation',
        });
        return;
      }
      console.error('[WasteWise Express] Unhandled middleware error', {
        path: req.path,
        status: typedErr?.status ?? 500,
        message: typedErr?.message ?? 'Unknown error',
      });
      res
        .status(typedErr?.status && typedErr.status >= 400 ? typedErr.status : 500)
        .json({
          error: typedErr?.message || 'Unexpected server error.',
          source: 'upstream',
        });
    }
  );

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
        res.status(503).send('WasteWise production bundle not built yet.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WasteWise server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start WasteWise server:', err);
  process.exit(1);
});
