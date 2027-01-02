import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createApiRouter } from './server/routes.ts';
import { initializeDatabase, getStorageMode } from './server/db.ts';

async function startServer() {
  await initializeDatabase();
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  // Render terminates TLS at one trusted reverse proxy; use its client IP for rate limits.
  app.set('trust proxy', 1);

  // Allow reasonable payload size for base64 BEP20 payment screenshots & QR uploads (validated strictly server-side)
  app.use(express.json({ limit: '5mb' }));
  app.disable('x-powered-by');

  // Basic security headers compatible with AI Studio preview iframe
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'avenjaunity-api', storage: getStorageMode() });
  });

  // Mount REST API
  app.use('/api', createApiRouter());

  // 404 for unknown API routes
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Turnstile is configured for the canonical Vercel hostname. Keep the
  // Render service as the API origin, but send browser page visits to the
  // canonical frontend so the widget is always rendered on an allowed host.
  app.use((req, res, next) => {
    const hostname = (req.hostname || '').toLowerCase();
    if (
      hostname === 'avenja.onrender.com' &&
      (req.method === 'GET' || req.method === 'HEAD') &&
      !req.path.startsWith('/api/')
    ) {
      return res.redirect(308, `https://avenja.vercel.app${req.originalUrl}`);
    }
    next();
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`AVENJAUNITY server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AVENJAUNITY server:', err);
  process.exit(1);
});
