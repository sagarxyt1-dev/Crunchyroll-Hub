import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { initDatabase, logError } from './db.ts';
import adminRouter from './routes/admin.ts';
import authRouter from './routes/auth.ts';
import generatorRouter from './routes/generator.ts';
import publicRouter from './routes/public.ts';
import redeemRouter from './routes/redeem.ts';
import { createRateLimiter } from './middleware.ts';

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

export { app };
export default app;
