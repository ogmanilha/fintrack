/**
 * Especificação OpenAPI 3 gerada a partir dos mesmos schemas Zod usados na validação
 * das rotas — a documentação não diverge do comportamento real da API.
 */
import { OpenAPIRegistry, OpenApiGeneratorV3, type RouteConfig } from '@asteasolutions/zod-to-openapi';
import type { ZodTypeAny } from 'zod';
import { z } from '../lib/zod.js';
import { idParam } from '../lib/schemas.js';
import { changePasswordSchema, loginSchema, registerSchema } from '../modules/auth/auth.schemas.js';
import { deleteMeSchema, updateMeSchema } from '../modules/users/users.routes.js';
import {
  accountTypes,
  createAccountSchema,
  listAccountsQuery,
  updateAccountSchema,
} from '../modules/accounts/accounts.schemas.js';
import {
  createCategorySchema,
  listCategoriesQuery,
  updateCategorySchema,
} from '../modules/categories/categories.schemas.js';
import {
  createTransactionSchema,
  deleteTransactionQuery,
  listTransactionsQuery,
  updateTransactionSchema,
} from '../modules/transactions/transactions.schemas.js';
import {
  copyBudgetsSchema,
  listBudgetsQuery,
  updateBudgetSchema,
  upsertBudgetSchema,
} from '../modules/budgets/budgets.schemas.js';
import { contributeSchema, createGoalSchema, updateGoalSchema } from '../modules/goals/goals.schemas.js';
import { monthQuery } from '../modules/dashboard/dashboard.routes.js';
import { commitImportSchema, previewImportSchema } from '../modules/imports/imports.schemas.js';
import { annualQuery, compareFields } from '../modules/reports/reports.schemas.js';
import { listStatementsQuery, payStatementSchema, statementParams } from '../modules/cards/cards.schemas.js';
import { subscriptionSchema, unsubscribeSchema } from '../modules/push/push.routes.js';
import { forecastQuery } from '../modules/forecast/forecast.schemas.js';
import { connectTokenSchema, linkAccountSchema, registerSchema as registerBankSchema } from '../modules/banking/banking.routes.js';
import { createRuleSchema, matchTypes, ruleInputSchema, suggestQuery, updateRuleSchema } from '../modules/categorization/rules.schemas.js';

const registry = new OpenAPIRegistry();

const bearerAuth = registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
  description: 'Access token retornado por /auth/login, /auth/register ou /auth/refresh (validade de 15 min).',
});

registry.registerComponent('securitySchemes', 'refreshCookie', {
  type: 'apiKey',
  in: 'cookie',
  name: 'ft_refresh',
  description: 'Refresh token opaco em cookie httpOnly (path /api/auth), definido automaticamente no login.',
});

/* ------------------------------------------------------------------ */
/* Schemas de resposta                                                 */
/* ------------------------------------------------------------------ */

const uuid = z.string().uuid();
const dateTime = z.string().datetime();
const cents = z.number().int().openapi({ description: 'Valor em centavos', example: 12990 });

const ErrorResponse = registry.register(
  'Error',
  z.object({
    error: z.object({
      code: z.string().openapi({ example: 'VALIDATION_ERROR' }),
      message: z.string().openapi({ example: 'Dados inválidos' }),
      details: z
        .array(z.object({ path: z.string(), message: z.string() }))
        .optional()
        .openapi({ example: [{ path: 'amount', message: 'Valor deve ser maior que zero' }] }),
    }),
  }),
);

const User = registry.register(
  'User',
  z.object({
    id: uuid,
    name: z.string().openapi({ example: 'Maria Silva' }),
    email: z.string().email().openapi({ example: 'maria@exemplo.com' }),
    currency: z.enum(['BRL', 'USD', 'EUR']),
    billRemindersEnabled: z.boolean().openapi({ description: 'Lembretes de contas a vencer ativos' }),
    notifyDaysBefore: z.number().int().openapi({ description: 'Dias de antecedência dos lembretes (0 = só no dia)', example: 3 }),
    budgetAlertsEnabled: z.boolean(),
    budgetAlertThreshold: z.number().int().openapi({ description: '% do orçamento que dispara o aviso (50–99); 100% sempre avisa', example: 80 }),
    forecastAlertsEnabled: z.boolean().openapi({ description: 'Avisar quando o saldo previsto (30 dias) ficar negativo' }),
    createdAt: dateTime,
  }),
);

const AuthResponse = registry.register(
  'AuthResponse',
  z.object({ user: User, accessToken: z.string().openapi({ example: 'eyJhbGciOiJIUzI1NiIs...' }) }),
);

const statementStatusEnum = z.enum(['OPEN', 'CLOSED', 'PAID', 'OVERDUE']).openapi({
  description: '`OPEN` aberta (ainda recebe compras) · `CLOSED` fechada a pagar · `PAID` paga · `OVERDUE` vencida',
});
const StatementSummary = registry.register(
  'StatementSummary',
  z.object({
    month: z.string().openapi({ description: 'Mês de vencimento (YYYY-MM)', example: '2026-12' }),
    periodStart: z.string().openapi({ example: '2026-11-21' }),
    closingDate: z.string().openapi({ example: '2026-12-20' }),
    dueDate: z.string().openapi({ example: '2026-12-27' }),
    paymentWindowEnd: z.string().openapi({ description: 'Pagamentos até esta data (o próximo fechamento) quitam esta fatura' }),
    total: cents.openapi({ description: 'Compras − estornos do período' }),
    paid: cents,
    remaining: cents,
    status: statementStatusEnum,
  }),
);

const Account = registry.register(
  'Account',
  z.object({
    id: uuid,
    userId: uuid,
    name: z.string().openapi({ example: 'Banco Principal' }),
    type: z.enum(accountTypes),
    initialBalance: cents,
    balance: cents.openapi({ description: 'Saldo atual calculado (inicial + lançamentos efetivados)' }),
    color: z.string().openapi({ example: '#6366f1' }),
    archived: z.boolean(),
    closingDay: z.number().int().nullable().openapi({ description: 'Cartão: dia do fechamento (1–28)', example: 20 }),
    dueDay: z.number().int().nullable().openapi({ description: 'Cartão: dia do vencimento (1–28)', example: 27 }),
    creditLimit: cents.nullable().openapi({ description: 'Cartão: limite' }),
    card: z
      .object({
        closingDay: z.number().int(),
        dueDay: z.number().int(),
        creditLimit: cents.nullable(),
        used: cents.openapi({ description: 'Limite usado (inclui parcelas futuras já lançadas)' }),
        available: cents.nullable(),
        openStatement: StatementSummary,
        dueStatement: StatementSummary.nullable().openapi({ description: 'Última fatura fechada, se ainda houver valor a pagar' }),
      })
      .nullable()
      .openapi({ description: 'Presente em cartões com fechamento e vencimento configurados' }),
    createdAt: dateTime,
    updatedAt: dateTime,
  }),
);

