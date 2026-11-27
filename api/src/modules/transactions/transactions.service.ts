import crypto from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { addMonths, monthRange } from '../../lib/dates.js';
import type { CreateTransactionInput, ListTransactionsQuery, UpdateTransactionInput } from './transactions.schemas.js';

const include = {
  account: { select: { id: true, name: true, color: true } },
  destinationAccount: { select: { id: true, name: true, color: true } },
  category: { select: { id: true, name: true, color: true, icon: true, type: true } },
} satisfies Prisma.TransactionInclude;

async function assertRelations(
  userId: string,
  data: { type: string; accountId: string; destinationAccountId?: string | null; categoryId?: string | null },
) {
  const accountIds = [data.accountId, data.destinationAccountId].filter(Boolean) as string[];
  const count = await prisma.account.count({ where: { userId, id: { in: accountIds } } });
  if (count !== new Set(accountIds).size) throw new AppError('Conta não encontrada', 422, 'INVALID_ACCOUNT');

  if (data.type !== 'TRANSFER' && data.categoryId) {
    const category = await prisma.category.findFirst({ where: { id: data.categoryId, userId } });
    if (!category) throw new AppError('Categoria não encontrada', 422, 'INVALID_CATEGORY');
    if (category.type !== data.type) {
      throw new AppError('A categoria não corresponde ao tipo do lançamento', 422, 'CATEGORY_TYPE_MISMATCH');
    }
  }
}

function normalize<T extends { type?: string; categoryId?: string | null; destinationAccountId?: string | null }>(data: T): T {
  if (data.type === 'TRANSFER') return { ...data, categoryId: null };
  if (data.type) return { ...data, destinationAccountId: null };
  return data;
}

export function buildWhere(userId: string, q: Partial<ListTransactionsQuery>): Prisma.TransactionWhereInput {
  const where: Prisma.TransactionWhereInput = { userId };
  const date: Prisma.DateTimeFilter = {};

  if (q.month) {
    const { start, end } = monthRange(q.month);
    date.gte = start;
    date.lt = end;
  }
  if (q.from) date.gte = q.from;
  if (q.to) date.lte = q.to;
  if (Object.keys(date).length) where.date = date;

  if (q.type) where.type = q.type;
  if (q.categoryId) where.categoryId = q.categoryId;
  if (q.paid !== undefined) where.paid = q.paid;
  if (q.accountId) where.OR = [{ accountId: q.accountId }, { destinationAccountId: q.accountId }];
  if (q.search) where.description = { contains: q.search, mode: 'insensitive' };

  return where;
}

export async function list(userId: string, q: ListTransactionsQuery) {
  const where = buildWhere(userId, q);
  const orderBy: Prisma.TransactionOrderByWithRelationInput[] = [{ [q.sort]: q.order }, { createdAt: 'desc' }];

  const [data, total, sums] = await Promise.all([
    prisma.transaction.findMany({
      where,
      include,
      orderBy,
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    prisma.transaction.count({ where }),
    prisma.transaction.groupBy({ by: ['type'], where, _sum: { amount: true } }),
  ]);

  const sumOf = (type: string) => sums.find((s) => s.type === type)?._sum.amount ?? 0;
  const income = sumOf('INCOME');
  const expense = sumOf('EXPENSE');

  return {
    data,
    meta: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) },
    summary: { income, expense, balance: income - expense },
  };
}

export async function get(userId: string, id: string) {
  const tx = await prisma.transaction.findFirst({ where: { id, userId }, include });
  if (!tx) throw new NotFoundError('Lançamento');
  return tx;
}

