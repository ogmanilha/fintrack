import fs from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, money, test, type TestUser } from './fixtures';

async function seed(user: TestUser) {
  const accountId = await user.api.walletId();
  const add = async (type: string, category: string, amount: number, date: string, description = category) =>
    user.api.createTransaction({ type, description, amount, date: `${date}T12:00:00.000Z`, accountId, categoryId: await user.api.categoryId(category) });
  await add('INCOME', 'Salário', 400000, '2024-03-05');
  await add('EXPENSE', 'Alimentação', 100000, '2024-03-10');
  await add('INCOME', 'Salário', 500000, '2025-01-05');
  await add('INCOME', 'Salário', 500000, '2025-02-05');
  await add('EXPENSE', 'Alimentação', 60000, '2025-01-10', 'Mercado');
  await add('EXPENSE', 'Alimentação', 90000, '2025-02-10', 'Mercado');
  await add('EXPENSE', 'Moradia', 200000, '2025-02-15', 'Aluguel');
}

async function goToYear(page: Page, year: number) {
  const label = page.getByTestId('year-label').first();
  const current = Number(await label.innerText());
  for (let i = 0; i < current - year; i++) await page.getByRole('button', { name: 'Ano anterior' }).first().click();
  await expect(label).toHaveText(String(year));
}

test.describe('Relatórios', () => {
  test('relatório anual com comparação, categorias e exportação', async ({ page, user }) => {
    await seed(user);
    await page.goto('/');
    await page.getByRole('link', { name: 'Relatórios' }).click();
    await goToYear(page, 2025);

    const kpi = (label: string) => page.locator('.card', { hasText: label });
    await expect(kpi('Receitas no ano')).toContainText(money('R$ 10.000,00'));
    await expect(kpi('Receitas no ano')).toContainText('150% vs. 2024');
    await expect(kpi('Despesas no ano')).toContainText(money('R$ 3.500,00'));
    await expect(kpi('Taxa de poupança')).toContainText('65%');
    await expect(kpi('Taxa de poupança')).toContainText('10 p.p. vs. 2024');

    await expect(page.getByTestId('highlight').filter({ hasText: 'Melhor mês' })).toContainText('Janeiro de 2025');
    await expect(page.getByTestId('highlight').filter({ hasText: 'Maior categoria' })).toContainText('Moradia');

    const table = page.getByTestId('category-table');
    const food = table.locator('tbody tr', { hasText: 'Alimentação' });
    await expect(food.locator('td').nth(1)).toHaveText('600');
    await expect(food.locator('td').nth(2)).toHaveText('900');
    await expect(food).toContainText('1.500');
    await expect(food).toContainText('50%');
    await expect(table.locator('tfoot')).toContainText('3.500');

    await page.getByRole('tab', { name: 'Receitas' }).click();
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(table.locator('tbody tr')).toContainText('Salário');

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar CSV' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('relatorio-2025.csv');
    const csv = await fs.readFile(await file.path(), 'utf8');
    expect(csv).toContain('Despesa;Alimentação;600,00;900,00;0,00');
    expect(csv).toContain('Total de receitas;5000,00;5000,00');
  });

  test('ano sem lançamentos mostra estado vazio', async ({ page, user: _user }) => {
    await page.goto('/reports');
    await expect(page.getByText(/Sem lançamentos em \d{4}/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Exportar CSV' })).toBeDisabled();
  });

  test('compara anos e meses por categoria', async ({ page, user }) => {
    await seed(user);
    await page.goto('/reports?tab=comparar');
    await page.getByRole('tab', { name: 'Anos' }).click();

    // Base 2024 → comparar com 2025
    const pickers = page.getByTestId('year-label');
    const thisYear = Number(await pickers.nth(1).innerText());
    for (let i = 0; i < thisYear - 2025; i++) {
      await page.getByRole('button', { name: 'Ano anterior' }).nth(0).click();
      await page.getByRole('button', { name: 'Ano anterior' }).nth(1).click();
    }
    await expect(pickers.nth(0)).toHaveText('2024');
    await expect(pickers.nth(1)).toHaveText('2025');

    await expect(page.getByTestId('compare-income')).toContainText('150%');
    const moradia = page.getByTestId('compare-row').filter({ hasText: 'Moradia' });
    await expect(moradia).toContainText(money('+R$ 2.000,00'));
    const food = page.getByTestId('compare-row').filter({ hasText: 'Alimentação' });
    await expect(food).toContainText(money('+R$ 500,00'));

    // Meses: jan/2025 → fev/2025
    await page.getByRole('tab', { name: 'Meses' }).click();
    const monthLabels = page.locator('span.min-w-36');
    for (const [i, target] of [[0, 'Janeiro de 2025'], [1, 'Fevereiro de 2025']] as const) {
      for (let guard = 0; guard < 40 && (await monthLabels.nth(i).innerText()) !== target; guard++) {
        await page.getByRole('button', { name: 'Mês anterior' }).nth(i).click();
      }
      await expect(monthLabels.nth(i)).toHaveText(target);
    }
    await expect(page.getByTestId('compare-expense')).toContainText('383,3%');
    await expect(page.getByTestId('compare-row').first()).toContainText('Moradia');
  });
});
