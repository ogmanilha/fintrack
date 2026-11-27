import { z } from '../../lib/zod.js';

export const forecastQuery = z.object({
  days: z.coerce.number().int().min(7, 'Mínimo de 7 dias').max(180, 'Máximo de 180 dias').default(60),
  /**
   * scheduled: só o que já está lançado (pendentes, parcelas, faturas).
   * average: soma também a média diária de receitas e despesas avulsas dos últimos 90 dias.
   */
  mode: z.enum(['scheduled', 'average']).default('scheduled'),
});

export type ForecastQuery = z.infer<typeof forecastQuery>;
