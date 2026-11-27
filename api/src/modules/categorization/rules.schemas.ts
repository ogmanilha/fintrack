import { z } from '../../lib/zod.js';
import { normalizeText } from '../../lib/text.js';

const pattern = z
  .string()
  .trim()
  .min(2, 'O texto da regra deve ter ao menos 2 caracteres')
  .max(80)
  .refine((v) => normalizeText(v).length >= 2, 'Use letras ou números no texto da regra')
  .openapi({ example: 'uber' });

export const matchTypes = ['CONTAINS', 'STARTS_WITH', 'EQUALS'] as const;

export const ruleInputSchema = z.object({
  pattern,
  matchType: z.enum(matchTypes).default('CONTAINS'),
  categoryId: z.string().uuid('Categoria inválida'),
});

export const createRuleSchema = ruleInputSchema.extend({
  /** Recategoriza também os lançamentos já existentes que correspondem à regra. */
  applyToExisting: z.boolean().default(false),
});

export const updateRuleSchema = ruleInputSchema.partial();

export const suggestQuery = z.object({
  description: z.string().trim().min(1).max(120),
  type: z.enum(['INCOME', 'EXPENSE']),
});

export type RuleInput = z.infer<typeof ruleInputSchema>;
