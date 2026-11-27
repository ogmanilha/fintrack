import { Router, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate } from '../../middlewares/auth.js';
import { changePasswordSchema, loginSchema, registerSchema } from './auth.schemas.js';
import * as service from './auth.service.js';

export const REFRESH_COOKIE = 'ft_refresh';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.AUTH_RATE_LIMIT ?? (env.NODE_ENV === 'test' ? 1000 : 20),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Muitas tentativas. Tente novamente mais tarde.' } },
});

function setRefreshCookie(res: Response, token: string, expires: Date) {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth',
    expires,
  });
}

export const authRoutes = Router();

authRoutes.post('/register', authLimiter, validate({ body: registerSchema }), async (_req, res) => {
  const { refreshToken, refreshExpiresAt, ...result } = await service.register(res.locals.body);
  setRefreshCookie(res, refreshToken, refreshExpiresAt);
  res.status(201).json(result);
});

authRoutes.post('/login', authLimiter, validate({ body: loginSchema }), async (_req, res) => {
  const { refreshToken, refreshExpiresAt, ...result } = await service.login(res.locals.body);
  setRefreshCookie(res, refreshToken, refreshExpiresAt);
  res.json(result);
});

authRoutes.post('/refresh', async (req, res) => {
  const { refreshToken, refreshExpiresAt, ...result } = await service.refresh(req.cookies?.[REFRESH_COOKIE]);
  setRefreshCookie(res, refreshToken, refreshExpiresAt);
  res.json(result);
});

authRoutes.post('/logout', async (req, res) => {
  await service.logout(req.cookies?.[REFRESH_COOKIE]);
  res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
  res.status(204).end();
});

authRoutes.post('/password', authenticate, validate({ body: changePasswordSchema }), async (req, res) => {
  const { currentPassword, newPassword } = res.locals.body;
  await service.changePassword(req.userId, currentPassword, newPassword, req.cookies?.[REFRESH_COOKIE]);
  res.status(204).end();
});
