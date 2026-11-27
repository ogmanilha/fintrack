import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { monthRange, shiftMonth } from '../../lib/dates.js';
import * as accounts from '../accounts/accounts.service.js';
import * as budgets from '../budgets/budgets.service.js';

const txInclude = {
  account: { select: { id: true, name: true, color: true } },
  destinationAccount: { select: { id: true, name: true, color: true } },
  category: { select: { id: true, name: true, color: true, icon: true, type: true } },
} satisfies Prisma.TransactionInclude;

async function monthTotals(userId: string, month: string) {
  const { start, end } = monthRange(month);
  const rows = await prisma.transaction.groupBy({
    by: ['type', 'paid'],
    where: { userId, date: { gte: start, lt: end }, type: { in: ['INCOME', 'EXPENSE'] } },
    _sum: { amount: true },
  });
  const sum = (type: string, paid?: boolean) =>
    rows
      .filter((r) => r.type === type && (paid === undefined || r.paid === paid))
      .reduce((acc, r) => acc + (r._sum.amount ?? 0), 0);

  const income = sum('INCOME');
  const expense = sum('EXPENSE');
  return {
    income,
    expense,
    balance: income - expense,
    pendingIncome: sum('INCOME', false),
    pendingExpense: sum('EXPENSE', false),
  };
}

export async function evolution(userId: string, month: string, months = 6) {
  const first = shiftMonth(month, -(months - 1));
  const { start } = monthRange(first);
  const { end } = monthRange(month);

  const rows = await prisma.$queryRaw<{ month: string; type: string; total: bigint }[]>(Prisma.sql`
    SELECT to_char(date AT TIME ZONE 'UTC', 'YYYY-MM') AS month, type::text AS type, SUM(amount)::bigint AS total
    FROM "Transaction"
    WHERE "userId" = ${userId} AND date >= ${start} AND date < ${end} AND type IN ('INCOME', 'EXPENSE')
    GROUP BY 1, 2
  `);

  return Array.from({ length: months }, (_, i) => {
    const m = shiftMonth(first, i);
    const get = (type: string) => Number(rows.find((r) => r.month === m && r.type === type)?.total ?? 0);
    const income = get('INCOME');
    const expense = get('EXPENSE');
    return { month: m, income, expense, balance: income - expense };
  });
}

export async function expensesByCategory(userId: string, month: string) {
  const { start, end } = monthRange(month);
  const grouped = await prisma.transaction.groupBy({
    by: ['categoryId'],
    where: { userId, type: 'EXPENSE', date: { gte: start, lt: end } },
    _sum: { amount: true },
  });
  const ids = grouped.map((g) => g.categoryId).filter(Boolean) as string[];
  const categories = await prisma.category.findMany({ where: { id: { in: ids } } });
  const total = grouped.reduce((acc, g) => acc + (g._sum.amount ?? 0), 0);

  return grouped
    .map((g) => {
      const c = categories.find((cat) => cat.id === g.categoryId);
      const amount = g._sum.amount ?? 0;
      return {
        categoryId: g.categoryId,
        name: c?.name ?? 'Sem categoria',
        color: c?.color ?? '#94a3b8',
        amount,
        percentage: total ? Math.round((amount / total) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);
}

export async function overview(userId: string, month: string) {
  const [accountList, current, previous, byCategory, evo, budgetList, recent, upcoming] = await Promise.all([
    accounts.list(userId),
    monthTotals(userId, month),
    monthTotals(userId, shiftMonth(month, -1)),
    expensesByCategory(userId, month),
    evolution(userId, month, 6),
    budgets.list(userId, month),
    prisma.transaction.findMany({
      where: { userId, date: { lte: new Date() } },
      include: txInclude,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 6,
    }),
    prisma.transaction.findMany({
      where: { userId, paid: false },
      include: txInclude,
      orderBy: { date: 'asc' },
      take: 6,
    }),
  ]);

  return {
    month,
    totalBalance: accountList.reduce((acc, a) => acc + a.balance, 0),
    accounts: accountList.map(({ id, name, color, type, balance }) => ({ id, name, color, type, balance })),
    current,
    previous,
    expensesByCategory: byCategory,
    evolution: evo,
    budgets: budgetList,
    recentTransactions: recent,
    upcomingTransactions: upcoming,
  };
}
