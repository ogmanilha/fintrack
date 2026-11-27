import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { deliverPendingPushes, syncAll as syncNotifications } from './modules/notifications/notifications.service.js';
import { bankingEnabled, syncAll as syncBanks } from './modules/banking/banking.service.js';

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

// Sincronização periódica das conexões bancárias (complementa os webhooks da Pluggy)
let bankJob: NodeJS.Timeout | undefined;
if (bankingEnabled() && env.BANK_SYNC_JOB_MINUTES > 0) {
  const runBanks = () =>
    syncBanks()
      .then((n) => env.NODE_ENV === 'development' && console.log(`🏦 ${n} conexão(ões) bancária(s) sincronizada(s)`))
      .catch((err) => console.error('Falha no job de sincronização bancária', err));
  setTimeout(runBanks, 30_000).unref();
  bankJob = setInterval(runBanks, env.BANK_SYNC_JOB_MINUTES * 60_000);
  bankJob.unref();
}

async function shutdown(signal: string) {
  console.log(`\n${signal} recebido, encerrando...`);
  if (job) clearInterval(job);
  if (bankJob) clearInterval(bankJob);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
