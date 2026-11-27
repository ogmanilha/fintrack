import { useEffect, useMemo, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowDownCircle, ArrowLeftRight, ArrowUpCircle } from 'lucide-react'
import { suggestCategory, useAccounts, useCategories, useSaveTransaction, type SuggestionSource, type TransactionInput } from '@/hooks/queries'
import type { Transaction, TransactionType } from '@/lib/types'
import { cn } from '@/lib/cn'
import { formatMoney, toDateInput, today } from '@/lib/format'
import { Button } from './ui/Button'
import { Field, Input, Select, Textarea } from './ui/Field'
import { Modal } from './ui/Modal'
import { MoneyInput } from './ui/MoneyInput'

const schema = z
  .object({
    type: z.enum(['INCOME', 'EXPENSE', 'TRANSFER']),
    description: z.string().trim().min(1, 'Informe a descrição').max(120),
    amount: z.number().int().positive('Informe um valor maior que zero'),
    date: z.string().min(1, 'Informe a data'),
    paid: z.boolean(),
    notes: z.string().max(500).optional(),
    accountId: z.string().min(1, 'Selecione a conta'),
    destinationAccountId: z.string().optional(),
    categoryId: z.string().optional(),
    recurrenceMode: z.enum(['NONE', 'REPEAT', 'INSTALLMENTS']),
    recurrenceCount: z.number({ invalid_type_error: 'Informe a quantidade' }).int().min(2, 'Mínimo 2').max(120, 'Máximo 120'),
  })
  .superRefine((d, ctx) => {
    if (d.type === 'TRANSFER') {
      if (!d.destinationAccountId) ctx.addIssue({ code: 'custom', path: ['destinationAccountId'], message: 'Selecione o destino' })
      else if (d.destinationAccountId === d.accountId)
        ctx.addIssue({ code: 'custom', path: ['destinationAccountId'], message: 'Destino deve ser diferente da origem' })
    } else if (!d.categoryId) {
      ctx.addIssue({ code: 'custom', path: ['categoryId'], message: 'Selecione a categoria' })
    }
  })

type FormValues = z.infer<typeof schema>

const SUGGESTION_HINT: Record<SuggestionSource, string> = {
  rule: '✨ Sugerida pela sua regra',
  history: '✨ Sugerida pelo seu histórico',
  keyword: '✨ Sugerida por palavra-chave',
}

const TYPES: { value: TransactionType; label: string; icon: typeof ArrowUpCircle; active: string }[] = [
  { value: 'EXPENSE', label: 'Despesa', icon: ArrowDownCircle, active: 'bg-rose-600 text-white' },
  { value: 'INCOME', label: 'Receita', icon: ArrowUpCircle, active: 'bg-emerald-600 text-white' },
  { value: 'TRANSFER', label: 'Transferência', icon: ArrowLeftRight, active: 'bg-sky-600 text-white' },
]

interface Props {
  open: boolean
  onClose: () => void
  transaction?: Transaction | null
  defaultType?: TransactionType
}

