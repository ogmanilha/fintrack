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
  type: 'BILL_DUE_SOON' | 'BILL_OVERDUE'
  transactionId: string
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
  }
}

export interface NotificationList {
  unreadCount: number
  summary: { overdue: { count: number; amount: number }; dueSoon: { count: number; amount: number } }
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
