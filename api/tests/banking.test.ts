import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createUser } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { env } from '../src/config/env.js';
import { todayIn } from '../src/lib/dates.js';
import { balanceInCents, cycleDay, mapTransaction, toAppDate } from '../src/modules/banking/mapper.js';
import { createPluggyMock, seedBank } from './support/pluggy-mock.js';
import type { PluggyTransaction } from '../src/modules/banking/pluggy.client.js';

const mock = createPluggyMock(4599);
beforeAll(() => mock.start());
afterAll(() => mock.stop());
beforeEach(() => mock.reset());

type User = Awaited<ReturnType<typeof createUser>>;
const today = () => todayIn(env.APP_TIMEZONE);
let seq = 0;
const newItemId = () => `item-${Date.now()}-${++seq}`;

async function connect(u: User, itemId = newItemId()) {
  const ids = seedBank(mock.state, { itemId, today: today() });
  const res = await request(app).post('/api/bank-connections').set(u.auth).send({ itemId }).expect(201);
  return { itemId, ...ids, res };
}

const txsOf = (u: User, search = '') =>
  request(app).get(`/api/transactions?pageSize=100&search=${encodeURIComponent(search)}`).set(u.auth).then((r) => r.body.data);

const accountsOf = (u: User) => request(app).get('/api/accounts').set(u.auth).then((r) => r.body);

describe('Mapeamento de transações da Pluggy', () => {
  const base = { id: 'x', accountId: 'a', date: '2026-11-20T15:00:00.000Z', currencyCode: 'BRL', status: 'POSTED' } as const;
  const opts = { timeZone: 'America/Sao_Paulo', hasLinkedCard: true, hasLinkedBank: true };

  it('usa o tipo (DEBIT/CREDIT) como direção e o valor absoluto', () => {
    expect(mapTransaction({ ...base, type: 'DEBIT', amount: -12.34, description: 'X' } as PluggyTransaction, 'CHECKING_ACCOUNT', opts)).toMatchObject({
      action: 'import', type: 'EXPENSE', amount: 1234, paid: true,
    });
    expect(mapTransaction({ ...base, type: 'CREDIT', amount: 10, description: 'X' } as PluggyTransaction, 'CHECKING_ACCOUNT', opts)).toMatchObject({ type: 'INCOME', amount: 1000 });
    // No cartão a Pluggy pode mandar compra com valor positivo: o tipo continua mandando
    expect(mapTransaction({ ...base, type: 'DEBIT', amount: 50, description: 'X' } as PluggyTransaction, 'CREDIT_CARD', opts)).toMatchObject({ type: 'EXPENSE', amount: 5000 });
  });

  it('trata pendentes, parcelas e data no fuso do app', () => {
    const m = mapTransaction(
      { ...base, type: 'DEBIT', amount: 100, status: 'PENDING', date: '2026-11-20T02:00:00.000Z', description: 'LOJA', creditCardMetadata: { installmentNumber: 3, totalInstallments: 10 } } as PluggyTransaction,
      'CREDIT_CARD',
      opts,
    );
    expect(m).toMatchObject({ paid: false, description: 'LOJA (3/10)' });
    // 02h UTC de 20/11 ainda é 19/11 em São Paulo
    expect(m.action === 'import' && m.date.toISOString()).toBe('2026-11-19T12:00:00.000Z');
    expect(toAppDate('2026-11-20T03:00:00.000Z', 'America/Sao_Paulo').toISOString()).toBe('2026-11-20T12:00:00.000Z');
  });

  it('não conta o pagamento de fatura duas vezes', () => {
    const pay = { ...base, type: 'DEBIT', amount: -500, description: 'Pagamento de fatura' } as PluggyTransaction;
    expect(mapTransaction(pay, 'CHECKING_ACCOUNT', opts)).toMatchObject({ type: 'TRANSFER', transferToCard: true });
    expect(mapTransaction(pay, 'CHECKING_ACCOUNT', { ...opts, hasLinkedCard: false })).toMatchObject({ type: 'EXPENSE' });

    const credit = { ...base, type: 'CREDIT', amount: 500, description: 'PAGAMENTO RECEBIDO' } as PluggyTransaction;
    expect(mapTransaction(credit, 'CREDIT_CARD', opts)).toEqual({ action: 'skip', reason: 'card_bill_payment' });
    // Sem conta corrente conectada, o crédito entra (senão a dívida só cresceria)
    expect(mapTransaction(credit, 'CREDIT_CARD', { ...opts, hasLinkedBank: false })).toMatchObject({ type: 'INCOME' });
    // Estorno comum no cartão continua sendo receita
    expect(mapTransaction({ ...credit, description: 'ESTORNO LOJA' }, 'CREDIT_CARD', opts)).toMatchObject({ type: 'INCOME' });
  });

  it('converte saldo e dias do ciclo do cartão', () => {
    expect(balanceInCents({ subtype: 'CREDIT_CARD', balance: 320.4 })).toBe(-32040);
    expect(balanceInCents({ subtype: 'CHECKING_ACCOUNT', balance: -10 })).toBe(-1000);
    expect(cycleDay('2026-11-10T03:00:00.000Z', 'America/Sao_Paulo')).toBe(10);
    expect(cycleDay('2026-11-30T15:00:00.000Z', 'America/Sao_Paulo')).toBe(28);
    expect(cycleDay(null, 'America/Sao_Paulo')).toBeNull();
  });
});