export function TransactionFormModal({ open, onClose, transaction, defaultType = 'EXPENSE' }: Props) {
  const { data: accounts = [] } = useAccounts()
  const { data: categories = [] } = useCategories()
  const save = useSaveTransaction()
  const isEdit = !!transaction

  const defaults = useMemo<FormValues>(
    () => ({
      type: transaction?.type ?? defaultType,
      description: transaction?.description ?? '',
      amount: transaction?.amount ?? 0,
      date: transaction ? toDateInput(transaction.date) : today(),
      paid: transaction?.paid ?? true,
      notes: transaction?.notes ?? '',
      accountId: transaction?.accountId ?? accounts[0]?.id ?? '',
      destinationAccountId: transaction?.destinationAccountId ?? '',
      categoryId: transaction?.categoryId ?? '',
      recurrenceMode: 'NONE',
      recurrenceCount: 2,
    }),
    [transaction, defaultType, accounts],
  )

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    getValues,
    reset,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: defaults })

  const [suggested, setSuggested] = useState<SuggestionSource | null>(null)

  useEffect(() => {
    if (open) {
      reset(defaults)
      setSuggested(null)
    }
  }, [open, defaults, reset])

  /** Preenche a categoria a partir das regras/histórico quando o usuário ainda não escolheu. */
  const suggestFromDescription = async () => {
    const { description, type, categoryId } = getValues()
    if (isEdit || type === 'TRANSFER' || categoryId || description.trim().length < 2) return
    try {
      const s = await suggestCategory(description.trim(), type)
      if (s.categoryId && !getValues('categoryId') && getValues('type') === type) {
        setValue('categoryId', s.categoryId, { shouldValidate: true })
        setSuggested(s.source)
      }
    } catch {
      /* sugestão é opcional */
    }
  }

  const type = watch('type')
  const mode = watch('recurrenceMode')
  const amount = watch('amount')
  const count = watch('recurrenceCount') || 0
  const filteredCategories = categories.filter((c) => c.type === type)

  const onSubmit = handleSubmit(async (v) => {
    const payload: TransactionInput & { id?: string } = {
      id: transaction?.id,
      type: v.type,
      description: v.description,
      amount: v.amount,
      // Meio-dia UTC evita que o fuso desloque a data para o dia anterior
      date: `${v.date}T12:00:00.000Z`,
      paid: v.paid,
      notes: v.notes || null,
      accountId: v.accountId,
      destinationAccountId: v.type === 'TRANSFER' ? v.destinationAccountId : null,
      categoryId: v.type === 'TRANSFER' ? null : v.categoryId,
      recurrence: !isEdit && v.recurrenceMode !== 'NONE' ? { mode: v.recurrenceMode, count: v.recurrenceCount } : null,
    }
    await save.mutateAsync(payload)
    onClose()
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Editar lançamento' : 'Novo lançamento'}
      description={transaction?.installments ? `Parcela ${transaction.installment} de ${transaction.installments}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="tx-form" loading={save.isPending}>
            Salvar
          </Button>
        </>
      }
    >
      <form id="tx-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {TYPES.map(({ value, label, icon: Icon, active }) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setValue('type', value)
                setValue('categoryId', '')
                setSuggested(null)
              }}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium transition',
                type === value ? active : 'text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-700',
              )}
            >
              <Icon className="h-4 w-4" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Valor" htmlFor="amount" error={errors.amount?.message}>
            <Controller
              control={control}
              name="amount"
              render={({ field }) => (
                <MoneyInput id="amount" value={field.value} onChange={field.onChange} invalid={!!errors.amount} autoFocus />
              )}
            />
          </Field>
          <Field label="Data" htmlFor="date" error={errors.date?.message}>
            <Input id="date" type="date" {...register('date')} />
          </Field>
        </div>

        <Field label="Descrição" htmlFor="description" error={errors.description?.message}>
          <Input id="description" placeholder="Ex.: Supermercado" aria-invalid={!!errors.description} {...register('description', { onBlur: suggestFromDescription })} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={type === 'TRANSFER' ? 'Conta de origem' : 'Conta'} htmlFor="accountId" error={errors.accountId?.message}>
            <Select id="accountId" {...register('accountId')}>
              <option value="">Selecione…</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
          {type === 'TRANSFER' ? (
            <Field label="Conta de destino" htmlFor="destinationAccountId" error={errors.destinationAccountId?.message}>
              <Select id="destinationAccountId" {...register('destinationAccountId')}>
                <option value="">Selecione…</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <Field
              label="Categoria"
              htmlFor="categoryId"
              error={errors.categoryId?.message}
              hint={suggested ? SUGGESTION_HINT[suggested] : undefined}
            >
              <Select id="categoryId" {...register('categoryId', { onChange: () => setSuggested(null) })}>
                <option value="">Selecione…</option>
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>

        {!isEdit && (
          <div className="space-y-3 rounded-lg border border-dashed border-slate-300 p-3 dark:border-slate-700">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Repetição" htmlFor="recurrenceMode">
                <Select id="recurrenceMode" {...register('recurrenceMode')}>
                  <option value="NONE">Não repetir</option>
                  <option value="REPEAT">Repetir mensalmente</option>
                  <option value="INSTALLMENTS">Parcelar valor total</option>
                </Select>
              </Field>
              {mode !== 'NONE' && (
                <Field label="Quantidade de meses" htmlFor="recurrenceCount" error={errors.recurrenceCount?.message}>
                  <Input id="recurrenceCount" type="number" min={2} max={120} {...register('recurrenceCount', { valueAsNumber: true })} />
                </Field>
              )}
            </div>
            {mode !== 'NONE' && count >= 2 && amount > 0 && (
              <p className="text-xs text-slate-500">
                {mode === 'INSTALLMENTS'
                  ? `${count}x de aproximadamente ${formatMoney(Math.floor(amount / count))}`
                  : `${count} lançamentos de ${formatMoney(amount)} (total ${formatMoney(amount * count)})`}
                . Os meses seguintes serão criados como pendentes.
              </p>
            )}
          </div>
        )}

        <Field label="Observações" htmlFor="notes">
          <Textarea id="notes" rows={2} placeholder="Opcional" {...register('notes')} />
        </Field>

        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 rounded accent-brand-600" {...register('paid')} />
          {type === 'INCOME' ? 'Recebido' : 'Pago'} (efetivado — afeta o saldo)
        </label>
      </form>
    </Modal>
  )
}
