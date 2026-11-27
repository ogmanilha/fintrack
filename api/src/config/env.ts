import { config } from 'dotenv';
import { z } from 'zod';

config({ path: process.env.NODE_ENV === 'test' ? '.env.test' : '.env', quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3333),
  DATABASE_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET deve ter ao menos 32 caracteres'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET deve ter ao menos 32 caracteres'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  /** Máximo de requisições de login/cadastro por IP a cada 15 min. */
  AUTH_RATE_LIMIT: z.coerce.number().int().positive().optional(),
  /** Fuso usado para decidir o que "vence hoje". */
  APP_TIMEZONE: z.string().default('America/Sao_Paulo'),
  /** Intervalo do job que atualiza as notificações (minutos; 0 desliga). */
  NOTIFICATIONS_JOB_MINUTES: z.coerce.number().int().min(0).default(60),
  /** Web Push (opcional): gere com `npm run vapid:generate`. Sem as chaves, o push fica desativado. */
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@example.com'),
  /** Pasta com a build do frontend (web/dist). Se definida, a API também serve o app (deploy em um único serviço). */
  STATIC_DIR: z.string().optional(),
  /**
   * Segundos em que um refresh token recém-trocado ainda é aceito. Cobre respostas perdidas
   * (aba recarregada ou rede instável no meio do refresh) sem acusar roubo de sessão.
   */
  REFRESH_REUSE_GRACE_SECONDS: z.coerce.number().int().min(0).max(300).default(60),
  /** Conexão bancária via Pluggy (Open Finance). Sem as credenciais, o recurso fica desativado. */
  PLUGGY_CLIENT_ID: z.string().optional(),
  PLUGGY_CLIENT_SECRET: z.string().optional(),
  PLUGGY_API_URL: z.string().url().default('https://api.pluggy.ai'),
  /** Mostrar os bancos de teste (sandbox) da Pluggy no widget — útil na demo pública */
  PLUGGY_INCLUDE_SANDBOX: z.enum(['true', 'false']).default('false'),
  /** Segredo incluído na URL do webhook (?token=...) para validar os avisos da Pluggy */
  PLUGGY_WEBHOOK_TOKEN: z.string().optional(),
  /** URL pública do app (para montar a URL do webhook). No Render, usa RENDER_EXTERNAL_URL. */
  PUBLIC_URL: z.string().url().optional(),
  RENDER_EXTERNAL_URL: z.string().url().optional(),
  /** Intervalo da sincronização automática das conexões bancárias (minutos; 0 desliga) */
  BANK_SYNC_JOB_MINUTES: z.coerce.number().int().min(0).default(360),
  /** Dias de histórico trazidos na primeira sincronização */
  BANK_SYNC_INITIAL_DAYS: z.coerce.number().int().min(1).max(365).default(90),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  /** Força o atributo Secure do cookie de refresh. Padrão: true em produção. */
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Variáveis de ambiente inválidas:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
