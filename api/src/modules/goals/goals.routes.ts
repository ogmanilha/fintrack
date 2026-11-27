import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { idParam } from '../../lib/schemas.js';
import { contributeSchema, createGoalSchema, updateGoalSchema } from './goals.schemas.js';
import * as service from './goals.service.js';

export const goalRoutes = Router();

goalRoutes.get('/', async (req, res) => {
  res.json(await service.list(req.userId));
});

goalRoutes.post('/', validate({ body: createGoalSchema }), async (req, res) => {
  res.status(201).json(await service.create(req.userId, res.locals.body));
});

goalRoutes.patch('/:id', validate({ params: idParam, body: updateGoalSchema }), async (req, res) => {
  res.json(await service.update(req.userId, res.locals.params.id, res.locals.body));
});

goalRoutes.post('/:id/contribute', validate({ params: idParam, body: contributeSchema }), async (req, res) => {
  res.json(await service.contribute(req.userId, res.locals.params.id, res.locals.body.amount));
});

goalRoutes.delete('/:id', validate({ params: idParam }), async (req, res) => {
  await service.remove(req.userId, res.locals.params.id);
  res.status(204).end();
});
