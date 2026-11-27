import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AlertCircle, ArrowRight, Bell, CheckCheck, Clock, CreditCard, PiggyBank, Settings, TrendingDown } from 'lucide-react'
import { toast } from 'sonner'
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications, useTogglePaid } from '@/hooks/queries'
import { cn } from '@/lib/cn'
import { formatMoney } from '@/lib/format'
import { notificationDetail, notificationLink, notificationTitle } from '@/lib/notifications'
import type { AppNotification } from '@/lib/types'
import { Button } from './ui/Button'
import { Money, Spinner } from './ui/misc'

function NotificationItem({ n, onOpen }: { n: AppNotification; onOpen: (n: AppNotification, pay?: boolean) => void }) {
  const togglePaid = useTogglePaid()
  const { text, tone } = notificationDetail(n)
  const danger = tone === 'danger'
  const Icon = n.statement ? CreditCard : n.budget ? PiggyBank : n.forecast ? TrendingDown : danger ? AlertCircle : Clock

  return (
    <li
      className={cn('relative flex gap-3 px-4 py-3', !n.read && 'bg-brand-50 dark:bg-brand-500/5')}
      data-testid="notification-item"
    >
      {!n.read && <span className="absolute top-4 left-1.5 h-1.5 w-1.5 rounded-full bg-brand-600" aria-label="Não lida" />}
      <span
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
          danger ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/15' : 'bg-amber-100 text-amber-600 dark:bg-amber-500/15',
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => onOpen(n)} className="block w-full text-left">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-medium">{notificationTitle(n)}</span>
            <Money cents={n.amount} className={cn('shrink-0 text-sm font-semibold', n.amount < 0 && 'text-rose-600')} />
          </span>
          <span className={cn('block truncate text-xs font-medium', danger ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400')}>
            {text}
          </span>
        </button>
        {n.budget || n.forecast ? (
          <Button size="sm" variant="ghost" className="-ml-2 mt-1 h-7 px-2 text-xs text-brand-600" onClick={() => onOpen(n)}>
            <ArrowRight className="h-3.5 w-3.5" /> {n.budget ? 'Ver orçamentos' : 'Ver previsão'}
          </Button>
        ) : n.statement ? (
          <Button size="sm" variant="ghost" className="-ml-2 mt-1 h-7 px-2 text-xs text-brand-600" onClick={() => onOpen(n, true)}>
            <CreditCard className="h-3.5 w-3.5" /> Pagar fatura
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            className="-ml-2 mt-1 h-7 px-2 text-xs text-brand-600"
            loading={togglePaid.isPending}
            onClick={() =>
              togglePaid.mutate(
                { id: n.transaction!.id, paid: true },
                { onSuccess: () => toast.success(`"${n.transaction!.description}" marcada como paga`) },
              )
            }
          >
            <CheckCheck className="h-3.5 w-3.5" /> Marcar como pago
          </Button>
        )}
      </div>
    </li>
  )
}

export function NotificationBell({ className }: { className?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { data, isLoading } = useNotifications()
  const markRead = useMarkNotificationRead()
  const markAll = useMarkAllNotificationsRead()

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const unread = data?.unreadCount ?? 0
  const overdue = data?.items.filter((n) => n.type === 'BILL_OVERDUE') ?? []
  const dueSoon = data?.items.filter((n) => n.type === 'BILL_DUE_SOON') ?? []
  const alerts = data?.items.filter((n) => n.kind === 'BUDGET' || n.kind === 'FORECAST') ?? []

  const openNotification = (n: AppNotification, pay = false) => {
    if (!n.read) markRead.mutate(n.id)
    setOpen(false)
    navigate(notificationLink(n, pay))
  }

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread ? `Notificações, ${unread} não lida(s)` : 'Notificações'}
        className="relative rounded-lg p-2 text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span
            className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] leading-none font-bold text-white ring-2 ring-white dark:ring-slate-900"
            data-testid="notification-badge"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notificações"
          className="card fixed inset-x-4 top-16 z-50 flex max-h-[min(36rem,80vh)] flex-col overflow-hidden shadow-xl lg:inset-x-auto lg:top-4 lg:left-[16.5rem] lg:w-[26rem]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div>
              <h2 className="font-semibold">Notificações</h2>
              {data && data.items.length > 0 && (
                <p className="text-xs text-slate-500">
                  {data.summary.overdue.count > 0 && (
                    <span className="block text-rose-600 dark:text-rose-400">
                      {data.summary.overdue.count} vencida(s) · {formatMoney(data.summary.overdue.amount)}
                    </span>
                  )}
                  {data.summary.dueSoon.count > 0 && (
                    <span className="block">
                      {data.summary.dueSoon.count} a vencer · {formatMoney(data.summary.dueSoon.amount)}
                    </span>
                  )}
                  {data.summary.alerts > 0 && <span className="block">{data.summary.alerts} aviso(s) de orçamento/saldo</span>}
                </p>
              )}
            </div>
            {unread > 0 && (
              <Button size="sm" variant="ghost" className="text-xs" loading={markAll.isPending} onClick={() => markAll.mutate()}>
                Marcar todas como lidas
              </Button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto">
            {isLoading ? (
              <div className="flex justify-center py-10">
                <Spinner />
              </div>
            ) : !data?.items.length ? (
              <div className="px-6 py-10 text-center">
                <p className="text-2xl">🎉</p>
                <p className="mt-2 font-medium">Nada precisando de atenção</p>
                <p className="mt-1 text-sm text-slate-500">Avisamos sobre contas a vencer, orçamentos perto do limite e saldo previsto negativo.</p>
              </div>
            ) : (
              <>
                {[
                  ['Vencidas', overdue],
                  ['A vencer', dueSoon],
                  ['Avisos', alerts],
                ].map(([label, list]) =>
                  (list as AppNotification[]).length ? (
                    <section key={label as string}>
                      <h3 className="bg-slate-50 px-4 py-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:bg-slate-900/60">
                        {label as string}
                      </h3>
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(list as AppNotification[]).map((n) => (
                          <NotificationItem key={n.id} n={n} onOpen={openNotification} />
                        ))}
                      </ul>
                    </section>
                  ) : null,
                )}
              </>
            )}
          </div>

          <Link
            to="/profile#notificacoes"
            onClick={() => setOpen(false)}
            className="flex items-center gap-1.5 border-t border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-500 hover:text-brand-600 dark:border-slate-800"
          >
            <Settings className="h-3.5 w-3.5" /> Configurar notificações
          </Link>
        </div>
      )}
    </div>
  )
}
