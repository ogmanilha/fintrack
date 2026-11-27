const currencyFormatters = new Map<string, Intl.NumberFormat>()

let appCurrency = 'BRL'
export const setAppCurrency = (c: string) => {
  appCurrency = c
}

export function formatMoney(cents: number, currency = appCurrency) {
  let f = currencyFormatters.get(currency)
  if (!f) {
    f = new Intl.NumberFormat('pt-BR', { style: 'currency', currency })
    currencyFormatters.set(currency, f)
  }
  return f.format(cents / 100)
}

/** Datas da API vêm em UTC; exibimos sempre a parte de data em UTC para evitar deslocamento de fuso. */
export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' }) {
  return new Intl.DateTimeFormat('pt-BR', { ...opts, timeZone: 'UTC' }).format(new Date(iso))
}

export function toDateInput(iso: string) {
  return iso.slice(0, 10)
}

export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function currentMonth() {
  return today().slice(0, 7)
}

export function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function monthLabel(month: string, style: 'long' | 'short' = 'long') {
  const [y, m] = month.split('-').map(Number)
  const label = new Intl.DateTimeFormat('pt-BR', {
    month: style,
    year: style === 'long' ? 'numeric' : '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, 1)))
  return label.charAt(0).toUpperCase() + label.slice(1).replace('.', '')
}

export function percentChange(current: number, previous: number) {
  if (!previous) return null
  return ((current - previous) / Math.abs(previous)) * 100
}

export const ACCOUNT_TYPE_LABEL: Record<string, string> = {
  CHECKING: 'Conta corrente',
  SAVINGS: 'Poupança',
  CREDIT_CARD: 'Cartão de crédito',
  CASH: 'Dinheiro',
  INVESTMENT: 'Investimento',
  OTHER: 'Outro',
}

export const TRANSACTION_TYPE_LABEL: Record<string, string> = {
  INCOME: 'Receita',
  EXPENSE: 'Despesa',
  TRANSFER: 'Transferência',
}

export const COLOR_PALETTE = [
  '#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#ef4444', '#f97316',
  '#f59e0b', '#84cc16', '#22c55e', '#10b981', '#14b8a6', '#0ea5e9',
  '#3b82f6', '#64748b',
]
