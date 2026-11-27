import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Pencil, Plus, Tags, Trash2 } from 'lucide-react'
import { useCategories, useDeleteCategory, useSaveCategory, type CategoryInput } from '@/hooks/queries'
import { CATEGORY_ICONS, CategoryIcon } from '@/lib/icons'
import { cn } from '@/lib/cn'
import type { Category, CategoryType } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { ColorPicker, EmptyState, PageHeader, Skeleton } from '@/components/ui/misc'
import { Modal } from '@/components/ui/Modal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'

function CategoryForm({ open, onClose, category, type }: { open: boolean; onClose: () => void; category: Category | null; type: CategoryType }) {
  const save = useSaveCategory()
  const { register, handleSubmit, control, reset, watch, formState: { errors } } = useForm<CategoryInput>()

  useEffect(() => {
    if (open) reset({ name: category?.name ?? '', type: category?.type ?? type, color: category?.color ?? '#6366f1', icon: category?.icon ?? 'tag' })
  }, [open, category, type, reset])

  const color = watch('color')

  const onSubmit = handleSubmit(async (data) => {
    await save.mutateAsync({ ...data, id: category?.id })
    onClose()
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={category ? 'Editar categoria' : `Nova categoria de ${type === 'INCOME' ? 'receita' : 'despesa'}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="cat-form" loading={save.isPending}>Salvar</Button>
        </>
      }
    >
      <form id="cat-form" onSubmit={onSubmit} className="space-y-4">
        <Field label="Nome" htmlFor="cat-name" error={errors.name?.message}>
          <Input id="cat-name" {...register('name', { required: 'Informe o nome' })} />
        </Field>
        <Field label="Cor">
          <Controller control={control} name="color" render={({ field }) => <ColorPicker value={field.value} onChange={field.onChange} />} />
        </Field>
        <Field label="Ícone">
          <Controller
            control={control}
            name="icon"
            render={({ field }) => (
              <div className="grid grid-cols-8 gap-1.5">
                {Object.entries(CATEGORY_ICONS).map(([name, Icon]) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => field.onChange(name)}
                    aria-label={name}
                    aria-pressed={field.value === name}
                    className={cn(
                      'flex aspect-square items-center justify-center rounded-lg border transition',
                      field.value === name ? 'border-transparent' : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800',
                    )}
                    style={field.value === name ? { backgroundColor: `${color}26`, color } : undefined}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                ))}
              </div>
            )}
          />
        </Field>
      </form>
    </Modal>
  )
}

export default function CategoriesPage() {
  const [tab, setTab] = useState<CategoryType>('EXPENSE')
  const { data, isLoading } = useCategories()
  const del = useDeleteCategory()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)
  const [deleting, setDeleting] = useState<Category | null>(null)

  const list = (data ?? []).filter((c) => c.type === tab)

  return (
    <>
      <PageHeader
        title="Categorias"
        description="Organize seus lançamentos."
        actions={
          <Button onClick={() => { setEditing(null); setFormOpen(true) }}>
            <Plus className="h-4 w-4" /> Nova categoria
          </Button>
        }
      />

      <div className="mb-4 inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {(['EXPENSE', 'INCOME'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            type="button"
            onClick={() => setTab(t)}
            className={cn(
              'rounded-md px-4 py-1.5 text-sm font-medium transition',
              tab === t ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500',
            )}
          >
            {t === 'EXPENSE' ? 'Despesas' : 'Receitas'}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16" />)}
        </div>
      ) : list.length === 0 ? (
        <div className="card">
          <EmptyState icon={<Tags className="h-5 w-5" />} title="Nenhuma categoria" />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((c) => (
            <div key={c.id} className="card group flex items-center gap-3 p-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg" style={{ backgroundColor: `${c.color}1f`, color: c.color }}>
                <CategoryIcon name={c.icon} className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{c.name}</p>
                <p className="text-xs text-slate-500">{c.transactionCount ?? 0} lançamento(s)</p>
              </div>
              <div className="flex opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => { setEditing(c); setFormOpen(true) }}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => setDeleting(c)}>
                  <Trash2 className="h-4 w-4 text-rose-500" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <CategoryForm open={formOpen} onClose={() => setFormOpen(false)} category={editing} type={tab} />
      <ConfirmDialog
        open={!!deleting}
        title="Excluir categoria"
        message={`Excluir "${deleting?.name}"? ${deleting?.transactionCount ? `Os ${deleting.transactionCount} lançamento(s) ficarão sem categoria e os orçamentos dela serão removidos.` : ''}`}
        loading={del.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </>
  )
}
