import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middlewares/validate.js';
import { month } from '../../lib/schemas.js';
import { currentMonth } from '../../lib/dates.js';
import * as service from './dashboard.service.js';

export const dashboardRoutes = Router();

export const monthQuery = z.object({ month: month.default(() => currentMonth()) });

dashboardRoutes.get('/', validate({ query: monthQuery }), async (req, res) => {
  res.json(await service.overview(req.userId, res.locals.query.month));
});

dashboardRoutes.get(
  '/evolution',
  validate({ query: monthQuery.extend({ months: z.coerce.number().int().min(1).max(24).default(12) }) }),
  async (req, res) => {
    res.json(await service.evolution(req.userId, res.locals.query.month, res.locals.query.months));
  },
);

dashboardRoutes.get('/expenses-by-category', validate({ query: monthQuery }), async (req, res) => {
  res.json(await service.expensesByCategory(req.userId, res.locals.query.month));
});
