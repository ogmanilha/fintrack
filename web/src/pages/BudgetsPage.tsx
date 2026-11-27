import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { AlertTriangle, Copy, Pencil, PiggyBank, Plus, Trash2 } from 'lucide-react'
import { useBudgets, useCategories, useCopyBudgets, useDeleteBudget, useSaveBudget } from '@/hooks/queries'
import { currentMonth, formatMoney, monthLabel, shiftMonth } from '@/lib/format'
import { CategoryIcon } from '@/lib/icons'
import { cn } from '@/lib/cn'
import type { Budget } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Field, Select } from '@/components/ui/Field'
import { EmptyState, Money, MonthPicker, PageHeader, ProgressBar, Skeleton } from '@/components/ui/misc'
import { Modal } from '@/components/ui/Modal'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'

type FormValues = { categoryId: string; amount: number }

function BudgetForm({
  open,
  onClose,
  month,
  budget,
  usedCategoryIds,
}: {
  open: boolean
  onClose: () => void
  month: string
  budget: Budget | null
  usedCategoryIds: string[]
}) {
  const { data: categories = [] } = useCategories('EXPENSE')
  const save = useSaveBudget()
  const { register, handleSubmit, control, reset, formState: { errors } } = useForm<FormValues>()

  useEffect(() => {
    if (open) reset({ categoryId: budget?.categoryId ?? '', amount: budget?.amount ?? 0 })
  }, [open, budget, reset])

  const available = categories.filter((c) => c.id === budget?.categoryId || !usedCategoryIds.includes(c.id))

  const onSubmit = handleSubmit(async (data) => {
    await save.mutateAsync({ ...data, month })
    onClose()
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={budget ? 'Editar orçamento' : 'Novo orçamento'}
      description={monthLabel(month)}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="budget-form" loading={save.isPending}>Salvar</Button>
        </>
      }
    >
      <form id="budget-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Categoria" htmlFor="b-cat" error={errors.categoryId?.message}>
          <Select id="b-cat" disabled={!!budget} {...register('categoryId', { required: 'Selecione a categoria' })}>
            <option value="">Selecione…</option>
            {available.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Limite mensal" htmlFor="b-amount" error={errors.amount?.message}>
          <Controller
            control={control}
            name="amount"
            rules={{ validate: (v) => v > 0 || 'Informe um valor maior que zero' }}
            render={({ field }) => <MoneyInput id="b-amount" value={field.value} onChange={field.onChange} invalid={!!errors.amount} />}
          />
        </Field>
      </form>
    </Modal>
  )
}

export default function BudgetsPage() {
  const [month, setMonth] = useState(currentMonth())
  const { data: budgets, isLoading } = useBudgets(month)
  const copy = useCopyBudgets()
  const del = useDeleteBudget()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Budget | null>(null)
  const [deleting, setDeleting] = useState<Budget | null>(null)

  const totalBudget = budgets?.reduce((a, b) => a + b.amount, 0) ?? 0
  const totalSpent = budgets?.reduce((a, b) => a + b.spent, 0) ?? 0
  const over = budgets?.filter((b) => b.percentage >= 100) ?? []

  return (
    <>
      <PageHeader
        title="Orçamentos"
        description="Defina limites mensais de gasto por categoria."
        actions={
          <>
            <MonthPicker value={month} onChange={setMonth} />
            <Button variant="secondary" loading={copy.isPending} onClick={() => copy.mutate({ from: shiftMonth(month, -1), to: month })}>
              <Copy className="h-4 w-4" /> Copiar mês anterior
            </Button>
            <Button onClick={() => { setEditing(null); setFormOpen(true) }}>
              <Plus className="h-4 w-4" /> Novo
            </Button>
          </>
        }
      />

      {!!budgets?.length && (
        <div className="card mb-6 p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm text-slate-500">Gasto em {monthLabel(month)}</p>
              <p className="text-2xl font-bold">
                <Money cents={totalSpent} /> <span className="text-base font-normal text-slate-500">de {formatMoney(totalBudget)}</span>
              </p>
            </div>
            <p className={cn('text-sm font-medium', totalSpent > totalBudget ? 'text-rose-600' : 'text-emerald-600')}>
              {totalSpent > totalBudget ? `${formatMoney(totalSpent - totalBudget)} acima` : `${formatMoney(totalBudget - totalSpent)} disponíveis`}
            </p>
          </div>
          <ProgressBar value={totalBudget ? (totalSpent / totalBudget) * 100 : 0} className="mt-4 h-3" />
          {over.length > 0 && (
            <p className="mt-3 flex items-center gap-1.5 text-sm text-rose-600">
              <AlertTriangle className="h-4 w-4" />
              {over.length} categoria(s) estouraram o limite: {over.map((b) => b.category.name).join(', ')}
            </p>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32" />)}</div>
      ) : !budgets?.length ? (
        <div className="card">
          <EmptyState
            icon={<PiggyBank className="h-5 w-5" />}
            title="Nenhum orçamento neste mês"
            description="Crie limites para acompanhar seus gastos, ou copie os do mês anterior."
            action={<Button size="sm" onClick={() => setFormOpen(true)}><Plus className="h-4 w-4" /> Criar orçamento</Button>}
          />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {budgets.map((b) => (
            <div key={b.id} className="card group p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg" style={{ backgroundColor: `${b.category.color}1f`, color: b.category.color }}>
                  <CategoryIcon name={b.category.icon} className="h-5 w-5" />
                </span>
                <div className="flex-1">
                  <p className="font-semibold">{b.category.name}</p>
                  <p className="text-xs text-slate-500">Limite de {formatMoney(b.amount)}</p>
                </div>
                <div className="flex opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                  <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => { setEditing(b); setFormOpen(true) }}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => setDeleting(b)}>
                    <Trash2 className="h-4 w-4 text-rose-500" />
                  </Button>
                </div>
              </div>
              <ProgressBar value={b.percentage} className="mt-4" />
              <div className="mt-2 flex justify-between text-sm">
                <span className="text-slate-500">
                  <Money cents={b.spent} className="font-medium text-slate-900 dark:text-slate-100" /> gastos ({b.percentage}%)
                </span>
                <span className={cn('font-medium', b.remaining < 0 ? 'text-rose-600' : 'text-emerald-600')}>
                  {b.remaining < 0 ? `${formatMoney(-b.remaining)} acima` : `${formatMoney(b.remaining)} restantes`}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      <BudgetForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        month={month}
        budget={editing}
        usedCategoryIds={budgets?.map((b) => b.categoryId) ?? []}
      />
      <ConfirmDialog
        open={!!deleting}
        title="Remover orçamento"
        message={`Remover o orçamento de "${deleting?.category.name}" em ${monthLabel(month)}?`}
        confirmLabel="Remover"
        loading={del.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </>
  )
}