const Category = registry.register(
  'Category',
  z.object({
    id: uuid,
    userId: uuid,
    name: z.string().openapi({ example: 'Alimentação' }),
    type: z.enum(['INCOME', 'EXPENSE']),
    color: z.string().openapi({ example: '#f97316' }),
    icon: z.string().openapi({ example: 'utensils' }),
    transactionCount: z.number().int().optional(),
    createdAt: dateTime,
    updatedAt: dateTime,
  }),
);

const ref = z.object({ id: uuid, name: z.string(), color: z.string() });

const Transaction = registry.register(
  'Transaction',
  z.object({
    id: uuid,
    type: z.enum(['INCOME', 'EXPENSE', 'TRANSFER']),
    description: z.string().openapi({ example: 'Supermercado' }),
    amount: cents,
    date: dateTime,
    paid: z.boolean(),
    notes: z.string().nullable(),
    accountId: uuid,
    destinationAccountId: uuid.nullable(),
    categoryId: uuid.nullable(),
    seriesId: uuid.nullable().openapi({ description: 'Agrupa parcelas/recorrências criadas juntas' }),
    installment: z.number().int().nullable(),
    installments: z.number().int().nullable(),
    account: ref,
    destinationAccount: ref.nullable(),
    category: ref.extend({ icon: z.string(), type: z.enum(['INCOME', 'EXPENSE']) }).nullable(),
    createdAt: dateTime,
    updatedAt: dateTime,
  }),
);

const Summary = z.object({ income: cents, expense: cents, balance: cents });

const TransactionPage = registry.register(
  'TransactionPage',
  z.object({
    data: z.array(Transaction),
    meta: z.object({
      page: z.number().int(),
      pageSize: z.number().int(),
      total: z.number().int(),
      totalPages: z.number().int(),
    }),
    summary: Summary,
  }),
);

const Budget = registry.register(
  'Budget',
  z.object({
    id: uuid,
    categoryId: uuid,
    month: z.string().openapi({ example: '2026-11' }),
    amount: cents,
    spent: cents,
    remaining: cents,
    percentage: z.number().openapi({ example: 45.5 }),
    category: z.object({ id: uuid, name: z.string(), color: z.string(), icon: z.string() }),
  }),
);

const Goal = registry.register(
  'Goal',
  z.object({
    id: uuid,
    name: z.string().openapi({ example: 'Reserva de emergência' }),
    targetAmount: cents,
    savedAmount: cents,
    deadline: dateTime.nullable(),
    color: z.string(),
    progress: z.number().openapi({ description: 'Percentual concluído (0–100)', example: 53.3 }),
    completed: z.boolean(),
    monthlyNeeded: cents.nullable().openapi({ description: 'Quanto guardar por mês para atingir o prazo' }),
  }),
);

const MonthTotals = z.object({
  income: cents,
  expense: cents,
  balance: cents,
  pendingIncome: cents,
  pendingExpense: cents,
});

const EvolutionPoint = registry.register(
  'EvolutionPoint',
  z.object({ month: z.string().openapi({ example: '2026-11' }), income: cents, expense: cents, balance: cents }),
);

const CategoryExpense = registry.register(
  'CategoryExpense',
  z.object({
    categoryId: uuid.nullable(),
    name: z.string(),
    color: z.string(),
    amount: cents,
    percentage: z.number(),
  }),
);

const Dashboard = registry.register(
  'Dashboard',
  z.object({
    month: z.string(),
    totalBalance: cents,
    accounts: z.array(Account.pick({ id: true, name: true, color: true, type: true, balance: true })),
    current: MonthTotals,
    previous: MonthTotals,
    expensesByCategory: z.array(CategoryExpense),
    evolution: z.array(EvolutionPoint),
    budgets: z.array(Budget),
    recentTransactions: z.array(Transaction),
    upcomingTransactions: z.array(Transaction),
  }),
);

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const json = (schema: ZodTypeAny, description: string, example?: unknown) => ({
  description,
  content: { 'application/json': { schema, ...(example !== undefined ? { example } : {}) } },
});

const err = (description: string, code: string, message: string) =>
  json(ErrorResponse, description, { error: { code, message } });

const errors = {
  401: err('Não autenticado ou token expirado', 'UNAUTHORIZED', 'Token de acesso inválido ou expirado'),
  404: err('Recurso não encontrado', 'NOT_FOUND', 'Recurso não encontrado(a)'),
  422: json(ErrorResponse, 'Dados inválidos ou regra de negócio violada'),
};

const noContent = { 204: { description: 'Sem conteúdo' } };

type PathOptions = Omit<RouteConfig, 'method' | 'path' | 'request'> & {
  body?: ZodTypeAny;
  /** Exemplo exibido no "Try it out" (substitui o gerado automaticamente). */
  example?: unknown;
  query?: z.AnyZodObject;
  params?: z.AnyZodObject;
  public?: boolean;
};

function path(method: RouteConfig['method'], route: string, opts: PathOptions) {
  const { body, example, query, params, public: isPublic, responses, ...rest } = opts;
  registry.registerPath({
    method,
    path: route,
    security: isPublic ? [] : [{ [bearerAuth.name]: [] }],
    request: {
      ...(params ? { params } : {}),
      ...(query ? { query } : {}),
      ...(body ? { body: { required: true, content: { 'application/json': { schema: body, ...(example ? { example } : {}) } } } } : {}),
    },
    responses: { ...responses, ...(isPublic ? {} : { 401: errors[401] }) },
    ...rest,
  });
}

/* ------------------------------------------------------------------ */
/* Rotas                                                               */
/* ------------------------------------------------------------------ */

path('get', '/health', {
  tags: ['Sistema'],
  summary: 'Health check',
  public: true,
  responses: { 200: json(z.object({ status: z.literal('ok'), uptime: z.number() }), 'API no ar') },
});

// Auth
const setCookie = {
  'Set-Cookie': { description: 'Cookie httpOnly `ft_refresh` com o refresh token', schema: { type: 'string' as const } },
};

path('post', '/auth/register', {
  tags: ['Autenticação'],
  summary: 'Cadastrar usuário',
  description: 'Cria o usuário com 13 categorias padrão e uma conta "Carteira". Limitado a 20 requisições / 15 min por IP.',
  public: true,
  body: registerSchema,
  example: { name: 'Maria Silva', email: 'maria@exemplo.com', password: 'senha1234' },
  responses: {
    201: { ...json(AuthResponse, 'Usuário criado'), headers: setCookie },
    409: err('E-mail já cadastrado', 'CONFLICT', 'Este e-mail já está cadastrado'),
    422: errors[422],
    429: err('Muitas tentativas', 'TOO_MANY_REQUESTS', 'Muitas tentativas. Tente novamente mais tarde.'),
  },
});

path('post', '/auth/login', {
  tags: ['Autenticação'],
  summary: 'Login',
  public: true,
  body: loginSchema,
  example: { email: 'demo@fintrack.dev', password: 'demo1234' },
  responses: {
    200: { ...json(AuthResponse, 'Autenticado'), headers: setCookie },
    401: err('Credenciais inválidas', 'UNAUTHORIZED', 'E-mail ou senha incorretos'),
    422: errors[422],
    429: err('Muitas tentativas', 'TOO_MANY_REQUESTS', 'Muitas tentativas. Tente novamente mais tarde.'),
  },
});

