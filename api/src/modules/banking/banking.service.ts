import type { BankAccountLink, BankConnection, Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { AppError, ConflictError, NotFoundError } from '../../lib/errors.js';
import { addDaysToDay, todayIn } from '../../lib/dates.js';
import { buildCategorySuggester } from '../categorization/suggester.js';
import { computeBalances } from '../accounts/accounts.service.js';
import { PluggyClient, type PluggyAccount } from './pluggy.client.js';
import { accountTypeFor, balanceInCents, cycleDay, mapTransaction } from './mapper.js';

const EXTERNAL_PREFIX = 'pluggy:';
/** Transações podem ser lançadas com atraso pelo banco: cada sincronização revisita esses dias. */
const RESYNC_OVERLAP_DAYS = 10;

let client: PluggyClient | null = null;

export function bankingEnabled() {
  return Boolean(env.PLUGGY_CLIENT_ID && env.PLUGGY_CLIENT_SECRET);
}

function pluggy() {
  if (!bankingEnabled()) {
    throw new AppError('A conexão bancária não está configurada no servidor', 503, 'BANKING_DISABLED');
  }
  client ??= new PluggyClient(env.PLUGGY_API_URL, env.PLUGGY_CLIENT_ID!, env.PLUGGY_CLIENT_SECRET!);
  return client;
}

/** URL do webhook (com o token secreto), quando há URL pública e token configurados. */
export function webhookUrl() {
  const base = env.PUBLIC_URL ?? env.RENDER_EXTERNAL_URL;
  if (!base || !env.PLUGGY_WEBHOOK_TOKEN) return undefined;
  return `${base.replace(/\/+$/, '')}/api/bank-connections/webhook?token=${encodeURIComponent(env.PLUGGY_WEBHOOK_TOKEN)}`;
}

async function getOwned(userId: string, id: string) {
  const connection = await prisma.bankConnection.findFirst({ where: { id, userId } });
  if (!connection) throw new NotFoundError('Conexão bancária');
  return connection;
}

export async function connectToken(userId: string, connectionId?: string) {
  let itemId: string | undefined;
  if (connectionId) {
    // Modo de atualização (renovar consentimento): só para conexões do próprio usuário
    const own = await prisma.bankConnection.findFirst({ where: { id: connectionId, userId } });
    if (!own) throw new NotFoundError('Conexão bancária');
    itemId = own.externalItemId;
  }
  const { accessToken } = await pluggy().createConnectToken(itemId, {
    clientUserId: userId,
    webhookUrl: webhookUrl(),
    avoidDuplicates: true,
  });
  return { accessToken, includeSandbox: env.PLUGGY_INCLUDE_SANDBOX === 'true', updateItem: itemId ?? null };
}

export async function list(userId: string) {
  const connections = await prisma.bankConnection.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    include: {
      accounts: {
        orderBy: { createdAt: 'asc' },
        include: { account: { select: { id: true, name: true, type: true, color: true } } },
      },
    },
  });
  return {
    enabled: bankingEnabled(),
    includeSandbox: env.PLUGGY_INCLUDE_SANDBOX === 'true',
    connections: connections.map(({ externalItemId: _e, ...c }) => ({
      ...c,
      accounts: c.accounts.map(({ externalAccountId: _x, ...a }) => a),
    })),
  };
}

/** Registra o item criado pelo widget e faz a primeira sincronização. */
export async function register(userId: string, itemId: string) {
  const existing = await prisma.bankConnection.findUnique({ where: { externalItemId: itemId } });
  if (existing && existing.userId !== userId) throw new ConflictError('Esta conexão pertence a outro usuário');

  const item = await pluggy().getItem(itemId); // confirma que o item existe para estas credenciais
  const connection =
    existing ??
    (await prisma.bankConnection.create({
      data: {
        userId,
        externalItemId: item.id,
        institutionName: item.connector.name,
        institutionLogo: item.connector.imageUrl ?? null,
        status: item.status,
      },
    }));
  const summary = await sync(connection.id);
  return { connection: (await list(userId)).connections.find((c) => c.id === connection.id)!, summary };
}

export async function linkAccount(userId: string, linkId: string, accountId: string | null) {
  const link = await prisma.bankAccountLink.findFirst({ where: { id: linkId, connection: { userId } } });
  if (!link) throw new NotFoundError('Conta do banco');
  if (accountId) {
    const account = await prisma.account.findFirst({ where: { id: accountId, userId } });
    if (!account) throw new AppError('Conta do FinTrack não encontrada', 422, 'INVALID_ACCOUNT');
  }
  // Trocar a conta de destino reimporta o histórico na nova conta
  return prisma.bankAccountLink.update({ where: { id: link.id }, data: { accountId, lastSyncAt: null } });
}

