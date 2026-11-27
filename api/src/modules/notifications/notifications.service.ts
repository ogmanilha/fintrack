import type { NotificationType, Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { NotFoundError } from '../../lib/errors.js';
import { addDaysToDay, diffDays, monthRange, todayIn } from '../../lib/dates.js';
import { payableStatements, statementLabel } from '../cards/cards.service.js';
import { list as listBudgets } from '../budgets/budgets.service.js';
import { forecast } from '../forecast/forecast.service.js';
import { pushEnabled, sendToUser, type PushPayload } from '../push/push.service.js';

/** Contas vencidas há mais tempo que isso deixam de gerar alerta (provavelmente esquecidas/abandonadas). */
export const OVERDUE_LOOKBACK_DAYS = 90;
/** Horizonte do alerta de saldo previsto negativo (só lançamentos agendados). */
export const FORECAST_ALERT_DAYS = 30;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const BILL_TYPES: NotificationType[] = ['BILL_OVERDUE', 'BILL_DUE_SOON'];

/**
 * Recalcula as notificações do usuário: contas pendentes, faturas de cartão a pagar,
 * orçamentos do mês perto do limite/estourados e saldo previsto negativo.
 * Idempotente: cria o que falta (chave única) e remove o que deixou de valer
 * (conta paga ou reagendada, orçamento ajustado, previsão resolvida, preferências desligadas).
 */
export async function sync(userId: string, now = new Date()) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      billRemindersEnabled: true,
      notifyDaysBefore: true,
      budgetAlertsEnabled: true,
      budgetAlertThreshold: true,
      forecastAlertsEnabled: true,
    },
  });
  if (!user) return;

  const today = todayIn(env.APP_TIMEZONE, now);
  const desired: Prisma.NotificationCreateManyInput[] = [];
  let forecastAmount: { key: string; amount: number } | null = null;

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

    for (const bill of bills) {
      const due = dayOf(bill.date);
      const type: NotificationType = due < today ? 'BILL_OVERDUE' : 'BILL_DUE_SOON';
      desired.push({ userId, type, transactionId: bill.id, dueDate: bill.date, dedupeKey: `${type}:${bill.id}:${due}` });
    }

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

  if (user.budgetAlertsEnabled) {
    const month = today.slice(0, 7);
    // Vale até o fim do mês do orçamento
    const endOfMonth = new Date(monthRange(month).end.getTime() - 12 * 60 * 60 * 1000);
    for (const budget of await listBudgets(userId, month)) {
      const type: NotificationType | null =
        budget.percentage >= 100 ? 'BUDGET_EXCEEDED' : budget.percentage >= user.budgetAlertThreshold ? 'BUDGET_WARNING' : null;
      if (!type) continue;
      desired.push({ userId, type, budgetId: budget.id, dueDate: endOfMonth, dedupeKey: `${type}:${budget.id}` });
    }
  }

  if (user.forecastAlertsEnabled) {
    const f = await forecast(userId, { days: FORECAST_ALERT_DAYS, mode: 'scheduled' }, now);
    const negative = f.summary.firstNegative;
    if (negative) {
      // Chave pelo dia: se o primeiro dia negativo muda, é um alerta novo
      const key = `BALANCE_FORECAST_NEGATIVE:${negative.date}`;
      desired.push({
        userId,
        type: 'BALANCE_FORECAST_NEGATIVE',
        dueDate: new Date(`${negative.date}T12:00:00.000Z`),
        amount: negative.balance,
        dedupeKey: key,
      });
      forecastAmount = { key, amount: negative.balance };
    }
  }

  await prisma.$transaction([
    prisma.notification.deleteMany({ where: { userId, dedupeKey: { notIn: desired.map((d) => d.dedupeKey) } } }),
    prisma.notification.createMany({ data: desired, skipDuplicates: true }),
    // O valor previsto pode mudar sem mudar o dia: mantém atualizado
    ...(forecastAmount
      ? [prisma.notification.updateMany({ where: { userId, dedupeKey: forecastAmount.key }, data: { amount: forecastAmount.amount } })]
      : []),
  ]);
}

