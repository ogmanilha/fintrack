import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowDownRight, ArrowUpRight, Download, Minus, PiggyBank, Scale, TrendingDown, TrendingUp, Trophy } from 'lucide-react'
import { useAnnualReport, useCompareReport } from '@/hooks/queries'
import { cn } from '@/lib/cn'
import { currentMonth, formatDate, formatMoney, monthLabel, shiftMonth } from '@/lib/format'
import { CategoryIcon } from '@/lib/icons'
import type { AnnualReport, CategoryType } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { EmptyState, Money, MonthPicker, PageHeader, Skeleton, YearPicker } from '@/components/ui/misc'

const INCOME_COLOR = '#10b981'
const EXPENSE_COLOR = '#f43f5e'
const BALANCE_COLOR = '#6366f1'
const AXIS_COLOR = '#94a3b8'

/** Valor em reais sem centavos, para tabelas densas ("1.235"). */
const compact = (cents: number) => (cents ? Math.round(cents / 100).toLocaleString('pt-BR') : '–')

function Change({ value, invert, suffix = '%' }: { value: number | null; invert?: boolean; suffix?: string }) {
  if (value === null) return <span className="text-xs text-slate-400">sem base de comparação</span>
  if (value === 0) {
    return (
      <span className="inline-flex items-center text-xs font-medium text-slate-500">
        <Minus className="h-3.5 w-3.5" /> 0{suffix}
      </span>
    )
  }
  const good = invert ? value < 0 : value > 0
  return (
    <span className={cn('inline-flex items-center text-xs font-medium', good ? 'text-emerald-600' : 'text-rose-600')}>
      {value > 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
      {Math.abs(value).toLocaleString('pt-BR')}
      {suffix}
    </span>
  )
}

function Kpi({ label, icon, children, footer }: { label: string; icon: ReactNode; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
        <span className="rounded-lg bg-slate-100 p-2 text-slate-500 dark:bg-slate-800">{icon}</span>
      </div>
      <div className="mt-3 text-2xl font-bold tracking-tight">{children}</div>
      <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-slate-500">{footer}</div>
    </div>
  )
}

function exportAnnualCsv(report: AnnualReport) {
  const months = report.months.map((m) => monthLabel(m.month, 'short'))
  const money = (c: number) => (c / 100).toFixed(2).replace('.', ',')
  const header = ['Tipo', 'Categoria', ...months, 'Total', 'Média mensal', `Total ${report.previous.year}`]
  const lines = report.categories.map((c) =>
    [c.type === 'INCOME' ? 'Receita' : 'Despesa', c.name, ...c.monthly.map(money), money(c.total), money(c.average), money(c.previousTotal)]
      .map((v) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v))
      .join(';'),
  )
  const totals = [
    ['', 'Total de receitas', ...report.months.map((m) => money(m.income)), money(report.totals.income), '', money(report.previous.income)],
    ['', 'Total de despesas', ...report.months.map((m) => money(m.expense)), money(report.totals.expense), '', money(report.previous.expense)],
  ].map((r) => r.join(';'))
  const blob = new Blob(['﻿' + [header.join(';'), ...lines, ...totals].join('\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `relatorio-${report.year}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="card px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
          {p.name}: <span className="tabular font-medium">{formatMoney(p.value)}</span>
        </p>
      ))}
    </div>
  )
}

