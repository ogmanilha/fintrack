import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { idParam } from '../../lib/schemas.js';
import { createAccountSchema, listAccountsQuery, updateAccountSchema } from './accounts.schemas.js';
import * as service from './accounts.service.js';
import { cardRoutes } from '../cards/cards.routes.js';

export const accountRoutes = Router();

accountRoutes.get('/', validate({ query: listAccountsQuery }), async (req, res) => {
  res.json(await service.list(req.userId, res.locals.query.includeArchived));
});

accountRoutes.get('/:id', validate({ params: idParam }), async (req, res) => {
  res.json(await service.get(req.userId, res.locals.params.id));
});

accountRoutes.post('/', validate({ body: createAccountSchema }), async (req, res) => {
  res.status(201).json(await service.create(req.userId, res.locals.body));
});

accountRoutes.patch('/:id', validate({ params: idParam, body: updateAccountSchema }), async (req, res) => {
  res.json(await service.update(req.userId, res.locals.params.id, res.locals.body));
});

accountRoutes.delete('/:id', validate({ params: idParam }), async (req, res) => {
  await service.remove(req.userId, res.locals.params.id);
  res.status(204).end();
});

// Faturas do cartão de crédito
accountRoutes.use('/:id/statements', cardRoutes);
