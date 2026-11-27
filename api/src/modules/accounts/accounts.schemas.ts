import { z } from 'zod';
import { cents, hexColor } from '../../lib/schemas.js';

export const accountTypes = ['CHECKING', 'SAVINGS', 'CREDIT_CARD', 'CASH', 'INVESTMENT', 'OTHER'] as const;

export const createAccountSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome').max(60),
  type: z.enum(accountTypes).default('CHECKING'),
  initialBalance: cents.default(0),
  color: hexColor.optional(),
});

export const updateAccountSchema = createAccountSchema.partial().extend({ archived: z.boolean().optional() });

export const listAccountsQuery = z.object({
  includeArchived: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});
