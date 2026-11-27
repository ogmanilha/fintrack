import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Controller, useForm } from 'react-hook-form'
import { ArrowRight, Pencil, Plus, Tags, Trash2, Wand2 } from 'lucide-react'
import { useApplyRule, useCategories, useCategoryRules, useDeleteCategory, useDeleteRule, useSaveCategory, type CategoryInput } from '@/hooks/queries'
import { MATCH_TYPE_LABEL } from '@/lib/rules'
import { RuleFormModal } from '@/components/RuleFormModal'
import { CATEGORY_ICONS, CategoryIcon } from '@/lib/icons'
import { cn } from '@/lib/cn'
import type { Category, CategoryRule, CategoryType } from '@/lib/types'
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

function RulesPanel({ onNew }: { onNew: () => void }) {
  const { data: rules, isLoading } = useCategoryRules()
  const apply = useApplyRule()
  const del = useDeleteRule()
  const [editing, setEditing] = useState<CategoryRule | null>(null)
  const [deleting, setDeleting] = useState<CategoryRule | null>(null)

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16" />)}
      </div>
    )
  }

  return (
    <>
      <p className="mb-4 text-sm text-slate-500">
        Regras categorizam automaticamente lançamentos importados e sugerem a categoria ao digitar um lançamento novo.
        A mais específica vence: “é igual a” &gt; “começa com” &gt; “contém”.
      </p>
      {!rules?.length ? (
        <div className="card">
          <EmptyState
            icon={<Wand2 className="h-5 w-5" />}
            title="Nenhuma regra ainda"
            description="Ex.: descrição contém “uber” → Transporte."
            action={<Button size="sm" onClick={onNew}><Plus className="h-4 w-4" /> Criar regra</Button>}
          />
        </div>
      ) : (
        <ul className="card divide-y divide-slate-100 dark:divide-slate-800">
          {rules.map((r) => (
            <li key={r.id} className="group flex flex-wrap items-center gap-x-4 gap-y-2 p-4" data-testid="rule-item">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-500">Descrição {MATCH_TYPE_LABEL[r.matchType]}</span>
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold dark:bg-slate-800">{r.pattern}</code>
                <ArrowRight className="h-4 w-4 text-slate-400" />
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md" style={{ backgroundColor: `${r.category.color}1f`, color: r.category.color }}>
                    <CategoryIcon name={r.category.icon} className="h-3.5 w-3.5" />
                  </span>
                  {r.category.name}
                </span>
              </div>
              <span className="text-xs text-slate-500">
                {r.matchCount} lançamento(s){r.pendingCount > 0 && <> · <strong className="text-amber-600">{r.pendingCount} em outra categoria</strong></>}
              </span>
              <div className="flex items-center gap-1">
                {r.pendingCount > 0 && (
                  <Button size="sm" variant="secondary" loading={apply.isPending && apply.variables === r.id} onClick={() => apply.mutate(r.id)}>
                    Aplicar ({r.pendingCount})
                  </Button>
                )}
                <Button size="icon" variant="ghost" aria-label={`Editar regra ${r.pattern}`} onClick={() => setEditing(r)}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" aria-label={`Excluir regra ${r.pattern}`} onClick={() => setDeleting(r)}>
                  <Trash2 className="h-4 w-4 text-rose-500" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <RuleFormModal open={!!editing} onClose={() => setEditing(null)} rule={editing} />
      <ConfirmDialog
        open={!!deleting}
        title="Excluir regra"
        message={`Excluir a regra “${deleting?.pattern}”? Lançamentos já categorizados não mudam.`}
        loading={del.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </>
  )
}

type Tab = CategoryType | 'RULES'
const TABS: [Tab, string][] = [
  ['EXPENSE', 'Despesas'],
  ['INCOME', 'Receitas'],
  ['RULES', 'Regras'],
]

export default function CategoriesPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'regras' ? 'RULES' : params.get('tab') === 'receitas' ? 'INCOME' : 'EXPENSE'
  const setTab = (t: Tab) =>
    setParams(t === 'EXPENSE' ? {} : { tab: t === 'RULES' ? 'regras' : 'receitas' }, { replace: true })

  const { data, isLoading } = useCategories()
  const del = useDeleteCategory()
  const [formOpen, setFormOpen] = useState(false)
  const [ruleOpen, setRuleOpen] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)
  const [deleting, setDeleting] = useState<Category | null>(null)

  const list = (data ?? []).filter((c) => c.type === tab)

  return (
    <>
      <PageHeader
        title="Categorias"
        description="Organize seus lançamentos e automatize a categorização."
        actions={
          tab === 'RULES' ? (
            <Button onClick={() => setRuleOpen(true)}>
              <Plus className="h-4 w-4" /> Nova regra
            </Button>
          ) : (
            <Button onClick={() => { setEditing(null); setFormOpen(true) }}>
              <Plus className="h-4 w-4" /> Nova categoria
            </Button>
          )
        }
      />

      <div className="mb-4 inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {TABS.map(([t, label]) => (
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
            {label}
          </button>
        ))}
      </div>

      {tab === 'RULES' ? (
        <RulesPanel onNew={() => setRuleOpen(true)} />
      ) : isLoading ? (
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

      <CategoryForm open={formOpen} onClose={() => setFormOpen(false)} category={editing} type={tab === 'RULES' ? 'EXPENSE' : tab} />
      <RuleFormModal open={ruleOpen} onClose={() => setRuleOpen(false)} />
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