export async function create(userId: string, input: CreateTransactionInput) {
  const { recurrence, ...raw } = input;
  const data = normalize(raw);
  await assertRelations(userId, data);

  if (!recurrence) {
    return [await prisma.transaction.create({ data: { ...data, userId }, include })];
  }

  const seriesId = crypto.randomUUID();
  const { count, mode } = recurrence;
  const baseAmount = mode === 'INSTALLMENTS' ? Math.floor(data.amount / count) : data.amount;
  // Centavos restantes da divisão vão para a primeira parcela
  const remainder = mode === 'INSTALLMENTS' ? data.amount - baseAmount * count : 0;

  if (baseAmount <= 0) throw new AppError('Valor muito baixo para o número de parcelas', 422, 'INVALID_AMOUNT');

  const rows: Prisma.TransactionCreateManyInput[] = Array.from({ length: count }, (_, i) => ({
    ...data,
    userId,
    description: `${data.description} (${i + 1}/${count})`,
    amount: baseAmount + (i === 0 ? remainder : 0),
    date: addMonths(data.date, i),
    paid: i === 0 ? data.paid : false,
    seriesId,
    installment: i + 1,
    installments: count,
  }));

  await prisma.transaction.createMany({ data: rows });
  return prisma.transaction.findMany({ where: { seriesId }, include, orderBy: { date: 'asc' } });
}

export async function update(userId: string, id: string, input: UpdateTransactionInput) {
  const current = await get(userId, id);
  const data = normalize(input);

  const merged = {
    type: data.type ?? current.type,
    accountId: data.accountId ?? current.accountId,
    destinationAccountId:
      data.destinationAccountId !== undefined ? data.destinationAccountId : current.destinationAccountId,
    categoryId: data.categoryId !== undefined ? data.categoryId : current.categoryId,
  };

  if (merged.type === 'TRANSFER' && !merged.destinationAccountId) {
    throw new AppError('Informe a conta de destino', 422, 'VALIDATION_ERROR');
  }
  if (merged.type === 'TRANSFER' && merged.destinationAccountId === merged.accountId) {
    throw new AppError('A conta de destino deve ser diferente da origem', 422, 'VALIDATION_ERROR');
  }
  if (merged.type !== 'TRANSFER' && !merged.categoryId) {
    throw new AppError('Informe a categoria', 422, 'VALIDATION_ERROR');
  }
  await assertRelations(userId, merged);

  return prisma.transaction.update({ where: { id }, data, include });
}

export async function remove(userId: string, id: string, scope: 'single' | 'series') {
  const tx = await get(userId, id);
  if (scope === 'series' && tx.seriesId) {
    const { count } = await prisma.transaction.deleteMany({ where: { userId, seriesId: tx.seriesId } });
    return count;
  }
  await prisma.transaction.delete({ where: { id } });
  return 1;
}

const TYPE_LABEL: Record<string, string> = { INCOME: 'Receita', EXPENSE: 'Despesa', TRANSFER: 'Transferência' };

function csvCell(value: unknown) {
  const s = value === null || value === undefined ? '' : String(value);
  // Protege contra CSV injection em planilhas, sem afetar números negativos (ex.: -123,45)
  const isNumber = /^-?\d+(,\d+)?$/.test(s);
  const safe = !isNumber && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function exportCsv(userId: string, q: Partial<ListTransactionsQuery>) {
  const rows = await prisma.transaction.findMany({
    where: buildWhere(userId, q),
    include,
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  });

  const header = ['Data', 'Descrição', 'Tipo', 'Categoria', 'Conta', 'Conta destino', 'Valor', 'Pago', 'Observações'];
  const lines = rows.map((t) =>
    [
      t.date.toISOString().slice(0, 10),
      t.description,
      TYPE_LABEL[t.type],
      t.category?.name,
      t.account.name,
      t.destinationAccount?.name,
      ((t.type === 'EXPENSE' ? -t.amount : t.amount) / 100).toFixed(2).replace('.', ','),
      t.paid ? 'Sim' : 'Não',
      t.notes,
    ]
      .map(csvCell)
      .join(';'),
  );

  // BOM para o Excel reconhecer UTF-8
  return '﻿' + [header.join(';'), ...lines].join('\n');
}
