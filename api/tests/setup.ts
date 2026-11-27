import { afterAll, beforeEach } from 'vitest';
import { prisma } from '../src/lib/prisma.js';

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "Notification", "Transaction", "Budget", "Goal", "Category", "Account", "RefreshToken", "User" CASCADE',
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});