path('post', '/auth/refresh', {
  tags: ['Autenticação'],
  summary: 'Renovar access token',
  description:
    'Usa o cookie `ft_refresh` e o **rotaciona**. Reutilizar um refresh token já usado revoga todas as sessões do usuário.',
  public: true,
  security: [{ refreshCookie: [] }],
  responses: {
    200: { ...json(AuthResponse, 'Novo access token'), headers: setCookie },
    401: err('Sessão inválida ou expirada', 'UNAUTHORIZED', 'Sessão inválida'),
  },
});

path('post', '/auth/logout', {
  tags: ['Autenticação'],
  summary: 'Logout',
  description: 'Revoga o refresh token do cookie e o remove.',
  public: true,
  security: [{ refreshCookie: [] }],
  responses: noContent,
});

path('post', '/auth/password', {
  tags: ['Autenticação'],
  summary: 'Alterar senha',
  description: 'Encerra todas as outras sessões, mantendo a atual.',
  body: changePasswordSchema,
  example: { currentPassword: 'demo1234', newPassword: 'novaSenha123' },
  responses: { ...noContent, 422: errors[422] },
});

// Perfil
path('get', '/me', { tags: ['Perfil'], summary: 'Usuário autenticado', responses: { 200: json(User, 'Perfil') } });
path('patch', '/me', {
  tags: ['Perfil'],
  summary: 'Atualizar perfil',
  body: updateMeSchema,
  example: { name: 'Maria Souza', currency: 'BRL', billRemindersEnabled: true, notifyDaysBefore: 5, budgetAlertThreshold: 90, forecastAlertsEnabled: true },
  responses: { 200: json(User, 'Perfil atualizado'), 422: errors[422] },
});
path('delete', '/me', {
  tags: ['Perfil'],
  summary: 'Excluir conta',
  description: 'Remove permanentemente o usuário e todos os seus dados. Exige a senha.',
  body: deleteMeSchema,
  example: { password: 'senha1234' },
  responses: noContent,
});

// Contas
path('get', '/accounts', {
  tags: ['Contas'],
  summary: 'Listar contas com saldo',
  query: listAccountsQuery,
  responses: { 200: json(z.array(Account), 'Contas') },
});
path('post', '/accounts', {
  tags: ['Contas'],
  summary: 'Criar conta',
  body: createAccountSchema,
  example: { name: 'Nubank', type: 'CREDIT_CARD', initialBalance: 0, color: '#8b5cf6', closingDay: 20, dueDay: 27, creditLimit: 800000 },
  responses: { 201: json(Account.omit({ balance: true, card: true }), 'Conta criada'), 409: err('Nome já usado', 'CONFLICT', 'Registro já existe'), 422: errors[422] },
});
path('get', '/accounts/{id}', {
  tags: ['Contas'],
  summary: 'Detalhar conta',
  params: idParam,
  responses: { 200: json(Account, 'Conta'), 404: errors[404] },
});
path('patch', '/accounts/{id}', {
  tags: ['Contas'],
  summary: 'Editar ou arquivar conta',
  params: idParam,
  body: updateAccountSchema,
  example: { name: 'Nubank PJ', archived: false },
  responses: { 200: json(Account.omit({ balance: true, card: true }), 'Conta atualizada'), 404: errors[404], 422: errors[422] },
});
path('delete', '/accounts/{id}', {
  tags: ['Contas'],
  summary: 'Excluir conta',
  description: 'Exclui também todos os lançamentos da conta. Para manter o histórico, prefira arquivar.',
  params: idParam,
  responses: { ...noContent, 404: errors[404] },
});

// Categorias
path('get', '/categories', {
  tags: ['Categorias'],
  summary: 'Listar categorias',
  query: listCategoriesQuery,
  responses: { 200: json(z.array(Category), 'Categorias') },
});
path('post', '/categories', {
  tags: ['Categorias'],
  summary: 'Criar categoria',
  body: createCategorySchema,
  example: { name: 'Pets', type: 'EXPENSE', color: '#f59e0b', icon: 'paw-print' },
  responses: { 201: json(Category, 'Categoria criada'), 409: err('Já existe', 'CONFLICT', 'Registro já existe'), 422: errors[422] },
});
path('patch', '/categories/{id}', {
  tags: ['Categorias'],
  summary: 'Editar categoria',
  params: idParam,
  body: updateCategorySchema,
  example: { name: 'Animais', color: '#f97316' },
  responses: { 200: json(Category, 'Categoria atualizada'), 404: errors[404], 422: errors[422] },
});
path('delete', '/categories/{id}', {
  tags: ['Categorias'],
  summary: 'Excluir categoria',
  description: 'Os lançamentos ficam sem categoria; os orçamentos da categoria são removidos.',
  params: idParam,
  responses: { ...noContent, 404: errors[404] },
});

// Lançamentos
path('get', '/transactions', {
  tags: ['Lançamentos'],
  summary: 'Listar lançamentos',
  description: 'Paginado, com filtros, ordenação e resumo (receitas/despesas) do conjunto filtrado.',
  query: listTransactionsQuery,
  responses: { 200: json(TransactionPage, 'Página de lançamentos'), 422: errors[422] },
});
path('get', '/transactions/export', {
  tags: ['Lançamentos'],
  summary: 'Exportar CSV',
  description: 'Aceita os mesmos filtros da listagem (paginação ignorada). Separador `;` e UTF-8 com BOM (Excel).',
  query: listTransactionsQuery,
  responses: { 200: { description: 'Arquivo CSV', content: { 'text/csv': { schema: z.string() } } } },
});
path('post', '/transactions', {
  tags: ['Lançamentos'],
  summary: 'Criar lançamento',
  description:
    '`recurrence.mode = REPEAT` repete o valor por N meses; `INSTALLMENTS` divide o total em N parcelas ' +
    '(centavos restantes vão na 1ª). Ocorrências futuras são criadas como pendentes. Sempre retorna um array.',
  body: createTransactionSchema,
  example: {
    type: 'EXPENSE',
    description: 'Notebook',
    amount: 450000,
    date: '2026-11-27T12:00:00.000Z',
    paid: true,
    notes: 'Parcelado em 10x',
    accountId: '<id de GET /accounts>',
    categoryId: '<id de GET /categories?type=EXPENSE>',
    recurrence: { mode: 'INSTALLMENTS', count: 10 },
  },
  responses: { 201: json(z.array(Transaction), 'Lançamento(s) criado(s)'), 422: errors[422] },
});
path('get', '/transactions/{id}', {
  tags: ['Lançamentos'],
  summary: 'Detalhar lançamento',
  params: idParam,
  responses: { 200: json(Transaction, 'Lançamento'), 404: errors[404] },
});
path('patch', '/transactions/{id}', {
  tags: ['Lançamentos'],
  summary: 'Editar lançamento',
  params: idParam,
  body: updateTransactionSchema,
  example: { paid: true, amount: 45990 },
  responses: { 200: json(Transaction, 'Lançamento atualizado'), 404: errors[404], 422: errors[422] },
});
path('delete', '/transactions/{id}', {
  tags: ['Lançamentos'],
  summary: 'Excluir lançamento',
  description: 'Com `scope=series`, exclui todas as ocorrências da mesma série de parcelas/recorrência.',
  params: idParam,
  query: deleteTransactionQuery,
  responses: { 200: json(z.object({ deleted: z.number().int() }), 'Quantidade excluída'), 404: errors[404] },
});

