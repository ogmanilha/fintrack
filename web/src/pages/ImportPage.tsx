import { useMemo, useRef, useState, type DragEvent } from 'react'
import { Link } from 'react-router'
import axios from 'axios'
import { AlertTriangle, CheckCircle2, FileSpreadsheet, FileUp, Landmark, RotateCcw, Upload, Wallet, Wand2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  useAccounts, useCategories, useImportCommit, useImportPreview,
  type ColumnMapping, type ImportPreview, type ImportPreviewRow,
} from '@/hooks/queries'
import { getErrorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { MAX_IMPORT_BYTES, readStatementFile } from '@/lib/files'
import { formatDate } from '@/lib/format'
import type { ApiErrorBody, CategoryRule } from '@/lib/types'
import { ruleMatches, suggestPattern } from '@/lib/rules'
import { RuleFormModal } from '@/components/RuleFormModal'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Badge, EmptyState, Money, PageHeader, Skeleton, Spinner } from '@/components/ui/misc'

interface EditableRow extends ImportPreviewRow {
  selected: boolean
}

interface LoadedFile {
  name: string
  content: string
}

interface MappingRequest {
  headers: string[]
  sample: string[][]
}

const STATUS: Record<ImportPreviewRow['status'], { label: string; className: string }> = {
  new: { label: 'Novo', className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' },
  duplicate: { label: 'Possível duplicado', className: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400' },
  imported: { label: 'Já importado', className: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400' },
}

function Dropzone({ onFile, loading }: { onFile: (file: File) => void; loading: boolean }) {
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) onFile(file)
  }

  return (
    <label
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition',
        dragging
          ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/10'
          : 'border-slate-300 hover:border-brand-400 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/50',
      )}
    >
      {loading ? <Spinner /> : <FileUp className="h-8 w-8 text-brand-600" />}
      <span className="font-medium">Arraste o extrato aqui ou clique para escolher</span>
      <span className="text-sm text-slate-500">Arquivos .ofx ou .csv de até 2 MB</span>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,.ofx,.txt,text/csv,application/x-ofx"
        className="sr-only"
        aria-label="Arquivo do extrato"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onFile(file)
          e.target.value = ''
        }}
      />
    </label>
  )
}

