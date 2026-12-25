import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { initDatabase, logError } from './server/db.ts';
import adminRouter from './server/routes/admin.ts';
import authRouter from './server/routes/auth.ts';
import generatorRouter from './server/routes/generator.ts';
import publicRouter from './server/routes/public.ts';
import redeemRouter from './server/routes/redeem.ts';
import { createRateLimiter } from './server/middleware.ts';

initDatabase();

const app = express();
app.set('trust proxy', 1);

// Basic security headers (do NOT set X-Frame-Options so preview iframe functions)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '6mb' }));
app.use('/api', createRateLimiter('global-api', 180, 60 * 1000));

app.use('/api', publicRouter);
app.use('/api', authRouter);
app.use('/api', generatorRouter);
app.use('/api', redeemRouter);
app.use('/api/admin', adminRouter);

// API 404 handler
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Global error handler
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  logError('express', err, req.path, req.method);
  if (!res.headersSent) {
    res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
  }
});

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Crunchyroll Hub server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
