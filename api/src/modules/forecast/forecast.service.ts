import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { addDaysToDay, todayIn } from '../../lib/dates.js';
import { computeBalances } from '../accounts/accounts.service.js';
import { statementLabel, statementsDueUntil } from '../cards/cards.service.js';
import type { ForecastQuery } from './forecast.schemas.js';

/** Pendências atrasadas há mais tempo que isso são ignoradas (mesma regra das notificações). */
const OVERDUE_LOOKBACK_DAYS = 90;
/** Janela usada para calcular as médias do modo "average". */
const AVERAGE_WINDOW_DAYS = 90;

export interface ForecastEvent {
  date: string;
  /** Data original quando a pendência está atrasada (o evento é trazido para hoje) */
  originalDate: string | null;
  kind: 'INCOME' | 'EXPENSE' | 'TRANSFER_IN' | 'CARD_STATEMENT';
  description: string;
  /** Centavos com sinal: positivo entra, negativo sai */
  amount: number;
  accountName: string;
  transactionId: string | null;
  statement: { accountId: string; month: string } | null;
}

const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Projeta o saldo das contas "líquidas" (todas exceto cartões de crédito) dia a dia.
 * Cartões entram pelas faturas, na data de vencimento.
 */
export async function forecast(userId: string, query: ForecastQuery, now = new Date()) {
  const today = todayIn(env.APP_TIMEZONE, now);
  const end = addDaysToDay(today, query.days);

  const accounts = await prisma.account.findMany({ where: { userId, archived: false } });
  const liquid = accounts.filter((a) => a.type !== 'CREDIT_CARD');
  const liquidIds = new Set(liquid.map((a) => a.id));

  const [balances, pending, statements] = await Promise.all([
    computeBalances(userId),
    prisma.transaction.findMany({
      where: {
        userId,
        paid: false,
        date: {
          gte: new Date(`${addDaysToDay(today, -OVERDUE_LOOKBACK_DAYS)}T00:00:00.000Z`),
          lte: new Date(`${end}T23:59:59.999Z`),
        },
        OR: [{ accountId: { in: [...liquidIds] } }, { destinationAccountId: { in: [...liquidIds] } }],
      },
      include: { account: { select: { name: true } }, destinationAccount: { select: { name: true } } },
      orderBy: { date: 'asc' },
    }),
    statementsDueUntil(userId, end, now),
  ]);

  const accountBalances = liquid.map((a) => ({
    id: a.id,
    name: a.name,
    color: a.color,
    balance: a.initialBalance + (balances.get(a.id) ?? 0),
  }));
  const startingBalance = accountBalances.reduce((s, a) => s + a.balance, 0);

  const events: ForecastEvent[] = [];
  const at = (day: string) => (day < today ? { date: today, originalDate: day } : { date: day, originalDate: null });

  for (const t of pending) {
    const fromLiquid = liquidIds.has(t.accountId);
    const toLiquid = !!t.destinationAccountId && liquidIds.has(t.destinationAccountId);
    let kind: ForecastEvent['kind'];
    let amount: number;
    let accountName = t.account.name;

    if (t.type === 'INCOME' && fromLiquid) [kind, amount] = ['INCOME', t.amount];
    else if (t.type === 'EXPENSE' && fromLiquid) [kind, amount] = ['EXPENSE', -t.amount];
    else if (t.type === 'TRANSFER' && !fromLiquid && toLiquid) {
      // Ex.: resgate de um cartão/conta arquivada para uma conta líquida
      [kind, amount] = ['TRANSFER_IN', t.amount];
      accountName = t.destinationAccount!.name;
    } else continue; // transferências entre contas líquidas não mudam o total; pagamento de fatura vem pelas faturas

    events.push({ ...at(dayOf(t.date)), kind, description: t.description, amount, accountName, transactionId: t.id, statement: null });
  }

  for (const { card, statement } of statements) {
    events.push({
      ...at(statement.dueDate),
      kind: 'CARD_STATEMENT',
      description: `Fatura ${card.name} · ${statementLabel(statement.month)}`,
      amount: -statement.remaining,
      accountName: card.name,
      transactionId: null,
      statement: { accountId: card.id, month: statement.month },
    });
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);

  // Médias diárias de lançamentos avulsos (sem série) já efetivados nas contas líquidas
  let averages: { dailyIncome: number; dailyExpense: number; windowDays: number } | null = null;
  if (query.mode === 'average') {
    const history = await prisma.transaction.groupBy({
      by: ['type'],
      where: {
        userId,
        paid: true,
        seriesId: null,
        type: { in: ['INCOME', 'EXPENSE'] },
        accountId: { in: [...liquidIds] },
        date: { gte: new Date(`${addDaysToDay(today, -AVERAGE_WINDOW_DAYS)}T00:00:00.000Z`), lt: new Date(`${today}T00:00:00.000Z`) },
      },
      _sum: { amount: true },
    });
    const sum = (type: string) => history.find((h) => h.type === type)?._sum.amount ?? 0;
    averages = {
      dailyIncome: Math.round(sum('INCOME') / AVERAGE_WINDOW_DAYS),
      dailyExpense: Math.round(sum('EXPENSE') / AVERAGE_WINDOW_DAYS),
      windowDays: AVERAGE_WINDOW_DAYS,
    };
  }

  const daily: { date: string; balance: number; inflow: number; outflow: number }[] = [];
  let balance = startingBalance;
  let totalIn = 0;
  let totalOut = 0;
  for (let i = 0; i <= query.days; i++) {
    const date = addDaysToDay(today, i);
    let inflow = 0;
    let outflow = 0;
    for (const e of events) {
      if (e.date !== date) continue;
      if (e.amount >= 0) inflow += e.amount;
      else outflow += -e.amount;
    }
    // A média começa amanhã: o que aconteceu hoje já está no saldo
    if (averages && i > 0) {
      inflow += averages.dailyIncome;
      outflow += averages.dailyExpense;
    }
    balance += inflow - outflow;
    totalIn += inflow;
    totalOut += outflow;
    daily.push({ date, balance, inflow, outflow });
  }

  const lowest = daily.reduce((min, d) => (d.balance < min.balance ? d : min), daily[0]);
  const firstNegative = daily.find((d) => d.balance < 0) ?? null;

  return {
    from: today,
    to: end,
    days: query.days,
    mode: query.mode,
    startingBalance,
    accounts: accountBalances,
    averages,
    summary: {
      endBalance: balance,
      totalIn,
      totalOut,
      lowest: { date: lowest.date, balance: lowest.balance },
      firstNegative: firstNegative && { date: firstNegative.date, balance: firstNegative.balance },
      overdueCount: events.filter((e) => e.originalDate).length,
    },
    daily,
    events,
  };
}
