import { expect, test, waitForServiceWorker } from './fixtures';

// O headless "shell" do Chromium sempre relata Notification.permission = 'denied';
// o novo headless (Chromium completo) respeita a permissão concedida, como um navegador real.
test.use({ channel: 'chromium' });

test.describe('Notificações push', () => {
  test('ativa e desativa o push no perfil', async ({ page, context, user: _user, baseURL }) => {
    await context.grantPermissions(['notifications'], { origin: baseURL });
    // O serviço de push real (FCM) não está disponível no teste: simula a assinatura do navegador
    await page.addInitScript(() => {
      let current: unknown = null;
      const fake = {
        endpoint: `https://push.example.test/${Math.random().toString(36).slice(2)}`,
        toJSON() {
          return { endpoint: this.endpoint, keys: { p256dh: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U', auth: 'tBHItJI5svbpez7KI4CCXg' } };
        },
        async unsubscribe() {
          current = null;
          return true;
        },
      };
      PushManager.prototype.subscribe = async function () {
        current = fake;
        return fake as unknown as PushSubscription;
      };
      PushManager.prototype.getSubscription = async function () {
        return current as PushSubscription | null;
      };
    });

    await page.goto('/profile');
    await waitForServiceWorker(page);
    const toggle = page.getByLabel('Notificações push neste dispositivo');
    await expect(toggle).not.toBeChecked();
    // O checkbox reflete a assinatura real, que é assíncrona: clica e espera o estado final
    await toggle.click();
    await expect(page.getByText('Notificações push ativadas neste dispositivo')).toBeVisible();
    await expect(toggle).toBeChecked();
    await expect(page.getByTestId('push-devices')).toHaveText('1 dispositivo(s) com push ativado');
    await expect(page.getByRole('button', { name: 'Enviar notificação de teste' })).toBeVisible();

    await toggle.click();
    await expect(page.getByText('Notificações push desativadas neste dispositivo')).toBeVisible();
    await expect(toggle).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Enviar notificação de teste' })).toBeHidden();
  });

  test('service worker exibe a notificação recebida por push', async ({ page, context, baseURL }) => {
    await context.grantPermissions(['notifications'], { origin: baseURL });
    await page.goto('/login');
    await waitForServiceWorker(page);

    // Entrega uma mensagem push diretamente ao service worker pelo protocolo do Chrome (CDP)
    const cdp = await context.newCDPSession(page);
    const registration = new Promise<string>((resolve) => {
      cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
        const r = registrations.find((x: { scopeURL: string; isDeleted: boolean }) => x.scopeURL.startsWith(baseURL!) && !x.isDeleted);
        if (r) resolve(r.registrationId);
      });
    });
    await cdp.send('ServiceWorker.enable');
    const registrationId = await registration;
    await cdp.send('ServiceWorker.deliverPushMessage', {
      origin: new URL(baseURL!).origin,
      registrationId,
      data: JSON.stringify({ title: 'Aluguel', body: 'R$ 2.200,00 · vence amanhã', url: '/transactions', tag: 'teste-push' }),
    });

    await expect
      .poll(() =>
        page.evaluate(async () => {
          const reg = await navigator.serviceWorker.ready;
          return (await reg.getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, url: n.data?.url }));
        }),
      )
      .toEqual([{ title: 'Aluguel', body: 'R$ 2.200,00 · vence amanhã', tag: 'teste-push', url: '/transactions' }]);
  });
});
