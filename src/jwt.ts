import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

// The gateway is mounted at the root and registers both /users (nginx and the Ingress strip
// /api before forwarding) and /api/users (direct callers), so the public check must accept both.
function isPublic(req: Request): boolean {
  const path = req.path.replace(/^\/api(?=\/)/, '');
  if (req.method === 'POST' && path === '/users') return true;
  if (req.method === 'POST' && path === '/auth/login') return true;
  // Only registration and login are public. GET /users/:id is internal to user-service
  // (see its CLAUDE.md); it needs a valid token like every other route.
  return false;
}

export function jwtMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (isPublic(req)) {
    next();
    return;
  }

  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'authorization header required' });
    return;
  }

  const token = authHeader.slice(7);
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    res.status(500).json({ error: 'JWT_SECRET not configured' });
    return;
  }

  try {
    const payload = jwt.verify(token, secret) as {
      sub: string;
      role: string;
    };

    req.headers['x-user-id'] = payload.sub;
    req.headers['x-user-role'] = payload.role;
    delete req.headers['authorization'];

    next();
  } catch (err: unknown) {
    const message = err instanceof jwt.TokenExpiredError ? 'Token expired' : 'Invalid token';
    res.status(401).json({ error: message });
  }
}
