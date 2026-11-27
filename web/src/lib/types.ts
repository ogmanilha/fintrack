export type AccountType = 'CHECKING' | 'SAVINGS' | 'CREDIT_CARD' | 'CASH' | 'INVESTMENT' | 'OTHER'
export type CategoryType = 'INCOME' | 'EXPENSE'
export type TransactionType = 'INCOME' | 'EXPENSE' | 'TRANSFER'

export interface User {
  id: string
  name: string
  email: string
  currency: string
  billRemindersEnabled: boolean
  notifyDaysBefore: number
  budgetAlertsEnabled: boolean
  budgetAlertThreshold: number
  forecastAlertsEnabled: boolean
  createdAt: string
}

export interface Account {
  id: string
  name: string
  type: AccountType
  initialBalance: number
  balance: number
  color: string
  archived: boolean
  closingDay: number | null
  dueDay: number | null
  creditLimit: number | null
  card: CardSummary | null
}

export type StatementStatus = 'OPEN' | 'CLOSED' | 'PAID' | 'OVERDUE'

export interface StatementSummary {
  month: string
  periodStart: string
  closingDate: string
  dueDate: string
  paymentWindowEnd: string
  total: number
  paid: number
  remaining: number
  status: StatementStatus
}

export interface CardSummary {
  closingDay: number
  dueDay: number
  creditLimit: number | null
  used: number
  available: number | null
  openStatement: StatementSummary
  dueStatement: StatementSummary | null
}

export interface CardInfo {
  id: string
  name: string
  color: string
  closingDay: number
  dueDay: number
  creditLimit: number | null
}

export interface StatementDetail extends StatementSummary {
  card: CardInfo
  transactions: Transaction[]
  payments: Transaction[]
}

export interface Category {
  id: string
  name: string
  type: CategoryType
  color: string
  icon: string
  transactionCount?: number
}

type Ref = { id: string; name: string; color: string }

export interface Transaction {
  id: string
  type: TransactionType
  description: string
  amount: number
  date: string
  paid: boolean
  notes: string | null
  accountId: string
  destinationAccountId: string | null
  categoryId: string | null
  seriesId: string | null
  installment: number | null
  installments: number | null
  account: Ref
  destinationAccount: Ref | null
  category: (Ref & { icon: string; type: CategoryType }) | null
}

export interface Paginated<T> {
  data: T[]
  meta: { page: number; pageSize: number; total: number; totalPages: number }
  summary: { income: number; expense: number; balance: number }
}

export interface Budget {
  id: string
  categoryId: string
  month: string
  amount: number
  spent: number
  remaining: number
  percentage: number
  category: { id: string; name: string; color: string; icon: string }
}

export interface Goal {
  id: string
  name: string
  targetAmount: number
  savedAmount: number
  deadline: string | null
  color: string
  progress: number
  completed: boolean
  monthlyNeeded: number | null
}

export interface MonthTotals {
  income: number
  expense: number
  balance: number
  pendingIncome: number
  pendingExpense: number
}

export interface Dashboard {
  month: string
  totalBalance: number
  accounts: Pick<Account, 'id' | 'name' | 'color' | 'type' | 'balance'>[]
  current: MonthTotals
  previous: MonthTotals
  expensesByCategory: { categoryId: string | null; name: string; color: string; amount: number; percentage: number }[]
  evolution: { month: string; income: number; expense: number; balance: number }[]
  budgets: Budget[]
  recentTransactions: Transaction[]
  upcomingTransactions: Transaction[]
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: { path: string; message: string }[] }
}

