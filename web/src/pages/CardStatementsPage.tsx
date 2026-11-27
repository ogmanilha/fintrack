import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, CreditCard, Receipt } from 'lucide-react'
import { useAccounts, usePayStatement, useStatement, useStatements } from '@/hooks/queries'
import { getErrorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatDate, formatMoney, monthLabel, today } from '@/lib/format'
import type { StatementDetail, StatementStatus, StatementSummary } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Badge, EmptyState, Money, PageHeader, Skeleton } from '@/components/ui/misc'
import { Modal } from '@/components/ui/Modal'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { amountClass, TransactionIcon, TransactionSubtitle } from '@/components/TransactionRow'

const STATEMENT_STATUS: Record<StatementStatus, { label: string; className: string; dot: string }> = {
  OPEN: { label: 'Aberta', className: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300', dot: 'bg-sky-500' },
  CLOSED: { label: 'Fechada', className: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300', dot: 'bg-amber-500' },
  PAID: { label: 'Paga', className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', dot: 'bg-emerald-500' },
  OVERDUE: { label: 'Vencida', className: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300', dot: 'bg-rose-500' },
}

const ddmm = (day: string) => formatDate(day, { day: '2-digit', month: '2-digit' })
const shortMonth = (month: string) => monthLabel(month, 'short')

function PayStatementModal({ statement, onClose }: { statement: StatementDetail | null; onClose: () => void }) {
  return (
    <Modal open={!!statement} onClose={onClose} title="Pagar fatura" size="sm"
      description={statement ? `${statement.card.name} · fatura de ${monthLabel(statement.month).toLowerCase()}` : undefined}>
      {statement && <PayForm statement={statement} onClose={onClose} />}
    </Modal>
  )
}

function PayForm({ statement, onClose }: { statement: StatementDetail; onClose: () => void }) {
  const { data: accounts = [] } = useAccounts()
  const pay = usePayStatement()
  const sources = accounts.filter((a) => a.id !== statement.card.id && a.type !== 'CREDIT_CARD')
  // Sem escolha do usuário, usa a conta corrente (as contas podem carregar depois do modal abrir)
  const [chosenFrom, setFrom] = useState('')
  const fromAccountId = chosenFrom || (sources.find((a) => a.type === 'CHECKING') ?? sources[0])?.id || ''
  const [amount, setAmount] = useState(statement.remaining)
  const minDate = new Date(Date.parse(`${statement.closingDate}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
  const [date, setDate] = useState(today() < minDate ? minDate : today() > statement.paymentWindowEnd ? statement.paymentWindowEnd : today())
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setError(null)
    try {
      await pay.mutateAsync({ accountId: statement.card.id, month: statement.month, fromAccountId, amount, date: `${date}T12:00:00.000Z` })
      onClose()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <Field label="Pagar com a conta" htmlFor="pay-from">
        <Select id="pay-from" value={fromAccountId} onChange={(e) => setFrom(e.target.value)}>
          {sources.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({formatMoney(a.balance)})
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Valor" htmlFor="pay-amount" hint={amount < statement.remaining ? 'Pagamento parcial' : undefined}>
          <MoneyInput id="pay-amount" value={amount} onChange={setAmount} />
        </Field>
        <Field label="Data" htmlFor="pay-date">
          <Input id="pay-date" type="date" value={date} min={minDate} max={statement.paymentWindowEnd} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
      <div className="-mx-5 -mb-4 flex justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
        <Button variant="secondary" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" loading={pay.isPending} disabled={!fromAccountId || amount <= 0}>
          Confirmar pagamento
        </Button>
      </div>
    </form>
  )
}

function StatementChip({ s, selected, onClick }: { s: StatementSummary; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        'flex shrink-0 flex-col items-start rounded-lg border px-3 py-2 text-left transition',
        selected
          ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/10'
          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900',
      )}
    >
      <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
        <span className={cn('h-1.5 w-1.5 rounded-full', STATEMENT_STATUS[s.status].dot)} />
        {shortMonth(s.month)}
      </span>
      <Money cents={s.total} className="text-sm font-semibold" />
    </button>
  )
}

export default function CardStatementsPage() {
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const list = useStatements(id)
  const data = list.data

  // Fatura selecionada: ?mes= ou a fatura a pagar, ou a aberta
  const payable = data?.statements.find((s) => s.status === 'CLOSED' || s.status === 'OVERDUE')
  const selectedMonth = params.get('mes') ?? payable?.month ?? data?.openMonth ?? null
  const { data: statement, isFetching } = useStatement(id, selectedMonth)
  const [paying, setPaying] = useState(false)
  const autoPay = params.get('pagar') === '1'

  const select = (month: string) => setParams({ mes: month }, { replace: true })

  // Mantém a fatura selecionada visível na faixa rolável
  const stripRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    stripRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [selectedMonth, data])
  const canPay = statement && (statement.status === 'CLOSED' || statement.status === 'OVERDUE') && statement.remaining > 0
  const showPay = paying || (autoPay && !!canPay && statement?.month === selectedMonth)
  const closePay = () => {
    setPaying(false)
    if (autoPay) setParams({ mes: selectedMonth ?? '' }, { replace: true })
  }

  // Fixa a fatura padrão na URL: depois de pagar, a tela não deve "pular" para outra fatura
  if (data && !params.get('mes') && selectedMonth) {
    const next = new URLSearchParams(params)
    next.set('mes', selectedMonth)
    return <Navigate to={`?${next.toString()}`} replace />
  }

  if (list.isError) {
    return (
      <div className="card">
        <EmptyState
          icon={<CreditCard className="h-5 w-5" />}
          title="Não foi possível abrir as faturas"
          description={getErrorMessage(list.error)}
          action={
            <Link to="/accounts">
              <Button size="sm">Ir para Contas</Button>
            </Link>
          }
        />
      </div>
    )
  }

  const chronological = data ? [...data.statements].reverse() : []
  const charges = statement?.transactions ?? []

  return (
    <>
      <PageHeader
        title={data ? `Faturas · ${data.card.name}` : 'Faturas'}
        description={data ? `Fecha todo dia ${data.card.closingDay} · vence todo dia ${data.card.dueDay}` : undefined}
        actions={
          <Link to="/accounts">
            <Button variant="secondary">
              <ArrowLeft className="h-4 w-4" /> Contas
            </Button>
          </Link>
        }
      />

      {!data ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="space-y-6">
          <div ref={stripRef} className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="tablist" aria-label="Faturas">
            <div className="flex gap-2">
              {chronological.map((s) => (
                <StatementChip key={s.month} s={s} selected={s.month === selectedMonth} onClick={() => select(s.month)} />
              ))}
            </div>
          </div>

          {statement && (
            <div className={cn('grid items-start gap-6 lg:grid-cols-3', isFetching && 'opacity-70')}>
              <section className="card space-y-4 p-5" data-testid="statement-summary">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-semibold">Fatura de {monthLabel(statement.month).toLowerCase()}</h2>
                  <Badge className={STATEMENT_STATUS[statement.status].className}>{STATEMENT_STATUS[statement.status].label}</Badge>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Total</p>
                  <Money cents={statement.total} className="text-3xl font-bold" />
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Fechamento</dt>
                    <dd className="font-medium">{ddmm(statement.closingDate)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Vencimento</dt>
                    <dd className={cn('font-medium', statement.status === 'OVERDUE' && 'text-rose-600')}>{ddmm(statement.dueDate)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Pago</dt>
                    <dd className="font-medium text-emerald-600">{formatMoney(statement.paid)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Restante</dt>
                    <dd className="font-medium">{formatMoney(statement.remaining)}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-xs text-slate-500">Compras de</dt>
                    <dd className="font-medium">
                      {ddmm(statement.periodStart)} a {ddmm(statement.closingDate)}
                    </dd>
                  </div>
                </dl>
                <Button className="w-full" disabled={!canPay} onClick={() => setPaying(true)}>
                  <CreditCard className="h-4 w-4" /> Pagar fatura
                </Button>
                {statement.status === 'OPEN' && (
                  <p className="text-xs text-slate-500">A fatura ainda recebe compras e pode ser paga depois do fechamento.</p>
                )}
                {statement.payments.length > 0 && (
                  <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                    <p className="mb-1 text-xs font-medium text-slate-500">Pagamentos</p>
                    <ul className="space-y-1 text-sm">
                      {statement.payments.map((p) => (
                        <li key={p.id} className="flex justify-between gap-2">
                          <span className="truncate">
                            {ddmm(p.date.slice(0, 10))} · {p.account.name}
                          </span>
                          <Money cents={p.amount} className="font-medium text-emerald-600" />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              <section className="card overflow-hidden lg:col-span-2">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-800">
                  <h2 className="font-semibold">Lançamentos da fatura</h2>
                  <span className="text-xs text-slate-500">{charges.length} item(ns)</span>
                </div>
                {charges.length === 0 ? (
                  <EmptyState icon={<Receipt className="h-5 w-5" />} title="Nenhuma compra nesta fatura" />
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800" data-testid="statement-transactions">
                    {charges.map((t) => (
                      <li key={t.id} className="flex items-center gap-3 px-5 py-2.5">
                        <TransactionIcon tx={t} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{t.description}</p>
                          <p className="truncate text-xs text-slate-500">
                            {ddmm(t.date.slice(0, 10))} · <TransactionSubtitle tx={t} />
                          </p>
                        </div>
                        <Money
                          cents={t.type === 'INCOME' ? -t.amount : t.amount}
                          className={cn('text-sm font-semibold', t.type === 'INCOME' ? amountClass(t) : '')}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      <PayStatementModal statement={showPay ? statement ?? null : null} onClose={closePay} />
    </>
  )
}
