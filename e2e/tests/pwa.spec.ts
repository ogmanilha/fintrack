import { expect, registerUser, test, waitForServiceWorker } from './fixtures';

test.describe('PWA', () => {
  test('publica manifest e ícones instaláveis', async ({ page, request }) => {
    await page.goto('/login');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    const manifest = await (await request.get(href!)).json();
    expect(manifest).toMatchObject({ short_name: 'FinTrack', display: 'standalone', start_url: '/', lang: 'pt-BR' });
    expect(manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`)).toEqual([
      '192x192:any',
      '512x512:any',
      '512x512:maskable',
    ]);
    for (const icon of manifest.icons) {
      const res = await request.get(icon.src);
      expect(res.headers()['content-type']).toBe('image/png');
    }
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#4f46e5');
  });

  test('abre offline a partir do cache e retoma quando a rede volta', async ({ page, context }) => {
    await page.goto('/login');
    await waitForServiceWorker(page);

    await context.setOffline(true);
    await page.reload();
    // O app abre do cache e explica que precisa de conexão (em vez de um login que não funcionaria)
    await expect(page.getByRole('heading', { name: 'Sem conexão' })).toBeVisible();
    await expect(page).toHaveTitle('FinTrack');

    // Quando a rede volta, segue sozinho
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByRole('heading', { name: 'Bem-vindo de volta' })).toBeVisible();
  });

  test('avisa quando a conexão cai', async ({ page, context }) => {
    await registerUser(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Olá/ })).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByRole('status').filter({ hasText: 'Você está offline' })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText('Você está offline')).toBeHidden();
  });

  test('oferece instalar o app quando o navegador permite', async ({ page }) => {
    await registerUser(page);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Instalar app' })).toHaveCount(0);

    await page.evaluate(() => {
      const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: async () => {
          (window as unknown as { __prompted: boolean }).__prompted = true;
        },
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      });
      window.dispatchEvent(event);
    });
    await page.getByRole('button', { name: 'Instalar app' }).click();
    expect(await page.evaluate(() => (window as unknown as { __prompted?: boolean }).__prompted)).toBe(true);
    await expect(page.getByRole('button', { name: 'Instalar app' })).toHaveCount(0);
  });
});
