import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { commitImportSchema, previewImportSchema } from './imports.schemas.js';
import * as service from './imports.service.js';

export const importRoutes = Router();

importRoutes.post('/preview', validate({ body: previewImportSchema }), async (req, res) => {
  res.json(await service.preview(req.userId, res.locals.body));
});

importRoutes.post('/commit', validate({ body: commitImportSchema }), async (req, res) => {
  res.status(201).json(await service.commit(req.userId, res.locals.body));
});
