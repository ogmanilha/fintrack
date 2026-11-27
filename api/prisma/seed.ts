/**
 * Cria um usuário de demonstração com 18 meses de histórico.
 * Login: demo@fintrack.dev / demo1234
 */
import { PrismaClient, type Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { DEFAULT_CATEGORIES } from '../src/modules/auth/default-data.js';
import { addDaysToDay, todayIn } from '../src/lib/dates.js';
import { statementDates, statementForPurchase } from '../src/lib/statements.js';

const CARD_CYCLE = { closingDay: 20, dueDay: 27 };

const prisma = new PrismaClient();
const DEMO_EMAIL = 'demo@fintrack.dev';

// PRNG determinístico para o seed ser reproduzível
let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (min: number, max: number) => Math.round(min + rand() * (max - min));

async function main() {
  await prisma.user.deleteMany({ where: { email: DEMO_EMAIL } });

  const user = await prisma.user.create({
    data: {
      name: 'Usuário Demo',
      email: DEMO_EMAIL,
      passwordHash: await bcrypt.hash('demo1234', 10),
      categories: { create: DEFAULT_CATEGORIES },
    },
    include: { categories: true },
  });

  const cat = (name: string) => user.categories.find((c) => c.name === name)!.id;

  const [corrente, poupanca, cartao, carteira] = await Promise.all([
    prisma.account.create({ data: { userId: user.id, name: 'Banco Principal', type: 'CHECKING', initialBalance: 250000, color: '#6366f1' } }),
    prisma.account.create({ data: { userId: user.id, name: 'Poupança', type: 'SAVINGS', initialBalance: 1000000, color: '#10b981' } }),
    prisma.account.create({ data: { userId: user.id, name: 'Cartão de Crédito', type: 'CREDIT_CARD', initialBalance: 0, color: '#f43f5e', creditLimit: 800000, ...CARD_CYCLE } }),
    prisma.account.create({ data: { userId: user.id, name: 'Carteira', type: 'CASH', initialBalance: 20000, color: '#f59e0b' } }),
  ]);

  const now = new Date();
  const rows: Prisma.TransactionCreateManyInput[] = [];
  const day = (monthOffset: number, d: number) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthOffset, d, 12));

  for (let m = 17; m >= 0; m--) {
    const isCurrent = m === 0;
    const today = now.getUTCDate();
    const paidIf = (d: number) => !isCurrent || d <= today;
    const base = { userId: user.id };

    rows.push(
      { ...base, type: 'INCOME', description: 'Salário', amount: 850000, date: day(m, 5), accountId: corrente.id, categoryId: cat('Salário'), paid: paidIf(5) },
      { ...base, type: 'EXPENSE', description: 'Aluguel', amount: 220000, date: day(m, 10), accountId: corrente.id, categoryId: cat('Moradia'), paid: paidIf(10) },
      { ...base, type: 'EXPENSE', description: 'Conta de luz', amount: between(15000, 26000), date: day(m, 15), accountId: corrente.id, categoryId: cat('Moradia'), paid: paidIf(15) },
      { ...base, type: 'EXPENSE', description: 'Internet', amount: 11990, date: day(m, 12), accountId: corrente.id, categoryId: cat('Assinaturas'), paid: paidIf(12) },
      { ...base, type: 'EXPENSE', description: 'Streaming', amount: 5590, date: day(m, 8), accountId: cartao.id, categoryId: cat('Assinaturas'), paid: paidIf(8) },
      { ...base, type: 'EXPENSE', description: 'Academia', amount: 9990, date: day(m, 3), accountId: cartao.id, categoryId: cat('Saúde'), paid: paidIf(3) },
      { ...base, type: 'EXPENSE', description: 'Curso online', amount: 19700, date: day(m, 20), accountId: cartao.id, categoryId: cat('Educação'), paid: paidIf(20) },
      { ...base, type: 'TRANSFER', description: 'Reserva mensal', amount: 100000, date: day(m, 6), accountId: corrente.id, destinationAccountId: poupanca.id, paid: paidIf(6) },
      { ...base, type: 'TRANSFER', description: 'Saque', amount: 30000, date: day(m, 2), accountId: corrente.id, destinationAccountId: carteira.id, paid: paidIf(2) },
    );

    if (rand() > 0.4) {
      rows.push({ ...base, type: 'INCOME', description: 'Projeto freelance', amount: between(80000, 250000), date: day(m, between(14, 26)), accountId: corrente.id, categoryId: cat('Freelance'), paid: !isCurrent });
    }

    const variable: [string, string, number, number, string][] = [
      ['Supermercado', 'Alimentação', 18000, 45000, cartao.id],
      ['Restaurante', 'Alimentação', 6000, 18000, cartao.id],
      ['Padaria', 'Alimentação', 1500, 4500, carteira.id],
      ['Combustível', 'Transporte', 15000, 30000, cartao.id],
      ['Aplicativo de transporte', 'Transporte', 1800, 5500, cartao.id],
      ['Cinema', 'Lazer', 4000, 9000, cartao.id],
      ['Farmácia', 'Saúde', 3000, 12000, carteira.id],
      ['Roupas', 'Compras', 8000, 30000, cartao.id],
    ];

    for (const [description, category, min, max, accountId] of variable) {
      const times = between(1, 3);
      for (let i = 0; i < times; i++) {
        const d = between(1, 28);
        if (isCurrent && d > today) continue;
        rows.push({ ...base, type: 'EXPENSE', description, amount: between(min, max), date: day(m, d), accountId, categoryId: cat(category), paid: true });
      }
    }
  }

  // Contas pendentes perto de hoje, para a demo exibir notificações de vencimento
  const fromToday = (days: number) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days, 12));
  rows.push(
    { userId: user.id, type: 'EXPENSE', description: 'IPVA (parcela 3/3)', amount: 48760, date: fromToday(-3), accountId: corrente.id, categoryId: cat('Outras despesas'), paid: false },
    { userId: user.id, type: 'EXPENSE', description: 'Seguro do carro', amount: 21490, date: fromToday(0), accountId: corrente.id, categoryId: cat('Outras despesas'), paid: false },
    { userId: user.id, type: 'EXPENSE', description: 'Conta de água', amount: 9870, date: fromToday(2), accountId: corrente.id, categoryId: cat('Moradia'), paid: false },
  );

  // Faturas do cartão: cada fatura já vencida é quitada 2 dias antes do vencimento;
  // a que vence a partir de hoje fica em aberto (a demo mostra o alerta de fatura)
  const today = todayIn('America/Sao_Paulo');
  const statementTotals = new Map<string, number>();
  for (const r of rows) {
    if (r.accountId !== cartao.id || r.type !== 'EXPENSE') continue;
    const month = statementForPurchase((r.date as Date).toISOString().slice(0, 10), CARD_CYCLE);
    statementTotals.set(month, (statementTotals.get(month) ?? 0) + r.amount);
  }
  for (const [month, total] of statementTotals) {
    const { dueDate } = statementDates(month, CARD_CYCLE);
    if (dueDate >= today) continue;
    rows.push({
      userId: user.id,
      type: 'TRANSFER',
      description: `Pagamento fatura ${month.slice(5, 7)}/${month.slice(0, 4)}`,
      amount: total,
      date: new Date(`${addDaysToDay(dueDate, -2)}T12:00:00.000Z`),
      accountId: corrente.id,
      destinationAccountId: cartao.id,
      paid: true,
    });
  }

  await prisma.transaction.createMany({ data: rows });

  const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  await prisma.budget.createMany({
    data: [
      ['Alimentação', 120000],
      ['Transporte', 50000],
      ['Lazer', 25000],
      ['Compras', 40000],
      ['Assinaturas', 20000],
    ].map(([name, amount]) => ({ userId: user.id, categoryId: cat(name as string), month, amount: amount as number })),
  });

  await prisma.goal.createMany({
    data: [
      { userId: user.id, name: 'Reserva de emergência', targetAmount: 3000000, savedAmount: 1600000, color: '#10b981', deadline: day(-8, 1) },
      { userId: user.id, name: 'Viagem de férias', targetAmount: 800000, savedAmount: 250000, color: '#0ea5e9', deadline: day(-5, 15) },
      { userId: user.id, name: 'Notebook novo', targetAmount: 600000, savedAmount: 600000, color: '#8b5cf6' },
    ],
  });

  console.log(`✅ Seed concluído: ${rows.length} lançamentos para ${DEMO_EMAIL} (senha: demo1234)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
