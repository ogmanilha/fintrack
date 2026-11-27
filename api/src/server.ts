import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { syncAll as syncNotifications } from './modules/notifications/notifications.service.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`🚀 FinTrack API rodando em http://localhost:${env.PORT}/api`);
});

// Job de notificações de contas a vencer
let job: NodeJS.Timeout | undefined;
if (env.NOTIFICATIONS_JOB_MINUTES > 0) {
  const run = () =>
    syncNotifications()
      .then((n) => env.NODE_ENV === 'development' && console.log(`🔔 Notificações sincronizadas (${n} usuário(s))`))
      .catch((err) => console.error('Falha no job de notificações', err));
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