function AnnualTab() {
  const [year, setYear] = useState(Number(currentMonth().slice(0, 4)))
  const [type, setType] = useState<CategoryType>('EXPENSE')
  const { data, isLoading, isFetching } = useAnnualReport(year)

  const categories = data?.categories.filter((c) => c.type === type) ?? []
  const hasData = !!data && (data.totals.income > 0 || data.totals.expense > 0)
  const savingsDiff =
    data && data.totals.savingsRate !== null && data.previous.savingsRate !== null
      ? Math.round((data.totals.savingsRate - data.previous.savingsRate) * 10) / 10
      : null

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <YearPicker value={year} onChange={setYear} />
        <Button variant="secondary" disabled={!hasData} onClick={() => data && exportAnnualCsv(data)}>
          <Download className="h-4 w-4" /> Exportar CSV
        </Button>
      </div>

      {isLoading || !data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
          <Skeleton className="h-80 sm:col-span-2 xl:col-span-4" />
        </div>
      ) : !hasData ? (
        <div className="card">
          <EmptyState icon={<Scale className="h-5 w-5" />} title={`Sem lançamentos em ${year}`} description="Escolha outro ano ou registre lançamentos." />
        </div>
      ) : (
        <div className={cn('space-y-6 transition-opacity', isFetching && 'opacity-70')}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Receitas no ano" icon={<TrendingUp className="h-4 w-4" />} footer={<><Change value={data.changes.income} /> vs. {data.previous.year}</>}>
              <Money cents={data.totals.income} />
            </Kpi>
            <Kpi label="Despesas no ano" icon={<TrendingDown className="h-4 w-4" />} footer={<><Change value={data.changes.expense} invert /> vs. {data.previous.year}</>}>
              <Money cents={data.totals.expense} />
            </Kpi>
            <Kpi
              label="Saldo do ano"
              icon={<Scale className="h-4 w-4" />}
              footer={<>Gasto médio de {formatMoney(data.totals.averageMonthlyExpense)}/mês</>}
            >
              <Money cents={data.totals.balance} className={cn(data.totals.balance < 0 && 'text-rose-600')} />
            </Kpi>
            <Kpi
              label="Taxa de poupança"
              icon={<PiggyBank className="h-4 w-4" />}
              footer={savingsDiff === null ? 'sem base de comparação' : <><Change value={savingsDiff} suffix=" p.p." /> vs. {data.previous.year}</>}
            >
              {data.totals.savingsRate === null ? '–' : `${data.totals.savingsRate.toLocaleString('pt-BR')}%`}
            </Kpi>
          </div>

          <section className="card min-w-0 p-5">
            <h2 className="mb-4 font-semibold">Mês a mês</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={data.months.map((m) => ({
                    ...m,
                    // Meses que ainda não chegaram ficam sem valor (não "zero")
                    ...(m.month > currentMonth() ? { income: null, expense: null, balance: null } : {}),
                    label: monthLabel(m.month, 'short').slice(0, 3),
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={AXIS_COLOR} strokeOpacity={0.2} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: AXIS_COLOR, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fill: AXIS_COLOR, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                    tickFormatter={(v: number) => (Math.abs(v) >= 100000 ? `${Math.round(v / 100000)}k` : String(Math.round(v / 100)))}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="income" name="Receitas" fill={INCOME_COLOR} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="expense" name="Despesas" fill={EXPENSE_COLOR} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Line type="monotone" dataKey="balance" name="Saldo" stroke={BALANCE_COLOR} strokeWidth={2} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          <div className="grid gap-4 md:grid-cols-3">
            {(
              [
                ['Melhor mês', data.highlights.bestMonth],
                ['Pior mês', data.highlights.worstMonth],
              ] as const
            ).map(([label, month]) => {
              return (
                <div key={label} className="card p-4" data-testid="highlight">
                  <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
                  {month && (
                    <>
                      <p className="mt-1 font-semibold">{monthLabel(month.month)}</p>
                      <p className={cn('text-sm', month.balance >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                        Saldo <Money cents={month.balance} signed />
                      </p>
                    </>
                  )}
                </div>
              )
            })}
            <div className="card p-4" data-testid="highlight">
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Maior categoria de gasto</p>
              {data.highlights.topExpenseCategory && (
                <>
                  <p className="mt-1 font-semibold">{data.highlights.topExpenseCategory.name}</p>
                  <p className="text-sm text-slate-500">
                    <Money cents={data.highlights.topExpenseCategory.total} /> · {data.highlights.topExpenseCategory.share.toLocaleString('pt-BR')}% das despesas
                  </p>
                </>
              )}
            </div>
          </div>

          <section className="card min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
              <h2 className="font-semibold">Por categoria</h2>
              <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="tablist" aria-label="Tipo">
                {(['EXPENSE', 'INCOME'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={type === t}
                    onClick={() => setType(t)}
                    className={cn('rounded-md px-3 py-1 text-sm font-medium', type === t ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500')}
                  >
                    {t === 'EXPENSE' ? 'Despesas' : 'Receitas'}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-xs" data-testid="category-table">
                <thead className="border-y border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                  <tr>
                    <th className="sticky left-0 bg-slate-50 px-4 py-2 text-left font-medium dark:bg-slate-900">Categoria</th>
                    {data.months.map((m) => (
                      <th key={m.month} className="px-2 py-2 text-right font-medium">
                        {monthLabel(m.month, 'short').slice(0, 3)}
                      </th>
                    ))}
                    <th className="px-3 py-2 text-right font-semibold">Total (R$)</th>
                    <th className="px-3 py-2 text-right font-medium">Média/mês</th>
                    <th className="px-4 py-2 text-right font-medium">vs. {data.previous.year}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {categories.map((c) => {
                    const max = Math.max(...c.monthly, 1)
                    return (
                      <tr key={`${c.type}-${c.categoryId}`}>
                        <td className="sticky left-0 bg-white px-4 py-2 dark:bg-slate-900">
                          <span className="flex items-center gap-2 text-sm font-medium whitespace-nowrap">
                            <span className="flex h-6 w-6 items-center justify-center rounded-md" style={{ backgroundColor: `${c.color}1f`, color: c.color }}>
                              <CategoryIcon name={c.icon} className="h-3.5 w-3.5" />
                            </span>
                            {c.name}
                          </span>
                        </td>
                        {c.monthly.map((v, i) => (
                          <td
                            key={i}
                            className="px-2 py-2 text-right tabular"
                            style={v ? { backgroundColor: `${c.color}${Math.round(10 + (v / max) * 60).toString(16).padStart(2, '0')}` } : undefined}
                            title={v ? formatMoney(v) : undefined}
                          >
                            {compact(v)}
                          </td>
                        ))}
                        <td className="px-3 py-2 text-right font-semibold tabular">{compact(c.total)}</td>
                        <td className="px-3 py-2 text-right tabular text-slate-500">{compact(c.average)}</td>
                        <td className="px-4 py-2 text-right">
                          <Change value={c.change} invert={c.type === 'EXPENSE'} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot className="border-t-2 border-slate-200 font-semibold dark:border-slate-700">
                  <tr>
                    <td className="sticky left-0 bg-white px-4 py-2 text-sm dark:bg-slate-900">Total</td>
                    {data.months.map((m) => (
                      <td key={m.month} className="px-2 py-2 text-right tabular">
                        {compact(type === 'EXPENSE' ? m.expense : m.income)}
                      </td>
                    ))}
                    <td className="px-3 py-2 text-right tabular">{compact(type === 'EXPENSE' ? data.totals.expense : data.totals.income)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {data.highlights.topTransactions.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold">
                <Trophy className="h-4 w-4 text-amber-500" /> Maiores gastos do ano
              </h2>
              <ol className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.highlights.topTransactions.map((t, i) => (
                  <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="w-5 text-slate-400 tabular">{i + 1}.</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{t.description}</span>
                    <span className="hidden text-xs text-slate-500 sm:inline">
                      {t.category?.name} · {formatDate(t.date, { day: '2-digit', month: 'short' })}
                    </span>
                    <Money cents={-t.amount} className="font-semibold text-rose-600" />
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}
    </>
  )
}

function CompareTab() {
  const [mode, setMode] = useState<'month' | 'year'>('month')
  const thisYear = Number(currentMonth().slice(0, 4))
  const [monthA, setMonthA] = useState(shiftMonth(currentMonth(), -1))
  const [monthB, setMonthB] = useState(currentMonth())
  const [yearA, setYearA] = useState(thisYear - 1)
  const [yearB, setYearB] = useState(thisYear)

  const a = mode === 'month' ? monthA : String(yearA)
  const b = mode === 'month' ? monthB : String(yearB)
  const label = (p: string) => (p.length === 4 ? p : monthLabel(p))
  const { data, isFetching } = useCompareReport(a, b)
  const maxDiff = Math.max(...(data?.categories.map((c) => Math.abs(c.diff)) ?? [1]), 1)

  return (
    <>
      <div className="card mb-6 flex flex-wrap items-end gap-4 p-4">
        <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="tablist" aria-label="Comparar">
          {(['month', 'year'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={cn('rounded-md px-3 py-1.5 text-sm font-medium', mode === m ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500')}
            >
              {m === 'month' ? 'Meses' : 'Anos'}
            </button>
          ))}
        </div>
        <div>
          <p className="mb-1 text-xs font-medium text-slate-500">Período base</p>
          {mode === 'month' ? <MonthPicker value={monthA} onChange={setMonthA} /> : <YearPicker value={yearA} onChange={setYearA} />}
        </div>
        <span className="pb-2 text-slate-400">→</span>
        <div>
          <p className="mb-1 text-xs font-medium text-slate-500">Comparar com</p>
          {mode === 'month' ? <MonthPicker value={monthB} onChange={setMonthB} /> : <YearPicker value={yearB} onChange={setYearB} />}
        </div>
      </div>

      {!data ? (
        <Skeleton className="h-64" />
      ) : (
        <div className={cn('space-y-6 transition-opacity', isFetching && 'opacity-70')}>
          <div className="grid gap-4 sm:grid-cols-3">
            {(
              [
                ['Receitas', 'income', false],
                ['Despesas', 'expense', true],
                ['Saldo', 'balance', false],
              ] as const
            ).map(([title, key, invert]) => (
              <div key={key} className="card p-5" data-testid={`compare-${key}`}>
                <p className="text-sm font-medium text-slate-500">{title}</p>
                <div className="mt-2 flex items-baseline gap-2 text-sm">
                  <Money cents={data.a[key]} className="text-slate-500" />
                  <span className="text-slate-400">→</span>
                  <Money cents={data.b[key]} className="text-lg font-bold" />
                </div>
                <div className="mt-1">
                  <Change value={data.changes[key]} invert={invert} />
                </div>
              </div>
            ))}
          </div>

          {data.categories.length === 0 ? (
            <div className="card">
              <EmptyState icon={<Scale className="h-5 w-5" />} title="Sem lançamentos nesses períodos" />
            </div>
          ) : (
            (['EXPENSE', 'INCOME'] as const).map((type) => {
              const list = data.categories.filter((c) => c.type === type)
              if (!list.length) return null
              return (
                <section key={type} className="card overflow-hidden">
                  <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-500 sm:grid-cols-[minmax(10rem,1fr)_6rem_6rem_minmax(8rem,1.2fr)] dark:border-slate-800 dark:bg-slate-900/60">
                    <span>{type === 'EXPENSE' ? 'Despesas' : 'Receitas'}</span>
                    <span className="text-right">{label(a)}</span>
                    <span className="text-right">{label(b)}</span>
                    <span className="hidden text-right sm:block">Diferença</span>
                  </div>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {list.map((c) => {
                      const worse = type === 'EXPENSE' ? c.diff > 0 : c.diff < 0
                      const color = c.diff === 0 ? '#94a3b8' : worse ? EXPENSE_COLOR : INCOME_COLOR
                      return (
                        <li
                          key={`${c.type}-${c.categoryId}`}
                          className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm sm:grid-cols-[minmax(10rem,1fr)_6rem_6rem_minmax(8rem,1.2fr)]"
                          data-testid="compare-row"
                        >
                          <span className="flex min-w-0 items-center gap-2 font-medium">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md" style={{ backgroundColor: `${c.color}1f`, color: c.color }}>
                              <CategoryIcon name={c.icon} className="h-3.5 w-3.5" />
                            </span>
                            <span className="truncate">{c.name}</span>
                          </span>
                          <Money cents={c.a} className="text-right text-slate-500" />
                          <Money cents={c.b} className="text-right font-medium" />
                          <div className="col-span-3 flex items-center justify-end gap-2 sm:col-span-1">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className={cn('h-full rounded-full', c.diff < 0 && 'ml-auto')}
                                style={{ width: `${(Math.abs(c.diff) / maxDiff) * 100}%`, backgroundColor: color }}
                              />
                            </div>
                            <Money cents={c.diff} signed className="w-24 text-right text-xs font-semibold" />
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })
          )}
        </div>
      )}
    </>
  )
}

export default function ReportsPage() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'comparar' ? 'compare' : 'annual'

  return (
    <>
      <PageHeader title="Relatórios" description="Visão anual e comparação entre períodos." />
      <div className="mb-6 inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="tablist" aria-label="Relatório">
        {(
          [
            ['annual', 'Ano'],
            ['compare', 'Comparar períodos'],
          ] as const
        ).map(([t, text]) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setParams(t === 'annual' ? {} : { tab: 'comparar' }, { replace: true })}
            className={cn('rounded-md px-4 py-1.5 text-sm font-medium', tab === t ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500')}
          >
            {text}
          </button>
        ))}
      </div>
      {tab === 'annual' ? <AnnualTab /> : <CompareTab />}
    </>
  )
}
