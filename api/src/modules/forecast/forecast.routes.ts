import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { forecastQuery } from './forecast.schemas.js';
import * as service from './forecast.service.js';

export const forecastRoutes = Router();

forecastRoutes.get('/', validate({ query: forecastQuery }), async (req, res) => {
  res.json(await service.forecast(req.userId, res.locals.query));
});
