import { z } from '../../lib/zod.js';
import { dateInput, month, positiveCents } from '../../lib/schemas.js';

export const statementParams = z.object({ id: z.string().uuid('ID inválido'), month });

export const listStatementsQuery = z.object({
  /** Quantas faturas anteriores à aberta incluir. */
  past: z.coerce.number().int().min(0).max(24).default(6),
  /** Quantas faturas futuras (parcelas já lançadas) incluir. */
  future: z.coerce.number().int().min(0).max(12).default(2),
});

export const payStatementSchema = z.object({
  fromAccountId: z.string().uuid('Conta de origem inválida'),
  /** Padrão: o valor restante da fatura. */
  amount: positiveCents.optional(),
  /** Padrão: hoje. Precisa ser depois do fechamento. */
  date: dateInput.optional(),
});
