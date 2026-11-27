import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { idParam } from '../../lib/schemas.js';
import { listStatementsQuery, payStatementSchema, statementParams } from './cards.schemas.js';
import * as service from './cards.service.js';

/** Montado em /accounts/:id/statements */
export const cardRoutes = Router({ mergeParams: true });

cardRoutes.get('/', validate({ params: idParam, query: listStatementsQuery }), async (req, res) => {
  res.json(await service.list(req.userId, res.locals.params.id, res.locals.query));
});

cardRoutes.get('/:month', validate({ params: statementParams }), async (req, res) => {
  res.json(await service.detail(req.userId, res.locals.params.id, res.locals.params.month));
});

cardRoutes.post('/:month/pay', validate({ params: statementParams, body: payStatementSchema }), async (req, res) => {
  res.status(201).json(await service.pay(req.userId, res.locals.params.id, res.locals.params.month, res.locals.body));
});
