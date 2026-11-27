import { expect, test } from './fixtures';

test.describe('Perfil', () => {
  test('atualiza o nome exibido', async ({ page, user: _user }) => {
    await page.goto('/profile');
    await page.getByLabel('Nome').fill('Carla Mendes');
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await expect(page.getByText('Perfil atualizado')).toBeVisible();
    await page.getByRole('link', { name: 'Dashboard' }).click();
    await expect(page.getByRole('heading', { name: 'Olá, Carla 👋' })).toBeVisible();
  });

  test('altera a senha e entra com a nova', async ({ page, user }) => {
    await page.goto('/profile');
    await page.getByLabel('Senha atual').fill(user.password);
    await page.getByLabel('Nova senha', { exact: true }).fill('novaSenha99');
    await page.getByLabel('Confirmar nova senha').fill('novaSenha99');
    await page.getByRole('button', { name: 'Alterar senha' }).click();
    await expect(page.getByText(/Senha alterada/)).toBeVisible();

    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByLabel('E-mail').fill(user.email);
    await page.getByLabel('Senha').fill('novaSenha99');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Olá, Ana/ })).toBeVisible();
  });

  test('exclui a conta permanentemente', async ({ page, user }) => {
    await page.goto('/profile');
    await page.getByRole('button', { name: 'Excluir minha conta' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Excluir' })).toBeDisabled();
    await dialog.getByLabel('Confirme sua senha').fill(user.password);
    await dialog.getByRole('button', { name: 'Excluir' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel('E-mail').fill(user.email);
    await page.getByLabel('Senha').fill(user.password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByText('E-mail ou senha incorretos')).toBeVisible();
  });
});
