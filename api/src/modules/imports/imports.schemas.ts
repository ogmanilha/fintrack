import { z } from '../../lib/zod.js';
import { positiveCents } from '../../lib/schemas.js';

export const MAX_FILE_CHARS = 2_000_000;

const columnIndex = z.number().int().min(0).max(200);

export const previewImportSchema = z.object({
  accountId: z.string().uuid('Conta inválida'),
  filename: z.string().trim().max(200).optional(),
  content: z
    .string()
    .min(1, 'O arquivo está vazio')
    .max(MAX_FILE_CHARS, 'Arquivo muito grande (máx. 2 MB)')
    .openapi({ description: 'Conteúdo do arquivo CSV ou OFX como texto (o formato é detectado automaticamente)' }),
  /** Inverte os sinais (útil em faturas de cartão, em que compras vêm positivas). */
  invertSigns: z.boolean().default(false),
  /** Índices das colunas, quando a detecção automática do CSV falha. */
  mapping: z
    .object({
      date: columnIndex,
      description: columnIndex,
      amount: columnIndex.optional(),
      credit: columnIndex.optional(),
      debit: columnIndex.optional(),
      category: columnIndex.optional(),
    })
    .refine((m) => m.amount !== undefined || m.credit !== undefined || m.debit !== undefined, {
      message: 'Indique a coluna de valor (ou de crédito/débito)',
    })
    .optional(),
});

export const commitImportSchema = z.object({
  accountId: z.string().uuid('Conta inválida'),
  rows: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato YYYY-MM-DD'),
        description: z.string().trim().min(1, 'Informe a descrição').max(120),
        amount: positiveCents,
        type: z.enum(['INCOME', 'EXPENSE']),
        categoryId: z.string().uuid('Categoria inválida'),
        externalId: z.string().min(1).max(100).optional(),
      }),
    )
    .min(1, 'Selecione ao menos um lançamento')
    .max(2000, 'Máximo de 2000 lançamentos por importação'),
});

export type PreviewImportInput = z.infer<typeof previewImportSchema>;
export type CommitImportInput = z.infer<typeof commitImportSchema>;
