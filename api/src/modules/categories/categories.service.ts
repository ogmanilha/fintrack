import type { CategoryType, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { NotFoundError } from '../../lib/errors.js';

export async function list(userId: string, type?: CategoryType) {
  const categories = await prisma.category.findMany({
    where: { userId, ...(type ? { type } : {}) },
    orderBy: [{ type: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { transactions: true } } },
  });
  return categories.map(({ _count, ...c }) => ({ ...c, transactionCount: _count.transactions }));
}

export async function getOwned(userId: string, id: string) {
  const category = await prisma.category.findFirst({ where: { id, userId } });
  if (!category) throw new NotFoundError('Categoria');
  return category;
}

export function create(userId: string, data: Omit<Prisma.CategoryUncheckedCreateInput, 'userId'>) {
  return prisma.category.create({ data: { ...data, userId } });
}

export async function update(userId: string, id: string, data: Prisma.CategoryUpdateInput) {
  await getOwned(userId, id);
  return prisma.category.update({ where: { id }, data });
}

export async function remove(userId: string, id: string) {
  await getOwned(userId, id);
  await prisma.category.delete({ where: { id } });
}