export interface AppNotification {
  id: string
  kind: 'TRANSACTION' | 'CARD_STATEMENT' | 'BUDGET' | 'FORECAST'
  type: 'BILL_DUE_SOON' | 'BILL_OVERDUE' | 'BUDGET_WARNING' | 'BUDGET_EXCEEDED' | 'BALANCE_FORECAST_NEGATIVE'
  transactionId: string | null
  /** Valor da conta ou restante da fatura */
  amount: number
  statement: { accountId: string; accountName: string; accountColor: string; month: string; label: string; amount: number } | null
  budget: {
    id: string
    month: string
    categoryName: string
    categoryColor: string
    categoryIcon: string
    limit: number
    spent: number
    percentage: number
  } | null
  forecast: { date: string; balance: number } | null
  dueDate: string
  daysUntilDue: number
  read: boolean
  readAt: string | null
  createdAt: string
  transaction: {
    id: string
    description: string
    amount: number
    date: string
    installment: number | null
    installments: number | null
    account: { id: string; name: string; color: string }
    category: { id: string; name: string; color: string; icon: string } | null
  } | null
}

export interface NotificationList {
  unreadCount: number
  summary: { overdue: { count: number; amount: number }; dueSoon: { count: number; amount: number }; alerts: number }
  items: AppNotification[]
}

export type RuleMatchType = 'CONTAINS' | 'STARTS_WITH' | 'EQUALS'

export interface CategoryRule {
  id: string
  pattern: string
  matchType: RuleMatchType
  categoryId: string
  category: { id: string; name: string; color: string; icon: string; type: CategoryType }
  matchCount: number
  pendingCount: number
  createdAt: string
}

type ReportCategoryBase = { categoryId: string | null; name: string; color: string; icon: string; type: CategoryType }

export interface AnnualReport {
  year: number
  monthsCounted: number
  months: { month: string; income: number; expense: number; balance: number }[]
  totals: { income: number; expense: number; balance: number; savingsRate: number | null; averageMonthlyExpense: number }
  previous: { year: number; income: number; expense: number; balance: number; savingsRate: number | null }
  changes: { income: number | null; expense: number | null; balance: number | null }
  categories: (ReportCategoryBase & {
    monthly: number[]
    total: number
    average: number
    share: number
    previousTotal: number
    change: number | null
  })[]
  highlights: {
    bestMonth: { month: string; balance: number } | null
    worstMonth: { month: string; balance: number } | null
    topExpenseCategory: { categoryId: string | null; name: string; total: number; share: number } | null
    topTransactions: { id: string; description: string; amount: number; date: string; category: { name: string; color: string; icon: string } | null }[]
  }
}

export interface PeriodSummary {
  period: string
  income: number
  expense: number
  balance: number
  savingsRate: number | null
}

export interface CompareReport {
  a: PeriodSummary
  b: PeriodSummary
  changes: { income: number | null; expense: number | null; balance: number | null }
  categories: (ReportCategoryBase & { a: number; b: number; diff: number; change: number | null })[]
}

export type ForecastMode = 'scheduled' | 'average'

export interface ForecastEvent {
  date: string
  originalDate: string | null
  kind: 'INCOME' | 'EXPENSE' | 'TRANSFER_IN' | 'CARD_STATEMENT'
  description: string
  amount: number
  accountName: string
  transactionId: string | null
  statement: { accountId: string; month: string } | null
}

export interface Forecast {
  from: string
  to: string
  days: number
  mode: ForecastMode
  startingBalance: number
  accounts: { id: string; name: string; color: string; balance: number }[]
  averages: { dailyIncome: number; dailyExpense: number; windowDays: number } | null
  summary: {
    endBalance: number
    totalIn: number
    totalOut: number
    lowest: { date: string; balance: number }
    firstNegative: { date: string; balance: number } | null
    overdueCount: number
  }
  daily: { date: string; balance: number; inflow: number; outflow: number }[]
  events: ForecastEvent[]
}

export interface BankAccountLink {
  id: string
  name: string
  subtype: 'CHECKING_ACCOUNT' | 'SAVINGS_ACCOUNT' | 'CREDIT_CARD'
  number: string | null
  bankBalance: number | null
  accountId: string | null
  account: { id: string; name: string; type: AccountType; color: string } | null
  lastSyncAt: string | null
}

export interface BankConnection {
  id: string
  institutionName: string
  institutionLogo: string | null
  status: string
  lastError: string | null
  lastSyncAt: string | null
  createdAt: string
  accounts: BankAccountLink[]
}

export interface BankSyncSummary {
  accounts: number
  created: number
  updated: number
  removed: number
  skipped: number
}