export async function remove(userId: string, id: string) {
  const connection = await getOwned(userId, id);
  // Revoga o acesso no agregador; os lançamentos já importados continuam no FinTrack
  await pluggy()
    .deleteItem(connection.externalItemId)
    .catch((err) => console.warn('Falha ao remover item na Pluggy', err?.message));
  await prisma.bankConnection.delete({ where: { id: connection.id } });
}

/** Pede ao banco dados novos (assíncrono, avisa por webhook) e já importa o que a Pluggy tiver. */
export async function refresh(userId: string, id: string) {
  const connection = await getOwned(userId, id);
  await pluggy().updateItem(connection.externalItemId);
  return sync(connection.id);
}

export async function syncForUser(userId: string, id: string) {
  const connection = await getOwned(userId, id);
  return sync(connection.id);
}

/* ------------------------------------------------------------------ */
/* Sincronização                                                       */
/* ------------------------------------------------------------------ */

export interface SyncSummary {
  accounts: number;
  created: number;
  updated: number;
  removed: number;
  skipped: number;
}

// Evita duas sincronizações simultâneas da mesma conexão (rajadas de webhook)
const running = new Map<string, Promise<SyncSummary>>();

export function sync(connectionId: string): Promise<SyncSummary> {
  const current = running.get(connectionId);
  if (current) return current;
  const job = doSync(connectionId).finally(() => running.delete(connectionId));
  running.set(connectionId, job);
  return job;
}

async function uniqueAccountName(userId: string, base: string) {
  const names = new Set((await prisma.account.findMany({ where: { userId }, select: { name: true } })).map((a) => a.name));
  if (!names.has(base)) return base;
  for (let i = 2; ; i++) if (!names.has(`${base} (${i})`)) return `${base} (${i})`;
}

async function upsertLinks(connection: BankConnection, accounts: PluggyAccount[]) {
  const links: (BankAccountLink & { created: boolean })[] = [];
  for (const acc of accounts) {
    const existing = await prisma.bankAccountLink.findUnique({ where: { externalAccountId: acc.id } });
    const bankBalance = balanceInCents(acc);
    if (existing) {
      links.push({
        ...(await prisma.bankAccountLink.update({ where: { id: existing.id }, data: { name: acc.name, bankBalance } })),
        created: false,
      });
      continue;
    }
    // Conta nova no banco: cria a conta correspondente no FinTrack
    const isCard = acc.subtype === 'CREDIT_CARD';
    const account = await prisma.account.create({
      data: {
        userId: connection.userId,
        name: await uniqueAccountName(connection.userId, `${connection.institutionName} · ${acc.marketingName || acc.name}`.slice(0, 60)),
        type: accountTypeFor(acc.subtype),
        color: isCard ? '#f43f5e' : '#0ea5e9',
        closingDay: isCard ? cycleDay(acc.creditData?.balanceCloseDate, env.APP_TIMEZONE) : null,
        dueDay: isCard ? cycleDay(acc.creditData?.balanceDueDate, env.APP_TIMEZONE) : null,
        creditLimit: isCard && acc.creditData?.creditLimit ? Math.round(acc.creditData.creditLimit * 100) : null,
      },
    });
    const link = await prisma.bankAccountLink.create({
      data: {
        connectionId: connection.id,
        externalAccountId: acc.id,
        name: acc.name,
        subtype: acc.subtype,
        number: acc.number ?? null,
        bankBalance,
        accountId: account.id,
      },
    });
    links.push({ ...link, created: true });
  }
  return links;
}

