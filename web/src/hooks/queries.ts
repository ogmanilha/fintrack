import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, getErrorMessage } from '@/lib/api'
import type { Account, AnnualReport, BankConnection, BankSyncSummary, Forecast, ForecastMode, Budget, CardInfo, CompareReport, StatementDetail, StatementSummary, Category, CategoryRule, CategoryType, Dashboard, Goal, NotificationList, Paginated, RuleMatchType, Transaction, User } from '@/lib/types'

/** Mutação padrão: invalida as chaves afetadas e exibe toast de sucesso/erro. */
function useApiMutation<TVars, TData = unknown>(
  fn: (vars: TVars) => Promise<TData>,
  opts: { invalidate: string[][]; success?: string | ((data: TData) => string) },
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => {
      opts.invalidate.forEach((queryKey) => qc.invalidateQueries({ queryKey }))
      if (opts.success) toast.success(typeof opts.success === 'function' ? opts.success(data) : opts.success)
    },
    onError: (err) => {
      toast.error(getErrorMessage(err))
    },
  })
}

// Tudo que altera lançamentos afeta saldos, dashboard e orçamentos
const FINANCIAL = [['transactions'], ['accounts'], ['dashboard'], ['budgets'], ['categories'], ['notifications'], ['reports'], ['statements'], ['forecast']]

/* ---------- Dashboard ---------- */
export const useDashboard = (month: string) =>
  useQuery({
    queryKey: ['dashboard', month],
    queryFn: () => api.get<Dashboard>('/dashboard', { params: { month } }).then((r) => r.data),
    placeholderData: keepPreviousData,
  })

export const useEvolution = (month: string, months: number) =>
  useQuery({
    queryKey: ['dashboard', 'evolution', month, months],
    queryFn: () =>
      api.get<Dashboard['evolution']>('/dashboard/evolution', { params: { month, months } }).then((r) => r.data),
    placeholderData: keepPreviousData,
  })

/* ---------- Contas ---------- */
export const useAccounts = (includeArchived = false) =>
  useQuery({
    queryKey: ['accounts', { includeArchived }],
    queryFn: () => api.get<Account[]>('/accounts', { params: { includeArchived } }).then((r) => r.data),
  })

export type AccountInput = Pick<Account, 'name' | 'type' | 'initialBalance' | 'color' | 'closingDay' | 'dueDay' | 'creditLimit'>

export const useSaveAccount = () =>
  useApiMutation(
    ({ id, ...data }: Partial<AccountInput & { archived: boolean }> & { id?: string }) =>
      (id ? api.patch(`/accounts/${id}`, data) : api.post('/accounts', data)).then((r) => r.data),
    { invalidate: FINANCIAL, success: 'Conta salva' },
  )

export const useDeleteAccount = () =>
  useApiMutation((id: string) => api.delete(`/accounts/${id}`), { invalidate: FINANCIAL, success: 'Conta excluída' })

/* ---------- Categorias ---------- */
export const useCategories = (type?: CategoryType) =>
  useQuery({
    queryKey: ['categories', { type }],
    queryFn: () => api.get<Category[]>('/categories', { params: { type } }).then((r) => r.data),
  })

export type CategoryInput = Pick<Category, 'name' | 'type' | 'color' | 'icon'>

export const useSaveCategory = () =>
  useApiMutation(
    ({ id, type, ...data }: Partial<CategoryInput> & { id?: string }) =>
      (id ? api.patch(`/categories/${id}`, data) : api.post('/categories', { ...data, type })).then((r) => r.data),
    { invalidate: FINANCIAL, success: 'Categoria salva' },
  )

export const useDeleteCategory = () =>
  useApiMutation((id: string) => api.delete(`/categories/${id}`), {
    invalidate: FINANCIAL,
    success: 'Categoria excluída',
  })

/* ---------- Lançamentos ---------- */
export interface TransactionFilters {
  page?: number
  pageSize?: number
  month?: string
  type?: string
  accountId?: string
  categoryId?: string
  paid?: string
  search?: string
  sort?: string
  order?: string
}

export function cleanParams<T extends object>(params: T) {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null))
}

export const useTransactions = (filters: TransactionFilters) =>
  useQuery({
    queryKey: ['transactions', filters],
    queryFn: () =>
      api.get<Paginated<Transaction>>('/transactions', { params: cleanParams(filters) }).then((r) => r.data),
    placeholderData: keepPreviousData,
  })