// Orçamentos
path('get', '/budgets', {
  tags: ['Orçamentos'],
  summary: 'Orçamentos do mês',
  query: listBudgetsQuery,
  responses: { 200: json(z.array(Budget), 'Orçamentos com gasto calculado'), 422: errors[422] },
});
path('post', '/budgets', {
  tags: ['Orçamentos'],
  summary: 'Criar ou atualizar orçamento',
  description: 'Upsert por (categoria, mês). Apenas categorias de despesa.',
  body: upsertBudgetSchema,
  example: { categoryId: '<id de categoria de despesa>', month: '2026-11', amount: 120000 },
  responses: { 201: json(Budget.omit({ spent: true, remaining: true, percentage: true, category: true }), 'Orçamento salvo'), 422: errors[422] },
});
path('post', '/budgets/copy', {
  tags: ['Orçamentos'],
  summary: 'Copiar orçamentos entre meses',
  description: 'Não sobrescreve orçamentos que já existem no mês de destino.',
  body: copyBudgetsSchema,
  example: { from: '2026-10', to: '2026-11' },
  responses: { 200: json(z.object({ copied: z.number().int() }), 'Quantidade copiada'), 422: errors[422] },
});
path('patch', '/budgets/{id}', {
  tags: ['Orçamentos'],
  summary: 'Alterar limite',
  params: idParam,
  body: updateBudgetSchema,
  example: { amount: 150000 },
  responses: { 200: json(Budget.omit({ spent: true, remaining: true, percentage: true, category: true }), 'Atualizado'), 404: errors[404] },
});
path('delete', '/budgets/{id}', {
  tags: ['Orçamentos'],
  summary: 'Remover orçamento',
  params: idParam,
  responses: { ...noContent, 404: errors[404] },
});

// Metas
path('get', '/goals', { tags: ['Metas'], summary: 'Listar metas', responses: { 200: json(z.array(Goal), 'Metas') } });
path('post', '/goals', {
  tags: ['Metas'],
  summary: 'Criar meta',
  body: createGoalSchema,
  example: { name: 'Viagem de férias', targetAmount: 800000, savedAmount: 0, deadline: '2027-07-01T12:00:00.000Z', color: '#0ea5e9' },
  responses: { 201: json(Goal, 'Meta criada'), 422: errors[422] },
});
path('patch', '/goals/{id}', {
  tags: ['Metas'],
  summary: 'Editar meta',
  params: idParam,
  body: updateGoalSchema,
  example: { targetAmount: 900000 },
  responses: { 200: json(Goal, 'Meta atualizada'), 404: errors[404], 422: errors[422] },
});
path('post', '/goals/{id}/contribute', {
  tags: ['Metas'],
  summary: 'Aportar ou resgatar',
  description: 'Valor positivo deposita; negativo resgata (não pode deixar o saldo da meta negativo).',
  params: idParam,
  body: contributeSchema,
  example: { amount: 50000 },
  responses: { 200: json(Goal, 'Meta atualizada'), 404: errors[404], 422: errors[422] },
});
path('delete', '/goals/{id}', {
  tags: ['Metas'],
  summary: 'Excluir meta',
  params: idParam,
  responses: { ...noContent, 404: errors[404] },
});

// Dashboard
path('get', '/dashboard', {
  tags: ['Dashboard'],
  summary: 'Visão geral do mês',
  description: 'Sem `month`, usa o mês corrente.',
  query: monthQuery,
  responses: { 200: json(Dashboard, 'Resumo'), 422: errors[422] },
});
path('get', '/dashboard/evolution', {
  tags: ['Dashboard'],
  summary: 'Evolução mensal',
  description: 'Receitas e despesas dos últimos `months` meses (1–24) até `month`.',
  query: monthQuery.extend({ months: z.coerce.number().int().min(1).max(24).default(12) }),
  responses: { 200: json(z.array(EvolutionPoint), 'Série mensal'), 422: errors[422] },
});
path('get', '/dashboard/expenses-by-category', {
  tags: ['Dashboard'],
  summary: 'Despesas por categoria',
  query: monthQuery,
  responses: { 200: json(z.array(CategoryExpense), 'Despesas agrupadas'), 422: errors[422] },
});

// Importação
const ImportPreview = registry.register(
  'ImportPreview',
  z.object({
    format: z.enum(['CSV', 'OFX']),
    filename: z.string().nullable(),
    account: z.object({ id: uuid, name: z.string() }),
    columns: z
      .record(z.string())
      .nullable()
      .openapi({ description: 'Colunas detectadas no CSV (chave → cabeçalho)', example: { date: 'Data', description: 'Descrição', amount: 'Valor' } }),
    warnings: z.array(z.string()).openapi({ example: ['1 linha(s) de saldo ignorada(s).'] }),
    summary: z.object({
      total: z.number().int(),
      new: z.number().int(),
      duplicate: z.number().int(),
      imported: z.number().int(),
      income: cents,
      expense: cents,
    }),
    rows: z.array(
      z.object({
        line: z.number().int().openapi({ description: 'Linha no arquivo' }),
        date: z.string().openapi({ example: '2026-11-06' }),
        description: z.string().openapi({ example: 'IFOOD *RESTAURANTE' }),
        amount: cents,
        type: z.enum(['INCOME', 'EXPENSE']),
        categoryId: uuid.nullable().openapi({ description: 'Categoria sugerida' }),
        categorySource: z
          .enum(['file', 'rule', 'history', 'keyword', 'default'])
          .nullable()
          .openapi({ description: 'Origem da sugestão: coluna do arquivo, regra do usuário, histórico, palavra-chave ou padrão' }),
        externalId: z.string().openapi({ example: 'ofx:20261102001' }),
        status: z.enum(['new', 'duplicate', 'imported']).openapi({
          description: '`imported`: já importado antes (mesmo ID de origem). `duplicate`: há um lançamento manual com mesma data, tipo e valor.',
        }),
      }),
    ),
  }),
);

const CSV_EXAMPLE = 'Data,Valor,Descrição\n05/11/2026,8500.00,Salário ACME\n06/11/2026,-45.90,IFOOD *RESTAURANTE\n10/11/2026,-1200.00,ALUGUEL NOVEMBRO';

