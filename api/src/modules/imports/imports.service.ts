import type { CategoryType } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { getOwned as getOwnedAccount } from '../accounts/accounts.service.js';
import { buildCategorySuggester } from '../categorization/suggester.js';
import { parseStatement } from './parsers.js';
import type { CommitImportInput, PreviewImportInput } from './imports.schemas.js';

export type RowStatus = 'new' | 'duplicate' | 'imported';

export async function preview(userId: string, input: PreviewImportInput) {
  const account = await getOwnedAccount(userId, input.accountId);
  const parsed = parseStatement(input.content, { mapping: input.mapping, invertSigns: input.invertSigns });
  const suggest = await buildCategorySuggester(userId);

  const dates = parsed.rows.map((r) => r.date).sort();
  const [alreadyImported, existing] = parsed.rows.length
    ? await Promise.all([
        prisma.transaction.findMany({
          where: { accountId: account.id, externalId: { in: parsed.rows.map((r) => r.externalId) } },
          select: { externalId: true },
        }),
        prisma.transaction.findMany({
          where: {
            accountId: account.id,
            externalId: null,
            type: { in: ['INCOME', 'EXPENSE'] },
            date: { gte: new Date(`${dates[0]}T00:00:00.000Z`), lte: new Date(`${dates.at(-1)}T23:59:59.999Z`) },
          },
          select: { date: true, amount: true, type: true },
        }),
      ])
    : [[], []];

  const importedIds = new Set(alreadyImported.map((t) => t.externalId));
  // Lançamentos digitados manualmente com mesma data, tipo e valor: possível duplicado
  const manual = new Map<string, number>();
  for (const t of existing) {
    const key = `${t.date.toISOString().slice(0, 10)}|${t.type}|${t.amount}`;
    manual.set(key, (manual.get(key) ?? 0) + 1);
  }

  let income = 0;
  let expense = 0;
  const counts: Record<RowStatus, number> = { new: 0, duplicate: 0, imported: 0 };

  const rows = parsed.rows.map((row) => {
    const suggestion = suggest(row, row.amount >= 0 ? 'INCOME' : 'EXPENSE');
    const type: CategoryType = row.amount >= 0 ? 'INCOME' : 'EXPENSE';
    const amount = Math.abs(row.amount);
    let status: RowStatus = 'new';
    if (importedIds.has(row.externalId)) status = 'imported';
    else {
      const key = `${row.date}|${type}|${amount}`;
      const n = manual.get(key) ?? 0;
      if (n > 0) {
        status = 'duplicate';
        manual.set(key, n - 1);
      }
    }
    counts[status]++;
    if (status === 'new') {
      if (type === 'INCOME') income += amount;
      else expense += amount;
    }
    return {
      line: row.line,
      date: row.date,
      description: row.description,
      amount,
      type,
      categoryId: suggestion.categoryId,
      categorySource: suggestion.source,
      externalId: row.externalId,
      status,
    };
  });

  return {
    format: parsed.format,
    filename: input.filename ?? null,
    account: { id: account.id, name: account.name },
    columns: parsed.columns ?? null,
    warnings: parsed.warnings,
    summary: { total: rows.length, ...counts, income, expense },
    rows,
  };
}

export async function commit(userId: string, input: CommitImportInput) {
  const account = await getOwnedAccount(userId, input.accountId);
  if (account.archived) throw new AppError('Não é possível importar para uma conta arquivada', 422, 'ARCHIVED_ACCOUNT');

  const categories = await prisma.category.findMany({
    where: { userId, id: { in: [...new Set(input.rows.map((r) => r.categoryId))] } },
  });
  const types = new Map(categories.map((c) => [c.id, c.type]));

  input.rows.forEach((row, i) => {
    const type = types.get(row.categoryId);
    if (!type) throw new AppError(`Categoria não encontrada (item ${i + 1})`, 422, 'INVALID_CATEGORY');
    if (type !== row.type) {
      throw new AppError(`A categoria não corresponde ao tipo do lançamento "${row.description}"`, 422, 'CATEGORY_TYPE_MISMATCH');
    }
  });

  // A restrição única (accountId, externalId) descarta o que já foi importado antes
  const { count } = await prisma.transaction.createMany({
    data: input.rows.map((row) => ({
      userId,
      accountId: account.id,
      type: row.type,
      description: row.description,
      amount: row.amount,
      date: new Date(`${row.date}T12:00:00.000Z`),
      paid: true,
      categoryId: row.categoryId,
      externalId: row.externalId ?? null,
    })),
    skipDuplicates: true,
  });

  return { imported: count, skipped: input.rows.length - count };
}
