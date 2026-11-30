import { expect, test } from './fixtures';

// Safari do iPhone fora da Tela de Início: user agent do iOS e sem PushManager (como no iOS real)
test.use({
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
});

test('no Safari do iPhone, explica como instalar para receber push', async ({ page, user: _user }) => {
  await page.addInitScript(() => {
    delete (window as unknown as { PushManager?: unknown }).PushManager;
  });
  await page.goto('/profile');

  const hint = page.getByTestId('ios-push-hint');
  await expect(hint).toContainText('No iPhone, as notificações push funcionam com o app instalado');
  await expect(hint).toContainText('Adicionar à Tela de Início');
  await expect(page.getByTestId('app-install')).toContainText('No iPhone/iPad: no Safari, toque em Compartilhar');
});