path('post', '/imports/preview', {
  tags: ['Importação'],
  summary: 'Pré-visualizar extrato (CSV ou OFX)',
  description:
    'Lê o arquivo (enviado como texto) **sem gravar nada** e devolve os lançamentos com categoria sugerida e situação de duplicidade.\n\n' +
    '- **OFX** 1.x (SGML) e 2.x (XML), conta corrente e cartão.\n' +
    '- **CSV**: separador, linha de cabeçalho e colunas detectados automaticamente (data, descrição, valor **ou** débito/crédito, categoria). ' +
    'Datas DD/MM/AAAA, AAAA-MM-DD etc.; valores "1.234,56", "1,234.56", "(12,30)", "12,30 D".\n' +
    '- Linhas de saldo e transferências do CSV do FinTrack são ignoradas.\n\n' +
    'Se as colunas não forem reconhecidas, responde 422 `CSV_COLUMNS_NOT_FOUND` com os cabeçalhos em `details.headers`; reenvie com `mapping`.\n\n' +
    'Limite: 2 MB e 2000 lançamentos.',
  body: previewImportSchema,
  example: { accountId: '<id de GET /accounts>', filename: 'extrato.csv', content: CSV_EXAMPLE, invertSigns: false },
  responses: {
    200: json(ImportPreview, 'Prévia da importação'),
    404: errors[404],
    413: err('Arquivo muito grande', 'PAYLOAD_TOO_LARGE', 'Arquivo ou requisição muito grande'),
    422: err('Arquivo inválido ou colunas não reconhecidas', 'CSV_COLUMNS_NOT_FOUND', 'Não identificamos as colunas de data, descrição e valor. Indique-as manualmente.'),
  },
});

path('post', '/imports/commit', {
  tags: ['Importação'],
  summary: 'Confirmar importação',
  description:
    'Grava os lançamentos escolhidos (normalmente as linhas da prévia, possivelmente editadas) como efetivados. ' +
    'Linhas cujo `externalId` já existe na conta são ignoradas e contadas em `skipped`.',
  body: commitImportSchema,
  example: {
    accountId: '<id de GET /accounts>',
    rows: [
      { date: '2026-11-06', description: 'IFOOD *RESTAURANTE', amount: 4590, type: 'EXPENSE', categoryId: '<id de categoria de despesa>', externalId: 'csv:exemplo-1' },
    ],
  },
  responses: {
    201: json(z.object({ imported: z.number().int(), skipped: z.number().int() }), 'Resultado', { imported: 1, skipped: 0 }),
    404: errors[404],
    422: errors[422],
  },
});

// Notificações
const NotificationList = registry.register(
  'NotificationList',
  z.object({
    unreadCount: z.number().int(),
    summary: z.object({
      overdue: z.object({ count: z.number().int(), amount: cents }),
      dueSoon: z.object({ count: z.number().int(), amount: cents }),
      alerts: z.number().int().openapi({ description: 'Avisos de orçamento e de saldo previsto' }),
    }),
    items: z.array(
      z.object({
        id: uuid,
        type: z.enum(['BILL_DUE_SOON', 'BILL_OVERDUE', 'BUDGET_WARNING', 'BUDGET_EXCEEDED', 'BALANCE_FORECAST_NEGATIVE']),
        kind: z.enum(['TRANSACTION', 'CARD_STATEMENT', 'BUDGET', 'FORECAST']).openapi({
          description: 'Conta pendente, fatura de cartão, orçamento do mês ou saldo previsto negativo',
        }),
        transactionId: uuid.nullable(),
        amount: cents.openapi({ description: 'Valor da conta, restante da fatura, gasto do orçamento ou saldo previsto' }),
        budget: z
          .object({
            id: uuid,
            month: z.string(),
            categoryName: z.string(),
            categoryColor: z.string(),
            categoryIcon: z.string(),
            limit: cents,
            spent: cents,
            percentage: z.number(),
          })
          .nullable(),
        forecast: z.object({ date: z.string(), balance: cents }).nullable(),
        statement: z
          .object({ accountId: uuid, accountName: z.string(), accountColor: z.string(), month: z.string(), label: z.string(), amount: cents })
          .nullable(),
        dueDate: z.string().openapi({ example: '2026-11-30' }),
        daysUntilDue: z.number().int().openapi({ description: 'Negativo = vencida há N dias; 0 = vence hoje', example: 3 }),
        read: z.boolean(),
        readAt: dateTime.nullable(),
        createdAt: dateTime,
        transaction: z.object({
          id: uuid,
          description: z.string().openapi({ example: 'Aluguel' }),
          amount: cents,
          date: z.string(),
          installment: z.number().int().nullable(),
          installments: z.number().int().nullable(),
          account: ref,
          category: ref.extend({ icon: z.string() }).nullable(),
        }).nullable(),
      }),
    ),
  }),
);

path('get', '/notifications', {
  tags: ['Notificações'],
  summary: 'Contas a vencer e avisos',
  description:
    'Atualiza e devolve os alertas gerados a partir das **despesas pendentes**: vencidas (até 90 dias) e que vencem nos ' +
    'próximos `notifyDaysBefore` dias (preferência do usuário em `PATCH /me`). Alertas somem sozinhos quando a conta é paga, ' +
    'excluída ou reagendada. Também avisa quando um orçamento do mês atinge `budgetAlertThreshold` (ou estoura) e quando ' +
    'o saldo previsto para os próximos 30 dias (só agendados) fica negativo. "Hoje" segue o fuso `APP_TIMEZONE` do servidor.',
  responses: { 200: json(NotificationList, 'Notificações ordenadas por vencimento') },
});
path('post', '/notifications/{id}/read', {
  tags: ['Notificações'],
  summary: 'Marcar como lida',
  params: idParam,
  responses: { ...noContent, 404: errors[404] },
});
path('post', '/notifications/read-all', {
  tags: ['Notificações'],
  summary: 'Marcar todas como lidas',
  responses: { 200: json(z.object({ updated: z.number().int() }), 'Quantidade marcada', { updated: 3 }) },
});

// Regras de categorização
const CategoryRule = registry.register(
  'CategoryRule',
  z.object({
    id: uuid,
    userId: uuid,
    pattern: z.string().openapi({ example: 'uber' }),
    matchType: z.enum(matchTypes),
    categoryId: uuid,
    category: ref.extend({ icon: z.string(), type: z.enum(['INCOME', 'EXPENSE']) }),
    matchCount: z.number().int().openapi({ description: 'Lançamentos existentes que correspondem' }),
    pendingCount: z.number().int().openapi({ description: 'Desses, quantos estão em outra categoria' }),
    createdAt: dateTime,
    updatedAt: dateTime,
  }),
);
const ruleExample = { pattern: 'uber', matchType: 'CONTAINS', categoryId: '<id de categoria de despesa>' };

