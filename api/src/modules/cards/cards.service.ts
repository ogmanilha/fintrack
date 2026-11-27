import type { Account, Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { shiftMonth, todayIn } from '../../lib/dates.js';
import {
  statementDates,
  statementForPayment,
  statementForPurchase,
  statementStatus,
  type CardCycle,
} from '../../lib/statements.js';

const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const statementLabel = (month: string) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]}/${month.slice(0, 4)}`;

const txInclude = {
  account: { select: { id: true, name: true, color: true } },
  destinationAccount: { select: { id: true, name: true, color: true } },
  category: { select: { id: true, name: true, color: true, icon: true, type: true } },
} satisfies Prisma.TransactionInclude;

type CardAccount = Account & CardCycle;

export const isConfiguredCard = (a: Account): a is CardAccount =>
  a.type === 'CREDIT_CARD' && a.closingDay !== null && a.dueDay !== null;

export async function getCard(userId: string, id: string): Promise<CardAccount> {
  const account = await prisma.account.findFirst({ where: { id, userId } });
  if (!account) throw new NotFoundError('Conta');
  if (account.type !== 'CREDIT_CARD') throw new AppError('Esta conta não é um cartão de crédito', 422, 'NOT_A_CARD');
  if (!isConfiguredCard(account)) {
    throw new AppError('Configure os dias de fechamento e vencimento do cartão', 422, 'CARD_NOT_CONFIGURED');
  }
  return account;
}

const day = (d: Date) => d.toISOString().slice(0, 10);

/** Busca as movimentações do cartão que afetam as faturas de `months` e calcula cada uma. */
async function computeStatements(card: CardAccount, months: string[], today: string) {
  const ordered = [...months].sort();
  const first = statementDates(ordered[0], card);
  const last = statementDates(ordered.at(-1)!, card);

  const txs = await prisma.transaction.findMany({
    where: {
      userId: card.userId,
      date: { gte: new Date(`${first.periodStart}T00:00:00.000Z`), lte: new Date(`${last.paymentWindowEnd}T23:59:59.999Z`) },
      OR: [{ accountId: card.id }, { destinationAccountId: card.id, type: 'TRANSFER' }],
    },
    include: txInclude,
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  });

  return months.map((month) => {
    const dates = statementDates(month, card);
    const inPeriod = txs.filter((t) => t.accountId === card.id && statementForPurchase(day(t.date), card) === month);
    // Pagamentos: transferências efetivadas para o cartão depois do fechamento
    const payments = txs.filter(
      (t) => t.destinationAccountId === card.id && t.paid && statementForPayment(day(t.date), card) === month,
    );
    const charges = inPeriod.filter((t) => t.type !== 'INCOME').reduce((s, t) => s + t.amount, 0);
    const credits = inPeriod.filter((t) => t.type === 'INCOME').reduce((s, t) => s + t.amount, 0);
    const total = charges - credits;
    const paid = payments.reduce((s, t) => s + t.amount, 0);
    return {
      ...dates,
      total,
      paid,
      remaining: Math.max(0, total - paid),
      status: statementStatus(dates, total, paid, today),
      transactions: inPeriod,
      payments,
    };
  });
}

const summaryOf = ({ transactions: _t, payments: _p, ...s }: Awaited<ReturnType<typeof computeStatements>>[number]) => s;

/** Limite usado = dívida total do cartão (inclui parcelas futuras já lançadas). */
async function usedLimit(card: CardAccount) {
  const [charges, payments] = await Promise.all([
    prisma.transaction.groupBy({ by: ['type'], where: { accountId: card.id }, _sum: { amount: true } }),
    prisma.transaction.aggregate({
      where: { destinationAccountId: card.id, type: 'TRANSFER', paid: true },
      _sum: { amount: true },
    }),
  ]);
  const sum = (type: string) => charges.find((c) => c.type === type)?._sum.amount ?? 0;
  return -card.initialBalance + sum('EXPENSE') + sum('TRANSFER') - sum('INCOME') - (payments._sum.amount ?? 0);
}

/** Resumo do cartão para a lista de contas: limite e faturas aberta e a pagar. */
export async function cardSummary(card: CardAccount, now = new Date()) {
  const today = todayIn(env.APP_TIMEZONE, now);
  const openMonth = statementForPurchase(today, card);
  const [statements, used] = await Promise.all([
    computeStatements(card, [shiftMonth(openMonth, -1), openMonth], today),
    usedLimit(card),
  ]);
  const [previous, open] = statements.map(summaryOf);
  return {
    closingDay: card.closingDay,
    dueDay: card.dueDay,
    creditLimit: card.creditLimit,
    used,
    available: card.creditLimit !== null ? card.creditLimit - used : null,
    openStatement: open,
    /** Última fatura fechada, se ainda houver valor a pagar */
    dueStatement: previous.status === 'CLOSED' || previous.status === 'OVERDUE' ? previous : null,
  };
}

export async function list(userId: string, id: string, opts: { past: number; future: number }, now = new Date()) {
  const card = await getCard(userId, id);
  const today = todayIn(env.APP_TIMEZONE, now);
  const openMonth = statementForPurchase(today, card);
  const months = Array.from({ length: opts.past + 1 + opts.future }, (_, i) => shiftMonth(openMonth, i - opts.past));
  const statements = await computeStatements(card, months, today);
  return {
    card: { id: card.id, name: card.name, color: card.color, closingDay: card.closingDay, dueDay: card.dueDay, creditLimit: card.creditLimit },
    openMonth,
    statements: statements.map(summaryOf).reverse(),
  };
}

export async function detail(userId: string, id: string, month: string, now = new Date()) {
  const card = await getCard(userId, id);
  const [statement] = await computeStatements(card, [month], todayIn(env.APP_TIMEZONE, now));
  return {
    card: { id: card.id, name: card.name, color: card.color, closingDay: card.closingDay, dueDay: card.dueDay, creditLimit: card.creditLimit },
    ...statement,
  };
}

export async function pay(
  userId: string,
  id: string,
  month: string,
  input: { fromAccountId: string; amount?: number; date?: Date },
  now = new Date(),
) {
  const card = await getCard(userId, id);
  const today = todayIn(env.APP_TIMEZONE, now);
  const [statement] = await computeStatements(card, [month], today);

  if (statement.status === 'OPEN') {
    throw new AppError(`A fatura ainda está aberta (fecha em ${statement.closingDate.split('-').reverse().join('/')})`, 422, 'STATEMENT_OPEN');
  }
  if (input.fromAccountId === card.id) throw new AppError('Escolha outra conta para pagar a fatura', 422, 'INVALID_ACCOUNT');
  const from = await prisma.account.findFirst({ where: { id: input.fromAccountId, userId } });
  if (!from) throw new AppError('Conta de origem não encontrada', 422, 'INVALID_ACCOUNT');

  const amount = input.amount ?? statement.remaining;
  if (amount <= 0) throw new AppError('Esta fatura não tem valor a pagar', 422, 'NOTHING_TO_PAY');

  const date = input.date ? day(input.date) : today;
  if (statementForPayment(date, card) !== month) {
    throw new AppError(
      `Para quitar esta fatura, o pagamento deve ser entre ${statement.closingDate.split('-').reverse().join('/')} (exclusive) e ${statement.paymentWindowEnd.split('-').reverse().join('/')}`,
      422,
      'INVALID_PAYMENT_DATE',
    );
  }

  const transaction = await prisma.transaction.create({
    data: {
      userId,
      type: 'TRANSFER',
      description: `Pagamento fatura ${statementLabel(month)} — ${card.name}`,
      amount,
      date: new Date(`${date}T12:00:00.000Z`),
      paid: true,
      accountId: from.id,
      destinationAccountId: card.id,
    },
    include: txInclude,
  });
  const [updated] = await computeStatements(card, [month], today);
  return { transaction, statement: summaryOf(updated) };
}

/** Faturas fechadas com valor a pagar (para notificações). */
export async function payableStatements(userId: string, now = new Date()) {
  const today = todayIn(env.APP_TIMEZONE, now);
  const cards = (await prisma.account.findMany({ where: { userId, type: 'CREDIT_CARD', archived: false } })).filter(isConfiguredCard);
  const result: { card: CardAccount; statement: ReturnType<typeof summaryOf> }[] = [];
  for (const card of cards) {
    const openMonth = statementForPurchase(today, card);
    // A aberta nunca está "a pagar"; olha as 3 anteriores (vencidas recentes)
    const months = [1, 2, 3].map((i) => shiftMonth(openMonth, -i));
    for (const s of await computeStatements(card, months, today)) {
      if ((s.status === 'CLOSED' || s.status === 'OVERDUE') && s.remaining > 0) result.push({ card, statement: summaryOf(s) });
    }
  }
  return result;
}

/**
 * Faturas com valor a pagar que vencem até `untilDay` (inclui a aberta e futuras com parcelas
 * já lançadas, e vencidas recentes) — usadas na previsão de saldo.
 */
export async function statementsDueUntil(userId: string, untilDay: string, now = new Date()) {
  const today = todayIn(env.APP_TIMEZONE, now);
  const cards = (await prisma.account.findMany({ where: { userId, type: 'CREDIT_CARD', archived: false } })).filter(isConfiguredCard);
  const result: { card: CardAccount; statement: ReturnType<typeof summaryOf> }[] = [];
  for (const card of cards) {
    const months: string[] = [];
    for (let m = shiftMonth(statementForPurchase(today, card), -3); months.length < 24; m = shiftMonth(m, 1)) {
      if (statementDates(m, card).dueDate > untilDay) break;
      months.push(m);
    }
    if (!months.length) continue;
    for (const s of await computeStatements(card, months, today)) {
      if (s.remaining > 0) result.push({ card, statement: summaryOf(s) });
    }
  }
  return result;
}
