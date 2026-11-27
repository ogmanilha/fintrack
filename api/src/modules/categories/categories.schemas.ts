import { z } from 'zod';
import { hexColor } from '../../lib/schemas.js';

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome').max(40),
  type: z.enum(['INCOME', 'EXPENSE']),
  color: hexColor.optional(),
  icon: z.string().trim().min(1).max(40).optional(),
});

export const updateCategorySchema = createCategorySchema.omit({ type: true }).partial();

export const listCategoriesQuery = z.object({ type: z.enum(['INCOME', 'EXPENSE']).optional() });