export interface TransactionInput {
  type: Transaction['type']
  description: string
  amount: number
  date: string
  paid: boolean
  notes?: string | null
  accountId: string
  destinationAccountId?: string | null
  categoryId?: string | null
  recurrence?: { mode: 'REPEAT' | 'INSTALLMENTS'; count: number } | null
}

export const useSaveTransaction = () =>
  useApiMutation(
    ({ id, recurrence, ...data }: TransactionInput & { id?: string }) =>
      (id ? api.patch(`/transactions/${id}`, data) : api.post('/transactions', { ...data, recurrence })).then(
        (r) => r.data,
      ),
    {
      invalidate: FINANCIAL,
      success: (data) => (Array.isArray(data) && data.length > 1 ? `${data.length} lançamentos criados` : 'Lançamento salvo'),
    },
  )

export const useTogglePaid = () =>
  useApiMutation(
    ({ id, paid }: { id: string; paid: boolean }) => api.patch(`/transactions/${id}`, { paid }).then((r) => r.data),
    { invalidate: FINANCIAL },
  )

export const useDeleteTransaction = () =>
  useApiMutation(
    ({ id, scope }: { id: string; scope: 'single' | 'series' }) =>
      api.delete<{ deleted: number }>(`/transactions/${id}`, { params: { scope } }).then((r) => r.data),
    {
      invalidate: FINANCIAL,
      success: (d) => (d.deleted > 1 ? `${d.deleted} lançamentos excluídos` : 'Lançamento excluído'),
    },
  )

/* ---------- Orçamentos ---------- */
export const useBudgets = (month: string) =>
  useQuery({
    queryKey: ['budgets', month],
    queryFn: () => api.get<Budget[]>('/budgets', { params: { month } }).then((r) => r.data),
  })

export const useSaveBudget = () =>
  useApiMutation(
    (data: { categoryId: string; month: string; amount: number }) => api.post('/budgets', data).then((r) => r.data),
    { invalidate: [['budgets'], ['dashboard']], success: 'Orçamento salvo' },
  )

export const useDeleteBudget = () =>
  useApiMutation((id: string) => api.delete(`/budgets/${id}`), {
    invalidate: [['budgets'], ['dashboard']],
    success: 'Orçamento removido',
  })

export const useCopyBudgets = () =>
  useApiMutation(
    (data: { from: string; to: string }) => api.post<{ copied: number }>('/budgets/copy', data).then((r) => r.data),
    {
      invalidate: [['budgets'], ['dashboard']],
      success: (d) => (d.copied ? `${d.copied} orçamento(s) copiado(s)` : 'Nenhum orçamento novo para copiar'),
    },
  )

/* ---------- Metas ---------- */
export const useGoals = () =>
  useQuery({ queryKey: ['goals'], queryFn: () => api.get<Goal[]>('/goals').then((r) => r.data) })

export type GoalInput = { name: string; targetAmount: number; savedAmount?: number; deadline: string | null; color: string }

export const useSaveGoal = () =>
  useApiMutation(
    ({ id, ...data }: GoalInput & { id?: string }) =>
      (id ? api.patch(`/goals/${id}`, data) : api.post('/goals', data)).then((r) => r.data),
    { invalidate: [['goals']], success: 'Meta salva' },
  )

export const useContributeGoal = () =>
  useApiMutation(
    ({ id, amount }: { id: string; amount: number }) =>
      api.post<Goal>(`/goals/${id}/contribute`, { amount }).then((r) => r.data),
    { invalidate: [['goals']], success: (g) => (g.completed ? '🎉 Meta concluída!' : 'Valor atualizado') },
  )

export const useDeleteGoal = () =>
  useApiMutation((id: string) => api.delete(`/goals/${id}`), { invalidate: [['goals']], success: 'Meta excluída' })

/* ---------- Perfil ---------- */
export const useUpdateProfile = () =>
  useApiMutation(
    (data: Partial<Pick<User, 'name' | 'currency' | 'billRemindersEnabled' | 'notifyDaysBefore' | 'budgetAlertsEnabled' | 'budgetAlertThreshold' | 'forecastAlertsEnabled'>>) =>
      api.patch<User>('/me', data).then((r) => r.data),
    {
    invalidate: [['me'], ['notifications']],
    success: 'Perfil atualizado',
  },
  )

export const useChangePassword = () =>
  useApiMutation(
    (data: { currentPassword: string; newPassword: string }) => api.post('/auth/password', data),
    { invalidate: [], success: 'Senha alterada. Outras sessões foram encerradas.' },
  )

