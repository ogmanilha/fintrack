import { expect, money, test, type TestUser } from './fixtures';

/** Cartão que fecha dia 1 e vence dia 10: a última fatura fechada sempre vence entre 21 dias atrás e 9 dias à frente. */
async function cardWithClosedStatement(user: TestUser, amount = 45678) {
  const bank = await user.api.createAccount({ name: 'Banco', initialBalance: 1000000, type: 'CHECKING' });
  const card = await user.api.createAccount({ name: 'Nubank', type: 'CREDIT_CARD', closingDay: 1, dueDay: 10, creditLimit: 300000 });
  const { statements, openMonth } = await user.api.statements(card.id, '?past=1&future=0');
  const closed = statements.find((s) => s.month !== openMonth)!;
  await user.api.createTransaction({
    type: 'EXPENSE', description: 'Compra no cartão', amount, date: `${closed.closingDate}T12:00:00.000Z`,
    accountId: card.id, categoryId: await user.api.categoryId('Compras'),
  });
  return { bank, card, closed };
}

test.describe('Faturas de cartão de crédito', () => {
  test('configura o cartão pelo formulário', async ({ page, user: _user }) => {
    await page.goto('/accounts');
    await page.getByRole('button', { name: 'Nova conta' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nome').fill('Inter');
    await dialog.getByLabel('Tipo').selectOption('CREDIT_CARD');
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(dialog.getByText('Obrigatório para ver as faturas')).toHaveCount(2);

    await dialog.getByLabel('Fechamento (dia)').selectOption('5');
    await dialog.getByLabel('Vencimento (dia)').selectOption('12');
    await dialog.getByLabel('Limite').fill('250000');
    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Conta salva')).toBeVisible();

    const card = page.getByTestId('card-details');
    await expect(card).toContainText(/Fatura atual · fecha \d{2}\/\d{2}/);
    await expect(card).toContainText(money('R$ 0,00 de R$ 2.500,00 usados'));
    await card.getByRole('button', { name: 'Ver faturas' }).click();
    await expect(page.getByRole('heading', { name: 'Faturas · Inter' })).toBeVisible();
    await expect(page.getByText('Fecha todo dia 5 · vence todo dia 12')).toBeVisible();
    await expect(page.getByTestId('statement-summary')).toContainText('Aberta');
    await expect(page.getByRole('button', { name: 'Pagar fatura' })).toBeDisabled();
  });

  test('cartão sem ciclo pede configuração', async ({ page, user }) => {
    await user.api.createAccount({ name: 'Cartão antigo', type: 'CREDIT_CARD' });
    await page.goto('/accounts');
    await expect(page.getByRole('button', { name: 'Configurar fechamento e vencimento para ver as faturas' })).toBeVisible();
  });

  test('mostra a fatura fechada e registra o pagamento', async ({ page, user }) => {
    const { closed } = await cardWithClosedStatement(user);

    await page.goto('/accounts');
    const details = page.getByTestId('card-details');
    await expect(details).toContainText(money('R$ 456,78'));
    await expect(details).toContainText(/Fatura de .+: R\$\s456,78 · (vence|venceu)/);
    await details.getByRole('button', { name: 'Ver faturas' }).click();

    await expect(page).toHaveURL(/\/faturas/);
    const summary = page.getByTestId('statement-summary');
    await expect(summary).toContainText(/Fechada|Vencida/);
    await expect(summary).toContainText(money('R$ 456,78'));
    await expect(page.getByRole('tab', { selected: true })).toContainText(money('R$ 456,78'));
    await expect(page.getByTestId('statement-transactions')).toContainText('Compra no cartão');

    await summary.getByRole('button', { name: 'Pagar fatura' }).click();
    const dialog = page.getByRole('dialog', { name: 'Pagar fatura' });
    await expect(dialog.getByLabel('Pagar com a conta').locator('option:checked')).toContainText('Banco');
    await expect(dialog.getByLabel('Valor')).toHaveValue('456,78');
    await expect(dialog.getByLabel('Data')).toHaveAttribute('min', /\d{4}-\d{2}-\d{2}/);
    await dialog.getByRole('button', { name: 'Confirmar pagamento' }).click();

    await expect(page.getByText('Pagamento da fatura registrado')).toBeVisible();
    await expect(summary).toContainText('Paga');
    await expect(summary).toContainText('Pagamentos');
    await expect(summary.getByRole('button', { name: 'Pagar fatura' })).toBeDisabled();

    await page.goto('/accounts');
    await expect(page.locator('.card', { hasText: 'Conta corrente' })).toContainText(money('R$ 9.543,22'));
    await expect(page.getByTestId('card-details')).not.toContainText(`Fatura de`);
    expect(closed.month).toMatch(/^\d{4}-\d{2}$/);
  });

  test('pagamento parcial mantém valor restante', async ({ page, user }) => {
    await cardWithClosedStatement(user, 100000);
    await page.goto('/accounts');
    await page.getByTestId('card-details').getByRole('button', { name: 'Ver faturas' }).click();
    await page.getByTestId('statement-summary').getByRole('button', { name: 'Pagar fatura' }).click();
    const dialog = page.getByRole('dialog', { name: 'Pagar fatura' });
    await dialog.getByLabel('Valor').fill('40000');
    await expect(dialog.getByText('Pagamento parcial')).toBeVisible();
    await dialog.getByRole('button', { name: 'Confirmar pagamento' }).click();
    const summary = page.getByTestId('statement-summary');
    await expect(summary).toContainText(money('R$ 400,00'));
    await expect(summary).toContainText(money('R$ 600,00'));
    await expect(summary.getByRole('button', { name: 'Pagar fatura' })).toBeEnabled();
  });

  test('alerta de fatura no sino leva direto ao pagamento', async ({ page, user }) => {
    await cardWithClosedStatement(user);
    await user.api.updateMe({ notifyDaysBefore: 30 });

    await page.goto('/');
    await page.getByRole('button', { name: /^Notificações/ }).click();
    const item = page.getByRole('dialog', { name: 'Notificações' }).getByTestId('notification-item').filter({ hasText: 'Fatura Nubank' });
    await expect(item).toContainText(money('R$ 456,78'));
    await item.getByRole('button', { name: 'Pagar fatura' }).click();

    const dialog = page.getByRole('dialog', { name: 'Pagar fatura' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Confirmar pagamento' }).click();
    await expect(page.getByTestId('statement-summary')).toContainText('Paga');
    await expect(page).not.toHaveURL(/pagar=1/);

    await page.getByRole('button', { name: /^Notificações/ }).click();
    await expect(page.getByRole('dialog', { name: 'Notificações' }).getByText('Fatura Nubank')).toHaveCount(0);
  });
});
