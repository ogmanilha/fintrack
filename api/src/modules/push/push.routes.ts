import { Router } from 'express';
import { z } from '../../lib/zod.js';
import { env } from '../../config/env.js';
import { validate } from '../../middlewares/validate.js';
import * as service from './push.service.js';

export const subscriptionSchema = z.object({
  endpoint: z.string().url('Endpoint inválido').max(2000).openapi({ example: 'https://fcm.googleapis.com/fcm/send/abc...' }),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
  userAgent: z.string().max(300).optional(),
});

export const unsubscribeSchema = z.object({ endpoint: z.string().url().max(2000) });

export const pushRoutes = Router();

pushRoutes.get('/public-key', (_req, res) => {
  res.json({ enabled: service.pushEnabled(), publicKey: service.pushEnabled() ? env.VAPID_PUBLIC_KEY : null });
});

pushRoutes.get('/subscriptions', async (req, res) => {
  res.json(await service.listSubscriptions(req.userId));
});

pushRoutes.post('/subscriptions', validate({ body: subscriptionSchema }), async (req, res) => {
  res.status(201).json(await service.subscribe(req.userId, res.locals.body));
});

pushRoutes.delete('/subscriptions', validate({ body: unsubscribeSchema }), async (req, res) => {
  await service.unsubscribe(req.userId, res.locals.body.endpoint);
  res.status(204).end();
});

pushRoutes.post('/test', async (req, res) => {
  res.json(await service.sendTest(req.userId));
});
