import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test';

export const DEMO = { email: 'demo@fintrack.dev', password: 'demo1234' };

export interface TestUser {
  name: string;
  email: string;
  password: string;
  token: string;
  api: Api;
}

/** Atalhos para preparar dados pela API (mais rápido e estável que pela UI). */
export class Api {
  constructor(
    private request: APIRequestContext,
    private token: string,
  ) {}

  private async call<T>(method: 'get' | 'post' | 'patch', url: string, data?: unknown): Promise<T> {
    const res = await this.request[method](`/api${url}`, {
      headers: { Authorization: `Bearer ${this.token}` },
      data,
    });
    expect(res.ok(), `${method.toUpperCase()} ${url} → ${res.status()} ${await res.text()}`).toBeTruthy();
    return res.json() as Promise<T>;
  }

  accounts = () => this.call<{ id: string; name: string }[]>('get', '/accounts');
  categories = () => this.call<{ id: string; name: string; type: string }[]>('get', '/categories');
  updateMe = (data: Record<string, unknown>) => this.call('patch', '/me', data);
  statements = (accountId: string, query = '') =>
    this.call<{ openMonth: string; statements: { month: string; status: string; closingDate: string; dueDate: string }[] }>(
      'get',
      `/accounts/${accountId}/statements${query}`,
    );
  createAccount = (data: { name: string; initialBalance?: number; type?: string; closingDay?: number; dueDay?: number; creditLimit?: number }) =>
    this.call<{ id: string }>('post', '/accounts', data);
  createTransaction = (data: Record<string, unknown>) => this.call<{ id: string }[]>('post', '/transactions', data);
  createRule = (data: { pattern: string; categoryId: string; matchType?: string }) =>
    this.call<{ id: string }>('post', '/category-rules', data);
  createBudget = (data: { categoryId: string; month: string; amount: number }) => this.call('post', '/budgets', data);

  async categoryId(name: string) {
    const found = (await this.categories()).find((c) => c.name === name);
    if (!found) throw new Error(`Categoria ${name} não encontrada`);
    return found.id;
  }

  async walletId() {
    return (await this.accounts()).find((a) => a.name === 'Carteira')!.id;
  }
}

let seq = 0;

/** Cria um usuário novo pela API. O cookie de refresh fica no contexto do navegador, então a página já abre logada. */
export async function registerUser(page: Page, name = 'Ana Teste'): Promise<TestUser> {
  seq += 1;
  const email = `e2e-${Date.now()}-${process.pid}-${seq}-${Math.random().toString(36).slice(2, 7)}@test.dev`;
  const password = 'senha1234';
  const res = await page.request.post('/api/auth/register', { data: { name, email, password } });
  expect(res.status()).toBe(201);
  const { accessToken } = await res.json();
  return { name, email, password, token: accessToken, api: new Api(page.request, accessToken) };
}

export const test = base.extend<{ user: TestUser }>({
  user: async ({ page }, use) => {
    await use(await registerUser(page));
  },
});

export { expect };

/** Mesmo fuso configurado em `timezoneId` no playwright.config.ts. */
export const BROWSER_TZ = 'America/Sao_Paulo';

/** Data de hoje no fuso do navegador, ao meio-dia UTC — igual ao que o frontend envia. */
export function todayIso() {
  const local = new Intl.DateTimeFormat('en-CA', { timeZone: BROWSER_TZ }).format(new Date());
  return `${local}T12:00:00.000Z`;
}

/** Data relativa a hoje (no fuso do navegador/servidor), ao meio-dia UTC. */
export function dayIso(offset: number) {
  const [y, m, d] = todayIso().slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset, 12)).toISOString();
}

export function currentMonth() {
  return todayIso().slice(0, 7);
}

export function previousMonth() {
  const [y, m] = currentMonth().split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Valores formatados em pt-BR usam espaço não separável após "R$". */
export const money = (text: string) =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('R\\$ ', 'R\\$\\s'));

export async function loginAsDemo(page: Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Entrar com conta demo' }).click();
  await expect(page.getByRole('heading', { name: /Olá, Usuário/ })).toBeVisible();
}

/** Espera o service worker ativar e recarrega para a página passar a ser controlada por ele. */
export async function waitForServiceWorker(page: Page) {
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg.active);
  });
  // Recarrega para a página passar a ser controlada (e o SW guardar os arquivos no cache)
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}