/* ---------- Importação ---------- */
export interface ImportPreviewRow {
  line: number
  date: string
  description: string
  amount: number
  type: 'INCOME' | 'EXPENSE'
  categoryId: string | null
  categorySource?: 'file' | 'rule' | 'history' | 'keyword' | 'default' | null
  externalId: string
  status: 'new' | 'duplicate' | 'imported'
}

export interface ImportPreview {
  format: 'CSV' | 'OFX'
  filename: string | null
  account: { id: string; name: string }
  columns: Record<string, string> | null
  warnings: string[]
  summary: { total: number; new: number; duplicate: number; imported: number; income: number; expense: number }
  rows: ImportPreviewRow[]
}

export interface ColumnMapping {
  date: number
  description: number
  amount: number
}

export interface ImportPreviewInput {
  accountId: string
  filename: string
  content: string
  invertSigns: boolean
  mapping?: ColumnMapping
}

/** Sem toast automático: a página trata o erro de colunas não reconhecidas pedindo o mapeamento. */
export const useImportPreview = () =>
  useMutation({
    mutationFn: (data: ImportPreviewInput) => api.post<ImportPreview>('/imports/preview', data).then((r) => r.data),
  })

export const useImportCommit = () =>
  useApiMutation(
    (data: { accountId: string; rows: Omit<ImportPreviewRow, 'line' | 'status'>[] }) =>
      api.post<{ imported: number; skipped: number }>('/imports/commit', data).then((r) => r.data),
    {
      invalidate: FINANCIAL,
      success: (d) =>
        `${d.imported} lançamento(s) importado(s)` + (d.skipped ? ` · ${d.skipped} já existiam e foram ignorados` : ''),
    },
  )

/* ---------- Notificações ---------- */
export const useNotifications = () =>
  useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get<NotificationList>('/notifications').then((r) => r.data),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })

export const useMarkNotificationRead = () =>
  useApiMutation((id: string) => api.post(`/notifications/${id}/read`), { invalidate: [['notifications']] })

export const useMarkAllNotificationsRead = () =>
  useApiMutation(() => api.post('/notifications/read-all'), { invalidate: [['notifications']] })

/* ---------- Regras de categorização ---------- */
export const useCategoryRules = () =>
  useQuery({ queryKey: ['category-rules'], queryFn: () => api.get<CategoryRule[]>('/category-rules').then((r) => r.data) })

export interface RuleInput {
  pattern: string
  matchType: RuleMatchType
  categoryId: string
}

export const useRulePreview = (input: RuleInput | null) =>
  useQuery({
    queryKey: ['category-rules', 'preview', input],
    queryFn: () =>
      api
        .post<{ matchCount: number; pendingCount: number; examples: string[] }>('/category-rules/preview', input)
        .then((r) => r.data),
    enabled: !!input,
    placeholderData: keepPreviousData,
    retry: false,
  })

export const useSaveRule = () =>
  useApiMutation(
    ({ id, applyToExisting, ...data }: RuleInput & { id?: string; applyToExisting?: boolean }) =>
      (id ? api.patch(`/category-rules/${id}`, data) : api.post('/category-rules', { ...data, applyToExisting })).then(
        (r) => r.data as CategoryRule & { applied?: number },
      ),
    {
      invalidate: [['category-rules'], ...FINANCIAL],
      success: (r) => (r.applied ? `Regra salva · ${r.applied} lançamento(s) recategorizado(s)` : 'Regra salva'),
    },
  )

export const useApplyRule = () =>
  useApiMutation((id: string) => api.post<{ updated: number }>(`/category-rules/${id}/apply`).then((r) => r.data), {
    invalidate: [['category-rules'], ...FINANCIAL],
    success: (d) => (d.updated ? `${d.updated} lançamento(s) recategorizado(s)` : 'Nada para recategorizar'),
  })

export const useDeleteRule = () =>
  useApiMutation((id: string) => api.delete(`/category-rules/${id}`), {
    invalidate: [['category-rules']],
    success: 'Regra excluída',
  })

export type SuggestionSource = 'rule' | 'history' | 'keyword'

export const suggestCategory = (description: string, type: 'INCOME' | 'EXPENSE') =>
  api
    .get<{ categoryId: string | null; source: SuggestionSource | null }>('/categorization/suggest', { params: { description, type } })
    .then((r) => r.data)

