import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { idParam } from '../../lib/schemas.js';
import { copyBudgetsSchema, listBudgetsQuery, updateBudgetSchema, upsertBudgetSchema } from './budgets.schemas.js';
import * as service from './budgets.service.js';

export const budgetRoutes = Router();

budgetRoutes.get('/', validate({ query: listBudgetsQuery }), async (req, res) => {
  res.json(await service.list(req.userId, res.locals.query.month));
});

budgetRoutes.post('/', validate({ body: upsertBudgetSchema }), async (req, res) => {
  res.status(201).json(await service.upsert(req.userId, res.locals.body));
});

budgetRoutes.post('/copy', validate({ body: copyBudgetsSchema }), async (req, res) => {
  res.json(await service.copy(req.userId, res.locals.body.from, res.locals.body.to));
});

budgetRoutes.patch('/:id', validate({ params: idParam, body: updateBudgetSchema }), async (req, res) => {
  res.json(await service.update(req.userId, res.locals.params.id, res.locals.body.amount));
});

budgetRoutes.delete('/:id', validate({ params: idParam }), async (req, res) => {
  await service.remove(req.userId, res.locals.params.id);
  res.status(204).end();
});
