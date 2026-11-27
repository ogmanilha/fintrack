import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import {
  Area, AreaChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { AlertCircle, ArrowDownRight, ArrowUpRight, CalendarClock, Clock, Plus, Scale, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useDashboard, useForecast, useNotifications } from '@/hooks/queries'
import { ForecastChart } from '@/components/ForecastChart'
import { formatDate } from '@/lib/format'
import { currentMonth, formatMoney, monthLabel, percentChange } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Transaction } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { EmptyState, Money, MonthPicker, PageHeader, ProgressBar, Skeleton } from '@/components/ui/misc'
import { CompactTransactionRow } from '@/components/TransactionRow'
import { TransactionFormModal } from '@/components/TransactionForm'

const INCOME_COLOR = '#10b981'
const EXPENSE_COLOR = '#f43f5e'
const AXIS_COLOR = '#94a3b8'

function StatCard({
  label,
  value,
  icon,
  tone,
  change,
  invertChange,
  footer,
}: {
  label: string
  value: number
  icon: ReactNode
  tone: string
  change?: number | null
  invertChange?: boolean
  footer?: ReactNode
}) {
  const good = change != null && (invertChange ? change <= 0 : change >= 0)
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
        <span className={cn('rounded-lg p-2', tone)}>{icon}</span>
      </div>
      <Money cents={value} className="mt-3 block text-2xl font-bold tracking-tight" />
      <div className="mt-2 flex items-center gap-1 text-xs text-slate-500">
        {change != null && (
          <span className={cn('inline-flex items-center font-medium', good ? 'text-emerald-600' : 'text-rose-600')}>
            {change >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
            {Math.abs(change).toFixed(1)}%
          </span>
        )}
        {footer}
      </div>
    </div>
  )
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="card px-3 py-2 text-xs shadow-lg">
      {label && <p className="mb-1 font-semibold">{label}</p>}
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
          {p.name}: <span className="tabular font-medium">{formatMoney(p.value)}</span>
        </p>
      ))}
    </div>
  )
}

/** Aviso de contas vencidas (ou vencendo) no topo do dashboard. */
function BillsAlert() {
  const { data } = useNotifications()
  if (!data) return null
  const { overdue, dueSoon } = data.summary
  if (!overdue.count && !dueSoon.count) return null

  const isOverdue = overdue.count > 0
  return (
    <div
      role="alert"
      className={cn(
        'mb-6 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm',
        isOverdue
          ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/50 dark:bg-rose-500/10 dark:text-rose-300'
          : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-500/10 dark:text-amber-300',
      )}
    >
      {isOverdue ? <AlertCircle className="h-5 w-5 shrink-0" /> : <Clock className="h-5 w-5 shrink-0" />}
      <p className="flex-1">
        {isOverdue ? (
          <>
            Você tem <strong>{overdue.count} conta(s) vencida(s)</strong> somando <strong>{formatMoney(overdue.amount)}</strong>
            {dueSoon.count > 0 && <> e mais {dueSoon.count} vencendo nos próximos dias</>}.
          </>
        ) : (
          <>
            <strong>{dueSoon.count} conta(s)</strong> vencem nos próximos dias, somando <strong>{formatMoney(dueSoon.amount)}</strong>.
          </>
        )}
      </p>
      <Link to="/transactions?month=all&type=EXPENSE&paid=false&sort=date&order=asc" className="font-semibold underline-offset-4 hover:underline">
        Ver contas
      </Link>
    </div>
  )
}

