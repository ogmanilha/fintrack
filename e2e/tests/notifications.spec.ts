import type { Page } from '@playwright/test';
import { dayIso, expect, money, test, type TestUser } from './fixtures';

/** Estes testes cobrem contas a pagar: o alerta de saldo previsto (testado em alerts.spec) fica desligado. */
async function billsOnly(user: TestUser) {
  await user.api.updateMe({ forecastAlertsEnabled: false });
}

async function bill(user: TestUser, description: string, offset: number) {
  await user.api.createTransaction({
    type: 'EXPENSE', description, amount: 15000, date: dayIso(offset), paid: false,
    accountId: await user.api.walletId(), categoryId: await user.api.categoryId('Moradia'),
  });
}

const bell = (page: Page) => page.getByRole('button', { name: /^Notificações/ });
const panel = (page: Page) => page.getByRole('dialog', { name: 'Notificações' });
const badge = (page: Page) => page.getByTestId('notification-badge').locator('visible=true');

test.describe('Notificações de contas a vencer', () => {
  test('mostra contas vencidas e a vencer, marca como paga e como lidas', async ({ page, user }) => {
    await billsOnly(user);
    await bill(user, 'Aluguel', -2);
    await bill(user, 'Internet', 1);
    await bill(user, 'Fora da janela', 10);

    await page.goto('/');
    await expect(badge(page)).toHaveText('2');
    await expect(bell(page)).toHaveAccessibleName('Notificações, 2 não lida(s)');
    const alert = page.getByRole('alert').filter({ hasText: 'vencida' });
    await expect(alert).toContainText('1 conta(s) vencida(s)');
    await expect(alert).toContainText(money('R$ 150,00'));

    await bell(page).click();
    const items = panel(page).getByTestId('notification-item');
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText('Aluguel');
    await expect(items.nth(0)).toContainText('Venceu há 2 dias');
    await expect(items.nth(1)).toContainText('Vence amanhã');
    await expect(panel(page)).not.toContainText('Fora da janela');

    // Pagar pela notificação remove o alerta e atualiza o aviso do dashboard
    await items.nth(0).getByRole('button', { name: 'Marcar como pago' }).click();
    await expect(page.getByText('"Aluguel" marcada como paga')).toBeVisible();
    await expect(items).toHaveCount(1);
    await expect(badge(page)).toHaveText('1');
    await expect(page.getByRole('alert').filter({ hasText: 'vencem nos próximos dias' })).toBeVisible();

    await panel(page).getByRole('button', { name: 'Marcar todas como lidas' }).click();
    await expect(badge(page)).toHaveCount(0);

    // Clicar abre o lançamento na lista
    await items.first().getByRole('button', { name: /Internet/ }).click();
    await expect(panel(page)).toBeHidden();
    await expect(page).toHaveURL(/\/transactions\?.*search=Internet/);
    await expect(page.locator('table tbody tr')).toHaveCount(1);
  });

  test('fecha o painel com Esc e clique fora', async ({ page, user }) => {
    await billsOnly(user);
    await bill(user, 'Luz', 0);
    await page.goto('/');
    await bell(page).click();
    await expect(panel(page)).toContainText('Vence hoje');
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await bell(page).click();
    // Clique numa área livre (o painel cobre o título no desktop)
    await page.mouse.click(1300, 850);
    await expect(panel(page)).toBeHidden();
  });

  test('respeita as preferências do perfil', async ({ page, user }) => {
    await billsOnly(user);
    await bill(user, 'Daqui a 10 dias', 10);
    await page.goto('/');
    await expect(badge(page)).toHaveCount(0);
    await bell(page).click();
    await expect(panel(page)).toContainText('Nada precisando de atenção');
    await panel(page).getByRole('link', { name: 'Configurar notificações' }).click();

    await expect(page).toHaveURL(/\/profile#notificacoes/);
    await page.getByLabel('Avisar com antecedência de').selectOption('15');
    await page.getByRole('button', { name: 'Salvar preferências' }).click();
    await expect(page.getByText('Perfil atualizado')).toBeVisible();
    await expect(badge(page)).toHaveText('1');

    await page.getByLabel('Lembrar de contas e faturas a vencer').uncheck();
    await expect(page.getByLabel('Avisar com antecedência de')).toBeDisabled();
    await page.getByRole('button', { name: 'Salvar preferências' }).click();
    await expect(badge(page)).toHaveCount(0);

    // Preferência persiste
    await page.reload();
    await expect(page.getByLabel('Lembrar de contas e faturas a vencer')).not.toBeChecked();
  });

  test('envia notificação do navegador uma única vez por conta', async ({ page, user }) => {
    await billsOnly(user);
    // Substitui a API de notificações para registrar as chamadas
    await page.addInitScript(() => {
      // Sem PushManager, o app usa as notificações do navegador com a aba aberta
      delete (window as unknown as { PushManager?: unknown }).PushManager;
      const w = window as unknown as { __shown: { title: string; body?: string }[]; Notification: unknown };
      w.__shown = JSON.parse(sessionStorage.getItem('__shown') ?? '[]');
      class FakeNotification {
        static permission = 'granted';
        static requestPermission = async () => 'granted';
        constructor(title: string, options?: { body?: string }) {
          w.__shown.push({ title, body: options?.body });
          sessionStorage.setItem('__shown', JSON.stringify(w.__shown));
        }
      }
      w.Notification = FakeNotification;
    });
    const shown = () => page.evaluate(() => (window as unknown as { __shown: { title: string }[] }).__shown.map((n) => n.title));

    await page.goto('/profile');
    await page.getByLabel('Notificações do navegador neste dispositivo').check();
    await expect.poll(shown).toEqual(['FinTrack']);

    await bill(user, 'Condomínio', 0);
    await page.goto('/');
    await expect.poll(shown).toEqual(['FinTrack', 'Condomínio — vence hoje']);

    await page.reload();
    await expect(badge(page)).toHaveText('1');
    await page.waitForTimeout(500);
    expect(await shown()).toHaveLength(2);
  });
});
