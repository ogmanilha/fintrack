import { expect, test } from './fixtures';

test.describe('Autenticação', () => {
  test('redireciona para o login quando não autenticado', async ({ page }) => {
    await page.goto('/transactions');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Bem-vindo de volta' })).toBeVisible();
  });

  test('cadastro cria a conta e abre o dashboard', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Nome').fill('Beatriz Lima');
    await page.getByLabel('E-mail').fill(`bia-${Date.now()}@test.dev`);
    await page.getByLabel('Senha', { exact: true }).fill('segura123');
    await page.getByLabel('Confirmar senha').fill('segura123');
    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page.getByRole('heading', { name: 'Olá, Beatriz 👋' })).toBeVisible();
    await expect(page.getByText('Conta criada!')).toBeVisible();

    // Categorias padrão foram criadas
    await page.getByRole('link', { name: 'Categorias' }).click();
    await expect(page.getByText('Alimentação')).toBeVisible();
  });

  test('valida o formulário de cadastro no cliente', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Senha', { exact: true }).fill('abc');
    await page.getByLabel('Confirmar senha').fill('xyz');
    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page.getByText('Nome muito curto')).toBeVisible();
    await expect(page.getByText('E-mail inválido')).toBeVisible();
    await expect(page.getByText('Mínimo de 8 caracteres')).toBeVisible();
    await expect(page.getByText('As senhas não conferem')).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);
  });

  test('mostra erro com senha incorreta', async ({ page, user }) => {
    await page.context().clearCookies();
    await page.goto('/login');
    await page.getByLabel('E-mail').fill(user.email);
    await page.getByLabel('Senha').fill('senhaErrada1');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByText('E-mail ou senha incorretos')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('login pelo formulário, sessão persiste no reload e logout encerra', async ({ page, user }) => {
    await page.context().clearCookies();
    await page.goto('/login');
    await page.getByLabel('E-mail').fill(user.email);
    await page.getByLabel('Senha').fill(user.password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Olá, Ana 👋' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Olá, Ana 👋' })).toBeVisible();

    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('usuário logado não acessa páginas de visitante', async ({ page, user: _user }) => {
    await page.goto('/login');
    await expect(page).toHaveURL(/\/$/);
  });

  test('rota inexistente mostra página 404', async ({ page }) => {
    await page.goto('/nao-existe');
    await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  });
});
