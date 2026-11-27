import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Archive, ArchiveRestore, Banknote, CreditCard, Landmark, LineChart, Pencil, PiggyBank, Plus, Trash2, Wallet } from 'lucide-react'
import { useAccounts, useDeleteAccount, useSaveAccount, type AccountInput } from '@/hooks/queries'
import { ACCOUNT_TYPE_LABEL } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Account, AccountType } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { ColorPicker, EmptyState, Money, PageHeader, Skeleton } from '@/components/ui/misc'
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
  const { register, handleSubmit, control, reset, formState: { errors } } = useForm<AccountInput>()

  useEffect(() => {
    if (open)
      reset({
        name: account?.name ?? '',
        type: account?.type ?? 'CHECKING',
        initialBalance: account?.initialBalance ?? 0,
        color: account?.color ?? '#6366f1',
      })
  }, [open, account, reset])

  const onSubmit = handleSubmit(async (data) => {
    await save.mutateAsync({ ...data, id: account?.id })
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
        <Field label="Cor">
          <Controller control={control} name="color" render={({ field }) => <ColorPicker value={field.value} onChange={field.onChange} />} />
        </Field>
      </form>
    </Modal>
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
                <div className="mt-6">
                  <p className="text-xs text-slate-500">Saldo atual</p>
                  <Money cents={a.balance} className={cn('text-2xl font-bold', a.balance < 0 && 'text-rose-600')} />
                </div>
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
