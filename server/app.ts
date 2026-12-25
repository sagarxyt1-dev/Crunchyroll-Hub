import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createRateLimiter, strictCorsMiddleware } from './http.ts';
import { isPostgresConfigured, pgLogError } from './pg.ts';

const app = express();
app.set('trust proxy', 1);

// Basic security headers (do NOT set X-Frame-Options so preview iframe functions)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(strictCorsMiddleware);
app.use(express.json({ limit: '6mb' }));
app.use('/api', createRateLimiter('global-api', 180, 60 * 1000));

let initialized = false;
let initPromise: Promise<void> | null = null;
let errorLogger: ((source: string, err: unknown, reqPath?: string, method?: string) => void) | null = null;

async function ensureRoutesMounted(): Promise<void> {
  if (initialized) return;
  if (!initPromise) {
    initPromise = (async () => {
      if (isPostgresConfigured()) {
        const [{ default: pgPublicRouter }, { default: pgUserRouter }, { default: pgAdminRouter }] =
          await Promise.all([
            import('./routes/pgPublic.ts'),
            import('./routes/pgUser.ts'),
            import('./routes/pgAdmin.ts'),
          ]);
        app.use('/api', pgPublicRouter);
        app.use('/api', pgUserRouter);
        app.use('/api/admin', pgAdminRouter);
        errorLogger = (source, err, reqPath, method) => {
          void pgLogError(source, err, reqPath, method);
        };
      } else if (process.env.VERCEL || process.env.VERCEL_ENV) {
        const missingMsg =
          'PostgreSQL database is not configured. Set DATABASE_URL in Vercel Environment Variables and redeploy.';
        app.get('/api/health', (_req, res) => {
          res.status(503).json({ status: 'unconfigured', database: 'missing_database_url', driver: 'none', error: missingMsg });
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
          res.status(503).json({ error: missingMsg, databaseConfigured: false });
        });
      } else {
        const [
          { initDatabase, logError },
          { default: publicRouter },
          { default: authRouter },
          { default: generatorRouter },
          { default: redeemRouter },
          { default: adminRouter },
        ] = await Promise.all([
          import('./db.ts'),
          import('./routes/public.ts'),
          import('./routes/auth.ts'),
          import('./routes/generator.ts'),
          import('./routes/redeem.ts'),
          import('./routes/admin.ts'),
        ]);
        initDatabase();
        app.use('/api', publicRouter);
        app.use('/api', authRouter);
        app.use('/api', generatorRouter);
        app.use('/api', redeemRouter);
        app.use('/api/admin', adminRouter);
        errorLogger = logError;
      }

      // API 404 handler
      app.use('/api', (_req, res) => {
        res.status(404).json({ error: 'API endpoint not found.' });
      });

      // Global error handler
      app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
        if (errorLogger) {
          errorLogger('express', err, req.path, req.method);
        } else {
          console.error('Server error:', err);
        }
        if (!res.headersSent) {
          res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
        }
      });

      initialized = true;
    })();
  }
  return initPromise;
}

// Mount synchronously before serving API requests
const bootReady = ensureRoutesMounted();
app.use('/api', async (_req, _res, next) => {
  try {
    await ensureRoutesMounted();
    next();
  } catch (err) {
    next(err);
  }
});

export { app, bootReady, ensureRoutesMounted };
export default app;
