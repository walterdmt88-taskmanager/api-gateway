import express, { NextFunction, Request, Response } from 'express';
import morgan from 'morgan';
import { jwtMiddleware } from './jwt';
import { createProxyRouter } from './proxy';

const app = express();

// Parse JSON body
app.use(express.json());

// CORS middleware for frontend-service on port 3000
const corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:3000';
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', corsOrigin);
  res.header('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-user-id, x-user-role');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use(morgan('combined'));

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'api-gateway' });
});

app.use(jwtMiddleware);
app.use(createProxyRouter());

// Must be registered last. Without it Express answers errors with an HTML page that includes
// the stack trace (it only hides it when NODE_ENV=production, which this image does not set).
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);

  console.error('[gateway] Request failed:', err);

  // Body-parser and similar middleware tag client mistakes with a 4xx status; keep those.
  const status = (err as { status?: number })?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return res.status(status).json({ error: 'bad_request' });
  }

  // Everything else reaching here is a proxied call that failed (connection refused, bad body).
  return res.status(502).json({ error: 'upstream_unavailable' });
});

export default app;
