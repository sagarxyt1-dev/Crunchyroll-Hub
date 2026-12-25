import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createRateLimiter, strictCorsMiddleware } from './http.ts';
import { isPostgresConfigured, pgLogError } from './pg.ts';
import pgAdminRouter from './routes/pgAdmin.ts';
import pgPublicRouter from './routes/pgPublic.ts';
import pgUserRouter from './routes/pgUser.ts';

const app = express();
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(strictCorsMiddleware);
app.use(express.json({ limit: '6mb' }));
app.use('/api', createRateLimiter('global-api', 180, 60 * 1000));

if (isPostgresConfigured()) {
  app.use('/api', pgPublicRouter);
  app.use('/api', pgUserRouter);
  app.use('/api/admin', pgAdminRouter);
} else {
  const missingMsg =
    'PostgreSQL database is not configured. Set DATABASE_URL (Neon or Supabase PostgreSQL) in your Vercel Environment Variables and redeploy.';

  app.get('/api/health', (_req, res) => {
    res.status(503).json({
      status: 'unconfigured',
      database: 'missing_database_url',
      driver: 'none',
      error: missingMsg,
    });
  });

  app.get('/api/admin/auth/status', (_req, res) => {
    res.status(503).json({
      needsSetup: false,
      envPasscodeConfigured: false,
      hasAdmins: false,
      databaseDriver: 'none',
      databaseConfigured: false,
      error: missingMsg,
    });
  });

  app.use('/api', (_req, res) => {
    res.status(503).json({
      error: missingMsg,
      databaseConfigured: false,
    });
  });
}

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (isPostgresConfigured()) {
    void pgLogError('vercel_express', err, req.path, req.method);
  } else {
    console.error('Server error:', err);
  }
  if (!res.headersSent) {
    res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
  }
});

export { app };
export default app;
