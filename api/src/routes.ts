import { Router } from 'express';
import { authenticate } from './middlewares/auth.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { userRoutes } from './modules/users/users.routes.js';
import { accountRoutes } from './modules/accounts/accounts.routes.js';
import { categoryRoutes } from './modules/categories/categories.routes.js';
import { transactionRoutes } from './modules/transactions/transactions.routes.js';
import { budgetRoutes } from './modules/budgets/budgets.routes.js';
import { goalRoutes } from './modules/goals/goals.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';

export const routes = Router();

routes.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

routes.use('/auth', authRoutes);

routes.use(authenticate);
routes.use('/me', userRoutes);
routes.use('/accounts', accountRoutes);
routes.use('/categories', categoryRoutes);
routes.use('/transactions', transactionRoutes);
routes.use('/budgets', budgetRoutes);
routes.use('/goals', goalRoutes);
routes.use('/dashboard', dashboardRoutes);
