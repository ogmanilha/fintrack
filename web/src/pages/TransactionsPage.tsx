import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  ArrowDown, ArrowUp, CheckCircle2, ChevronLeft, ChevronRight, Circle, Download, Pencil, Plus, Receipt, Search, Trash2, Upload, X,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  cleanParams, useAccounts, useCategories, useDeleteTransaction, useTogglePaid, useTransactions, type TransactionFilters,
} from '@/hooks/queries'
import { useDebounce } from '@/hooks/useDebounce'
import { api, getErrorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { currentMonth, formatDate, TRANSACTION_TYPE_LABEL } from '@/lib/format'
import type { Transaction } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Field'
import { EmptyState, Money, MonthPicker, PageHeader, Skeleton } from '@/components/ui/misc'
import { Modal } from '@/components/ui/Modal'
import { amountClass, signedAmount, TransactionIcon, TransactionSubtitle } from '@/components/TransactionRow'
import { TransactionFormModal } from '@/components/TransactionForm'

function SortIcon({ field, sort, order }: { field: string; sort?: string; order?: string }) {
  if (sort !== field) return null
  return order === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
}

const FILTER_KEYS = ['month', 'type', 'accountId', 'categoryId', 'paid', 'search', 'sort', 'order', 'page'] as const

export default function TransactionsPage() {
  const [params, setParams] = useSearchParams()
  const get = (k: string, fallback = '') => params.get(k) ?? fallback

  const month = get('month', currentMonth())
  const allMonths = month === 'all'
  const [searchInput, setSearchInput] = useState(get('search'))
  const search = useDebounce(searchInput)

  const filters: TransactionFilters = {
    month: allMonths ? undefined : month,
    type: get('type'),
    accountId: get('accountId'),
    categoryId: get('categoryId'),
    paid: get('paid'),
    search,
    sort: get('sort', 'date'),
    order: get('order', 'desc'),
    page: Number(get('page', '1')),
    pageSize: 15,
  }

  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (!('page' in patch)) next.delete('page')
    setParams(next, { replace: true })
  }

  useEffect(() => {
    if (search !== get('search')) update({ search })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  const { data, isLoading, isFetching } = useTransactions(filters)
  const { data: accounts = [] } = useAccounts(true)
  const { data: categories = [] } = useCategories()
  const togglePaid = useTogglePaid()
  const del = useDeleteTransaction()

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [deleting, setDeleting] = useState<Transaction | null>(null)
  const [exporting, setExporting] = useState(false)

  const hasFilters = FILTER_KEYS.some((k) => !['month', 'sort', 'order', 'page'].includes(k) && params.get(k))

  const sortBy = (field: string) => {
    const same = filters.sort === field
    update({ sort: field, order: same && filters.order === 'desc' ? 'asc' : 'desc' })
  }

  const exportCsv = async () => {
    setExporting(true)
    try {
      const { pageSize: _ps, page: _p, ...rest } = filters
      const res = await api.get('/transactions/export', { params: cleanParams(rest), responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `lancamentos-${allMonths ? 'todos' : month}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  const openEdit = (tx: Transaction) => {
    setEditing(tx)
    setFormOpen(true)
  }

  return (
    <>
      <PageHeader
        title="Lançamentos"
        description="Receitas, despesas e transferências."
        actions={
          <>
            <Link to="/import">
              <Button variant="secondary">
                <Upload className="h-4 w-4" /> Importar
              </Button>
            </Link>
            <Button variant="secondary" onClick={exportCsv} loading={exporting}>
              <Download className="h-4 w-4" /> Exportar CSV
            </Button>
            <Button
              onClick={() => {
                setEditing(null)
                setFormOpen(true)
              }}
            >
              <Plus className="h-4 w-4" /> Novo
            </Button>
          </>
        }
      />

      {/* Filtros */}
      <div className="card mb-4 space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {allMonths ? (
            <Button variant="secondary" onClick={() => update({ month: currentMonth() })}>
              Todos os períodos
            </Button>
          ) : (
            <MonthPicker value={month} onChange={(m) => update({ month: m })} />
          )}
          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
            <input
              type="checkbox"
              className="accent-brand-600"
              checked={allMonths}
              onChange={(e) => update({ month: e.target.checked ? 'all' : currentMonth() })}
            />
            Todo o período
          </label>
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              placeholder="Buscar descrição…"
              className="pl-9"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Buscar"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Select value={get('type')} onChange={(e) => update({ type: e.target.value })} aria-label="Tipo">
            <option value="">Todos os tipos</option>
            <option value="INCOME">Receitas</option>
            <option value="EXPENSE">Despesas</option>
            <option value="TRANSFER">Transferências</option>
          </Select>
          <Select value={get('accountId')} onChange={(e) => update({ accountId: e.target.value })} aria-label="Conta">
            <option value="">Todas as contas</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <Select value={get('categoryId')} onChange={(e) => update({ categoryId: e.target.value })} aria-label="Categoria">
            <option value="">Todas as categorias</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.type === 'INCOME' ? 'receita' : 'despesa'})
              </option>
            ))}
          </Select>
          <Select value={get('paid')} onChange={(e) => update({ paid: e.target.value })} aria-label="Situação">
            <option value="">Qualquer situação</option>
            <option value="true">Efetivados</option>
            <option value="false">Pendentes</option>
          </Select>
        </div>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearchInput('')
              setParams(new URLSearchParams(allMonths ? { month: 'all' } : { month }), { replace: true })
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
          >
            <X className="h-3 w-3" /> Limpar filtros
          </button>
        )}
      </div>

      {/* Resumo */}
      {data && (
        <div className="mb-4 grid grid-cols-3 gap-2 text-center sm:gap-4">
          {[
            ['Receitas', data.summary.income, 'text-emerald-600'],
            ['Despesas', -data.summary.expense, 'text-rose-600'],
            ['Saldo', data.summary.balance, data.summary.balance >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600'],
          ].map(([label, value, cls]) => (
            <div key={label as string} className="card px-2 py-3">
              <p className="text-xs text-slate-500">{label}</p>
              <Money cents={value as number} className={cn('text-sm font-semibold sm:text-lg', cls as string)} />
            </div>
          ))}
        </div>
      )}

      <div className={cn('card overflow-hidden transition-opacity', isFetching && !isLoading && 'opacity-70')}>
        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : !data?.data.length ? (
          <EmptyState
            icon={<Receipt className="h-5 w-5" />}
            title="Nenhum lançamento encontrado"
            description={hasFilters ? 'Tente ajustar os filtros.' : 'Registre seu primeiro lançamento neste período.'}
            action={
              <Button size="sm" onClick={() => setFormOpen(true)}>
                <Plus className="h-4 w-4" /> Novo lançamento
              </Button>
            }
          />
        ) : (
          <>
            {/* Tabela (desktop) */}
            <table className="hidden w-full text-sm md:table">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-900/60">
                <tr>
                  <th className="px-4 py-3">
                    <button type="button" className="inline-flex items-center gap-1 uppercase" onClick={() => sortBy('date')}>
                      Data <SortIcon field="date" sort={filters.sort} order={filters.order} />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button type="button" className="inline-flex items-center gap-1 uppercase" onClick={() => sortBy('description')}>
                      Descrição <SortIcon field="description" sort={filters.sort} order={filters.order} />
                    </button>
                  </th>
                  <th className="px-4 py-3">Situação</th>
                  <th className="px-4 py-3 text-right">
                    <button type="button" className="inline-flex items-center gap-1 uppercase" onClick={() => sortBy('amount')}>
                      Valor <SortIcon field="amount" sort={filters.sort} order={filters.order} />
                    </button>
                  </th>
                  <th className="w-24 px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.data.map((tx) => (
                  <tr key={tx.id} className="group hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500 tabular">{formatDate(tx.date)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <TransactionIcon tx={tx} />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{tx.description}</p>
                          <p className="truncate text-xs text-slate-500">
                            {TRANSACTION_TYPE_LABEL[tx.type]} · <TransactionSubtitle tx={tx} />
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => togglePaid.mutate({ id: tx.id, paid: !tx.paid })}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition',
                          tx.paid
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400'
                            : 'bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-400',
                        )}
                        title="Clique para alternar"
                      >
                        {tx.paid ? <CheckCircle2 className="h-3 w-3" /> : <Circle className="h-3 w-3" />}
                        {tx.paid ? 'Efetivado' : 'Pendente'}
                      </button>
                    </td>
                    <td className={cn('px-4 py-3 text-right font-semibold whitespace-nowrap', amountClass(tx))}>
                      <Money cents={signedAmount(tx)} signed={tx.type === 'INCOME'} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                        <Button size="icon" variant="ghost" onClick={() => openEdit(tx)} aria-label="Editar">
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => setDeleting(tx)} aria-label="Excluir">
                          <Trash2 className="h-4 w-4 text-rose-500" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Lista (mobile) */}
            <ul className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
              {data.data.map((tx) => (
                <li key={tx.id} className="flex items-center gap-3 px-4 py-3">
                  <TransactionIcon tx={tx} />
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openEdit(tx)}>
                    <p className="truncate text-sm font-medium">{tx.description}</p>
                    <p className="truncate text-xs text-slate-500">
                      {formatDate(tx.date, { day: '2-digit', month: 'short' })} · {tx.paid ? 'Efetivado' : 'Pendente'}
                    </p>
                  </button>
                  <div className="text-right">
                    <Money cents={signedAmount(tx)} className={cn('block text-sm font-semibold', amountClass(tx))} />
                    <button type="button" onClick={() => setDeleting(tx)} className="text-xs text-rose-500">
                      Excluir
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            {/* Paginação */}
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm dark:border-slate-800">
              <p className="text-slate-500">
                {data.meta.total} lançamento(s) · página {data.meta.page} de {data.meta.totalPages}
              </p>
              <div className="flex gap-1">
                <Button
                  size="icon"
                  variant="secondary"
                  disabled={data.meta.page <= 1}
                  onClick={() => update({ page: String(data.meta.page - 1) })}
                  aria-label="Página anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="secondary"
                  disabled={data.meta.page >= data.meta.totalPages}
                  onClick={() => update({ page: String(data.meta.page + 1) })}
                  aria-label="Próxima página"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      <TransactionFormModal open={formOpen} onClose={() => setFormOpen(false)} transaction={editing} />

      <Modal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Excluir lançamento"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)}>
              Cancelar
            </Button>
            {deleting?.seriesId && (
              <Button
                variant="danger"
                loading={del.isPending}
                onClick={() => del.mutate({ id: deleting.id, scope: 'series' }, { onSuccess: () => setDeleting(null) })}
              >
                Toda a série
              </Button>
            )}
            <Button
              variant="danger"
              loading={del.isPending}
              onClick={() => deleting && del.mutate({ id: deleting.id, scope: 'single' }, { onSuccess: () => setDeleting(null) })}
            >
              {deleting?.seriesId ? 'Só este' : 'Excluir'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Excluir <strong>{deleting?.description}</strong>? Esta ação não pode ser desfeita.
          {deleting?.seriesId && ' Este lançamento faz parte de uma série — você pode excluir apenas ele ou todas as ocorrências.'}
        </p>
      </Modal>
    </>
  )
}
