import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CheckCircle2, CreditCard, Info, TrendingDown } from 'lucide-react'
import { useForecast } from '@/hooks/queries'
import { cn } from '@/lib/cn'
import { formatDate, formatMoney, today } from '@/lib/format'
import type { ForecastEvent, ForecastMode } from '@/lib/types'
import { EmptyState, Money, PageHeader, Skeleton } from '@/components/ui/misc'
import { ForecastChart } from '@/components/ForecastChart'

const HORIZONS = [30, 60, 90] as const
const ddmm = (d: string) => formatDate(d, { day: '2-digit', month: '2-digit' })

function dayHeading(date: string) {
  const t = today()
  const tomorrow = new Date(Date.parse(`${t}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
  if (date === t) return 'Hoje'
  if (date === tomorrow) return 'Amanhã'
  const label = formatDate(date, { weekday: 'long', day: '2-digit', month: 'short' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

function eventLink(e: ForecastEvent) {
  if (e.statement) return `/accounts/${e.statement.accountId}/faturas?mes=${e.statement.month}`
  const month = (e.originalDate ?? e.date).slice(0, 7)
  return `/transactions?month=${month}&search=${encodeURIComponent(e.description)}`
}

function EventIcon({ e }: { e: ForecastEvent }) {
  const [Icon, cls] =
    e.kind === 'CARD_STATEMENT'
      ? [CreditCard, 'bg-violet-100 text-violet-600 dark:bg-violet-500/15']
      : e.amount >= 0
        ? [ArrowDownLeft, 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15']
        : [ArrowUpRight, 'bg-rose-100 text-rose-600 dark:bg-rose-500/15']
  return (
    <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', cls)}>
      <Icon className="h-4 w-4" />
    </span>
  )
}

function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: [T, string][]
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="tablist" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={String(v)}
          type="button"
          role="tab"
          aria-selected={value === v}
          onClick={() => onChange(v)}
          className={cn('rounded-md px-3 py-1.5 text-sm font-medium', value === v ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500')}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

export default function ForecastPage() {
  const [params, setParams] = useSearchParams()
  const days = (HORIZONS as readonly number[]).includes(Number(params.get('dias'))) ? Number(params.get('dias')) : 60
  const mode: ForecastMode = params.get('modo') === 'media' ? 'average' : 'scheduled'
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const { data, isLoading, isFetching } = useForecast(days, mode)
  const [showAll, setShowAll] = useState(false)

  // Eventos agrupados por dia, com o saldo previsto ao fim de cada dia
  const groups = data
    ? [...new Set(data.events.map((e) => e.date))].map((date) => ({
        date,
        events: data.events.filter((e) => e.date === date),
        balance: data.daily.find((d) => d.date === date)?.balance ?? 0,
      }))
    : []
  const visibleGroups = showAll ? groups : groups.slice(0, 8)

  return (
    <>
      <PageHeader title="Previsão de saldo" description="Como seu saldo deve evoluir com o que já está agendado." />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Segmented
          label="Período"
          value={days}
          options={HORIZONS.map((d) => [d, `${d} dias`])}
          onChange={(d) => setParam('dias', d === 60 ? null : String(d))}
        />
        <Segmented
          label="Modo"
          value={mode}
          options={[
            ['scheduled', 'Só agendados'],
            ['average', 'Com média dos últimos 3 meses'],
          ]}
          onChange={(m) => setParam('modo', m === 'average' ? 'media' : null)}
        />
      </div>

      {isLoading || !data ? (
        <div className="space-y-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-80" />
        </div>
      ) : (
        <div className={cn('space-y-6 transition-opacity', isFetching && 'opacity-70')}>
          {data.summary.firstNegative ? (
            <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-500/10 dark:text-rose-300">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <p>
                Seu saldo previsto fica <strong>negativo em {ddmm(data.summary.firstNegative.date)}</strong> ({formatMoney(data.summary.firstNegative.balance)})
                {data.summary.lowest.balance < data.summary.firstNegative.balance && (
                  <> e chega a {formatMoney(data.summary.lowest.balance)} em {ddmm(data.summary.lowest.date)}</>
                )}
                . Antecipe receitas, adie despesas ou transfira de outra conta.
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-500/10 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              Seu saldo previsto fica positivo nos próximos {data.days} dias.
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="forecast-kpis">
            {(
              [
                ['Saldo atual', data.startingBalance, `em ${data.accounts.length} conta(s), sem cartões`],
                [`Saldo em ${ddmm(data.to)}`, data.summary.endBalance, `${data.days} dias à frente`],
                ['Menor saldo', data.summary.lowest.balance, `em ${ddmm(data.summary.lowest.date)}`],
                ['Entradas − saídas', data.summary.totalIn - data.summary.totalOut, `+${formatMoney(data.summary.totalIn)} / −${formatMoney(data.summary.totalOut)}`],
              ] as const
            ).map(([label, value, hint]) => (
              <div key={label} className="card p-5">
                <p className="text-sm font-medium text-slate-500">{label}</p>
                <Money cents={value} className={cn('mt-2 block text-2xl font-bold', value < 0 && 'text-rose-600')} />
                <p className="mt-1 text-xs text-slate-500">{hint}</p>
              </div>
            ))}
          </div>

          <section className="card min-w-0 p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Saldo previsto dia a dia</h2>
              {data.averages && (
                <p className="flex items-center gap-1 text-xs text-slate-500" data-testid="forecast-averages">
                  <Info className="h-3.5 w-3.5" />
                  Inclui média diária de +{formatMoney(data.averages.dailyIncome)} e −{formatMoney(data.averages.dailyExpense)} (lançamentos avulsos dos
                  últimos {data.averages.windowDays} dias)
                </p>
              )}
            </div>
            <div className="h-72" data-testid="forecast-chart">
              <ForecastChart daily={data.daily} />
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-800">
              <h2 className="font-semibold">Próximos eventos</h2>
              <span className="text-xs text-slate-500">{data.events.length} evento(s)</span>
            </div>
            {groups.length === 0 ? (
              <EmptyState
                icon={<TrendingDown className="h-5 w-5" />}
                title="Nada agendado no período"
                description="Lance despesas pendentes, parcelamentos ou repetições para vê-los aqui — ou use o modo com média."
              />
            ) : (
              <>
                <ol className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="forecast-events">
                  {visibleGroups.map((g) => (
                    <li key={g.date} className="px-5 py-3">
                      <div className="mb-2 flex items-center justify-between text-xs">
                        <span className="font-semibold tracking-wide text-slate-500 uppercase">{dayHeading(g.date)}</span>
                        <span className="text-slate-500">
                          Saldo previsto{' '}
                          <Money cents={g.balance} className={cn('font-semibold', g.balance < 0 ? 'text-rose-600' : 'text-slate-900 dark:text-slate-100')} />
                        </span>
                      </div>
                      <ul className="space-y-1">
                        {g.events.map((e, i) => (
                          <li key={`${e.transactionId ?? e.statement?.month}-${i}`}>
                            <Link to={eventLink(e)} className="flex items-center gap-3 rounded-lg px-2 py-1.5 -mx-2 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                              <EventIcon e={e} />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium">{e.description}</p>
                                <p className="truncate text-xs text-slate-500">
                                  {e.accountName}
                                  {e.originalDate && <span className="ml-1 font-medium text-rose-600">· atrasada desde {ddmm(e.originalDate)}</span>}
                                </p>
                              </div>
                              <Money
                                cents={e.amount}
                                signed
                                className={cn('text-sm font-semibold', e.amount >= 0 ? 'text-emerald-600' : 'text-rose-600')}
                              />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ol>
                {groups.length > visibleGroups.length && (
                  <button
                    type="button"
                    onClick={() => setShowAll(true)}
                    className="w-full border-t border-slate-200 py-2.5 text-sm font-medium text-brand-600 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                  >
                    Ver todos os {groups.length} dias com eventos
                  </button>
                )}
              </>
            )}
          </section>

          <p className="text-xs text-slate-500">
            Considera contas correntes, poupança, dinheiro e investimentos. Compras no cartão entram pelas faturas (fechada, aberta e futuras com
            parcelas), no vencimento. Pendências atrasadas há até 90 dias contam como se fossem pagas hoje.
          </p>
        </div>
      )}
    </>
  )
}
