import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { idParam } from '../../lib/schemas.js';
import { createRuleSchema, ruleInputSchema, suggestQuery, updateRuleSchema } from './rules.schemas.js';
import * as service from './rules.service.js';

export const ruleRoutes = Router();

ruleRoutes.get('/', async (req, res) => {
  res.json(await service.list(req.userId));
});

ruleRoutes.post('/preview', validate({ body: ruleInputSchema }), async (req, res) => {
  res.json(await service.preview(req.userId, res.locals.body));
});

ruleRoutes.post('/', validate({ body: createRuleSchema }), async (req, res) => {
  res.status(201).json(await service.create(req.userId, res.locals.body));
});

ruleRoutes.patch('/:id', validate({ params: idParam, body: updateRuleSchema }), async (req, res) => {
  res.json(await service.update(req.userId, res.locals.params.id, res.locals.body));
});

ruleRoutes.post('/:id/apply', validate({ params: idParam }), async (req, res) => {
  res.json(await service.apply(req.userId, res.locals.params.id));
});

ruleRoutes.delete('/:id', validate({ params: idParam }), async (req, res) => {
  await service.remove(req.userId, res.locals.params.id);
  res.status(204).end();
});

export const categorizationRoutes = Router();

categorizationRoutes.get('/suggest', validate({ query: suggestQuery }), async (req, res) => {
  res.json(await service.suggest(req.userId, res.locals.query.description, res.locals.query.type));
});
