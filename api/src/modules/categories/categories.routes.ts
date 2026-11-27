import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { idParam } from '../../lib/schemas.js';
import { createCategorySchema, listCategoriesQuery, updateCategorySchema } from './categories.schemas.js';
import * as service from './categories.service.js';

export const categoryRoutes = Router();

categoryRoutes.get('/', validate({ query: listCategoriesQuery }), async (req, res) => {
  res.json(await service.list(req.userId, res.locals.query.type));
});

categoryRoutes.post('/', validate({ body: createCategorySchema }), async (req, res) => {
  res.status(201).json(await service.create(req.userId, res.locals.body));
});

categoryRoutes.patch('/:id', validate({ params: idParam, body: updateCategorySchema }), async (req, res) => {
  res.json(await service.update(req.userId, res.locals.params.id, res.locals.body));
});

categoryRoutes.delete('/:id', validate({ params: idParam }), async (req, res) => {
  await service.remove(req.userId, res.locals.params.id);
  res.status(204).end();
});
