import { expect, money, test } from './fixtures';

test.describe('Contas', () => {
  test('cria conta, transfere entre contas e atualiza saldos', async ({ page, user: _user }) => {
    await page.goto('/accounts');
    await page.getByRole('button', { name: 'Nova conta' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nome').fill('Nubank');
    await dialog.getByLabel('Tipo').selectOption('CHECKING');
    await dialog.getByLabel('Saldo inicial').fill('100000');
    await dialog.getByRole('button', { name: 'Cor #8b5cf6' }).click();
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Conta salva')).toBeVisible();

    const nubank = page.locator('.card', { hasText: 'Nubank' });
    await expect(nubank).toContainText(money('R$ 1.000,00'));
    await expect(page.locator('.card', { hasText: 'Patrimônio total' })).toContainText(money('R$ 1.000,00'));

    // Transferência pelo formulário de lançamento
    await page.goto('/transactions');
    await page.getByRole('button', { name: 'Novo', exact: true }).click();
    const tx = page.getByRole('dialog');
    await tx.getByRole('button', { name: 'Transferência' }).click();
    await tx.getByLabel('Valor').fill('25000');
    await tx.getByLabel('Descrição').fill('Saque');
    await tx.getByLabel('Conta de origem').selectOption({ label: 'Nubank' });
    await tx.getByLabel('Conta de destino').selectOption({ label: 'Carteira' });
    await tx.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Lançamento salvo')).toBeVisible();
    await expect(page.getByText('Nubank → Carteira')).toBeVisible();

    await page.goto('/accounts');
    await expect(page.locator('.card', { hasText: 'Nubank' })).toContainText(money('R$ 750,00'));
    await expect(page.locator('.card', { hasText: 'Carteira' })).toContainText(money('R$ 250,00'));
    // Transferência não altera o patrimônio
    await expect(page.locator('.card', { hasText: 'Patrimônio total' })).toContainText(money('R$ 1.000,00'));
  });

  test('impede transferência para a mesma conta', async ({ page, user: _user }) => {
    await page.goto('/transactions');
    await page.getByRole('button', { name: 'Novo', exact: true }).click();
    const tx = page.getByRole('dialog');
    await tx.getByRole('button', { name: 'Transferência' }).click();
    await tx.getByLabel('Valor').fill('1000');
    await tx.getByLabel('Descrição').fill('Erro');
    await tx.getByLabel('Conta de destino').selectOption({ label: 'Carteira' });
    await tx.getByRole('button', { name: 'Salvar' }).click();
    await expect(tx.getByText('Destino deve ser diferente da origem')).toBeVisible();
  });

  test('arquiva e restaura uma conta', async ({ page, user }) => {
    await user.api.createAccount({ name: 'Conta antiga' });
    await page.goto('/accounts');
    const card = page.locator('.card', { hasText: 'Conta antiga' });
    await card.hover();
    await card.getByRole('button', { name: 'Arquivar' }).click();
    await expect(card).toBeHidden();

    await page.getByLabel('Mostrar arquivadas').check();
    await expect(card).toContainText('arquivada');
    await card.hover();
    await card.getByRole('button', { name: 'Desarquivar' }).click();
    await expect(card).not.toContainText('arquivada');
  });

  test('exclui conta após confirmação', async ({ page, user }) => {
    await user.api.createAccount({ name: 'Temporária' });
    await page.goto('/accounts');
    const card = page.locator('.card', { hasText: 'Temporária' });
    await card.hover();
    await card.getByRole('button', { name: 'Excluir' }).click();
    await expect(page.getByRole('dialog')).toContainText('prefira arquivar');
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
    await expect(page.getByText('Conta excluída')).toBeVisible();
    await expect(card).toBeHidden();
  });
});

test.describe('Categorias', () => {
  test('cria categoria com ícone e a usa em um lançamento', async ({ page, user: _user }) => {
    await page.goto('/categories');
    await page.getByRole('button', { name: 'Nova categoria' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nome').fill('Pets');
    await dialog.getByRole('button', { name: 'paw-print' }).click();
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.locator('.card', { hasText: 'Pets' })).toContainText('0 lançamento(s)');

    await page.goto('/transactions');
    await page.getByRole('button', { name: 'Novo', exact: true }).click();
    const tx = page.getByRole('dialog');
    await tx.getByLabel('Valor').fill('8990');
    await tx.getByLabel('Descrição').fill('Ração');
    await tx.getByLabel('Categoria').selectOption({ label: 'Pets' });
    await tx.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Lançamento salvo')).toBeVisible();

    await page.goto('/categories');
    await expect(page.locator('.card', { hasText: 'Pets' })).toContainText('1 lançamento(s)');
  });

  test('separa categorias de receita e despesa', async ({ page, user: _user }) => {
    await page.goto('/categories');
    await expect(page.getByText('Moradia')).toBeVisible();
    await page.getByRole('tab', { name: 'Receitas' }).click();
    await expect(page.getByText('Freelance')).toBeVisible();
    await expect(page.getByText('Moradia')).toBeHidden();
  });
});
