import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { CalendarDays, CheckCircle2, Minus, Pencil, Plus, Target, Trash2 } from 'lucide-react'
import { useContributeGoal, useDeleteGoal, useGoals, useSaveGoal, type GoalInput } from '@/hooks/queries'
import { formatDate, formatMoney, toDateInput } from '@/lib/format'
import type { Goal } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { ColorPicker, EmptyState, Money, PageHeader, ProgressBar, Skeleton } from '@/components/ui/misc'
import { Modal } from '@/components/ui/Modal'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'

function GoalForm({ open, onClose, goal }: { open: boolean; onClose: () => void; goal: Goal | null }) {
  const save = useSaveGoal()
  const { register, handleSubmit, control, reset, formState: { errors } } = useForm<GoalInput>()

  useEffect(() => {
    if (open)
      reset({
        name: goal?.name ?? '',
        targetAmount: goal?.targetAmount ?? 0,
        savedAmount: goal?.savedAmount ?? 0,
        deadline: goal?.deadline ? toDateInput(goal.deadline) : '',
        color: goal?.color ?? '#10b981',
      })
  }, [open, goal, reset])

  const onSubmit = handleSubmit(async (data) => {
    await save.mutateAsync({
      ...data,
      id: goal?.id,
      deadline: data.deadline ? `${data.deadline}T12:00:00.000Z` : null,
    })
    onClose()
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={goal ? 'Editar meta' : 'Nova meta'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="goal-form" loading={save.isPending}>Salvar</Button>
        </>
      }
    >
      <form id="goal-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Nome" htmlFor="g-name" error={errors.name?.message}>
          <Input id="g-name" placeholder="Ex.: Reserva de emergência" {...register('name', { required: 'Informe o nome' })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Valor alvo" htmlFor="g-target" error={errors.targetAmount?.message}>
            <Controller
              control={control}
              name="targetAmount"
              rules={{ validate: (v) => v > 0 || 'Informe o valor alvo' }}
              render={({ field }) => <MoneyInput id="g-target" value={field.value} onChange={field.onChange} invalid={!!errors.targetAmount} />}
            />
          </Field>
          <Field label="Já guardado" htmlFor="g-saved">
            <Controller
              control={control}
              name="savedAmount"
              render={({ field }) => <MoneyInput id="g-saved" value={field.value ?? 0} onChange={field.onChange} />}
            />
          </Field>
        </div>
        <Field label="Prazo (opcional)" htmlFor="g-deadline">
          <Input id="g-deadline" type="date" {...register('deadline')} />
        </Field>
        <Field label="Cor">
          <Controller control={control} name="color" render={({ field }) => <ColorPicker value={field.value} onChange={field.onChange} />} />
        </Field>
      </form>
    </Modal>
  )
}

function ContributeModal({ goal, mode, onClose }: { goal: Goal | null; mode: 'deposit' | 'withdraw'; onClose: () => void }) {
  const [amount, setAmount] = useState(0)
  const contribute = useContributeGoal()

  return (
    <Modal
      open={!!goal}
      onClose={onClose}
      size="sm"
      title={mode === 'deposit' ? 'Guardar dinheiro' : 'Resgatar dinheiro'}
      description={goal ? `${goal.name} · ${formatMoney(goal.savedAmount)} guardados` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button
            disabled={amount <= 0}
            loading={contribute.isPending}
            onClick={() =>
              goal && contribute.mutate({ id: goal.id, amount: mode === 'deposit' ? amount : -amount }, { onSuccess: onClose })
            }
          >
            Confirmar
          </Button>
        </>
      }
    >
      <Field label="Valor" htmlFor="contrib">
        <MoneyInput id="contrib" value={amount} onChange={setAmount} autoFocus />
      </Field>
    </Modal>
  )
}

export default function GoalsPage() {
  const { data: goals, isLoading } = useGoals()
  const del = useDeleteGoal()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Goal | null>(null)
  const [deleting, setDeleting] = useState<Goal | null>(null)
  const [contrib, setContrib] = useState<{ goal: Goal; mode: 'deposit' | 'withdraw' } | null>(null)

  return (
    <>
      <PageHeader
        title="Metas"
        description="Planeje e acompanhe seus objetivos de economia."
        actions={<Button onClick={() => { setEditing(null); setFormOpen(true) }}><Plus className="h-4 w-4" /> Nova meta</Button>}
      />

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-52" />)}</div>
      ) : !goals?.length ? (
        <div className="card">
          <EmptyState
            icon={<Target className="h-5 w-5" />}
            title="Nenhuma meta ainda"
            description="Que tal começar uma reserva de emergência?"
            action={<Button size="sm" onClick={() => setFormOpen(true)}><Plus className="h-4 w-4" /> Criar meta</Button>}
          />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {goals.map((g) => (
            <div key={g.id} className="card group flex flex-col p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="rounded-lg p-2" style={{ backgroundColor: `${g.color}1f`, color: g.color }}>
                    {g.completed ? <CheckCircle2 className="h-5 w-5" /> : <Target className="h-5 w-5" />}
                  </span>
                  <div>
                    <p className="font-semibold">{g.name}</p>
                    {g.deadline && (
                      <p className="flex items-center gap-1 text-xs text-slate-500">
                        <CalendarDays className="h-3 w-3" /> até {formatDate(g.deadline)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                  <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => { setEditing(g); setFormOpen(true) }}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => setDeleting(g)}>
                    <Trash2 className="h-4 w-4 text-rose-500" />
                  </Button>
                </div>
              </div>

              <div className="mt-5 flex items-baseline justify-between">
                <Money cents={g.savedAmount} className="text-2xl font-bold" />
                <span className="text-sm text-slate-500">de {formatMoney(g.targetAmount)}</span>
              </div>
              <ProgressBar value={g.progress} color={g.color} className="mt-2 h-2.5" />
              <p className="mt-2 text-xs text-slate-500">
                {g.completed
                  ? '🎉 Meta alcançada!'
                  : `${g.progress}% · faltam ${formatMoney(g.targetAmount - g.savedAmount)}`}
                {g.monthlyNeeded != null && ` · ${formatMoney(g.monthlyNeeded)}/mês`}
              </p>

              <div className="mt-auto flex gap-2 pt-5">
                <Button size="sm" className="flex-1" onClick={() => setContrib({ goal: g, mode: 'deposit' })}>
                  <Plus className="h-4 w-4" /> Guardar
                </Button>
                <Button size="sm" variant="secondary" className="flex-1" disabled={g.savedAmount === 0} onClick={() => setContrib({ goal: g, mode: 'withdraw' })}>
                  <Minus className="h-4 w-4" /> Resgatar
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <GoalForm open={formOpen} onClose={() => setFormOpen(false)} goal={editing} />
      <ContributeModal key={contrib ? `${contrib.goal.id}-${contrib.mode}` : 'none'} goal={contrib?.goal ?? null} mode={contrib?.mode ?? 'deposit'} onClose={() => setContrib(null)} />
      <ConfirmDialog
        open={!!deleting}
        title="Excluir meta"
        message={`Excluir a meta "${deleting?.name}"?`}
        loading={del.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </>
  )
}
