import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';

type Schemas = { body?: ZodTypeAny; query?: ZodTypeAny; params?: ZodTypeAny };

/**
 * Valida body/query/params com Zod. Os valores já convertidos ficam em
 * `res.locals.body`, `res.locals.query` e `res.locals.params`
 * (no Express 5 `req.query` é somente leitura).
 */
export const validate =
  (schemas: Schemas): RequestHandler =>
  (req, res, next) => {
    try {
      if (schemas.body) res.locals.body = schemas.body.parse(req.body ?? {});
      if (schemas.query) res.locals.query = schemas.query.parse(req.query ?? {});
      if (schemas.params) res.locals.params = schemas.params.parse(req.params ?? {});
      next();
    } catch (err) {
      next(err);
    }
  };
