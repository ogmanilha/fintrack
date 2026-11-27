/**
 * Ciclo de fatura de cartão de crédito — funções puras sobre datas YYYY-MM-DD.
 *
 * Uma fatura é identificada pelo mês de VENCIMENTO ("fatura de dezembro").
 *  - Fecha no `closingDay`: no mesmo mês do vencimento se o vencimento vem depois do
 *    fechamento (fecha 20, vence 27), ou no mês anterior (fecha 28, vence 5).
 *  - Período de compras: do dia seguinte ao fechamento anterior até o fechamento (inclusive).
 *  - Pagamentos feitos depois do fechamento e até o próximo fechamento quitam esta fatura.
 */
import { addDaysToDay, shiftMonth } from './dates.js';

export interface CardCycle {
  closingDay: number;
  dueDay: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const monthOf = (day: string) => day.slice(0, 7);
const dayOfMonth = (day: string) => Number(day.slice(8, 10));

/** Mês em que a fatura que fecha em `closingMonth` vence. */
const dueMonthFromClosing = (closingMonth: string, c: CardCycle) =>
  c.dueDay > c.closingDay ? closingMonth : shiftMonth(closingMonth, 1);

export function statementDates(month: string, c: CardCycle) {
  const closingMonth = c.dueDay > c.closingDay ? month : shiftMonth(month, -1);
  const closingDate = `${closingMonth}-${pad(c.closingDay)}`;
  const previousClosing = `${shiftMonth(closingMonth, -1)}-${pad(c.closingDay)}`;
  return {
    month,
    periodStart: addDaysToDay(previousClosing, 1),
    closingDate,
    dueDate: `${month}-${pad(c.dueDay)}`,
    /** Último dia em que um pagamento ainda conta para esta fatura (o próximo fechamento). */
    paymentWindowEnd: `${shiftMonth(closingMonth, 1)}-${pad(c.closingDay)}`,
  };
}

/** Fatura em que uma compra feita em `day` entra. */
export function statementForPurchase(day: string, c: CardCycle) {
  const closingMonth = dayOfMonth(day) <= c.closingDay ? monthOf(day) : shiftMonth(monthOf(day), 1);
  return dueMonthFromClosing(closingMonth, c);
}

/** Fatura que um pagamento feito em `day` quita: a que fechou por último antes dele. */
export function statementForPayment(day: string, c: CardCycle) {
  const closingMonth = dayOfMonth(day) > c.closingDay ? monthOf(day) : shiftMonth(monthOf(day), -1);
  return dueMonthFromClosing(closingMonth, c);
}

export type StatementStatus = 'OPEN' | 'CLOSED' | 'PAID' | 'OVERDUE';

export function statementStatus(
  dates: { closingDate: string; dueDate: string },
  total: number,
  paid: number,
  today: string,
): StatementStatus {
  if (today <= dates.closingDate) return 'OPEN';
  if (total <= 0 || paid >= total) return 'PAID';
  return today > dates.dueDate ? 'OVERDUE' : 'CLOSED';
}

export { pad as padDay };
