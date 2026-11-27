import crypto from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, money, test, todayIso } from './fixtures';

/** Servidor falso da Pluggy (PLUGGY_MOCK_PORT no playwright.config.ts). */
const PLUGGY = 'http://127.0.0.1:4598';

interface WidgetCall {
  connectToken: string;
  includeSandbox: boolean;
  updateItem: string | null;
}

/**
 * Prepara um "banco" no servidor falso e troca o widget da Pluggy por um dublê que
 * conclui a conexão na hora, devolvendo o item criado — como o widget real faz no onSuccess.
 */
async function prepareBank(page: Page) {
  const itemId = `item-${crypto.randomUUID()}`;
  const res = await page.request.post(`${PLUGGY}/__test/seed`, { data: { itemId, today: todayIso().slice(0, 10) } });
  expect(res.ok()).toBe(true);
  const { checking, card } = (await res.json()) as { checking: string; card: string };

  await page.addInitScript((id) => {
    const w = window as unknown as Record<string, unknown> & { __pluggyCalls: unknown[] };
    w.__pluggyCalls = [];
    w.__FT_PLUGGY_CONNECT__ = class {
      props: Record<string, unknown>;
      constructor(props: Record<string, unknown>) {
        this.props = props;
        w.__pluggyCalls.push({ connectToken: props.connectToken, includeSandbox: props.includeSandbox, updateItem: props.updateItem ?? null });
      }
      async init() {
        setTimeout(() => (this.props.onSuccess as (d: unknown) => void)({ item: { id } }), 50);
      }
    };
  }, itemId);

  return {
    itemId,
    checking,
    card,
    widgetCalls: () => page.evaluate(() => (window as unknown as { __pluggyCalls: WidgetCall[] }).__pluggyCalls),
    setItem: (data: Record<string, unknown>) => page.request.post(`${PLUGGY}/__test/items/${itemId}`, { data }),
    addTransaction: (data: Record<string, unknown>) => page.request.post(`${PLUGGY}/__test/transactions`, { data }),
  };
}

async function connect(page: Page) {
  await page.goto('/banks');
  await expect(page.getByRole('heading', { name: 'Bancos conectados' })).toBeVisible();
  await page.getByRole('button', { name: 'Conectar banco' }).first().click();
  await expect(page.getByText('Pluggy Bank conectado · 6 lançamento(s) novo(s)')).toBeVisible();
  return page.getByTestId('bank-connection');
}