describe('Conexão bancária (API)', () => {
  it('gera o token do widget com usuário e webhook', async () => {
    const u = await createUser();
    const res = await request(app).post('/api/bank-connections/connect-token').set(u.auth).send({}).expect(200);
    expect(res.body).toEqual({ accessToken: 'connect-token-123', includeSandbox: false, updateItem: null });
    const call = mock.state.calls.find((c) => c.path === '/connect_token')!;
    expect(call.body).toEqual({
      options: {
        clientUserId: u.user.id,
        webhookUrl: 'https://fintrack.test/api/bank-connections/webhook?token=test-webhook-token',
        avoidDuplicates: true,
      },
    });
    // Modo de atualização só para conexões do próprio usuário
    const other = await createUser();
    const { itemId, res: created } = await connect(other);
    await request(app).post('/api/bank-connections/connect-token').set(u.auth).send({ connectionId: created.body.connection.id }).expect(404);
    const own = await request(app)
      .post('/api/bank-connections/connect-token')
      .set(other.auth)
      .send({ connectionId: created.body.connection.id })
      .expect(200);
    expect(own.body.updateItem).toBe(itemId);
    expect(mock.state.calls.at(-1)?.body).toMatchObject({ itemId });
  });

  it('importa contas e lançamentos com categorias, transferência da fatura e saldos iguais aos do banco', async () => {
    const u = await createUser();
    const { res } = await connect(u);
    expect(res.body.summary).toEqual({ accounts: 2, created: 6, updated: 0, removed: 0, skipped: 1 });
    expect(res.body.connection).toMatchObject({ institutionName: 'Pluggy Bank', status: 'UPDATED', lastError: null });
    expect(res.body.connection).not.toHaveProperty('externalItemId');

    const accounts = await accountsOf(u);
    const checking = accounts.find((a: { name: string }) => a.name === 'Pluggy Bank · Conta Corrente');
    const card = accounts.find((a: { name: string }) => a.name === 'Pluggy Bank · Mastercard Black');
    expect(checking).toMatchObject({ type: 'CHECKING', balance: 150050 });
    expect(card).toMatchObject({ type: 'CREDIT_CARD', balance: -32040, closingDay: 10, dueDay: 17, creditLimit: 500000 });

    const txs = await txsOf(u);
    const by = (d: string) => txs.find((t: { description: string }) => t.description === d);
    expect(by('UBER *TRIP')).toMatchObject({ type: 'EXPENSE', amount: 8990, paid: true, category: { name: 'Transporte' } });
    expect(by('SALARIO ACME LTDA')).toMatchObject({ type: 'INCOME', category: { name: 'Salário' } });
    expect(by('PADARIA PAO QUENTE')).toMatchObject({ paid: false, category: { name: 'Alimentação' } });
    expect(by('PAGAMENTO FATURA CARTAO')).toMatchObject({ type: 'TRANSFER', destinationAccount: { id: card.id } });
    expect(by('MAGAZINE LOJA (2/5)')).toMatchObject({ type: 'EXPENSE', amount: 20000, account: { id: card.id } });
    expect(txs.some((t: { description: string }) => t.description === 'PAGAMENTO RECEBIDO')).toBe(false);
    expect(by('NETFLIX.COM').notes).toBe('Importado de Pluggy Bank');
  });

  it('é idempotente e acompanha o banco: efetiva pendentes, atualiza valores, remove pendências canceladas e preserva edições', async () => {
    const u = await createUser();
    const { checking, res } = await connect(u);
    const connectionId = res.body.connection.id;

    // Usuário renomeia um lançamento importado
    const uber = (await txsOf(u, 'UBER'))[0];
    await request(app).patch(`/api/transactions/${uber.id}`).set(u.auth).send({ description: 'Uber para o trabalho' }).expect(200);

    // No banco: padaria efetivou com outro valor, Uber teve o valor corrigido, uma pendência nova surgiu e sumiu outra
    const list = mock.state.transactions.get(checking)!;
    const padaria = list.find((t) => t.id === 't4')!;
    padaria.status = 'POSTED';
    padaria.amount = -47;
    list.find((t) => t.id === 't2')!.amount = -91.2;

    let sync = await request(app).post(`/api/bank-connections/${connectionId}/sync`).set(u.auth).expect(200);
    expect(sync.body).toEqual({ accounts: 2, created: 0, updated: 2, removed: 0, skipped: 1 });
    const edited = (await txsOf(u, 'Uber para'))[0];
    expect(edited).toMatchObject({ amount: 9120 }); // valor do banco, descrição do usuário
    expect((await txsOf(u, 'PADARIA'))[0]).toMatchObject({ paid: true, amount: 4700 });

    // Pendência que desaparece do banco (cancelada) é removida
    list.push({ ...padaria, id: 't5', description: 'PRE-AUTORIZACAO HOTEL', status: 'PENDING', amount: -300 });
    await request(app).post(`/api/bank-connections/${connectionId}/sync`).set(u.auth).expect(200);
    expect(await txsOf(u, 'HOTEL')).toHaveLength(1);
    mock.state.transactions.set(checking, list.filter((t) => t.id !== 't5'));
    sync = await request(app).post(`/api/bank-connections/${connectionId}/sync`).set(u.auth).expect(200);
    expect(sync.body.removed).toBe(1);
    expect(await txsOf(u, 'HOTEL')).toHaveLength(0);

    // Nada duplicado ao longo das sincronizações
    expect(await txsOf(u)).toHaveLength(6);
  });

  it('permite ignorar uma conta ou mandar para outra conta do FinTrack', async () => {
    const u = await createUser();
    const { res } = await connect(u);
    const [checkingLink, cardLink] = res.body.connection.accounts;
    expect(checkingLink).not.toHaveProperty('externalAccountId');

    await request(app).patch(`/api/bank-connections/accounts/${cardLink.id}`).set(u.auth).send({ accountId: null }).expect(200);
    await request(app).patch(`/api/bank-connections/accounts/${checkingLink.id}`).set(u.auth).send({ accountId: u.wallet.id }).expect(200);
    const sync = await request(app).post(`/api/bank-connections/${res.body.connection.id}/sync`).set(u.auth).expect(200);
    expect(sync.body.accounts).toBe(1);
    // Histórico reimportado na Carteira (sem cartão conectado, a fatura vira despesa comum)
    const walletTxs = (await txsOf(u)).filter((t: { account: { id: string } }) => t.account.id === u.wallet.id);
    expect(walletTxs.map((t: { description: string }) => t.description).sort()).toEqual(
      ['PADARIA PAO QUENTE', 'PAGAMENTO FATURA CARTAO', 'SALARIO ACME LTDA', 'UBER *TRIP'],
    );
    expect(walletTxs.find((t: { description: string }) => t.description === 'PAGAMENTO FATURA CARTAO').type).toBe('EXPENSE');

    const other = await createUser();
    await request(app).patch(`/api/bank-connections/accounts/${checkingLink.id}`).set(other.auth).send({ accountId: null }).expect(404);
    await request(app).patch(`/api/bank-connections/accounts/${checkingLink.id}`).set(u.auth).send({ accountId: other.wallet.id }).expect(422);
  });

  it('recebe webhook com token e sincroniza a partir da API (nunca do corpo do aviso)', async () => {
    const u = await createUser();
    const { itemId, checking } = await connect(u);
    const hook = (body: object, token = 'test-webhook-token') =>
      request(app).post(`/api/bank-connections/webhook?token=${token}`).send(body);

    await hook({ event: 'transactions/created', itemId }, 'errado').expect(401);
    await request(app).post('/api/bank-connections/webhook').send({ event: 'transactions/created', itemId }).expect(401);

    mock.state.transactions.get(checking)!.push({
      id: 't9', accountId: checking, date: new Date().toISOString(), description: 'IFOOD *PEDIDO', type: 'DEBIT', amount: -38, currencyCode: 'BRL', status: 'POSTED',
    });
    // Corpo com dados falsos é ignorado: só o itemId importa
    const res = await hook({ event: 'transactions/created', itemId, transactions: [{ description: 'FORJADO', amount: 99999 }] }).expect(200);
    expect(res.body).toEqual({ received: true, handled: true });
    await expect.poll(() => txsOf(u, 'IFOOD').then((t) => t.length), { timeout: 5000 }).toBe(1);
    expect(await txsOf(u, 'FORJADO')).toHaveLength(0);

    await hook({ event: 'item/error', itemId, error: { message: 'Consentimento expirado' } }).expect(200);
    const conn = await prisma.bankConnection.findFirst({ where: { externalItemId: itemId } });
    expect(conn?.lastError).toBe('Consentimento expirado');

    expect((await hook({ event: 'transactions/created', itemId: 'desconhecido' })).body.handled).toBe(false);
  });

  it('atualiza no banco, reautentica quando a chave expira e registra erros do provedor', async () => {
    const u = await createUser();
    const { res } = await connect(u);
    const id = res.body.connection.id;

    await request(app).post(`/api/bank-connections/${id}/refresh`).set(u.auth).expect(200);
    expect(mock.state.calls.some((c) => c.method === 'PATCH' && c.path.startsWith('/items/'))).toBe(true);

    const authBefore = mock.state.authCount;
    mock.state.failNext.push({ path: /^\/accounts/, status: 401 });
    await request(app).post(`/api/bank-connections/${id}/sync`).set(u.auth).expect(200);
    expect(mock.state.authCount).toBe(authBefore + 1);

    mock.state.failNext.push({ path: /^\/accounts/, status: 500 });
    const fail = await request(app).post(`/api/bank-connections/${id}/sync`).set(u.auth).expect(502);
    expect(fail.body.error.code).toBe('BANK_PROVIDER_ERROR');
    const list = await request(app).get('/api/bank-connections').set(u.auth);
    expect(list.body.connections[0].lastError).toMatch(/500/);
  });

  it('isola usuários, impede registrar item de outro e desconecta mantendo os lançamentos', async () => {
    const u = await createUser();
    const other = await createUser();
    const { itemId, res } = await connect(u);
    const id = res.body.connection.id;

    await request(app).post('/api/bank-connections').set(other.auth).send({ itemId }).expect(409);
    await request(app).post(`/api/bank-connections/${id}/sync`).set(other.auth).expect(404);
    expect((await request(app).get('/api/bank-connections').set(other.auth)).body.connections).toEqual([]);
    await request(app).post('/api/bank-connections').set(u.auth).send({ itemId: 'nao-existe' }).expect(422);

    await request(app).delete(`/api/bank-connections/${id}`).set(u.auth).expect(204);
    expect(mock.state.calls.some((c) => c.method === 'DELETE' && c.path === `/items/${itemId}`)).toBe(true);
    expect((await request(app).get('/api/bank-connections').set(u.auth)).body).toMatchObject({ enabled: true, connections: [] });
    expect(await txsOf(u)).toHaveLength(6);
  });
});
