import type { AppNotification } from './types'
import { formatMoney } from './format'
import { isPushActive } from './push'

export function dueLabel(daysUntilDue: number) {
  if (daysUntilDue < -1) return `Venceu há ${-daysUntilDue} dias`
  if (daysUntilDue === -1) return 'Venceu ontem'
  if (daysUntilDue === 0) return 'Vence hoje'
  if (daysUntilDue === 1) return 'Vence amanhã'
  return `Vence em ${daysUntilDue} dias`
}

const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`

/** Título curto do alerta. */
export function notificationTitle(n: AppNotification) {
  if (n.statement) return `Fatura ${n.statement.accountName} · ${n.statement.label}`
  if (n.budget) return `Orçamento de ${n.budget.categoryName}`
  if (n.forecast) return 'Saldo previsto negativo'
  const t = n.transaction!
  const installment = t.installments && !t.description.includes(`(${t.installment}/`) ? ` (${t.installment}/${t.installments})` : ''
  return t.description + installment
}

export const notificationAccount = (n: AppNotification) => n.statement?.accountName ?? n.transaction?.account.name ?? ''

/** Linha de detalhe e tom (cor) do alerta. */
export function notificationDetail(n: AppNotification): { text: string; tone: 'danger' | 'warning' } {
  if (n.budget) {
    const b = n.budget
    return n.type === 'BUDGET_EXCEEDED'
      ? { text: `Estourado · ${b.percentage.toLocaleString('pt-BR')}% de ${formatMoney(b.limit)}`, tone: 'danger' }
      : { text: `${b.percentage.toLocaleString('pt-BR')}% de ${formatMoney(b.limit)} usados`, tone: 'warning' }
  }
  if (n.forecast) return { text: `Fica negativo em ${ddmm(n.forecast.date)}`, tone: 'danger' }
  return {
    text: `${dueLabel(n.daysUntilDue)} · ${notificationAccount(n)}`,
    tone: n.type === 'BILL_OVERDUE' ? 'danger' : 'warning',
  }
}

/** Para onde levar o usuário ao abrir o alerta. */
export function notificationLink(n: AppNotification, pay = false) {
  if (n.statement) return `/accounts/${n.statement.accountId}/faturas?mes=${n.statement.month}${pay ? '&pagar=1' : ''}`
  if (n.budget) return '/budgets'
  if (n.forecast) return '/forecast?dias=30'
  return `/transactions?month=${n.dueDate.slice(0, 7)}&search=${encodeURIComponent(n.transaction!.description)}`
}

export function notificationText(n: AppNotification) {
  if (n.budget || n.forecast) {
    return { title: notificationTitle(n), body: notificationDetail(n).text + (n.forecast ? ` (${formatMoney(n.forecast.balance)})` : '') }
  }
  return {
    title: `${notificationTitle(n)} — ${dueLabel(n.daysUntilDue).toLowerCase()}`,
    body: `${formatMoney(n.amount)} · ${notificationAccount(n)}`,
  }
}

/* Notificações do navegador (só enquanto o app está aberto; preferência por dispositivo) */
const ENABLED_KEY = 'ft-browser-notify'
const SHOWN_KEY = 'ft-notified-ids'

export const browserNotificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window

export function isBrowserNotifyEnabled() {
  try {
    return localStorage.getItem(ENABLED_KEY) === '1'
  } catch {
    return false
  }
}

export function setBrowserNotifyEnabled(enabled: boolean) {
  try {
    localStorage.setItem(ENABLED_KEY, enabled ? '1' : '0')
  } catch {
    /* storage indisponível */
  }
}

/** Mostra cada alerta não lido uma única vez por dispositivo. Mais de 3 novos viram um resumo. */
export function showBrowserNotifications(items: AppNotification[]) {
  if (!browserNotificationsSupported() || !isBrowserNotifyEnabled() || Notification.permission !== 'granted') return
  if (isPushActive()) return // o push já entrega os alertas (inclusive com o app fechado)
  let shown: string[] = []
  try {
    shown = JSON.parse(localStorage.getItem(SHOWN_KEY) ?? '[]')
  } catch {
    shown = []
  }
  const fresh = items.filter((n) => !n.read && !shown.includes(n.id))
  if (fresh.length === 0) return

  if (fresh.length > 3) {
    const overdue = fresh.filter((n) => n.type === 'BILL_OVERDUE').length
    new Notification('FinTrack — contas a pagar', {
      body: `${fresh.length} contas precisam de atenção${overdue ? ` (${overdue} vencida(s))` : ''}.`,
      icon: '/favicon.svg',
      tag: 'ft-summary',
    })
  } else {
    for (const n of fresh) {
      const { title, body } = notificationText(n)
      new Notification(title, { body, icon: '/favicon.svg', tag: n.id })
    }
  }
  try {
    localStorage.setItem(SHOWN_KEY, JSON.stringify([...shown, ...fresh.map((n) => n.id)].slice(-300)))
  } catch {
    /* storage indisponível */
  }
}
