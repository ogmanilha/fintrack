import type { RuleMatchType } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { normalizeText } from '../../lib/text.js';
import { ruleMatches } from './matching.js';
import { buildCategorySuggester } from './suggester.js';
import type { RuleInput } from './rules.schemas.js';

const categorySelect = { id: true, name: true, color: true, icon: true, type: true } as const;

async function getCategory(userId: string, categoryId: string) {
  const category = await prisma.category.findFirst({ where: { id: categoryId, userId } });
  if (!category) throw new AppError('Categoria não encontrada', 422, 'INVALID_CATEGORY');
  return category;
}

async function getOwned(userId: string, id: string) {
  const rule = await prisma.categoryRule.findFirst({ where: { id, userId }, include: { category: { select: categorySelect } } });
  if (!rule) throw new NotFoundError('Regra');
  return rule;
}

/** Lançamentos (do tipo da categoria) cuja descrição corresponde à regra. */
async function matchingTransactions(
  userId: string,
  rule: { normalized: string; matchType: RuleMatchType; categoryId: string },
  type: 'INCOME' | 'EXPENSE',
) {
  const txs = await prisma.transaction.findMany({
    where: { userId, type },
    select: { id: true, description: true, categoryId: true },
    orderBy: { date: 'desc' },
  });
  const matches = txs.filter((t) => ruleMatches(rule, normalizeText(t.description)));
  return { matches, toUpdate: matches.filter((t) => t.categoryId !== rule.categoryId) };
}

export async function list(userId: string) {
  const rules = await prisma.categoryRule.findMany({
    where: { userId },
    include: { category: { select: categorySelect } },
    orderBy: [{ createdAt: 'desc' }],
  });
  const txs = rules.length
    ? await prisma.transaction.findMany({
        where: { userId, type: { in: ['INCOME', 'EXPENSE'] } },
        select: { description: true, categoryId: true, type: true },
      })
    : [];
  const normalized = txs.map((t) => ({ ...t, desc: normalizeText(t.description) }));

  return rules.map(({ normalized: n, ...rule }) => {
    const matches = normalized.filter((t) => t.type === rule.category.type && ruleMatches({ normalized: n, matchType: rule.matchType }, t.desc));
    return {
      ...rule,
      matchCount: matches.length,
      pendingCount: matches.filter((t) => t.categoryId !== rule.categoryId).length,
    };
  });
}

/** Simula a regra sem gravar: quantos lançamentos correspondem e exemplos. */
export async function preview(userId: string, input: RuleInput) {
  const category = await getCategory(userId, input.categoryId);
  const { matches, toUpdate } = await matchingTransactions(
    userId,
    { normalized: normalizeText(input.pattern), matchType: input.matchType, categoryId: category.id },
    category.type,
  );
  return {
    matchCount: matches.length,
    pendingCount: toUpdate.length,
    examples: [...new Set(matches.map((m) => m.description))].slice(0, 5),
  };
}

export async function apply(userId: string, id: string) {
  const rule = await getOwned(userId, id);
  const { toUpdate } = await matchingTransactions(userId, rule, rule.category.type);
  if (toUpdate.length === 0) return { updated: 0 };
  const { count } = await prisma.transaction.updateMany({
    where: { userId, id: { in: toUpdate.map((t) => t.id) } },
    data: { categoryId: rule.categoryId },
  });
  return { updated: count };
}

export async function create(userId: string, input: RuleInput & { applyToExisting?: boolean }) {
  await getCategory(userId, input.categoryId);
  const normalized = normalizeText(input.pattern);
  const exists = await prisma.categoryRule.findFirst({ where: { userId, normalized, matchType: input.matchType } });
  if (exists) throw new AppError('Já existe uma regra com esse texto', 409, 'CONFLICT');

  const rule = await prisma.categoryRule.create({
    data: { userId, pattern: input.pattern, normalized, matchType: input.matchType, categoryId: input.categoryId },
    include: { category: { select: categorySelect } },
  });
  const applied = input.applyToExisting ? (await apply(userId, rule.id)).updated : 0;
  const { normalized: _n, ...rest } = rule;
  return { ...rest, applied };
}

export async function update(userId: string, id: string, input: Partial<RuleInput>) {
  await getOwned(userId, id);
  if (input.categoryId) await getCategory(userId, input.categoryId);
  const rule = await prisma.categoryRule.update({
    where: { id },
    data: { ...input, ...(input.pattern ? { normalized: normalizeText(input.pattern) } : {}) },
    include: { category: { select: categorySelect } },
  });
  const { normalized: _n, ...rest } = rule;
  return rest;
}

export async function remove(userId: string, id: string) {
  await getOwned(userId, id);
  await prisma.categoryRule.delete({ where: { id } });
}

export async function suggest(userId: string, description: string, type: 'INCOME' | 'EXPENSE') {
  const suggester = await buildCategorySuggester(userId);
  const result = suggester({ description }, type);
  // "Outras ..." não é uma sugestão útil para o formulário
  return result.source === 'default' ? { categoryId: null, source: null } : result;
}
