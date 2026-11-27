import { expect, test, todayIso, type TestUser } from './fixtures';

async function expense(user: TestUser, description: string, category: string) {
  await user.api.createTransaction({
    type: 'EXPENSE', description, amount: 2500, date: todayIso(),
    accountId: await user.api.walletId(), categoryId: await user.api.categoryId(category),
  });
}

test.describe('Regras de categorização', () => {
  test('cria regra com simulação e recategoriza lançamentos existentes', async ({ page, user }) => {
    await expense(user, 'UBER *TRIP 111', 'Outras despesas');
    await expense(user, 'Uber Trip 222', 'Outras despesas');
    await expense(user, 'Padaria', 'Alimentação');

    await page.goto('/categories');
    await page.getByRole('tab', { name: 'Regras' }).click();
    await expect(page).toHaveURL(/tab=regras/);
    await expect(page.getByText('Nenhuma regra ainda')).toBeVisible();

    await page.getByRole('button', { name: 'Nova regra' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Texto').fill('uber');
    await dialog.getByLabel('Usar a categoria').selectOption({ label: 'Transporte' });
    await expect(dialog.getByTestId('rule-preview')).toContainText('Corresponde a 2 lançamento(s) existente(s), 2 em outra categoria');
    await expect(dialog.getByTestId('rule-preview')).toContainText('UBER *TRIP 111');
    await dialog.getByRole('button', { name: 'Salvar regra' }).click();
    await expect(page.getByText('Regra salva · 2 lançamento(s) recategorizado(s)')).toBeVisible();

    const item = page.getByTestId('rule-item');
    await expect(item).toContainText('Descrição contém');
    await expect(item).toContainText('Transporte');
    await expect(item).toContainText('2 lançamento(s)');
    await expect(item.getByRole('button', { name: /Aplicar/ })).toHaveCount(0);

    await page.goto('/transactions?search=uber');
    await expect(page.locator('table tbody tr')).toHaveCount(2);
    for (const row of await page.locator('table tbody tr').all()) await expect(row).toContainText('Transporte');
  });

  test('aplica depois a lançamentos pendentes de categorização e edita a regra', async ({ page, user }) => {
    await expense(user, 'Netflix.com', 'Outras despesas');
    await page.goto('/categories?tab=regras');
    await page.getByRole('button', { name: 'Nova regra' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Se a descrição').selectOption('STARTS_WITH');
    await dialog.getByLabel('Texto').fill('Netflix');
    await dialog.getByLabel('Usar a categoria').selectOption({ label: 'Assinaturas' });
    await dialog.getByLabel('Recategorizar também os lançamentos existentes').uncheck();
    await dialog.getByRole('button', { name: 'Salvar regra' }).click();

    const item = page.getByTestId('rule-item');
    await expect(item).toContainText('começa com');
    await expect(item).toContainText('1 em outra categoria');
    await item.getByRole('button', { name: 'Aplicar (1)' }).click();
    await expect(page.getByText('1 lançamento(s) recategorizado(s)')).toBeVisible();
    await expect(item).not.toContainText('em outra categoria');

    await item.getByRole('button', { name: 'Editar regra Netflix' }).click();
    await page.getByRole('dialog').getByLabel('Texto').fill('netflix com');
    await page.getByRole('dialog').getByLabel('Se a descrição').selectOption('EQUALS');
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar regra' }).click();
    await expect(item).toContainText('é igual a');

    await item.getByRole('button', { name: 'Excluir regra netflix com' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
    await expect(page.getByText('Nenhuma regra ainda')).toBeVisible();
  });

  test('sugere a categoria ao digitar um lançamento', async ({ page, user }) => {
    await user.api.createRule({ pattern: 'smart fit', categoryId: await user.api.categoryId('Saúde') });
    await page.goto('/transactions');
    await page.getByRole('button', { name: 'Novo', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Descrição').fill('Academia Smart Fit');
    await dialog.getByLabel('Descrição').press('Tab');
    await expect(dialog.getByLabel('Categoria').locator('option:checked')).toHaveText('Saúde');
    await expect(dialog.getByText('✨ Sugerida pela sua regra')).toBeVisible();

    // Escolher outra categoria remove a dica; sugestão não sobrescreve escolha do usuário
    await dialog.getByLabel('Categoria').selectOption({ label: 'Lazer' });
    await expect(dialog.getByText('✨ Sugerida pela sua regra')).toBeHidden();
    await dialog.getByLabel('Descrição').fill('Smart Fit mensalidade');
    await dialog.getByLabel('Descrição').press('Tab');
    await expect(dialog.getByLabel('Categoria').locator('option:checked')).toHaveText('Lazer');
  });

  test('cria regra pela prévia da importação e aplica nas linhas parecidas', async ({ page, user: _user }) => {
    await page.goto('/import');
    await page.getByLabel('Arquivo do extrato').setInputFiles({
      name: 'extrato.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Data;Descrição;Valor\n01/11/2026;PET SHOP AMIGO 01;-80,00\n15/11/2026;PET SHOP AMIGO 02;-35,00\n20/11/2026;Padaria;-10,00\n'),
    });
    const rows = page.getByTestId('import-row');
    await expect(rows).toHaveCount(3);

    await rows.first().getByRole('button', { name: 'Criar regra a partir de PET SHOP AMIGO 01' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Texto')).toHaveValue('pet shop');
    await dialog.getByLabel('Usar a categoria').selectOption({ label: 'Compras' });
    await dialog.getByRole('button', { name: 'Salvar regra' }).click();

    await expect(page.getByText('Regra aplicada a 2 linha(s) desta importação')).toBeVisible();
    for (const i of [0, 1]) await expect(rows.nth(i).getByRole('combobox').locator('option:checked')).toHaveText('Compras');
    await expect(rows.nth(2).getByRole('combobox').locator('option:checked')).toHaveText('Alimentação');

    // Nova importação já usa a regra
    await page.getByRole('button', { name: 'Outro arquivo' }).click();
    await page.getByLabel('Arquivo do extrato').setInputFiles({
      name: 'outro.csv', mimeType: 'text/csv', buffer: Buffer.from('Data;Descrição;Valor\n02/12/2026;PET SHOP AMIGO 09;-50,00\n'),
    });
    await expect(page.getByTestId('import-row').first().getByRole('combobox').locator('option:checked')).toHaveText('Compras');
  });
});
