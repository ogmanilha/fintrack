/**
 * Conversão de contas e transações da Pluggy para o modelo do FinTrack — funções puras.
 */
import type { AccountType } from '@prisma/client';
import { normalizeText } from '../../lib/text.js';
import type { PluggyAccount, PluggyTransaction } from './pluggy.client.js';

export const toCents = (value: number) => Math.round(Math.abs(value) * 100);

/** Data (YYYY-MM-DD) da transação no fuso do app, gravada ao meio-dia UTC como o resto do sistema. */
export function toAppDate(iso: string, timeZone: string) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
  return new Date(`${day}T12:00:00.000Z`);
}

export function accountTypeFor(subtype: PluggyAccount['subtype']): AccountType {
  if (subtype === 'CREDIT_CARD') return 'CREDIT_CARD';
  if (subtype === 'SAVINGS_ACCOUNT') return 'SAVINGS';
  return 'CHECKING';
}

/** Dia do mês (1–28) de uma data da fatura, para o ciclo do cartão no FinTrack. */
export function cycleDay(iso: string | null | undefined, timeZone: string) {
  if (!iso) return null;
  const day = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone, day: '2-digit' }).format(new Date(iso)),
  );
  return Number.isFinite(day) ? Math.min(Math.max(day, 1), 28) : null;
}

/** Saldo do FinTrack a partir do saldo do banco: no cartão, a Pluggy informa o valor devido (positivo). */
export function balanceInCents(account: Pick<PluggyAccount, 'subtype' | 'balance'>) {
  const cents = Math.round(account.balance * 100);
  return account.subtype === 'CREDIT_CARD' ? -Math.abs(cents) : cents;
}

const BILL_PAYMENT_ON_BANK = /\b(pagamento|pgto|pag)\b.*\bfatura\b|\bfatura\b.*\b(cartao|credito)\b|\bpagto cartao\b/;
const BILL_PAYMENT_ON_CARD = /\b(pagamento|pgto|pagto|payment)\b/;

export type MappedTransaction =
  | { action: 'skip'; reason: 'card_bill_payment' }
  | {
      action: 'import';
      type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
      amount: number;
      date: Date;
      paid: boolean;
      description: string;
      /** Para pagamento de fatura vindo da conta corrente */
      transferToCard: boolean;
    };

export function mapTransaction(
  tx: PluggyTransaction,
  subtype: PluggyAccount['subtype'],
  opts: {
    timeZone: string;
    /** Há um cartão conectado para onde os pagamentos de fatura desta conta corrente vão */
    hasLinkedCard: boolean;
    /** Há uma conta corrente conectada que gera a transferência do pagamento da fatura */
    hasLinkedBank: boolean;
  },
): MappedTransaction {
  const desc = normalizeText(tx.description);
  const isCard = subtype === 'CREDIT_CARD';

  // No cartão, o crédito do pagamento da fatura já é a transferência vinda da conta corrente conectada.
  // Sem conta corrente conectada, o crédito entra como receita (senão a dívida do cartão só cresceria).
  if (isCard && tx.type === 'CREDIT' && opts.hasLinkedBank && BILL_PAYMENT_ON_CARD.test(desc)) {
    return { action: 'skip', reason: 'card_bill_payment' };
  }

  const meta = tx.creditCardMetadata;
  let description = tx.description.replace(/\s+/g, ' ').trim().slice(0, 110) || 'Lançamento do banco';
  if (meta?.totalInstallments && meta.totalInstallments > 1 && meta.installmentNumber && !/\d+\s*\/\s*\d+/.test(description)) {
    description = `${description} (${meta.installmentNumber}/${meta.totalInstallments})`;
  }

  const transferToCard = !isCard && tx.type === 'DEBIT' && opts.hasLinkedCard && BILL_PAYMENT_ON_BANK.test(desc);

  return {
    action: 'import',
    type: transferToCard ? 'TRANSFER' : tx.type === 'DEBIT' ? 'EXPENSE' : 'INCOME',
    amount: toCents(tx.amountInAccountCurrency ?? tx.amount),
    date: toAppDate(tx.date, opts.timeZone),
    paid: tx.status !== 'PENDING',
    description,
    transferToCard,
  };
}
