import { Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { todayIn } from '../../lib/dates.js';

type Row = { month: string; type: 'INCOME' | 'EXPENSE'; categoryId: string | null; total: bigint };

const pct = (current: number, previous: number) =>
  previous ? Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10 : null;

const savingsRate = (income: number, expense: number) =>
  income > 0 ? Math.round(((income - expense) / income) * 1000) / 10 : null;

/** Receitas e despesas agrupadas por mês, tipo e categoria, no intervalo [start, end). */
async function grouped(userId: string, start: Date, end: Date) {
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT to_char(date AT TIME ZONE 'UTC', 'YYYY-MM') AS month, type::text AS type, "categoryId", SUM(amount)::bigint AS total
    FROM "Transaction"
    WHERE "userId" = ${userId} AND date >= ${start} AND date < ${end} AND type IN ('INCOME', 'EXPENSE')
    GROUP BY 1, 2, 3
  `);
  return rows.map((r) => ({ ...r, total: Number(r.total) }));
}

async function categoriesById(userId: string) {
  const categories = await prisma.category.findMany({
    where: { userId },
    select: { id: true, name: true, color: true, icon: true, type: true },
  });
  return new Map(categories.map((c) => [c.id, c]));
}

const NO_CATEGORY = { name: 'Sem categoria', color: '#94a3b8', icon: 'tag' };

function periodRange(period: string) {
  const [y, m] = period.split('-').map(Number);
  return m
    ? { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)) }
    : { start: new Date(Date.UTC(y, 0, 1)), end: new Date(Date.UTC(y + 1, 0, 1)) };
}

export async function annual(userId: string, year?: number, now = new Date()) {
  const today = todayIn(env.APP_TIMEZONE, now);
  const currentYear = Number(today.slice(0, 4));
  const y = year ?? currentYear;

  const [rows, categories, topTransactions] = await Promise.all([
    grouped(userId, new Date(Date.UTC(y - 1, 0, 1)), new Date(Date.UTC(y + 1, 0, 1))),
    categoriesById(userId),
    prisma.transaction.findMany({
      where: { userId, type: 'EXPENSE', date: { gte: new Date(Date.UTC(y, 0, 1)), lt: new Date(Date.UTC(y + 1, 0, 1)) } },
      orderBy: { amount: 'desc' },
      take: 5,
      select: {
        id: true,
        description: true,
        amount: true,
        date: true,
        category: { select: { id: true, name: true, color: true, icon: true } },
      },
    }),
  ]);

  const months = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
  const current = rows.filter((r) => r.month.startsWith(`${y}-`));
  const previous = rows.filter((r) => r.month.startsWith(`${y - 1}-`));

  const sumBy = (list: typeof rows, type: Row['type']) => list.filter((r) => r.type === type).reduce((a, r) => a + r.total, 0);

  const monthly = months.map((month) => {
    const of = current.filter((r) => r.month === month);
    const income = sumBy(of, 'INCOME');
    const expense = sumBy(of, 'EXPENSE');
    return { month, income, expense, balance: income - expense };
  });

  // Ano corrente: média pelos meses decorridos (não dilui com meses futuros)
  const monthsCounted = y < currentYear ? 12 : y === currentYear ? Number(today.slice(5, 7)) : 0;

  const totals = {
    income: sumBy(current, 'INCOME'),
    expense: sumBy(current, 'EXPENSE'),
  };
  const prevTotals = { income: sumBy(previous, 'INCOME'), expense: sumBy(previous, 'EXPENSE') };

  const categoryKeys = new Set(rows.map((r) => `${r.type}|${r.categoryId ?? ''}`));
  const typeTotals = { INCOME: totals.income, EXPENSE: totals.expense };

  const categoryRows = [...categoryKeys]
    .map((key) => {
      const [type, categoryId] = key.split('|') as [Row['type'], string];
      const match = (r: (typeof rows)[number]) => r.type === type && (r.categoryId ?? '') === categoryId;
      const monthlyValues = months.map((m) => current.filter((r) => match(r) && r.month === m).reduce((a, r) => a + r.total, 0));
      const total = monthlyValues.reduce((a, v) => a + v, 0);
      const previousTotal = previous.filter(match).reduce((a, r) => a + r.total, 0);
      const cat = categoryId ? categories.get(categoryId) : undefined;
      return {
        categoryId: categoryId || null,
        name: cat?.name ?? NO_CATEGORY.name,
        color: cat?.color ?? NO_CATEGORY.color,
        icon: cat?.icon ?? NO_CATEGORY.icon,
        type,
        monthly: monthlyValues,
        total,
        average: monthsCounted ? Math.round(total / monthsCounted) : 0,
        share: typeTotals[type] ? Math.round((total / typeTotals[type]) * 1000) / 10 : 0,
        previousTotal,
        change: pct(total, previousTotal),
      };
    })
    .filter((c) => c.total > 0 || c.previousTotal > 0)
    .sort((a, b) => (a.type === b.type ? b.total - a.total : a.type === 'EXPENSE' ? -1 : 1));

  const withData = monthly.filter((m) => m.income || m.expense);
  const best = withData.length ? withData.reduce((a, b) => (b.balance > a.balance ? b : a)) : null;
  const worst = withData.length ? withData.reduce((a, b) => (b.balance < a.balance ? b : a)) : null;
  const topCategory = categoryRows.find((c) => c.type === 'EXPENSE' && c.total > 0) ?? null;

  return {
    year: y,
    monthsCounted,
    months: monthly,
    totals: {
      ...totals,
      balance: totals.income - totals.expense,
      savingsRate: savingsRate(totals.income, totals.expense),
      averageMonthlyExpense: monthsCounted ? Math.round(totals.expense / monthsCounted) : 0,
    },
    previous: {
      year: y - 1,
      ...prevTotals,
      balance: prevTotals.income - prevTotals.expense,
      savingsRate: savingsRate(prevTotals.income, prevTotals.expense),
    },
    changes: {
      income: pct(totals.income, prevTotals.income),
      expense: pct(totals.expense, prevTotals.expense),
      balance: pct(totals.income - totals.expense, prevTotals.income - prevTotals.expense),
    },
    categories: categoryRows,
    highlights: {
      bestMonth: best && { month: best.month, balance: best.balance },
      worstMonth: worst && { month: worst.month, balance: worst.balance },
      topExpenseCategory: topCategory && { categoryId: topCategory.categoryId, name: topCategory.name, total: topCategory.total, share: topCategory.share },
      topTransactions: topTransactions.map((t) => ({ ...t, date: t.date.toISOString().slice(0, 10) })),
    },
  };
}

export async function compare(userId: string, a: string, b: string) {
  const ra = periodRange(a);
  const rb = periodRange(b);
  const [rowsA, rowsB, categories] = await Promise.all([
    grouped(userId, ra.start, ra.end),
    grouped(userId, rb.start, rb.end),
    categoriesById(userId),
  ]);

  const summarize = (rows: Awaited<ReturnType<typeof grouped>>, period: string) => {
    const income = rows.filter((r) => r.type === 'INCOME').reduce((s, r) => s + r.total, 0);
    const expense = rows.filter((r) => r.type === 'EXPENSE').reduce((s, r) => s + r.total, 0);
    return { period, income, expense, balance: income - expense, savingsRate: savingsRate(income, expense) };
  };

  const keys = new Set([...rowsA, ...rowsB].map((r) => `${r.type}|${r.categoryId ?? ''}`));
  const total = (rows: typeof rowsA, key: string) =>
    rows.filter((r) => `${r.type}|${r.categoryId ?? ''}` === key).reduce((s, r) => s + r.total, 0);

  const rows = [...keys]
    .map((key) => {
      const [type, categoryId] = key.split('|') as [Row['type'], string];
      const cat = categoryId ? categories.get(categoryId) : undefined;
      const va = total(rowsA, key);
      const vb = total(rowsB, key);
      return {
        categoryId: categoryId || null,
        name: cat?.name ?? NO_CATEGORY.name,
        color: cat?.color ?? NO_CATEGORY.color,
        icon: cat?.icon ?? NO_CATEGORY.icon,
        type,
        a: va,
        b: vb,
        diff: vb - va,
        change: pct(vb, va),
      };
    })
    .sort((x, y) => (x.type === y.type ? Math.abs(y.diff) - Math.abs(x.diff) : x.type === 'EXPENSE' ? -1 : 1));

  const sa = summarize(rowsA, a);
  const sb = summarize(rowsB, b);
  return {
    a: sa,
    b: sb,
    changes: { income: pct(sb.income, sa.income), expense: pct(sb.expense, sa.expense), balance: pct(sb.balance, sa.balance) },
    categories: rows,
  };
}
