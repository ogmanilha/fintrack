import { currentMonth, dayIso, expect, money, test } from './fixtures';
import type { Page } from '@playwright/test';

const bell = (page: Page) => page.getByRole('button', { name: /^Notificações/ });
const panel = (page: Page) => page.getByRole('dialog', { name: 'Notificações' });

test.describe('Alertas de orçamento e saldo previsto', () => {
  test('avisa quando o orçamento chega ao limite e quando estoura', async ({ page, user }) => {
    await user.api.updateMe({ forecastAlertsEnabled: false });
    const categoryId = await user.api.categoryId('Alimentação');
    await user.api.createBudget({ categoryId, month: currentMonth(), amount: 20000 });

    // Gastos lançados pela interface, para exercitar o fluxo real
    await page.goto('/transactions');
    const add = async (value: string) => {
      await page.getByRole('button', { name: 'Novo', exact: true }).click();
      const d = page.getByRole('dialog');
      await d.getByLabel('Valor').fill(value);
      await d.getByLabel('Descrição').fill('Mercado');
      await d.getByLabel('Categoria').selectOption({ label: 'Alimentação' });
      await d.getByRole('button', { name: 'Salvar' }).click();
      await expect(d).toBeHidden();
    };

    await add('17000'); // 85%
    await bell(page).click();
    const item = panel(page).getByTestId('notification-item');
    await expect(item).toHaveCount(1);
    await expect(item).toContainText('Orçamento de Alimentação');
    await expect(item).toContainText(money('85% de R$ 200,00 usados'));
    await expect(panel(page)).toContainText('1 aviso(s) de orçamento/saldo');
    await page.keyboard.press('Escape');

    await add('5000'); // 110%
    await bell(page).click();
    await expect(item).toContainText(money('Estourado · 110% de R$ 200,00'));
    await item.getByRole('button', { name: 'Ver orçamentos' }).click();
    await expect(page).toHaveURL(/\/budgets$/);
    await expect(page.getByText('1 categoria(s) estouraram o limite: Alimentação')).toBeVisible();
  });

  test('avisa saldo previsto negativo e leva à previsão', async ({ page, user }) => {
    await user.api.updateMe({ billRemindersEnabled: false, budgetAlertsEnabled: false });
    const bank = await user.api.createAccount({ name: 'Banco', initialBalance: 30000 });
    await user.api.createTransaction({
      type: 'EXPENSE', description: 'Aluguel', amount: 100000, paid: false, date: dayIso(5), accountId: bank.id,
      categoryId: await user.api.categoryId('Moradia'),
    });
    const d = dayIso(5);

    await page.goto('/');
    await expect(page.getByTestId('notification-badge').locator('visible=true')).toHaveText('1');
    await bell(page).click();
    const item = panel(page).getByTestId('notification-item');
    await expect(item).toContainText('Saldo previsto negativo');
    await expect(item).toContainText(`Fica negativo em ${d.slice(8, 10)}/${d.slice(5, 7)}`);
    await expect(item).toContainText(money('−R$ 700,00'));
    await item.getByRole('button', { name: 'Ver previsão' }).click();

    await expect(page).toHaveURL(/\/forecast\?dias=30/);
    await expect(page.getByRole('alert')).toContainText('negativo');
  });

  test('preferências de alertas no perfil', async ({ page, user }) => {
    await page.goto('/profile');
    await expect(page.getByLabel('Avisar quando o gasto chegar a')).toHaveValue('80');
    await page.getByLabel('Avisar quando o gasto chegar a').selectOption('95');
    await page.getByLabel('Avisar se o saldo previsto ficar negativo').uncheck();
    await page.getByRole('button', { name: 'Salvar preferências' }).click();
    await expect(page.getByText('Perfil atualizado')).toBeVisible();

    await page.getByLabel('Avisar sobre orçamentos do mês').uncheck();
    await expect(page.getByLabel('Avisar quando o gasto chegar a')).toBeDisabled();
    await page.getByRole('button', { name: 'Salvar preferências' }).click();
    await expect(page.getByText('Perfil atualizado')).toHaveCount(2);

    await page.reload();
    await expect(page.getByLabel('Avisar sobre orçamentos do mês')).not.toBeChecked();
    await expect(page.getByLabel('Avisar quando o gasto chegar a')).toHaveValue('95');
    await expect(page.getByLabel('Avisar se o saldo previsto ficar negativo')).not.toBeChecked();
    expect(user.email).toBeTruthy();
  });
});
