import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Controller, useForm } from 'react-hook-form'
import { AlertCircle, Archive, ArchiveRestore, Banknote, CreditCard, Landmark, LineChart, Pencil, PiggyBank, Plus, Receipt, Trash2, Wallet } from 'lucide-react'
import { useAccounts, useDeleteAccount, useSaveAccount, type AccountInput } from '@/hooks/queries'
import { ACCOUNT_TYPE_LABEL, formatDate, formatMoney, monthLabel } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Account, AccountType } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { ColorPicker, EmptyState, Money, PageHeader, ProgressBar, Skeleton } from '@/components/ui/misc'
import { Modal } from '@/components/ui/Modal'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'

const TYPE_ICON: Record<AccountType, typeof Wallet> = {
  CHECKING: Landmark,
  SAVINGS: PiggyBank,
  CREDIT_CARD: CreditCard,
  CASH: Banknote,
  INVESTMENT: LineChart,
  OTHER: Wallet,
}

function AccountForm({ open, onClose, account }: { open: boolean; onClose: () => void; account: Account | null }) {
  const save = useSaveAccount()
  const { register, handleSubmit, control, reset, watch, formState: { errors } } = useForm<AccountInput>()
  const isCard = watch('type') === 'CREDIT_CARD'

  useEffect(() => {
    if (open)
      reset({
        name: account?.name ?? '',
        type: account?.type ?? 'CHECKING',
        initialBalance: account?.initialBalance ?? 0,
        color: account?.color ?? '#6366f1',
        closingDay: account?.closingDay ?? null,
        dueDay: account?.dueDay ?? null,
        creditLimit: account?.creditLimit ?? null,
      })
  }, [open, account, reset])

  const onSubmit = handleSubmit(async (data) => {
    const card = data.type === 'CREDIT_CARD'
    await save.mutateAsync({
      ...data,
      closingDay: card ? data.closingDay : null,
      dueDay: card ? data.dueDay : null,
      creditLimit: card ? data.creditLimit || null : null,
      id: account?.id,
    })
    onClose()
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={account ? 'Editar conta' : 'Nova conta'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="account-form" loading={save.isPending}>Salvar</Button>
        </>
      }
    >
      <form id="account-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Nome" htmlFor="acc-name" error={errors.name?.message}>
          <Input id="acc-name" placeholder="Ex.: Nubank" {...register('name', { required: 'Informe o nome' })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo" htmlFor="acc-type">
            <Select id="acc-type" {...register('type')}>
              {Object.entries(ACCOUNT_TYPE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </Select>
          </Field>
          <Field label="Saldo inicial" htmlFor="acc-balance" hint="Pressione “-” para negativo">
            <Controller
              control={control}
              name="initialBalance"
              render={({ field }) => <MoneyInput id="acc-balance" value={field.value} onChange={field.onChange} allowNegative />}
            />
          </Field>
        </div>
        {isCard && (
          <fieldset className="space-y-3 rounded-lg border border-dashed border-slate-300 p-3 dark:border-slate-700">
            <legend className="px-1 text-xs font-medium text-slate-500">Fatura do cartão</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  ['closingDay', 'Fechamento (dia)', 'acc-closing'],
                  ['dueDay', 'Vencimento (dia)', 'acc-due'],
                ] as const
              ).map(([name, label, id]) => (
                <Field key={name} label={label} htmlFor={id} error={errors[name]?.message}>
                  <Select
                    id={id}
                    {...register(name, {
                      setValueAs: (v) => (v === '' || v === null ? null : Number(v)),
                      validate: (v) => v !== null || 'Obrigatório para ver as faturas',
                    })}
                  >
                    <option value="">—</option>
                    {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
              <Field label="Limite" htmlFor="acc-limit">
                <Controller
                  control={control}
                  name="creditLimit"
                  render={({ field }) => <MoneyInput id="acc-limit" value={field.value ?? 0} onChange={field.onChange} />}
                />
              </Field>
            </div>
            <p className="text-xs text-slate-500">Compras após o fechamento entram na fatura do mês seguinte. Dias até 28 valem para todos os meses.</p>
          </fieldset>
        )}
        <Field label="Cor">
          <Controller control={control} name="color" render={({ field }) => <ColorPicker value={field.value} onChange={field.onChange} />} />
        </Field>
      </form>
    </Modal>
  )
}

const ddmm = (day: string) => formatDate(day, { day: '2-digit', month: '2-digit' })

function CardDetails({ account }: { account: Account }) {
  const card = account.card!
  const usedPct = card.creditLimit ? (card.used / card.creditLimit) * 100 : 0
  const due = card.dueStatement
  return (
    <div className="mt-5 space-y-3" data-testid="card-details">
      <div>
        <p className="text-xs text-slate-500">Fatura atual · fecha {ddmm(card.openStatement.closingDate)}</p>
        <Money cents={card.openStatement.total} className="text-2xl font-bold" />
      </div>
      {card.creditLimit !== null && (
        <div>
          <ProgressBar value={usedPct} />
          <p className="mt-1 text-xs text-slate-500">
            {formatMoney(card.used)} de {formatMoney(card.creditLimit)} usados · disponível{' '}
            <span className={cn('font-medium', (card.available ?? 0) < 0 && 'text-rose-600')}>{formatMoney(card.available ?? 0)}</span>
          </p>
        </div>
      )}
      {due && (
        <p
          className={cn(
            'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs',
            due.status === 'OVERDUE'
              ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'
              : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
          )}
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          Fatura de {monthLabel(due.month).toLowerCase()}: {formatMoney(due.remaining)} ·{' '}
          {due.status === 'OVERDUE' ? 'venceu' : 'vence'} {ddmm(due.dueDate)}
        </p>
      )}
      <Link to={`/accounts/${account.id}/faturas`}>
        <Button size="sm" variant="secondary" className="w-full">
          <Receipt className="h-4 w-4" /> Ver faturas
        </Button>
      </Link>
    </div>
  )
}

export default function AccountsPage() {
  const [showArchived, setShowArchived] = useState(false)
  const { data: accounts, isLoading } = useAccounts(showArchived)
  const save = useSaveAccount()
  const del = useDeleteAccount()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [deleting, setDeleting] = useState<Account | null>(null)

  const total = (accounts ?? []).filter((a) => !a.archived).reduce((acc, a) => acc + a.balance, 0)

  return (
    <>
      <PageHeader
        title="Contas"
        description="Bancos, carteiras, cartões e investimentos."
        actions={
          <>
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
              <input type="checkbox" className="accent-brand-600" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
              Mostrar arquivadas
            </label>
            <Button onClick={() => { setEditing(null); setFormOpen(true) }}>
              <Plus className="h-4 w-4" /> Nova conta
            </Button>
          </>
        }
      />

      <div className="card mb-6 flex items-center justify-between bg-gradient-to-r from-brand-600 to-violet-600 p-6 text-white">
        <div>
          <p className="text-sm text-indigo-100">Patrimônio total</p>
          <Money cents={total} className="text-3xl font-bold" />
        </div>
        <Wallet className="h-10 w-10 text-white/40" />
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-36" />)}
        </div>
      ) : !accounts?.length ? (
        <div className="card">
          <EmptyState icon={<Wallet className="h-5 w-5" />} title="Nenhuma conta" description="Cadastre sua primeira conta." />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {accounts.map((a) => {
            const Icon = TYPE_ICON[a.type]
            return (
              <div key={a.id} className={cn('card group relative overflow-hidden p-5', a.archived && 'opacity-60')}>
                <div className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: a.color }} />
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <span className="rounded-lg p-2" style={{ backgroundColor: `${a.color}1f`, color: a.color }}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="font-semibold">{a.name}</p>
                      <p className="text-xs text-slate-500">{ACCOUNT_TYPE_LABEL[a.type]}{a.archived && ' · arquivada'}</p>
                    </div>
                  </div>
                  <div className="flex gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                    <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => { setEditing(a); setFormOpen(true) }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={a.archived ? 'Desarquivar' : 'Arquivar'}
                      onClick={() => save.mutate({ id: a.id, archived: !a.archived })}
                    >
                      {a.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                    </Button>
                    <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => setDeleting(a)}>
                      <Trash2 className="h-4 w-4 text-rose-500" />
                    </Button>
                  </div>
                </div>
                {a.card ? (
                  <CardDetails account={a} />
                ) : (
                  <div className="mt-6">
                    <p className="text-xs text-slate-500">Saldo atual</p>
                    <Money cents={a.balance} className={cn('text-2xl font-bold', a.balance < 0 && 'text-rose-600')} />
                    {a.type === 'CREDIT_CARD' && (
                      <button
                        type="button"
                        className="mt-2 block text-xs font-medium text-brand-600 hover:underline"
                        onClick={() => { setEditing(a); setFormOpen(true) }}
                      >
                        Configurar fechamento e vencimento para ver as faturas
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <AccountForm open={formOpen} onClose={() => setFormOpen(false)} account={editing} />
      <ConfirmDialog
        open={!!deleting}
        title="Excluir conta"
        message={`Excluir "${deleting?.name}" também exclui TODOS os lançamentos dela. Para manter o histórico, prefira arquivar.`}
        loading={del.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </>
  )
}
