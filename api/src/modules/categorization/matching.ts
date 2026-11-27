import type { RuleMatchType } from '@prisma/client';
import { normalizeText } from '../../lib/text.js';

export interface MatchableRule {
  id: string;
  normalized: string;
  matchType: RuleMatchType;
  categoryId: string;
  categoryType: 'INCOME' | 'EXPENSE';
}

export function ruleMatches(rule: Pick<MatchableRule, 'normalized' | 'matchType'>, normalizedDescription: string) {
  switch (rule.matchType) {
    case 'EQUALS':
      return normalizedDescription === rule.normalized;
    case 'STARTS_WITH':
      return normalizedDescription.startsWith(rule.normalized);
    default:
      return normalizedDescription.includes(rule.normalized);
  }
}

/** Mais específica primeiro: "igual" > "começa com" > "contém"; depois o texto mais longo. */
export function sortRules<T extends Pick<MatchableRule, 'normalized' | 'matchType'>>(rules: T[]) {
  const weight = { EQUALS: 0, STARTS_WITH: 1, CONTAINS: 2 } as const;
  return [...rules].sort((a, b) => weight[a.matchType] - weight[b.matchType] || b.normalized.length - a.normalized.length);
}

export function findRule<T extends MatchableRule>(rules: T[], description: string, type: 'INCOME' | 'EXPENSE') {
  const desc = normalizeText(description);
  return rules.find((r) => r.categoryType === type && ruleMatches(r, desc));
}