export async function list(userId: string, now = new Date()) {
  await sync(userId, now);
  const today = todayIn(env.APP_TIMEZONE, now);

  const [rows, payable, budgets] = await Promise.all([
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
    listBudgets(userId, today.slice(0, 7)),
  ]);

  // Valores calculados agora (pagamentos parciais e novos gastos refletem na hora)
  const remaining = new Map(payable.map((p) => [`${p.card.id}:${p.statement.month}`, p.statement.remaining]));
  const budgetById = new Map(budgets.map((b) => [b.id, b]));

  const items = rows.map(({ transaction, account, readAt, dedupeKey: _key, userId: _u, accountId: _a, statementMonth, budgetId, amount, ...n }) => {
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
    const b = budgetId ? budgetById.get(budgetId) : undefined;
    const budget = b
      ? {
          id: b.id,
          month: b.month,
          categoryName: b.category.name,
          categoryColor: b.category.color,
          categoryIcon: b.category.icon,
          limit: b.amount,
          spent: b.spent,
          percentage: b.percentage,
        }
      : null;
    const forecastInfo = n.type === 'BALANCE_FORECAST_NEGATIVE' ? { date: dayOf(n.dueDate), balance: amount ?? 0 } : null;

    const kind = statement
      ? ('CARD_STATEMENT' as const)
      : budget
        ? ('BUDGET' as const)
        : forecastInfo
          ? ('FORECAST' as const)
          : ('TRANSACTION' as const);

    return {
      ...n,
      kind,
      dueDate: dayOf(n.dueDate),
      daysUntilDue: diffDays(today, dayOf(n.dueDate)),
      read: readAt !== null,
      readAt,
      amount: transaction?.amount ?? statement?.amount ?? budget?.spent ?? forecastInfo?.balance ?? 0,
      transaction: transaction ? { ...transaction, date: dayOf(transaction.date) } : null,
      statement,
      budget,
      forecast: forecastInfo,
    };
  });

  // Contas a pagar (resumo do dashboard) consideram só contas e faturas
  const sum = (type: NotificationType) => {
    const of = items.filter((i) => i.type === type);
    return { count: of.length, amount: of.reduce((acc, i) => acc + i.amount, 0) };
  };

  return {
    unreadCount: items.filter((i) => !i.read).length,
    summary: {
      overdue: sum('BILL_OVERDUE'),
      dueSoon: sum('BILL_DUE_SOON'),
      alerts: items.filter((i) => !BILL_TYPES.includes(i.type)).length,
    },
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
  const users = await prisma.user.findMany({
    where: { OR: [{ billRemindersEnabled: true }, { budgetAlertsEnabled: true }, { forecastAlertsEnabled: true }] },
    select: { id: true },
  });
  for (const { id } of users) {
    try {
      await sync(id);
    } catch (err) {
      console.error(`Falha ao sincronizar notificações do usuário ${id}`, err);
    }
  }
  return users.length;
}

/* ------------------------------------------------------------------ */
/* Push                                                                */
/* ------------------------------------------------------------------ */

export function dueText(daysUntilDue: number) {
  if (daysUntilDue < -1) return `venceu há ${-daysUntilDue} dias`;
  if (daysUntilDue === -1) return 'venceu ontem';
  if (daysUntilDue === 0) return 'vence hoje';
  if (daysUntilDue === 1) return 'vence amanhã';
  return `vence em ${daysUntilDue} dias`;
}

type ListItem = Awaited<ReturnType<typeof list>>['items'][number];

export function toPushPayload(item: ListItem, currency = 'BRL'): PushPayload {
  const fmt = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(cents / 100);
  const money = fmt(item.amount);
  if (item.statement) {
    return {
      title: `Fatura ${item.statement.accountName} · ${item.statement.label}`,
      body: `${money} · ${dueText(item.daysUntilDue)}`,
      url: `/accounts/${item.statement.accountId}/faturas?mes=${item.statement.month}`,
      tag: item.id,
    };
  }
  if (item.budget) {
    const b = item.budget;
    return {
      title: `Orçamento de ${b.categoryName}`,
      body:
        item.type === 'BUDGET_EXCEEDED'
          ? `Limite estourado: ${fmt(b.spent)} de ${fmt(b.limit)} (${b.percentage}%)`
          : `${b.percentage}% do limite usado: ${fmt(b.spent)} de ${fmt(b.limit)}`,
      url: '/budgets',
      tag: item.id,
    };
  }
  if (item.forecast) {
    const [y, m, d] = item.forecast.date.split('-');
    return {
      title: 'Saldo previsto negativo',
      body: `Seu saldo deve ficar em ${fmt(item.forecast.balance)} em ${d}/${m}/${y}, considerando o que está agendado.`,
      url: '/forecast',
      tag: item.id,
    };
  }
  const t = item.transaction!;
  return {
    title: t.description,
    body: `${money} · ${dueText(item.daysUntilDue)} · ${t.account.name}`,
    url: `/transactions?month=${item.dueDate.slice(0, 7)}&search=${encodeURIComponent(t.description)}`,
    tag: item.id,
  };
}

/**
 * Envia por push os alertas não lidos que ainda não foram enviados (uma vez por alerta).
 * Mais de 3 de uma vez viram um resumo, para não inundar o celular.
 */
export async function deliverPendingPushes(now = new Date()) {
  if (!pushEnabled()) return { users: 0, notifications: 0 };
  const users = await prisma.pushSubscription.findMany({ distinct: ['userId'], select: { userId: true, user: { select: { currency: true } } } });
  let delivered = 0;

  for (const { userId, user } of users) {
    const { items } = await list(userId, now);
    const pending = items.filter((i) => !i.read && i.pushedAt === null);
    if (!pending.length) continue;
    const overdue = pending.filter((i) => i.type === 'BILL_OVERDUE').length;
    const alerts = pending.filter((i) => !BILL_TYPES.includes(i.type)).length;

    const payloads: PushPayload[] =
      pending.length > 3
        ? [
            {
              title: 'FinTrack — itens que precisam de atenção',
              body:
                `${pending.length} alertas` +
                (overdue ? ` · ${overdue} conta(s) vencida(s)` : '') +
                (alerts ? ` · ${alerts} aviso(s) de orçamento/saldo` : '') +
                '.',
              url: '/transactions?month=all&type=EXPENSE&paid=false&sort=date&order=asc',
              tag: 'ft-summary',
            },
          ]
        : pending.map((i) => toPushPayload(i, user.currency));

    let sent = 0;
    for (const payload of payloads) sent += (await sendToUser(userId, payload)).sent;
    // Só marca como enviado se ao menos um dispositivo recebeu (falha de rede tenta de novo no próximo ciclo)
    if (sent > 0) {
      await prisma.notification.updateMany({ where: { id: { in: pending.map((p) => p.id) } }, data: { pushedAt: new Date() } });
      delivered += pending.length;
    }
  }
  return { users: users.length, notifications: delivered };
}