/* ---------- Relatórios ---------- */
export const useAnnualReport = (year: number) =>
  useQuery({
    queryKey: ['reports', 'annual', year],
    queryFn: () => api.get<AnnualReport>('/reports/annual', { params: { year } }).then((r) => r.data),
    placeholderData: keepPreviousData,
  })

export const useCompareReport = (a: string, b: string) =>
  useQuery({
    queryKey: ['reports', 'compare', a, b],
    queryFn: () => api.get<CompareReport>('/reports/compare', { params: { a, b } }).then((r) => r.data),
    placeholderData: keepPreviousData,
  })

/* ---------- Faturas de cartão ---------- */
export const useStatements = (accountId: string) =>
  useQuery({
    queryKey: ['statements', accountId],
    queryFn: () =>
      api
        .get<{ card: CardInfo; openMonth: string; statements: StatementSummary[] }>(`/accounts/${accountId}/statements`, {
          params: { past: 12, future: 3 },
        })
        .then((r) => r.data),
    retry: false,
  })

export const useStatement = (accountId: string, month: string | null) =>
  useQuery({
    queryKey: ['statements', accountId, month],
    queryFn: () => api.get<StatementDetail>(`/accounts/${accountId}/statements/${month}`).then((r) => r.data),
    enabled: !!month,
    placeholderData: keepPreviousData,
  })

export const usePayStatement = () =>
  useApiMutation(
    ({ accountId, month, ...data }: { accountId: string; month: string; fromAccountId: string; amount: number; date: string }) =>
      api.post(`/accounts/${accountId}/statements/${month}/pay`, data).then((r) => r.data),
    { invalidate: [['statements'], ...FINANCIAL], success: 'Pagamento da fatura registrado' },
  )

/* ---------- Previsão ---------- */
export const useForecast = (days: number, mode: ForecastMode) =>
  useQuery({
    queryKey: ['forecast', days, mode],
    queryFn: () => api.get<Forecast>('/forecast', { params: { days, mode } }).then((r) => r.data),
    placeholderData: keepPreviousData,
  })

/* ---------- Conexão bancária ---------- */
export const useBankConnections = () =>
  useQuery({
    queryKey: ['bank-connections'],
    queryFn: () =>
      api
        .get<{ enabled: boolean; includeSandbox: boolean; connections: BankConnection[] }>('/bank-connections')
        .then((r) => r.data),
  })

const BANKING = [['bank-connections'], ...FINANCIAL]

const syncMessage = (s: BankSyncSummary) =>
  s.created || s.updated || s.removed
    ? `${s.created} lançamento(s) novo(s)` + (s.updated ? `, ${s.updated} atualizado(s)` : '') + (s.removed ? `, ${s.removed} removido(s)` : '')
    : 'Tudo em dia — nenhum lançamento novo'

/** Sem `connectionId`: nova conexão. Com ele: reautoriza uma conexão existente (modo de atualização do widget). */
export const getBankConnectToken = (connectionId?: string) =>
  api
    .post<{ accessToken: string; includeSandbox: boolean; updateItem: string | null }>('/bank-connections/connect-token', { connectionId })
    .then((r) => r.data)

export const useRegisterBank = () =>
  useApiMutation(
    (itemId: string) =>
      api.post<{ connection: BankConnection; summary: BankSyncSummary }>('/bank-connections', { itemId }).then((r) => r.data),
    { invalidate: BANKING, success: (d) => `${d.connection.institutionName} conectado · ${syncMessage(d.summary)}` },
  )

export const useLinkBankAccount = () =>
  useApiMutation(
    ({ id, accountId }: { id: string; accountId: string | null }) =>
      api.patch(`/bank-connections/accounts/${id}`, { accountId }).then((r) => r.data),
    { invalidate: BANKING, success: 'Destino atualizado — sincronize para importar' },
  )

export const useSyncBank = () =>
  useApiMutation(
    ({ id, refresh }: { id: string; refresh?: boolean }) =>
      api.post<BankSyncSummary>(`/bank-connections/${id}/${refresh ? 'refresh' : 'sync'}`).then((r) => r.data),
    { invalidate: BANKING, success: syncMessage },
  )

export const useDisconnectBank = () =>
  useApiMutation((id: string) => api.delete(`/bank-connections/${id}`), {
    invalidate: BANKING,
    success: 'Banco desconectado. Os lançamentos importados foram mantidos.',
  })
