import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { User } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { ConflictError, UnauthorizedError } from '../../lib/errors.js';
import { DEFAULT_CATEGORIES } from './default-data.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';

const BCRYPT_ROUNDS = env.NODE_ENV === 'test' ? 4 : 10;
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_ROUNDS);

export type PublicUser = Pick<
  User,
  | 'id'
  | 'name'
  | 'email'
  | 'currency'
  | 'billRemindersEnabled'
  | 'notifyDaysBefore'
  | 'budgetAlertsEnabled'
  | 'budgetAlertThreshold'
  | 'forecastAlertsEnabled'
  | 'createdAt'
>;

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    currency: user.currency,
    billRemindersEnabled: user.billRemindersEnabled,
    notifyDaysBefore: user.notifyDaysBefore,
    budgetAlertsEnabled: user.budgetAlertsEnabled,
    budgetAlertThreshold: user.budgetAlertThreshold,
    forecastAlertsEnabled: user.forecastAlertsEnabled,
    createdAt: user.createdAt,
  };
}

export function hashPassword(password: string) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

function hashRefreshToken(token: string) {
  return crypto.createHmac('sha256', env.JWT_REFRESH_SECRET).update(token).digest('hex');
}

export function signAccessToken(userId: string) {
  return jwt.sign({}, env.JWT_ACCESS_SECRET, {
    subject: userId,
    expiresIn: env.ACCESS_TOKEN_TTL as SignOptions['expiresIn'],
  });
}

async function issueTokens(userId: string) {
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  await prisma.refreshToken.create({
    data: { userId, tokenHash: hashRefreshToken(refreshToken), expiresAt },
  });
  return { accessToken: signAccessToken(userId), refreshToken, refreshExpiresAt: expiresAt };
}

export async function register(input: RegisterInput) {
  const exists = await prisma.user.findUnique({ where: { email: input.email } });
  if (exists) throw new ConflictError('Este e-mail já está cadastrado');

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      categories: { create: DEFAULT_CATEGORIES },
      accounts: { create: { name: 'Carteira', type: 'CASH', color: '#10b981' } },
    },
  });

  return { user: toPublicUser(user), ...(await issueTokens(user.id)) };
}

export async function login(input: LoginInput) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  // Compara mesmo sem usuário para reduzir diferença de tempo (enumeração de e-mails)
  const valid = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) throw new UnauthorizedError('E-mail ou senha incorretos');

  return { user: toPublicUser(user), ...(await issueTokens(user.id)) };
}

/**
 * Rotaciona o refresh token. Reuso de token revogado invalida todas as sessões do usuário
 * (provável roubo) — exceto um token trocado há poucos segundos: a resposta do refresh anterior
 * pode ter se perdido (aba recarregada, rede instável) e o navegador ainda tem o token antigo.
 */
export async function refresh(token: string | undefined) {
  if (!token) throw new UnauthorizedError('Sessão expirada');

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(token) },
    include: { user: true },
  });

  if (!stored) throw new UnauthorizedError('Sessão inválida');

  const now = new Date();
  const withinGrace =
    stored.rotatedAt !== null && now.getTime() - stored.rotatedAt.getTime() <= env.REFRESH_REUSE_GRACE_SECONDS * 1000;

  if (stored.revokedAt && !withinGrace) {
    await prisma.refreshToken.updateMany({
      where: { userId: stored.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new UnauthorizedError('Sessão inválida');
  }

  if (stored.expiresAt < now) throw new UnauthorizedError('Sessão expirada');

  if (!stored.revokedAt) {
    await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: now, rotatedAt: now } });
  }

  return { user: toPublicUser(stored.user), ...(await issueTokens(stored.userId)) };
}

export async function logout(token: string | undefined) {
  if (!token) return;
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashRefreshToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  currentRefreshToken?: string,
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new UnauthorizedError('Senha atual incorreta');
  }
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(newPassword) } });
  // Encerra todas as outras sessões
  await prisma.refreshToken.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(currentRefreshToken ? { tokenHash: { not: hashRefreshToken(currentRefreshToken) } } : {}),
    },
    data: { revokedAt: new Date() },
  });
}
