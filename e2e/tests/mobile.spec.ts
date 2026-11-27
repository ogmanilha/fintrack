import path from 'node:path';
import { expect, loginAsDemo, registerUser, test } from './fixtures';

test.describe('Mobile @mobile', () => {
  test('layout sem rolagem horizontal em todas as páginas', async ({ page }) => {
    await loginAsDemo(page);
    for (const path of ['/', '/transactions', '/accounts', '/categories', '/budgets', '/goals', '/import', '/profile']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `rolagem horizontal em ${path}`).toBeLessThanOrEqual(0);
    }
  });

  test('menu lateral abre, navega e fecha', async ({ page }) => {
    await loginAsDemo(page);
    await expect(page.getByRole('link', { name: 'Lançamentos' })).toBeHidden();
    await page.getByRole('button', { name: 'Abrir menu' }).click();
    await page.getByRole('link', { name: 'Lançamentos' }).click();
    await expect(page).toHaveURL(/\/transactions/);
    await expect(page.getByRole('button', { name: 'Fechar menu' })).toBeHidden();
    // Em telas pequenas a lista substitui a tabela
    await expect(page.locator('table')).toBeHidden();
    await expect(page.locator('ul.md\\:hidden li').first()).toBeVisible();
  });
});

test('importa extrato pelo celular @mobile', async ({ page }) => {
  await registerUser(page);
  await page.goto('/import');
  await page
    .getByLabel('Arquivo do extrato')
    .setInputFiles(path.resolve(__dirname, '../../api/tests/fixtures/banco-sgml.ofx'));
  const cards = page.getByTestId('import-row-mobile');
  await expect(cards).toHaveCount(3);
  await expect(cards.first().getByRole('combobox')).toBeVisible();
  await page.getByRole('button', { name: 'Importar 3 lançamento(s)' }).click();
  await expect(page.getByRole('heading', { name: '3 lançamento(s) importado(s)' })).toBeVisible();
});

test('sino de notificações no cabeçalho do celular @mobile', async ({ page }) => {
  await loginAsDemo(page);
  await page.getByRole('button', { name: /^Notificações/ }).click();
  const panel = page.getByRole('dialog', { name: 'Notificações' });
  // 3 contas + fatura do cartão, além de avisos de orçamento da demo
  await expect(panel.getByTestId('notification-item').first()).toBeVisible();
  expect(await panel.getByTestId('notification-item').count()).toBeGreaterThanOrEqual(4);
  await expect(panel.getByText('Avisos', { exact: true })).toBeVisible();
  const box = await panel.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});