/** Resumo da previsão de 30 dias (só o que já está agendado). */
function ForecastWidget() {
  const { data } = useForecast(30, 'scheduled')
  if (!data) return <Skeleton className="h-40" />
  const negative = data.summary.firstNegative
  const ddmm = (d: string) => formatDate(d, { day: '2-digit', month: '2-digit' })
  return (
    <section className="card grid min-w-0 gap-4 p-5 md:grid-cols-3" data-testid="forecast-widget">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Previsão · 30 dias</h2>
          <Link to="/forecast" className="text-sm font-medium text-brand-600 hover:underline md:hidden">
            Ver previsão
          </Link>
        </div>
        <div className="flex items-baseline gap-2 text-sm">
          <Money cents={data.startingBalance} className="text-slate-500" />
          <span className="text-slate-400">→</span>
          <Money cents={data.summary.endBalance} className={cn('text-xl font-bold', data.summary.endBalance < 0 && 'text-rose-600')} />
        </div>
        {negative ? (
          <p className="flex items-center gap-1.5 text-sm font-medium text-rose-600">
            <AlertCircle className="h-4 w-4" /> Fica negativo em {ddmm(negative.date)}
          </p>
        ) : (
          <p className="text-sm text-slate-500">
            Menor saldo: <Money cents={data.summary.lowest.balance} className="font-medium text-slate-900 dark:text-slate-100" /> em{' '}
            {ddmm(data.summary.lowest.date)}
          </p>
        )}
        <Link to="/forecast" className="hidden text-sm font-medium text-brand-600 hover:underline md:inline">
          Ver previsão completa
        </Link>
      </div>
      <div className="h-28 md:col-span-2">
        <ForecastChart daily={data.daily} compact id="dash-fc" />
      </div>
    </section>
  )
}

function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('card min-w-0 p-5', className)}>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