function MappingForm({
  request,
  onApply,
  loading,
}: {
  request: MappingRequest
  onApply: (m: ColumnMapping) => void
  loading: boolean
}) {
  const guess = (re: RegExp, fallback: number) => {
    const i = request.headers.findIndex((h) => re.test(h.toLowerCase()))
    return i === -1 ? fallback : i
  }
  const [mapping, setMapping] = useState<ColumnMapping>({
    date: guess(/dat|quando|dia/, 0),
    description: guess(/desc|hist|nome|o que/, Math.min(1, request.headers.length - 1)),
    amount: guess(/val|quant|amount/, request.headers.length - 1),
  })

  const fields: [keyof ColumnMapping, string][] = [
    ['date', 'Coluna da data'],
    ['description', 'Coluna da descrição'],
    ['amount', 'Coluna do valor'],
  ]

  return (
    <section className="card p-5">
      <div className="mb-4 flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
        <div>
          <h2 className="font-semibold">Indique as colunas do arquivo</h2>
          <p className="text-sm text-slate-500">
            Não reconhecemos o cabeçalho automaticamente. A primeira linha do arquivo deve conter os nomes das colunas.
          </p>
        </div>
      </div>

      <div className="mb-4 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-900/60">
            <tr>
              {request.headers.map((h, i) => (
                <th key={i} className="px-3 py-2 text-left font-medium whitespace-nowrap">
                  {h || `Coluna ${i + 1}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {request.sample.map((row, r) => (
              <tr key={r} className="border-t border-slate-100 dark:border-slate-800">
                {request.headers.map((_, i) => (
                  <td key={i} className="px-3 py-1.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                    {row[i]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {fields.map(([key, label]) => (
          <Field key={key} label={label} htmlFor={`map-${key}`}>
            <Select
              id={`map-${key}`}
              value={mapping[key]}
              onChange={(e) => setMapping((m) => ({ ...m, [key]: Number(e.target.value) }))}
            >
              {request.headers.map((h, i) => (
                <option key={i} value={i}>
                  {h || `Coluna ${i + 1}`}
                </option>
              ))}
            </Select>
          </Field>
        ))}
      </div>
      <Button className="mt-4" loading={loading} onClick={() => onApply(mapping)}>
        Aplicar colunas
      </Button>
    </section>
  )
}

function CategorySelect({
  row,
  categories,
  onChange,
  onCreateRule,
  className,
}: {
  row: EditableRow
  categories: { id: string; name: string; type: string }[]
  onChange: (id: string | null) => void
  onCreateRule: () => void
  className?: string
}) {
  return (
    <div className="flex items-center gap-1">
    <Select
      value={row.categoryId ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
      aria-label={`Categoria de ${row.description}`}
      aria-invalid={row.selected && !row.categoryId}
      className={cn('h-8 py-0', className)}
    >
      <option value="">Selecione…</option>
      {categories
        .filter((c) => c.type === row.type)
        .map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
    </Select>
      <button
        type="button"
        onClick={onCreateRule}
        title={row.categorySource === 'rule' ? 'Categorizada por uma regra · criar outra' : 'Criar regra a partir desta descrição'}
        aria-label={`Criar regra a partir de ${row.description}`}
        className={cn(
          'shrink-0 rounded-md p-1.5 transition hover:bg-slate-100 dark:hover:bg-slate-800',
          row.categorySource === 'rule' ? 'text-brand-600' : 'text-slate-400 hover:text-brand-600',
        )}
      >
        <Wand2 className="h-4 w-4" />
      </button>
    </div>
  )
}

export default function ImportPage() {
  const { data: accounts = [], isLoading: accountsLoading } = useAccounts()
  const { data: categories = [] } = useCategories()
  const previewMutation = useImportPreview()
  const commit = useImportCommit()

  const [accountId, setAccountId] = useState('')
  const [invertSigns, setInvertSigns] = useState(false)
  const [file, setFile] = useState<LoadedFile | null>(null)
  const [mapping, setMapping] = useState<ColumnMapping | undefined>()
  const [mappingRequest, setMappingRequest] = useState<MappingRequest | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [rows, setRows] = useState<EditableRow[]>([])
  const [result, setResult] = useState<{ imported: number; skipped: number; accountId: string } | null>(null)
  const [reading, setReading] = useState(false)
  const [ruleFor, setRuleFor] = useState<EditableRow | null>(null)

  /** Nova regra vale na hora para as demais linhas parecidas desta importação. */
  const applyRuleLocally = (rule: CategoryRule) => {
    let affected = 0
    setRows((rs) =>
      rs.map((r) => {
        if (r.type !== rule.category.type || !ruleMatches(rule.pattern, rule.matchType, r.description)) return r
        affected++
        return { ...r, categoryId: rule.categoryId, categorySource: 'rule' }
      }),
    )
    setTimeout(() => affected && toast.info(`Regra aplicada a ${affected} linha(s) desta importação`), 0)
  }

  const defaultAccount =
    accounts.find((a) => a.type === 'CHECKING') ?? accounts.find((a) => a.type !== 'CREDIT_CARD') ?? accounts[0]
  const selectedAccount = accountId || defaultAccount?.id || ''

  const runPreview = async (next: Partial<{ file: LoadedFile; accountId: string; invertSigns: boolean; mapping?: ColumnMapping }> = {}) => {
    const f = next.file ?? file
    const acc = next.accountId ?? selectedAccount
    if (!f || !acc) return
    const map = 'mapping' in next ? next.mapping : mapping
    try {
      const data = await previewMutation.mutateAsync({
        accountId: acc,
        filename: f.name,
        content: f.content,
        invertSigns: next.invertSigns ?? invertSigns,
        mapping: map,
      })
      setMappingRequest(null)
      setPreview(data)
      setRows(data.rows.map((r) => ({ ...r, selected: r.status === 'new' })))
    } catch (err) {
      if (axios.isAxiosError<ApiErrorBody>(err) && err.response?.data?.error?.code === 'CSV_COLUMNS_NOT_FOUND') {
        const details = err.response.data.error.details as unknown as MappingRequest
        setPreview(null)
        setMappingRequest(details)
        return
      }
      setPreview(null)
      toast.error(getErrorMessage(err))
    }
  }

  const onFile = async (f: File) => {
    if (f.size > MAX_IMPORT_BYTES) {
      toast.error('Arquivo muito grande (máximo de 2 MB)')
      return
    }
    setReading(true)
    try {
      const loaded = { name: f.name, content: await readStatementFile(f) }
      setFile(loaded)
      setMapping(undefined)
      setResult(null)
      await runPreview({ file: loaded, mapping: undefined })
    } finally {
      setReading(false)
    }
  }

  const reset = () => {
    setFile(null)
    setPreview(null)
    setRows([])
    setMapping(undefined)
    setMappingRequest(null)
    setResult(null)
  }

  const updateRow = (index: number, patch: Partial<EditableRow>) =>
    setRows((rs) => rs.map((r, i) => (i === index ? { ...r, ...patch } : r)))

  const selected = rows.filter((r) => r.selected)
  const missingCategory = selected.filter((r) => !r.categoryId).length
  const totals = useMemo(
    () =>
      selected.reduce(
        (acc, r) => (r.type === 'INCOME' ? { ...acc, income: acc.income + r.amount } : { ...acc, expense: acc.expense + r.amount }),
        { income: 0, expense: 0 },
      ),
    [selected],
  )
  const allSelected = rows.length > 0 && selected.length === rows.length

  const doCommit = async () => {
    if (!preview) return
    const data = await commit.mutateAsync({
      accountId: preview.account.id,
      rows: selected.map(({ date, description, amount, type, categoryId, externalId }) => ({
        date,
        description: description.trim(),
        amount,
        type,
        categoryId,
        externalId,
      })),
    })
    setResult({ ...data, accountId: preview.account.id })
    setPreview(null)
    setRows([])
    setFile(null)
  }

  const loading = reading || previewMutation.isPending

  return (
    <>
      <PageHeader
        title="Importar extrato"
        description="Traga lançamentos do seu banco a partir de arquivos OFX ou CSV."
        actions={
          (preview || mappingRequest) && (
            <Button variant="secondary" onClick={reset}>
              <RotateCcw className="h-4 w-4" /> Outro arquivo
            </Button>
          )
        }
      />

      {!preview && !mappingRequest && !result && (
        <Link
          to="/banks"
          className="mb-6 flex items-center gap-3 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-800 transition hover:bg-brand-100 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-200"
        >
          <Landmark className="h-5 w-5 shrink-0" />
          <span>
            <strong>Cansou de exportar arquivo?</strong> Conecte o banco e os lançamentos chegam sozinhos.
          </span>
        </Link>
      )}

      {result && (
        <section className="card mb-6 p-6">
          <EmptyState
            icon={<CheckCircle2 className="h-6 w-6 text-emerald-500" />}
            title={`${result.imported} lançamento(s) importado(s)`}
            description={result.skipped ? `${result.skipped} já existiam nesta conta e foram ignorados.` : 'Tudo pronto!'}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to={`/transactions?month=all&accountId=${result.accountId}`}>
                  <Button>Ver lançamentos</Button>
                </Link>
                <Button variant="secondary" onClick={reset}>
                  Importar outro arquivo
                </Button>
              </div>
            }
          />
        </section>
      )}

      {/* Sem contas ainda carregadas, o upload não teria destino: aguarda em vez de ignorar o arquivo */}
      {accountsLoading && !preview && !result && <Skeleton className="h-64" />}

      {!accountsLoading && accounts.length === 0 && (
        <section className="card">
          <EmptyState
            icon={<Wallet className="h-5 w-5" />}
            title="Cadastre uma conta primeiro"
            description="Os lançamentos importados precisam de uma conta de destino."
            action={
              <Link to="/accounts">
                <Button size="sm">Ir para Contas</Button>
              </Link>
            }
          />
        </section>
      )}

      {/* Passo 1: conta e arquivo */}
      {!accountsLoading && accounts.length > 0 && !preview && !result && (
        <div className="grid items-start gap-6 lg:grid-cols-3">
          <section className="card space-y-4 p-5 lg:col-span-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Importar para a conta" htmlFor="import-account">
                <Select
                  id="import-account"
                  value={selectedAccount}
                  onChange={(e) => {
                    setAccountId(e.target.value)
                    if (file) runPreview({ accountId: e.target.value })
                  }}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <label className="flex items-start gap-2 pt-7 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 accent-brand-600"
                  checked={invertSigns}
                  onChange={(e) => setInvertSigns(e.target.checked)}
                />
                <span>
                  Fatura de cartão em CSV
                  <span className="block text-xs text-slate-500">Compras aparecem com valor positivo no arquivo</span>
                </span>
              </label>
            </div>
            {file && mappingRequest ? (
              <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
                <FileSpreadsheet className="h-4 w-4" /> {file.name}
              </p>
            ) : (
              <Dropzone onFile={onFile} loading={loading} />
            )}
          </section>

          <aside className="card space-y-3 p-5 text-sm text-slate-600 dark:text-slate-400">
            <h2 className="font-semibold text-slate-900 dark:text-slate-100">Como funciona</h2>
            <ol className="list-decimal space-y-2 pl-4">
              <li>Exporte o extrato no site ou app do banco — prefira <strong>OFX</strong> (Money/Quicken).</li>
              <li>Revise a prévia: categorias são sugeridas pelo seu histórico e por palavras-chave.</li>
              <li>Lançamentos já importados são detectados e não duplicam, mesmo reenviando o arquivo.</li>
            </ol>
            <p className="text-xs">
              CSV: reconhecemos colunas de data, descrição e valor (ou débito/crédito) da maioria dos bancos, inclusive o
              arquivo exportado pelo próprio FinTrack.
            </p>
          </aside>
        </div>
      )}

      {mappingRequest && !preview && (
        <div className="mt-6">
          <MappingForm
            request={mappingRequest}
            loading={previewMutation.isPending}
            onApply={(m) => {
              setMapping(m)
              runPreview({ mapping: m })
            }}
          />
        </div>
      )}

      {/* Passo 2: prévia */}
      {preview && (
        <div className="space-y-4">
          <section className="card flex flex-wrap items-center gap-x-6 gap-y-3 p-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="rounded-lg bg-brand-50 p-2 text-brand-600 dark:bg-brand-500/15">
                <FileSpreadsheet className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold">{preview.filename}</p>
                <p className="text-xs text-slate-500">
                  {preview.format} · para <strong>{preview.account.name}</strong>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge className={STATUS.new.className}>{preview.summary.new} novo(s)</Badge>
              {preview.summary.duplicate > 0 && (
                <Badge className={STATUS.duplicate.className}>{preview.summary.duplicate} possível(is) duplicado(s)</Badge>
              )}
              {preview.summary.imported > 0 && (
                <Badge className={STATUS.imported.className}>{preview.summary.imported} já importado(s)</Badge>
              )}
            </div>
            {preview.format === 'CSV' && (
              <label className="flex items-center gap-2 text-sm sm:ml-auto">
                <input
                  type="checkbox"
                  className="accent-brand-600"
                  checked={invertSigns}
                  onChange={(e) => {
                    setInvertSigns(e.target.checked)
                    runPreview({ invertSigns: e.target.checked })
                  }}
                />
                Inverter sinais (fatura de cartão)
              </label>
            )}
          </section>

          {preview.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-500/10 dark:text-amber-300">
              {preview.warnings.map((w) => (
                <p key={w} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {w}
                </p>
              ))}
            </div>
          )}

          {rows.length === 0 ? (
            <section className="card">
              <EmptyState icon={<FileSpreadsheet className="h-5 w-5" />} title="Nenhum lançamento encontrado no arquivo" />
            </section>
          ) : (
            <section className={cn('card overflow-hidden', previewMutation.isPending && 'opacity-60')}>
              {/* Celular: cartões */}
              <ul className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
                {rows.map((row, i) => (
                  <li key={row.externalId} className={cn('space-y-2 p-4', !row.selected && 'opacity-50')} data-testid="import-row-mobile">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-brand-600"
                        aria-label={`Importar ${row.description}`}
                        checked={row.selected}
                        onChange={(e) => updateRow(i, { selected: e.target.checked })}
                      />
                      <span className="text-xs text-slate-500 tabular">{formatDate(row.date)}</span>
                      <Badge className={STATUS[row.status].className}>{STATUS[row.status].label}</Badge>
                      <Money
                        cents={row.type === 'INCOME' ? row.amount : -row.amount}
                        signed={row.type === 'INCOME'}
                        className={cn(
                          'ml-auto text-sm font-semibold',
                          row.type === 'INCOME' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
                        )}
                      />
                    </div>
                    <Input
                      value={row.description}
                      maxLength={120}
                      onChange={(e) => updateRow(i, { description: e.target.value })}
                      aria-label={`Descrição da linha ${row.line}`}
                      className="h-9"
                    />
                    <CategorySelect
                      row={row}
                      categories={categories}
                      onChange={(categoryId) => updateRow(i, { categoryId, categorySource: null })}
                      onCreateRule={() => setRuleFor(row)}
                      className="h-9 flex-1"
                    />
                  </li>
                ))}
              </ul>

              {/* Desktop: tabela */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          className="accent-brand-600"
                          aria-label="Selecionar todos"
                          checked={allSelected}
                          onChange={(e) => setRows((rs) => rs.map((r) => ({ ...r, selected: e.target.checked })))}
                        />
                      </th>
                      <th className="px-2 py-3">Data</th>
                      <th className="px-2 py-3">Descrição</th>
                      <th className="px-2 py-3">Categoria</th>
                      <th className="px-2 py-3 text-right">Valor</th>
                      <th className="px-4 py-3">Situação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((row, i) => (
                      <tr key={row.externalId} className={cn(!row.selected && 'opacity-50')} data-testid="import-row">
                        <td className="px-4 py-2">
                          <input
                            type="checkbox"
                            className="accent-brand-600"
                            aria-label={`Importar ${row.description}`}
                            checked={row.selected}
                            onChange={(e) => updateRow(i, { selected: e.target.checked })}
                          />
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap text-slate-500 tabular">{formatDate(row.date)}</td>
                        <td className="px-2 py-2">
                          <Input
                            value={row.description}
                            maxLength={120}
                            onChange={(e) => updateRow(i, { description: e.target.value })}
                            aria-label={`Descrição da linha ${row.line}`}
                            className="h-8 min-w-48"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <CategorySelect
                            row={row}
                            categories={categories}
                            onChange={(categoryId) => updateRow(i, { categoryId, categorySource: null })}
                            onCreateRule={() => setRuleFor(row)}
                            className="min-w-40"
                          />
                        </td>
                        <td
                          className={cn(
                            'px-2 py-2 text-right font-semibold whitespace-nowrap',
                            row.type === 'INCOME' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
                          )}
                        >
                          <Money cents={row.type === 'INCOME' ? row.amount : -row.amount} signed={row.type === 'INCOME'} />
                        </td>
                        <td className="px-4 py-2">
                          <Badge className={STATUS[row.status].className}>{STATUS[row.status].label}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Barra de confirmação */}
          <div className="card sticky bottom-4 flex flex-wrap items-center justify-between gap-3 p-4 shadow-lg">
            <div className="text-sm">
              <p className="font-medium">{selected.length} de {rows.length} selecionado(s)</p>
              <p className="text-xs text-slate-500">
                Entradas <Money cents={totals.income} className="text-emerald-600" /> · Saídas{' '}
                <Money cents={-totals.expense} className="text-rose-600" />
                {missingCategory > 0 && (
                  <span className="ml-2 text-rose-600">· {missingCategory} sem categoria</span>
                )}
              </p>
            </div>
            <Button disabled={selected.length === 0 || missingCategory > 0} loading={commit.isPending} onClick={doCommit}>
              <Upload className="h-4 w-4" /> Importar {selected.length} lançamento(s)
            </Button>
          </div>
        </div>
      )}
      <RuleFormModal
        open={!!ruleFor}
        onClose={() => setRuleFor(null)}
        defaults={ruleFor ? { pattern: suggestPattern(ruleFor.description), categoryId: ruleFor.categoryId ?? '' } : undefined}
        onSaved={applyRuleLocally}
      />
    </>
  )
}
