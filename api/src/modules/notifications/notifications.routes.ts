import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { idParam } from '../../lib/schemas.js';
import * as service from './notifications.service.js';

export const notificationRoutes = Router();

notificationRoutes.get('/', async (req, res) => {
  res.json(await service.list(req.userId));
});

notificationRoutes.post('/read-all', async (req, res) => {
  res.json(await service.markAllRead(req.userId));
});

notificationRoutes.post('/:id/read', validate({ params: idParam }), async (req, res) => {
  await service.markRead(req.userId, res.locals.params.id);
  res.status(204).end();
});
