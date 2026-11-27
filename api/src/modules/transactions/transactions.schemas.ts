import { z } from 'zod';
import { dateInput, month, positiveCents } from '../../lib/schemas.js';

const transactionTypes = ['INCOME', 'EXPENSE', 'TRANSFER'] as const;

const baseFields = {
  type: z.enum(transactionTypes),
  description: z.string().trim().min(1, 'Informe a descrição').max(120),
  amount: positiveCents,
  date: dateInput,
  paid: z.boolean().default(true),
  notes: z.string().trim().max(500).nullish(),
  accountId: z.string().uuid('Conta inválida'),
  destinationAccountId: z.string().uuid('Conta de destino inválida').nullish(),
  categoryId: z.string().uuid('Categoria inválida').nullish(),
};

function refineTransaction(
  data: { type?: string; categoryId?: string | null; destinationAccountId?: string | null; accountId?: string },
  ctx: z.RefinementCtx,
) {
  if (data.type === 'TRANSFER') {
    if (!data.destinationAccountId) {
      ctx.addIssue({ code: 'custom', path: ['destinationAccountId'], message: 'Informe a conta de destino' });
    } else if (data.destinationAccountId === data.accountId) {
      ctx.addIssue({ code: 'custom', path: ['destinationAccountId'], message: 'A conta de destino deve ser diferente da origem' });
    }
  } else if (data.type && !data.categoryId) {
    ctx.addIssue({ code: 'custom', path: ['categoryId'], message: 'Informe a categoria' });
  }
}

export const createTransactionSchema = z
  .object({
    ...baseFields,
    recurrence: z
      .object({
        /** REPEAT: repete o mesmo valor N meses. INSTALLMENTS: divide o valor total em N parcelas. */
        mode: z.enum(['REPEAT', 'INSTALLMENTS']),
        count: z.number().int().min(2, 'Mínimo de 2 ocorrências').max(120, 'Máximo de 120 ocorrências'),
      })
      .nullish(),
  })
  .superRefine(refineTransaction);

export const updateTransactionSchema = z
  .object(baseFields)
  .partial()
  .superRefine((data, ctx) => {
    // Só valida regras cruzadas quando o tipo é enviado
    if (data.type) refineTransaction(data, ctx);
  });

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

export const listTransactionsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  month: month.optional(),
  from: dateInput.optional(),
  to: dateInput.optional(),
  type: z.enum(transactionTypes).optional(),
  accountId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  paid: bool.optional(),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['date', 'amount', 'description', 'createdAt']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export const deleteTransactionQuery = z.object({
  scope: z.enum(['single', 'series']).default('single'),
});

export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;
export type ListTransactionsQuery = z.infer<typeof listTransactionsQuery>;
