import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { NotFoundError } from '../../lib/errors.js';
import { cardSummary, isConfiguredCard } from '../cards/cards.service.js';

/**
 * Saldo = saldo inicial + receitas - despesas - transferências enviadas + transferências recebidas.
 * Considera apenas lançamentos pagos (efetivados) e, opcionalmente, até uma data.
 */
export async function computeBalances(userId: string, until?: Date) {
  const dateFilter: Prisma.TransactionWhereInput = until ? { date: { lt: until } } : {};
  const base: Prisma.TransactionWhereInput = { userId, paid: true, ...dateFilter };

  const [byAccountAndType, incoming] = await Promise.all([
    prisma.transaction.groupBy({ by: ['accountId', 'type'], where: base, _sum: { amount: true } }),
    prisma.transaction.groupBy({
      by: ['destinationAccountId'],
      where: { ...base, type: 'TRANSFER', destinationAccountId: { not: null } },
      _sum: { amount: true },
    }),
  ]);

  const balances = new Map<string, number>();
  const add = (id: string, v: number) => balances.set(id, (balances.get(id) ?? 0) + v);

  for (const row of byAccountAndType) {
    const sum = row._sum.amount ?? 0;
    add(row.accountId, row.type === 'INCOME' ? sum : -sum);
  }
  for (const row of incoming) {
    if (row.destinationAccountId) add(row.destinationAccountId, row._sum.amount ?? 0);
  }
  return balances;
}

export async function list(userId: string, includeArchived = false) {
  const [accounts, balances] = await Promise.all([
    prisma.account.findMany({
      where: { userId, ...(includeArchived ? {} : { archived: false }) },
      orderBy: [{ archived: 'asc' }, { createdAt: 'asc' }],
    }),
    computeBalances(userId),
  ]);
  return Promise.all(
    accounts.map(async (a) => ({
      ...a,
      balance: a.initialBalance + (balances.get(a.id) ?? 0),
      // Cartões configurados trazem limite e faturas aberta/a pagar
      card: isConfiguredCard(a) ? await cardSummary(a) : null,
    })),
  );
}

export async function getOwned(userId: string, id: string) {
  const account = await prisma.account.findFirst({ where: { id, userId } });
  if (!account) throw new NotFoundError('Conta');
  return account;
}

export async function get(userId: string, id: string) {
  const account = await getOwned(userId, id);
  const balances = await computeBalances(userId);
  return {
    ...account,
    balance: account.initialBalance + (balances.get(id) ?? 0),
    card: isConfiguredCard(account) ? await cardSummary(account) : null,
  };
}

export function create(userId: string, data: Omit<Prisma.AccountUncheckedCreateInput, 'userId'>) {
  return prisma.account.create({ data: { ...data, userId } });
}

export async function update(userId: string, id: string, data: Prisma.AccountUpdateInput) {
  await getOwned(userId, id);
  return prisma.account.update({ where: { id }, data });
}

export async function remove(userId: string, id: string) {
  await getOwned(userId, id);
  await prisma.account.delete({ where: { id } });
}
