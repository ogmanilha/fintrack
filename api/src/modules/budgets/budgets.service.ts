import { prisma } from '../../lib/prisma.js';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { monthRange } from '../../lib/dates.js';

export async function list(userId: string, month: string) {
  const { start, end } = monthRange(month);
  const [budgets, spent] = await Promise.all([
    prisma.budget.findMany({
      where: { userId, month },
      include: { category: { select: { id: true, name: true, color: true, icon: true } } },
      orderBy: { category: { name: 'asc' } },
    }),
    prisma.transaction.groupBy({
      by: ['categoryId'],
      where: { userId, type: 'EXPENSE', date: { gte: start, lt: end } },
      _sum: { amount: true },
    }),
  ]);

  const spentMap = new Map(spent.map((s) => [s.categoryId, s._sum.amount ?? 0]));

  return budgets.map((b) => {
    const used = spentMap.get(b.categoryId) ?? 0;
    return {
      ...b,
      spent: used,
      remaining: b.amount - used,
      percentage: Math.round((used / b.amount) * 1000) / 10,
    };
  });
}

async function assertExpenseCategory(userId: string, categoryId: string) {
  const category = await prisma.category.findFirst({ where: { id: categoryId, userId } });
  if (!category) throw new AppError('Categoria não encontrada', 422, 'INVALID_CATEGORY');
  if (category.type !== 'EXPENSE') {
    throw new AppError('Orçamentos só podem ser definidos para categorias de despesa', 422, 'CATEGORY_TYPE_MISMATCH');
  }
}

export async function upsert(userId: string, data: { categoryId: string; month: string; amount: number }) {
  await assertExpenseCategory(userId, data.categoryId);
  return prisma.budget.upsert({
    where: { userId_categoryId_month: { userId, categoryId: data.categoryId, month: data.month } },
    create: { ...data, userId },
    update: { amount: data.amount },
  });
}

async function getOwned(userId: string, id: string) {
  const budget = await prisma.budget.findFirst({ where: { id, userId } });
  if (!budget) throw new NotFoundError('Orçamento');
  return budget;
}

export async function update(userId: string, id: string, amount: number) {
  await getOwned(userId, id);
  return prisma.budget.update({ where: { id }, data: { amount } });
}

export async function remove(userId: string, id: string) {
  await getOwned(userId, id);
  await prisma.budget.delete({ where: { id } });
}

/** Copia os orçamentos de um mês para outro, sem sobrescrever os já existentes no destino. */
export async function copy(userId: string, from: string, to: string) {
  const source = await prisma.budget.findMany({ where: { userId, month: from } });
  const { count } = await prisma.budget.createMany({
    data: source.map((b) => ({ userId, categoryId: b.categoryId, amount: b.amount, month: to })),
    skipDuplicates: true,
  });
  return { copied: count };
}
