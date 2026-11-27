import { dayIso, expect, money, test, type TestUser } from './fixtures';

async function setup(user: TestUser) {
  const bank = await user.api.createAccount({ name: 'Banco', initialBalance: 100000 });
  const add = async (type: string, description: string, amount: number, offset: number, category: string) =>
    user.api.createTransaction({
      type, description, amount, paid: false, date: dayIso(offset), accountId: bank.id, categoryId: await user.api.categoryId(category),
    });
  await add('EXPENSE', 'Aluguel', 150000, 1, 'Moradia');
  await add('INCOME', 'Salário', 80000, 5, 'Salário');
  await add('EXPENSE', 'Conta atrasada', 5000, -3, 'Moradia');
  return bank;
}

const ddmm = (offset: number) => {
  const d = dayIso(offset);
  return `${d.slice(8, 10)}/${d.slice(5, 7)}`;
};

test.describe('Previsão de saldo', () => {
  test('avisa saldo negativo, mostra indicadores e eventos', async ({ page, user }) => {
    await setup(user);
    await page.goto('/');
    const widget = page.getByTestId('forecast-widget');
    await expect(widget).toContainText(`Fica negativo em ${ddmm(1)}`);
    await widget.getByRole('link', { name: 'Ver previsão completa' }).click();

    await expect(page.getByRole('heading', { name: 'Previsão de saldo' })).toBeVisible();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText(`negativo em ${ddmm(1)}`);
    await expect(alert).toContainText(money('-R$ 550,00'));

    const kpis = page.getByTestId('forecast-kpis');
    await expect(kpis.locator('.card', { hasText: 'Saldo atual' })).toContainText(money('R$ 1.000,00'));
    await expect(kpis.locator('.card', { hasText: 'Menor saldo' })).toContainText(money('−R$ 550,00'));
    await expect(kpis.locator('.card', { hasText: 'Saldo em' })).toContainText(money('R$ 250,00'));

    const events = page.getByTestId('forecast-events');
    const todayGroup = events.locator('li').filter({ hasText: 'Hoje' }).first();
    await expect(todayGroup).toContainText('Conta atrasada');
    await expect(todayGroup).toContainText(`atrasada desde ${ddmm(-3)}`);
    await expect(events.locator('li').filter({ hasText: 'Amanhã' }).first()).toContainText('Aluguel');
    await expect(page.getByTestId('forecast-chart').locator('.recharts-area')).toBeVisible();

    await events.getByRole('link', { name: /Aluguel/ }).click();
    await expect(page).toHaveURL(/\/transactions\?.*search=Aluguel/);
    await expect(page.locator('table tbody tr')).toHaveCount(1);
  });

  test('muda horizonte e modo com média, mantendo na URL', async ({ page, user }) => {
    const bank = await setup(user);
    // Histórico avulso: R$ 900 de receita em ~90 dias = R$ 10/dia
    await user.api.createTransaction({
      type: 'INCOME', description: 'Freela antigo', amount: 90000, paid: true, date: dayIso(-30), accountId: bank.id,
      categoryId: await user.api.categoryId('Freelance'),
    });

    await page.goto('/forecast');
    await page.getByRole('tab', { name: '30 dias' }).click();
    await expect(page).toHaveURL(/dias=30/);
    await expect(page.getByTestId('forecast-kpis')).toContainText(`Saldo em ${ddmm(30)}`);
    await expect(page.getByTestId('forecast-averages')).toHaveCount(0);

    await page.getByRole('tab', { name: 'Com média dos últimos 3 meses' }).click();
    await expect(page).toHaveURL(/modo=media/);
    await expect(page.getByTestId('forecast-averages')).toContainText(money('+R$ 10,00'));
    // Saldo inicial R$ 1.900 − 50 + (−1.500 + 800) + 30 dias × R$ 10
    await expect(page.getByTestId('forecast-kpis').locator('.card', { hasText: 'Saldo em' })).toContainText(money('R$ 1.450,00'));

    await page.reload();
    await expect(page.getByRole('tab', { name: 'Com média dos últimos 3 meses' })).toHaveAttribute('aria-selected', 'true');
  });

  test('sem nada agendado mostra saldo estável', async ({ page, user: _user }) => {
    await page.goto('/forecast');
    await expect(page.getByText('Seu saldo previsto fica positivo nos próximos 60 dias.')).toBeVisible();
    await expect(page.getByText('Nada agendado no período')).toBeVisible();
  });
});
