import { z } from './zod.js';
import { MONTH_REGEX } from './dates.js';

export const idParam = z.object({ id: z.string().uuid('ID inválido') });
export const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Cor deve estar no formato #RRGGBB')
  .openapi({ example: '#6366f1' });
/** Valor em centavos. */
export const cents = z.number().int('Valor deve estar em centavos (inteiro)').openapi({ description: 'Valor em centavos', example: 0 });
export const positiveCents = z
  .number()
  .int('Valor deve estar em centavos (inteiro)')
  .positive('Valor deve ser maior que zero')
  .max(100_000_000_000)
  .openapi({ description: 'Valor em centavos', example: 12990 });
export const month = z
  .string()
  .regex(MONTH_REGEX, 'Mês deve estar no formato YYYY-MM')
  .openapi({ description: 'Mês no formato YYYY-MM', example: '2026-11' });
export const dateInput = z.coerce
  .date({ errorMap: () => ({ message: 'Data inválida' }) })
  .openapi({ type: 'string', format: 'date-time', description: 'Data ISO 8601', example: '2026-11-27T12:00:00.000Z' });
