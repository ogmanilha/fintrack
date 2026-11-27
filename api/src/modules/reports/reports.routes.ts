import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { annualQuery, compareQuery } from './reports.schemas.js';
import * as service from './reports.service.js';

export const reportRoutes = Router();

reportRoutes.get('/annual', validate({ query: annualQuery }), async (req, res) => {
  res.json(await service.annual(req.userId, res.locals.query.year));
});

reportRoutes.get('/compare', validate({ query: compareQuery }), async (req, res) => {
  res.json(await service.compare(req.userId, res.locals.query.a, res.locals.query.b));
});
