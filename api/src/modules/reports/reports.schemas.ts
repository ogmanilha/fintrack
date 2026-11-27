import { z } from '../../lib/zod.js';

export const PERIOD_REGEX = /^\d{4}(-(0[1-9]|1[0-2]))?$/;

export const annualQuery = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional().openapi({ example: 2026, description: 'Padrão: ano atual' }),
});

const period = z
  .string()
  .regex(PERIOD_REGEX, 'Período deve ser YYYY-MM (mês) ou YYYY (ano)')
  .openapi({ example: '2026-10' });

/** Campos sem a validação cruzada (usado na documentação, que exige um objeto simples). */
export const compareFields = z.object({ a: period, b: period });

export const compareQuery = compareFields.refine((q) => q.a.length === q.b.length, { message: 'Compare mês com mês ou ano com ano', path: ['b'] });
