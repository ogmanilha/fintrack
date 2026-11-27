import { z } from 'zod';
import { month, positiveCents } from '../../lib/schemas.js';

export const listBudgetsQuery = z.object({ month });

export const upsertBudgetSchema = z.object({
  categoryId: z.string().uuid('Categoria inválida'),
  month,
  amount: positiveCents,
});

export const updateBudgetSchema = z.object({ amount: positiveCents });

export const copyBudgetsSchema = z
  .object({ from: month, to: month })
  .refine((d) => d.from !== d.to, { message: 'Os meses devem ser diferentes', path: ['to'] });
