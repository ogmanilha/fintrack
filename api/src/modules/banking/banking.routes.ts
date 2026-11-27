import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from '../../lib/zod.js';
import { env } from '../../config/env.js';
import { validate } from '../../middlewares/validate.js';
import { idParam } from '../../lib/schemas.js';
import * as service from './banking.service.js';

export const connectTokenSchema = z.object({
  /** Para renovar o consentimento de uma conexão existente (modo de atualização do widget) */
  /** Conexão existente a reautorizar (modo de atualização do widget) */
  connectionId: z.string().uuid().optional(),
});
export const registerSchema = z.object({ itemId: z.string().min(1).max(100).openapi({ example: 'b9c5f6b8-…' }) });
export const linkAccountSchema = z.object({ accountId: z.string().uuid().nullable() });

export const bankingRoutes = Router();

bankingRoutes.get('/', async (req, res) => {
  res.json(await service.list(req.userId));
});

bankingRoutes.post('/connect-token', validate({ body: connectTokenSchema }), async (req, res) => {
  res.json(await service.connectToken(req.userId, res.locals.body.connectionId));
});

bankingRoutes.post('/', validate({ body: registerSchema }), async (req, res) => {
  res.status(201).json(await service.register(req.userId, res.locals.body.itemId));
});

bankingRoutes.patch('/accounts/:id', validate({ params: idParam, body: linkAccountSchema }), async (req, res) => {
  res.json(await service.linkAccount(req.userId, res.locals.params.id, res.locals.body.accountId));
});

bankingRoutes.post('/:id/sync', validate({ params: idParam }), async (req, res) => {
  res.json(await service.syncForUser(req.userId, res.locals.params.id));
});

bankingRoutes.post('/:id/refresh', validate({ params: idParam }), async (req, res) => {
  res.json(await service.refresh(req.userId, res.locals.params.id));
});

bankingRoutes.delete('/:id', validate({ params: idParam }), async (req, res) => {
  await service.remove(req.userId, res.locals.params.id);
  res.status(204).end();
});

/** Webhook da Pluggy (público). Validado pelo token secreto que só existe na URL registrada na Pluggy. */
export const bankingWebhookRoutes = Router();

function tokenMatches(received: unknown) {
  const expected = env.PLUGGY_WEBHOOK_TOKEN;
  if (!expected || typeof received !== 'string') return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

bankingWebhookRoutes.post('/', async (req, res) => {
  if (!tokenMatches(req.query.token)) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Webhook não autorizado' } });
    return;
  }
  const result = await service.handleWebhook(req.body ?? {});
  res.json({ received: true, ...result });
});
