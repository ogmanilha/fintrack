/** Servidor falso da API da Pluggy para os testes: estado controlável e registro das chamadas. */
import http from 'node:http';
import express from 'express';
import type { PluggyAccount, PluggyItem, PluggyTransaction } from '../../src/modules/banking/pluggy.client.js';

export interface MockState {
  items: Map<string, PluggyItem>;
  accounts: Map<string, PluggyAccount[]>; // por itemId
  transactions: Map<string, PluggyTransaction[]>; // por accountId
  calls: { method: string; path: string; body?: unknown }[];
  /** Próximas respostas forçadas (ex.: 401 para testar reautenticação, 500 para erro) */
  failNext: { path: RegExp; status: number }[];
  authCount: number;
}

export function createPluggyMock(port: number, opts: { control?: boolean } = {}) {
  const state: MockState = { items: new Map(), accounts: new Map(), transactions: new Map(), calls: [], failNext: [], authCount: 0 };
  const app = express();
  app.use(express.json());
  const validKeys = new Set<string>();

  if (opts.control) {
    // Rotas de controle para os testes E2E (o navegador não fala com a Pluggy; o teste prepara o "banco" por aqui)
    app.post('/__test/seed', (req, res) => res.json(seedBank(state, { itemId: req.body.itemId, today: req.body.today })));
    app.post('/__test/transactions', (req, res) => {
      const list = state.transactions.get(req.body.accountId);
      if (!list) {
        res.status(404).json({ message: 'account not found' });
        return;
      }
      list.push({ currencyCode: 'BRL', status: 'POSTED', ...req.body } as PluggyTransaction);
      res.json({ ok: true });
    });
    app.post('/__test/items/:id', (req, res) => {
      const item = state.items.get(req.params.id);
      if (!item) {
        res.status(404).json({ message: 'item not found' });
        return;
      }
      Object.assign(item, req.body);
      res.json(item);
    });
  }

  app.use((req, res, next) => {
    state.calls.push({ method: req.method, path: req.path, body: req.body });
    const fail = state.failNext.findIndex((f) => f.path.test(req.path));
    if (fail !== -1) {
      const [{ status }] = state.failNext.splice(fail, 1);
      if (status === 401) validKeys.clear();
      res.status(status).json({ message: `Falha simulada ${status}` });
      return;
    }
    next();
  });

  app.post('/auth', (req, res) => {
    if (req.body.clientId !== 'test-client-id' || req.body.clientSecret !== 'test-client-secret') {
      res.status(403).json({ message: 'invalid credentials' });
      return;
    }
    state.authCount++;
    const key = `key-${state.authCount}`;
    validKeys.add(key);
    res.json({ apiKey: key });
  });

  app.use((req, res, next) => {
    if (!validKeys.has(String(req.header('x-api-key')))) {
      res.status(401).json({ message: 'unauthorized' });
      return;
    }
    next();
  });

  app.post('/connect_token', (_req, res) => res.json({ accessToken: 'connect-token-123' }));

  app.get('/items/:id', (req, res) => {
    const item = state.items.get(req.params.id);
    if (!item) {
      res.status(404).json({ message: 'Item not found' });
      return;
    }
    res.json(item);
  });
  app.patch('/items/:id', (req, res) => res.json({ ...state.items.get(req.params.id), status: 'UPDATING' }));
  app.delete('/items/:id', (req, res) => {
    state.items.delete(req.params.id);
    res.status(204).end();
  });

  app.get('/accounts', (req, res) => {
    const results = state.accounts.get(String(req.query.itemId)) ?? [];
    res.json({ results, page: 1, total: results.length, totalPages: 1 });
  });

  app.get('/transactions', (req, res) => {
    const from = String(req.query.from ?? '0000-00-00');
    const pageSize = Number(req.query.pageSize ?? 20);
    const page = Number(req.query.page ?? 1);
    const all = (state.transactions.get(String(req.query.accountId)) ?? []).filter((t) => t.date.slice(0, 10) >= from);
    res.json({
      results: all.slice((page - 1) * pageSize, page * pageSize),
      page,
      total: all.length,
      totalPages: Math.max(1, Math.ceil(all.length / pageSize)),
    });
  });

  const server = http.createServer(app);
  return {
    state,
    reset() {
      state.items.clear();
      state.accounts.clear();
      state.transactions.clear();
      state.calls.length = 0;
      state.failNext.length = 0;
    },
    start: () => new Promise<void>((resolve) => server.listen(port, '127.0.0.1', () => resolve())),
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** Banco de exemplo: conta corrente + cartão, com algumas transações. */
export function seedBank(state: MockState, opts: { itemId: string; today: string }) {
  const { itemId } = opts;
  state.items.set(itemId, {
    id: itemId,
    status: 'UPDATED',
    executionStatus: 'SUCCESS',
    error: null,
    connector: { id: 2, name: 'Pluggy Bank', imageUrl: 'https://cdn.pluggy.ai/logo.svg' },
  });
  const checking = `${itemId}-acc-checking`;
  const card = `${itemId}-acc-card`;
  state.accounts.set(itemId, [
    { id: checking, itemId, type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta Corrente', number: '0001/12345-0', balance: 1500.5, currencyCode: 'BRL', creditData: null },
    {
      id: card, itemId, type: 'CREDIT', subtype: 'CREDIT_CARD', name: 'Mastercard Black', number: '1234', balance: 320.4, currencyCode: 'BRL',
      creditData: { balanceCloseDate: '2026-11-10T03:00:00.000Z', balanceDueDate: '2026-11-17T03:00:00.000Z', creditLimit: 5000 },
    },
  ]);
  const d = (offsetDays: number) => {
    const t = new Date(`${opts.today}T15:00:00.000Z`);
    t.setUTCDate(t.getUTCDate() + offsetDays);
    return t.toISOString();
  };
  const tx = (id: string, accountId: string, type: 'DEBIT' | 'CREDIT', amount: number, description: string, extra: Partial<PluggyTransaction> = {}) =>
    ({ id, accountId, date: d(-3), description, type, amount, currencyCode: 'BRL', status: 'POSTED', ...extra }) as PluggyTransaction;

  state.transactions.set(checking, [
    tx('t1', checking, 'CREDIT', 5000, 'SALARIO ACME LTDA'),
    tx('t2', checking, 'DEBIT', -89.9, 'UBER *TRIP'),
    tx('t3', checking, 'DEBIT', -250, 'PAGAMENTO FATURA CARTAO'),
    tx('t4', checking, 'DEBIT', -45.5, 'PADARIA PAO QUENTE', { status: 'PENDING', date: d(0) }),
  ]);
  state.transactions.set(card, [
    tx('c1', card, 'DEBIT', 120.4, 'NETFLIX.COM'),
    tx('c2', card, 'DEBIT', 200, 'MAGAZINE LOJA', { creditCardMetadata: { installmentNumber: 2, totalInstallments: 5 } }),
    tx('c3', card, 'CREDIT', 250, 'PAGAMENTO RECEBIDO'),
  ]);
  return { checking, card };
}