path('get', '/category-rules', {
  tags: ['Regras de categorização'],
  summary: 'Listar regras',
  description:
    'Regras aplicadas automaticamente na importação de extratos e sugeridas no formulário de lançamento. ' +
    'Comparação sem acentos e sem diferenciar maiúsculas. Valem só para lançamentos do mesmo tipo da categoria. ' +
    'Quando várias correspondem, vence a mais específica: `EQUALS` > `STARTS_WITH` > `CONTAINS`, depois o texto mais longo.',
  responses: { 200: json(z.array(CategoryRule), 'Regras com contagem de correspondências') },
});
path('post', '/category-rules/preview', {
  tags: ['Regras de categorização'],
  summary: 'Simular regra',
  description: 'Mostra quantos lançamentos existentes a regra afetaria, sem gravar.',
  body: ruleInputSchema,
  example: ruleExample,
  responses: {
    200: json(z.object({ matchCount: z.number().int(), pendingCount: z.number().int(), examples: z.array(z.string()) }), 'Simulação', {
      matchCount: 12,
      pendingCount: 3,
      examples: ['UBER *TRIP 8821', 'UBER EATS'],
    }),
    422: errors[422],
  },
});
path('post', '/category-rules', {
  tags: ['Regras de categorização'],
  summary: 'Criar regra',
  body: createRuleSchema,
  example: { ...ruleExample, applyToExisting: true },
  responses: {
    201: json(CategoryRule.omit({ matchCount: true, pendingCount: true }).extend({ applied: z.number().int() }), 'Regra criada (applied = lançamentos recategorizados)'),
    409: err('Regra duplicada', 'CONFLICT', 'Já existe uma regra com esse texto'),
    422: errors[422],
  },
});
path('patch', '/category-rules/{id}', {
  tags: ['Regras de categorização'],
  summary: 'Editar regra',
  params: idParam,
  body: updateRuleSchema,
  example: { matchType: 'STARTS_WITH' },
  responses: { 200: json(CategoryRule.omit({ matchCount: true, pendingCount: true }), 'Regra atualizada'), 404: errors[404], 422: errors[422] },
});
path('post', '/category-rules/{id}/apply', {
  tags: ['Regras de categorização'],
  summary: 'Aplicar a lançamentos existentes',
  params: idParam,
  responses: { 200: json(z.object({ updated: z.number().int() }), 'Lançamentos recategorizados', { updated: 3 }), 404: errors[404] },
});
path('delete', '/category-rules/{id}', {
  tags: ['Regras de categorização'],
  summary: 'Excluir regra',
  params: idParam,
  responses: { ...noContent, 404: errors[404] },
});
path('get', '/categorization/suggest', {
  tags: ['Regras de categorização'],
  summary: 'Sugerir categoria para uma descrição',
  description: 'Ordem: regras do usuário → histórico (mesma descrição) → palavras-chave. Sem pista, retorna `categoryId: null`.',
  query: suggestQuery,
  responses: {
    200: json(
      z.object({ categoryId: uuid.nullable(), source: z.enum(['rule', 'history', 'keyword']).nullable(), ruleId: uuid.optional() }),
      'Sugestão',
    ),
  },
});

// Relatórios
const pctField = z.number().nullable().openapi({ description: 'Variação percentual (null quando a base é zero)', example: 12.5 });
const catRef = { categoryId: uuid.nullable(), name: z.string(), color: z.string(), icon: z.string(), type: z.enum(['INCOME', 'EXPENSE']) };

const AnnualReport = registry.register(
  'AnnualReport',
  z.object({
    year: z.number().int(),
    monthsCounted: z.number().int().openapi({ description: 'Meses considerados nas médias (no ano corrente, os decorridos)' }),
    months: z.array(z.object({ month: z.string(), income: cents, expense: cents, balance: cents })),
    totals: z.object({ income: cents, expense: cents, balance: cents, savingsRate: pctField, averageMonthlyExpense: cents }),
    previous: z.object({ year: z.number().int(), income: cents, expense: cents, balance: cents, savingsRate: pctField }),
    changes: z.object({ income: pctField, expense: pctField, balance: pctField }),
    categories: z.array(
      z.object({
        ...catRef,
        monthly: z.array(cents).openapi({ description: '12 valores, de janeiro a dezembro' }),
        total: cents,
        average: cents,
        share: z.number().openapi({ description: '% do total do tipo (receitas ou despesas)' }),
        previousTotal: cents,
        change: pctField,
      }),
    ),
    highlights: z.object({
      bestMonth: z.object({ month: z.string(), balance: cents }).nullable(),
      worstMonth: z.object({ month: z.string(), balance: cents }).nullable(),
      topExpenseCategory: z.object({ categoryId: uuid.nullable(), name: z.string(), total: cents, share: z.number() }).nullable(),
      topTransactions: z.array(
        z.object({ id: uuid, description: z.string(), amount: cents, date: z.string(), category: ref.extend({ icon: z.string() }).nullable() }),
      ),
    }),
  }),
);

const periodSummary = z.object({ period: z.string(), income: cents, expense: cents, balance: cents, savingsRate: pctField });
const CompareReport = registry.register(
  'CompareReport',
  z.object({
    a: periodSummary,
    b: periodSummary,
    changes: z.object({ income: pctField, expense: pctField, balance: pctField }),
    categories: z.array(z.object({ ...catRef, a: cents, b: cents, diff: cents, change: pctField })),
  }),
);

path('get', '/reports/annual', {
  tags: ['Relatórios'],
  summary: 'Relatório anual',
  description:
    'Receitas e despesas mês a mês, totais e taxa de poupança comparados ao ano anterior, valores por categoria e mês, ' +
    'melhor e pior mês e maiores gastos. Considera lançamentos efetivados e pendentes; transferências ficam de fora.',
  query: annualQuery,
  responses: { 200: json(AnnualReport, 'Relatório do ano'), 422: errors[422] },
});
path('get', '/reports/compare', {
  tags: ['Relatórios'],
  summary: 'Comparar dois períodos',
  description: 'Compara dois meses (`YYYY-MM`) ou dois anos (`YYYY`), no total e por categoria (ordenado pela maior diferença).',
  query: compareFields,
  responses: { 200: json(CompareReport, 'Comparação'), 422: errors[422] },
});

