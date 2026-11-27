import { useState } from 'react'
import { useCategories, useRulePreview, useSaveRule, type RuleInput } from '@/hooks/queries'
import { useDebounce } from '@/hooks/useDebounce'
import { MATCH_TYPE_LABEL, normalizeText } from '@/lib/rules'
import type { CategoryRule, RuleMatchType } from '@/lib/types'
import { Button } from './ui/Button'
import { Field, Input, Select } from './ui/Field'
import { Modal } from './ui/Modal'

interface Props {
  open: boolean
  onClose: () => void
  rule?: CategoryRule | null
  defaults?: Partial<RuleInput>
  onSaved?: (rule: CategoryRule) => void
}

export function RuleFormModal({ open, onClose, rule, defaults, onSaved }: Props) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={rule ? 'Editar regra' : 'Nova regra de categorização'}
      description="Lançamentos cuja descrição corresponder recebem a categoria automaticamente."
    >
      {/* O Modal só monta o conteúdo quando aberto: o estado do formulário nasce dos props a cada abertura */}
      <RuleForm rule={rule} defaults={defaults} onSaved={onSaved} onClose={onClose} />
    </Modal>
  )
}

function RuleForm({ rule, defaults, onSaved, onClose }: Omit<Props, 'open'>) {
  const { data: categories = [] } = useCategories()
  const save = useSaveRule()
  const [pattern, setPattern] = useState(rule?.pattern ?? defaults?.pattern ?? '')
  const [matchType, setMatchType] = useState<RuleMatchType>(rule?.matchType ?? defaults?.matchType ?? 'CONTAINS')
  const [categoryId, setCategoryId] = useState(rule?.categoryId ?? defaults?.categoryId ?? '')
  const [applyToExisting, setApplyToExisting] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const debouncedPattern = useDebounce(pattern, 300)
  const valid = normalizeText(debouncedPattern).length >= 2 && !!categoryId
  const { data: preview, isFetching } = useRulePreview(valid ? { pattern: debouncedPattern, matchType, categoryId } : null)

  const submit = async () => {
    if (normalizeText(pattern).length < 2) return setError('Digite ao menos 2 letras ou números')
    if (!categoryId) return setError('Selecione a categoria')
    const saved = await save.mutateAsync({ id: rule?.id, pattern, matchType, categoryId, applyToExisting: !rule && applyToExisting })
    onSaved?.(saved)
    onClose()
  }

  const groups = [
    ['Despesas', categories.filter((c) => c.type === 'EXPENSE')],
    ['Receitas', categories.filter((c) => c.type === 'INCOME')],
  ] as const

  return (
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <Field label="Se a descrição" htmlFor="rule-match">
            <Select id="rule-match" value={matchType} onChange={(e) => setMatchType(e.target.value as RuleMatchType)}>
              {(Object.keys(MATCH_TYPE_LABEL) as RuleMatchType[]).map((m) => (
                <option key={m} value={m}>
                  {MATCH_TYPE_LABEL[m]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Texto" htmlFor="rule-pattern" error={error ?? undefined}>
            <Input
              id="rule-pattern"
              value={pattern}
              autoFocus
              placeholder="Ex.: uber"
              onChange={(e) => {
                setPattern(e.target.value)
                setError(null)
              }}
            />
          </Field>
        </div>
        <Field label="Usar a categoria" htmlFor="rule-category">
          <Select id="rule-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Selecione…</option>
            {groups.map(([label, list]) => (
              <optgroup key={label} label={label}>
                {list.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </Field>

        <div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60" aria-live="polite" data-testid="rule-preview">
          {!valid ? (
            <p className="text-slate-500">Preencha o texto e a categoria para ver quais lançamentos correspondem.</p>
          ) : !preview ? (
            <p className="text-slate-500">Calculando…</p>
          ) : (
            <div className={isFetching ? 'opacity-60' : undefined}>
              <p>
                Corresponde a <strong>{preview.matchCount}</strong> lançamento(s) existente(s)
                {preview.pendingCount > 0 && (
                  <>
                    , <strong>{preview.pendingCount}</strong> em outra categoria
                  </>
                )}
                .
              </p>
              {preview.examples.length > 0 && (
                <p className="mt-1 truncate text-xs text-slate-500">Ex.: {preview.examples.join(' · ')}</p>
              )}
            </div>
          )}
        </div>

        {!rule && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-600"
              checked={applyToExisting}
              onChange={(e) => setApplyToExisting(e.target.checked)}
            />
            Recategorizar também os lançamentos existentes
          </label>
        )}

        <div className="-mx-5 -mb-4 flex justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={save.isPending}>
            Salvar regra
          </Button>
        </div>
      </form>
  )
}
