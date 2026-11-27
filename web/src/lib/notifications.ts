import type { AppNotification } from './types'
import { formatMoney } from './format'

export function dueLabel(daysUntilDue: number) {
  if (daysUntilDue < -1) return `Venceu há ${-daysUntilDue} dias`
  if (daysUntilDue === -1) return 'Venceu ontem'
  if (daysUntilDue === 0) return 'Vence hoje'
  if (daysUntilDue === 1) return 'Vence amanhã'
  return `Vence em ${daysUntilDue} dias`
}

export function notificationText(n: AppNotification) {
  const t = n.transaction
  const installment = t.installments ? ` (${t.installment}/${t.installments})` : ''
  const description = t.description.includes(`(${t.installment}/`) ? t.description : t.description + installment
  return { title: `${description} — ${dueLabel(n.daysUntilDue).toLowerCase()}`, body: `${formatMoney(t.amount)} · ${t.account.name}` }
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