// Faturas de cartão
const cardInfo = z.object({
  id: uuid,
  name: z.string(),
  color: z.string(),
  closingDay: z.number().int(),
  dueDay: z.number().int(),
  creditLimit: cents.nullable(),
});
const cardErrors = {
  404: errors[404],
  422: err('Conta não é cartão ou não está configurada', 'CARD_NOT_CONFIGURED', 'Configure os dias de fechamento e vencimento do cartão'),
};
path('get', '/accounts/{id}/statements', {
  tags: ['Faturas de cartão'],
  summary: 'Listar faturas do cartão',
  description:
    'Faturas identificadas pelo **mês de vencimento**. Compras entre o dia seguinte ao fechamento anterior e o fechamento entram na fatura; ' +
    'estornos (receitas no cartão) abatem; transferências para o cartão feitas após o fechamento e até o próximo fechamento a quitam. ' +
    'Parcelas futuras aparecem nas faturas seguintes. Ordem: mais recente primeiro.',
  params: idParam,
  query: listStatementsQuery,
  responses: {
    200: json(z.object({ card: cardInfo, openMonth: z.string(), statements: z.array(StatementSummary) }), 'Faturas'),
    ...cardErrors,
  },
});
path('get', '/accounts/{id}/statements/{month}', {
  tags: ['Faturas de cartão'],
  summary: 'Detalhar fatura',
  params: statementParams,
  responses: {
    200: json(
      StatementSummary.extend({ card: cardInfo, transactions: z.array(Transaction), payments: z.array(Transaction) }),
      'Fatura com compras, estornos e pagamentos',
    ),
    ...cardErrors,
  },
});
path('post', '/accounts/{id}/statements/{month}/pay', {
  tags: ['Faturas de cartão'],
  summary: 'Pagar fatura',
  description:
    'Cria a transferência da conta de origem para o cartão. Valor padrão: o restante da fatura; data padrão: hoje. ' +
    'A data precisa estar depois do fechamento e até o próximo fechamento. Faturas abertas não podem ser pagas.',
  params: statementParams,
  body: payStatementSchema,
  example: { fromAccountId: '<id da conta corrente>' },
  responses: {
    201: json(z.object({ transaction: Transaction, statement: StatementSummary }), 'Pagamento registrado'),
    404: errors[404],
    422: err('Fatura aberta, sem valor ou data fora da janela', 'STATEMENT_OPEN', 'A fatura ainda está aberta (fecha em 20/12/2026)'),
  },
});

// Push
path('get', '/push/public-key', {
  tags: ['Push'],
  summary: 'Chave pública VAPID',
  description: 'Usada pelo navegador em `pushManager.subscribe`. `enabled: false` quando o servidor não tem chaves configuradas.',
  responses: { 200: json(z.object({ enabled: z.boolean(), publicKey: z.string().nullable() }), 'Configuração de push') },
});
path('get', '/push/subscriptions', {
  tags: ['Push'],
  summary: 'Dispositivos com push ativado',
  responses: {
    200: json(z.array(z.object({ id: uuid, userAgent: z.string().nullable(), createdAt: dateTime, lastUsedAt: dateTime.nullable() })), 'Assinaturas'),
  },
});
path('post', '/push/subscriptions', {
  tags: ['Push'],
  summary: 'Ativar push neste dispositivo',
  description: 'Recebe o resultado de `PushSubscription.toJSON()`. Idempotente por `endpoint`; se o navegador já pertencia a outro usuário, passa a ser do atual.',
  body: subscriptionSchema,
  responses: {
    201: json(z.object({ id: uuid }), 'Assinatura registrada'),
    422: errors[422],
    503: err('Push não configurado no servidor', 'PUSH_DISABLED', 'Notificações push não estão configuradas no servidor'),
  },
});
path('delete', '/push/subscriptions', {
  tags: ['Push'],
  summary: 'Desativar push neste dispositivo',
  body: unsubscribeSchema,
  responses: noContent,
});
path('post', '/push/test', {
  tags: ['Push'],
  summary: 'Enviar notificação de teste',
  description:
    'Envia para todos os dispositivos do usuário. Assinaturas expiradas (404/410 do serviço de push) são removidas. ' +
    'Os alertas de contas são enviados automaticamente pelo job periódico, uma vez por alerta.',
  responses: {
    200: json(z.object({ sent: z.number().int(), removed: z.number().int(), failed: z.number().int() }), 'Resultado', { sent: 1, removed: 0, failed: 0 }),
    422: err('Sem dispositivos', 'NO_SUBSCRIPTIONS', 'Nenhum dispositivo com push ativado'),
    503: err('Push não configurado no servidor', 'PUSH_DISABLED', 'Notificações push não estão configuradas no servidor'),
  },
});

// Previsão
const Forecast = registry.register(
  'Forecast',
  z.object({
    from: z.string().openapi({ example: '2026-11-27' }),
    to: z.string(),
    days: z.number().int(),
    mode: z.enum(['scheduled', 'average']),
    startingBalance: cents.openapi({ description: 'Soma dos saldos atuais das contas líquidas (todas exceto cartões)' }),
    accounts: z.array(z.object({ id: uuid, name: z.string(), color: z.string(), balance: cents })),
    averages: z
      .object({ dailyIncome: cents, dailyExpense: cents, windowDays: z.number().int() })
      .nullable()
      .openapi({ description: 'Só no modo `average`' }),
    summary: z.object({
      endBalance: cents,
      totalIn: cents,
      totalOut: cents,
      lowest: z.object({ date: z.string(), balance: cents }),
      firstNegative: z.object({ date: z.string(), balance: cents }).nullable(),
      overdueCount: z.number().int(),
    }),
    daily: z.array(z.object({ date: z.string(), balance: cents, inflow: cents, outflow: cents })),
    events: z.array(
      z.object({
        date: z.string(),
        originalDate: z.string().nullable().openapi({ description: 'Data original de pendências atrasadas (trazidas para hoje)' }),
        kind: z.enum(['INCOME', 'EXPENSE', 'TRANSFER_IN', 'CARD_STATEMENT']),
        description: z.string(),
        amount: cents.openapi({ description: 'Com sinal: positivo entra, negativo sai' }),
        accountName: z.string(),
        transactionId: uuid.nullable(),
        statement: z.object({ accountId: uuid, month: z.string() }).nullable(),
      }),
    ),
  }),
);

path('get', '/forecast', {
  tags: ['Previsão'],
  summary: 'Previsão de saldo',
  description:
    'Projeta dia a dia o saldo das contas líquidas (todas exceto cartões) a partir de hoje: receitas e despesas pendentes ' +
    '(atrasadas até 90 dias entram hoje), parcelas e repetições já lançadas e faturas de cartão no vencimento. ' +
    'Transferências entre contas líquidas não alteram o total; pagamentos de fatura agendados são representados pela própria fatura. ' +
    'No modo `average`, soma a média diária de receitas e despesas avulsas (sem série) efetivadas nos últimos 90 dias.',
  query: forecastQuery,
  responses: { 200: json(Forecast, 'Previsão'), 422: errors[422] },
});