test.describe('Conexão bancária', () => {
  test('conecta pelo widget, cria as contas e importa os lançamentos', async ({ page, user: _user }) => {
    const bank = await prepareBank(page);

    // A página de importação leva à conexão automática
    await page.goto('/import');
    await page.getByRole('link', { name: /Conecte o banco/ }).click();
    await expect(page).toHaveURL(/\/banks$/);
    await expect(page.getByText('Nenhum banco conectado')).toBeVisible();
    await expect(page.getByText(/escolha um banco de teste/)).toBeVisible();

    const card = await connect(page);
    expect(await bank.widgetCalls()).toEqual([{ connectToken: 'connect-token-123', includeSandbox: true, updateItem: null }]);

    await expect(card.getByRole('heading', { name: 'Pluggy Bank' })).toBeVisible();
    await expect(card.getByText('Atualizado', { exact: true })).toBeVisible();
    await expect(card.getByText(/Última sincronização em/)).toBeVisible();
    const accounts = card.getByTestId('bank-account');
    await expect(accounts).toHaveCount(2);
    await expect(accounts.nth(0)).toContainText(money('saldo no banco R$ 1.500,50'));
    await expect(accounts.nth(1)).toContainText(money('fatura atual R$ 320,40'));
    await expect(page.getByLabel('Conta do FinTrack para Conta Corrente').locator('option:checked')).toHaveText(
      'Pluggy Bank · Conta Corrente',
    );
    await expect(page.getByLabel('Conta do FinTrack para Mastercard Black').locator('option:checked')).toHaveText(
      'Pluggy Bank · Mastercard Black',
    );

    // Lançamentos importados, com parcela e pagamento de fatura como transferência
    await page.goto('/transactions?month=all');
    for (const description of ['SALARIO ACME LTDA', 'UBER *TRIP', 'PADARIA PAO QUENTE', 'NETFLIX.COM', 'MAGAZINE LOJA (2/5)']) {
      await expect(page.getByText(description, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByText('PAGAMENTO RECEBIDO')).toHaveCount(0);

    // Saldos do FinTrack iguais aos do banco
    await page.goto('/accounts');
    await expect(page.locator('.card', { hasText: 'Pluggy Bank · Conta Corrente' })).toContainText(
      money('R$ 1.500,50'),
    );
  });

  test('sincroniza novidades, permite ignorar uma conta e desconectar mantendo o histórico', async ({ page, user: _user }) => {
    const bank = await prepareBank(page);
    const card = await connect(page);

    // Gasto novo no banco aparece ao sincronizar
    const res = await bank.addTransaction({
      id: `t-${crypto.randomUUID()}`,
      accountId: bank.checking,
      date: new Date().toISOString(),
      description: 'IFOOD *RESTAURANTE',
      type: 'DEBIT',
      amount: -62.3,
    });
    expect(res.ok()).toBe(true);
    await card.getByRole('button', { name: 'Sincronizar agora' }).click();
    await expect(page.getByText('1 lançamento(s) novo(s)')).toBeVisible();

    // Sincronizar de novo não duplica
    await card.getByRole('button', { name: 'Sincronizar agora' }).click();
    await expect(page.getByText('Tudo em dia — nenhum lançamento novo')).toBeVisible();

    // Conta ignorada deixa de receber lançamentos
    await page.getByLabel('Conta do FinTrack para Mastercard Black').selectOption({ label: 'Ignorar esta conta' });
    await expect(page.getByText('Destino atualizado — sincronize para importar')).toBeVisible();
    await expect(page.getByLabel('Conta do FinTrack para Mastercard Black').locator('option:checked')).toHaveText('Ignorar esta conta');

    // Desconectar pede confirmação e mantém os lançamentos
    await card.getByRole('button', { name: 'Desconectar Pluggy Bank' }).click();
    const dialog = page.getByRole('dialog', { name: 'Desconectar Pluggy Bank' });
    await expect(dialog).toContainText('Os lançamentos já importados continuam aqui');
    await dialog.getByRole('button', { name: 'Desconectar' }).click();
    await expect(page.getByText('Banco desconectado. Os lançamentos importados foram mantidos.')).toBeVisible();
    await expect(page.getByText('Nenhum banco conectado')).toBeVisible();

    await page.goto('/transactions?month=all');
    await expect(page.getByText('IFOOD *RESTAURANTE', { exact: true }).first()).toBeVisible();
  });

  test('pede reconexão quando o consentimento expira e reabre o widget em modo de atualização', async ({ page, user: _user }) => {
    const bank = await prepareBank(page);
    const card = await connect(page);

    await bank.setItem({ status: 'LOGIN_ERROR', error: { message: 'Consentimento expirado no banco' } });
    await card.getByRole('button', { name: 'Sincronizar agora' }).click();
    await expect(card.getByText('Reconexão necessária')).toBeVisible();
    await expect(card.getByRole('alert')).toHaveText('Consentimento expirado no banco');

    // O usuário renova o consentimento no widget
    await bank.setItem({ status: 'UPDATED', error: null });
    await card.getByRole('button', { name: 'Reconectar' }).click();
    await expect(page.getByText('Pluggy Bank conectado · Tudo em dia — nenhum lançamento novo')).toBeVisible();
    expect((await bank.widgetCalls()).at(-1)).toEqual({ connectToken: 'connect-token-123', includeSandbox: true, updateItem: bank.itemId });

    await expect(card.getByText('Atualizado', { exact: true })).toBeVisible();
    await expect(card.getByRole('alert')).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Reconectar' })).toHaveCount(0);
  });

  test('menu mobile leva aos bancos conectados @mobile', async ({ page, user: _user }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Abrir menu' }).click();
    await page.getByRole('link', { name: 'Bancos' }).click();
    await expect(page.getByRole('heading', { name: 'Bancos conectados' })).toBeVisible();
  });
});
