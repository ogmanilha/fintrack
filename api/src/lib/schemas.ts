import { z } from 'zod';
import { MONTH_REGEX } from './dates.js';

export const idParam = z.object({ id: z.string().uuid('ID inválido') });
export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor deve estar no formato #RRGGBB');
/** Valor em centavos. */
export const cents = z.number().int('Valor deve estar em centavos (inteiro)');
export const positiveCents = cents.positive('Valor deve ser maior que zero').max(100_000_000_000);
export const month = z.string().regex(MONTH_REGEX, 'Mês deve estar no formato YYYY-MM');
export const dateInput = z.coerce.date({ errorMap: () => ({ message: 'Data inválida' }) });
