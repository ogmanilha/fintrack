import { currentMonth, expect, money, previousMonth, test, todayIso } from './fixtures';

test.describe('Orçamentos', () => {
  test('cria orçamento e acompanha o gasto da categoria', async ({ page, user }) => {
    await user.api.createTransaction({
      type: 'EXPENSE', description: 'Feira', amount: 5000, date: todayIso(),
      accountId: await user.api.walletId(), categoryId: await user.api.categoryId('Alimentação'),
    });

    await page.goto('/budgets');
    await expect(page.getByText('Nenhum orçamento neste mês')).toBeVisible();
    await page.getByRole('button', { name: 'Novo', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Categoria').selectOption({ label: 'Alimentação' });
    await dialog.getByLabel('Limite mensal').fill('20000');
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Orçamento salvo')).toBeVisible();

    const card = page.locator('.card', { hasText: 'Limite de' });
    await expect(card).toContainText('(25%)');
    await expect(card).toContainText(money('R$ 150,00 restantes'));
    await expect(card.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
  });

  test('alerta quando o limite é estourado', async ({ page, user }) => {
    const categoryId = await user.api.categoryId('Lazer');
    await user.api.createBudget({ categoryId, month: currentMonth(), amount: 10000 });
    await user.api.createTransaction({
      type: 'EXPENSE', description: 'Show', amount: 15000, date: todayIso(),
      accountId: await user.api.walletId(), categoryId,
    });

    await page.goto('/budgets');
    await expect(page.getByText('1 categoria(s) estouraram o limite: Lazer')).toBeVisible();
    await expect(page.locator('.card', { hasText: 'Limite de' })).toContainText(money('R$ 50,00 acima'));
  });

  test('copia os orçamentos do mês anterior', async ({ page, user }) => {
    await user.api.createBudget({ categoryId: await user.api.categoryId('Transporte'), month: previousMonth(), amount: 30000 });
    await page.goto('/budgets');
    await page.getByRole('button', { name: 'Copiar mês anterior' }).click();
    await expect(page.getByText('1 orçamento(s) copiado(s)')).toBeVisible();
    await expect(page.getByText('Transporte')).toBeVisible();
  });
});

test.describe('Metas', () => {
  test('cria meta, guarda e resgata dinheiro', async ({ page, user: _user }) => {
    await page.goto('/goals');
    await page.getByRole('button', { name: 'Nova meta' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nome').fill('Viagem');
    await dialog.getByLabel('Valor alvo').fill('100000');
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Meta salva')).toBeVisible();

    // O modal também usa .card; o card da meta é o que tem o botão "Guardar"
    const card = page.locator('.card', { hasText: 'Viagem' }).filter({ has: page.getByRole('button', { name: 'Guardar' }) });
    await expect(card.getByRole('button', { name: 'Resgatar' })).toBeDisabled();

    await card.getByRole('button', { name: 'Guardar' }).click();
    await page.getByRole('dialog').getByLabel('Valor').fill('25000');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click();
    await expect(card).toContainText('25%');
    await expect(card).toContainText(money('R$ 250,00'));

    // Resgate maior que o guardado é rejeitado pela API
    await card.getByRole('button', { name: 'Resgatar' }).click();
    await page.getByRole('dialog').getByLabel('Valor').fill('30000');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByText('O resgate é maior que o valor guardado')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();

    await card.getByRole('button', { name: 'Guardar' }).click();
    await page.getByRole('dialog').getByLabel('Valor').fill('75000');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByText('🎉 Meta concluída!')).toBeVisible();
    await expect(card).toContainText('Meta alcançada!');
  });
});
