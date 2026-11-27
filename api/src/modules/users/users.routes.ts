import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middlewares/validate.js';
import { prisma } from '../../lib/prisma.js';
import { NotFoundError, UnauthorizedError } from '../../lib/errors.js';
import { toPublicUser, verifyPassword } from '../auth/auth.service.js';

export const userRoutes = Router();

export const updateMeSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  currency: z.enum(['BRL', 'USD', 'EUR']).optional(),
  billRemindersEnabled: z.boolean().optional(),
  notifyDaysBefore: z.number().int().min(0, 'Mínimo 0').max(30, 'Máximo de 30 dias').optional(),
  budgetAlertsEnabled: z.boolean().optional(),
  budgetAlertThreshold: z.number().int().min(50, 'Mínimo de 50%').max(99, 'Máximo de 99%').optional(),
  forecastAlertsEnabled: z.boolean().optional(),
});

export const deleteMeSchema = z.object({ password: z.string().min(1, 'Informe a senha') });

userRoutes.get('/', async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  if (!user) throw new NotFoundError('Usuário');
  res.json(toPublicUser(user));
});

userRoutes.patch('/', validate({ body: updateMeSchema }), async (req, res) => {
  const user = await prisma.user.update({ where: { id: req.userId }, data: res.locals.body });
  res.json(toPublicUser(user));
});

userRoutes.delete('/', validate({ body: deleteMeSchema }), async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  if (!user) throw new NotFoundError('Usuário');
  if (!(await verifyPassword(res.locals.body.password, user.passwordHash))) {
    throw new UnauthorizedError('Senha incorreta');
  }
  await prisma.user.delete({ where: { id: req.userId } });
  res.status(204).end();
});
