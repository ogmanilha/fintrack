/** Utilitários de data trabalhando sempre em UTC para evitar problemas de fuso. */

export const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function monthRange(month: string): { start: Date; end: Date } {
  const [year, m] = month.split('-').map(Number);
  const start = new Date(Date.UTC(year, m - 1, 1));
  const end = new Date(Date.UTC(year, m, 1));
  return { start, end };
}

export function currentMonth(now = new Date()): string {
  return toMonth(now);
}

export function toMonth(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [year, m] = month.split('-').map(Number);
  return toMonth(new Date(Date.UTC(year, m - 1 + delta, 1)));
}

/** Soma meses mantendo o dia (limitado ao último dia do mês de destino). */
export function addMonths(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const day = date.getUTCDate();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(year, month, Math.min(day, lastDay), date.getUTCHours(), date.getUTCMinutes()),
  );
}
