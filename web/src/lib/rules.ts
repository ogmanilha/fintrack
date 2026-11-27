import type { RuleMatchType } from './types'

/** Mesma normalização da API: minúsculas, sem acentos e pontuação. */
export function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function ruleMatches(pattern: string, matchType: RuleMatchType, description: string) {
  const p = normalizeText(pattern)
  const d = normalizeText(description)
  if (!p) return false
  if (matchType === 'EQUALS') return d === p
  if (matchType === 'STARTS_WITH') return d.startsWith(p)
  return d.includes(p)
}

/**
 * Sugere o texto da regra a partir de uma descrição: o trecho contínuo do início com até
 * duas palavras significativas (sem números). Contínuo para que "contém" sempre corresponda.
 */
export function suggestPattern(description: string) {
  const tokens = normalizeText(description.replace(/\(\d+\/\d+\)/g, '')).split(' ')
  const taken: string[] = []
  let meaningful = 0
  for (const token of tokens) {
    if (/^\d+$/.test(token) && taken.length) break
    taken.push(token)
    if (token.length > 1) meaningful++
    if (meaningful === 2) break
  }
  return taken.join(' ')
}

export const MATCH_TYPE_LABEL: Record<RuleMatchType, string> = {
  CONTAINS: 'contém',
  STARTS_WITH: 'começa com',
  EQUALS: 'é igual a',
}

export const SOURCE_LABEL: Record<string, string> = {
  rule: 'regra',
  history: 'histórico',
  keyword: 'palavra-chave',
  file: 'arquivo',
}
