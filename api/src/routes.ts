import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { getOpenApiDocument } from './docs/openapi.js';
import { authenticate } from './middlewares/auth.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { userRoutes } from './modules/users/users.routes.js';
import { accountRoutes } from './modules/accounts/accounts.routes.js';
import { categoryRoutes } from './modules/categories/categories.routes.js';
import { transactionRoutes } from './modules/transactions/transactions.routes.js';
import { budgetRoutes } from './modules/budgets/budgets.routes.js';
import { goalRoutes } from './modules/goals/goals.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { importRoutes } from './modules/imports/imports.routes.js';
import { notificationRoutes } from './modules/notifications/notifications.routes.js';
import { categorizationRoutes, ruleRoutes } from './modules/categorization/rules.routes.js';
import { reportRoutes } from './modules/reports/reports.routes.js';
import { pushRoutes } from './modules/push/push.routes.js';
import { forecastRoutes } from './modules/forecast/forecast.routes.js';
import { bankingRoutes, bankingWebhookRoutes } from './modules/banking/banking.routes.js';

export const routes = Router();

routes.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

// Documentação (pública)
routes.get('/docs/openapi.json', (_req, res) => {
  res.json(getOpenApiDocument());
});
routes.use(
  '/docs',
  swaggerUi.serve,
  swaggerUi.setup(getOpenApiDocument(), {
    customSiteTitle: 'FinTrack API — Documentação',
    swaggerOptions: { persistAuthorization: true, displayRequestDuration: true, tryItOutEnabled: true },
  }),
);

routes.use('/auth', authRoutes);
// Webhook do agregador bancário: público, validado por token (antes da autenticação)
routes.use('/bank-connections/webhook', bankingWebhookRoutes);

routes.use(authenticate);
routes.use('/me', userRoutes);
routes.use('/accounts', accountRoutes);
routes.use('/categories', categoryRoutes);
routes.use('/transactions', transactionRoutes);
routes.use('/budgets', budgetRoutes);
routes.use('/goals', goalRoutes);
routes.use('/dashboard', dashboardRoutes);
routes.use('/imports', importRoutes);
routes.use('/notifications', notificationRoutes);
routes.use('/category-rules', ruleRoutes);
routes.use('/categorization', categorizationRoutes);
routes.use('/reports', reportRoutes);
routes.use('/push', pushRoutes);
routes.use('/forecast', forecastRoutes);
routes.use('/bank-connections', bankingRoutes);
