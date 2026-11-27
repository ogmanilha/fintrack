import type { NotificationType, Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { NotFoundError } from '../../lib/errors.js';
import { addDaysToDay, diffDays, todayIn } from '../../lib/dates.js';
import { payableStatements, statementLabel } from '../cards/cards.service.js';

/** Contas vencidas há mais tempo que isso deixam de gerar alerta (provavelmente esquecidas/abandonadas). */
export const OVERDUE_LOOKBACK_DAYS = 90;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Recalcula as notificações do usuário a partir das despesas pendentes e das faturas de cartão a pagar.
 * Idempotente: cria o que falta (chave única) e remove o que deixou de valer
 * (conta paga, reagendada, "a vencer" que virou "vencida", lembretes desligados).
 */
export async function sync(userId: string, now = new Date()) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { billRemindersEnabled: true, notifyDaysBefore: true },
  });
  if (!user) return;

  const today = todayIn(env.APP_TIMEZONE, now);
  let desired: Prisma.NotificationCreateManyInput[] = [];

  if (user.billRemindersEnabled) {
    const from = addDaysToDay(today, -OVERDUE_LOOKBACK_DAYS);
    const until = addDaysToDay(today, user.notifyDaysBefore);
    const bills = await prisma.transaction.findMany({
      where: {
        userId,
        type: 'EXPENSE',
        paid: false,
        date: { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${until}T23:59:59.999Z`) },
      },
      select: { id: true, date: true },
    });

    desired = bills.map((bill) => {
      const due = dayOf(bill.date);
      const type: NotificationType = due < today ? 'BILL_OVERDUE' : 'BILL_DUE_SOON';
      return { userId, type, transactionId: bill.id, dueDate: bill.date, dedupeKey: `${type}:${bill.id}:${due}` };
    });

    // Faturas fechadas com saldo a pagar, dentro da mesma janela de antecedência
    for (const { card, statement } of await payableStatements(userId, now)) {
      const daysUntil = diffDays(today, statement.dueDate);
      if (daysUntil > user.notifyDaysBefore || daysUntil < -OVERDUE_LOOKBACK_DAYS) continue;
      const type: NotificationType = daysUntil < 0 ? 'BILL_OVERDUE' : 'BILL_DUE_SOON';
      desired.push({
        userId,
        type,
        accountId: card.id,
        statementMonth: statement.month,
        dueDate: new Date(`${statement.dueDate}T12:00:00.000Z`),
        dedupeKey: `CARD_${type}:${card.id}:${statement.month}`,
      });
    }
  }

  await prisma.$transaction([
    prisma.notification.deleteMany({ where: { userId, dedupeKey: { notIn: desired.map((d) => d.dedupeKey) } } }),
    prisma.notification.createMany({ data: desired, skipDuplicates: true }),
  ]);
}

export async function list(userId: string, now = new Date()) {
  await sync(userId, now);
  const today = todayIn(env.APP_TIMEZONE, now);

  const [rows, payable] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      include: {
        transaction: {
          select: {
            id: true,
            description: true,
            amount: true,
            date: true,
            installment: true,
            installments: true,
            account: { select: { id: true, name: true, color: true } },
            category: { select: { id: true, name: true, color: true, icon: true } },
          },
        },
        account: { select: { id: true, name: true, color: true } },
      },
    }),
    payableStatements(userId, now),
  ]);

  // Valor restante das faturas calculado agora (pagamentos parciais refletem na hora)
  const remaining = new Map(payable.map((p) => [`${p.card.id}:${p.statement.month}`, p.statement.remaining]));

  const items = rows.map(({ transaction, account, readAt, dedupeKey: _key, userId: _u, accountId: _a, statementMonth, ...n }) => {
    const statement =
      account && statementMonth
        ? {
            accountId: account.id,
            accountName: account.name,
            accountColor: account.color,
            month: statementMonth,
            label: statementLabel(statementMonth),
            amount: remaining.get(`${account.id}:${statementMonth}`) ?? 0,
          }
        : null;
    return {
      ...n,
      kind: statement ? ('CARD_STATEMENT' as const) : ('TRANSACTION' as const),
      dueDate: dayOf(n.dueDate),
      daysUntilDue: diffDays(today, dayOf(n.dueDate)),
      read: readAt !== null,
      readAt,
      amount: transaction?.amount ?? statement?.amount ?? 0,
      transaction: transaction ? { ...transaction, date: dayOf(transaction.date) } : null,
      statement,
    };
  });

  const sum = (type: NotificationType) => {
    const of = items.filter((i) => i.type === type);
    return { count: of.length, amount: of.reduce((acc, i) => acc + i.amount, 0) };
  };

  return {
    unreadCount: items.filter((i) => !i.read).length,
    summary: { overdue: sum('BILL_OVERDUE'), dueSoon: sum('BILL_DUE_SOON') },
    items,
  };
}

export async function markRead(userId: string, id: string) {
  const notification = await prisma.notification.findFirst({ where: { id, userId } });
  if (!notification) throw new NotFoundError('Notificação');
  if (!notification.readAt) await prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
}

export async function markAllRead(userId: string) {
  const { count } = await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  return { updated: count };
}

/** Job periódico: mantém as notificações atualizadas mesmo para quem não abriu o app. */
export async function syncAll() {
  const users = await prisma.user.findMany({ where: { billRemindersEnabled: true }, select: { id: true } });
  for (const { id } of users) {
    try {
      await sync(id);
    } catch (err) {
      console.error(`Falha ao sincronizar notificações do usuário ${id}`, err);
    }
  }
  return users.length;
}
