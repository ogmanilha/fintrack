import type { Goal, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError, NotFoundError } from '../../lib/errors.js';

function withProgress(goal: Goal) {
  const progress = Math.min(100, Math.round((goal.savedAmount / goal.targetAmount) * 1000) / 10);
  let monthlyNeeded: number | null = null;
  if (goal.deadline && goal.savedAmount < goal.targetAmount) {
    const now = new Date();
    const months =
      (goal.deadline.getUTCFullYear() - now.getUTCFullYear()) * 12 + (goal.deadline.getUTCMonth() - now.getUTCMonth());
    monthlyNeeded = Math.ceil((goal.targetAmount - goal.savedAmount) / Math.max(1, months));
  }
  return { ...goal, progress, completed: goal.savedAmount >= goal.targetAmount, monthlyNeeded };
}

async function getOwned(userId: string, id: string) {
  const goal = await prisma.goal.findFirst({ where: { id, userId } });
  if (!goal) throw new NotFoundError('Meta');
  return goal;
}

export async function list(userId: string) {
  const goals = await prisma.goal.findMany({ where: { userId }, orderBy: [{ deadline: 'asc' }, { createdAt: 'asc' }] });
  return goals.map(withProgress);
}

export async function create(userId: string, data: Omit<Prisma.GoalUncheckedCreateInput, 'userId'>) {
  return withProgress(await prisma.goal.create({ data: { ...data, userId } }));
}

export async function update(userId: string, id: string, data: Prisma.GoalUpdateInput) {
  await getOwned(userId, id);
  return withProgress(await prisma.goal.update({ where: { id }, data }));
}

export async function contribute(userId: string, id: string, amount: number) {
  const goal = await getOwned(userId, id);
  if (goal.savedAmount + amount < 0) {
    throw new AppError('O resgate é maior que o valor guardado', 422, 'INSUFFICIENT_FUNDS');
  }
  return withProgress(await prisma.goal.update({ where: { id }, data: { savedAmount: { increment: amount } } }));
}

export async function remove(userId: string, id: string) {
  await getOwned(userId, id);
  await prisma.goal.delete({ where: { id } });
}