async function doSync(connectionId: string): Promise<SyncSummary> {
  const connection = await prisma.bankConnection.findUniqueOrThrow({ where: { id: connectionId } });
  const api = pluggy();
  const summary: SyncSummary = { accounts: 0, created: 0, updated: 0, removed: 0, skipped: 0 };
  const today = todayIn(env.APP_TIMEZONE);

  try {
    const item = await api.getItem(connection.externalItemId);
    const links = await upsertLinks(connection, await api.listAccounts(connection.externalItemId));
    const suggest = await buildCategorySuggester(connection.userId);
    const cardAccountId = links.find((l) => l.subtype === 'CREDIT_CARD' && l.accountId)?.accountId ?? null;
    const hasLinkedBank = links.some((l) => l.subtype !== 'CREDIT_CARD' && l.accountId);

    for (const link of links) {
      if (!link.accountId) continue; // conta ignorada pelo usuário
      summary.accounts++;
      const from = link.lastSyncAt
        ? addDaysToDay(link.lastSyncAt.toISOString().slice(0, 10), -RESYNC_OVERLAP_DAYS)
        : addDaysToDay(today, -env.BANK_SYNC_INITIAL_DAYS);
      const txs = await api.listTransactions(link.externalAccountId, from);
      const seen = new Set<string>();

      const existing = await prisma.transaction.findMany({
        where: { accountId: link.accountId, externalId: { startsWith: EXTERNAL_PREFIX } },
        select: { id: true, externalId: true, amount: true, date: true, paid: true },
      });
      const byExternal = new Map(existing.map((t) => [t.externalId!, t]));

      for (const tx of txs) {
        const mapped = mapTransaction(tx, link.subtype as PluggyAccount['subtype'], {
          timeZone: env.APP_TIMEZONE,
          hasLinkedCard: Boolean(cardAccountId) && link.accountId !== cardAccountId,
          hasLinkedBank,
        });
        if (mapped.action === 'skip') {
          summary.skipped++;
          continue;
        }
        const externalId = `${EXTERNAL_PREFIX}${tx.id}`;
        seen.add(externalId);

        const current = byExternal.get(externalId);
        if (current) {
          // Só atualiza o que o banco pode mudar; descrição e categoria editadas pelo usuário são preservadas
          if (current.amount !== mapped.amount || current.paid !== mapped.paid || current.date.getTime() !== mapped.date.getTime()) {
            await prisma.transaction.update({
              where: { id: current.id },
              data: { amount: mapped.amount, paid: mapped.paid, date: mapped.date },
            });
            summary.updated++;
          }
          continue;
        }

        const data: Prisma.TransactionUncheckedCreateInput = {
          userId: connection.userId,
          accountId: link.accountId,
          externalId,
          type: mapped.type,
          description: mapped.description,
          amount: mapped.amount,
          date: mapped.date,
          paid: mapped.paid,
          notes: `Importado de ${connection.institutionName}`,
        };
        if (mapped.type === 'TRANSFER') data.destinationAccountId = cardAccountId;
        else data.categoryId = suggest({ description: mapped.description }, mapped.type).categoryId;

        const created = await prisma.transaction.createMany({ data: [data], skipDuplicates: true });
        summary.created += created.count;
      }

      // Pendências que sumiram do banco (viraram outra transação efetivada ou foram canceladas)
      const vanished = existing.filter((t) => !t.paid && !seen.has(t.externalId!) && t.date >= new Date(`${from}T00:00:00.000Z`));
      if (vanished.length) {
        const { count } = await prisma.transaction.deleteMany({ where: { id: { in: vanished.map((t) => t.id) } } });
        summary.removed += count;
      }

      await prisma.bankAccountLink.update({ where: { id: link.id }, data: { lastSyncAt: new Date() } });
    }

    // Contas criadas agora: saldo inicial ajustado para o saldo do FinTrack bater com o do banco.
    // Calculado no fim, com todos os lançamentos (inclusive pagamentos de fatura vindos de outra conta).
    const created = links.filter((l) => l.created && l.accountId && l.bankBalance !== null);
    if (created.length) {
      const balances = await computeBalances(connection.userId);
      for (const l of created) {
        await prisma.account.update({
          where: { id: l.accountId! },
          data: { initialBalance: l.bankBalance! - (balances.get(l.accountId!) ?? 0) },
        });
      }
    }

    await prisma.bankConnection.update({
      where: { id: connection.id },
      data: { status: item.status, lastError: item.error?.message ?? null, lastSyncAt: new Date() },
    });
    return summary;
  } catch (err) {
    await prisma.bankConnection
      .update({ where: { id: connection.id }, data: { lastError: (err as Error).message.slice(0, 300) } })
      .catch(() => undefined);
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/* Webhook e job                                                       */
/* ------------------------------------------------------------------ */

const SYNC_EVENTS = new Set(['item/updated', 'item/created', 'transactions/created', 'transactions/updated', 'transactions/deleted']);

/**
 * O aviso só dispara uma busca: os dados sempre vêm da API da Pluggy, nunca do corpo do webhook.
 * Assim, mesmo um aviso forjado não injeta lançamentos.
 */
export async function handleWebhook(payload: { event?: string; itemId?: string; error?: { message?: string } }) {
  if (!payload.itemId || !payload.event) return { handled: false };
  const connection = await prisma.bankConnection.findUnique({ where: { externalItemId: payload.itemId } });
  if (!connection) return { handled: false };

  if (payload.event === 'item/error') {
    await prisma.bankConnection.update({
      where: { id: connection.id },
      data: { lastError: payload.error?.message?.slice(0, 300) ?? 'Erro na conexão com o banco' },
    });
    return { handled: true };
  }
  if (payload.event === 'item/deleted') {
    await prisma.bankConnection.update({ where: { id: connection.id }, data: { status: 'DELETED' } });
    return { handled: true };
  }
  if (SYNC_EVENTS.has(payload.event)) {
    // Responde rápido à Pluggy e sincroniza em segundo plano
    void sync(connection.id).catch((err) => console.warn('Falha ao sincronizar após webhook', err?.message));
    return { handled: true };
  }
  return { handled: false };
}

export async function syncAll() {
  if (!bankingEnabled()) return 0;
  const connections = await prisma.bankConnection.findMany({ where: { status: { not: 'DELETED' } }, select: { id: true } });
  for (const { id } of connections) {
    await sync(id).catch((err) => console.warn(`Falha ao sincronizar conexão ${id}`, err?.message));
  }
  return connections.length;
}