export default function DashboardPage() {
  const { user } = useAuth()
  const [month, setMonth] = useState(currentMonth())
  const { data, isLoading } = useDashboard(month)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)

  const openEdit = (tx: Transaction) => {
    setEditing(tx)
    setFormOpen(true)
  }

  const firstName = user?.name.split(' ')[0]

  return (
    <>
      <PageHeader
        title={`Olá, ${firstName} 👋`}
        description="Aqui está o resumo das suas finanças."
        actions={
          <>
            <MonthPicker value={month} onChange={setMonth} />
            <Button
              onClick={() => {
                setEditing(null)
                setFormOpen(true)
              }}
            >
              <Plus className="h-4 w-4" /> Novo lançamento
            </Button>
          </>
        }
      />

      <BillsAlert />

      {isLoading || !data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
          <Skeleton className="h-80 sm:col-span-2 xl:col-span-3" />
          <Skeleton className="h-80" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Saldo total"
              value={data.totalBalance}
              icon={<Wallet className="h-4 w-4" />}
              tone="bg-brand-50 text-brand-600 dark:bg-brand-500/15"
              footer={<span>em {data.accounts.length} conta(s)</span>}
            />
            <StatCard
              label="Receitas do mês"
              value={data.current.income}
              icon={<TrendingUp className="h-4 w-4" />}
              tone="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15"
              change={percentChange(data.current.income, data.previous.income)}
              footer={<span>vs. mês anterior</span>}
            />
            <StatCard
              label="Despesas do mês"
              value={data.current.expense}
              icon={<TrendingDown className="h-4 w-4" />}
              tone="bg-rose-50 text-rose-600 dark:bg-rose-500/15"
              change={percentChange(data.current.expense, data.previous.expense)}
              invertChange
              footer={<span>vs. mês anterior</span>}
            />
            <StatCard
              label="Resultado do mês"
              value={data.current.balance}
              icon={<Scale className="h-4 w-4" />}
              tone="bg-amber-50 text-amber-600 dark:bg-amber-500/15"
              footer={
                data.current.pendingExpense > 0 ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {formatMoney(data.current.pendingExpense)} a pagar
                  </span>
                ) : (
                  <span>receitas − despesas</span>
                )
              }
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Section title="Evolução dos últimos 6 meses" className="xl:col-span-2">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.evolution.map((e) => ({ ...e, label: monthLabel(e.month, 'short') }))} margin={{ left: 0, right: 8 }}>
                    <defs>
                      <linearGradient id="gIncome" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={INCOME_COLOR} stopOpacity={0.3} />
                        <stop offset="100%" stopColor={INCOME_COLOR} stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="gExpense" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={EXPENSE_COLOR} stopOpacity={0.3} />
                        <stop offset="100%" stopColor={EXPENSE_COLOR} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={AXIS_COLOR} strokeOpacity={0.2} vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: AXIS_COLOR, fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fill: AXIS_COLOR, fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tickFormatter={(v: number) => (v >= 100000 ? `${Math.round(v / 100000)}k` : String(Math.round(v / 100)))}
                    />
                    <Tooltip content={<ChartTooltip />} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                    <Area type="monotone" dataKey="income" name="Receitas" stroke={INCOME_COLOR} strokeWidth={2} fill="url(#gIncome)" />
                    <Area type="monotone" dataKey="expense" name="Despesas" stroke={EXPENSE_COLOR} strokeWidth={2} fill="url(#gExpense)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Section>

            <Section title="Despesas por categoria">
              {data.expensesByCategory.length === 0 ? (
                <EmptyState icon={<TrendingDown className="h-5 w-5" />} title="Sem despesas neste mês" />
              ) : (
                <>
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={data.expensesByCategory}
                          dataKey="amount"
                          nameKey="name"
                          innerRadius="62%"
                          outerRadius="100%"
                          paddingAngle={2}
                          animationDuration={600}
                          stroke="none"
                        >
                          {data.expensesByCategory.map((c) => (
                            <Cell key={c.name} fill={c.color} />
                          ))}
                        </Pie>
                        <Tooltip content={<ChartTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="mt-4 space-y-2">
                    {data.expensesByCategory.slice(0, 6).map((c) => (
                      <li key={c.name} className="flex items-center gap-2 text-sm">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                        <span className="flex-1 truncate">{c.name}</span>
                        <span className="text-xs text-slate-500">{c.percentage}%</span>
                        <Money cents={c.amount} className="w-24 text-right font-medium" />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Section>
          </div>

          <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
            <Section
              title="Últimos lançamentos"
              action={
                <Link to="/transactions" className="text-sm font-medium text-brand-600 hover:underline">
                  Ver todos
                </Link>
              }
            >
              {data.recentTransactions.length === 0 ? (
                <EmptyState icon={<Plus className="h-5 w-5" />} title="Nenhum lançamento ainda" description="Comece registrando uma receita ou despesa." />
              ) : (
                <div className="-mx-2">
                  {data.recentTransactions.map((tx) => (
                    <CompactTransactionRow key={tx.id} tx={tx} onClick={() => openEdit(tx)} />
                  ))}
                </div>
              )}
            </Section>

            <Section title="Pendentes">
              {data.upcomingTransactions.length === 0 ? (
                <EmptyState icon={<CalendarClock className="h-5 w-5" />} title="Tudo em dia!" description="Nenhum lançamento pendente." />
              ) : (
                <div className="-mx-2">
                  {data.upcomingTransactions.map((tx) => (
                    <CompactTransactionRow key={tx.id} tx={tx} onClick={() => openEdit(tx)} />
                  ))}
                </div>
              )}
            </Section>

            <Section
              title="Orçamentos do mês"
              className="lg:col-span-2 xl:col-span-1"
              action={
                <Link to="/budgets" className="text-sm font-medium text-brand-600 hover:underline">
                  Gerenciar
                </Link>
              }
            >
              {data.budgets.length === 0 ? (
                <EmptyState
                  icon={<Scale className="h-5 w-5" />}
                  title="Sem orçamentos"
                  description="Defina limites de gasto por categoria."
                  action={
                    <Link to="/budgets">
                      <Button size="sm" variant="secondary">
                        Criar orçamento
                      </Button>
                    </Link>
                  }
                />
              ) : (
                <ul className="space-y-4">
                  {data.budgets.map((b) => (
                    <li key={b.id}>
                      <div className="mb-1.5 flex items-center justify-between text-sm">
                        <span className="font-medium">{b.category.name}</span>
                        <span className="text-xs text-slate-500 tabular">
                          {formatMoney(b.spent)} / {formatMoney(b.amount)}
                        </span>
                      </div>
                      <ProgressBar value={b.percentage} />
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>

          <ForecastWidget />

          <Section title="Contas">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {data.accounts.map((a) => (
                <div key={a.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <span className="h-9 w-1.5 rounded-full" style={{ backgroundColor: a.color }} />
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-500">{a.name}</p>
                    <Money cents={a.balance} className={cn('font-semibold', a.balance < 0 && 'text-rose-600')} />
                  </div>
                </div>
              ))}
            </div>
          </Section>
        </div>
      )}

      <TransactionFormModal open={formOpen} onClose={() => setFormOpen(false)} transaction={editing} />
    </>
  )
}
