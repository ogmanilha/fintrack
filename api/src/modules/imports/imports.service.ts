import type { Category, CategoryType } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/errors.js';
import { getOwned as getOwnedAccount } from '../accounts/accounts.service.js';
import { normalizeText, parseStatement, type ParsedRow } from './parsers.js';
import type { CommitImportInput, PreviewImportInput } from './imports.schemas.js';

export type RowStatus = 'new' | 'duplicate' | 'imported';

/** Palavras-chave → nome da categoria padrão. Só aplicadas se o usuário tiver a categoria do tipo certo. */
const KEYWORD_RULES: [RegExp, string][] = [
  [/\b(salario|folha|proventos|adiantamento salarial)\b/, 'Salário'],
  [/\b(rendimento|rendimentos|dividendo|dividendos|juros|jcp|resgate)\b/, 'Investimentos'],
  [/\b(uber|99app|99 pop|cabify|posto|combustivel|gasolina|shell|ipiranga|estacionamento|pedagio|sem parar|metro|onibus|bilhete unico)\b/, 'Transporte'],
  [/\b(ifood|rappi|mercado|supermercado|padaria|restaurante|lanchonete|acougue|hortifruti|carrefour|pao de acucar|assai|atacadao|burger|pizza|pizzaria|cafe|cafeteria)\b/, 'Alimentação'],
  [/\b(netflix|spotify|prime video|amazon prime|disney|hbo|deezer|youtube premium|apple com bill|icloud|google one|globoplay)\b/, 'Assinaturas'],
  [/\b(farmacia|drogaria|droga raia|drogasil|pague menos|hospital|clinica|laboratorio|unimed|amil|dentista|consulta)\b/, 'Saúde'],
  [/\b(aluguel|condominio|iptu|energia|enel|cemig|copel|sabesp|agua e esgoto|conta de luz|comgas)\b/, 'Moradia'],
  [/\b(escola|faculdade|universidade|mensalidade|curso|udemy|alura|livraria)\b/, 'Educação'],
  [/\b(cinema|ingresso|ingressos|show|teatro|steam|playstation|xbox|nintendo)\b/, 'Lazer'],
  [/\b(shopping|magazine|americanas|mercado livre|mercadolivre|shopee|aliexpress|amazon|renner|riachuelo|zara|shein)\b/, 'Compras'],
];

const DEFAULT_CATEGORY: Record<CategoryType, string> = { INCOME: 'Outras receitas', EXPENSE: 'Outras despesas' };

/** Chave para comparar descrições: sem acentos, números e sufixo de parcela ("UBER TRIP 1234 (1/3)" → "uber trip"). */
function descriptionKey(description: string) {
  return normalizeText(description.replace(/\(\d+\/\d+\)/g, ''))
    .replace(/\d+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function buildCategorySuggester(userId: string) {
  const [categories, history] = await Promise.all([
    prisma.category.findMany({ where: { userId } }),
    prisma.transaction.findMany({
      where: { userId, categoryId: { not: null }, type: { in: ['INCOME', 'EXPENSE'] } },
      select: { description: true, categoryId: true, type: true },
      orderBy: { date: 'desc' },
      take: 3000,
    }),
  ]);

  const byName = new Map(categories.map((c) => [`${c.type}|${normalizeText(c.name)}`, c]));
  const byId = new Map(categories.map((c) => [c.id, c]));

  // Descrição já categorizada pelo usuário antes = melhor sugestão (mais recente vence)
  const learned = new Map<string, string>();
  for (const t of history) {
    const key = `${t.type}|${descriptionKey(t.description)}`;
    if (!learned.has(key)) learned.set(key, t.categoryId!);
  }

  const fallback = (type: CategoryType): Category | undefined =>
    byName.get(`${type}|${normalizeText(DEFAULT_CATEGORY[type])}`) ?? categories.find((c) => c.type === type);

  return (row: ParsedRow, type: CategoryType): string | null => {
    if (row.categoryName) {
      const explicit = byName.get(`${type}|${normalizeText(row.categoryName)}`);
      if (explicit) return explicit.id;
    }
    const desc = normalizeText(row.description);
    const learnedId = learned.get(`${type}|${descriptionKey(row.description)}`);
    if (learnedId && byId.has(learnedId)) return learnedId;

    for (const [regex, name] of KEYWORD_RULES) {
      if (regex.test(desc)) {
        const cat = byName.get(`${type}|${normalizeText(name)}`);
        if (cat) return cat.id;
      }
    }
    return fallback(type)?.id ?? null;
  };
}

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
      categoryId: suggest(row, type),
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