// Conexão bancária
const BankConnection = registry.register(
  'BankConnection',
  z.object({
    id: uuid,
    userId: uuid,
    provider: z.enum(['PLUGGY']),
    institutionName: z.string().openapi({ example: 'Nubank' }),
    institutionLogo: z.string().nullable(),
    status: z.string().openapi({ description: 'Status do item no agregador (UPDATED, UPDATING, LOGIN_ERROR, OUTDATED…)' }),
    lastError: z.string().nullable(),
    lastSyncAt: dateTime.nullable(),
    accounts: z.array(
      z.object({
        id: uuid,
        connectionId: uuid,
        name: z.string(),
        subtype: z.enum(['CHECKING_ACCOUNT', 'SAVINGS_ACCOUNT', 'CREDIT_CARD']),
        number: z.string().nullable(),
        bankBalance: cents.nullable().openapi({ description: 'Saldo informado pelo banco (no cartão, negativo = valor devido)' }),
        accountId: uuid.nullable().openapi({ description: 'Conta do FinTrack que recebe os lançamentos (nula = ignorada)' }),
        account: z.object({ id: uuid, name: z.string(), type: z.string(), color: z.string() }).nullable(),
        lastSyncAt: dateTime.nullable(),
        createdAt: dateTime,
      }),
    ),
    createdAt: dateTime,
    updatedAt: dateTime,
  }),
);
const SyncSummary = registry.register(
  'BankSyncSummary',
  z.object({
    accounts: z.number().int(),
    created: z.number().int(),
    updated: z.number().int().openapi({ description: 'Lançamentos cujo valor, data ou situação mudou no banco' }),
    removed: z.number().int().openapi({ description: 'Pendências que sumiram do banco' }),
    skipped: z.number().int().openapi({ description: 'Ignorados (ex.: crédito do pagamento da fatura no cartão)' }),
  }),
);
const bankDisabled = err('Conexão bancária não configurada no servidor', 'BANKING_DISABLED', 'A conexão bancária não está configurada no servidor');
const providerError = err('Erro no agregador', 'BANK_PROVIDER_ERROR', 'Erro da Pluggy (500)');

path('get', '/bank-connections', {
  tags: ['Conexão bancária'],
  summary: 'Conexões e contas do banco',
  description:
    'Bancos conectados via **Open Finance** pelo agregador Pluggy. O FinTrack nunca recebe a senha do banco: o consentimento é dado no app da instituição. ' +
    '`enabled: false` quando o servidor não tem credenciais da Pluggy.',
  responses: { 200: json(z.object({ enabled: z.boolean(), includeSandbox: z.boolean(), connections: z.array(BankConnection) }), 'Conexões') },
});
path('post', '/bank-connections/connect-token', {
  tags: ['Conexão bancária'],
  summary: 'Token para o widget Pluggy Connect',
  description: 'Com `connectionId`, abre o widget em modo de atualização (renovar consentimento) de uma conexão do usuário; `updateItem` é o id a repassar ao widget.',
  body: connectTokenSchema,
  example: {},
  responses: { 200: json(z.object({ accessToken: z.string(), includeSandbox: z.boolean(), updateItem: z.string().nullable() }), 'Token do widget'), 404: errors[404], 503: bankDisabled },
});
path('post', '/bank-connections', {
  tags: ['Conexão bancária'],
  summary: 'Registrar conexão criada no widget',
  description:
    'Recebe o `item.id` devolvido pelo widget, cria as contas correspondentes no FinTrack (saldo inicial igual ao do banco; cartão com fechamento, ' +
    'vencimento e limite) e importa os últimos `BANK_SYNC_INITIAL_DAYS` dias, categorizando com as regras do usuário.',
  body: registerBankSchema,
  responses: {
    201: json(z.object({ connection: BankConnection, summary: SyncSummary }), 'Conexão registrada e sincronizada'),
    409: err('Item de outro usuário', 'CONFLICT', 'Esta conexão pertence a outro usuário'),
    422: providerError,
    503: bankDisabled,
  },
});
path('patch', '/bank-connections/accounts/{id}', {
  tags: ['Conexão bancária'],
  summary: 'Escolher a conta do FinTrack de uma conta do banco',
  description: '`accountId: null` ignora a conta. Ao trocar o destino, o histórico é reimportado na nova conta.',
  params: idParam,
  body: linkAccountSchema,
  example: { accountId: null },
  responses: { 200: json(z.object({ id: uuid, accountId: uuid.nullable() }), 'Vínculo atualizado'), 404: errors[404], 422: errors[422] },
});
path('post', '/bank-connections/{id}/sync', {
  tags: ['Conexão bancária'],
  summary: 'Importar o que o agregador já tem',
  description:
    'Idempotente (cada transação é identificada pelo id do agregador). Atualiza valor, data e situação (pendente → efetivado) sem mexer em descrição ' +
    'e categoria editadas pelo usuário, e remove pendências que sumiram do banco. Pagamento de fatura na conta corrente vira transferência para o cartão.',
  params: idParam,
  responses: { 200: json(SyncSummary, 'Resultado'), 404: errors[404], 502: providerError },
});
path('post', '/bank-connections/{id}/refresh', {
  tags: ['Conexão bancária'],
  summary: 'Pedir dados novos ao banco',
  description: 'Solicita ao agregador uma nova coleta na instituição (concluída de forma assíncrona e avisada por webhook) e importa o que já estiver disponível.',
  params: idParam,
  responses: { 200: json(SyncSummary, 'Resultado'), 404: errors[404], 502: providerError },
});
path('delete', '/bank-connections/{id}', {
  tags: ['Conexão bancária'],
  summary: 'Desconectar banco',
  description: 'Revoga o acesso no agregador. Os lançamentos já importados continuam no FinTrack.',
  params: idParam,
  responses: { ...noContent, 404: errors[404] },
});
path('post', '/bank-connections/webhook', {
  tags: ['Conexão bancária'],
  summary: 'Webhook da Pluggy',
  description:
    'Público, validado pelo `token` secreto incluído na URL registrada (`PLUGGY_WEBHOOK_TOKEN`). O aviso só dispara uma sincronização em segundo plano: ' +
    'os dados sempre são buscados na API do agregador, nunca lidos do corpo do webhook.',
  public: true,
  query: z.object({ token: z.string() }),
  body: z.object({ event: z.string().openapi({ example: 'transactions/created' }), itemId: z.string(), eventId: z.string().optional() }),
  responses: {
    200: json(z.object({ received: z.literal(true), handled: z.boolean() }), 'Recebido'),
    401: err('Token inválido', 'UNAUTHORIZED', 'Webhook não autorizado'),
  },
});

/* ------------------------------------------------------------------ */

let cached: ReturnType<OpenApiGeneratorV3['generateDocument']> | null = null;

export function getOpenApiDocument() {
  cached ??= new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'FinTrack API',
      version: '1.0.0',
      description:
        'API REST de gestão financeira pessoal.\n\n' +
        '**Como testar aqui:** chame `POST /auth/login` (conta demo: `demo@fintrack.dev` / `demo1234`), ' +
        'copie o `accessToken` e clique em **Authorize**.\n\n' +
        'Todos os valores monetários estão em **centavos** (inteiros). Datas em ISO 8601 (UTC). ' +
        'Erros seguem o formato `{ "error": { "code", "message", "details?" } }`.',
    },
    servers: [{ url: '/api' }],
    tags: [
      { name: 'Autenticação' },
      { name: 'Perfil' },
      { name: 'Dashboard' },
      { name: 'Relatórios' },
      { name: 'Previsão' },
      { name: 'Contas' },
      { name: 'Faturas de cartão' },
      { name: 'Categorias' },
      { name: 'Lançamentos' },
      { name: 'Importação' },
      { name: 'Conexão bancária' },
      { name: 'Regras de categorização' },
      { name: 'Notificações' },
      { name: 'Push' },
      { name: 'Orçamentos' },
      { name: 'Metas' },
      { name: 'Sistema' },
    ],
  });
  return cached;
}
