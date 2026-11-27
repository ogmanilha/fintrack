import fs from 'node:fs/promises';
import { expect, money, test, todayIso, type TestUser } from './fixtures';
import type { Page } from '@playwright/test';

async function seed(user: TestUser) {
  const accountId = await user.api.walletId();
  const date = todayIso();
  await user.api.createTransaction({
    type: 'INCOME', description: 'Salário de teste', amount: 500000, date, accountId,
    categoryId: await user.api.categoryId('Salário'),
  });
  await user.api.createTransaction({
    type: 'EXPENSE', description: 'Mercado do bairro', amount: 12345, date, accountId,
    categoryId: await user.api.categoryId('Alimentação'),
  });
}

const rows = (page: Page) => page.locator('table tbody tr');

test.describe('Lançamentos', () => {
  test('cria uma despesa pelo dashboard e atualiza os indicadores', async ({ page, user: _user }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Novo lançamento' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Novo lançamento' })).toBeVisible();
    await dialog.getByLabel('Valor').fill('5000');
    await expect(dialog.getByLabel('Valor')).toHaveValue('50,00');
    await dialog.getByLabel('Descrição').fill('Pizza');
    await dialog.getByLabel('Categoria').selectOption({ label: 'Alimentação' });
    await dialog.getByRole('button', { name: 'Salvar' }).click();

    await expect(page.getByText('Lançamento salvo')).toBeVisible();
    await expect(dialog).toBeHidden();

    const expenseCard = page.locator('.card', { hasText: 'Despesas do mês' });
    await expect(expenseCard).toContainText(money('R$ 50,00'));
    await expect(page.locator('section', { hasText: 'Últimos lançamentos' })).toContainText('Pizza');
  });

  test('valida campos obrigatórios do formulário', async ({ page, user: _user }) => {
    await page.goto('/transactions');
    await page.getByRole('button', { name: 'Novo', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(dialog.getByText('Informe um valor maior que zero')).toBeVisible();
    await expect(dialog.getByText('Informe a descrição')).toBeVisible();
    await expect(dialog.getByText('Selecione a categoria')).toBeVisible();
  });

  test('parcela uma compra e exclui a série inteira', async ({ page, user: _user }) => {
    await page.goto('/transactions?month=all');
    await page.getByRole('button', { name: 'Novo', exact: true }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Valor').fill('90000');
    await dialog.getByLabel('Descrição').fill('Notebook');
    await dialog.getByLabel('Categoria').selectOption({ label: 'Compras' });
    await dialog.getByLabel('Repetição').selectOption('INSTALLMENTS');
    await dialog.getByLabel('Quantidade de meses').fill('3');
    await expect(dialog.getByText(/3x de aproximadamente/)).toContainText(money('R$ 300,00'));
    await dialog.getByRole('button', { name: 'Salvar' }).click();

    await expect(page.getByText('3 lançamentos criados')).toBeVisible();
    await expect(rows(page)).toHaveCount(3);
    for (const n of [1, 2, 3]) await expect(rows(page).filter({ hasText: `Notebook (${n}/3)` })).toHaveCount(1);
    await expect(rows(page).filter({ hasText: 'Pendente' })).toHaveCount(2);

    const first = rows(page).filter({ hasText: 'Notebook (1/3)' });
    await first.hover();
    await first.getByRole('button', { name: 'Excluir' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Toda a série' }).click();

    await expect(page.getByText('3 lançamentos excluídos')).toBeVisible();
    await expect(page.getByText('Nenhum lançamento encontrado')).toBeVisible();
  });

  test('filtra por busca e tipo, mantendo os filtros na URL', async ({ page, user }) => {
    await seed(user);
    await page.goto('/transactions');
    await expect(rows(page)).toHaveCount(2);

    await page.getByLabel('Buscar').fill('mercado');
    await expect(rows(page)).toHaveCount(1);
    await expect(page).toHaveURL(/search=mercado/);

    await page.reload();
    await expect(page.getByLabel('Buscar')).toHaveValue('mercado');
    await expect(rows(page)).toHaveCount(1);

    await page.getByRole('button', { name: 'Limpar filtros' }).click();
    await expect(rows(page)).toHaveCount(2);

    await page.getByLabel('Tipo').selectOption('INCOME');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Salário de teste');
    await expect(page.locator('.card', { hasText: /^Receitas/ })).toContainText(money('R$ 5.000,00'));
  });

  test('edita, alterna situação e ordena', async ({ page, user }) => {
    await seed(user);
    await page.goto('/transactions');

    const row = rows(page).filter({ hasText: 'Mercado do bairro' });
    await row.getByRole('button', { name: 'Efetivado' }).click();
    await expect(row.getByRole('button', { name: 'Pendente' })).toBeVisible();

    await row.hover();
    await row.getByRole('button', { name: 'Editar' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Descrição')).toHaveValue('Mercado do bairro');
    await dialog.getByLabel('Descrição').fill('Hortifruti');
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(rows(page).filter({ hasText: 'Hortifruti' })).toHaveCount(1);

    await page.getByRole('button', { name: 'Valor' }).click(); // desc
    await expect(rows(page).first()).toContainText('Salário de teste');
    await page.getByRole('button', { name: 'Valor' }).click(); // asc
    await expect(rows(page).first()).toContainText('Hortifruti');
    await expect(page).toHaveURL(/sort=amount&order=asc/);
  });

  test('exporta CSV com os lançamentos filtrados', async ({ page, user }) => {
    await seed(user);
    await page.goto('/transactions');
    await expect(rows(page)).toHaveCount(2);

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar CSV' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^lancamentos-\d{4}-\d{2}\.csv$/);

    const content = await fs.readFile(await file.path(), 'utf8');
    expect(content).toContain('Data;Descrição;Tipo;Categoria;Conta');
    expect(content).toContain('Mercado do bairro;Despesa;Alimentação;Carteira;;-123,45');
    expect(content).toContain('Salário de teste;Receita;Salário;Carteira;;5000,00');
  });
});
