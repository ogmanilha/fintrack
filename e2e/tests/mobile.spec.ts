import { expect, loginAsDemo, test } from './fixtures';

test.describe('Mobile @mobile', () => {
  test('layout sem rolagem horizontal em todas as páginas', async ({ page }) => {
    await loginAsDemo(page);
    for (const path of ['/', '/transactions', '/accounts', '/categories', '/budgets', '/goals', '/profile']) {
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
