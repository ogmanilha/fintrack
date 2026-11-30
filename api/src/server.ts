import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { deliverPendingPushes, syncAll as syncNotifications } from './modules/notifications/notifications.service.js';
import { initPush } from './modules/push/push.service.js';

// Push: chaves do ambiente ou, na falta delas, geradas uma vez e guardadas no banco
try {
  const push = await initPush();
  console.log(
    push.enabled
      ? `🔔 Notificações push ativas (chaves ${push.source === 'env' ? 'do ambiente' : 'guardadas no banco'})`
      : '🔕 Notificações push desativadas',
  );
} catch (err) {
  console.error('Falha ao preparar as notificações push', err);
}

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`🚀 FinTrack API rodando em http://localhost:${env.PORT}/api`);
});

// Job de notificações de contas a vencer
let job: NodeJS.Timeout | undefined;
if (env.NOTIFICATIONS_JOB_MINUTES > 0) {
  const run = async () => {
    try {
      const users = await syncNotifications();
      const push = await deliverPendingPushes();
      if (env.NODE_ENV === 'development') {
        console.log(`🔔 Notificações sincronizadas (${users} usuário(s)), ${push.notifications} enviada(s) por push`);
      }
    } catch (err) {
      console.error('Falha no job de notificações', err);
    }
  };
  setTimeout(run, 5_000).unref();
  job = setInterval(run, env.NOTIFICATIONS_JOB_MINUTES * 60_000);
  job.unref();
}

async function shutdown(signal: string) {
  console.log(`\n${signal} recebido, encerrando...`);
  if (job) clearInterval(job);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
