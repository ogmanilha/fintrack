import { expect, loginAsDemo, test } from './fixtures';

test.describe('Dashboard (conta demo)', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDemo(page);
  });

  test('exibe indicadores, gráficos, orçamentos e contas', async ({ page }) => {
    for (const label of ['Saldo total', 'Receitas do mês', 'Despesas do mês', 'Resultado do mês']) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(page.getByRole('heading', { name: 'Evolução dos últimos 6 meses' })).toBeVisible();
    await expect(page.locator('.recharts-surface').first()).toBeVisible();
    const evolution = page.locator('section', { has: page.getByRole('heading', { name: 'Evolução dos últimos 6 meses' }) });
    await expect(evolution.locator('.recharts-area')).toHaveCount(2);
    await expect(page.getByTestId('forecast-widget').locator('.recharts-area')).toHaveCount(1);
    await expect(page.locator('.recharts-pie-sector').first()).toBeVisible();

    const budgets = page.locator('section', { has: page.getByRole('heading', { name: 'Orçamentos do mês' }) });
    await expect(budgets.getByRole('progressbar')).toHaveCount(5);

    const accounts = page.locator('section', { has: page.getByRole('heading', { name: 'Contas' }) });
    await expect(accounts.getByText('Banco Principal')).toBeVisible();
    await expect(accounts.getByText('Poupança')).toBeVisible();
  });

  test('navega entre meses', async ({ page }) => {
    const label = page.locator('span.min-w-36');
    const current = await label.innerText();
    await page.getByRole('button', { name: 'Mês anterior' }).click();
    await expect(label).not.toHaveText(current);
    await page.getByRole('button', { name: 'Próximo mês' }).click();
    await expect(label).toHaveText(current);
  });

  test('alterna tema escuro e mantém após recarregar', async ({ page }) => {
    const html = page.locator('html');
    await expect(html).not.toHaveClass(/dark/);
    await page.getByRole('button', { name: 'Tema escuro' }).click();
    await expect(html).toHaveClass(/dark/);
    await page.reload();
    await expect(html).toHaveClass(/dark/);
    await page.getByRole('button', { name: 'Tema claro' }).click();
    await expect(html).not.toHaveClass(/dark/);
  });

  test('link para a documentação abre o Swagger', async ({ page }) => {
    const popup = page.waitForEvent('popup');
    await page.getByRole('link', { name: 'API (Swagger)' }).click();
    const docs = await popup;
    await expect(docs.getByRole('heading', { name: /FinTrack API/ })).toBeVisible();
  });
});
