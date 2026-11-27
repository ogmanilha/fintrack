import type { Category, CategoryType } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { normalizeText } from '../../lib/text.js';
import { findRule, sortRules, type MatchableRule } from './matching.js';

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

export type SuggestionSource = 'file' | 'rule' | 'history' | 'keyword' | 'default';

export interface Suggestion {
  categoryId: string | null;
  source: SuggestionSource | null;
  ruleId?: string;
}

/** Chave para comparar descrições: sem acentos, números e sufixo de parcela ("UBER TRIP 1234 (1/3)" → "uber trip"). */
export function descriptionKey(description: string) {
  return normalizeText(description.replace(/\(\d+\/\d+\)/g, ''))
    .replace(/\d+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function loadRules(userId: string): Promise<MatchableRule[]> {
  const rules = await prisma.categoryRule.findMany({
    where: { userId },
    select: { id: true, normalized: true, matchType: true, categoryId: true, category: { select: { type: true } } },
  });
  return sortRules(rules.map(({ category, ...r }) => ({ ...r, categoryType: category.type })));
}

/**
 * Sugere a categoria de um lançamento, nesta ordem:
 * categoria informada no arquivo → regras do usuário → histórico (mesma descrição) → palavras-chave → "Outras".
 */
export async function buildCategorySuggester(userId: string) {
  const [categories, history, rules] = await Promise.all([
    prisma.category.findMany({ where: { userId } }),
    prisma.transaction.findMany({
      where: { userId, categoryId: { not: null }, type: { in: ['INCOME', 'EXPENSE'] } },
      select: { description: true, categoryId: true, type: true },
      orderBy: { date: 'desc' },
      take: 3000,
    }),
    loadRules(userId),
  ]);

  const byName = new Map(categories.map((c) => [`${c.type}|${normalizeText(c.name)}`, c]));
  const byId = new Map(categories.map((c) => [c.id, c]));

  // Descrição já categorizada pelo usuário antes (mais recente vence)
  const learned = new Map<string, string>();
  for (const t of history) {
    const key = `${t.type}|${descriptionKey(t.description)}`;
    if (!learned.has(key)) learned.set(key, t.categoryId!);
  }

  const fallback = (type: CategoryType): Category | undefined =>
    byName.get(`${type}|${normalizeText(DEFAULT_CATEGORY[type])}`) ?? categories.find((c) => c.type === type);

  return (input: { description: string; categoryName?: string }, type: CategoryType): Suggestion => {
    if (input.categoryName) {
      const explicit = byName.get(`${type}|${normalizeText(input.categoryName)}`);
      if (explicit) return { categoryId: explicit.id, source: 'file' };
    }

    const rule = findRule(rules, input.description, type);
    if (rule) return { categoryId: rule.categoryId, source: 'rule', ruleId: rule.id };

    const learnedId = learned.get(`${type}|${descriptionKey(input.description)}`);
    if (learnedId && byId.has(learnedId)) return { categoryId: learnedId, source: 'history' };

    const desc = normalizeText(input.description);
    for (const [regex, name] of KEYWORD_RULES) {
      if (regex.test(desc)) {
        const cat = byName.get(`${type}|${normalizeText(name)}`);
        if (cat) return { categoryId: cat.id, source: 'keyword' };
      }
    }
    const def = fallback(type);
    return def ? { categoryId: def.id, source: 'default' } : { categoryId: null, source: null };
  };
}
