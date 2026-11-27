import { z } from 'zod';
import { cents, dateInput, hexColor, positiveCents } from '../../lib/schemas.js';

export const createGoalSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome').max(60),
  targetAmount: positiveCents,
  savedAmount: cents.min(0).default(0),
  deadline: dateInput.nullish(),
  color: hexColor.optional(),
});

export const updateGoalSchema = createGoalSchema.partial();

export const contributeSchema = z.object({
  /** Positivo para depositar, negativo para resgatar. */
  amount: cents.refine((v) => v !== 0, 'Valor não pode ser zero'),
});
