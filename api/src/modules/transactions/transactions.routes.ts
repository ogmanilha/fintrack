import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { idParam } from '../../lib/schemas.js';
import {
  createTransactionSchema,
  deleteTransactionQuery,
  listTransactionsQuery,
  updateTransactionSchema,
} from './transactions.schemas.js';
import * as service from './transactions.service.js';

export const transactionRoutes = Router();

transactionRoutes.get('/', validate({ query: listTransactionsQuery }), async (req, res) => {
  res.json(await service.list(req.userId, res.locals.query));
});

transactionRoutes.get('/export', validate({ query: listTransactionsQuery }), async (req, res) => {
  const csv = await service.exportCsv(req.userId, res.locals.query);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="lancamentos.csv"');
  res.send(csv);
});

transactionRoutes.get('/:id', validate({ params: idParam }), async (req, res) => {
  res.json(await service.get(req.userId, res.locals.params.id));
});

transactionRoutes.post('/', validate({ body: createTransactionSchema }), async (req, res) => {
  res.status(201).json(await service.create(req.userId, res.locals.body));
});

transactionRoutes.patch('/:id', validate({ params: idParam, body: updateTransactionSchema }), async (req, res) => {
  res.json(await service.update(req.userId, res.locals.params.id, res.locals.body));
});

transactionRoutes.delete('/:id', validate({ params: idParam, query: deleteTransactionQuery }), async (req, res) => {
  const deleted = await service.remove(req.userId, res.locals.params.id, res.locals.query.scope);
  res.json({ deleted });
});
