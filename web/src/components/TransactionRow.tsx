import { ArrowLeftRight } from 'lucide-react'
import type { Transaction } from '@/lib/types'
import { CategoryIcon } from '@/lib/icons'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/cn'
import { Money } from './ui/misc'

export function TransactionIcon({ tx }: { tx: Transaction }) {
  if (tx.type === 'TRANSFER') {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-600 dark:bg-sky-500/15">
        <ArrowLeftRight className="h-4 w-4" />
      </span>
    )
  }
  const color = tx.category?.color ?? '#64748b'
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
      style={{ backgroundColor: `${color}1f`, color }}
    >
      <CategoryIcon name={tx.category?.icon} className="h-4 w-4" />
    </span>
  )
}

export function signedAmount(tx: Transaction) {
  return tx.type === 'EXPENSE' ? -tx.amount : tx.amount
}

export function amountClass(tx: Transaction) {
  return tx.type === 'INCOME'
    ? 'text-emerald-600 dark:text-emerald-400'
    : tx.type === 'EXPENSE'
      ? 'text-rose-600 dark:text-rose-400'
      : 'text-sky-600 dark:text-sky-400'
}

export function TransactionSubtitle({ tx }: { tx: Transaction }) {
  return (
    <>
      {tx.type === 'TRANSFER' ? `${tx.account.name} → ${tx.destinationAccount?.name}` : `${tx.category?.name ?? 'Sem categoria'} · ${tx.account.name}`}
    </>
  )
}

export function CompactTransactionRow({ tx, onClick }: { tx: Transaction; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
    >
      <TransactionIcon tx={tx} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{tx.description}</p>
        <p className="truncate text-xs text-slate-500">
          {formatDate(tx.date, { day: '2-digit', month: 'short' })} · <TransactionSubtitle tx={tx} />
        </p>
      </div>
      <Money
        cents={signedAmount(tx)}
        signed={tx.type === 'INCOME'}
        className={cn('text-sm font-semibold whitespace-nowrap', amountClass(tx), !tx.paid && 'opacity-60')}
      />
    </button>
  )
}
