# 💰 FinTrack

Sistema completo de **gestão financeira pessoal**: contas, categorias, lançamentos (com parcelamento e recorrência), transferências, **importação de extratos OFX/CSV**, **notificações de contas a vencer**, orçamentos mensais, metas de economia e dashboard com gráficos.

Projeto full-stack em **TypeScript** — API REST em Node.js/Express com PostgreSQL e frontend em React.

[![CI](https://github.com/ogmanilha/fintrack/actions/workflows/ci.yml/badge.svg)](https://github.com/ogmanilha/fintrack/actions/workflows/ci.yml)

### 🌐 [Acesse a demo pública → fintrack-1g37.onrender.com](https://fintrack-1g37.onrender.com)

Clique em **“Entrar com conta demo”** na tela de login (ou use `demo@fintrack.dev` / `demo1234`). A conta demo é recriada a cada reinício do serviço, então fique à vontade para mexer. Plano gratuito: depois de um tempo sem acesso, o primeiro carregamento pode levar ~1 minuto.

> Rodando localmente, a mesma conta demo é criada pelo seed.

---

## ✨ Funcionalidades

| Módulo | O que faz |
|---|---|
| **Autenticação** | Cadastro, login, logout, troca de senha e exclusão de conta. JWT de acesso (15 min, em memória) + refresh token **rotativo** em cookie `httpOnly`, com detecção de reuso (revoga todas as sessões). |
| **Dashboard** | Saldo total, receitas/despesas do mês com variação vs. mês anterior, evolução de 6 meses, despesas por categoria (donut), últimos lançamentos, pendentes, progresso dos orçamentos e saldo por conta. |
| **Lançamentos** | Receitas, despesas e transferências entre contas. **Parcelamento** (divide o total, distribuindo centavos) e **repetição mensal**. Status pago/pendente, filtros (mês, tipo, conta, categoria, situação, busca), ordenação, paginação, filtros na URL e **exportação CSV** (compatível com Excel). |
| **Importação de extratos** | **OFX** (1.x SGML e 2.x XML, conta e cartão) e **CSV** com detecção automática de separador, cabeçalho e colunas (valor único ou débito/crédito), formatos de data e valor brasileiros e americanos, arquivos em UTF-8 ou windows-1252. Prévia editável com **categoria sugerida** (pelo seu histórico e por palavras-chave), detecção de **duplicados** e reimportação segura — o mesmo arquivo nunca duplica lançamentos. Mapeamento manual de colunas quando o CSV não é reconhecido. |
| **Conexão bancária** | **Open Finance via [Pluggy](https://pluggy.ai)**: conecte conta corrente, poupança e cartão pelo widget oficial (a senha/consentimento fica no app do banco, nunca passa pelo FinTrack) e os lançamentos **chegam sozinhos** — por webhook quando o banco avisa, por sincronização periódica e pelo botão “Sincronizar agora”. Cria as contas no FinTrack com **saldo igual ao do banco** (cartão com fechamento, vencimento e limite), categoriza com suas **regras**, transforma pagamento de fatura em **transferência para o cartão**, mantém parcelas “(2/5)”, atualiza pendentes quando efetivam e nunca duplica. Escolha em qual conta lançar (ou ignore uma), reconecte quando o consentimento expira e desconecte mantendo o histórico. |
| **Notificações** | Alertas de **contas a vencer e vencidas** (despesas pendentes) com sino e contador de não lidas, painel com "Marcar como pago", aviso no dashboard e **notificações push** (chegam com o app fechado; uma vez por alerta, resumidas quando são muitas). Inclui faturas de cartão a vencer, **orçamentos do mês** que atingem o limite de aviso (80% por padrão) ou estouram e **saldo previsto negativo** nos próximos 30 dias. Antecedência, percentual e cada tipo de alerta configuráveis no perfil. Os alertas somem sozinhos quando a conta é paga, excluída ou reagendada. |
| **Previsão de saldo** | Projeção dia a dia (30/60/90 dias) do saldo das contas líquidas com pendências (atrasadas entram hoje), parcelas, repetições e **faturas de cartão no vencimento**; modo opcional com a **média dos últimos 3 meses**. Alerta de saldo negativo, menor saldo, gráfico que fica vermelho abaixo de zero, lista de eventos com saldo ao fim de cada dia e resumo no dashboard. |
| **Relatórios** | **Anual:** receitas, despesas, saldo e taxa de poupança comparados ao ano anterior, gráfico mês a mês, melhor/pior mês, maior categoria, maiores gastos e **mapa de calor categoria × mês** com média mensal e variação — exportável em CSV. **Comparar períodos:** mês × mês ou ano × ano, por categoria, ordenado pela maior diferença. |
| **Regras de categorização** | “Descrição contém / começa com / é igual a … → categoria”, com **simulação ao vivo** de quantos lançamentos correspondem e opção de recategorizar os existentes. Aplicadas na importação e sugeridas no formulário de lançamento (prioridade: regra → histórico → palavra-chave). Criação direto da prévia da importação, já aplicando às linhas parecidas. |
| **Contas** | Corrente, poupança, cartão, dinheiro, investimento. Saldo calculado a partir do saldo inicial + lançamentos efetivados. Arquivamento. |
| **Faturas de cartão** | Dia de **fechamento**, **vencimento** e **limite** por cartão. Faturas calculadas por ciclo (compras após o fechamento vão para a próxima; parcelas caem nas faturas seguintes; estornos abatem), com status **aberta / fechada / paga / vencida**, limite usado e disponível, **pagamento total ou parcial** e alerta de fatura a vencer no sino. |
| **Categorias** | Receita/despesa com cor e ícone. 13 categorias padrão criadas no cadastro. |
| **Orçamentos** | Limite mensal por categoria de despesa, com gasto, restante e percentual. Copiar orçamentos do mês anterior. |
| **Metas** | Valor alvo, prazo, aportes e resgates, progresso e quanto guardar por mês para cumprir o prazo. |
| **Perfil** | Nome, moeda (BRL/USD/EUR), senha, exclusão de conta. |
| **Documentação** | Swagger UI em `/api/docs` com especificação OpenAPI 3 **gerada dos mesmos schemas Zod** usados na validação — testável direto no navegador. |
| **PWA** | **Instalável** (manifest, ícones maskable, atalhos), **service worker** que abre o app offline (tela de “sem conexão” que retoma sozinha quando a rede volta), aviso de conexão perdida e botão “Instalar app”. |
| **UX** | Tema claro/escuro, layout responsivo (mobile e desktop), skeletons, toasts, modais acessíveis (`<dialog>` nativo), máscara monetária. |

## 🧱 Stack

**Backend** (`/api`)
- Node.js 22 · Express 5 · TypeScript
- PostgreSQL 16 · Prisma ORM
- Zod (validação de env, body, query e params)
- OpenAPI 3 + Swagger UI (gerado com `zod-to-openapi`)
- JWT + bcrypt · Helmet · CORS · rate limiting nas rotas de auth
- Vitest + Supertest (testes de integração com banco real)

**Frontend** (`/web`)
- React 19 · Vite · TypeScript
- Tailwind CSS v4
- TanStack Query (cache, invalidação, paginação) · React Router
- React Hook Form + Zod · Recharts · Lucide · Sonner

**Infra**
- Docker Compose (Postgres + API + Nginx servindo o SPA e fazendo proxy de `/api`)
- Playwright (testes end-to-end em desktop e mobile)
- PWA com service worker próprio e Web Push (VAPID, biblioteca `web-push`)
- GitHub Actions (typecheck, testes de integração, lint, build e E2E)

## 🏗️ Arquitetura

```
fintrack/
├── api/
│   ├── prisma/
│   │   ├── schema.prisma        # Modelo de dados
│   │   ├── migrations/
│   │   └── seed.ts              # Usuário demo com 18 meses de histórico
│   ├── src/
│   │   ├── config/env.ts        # Variáveis de ambiente validadas com Zod
│   │   ├── docs/openapi.ts      # Especificação OpenAPI (Swagger) a partir dos schemas Zod
│   │   ├── lib/                 # prisma, erros, datas, schemas comuns
│   │   ├── middlewares/         # auth (JWT), validate (Zod), error-handler
│   │   ├── modules/             # Um diretório por domínio
│   │   │   ├── auth/            #   *.schemas.ts  → validação
│   │   │   ├── accounts/        #   *.service.ts  → regras de negócio
│   │   │   ├── categories/      #   *.routes.ts   → HTTP
│   │   │   ├── transactions/
│   │   │   ├── budgets/
│   │   │   ├── goals/
│   │   │   ├── dashboard/
│   │   │   ├── cards/           #   faturas de cartão (ciclo em lib/statements.ts)
│   │   │   ├── categorization/  #   regras + sugestão de categoria (compartilhada)
│   │   │   ├── push/            #   Web Push (assinaturas, envio, limpeza de expiradas)
│   │   │   ├── reports/         #   relatório anual e comparação de períodos
│   │   │   ├── forecast/        #   previsão de saldo
│   │   │   ├── imports/         #   parsers.ts → CSV/OFX (funções puras)
│   │   │   ├── notifications/   #   sincronização idempotente + job periódico
│   │   │   └── users/
│   │   ├── app.ts               # Montagem do Express (testável sem subir servidor)
│   │   └── server.ts            # Bootstrap + graceful shutdown
│   └── tests/                   # Testes de integração
├── e2e/
│   ├── playwright.config.ts     # Sobe API + build de produção do frontend num banco isolado
│   └── tests/                   # Fluxos completos no navegador (desktop e mobile)
└── web/
    └── src/
        ├── components/          # UI reutilizável, layout, formulário de lançamento
        ├── contexts/            # Auth e tema
        ├── hooks/queries.ts     # Hooks do TanStack Query por recurso
        ├── lib/                 # Cliente HTTP (refresh automático), formatação, tipos
        └── pages/               # Uma página por rota (code-splitting com lazy)
```

### Decisões técnicas

- **Dinheiro em centavos (`Int`)** — evita erros de ponto flutuante; a UI converte na exibição.
- **Datas em UTC** — lançamentos são gravados ao meio-dia UTC para não “mudar de dia” por fuso.
- **Saldo calculado, não armazenado** — derivado por agregação (`groupBy`), sem risco de dessincronizar.
- **Multi-tenant por `userId`** — todo acesso filtra pelo dono; recursos de outro usuário retornam 404.
- **Refresh token opaco**, armazenado como HMAC-SHA256 no banco; rotação a cada uso e revogação em cascata ao detectar reuso.
- **Erros padronizados**: `{ "error": { "code", "message", "details?" } }` com 401/404/409/422 adequados.
- **Proteção contra CSV injection** na exportação.
- **Faturas calculadas, não armazenadas** — derivadas das compras e pagamentos pelo ciclo do cartão (funções puras em `lib/statements.ts`, testadas na virada de mês e de ano); editar uma compra antiga já reflete na fatura certa.
- **Importação idempotente** — cada linha importada guarda um `externalId` (FITID do OFX ou hash da linha do CSV) com restrição única por conta; reenviar o mesmo extrato não duplica nada, mesmo em requisições concorrentes.
- **Notificações derivadas, não duplicadas** — são recalculadas a partir das despesas pendentes (a cada consulta e por um job de hora em hora) com chave única por lançamento e vencimento; o texto ("vence amanhã") é calculado na leitura, então nunca fica desatualizado. "Hoje" segue o fuso `APP_TIMEZONE`.
- **Sincronização bancária idempotente e conservadora** — cada transação guarda `pluggy:<id>`; reimportar só atualiza valor, data e situação, preservando a descrição e a categoria que o usuário editou. O webhook é autenticado por token (comparação em tempo constante) e **nunca confia no corpo**: só dispara uma sincronização que busca os dados na Pluggy. Sincronizações concorrentes da mesma conexão são agrupadas.
- **Prévia sem efeitos colaterais** — o arquivo é lido e analisado sem gravar; só o que o usuário confirma é salvo.
- **Documentação como código** — a especificação OpenAPI reaproveita os schemas Zod das rotas; um teste valida o documento contra a especificação OpenAPI e garante que os exemplos funcionam.

## ☁️ Deploy (demo pública)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/ogmanilha/fintrack)

O [`render.yaml`](render.yaml) cria um Postgres e **um único serviço web**: a API serve também o frontend compilado (`STATIC_DIR`), então app e API ficam no mesmo endereço e o cookie de sessão funciona sem configuração entre domínios. A cada inicialização o serviço aplica as migrations e **recria a conta demo** — no plano gratuito ele hiberna sem uso, então quem chega encontra a demo limpa. Os segredos JWT e o token do webhook bancário são gerados pelo Render; as chaves de push e as credenciais da Pluggy (ambas opcionais) são preenchidas no painel.

Limitações do plano gratuito do Render: o serviço hiberna após ~15 min sem acesso (o primeiro acesso depois disso leva ~1 min) e o Postgres gratuito expira após 30 dias — para algo permanente, use um banco externo (ex.: Neon) definindo `DATABASE_URL` manualmente.

## 🚀 Como rodar

### Opção 1 — Docker (mais simples)

```bash
docker compose up --build
```

Em outro terminal, popule os dados de demonstração:

```bash
docker compose exec api npx tsx prisma/seed.ts
```

Acesse **http://localhost:8080**.

### Opção 2 — Local

Pré-requisitos: Node.js 22+ e PostgreSQL 16 (ou só o banco via `docker compose up db`). Crie o usuário/banco `finance` (senha `finance`) ou ajuste `DATABASE_URL` em `api/.env`.

```bash
npm run setup
```

```bash
npm run db:migrate && npm run db:seed
```

Em dois terminais:

```bash
npm run dev:api
```

```bash
npm run dev:web
```

Acesse **http://localhost:5173** (o Vite faz proxy de `/api` para `http://localhost:3333`).

### Notificações push (opcional)

Gere um par de chaves VAPID e coloque em `api/.env` (no Docker, exporte as variáveis antes do `docker compose up`):

```bash
npm run vapid:generate --prefix api
```

O service worker só é registrado na **build de produção** (`npm run build --prefix web && npx --prefix web vite preview`, ou o Docker) e o push exige **HTTPS** fora de `localhost`. Sem as chaves, o app usa notificações do navegador enquanto estiver aberto. Os alertas novos são enviados pelo job periódico (`NOTIFICATIONS_JOB_MINUTES`, padrão 60).

### Conexão bancária (opcional)

1. Crie uma conta gratuita em [dashboard.pluggy.ai](https://dashboard.pluggy.ai) e gere um **Client ID / Client Secret**.
2. Coloque-os em `api/.env` (`PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`) — no Render, em *Environment* do serviço. **Nunca** versione essas chaves.
3. Com `PLUGGY_INCLUDE_SANDBOX=true`, o widget mostra os bancos de teste (ex.: “Pluggy Bank”, usuário `user-ok`, senha `password-ok`), sem dados reais.
4. Para receber lançamentos em tempo real, o app precisa de endereço público (`PUBLIC_URL`, ou `RENDER_EXTERNAL_URL` automático no Render) e `PLUGGY_WEBHOOK_TOKEN`; sem isso, a sincronização periódica (`BANK_SYNC_JOB_MINUTES`) e o botão “Sincronizar agora” continuam funcionando.

Sem credenciais, a página **Bancos** explica como ativar e sugere a importação de OFX/CSV.

### Testes

Os testes usam o banco `finance_test` (configurado em `api/.env.test`):

```bash
createdb -U finance finance_test
```

```bash
npm test
```

### Testes end-to-end (Playwright)

Rodam no navegador contra a **build de produção** do frontend (`vite preview`) e a API real, usando o banco isolado `finance_e2e`. O Playwright sobe os dois servidores sozinho, aplica as migrations e recria o usuário demo.

```bash
createdb -U finance finance_e2e
```

```bash
npx --prefix e2e playwright install chromium
```

```bash
npm run test:e2e
```

Para depurar com a interface do Playwright, use `npm run test:ui --prefix e2e`. Para outro banco, defina `E2E_DATABASE_URL`. Em caso de falha, o relatório HTML fica em `e2e/playwright-report` (no CI, é publicado como artefato com trace, vídeo e screenshot).

## 📡 API

### 📘 Documentação interativa (Swagger)

Com a API rodando, acesse:

- **Swagger UI:** http://localhost:3333/api/docs (ou `/api/docs` pelo frontend: http://localhost:5173/api/docs, http://localhost:8080/api/docs no Docker)
- **Especificação OpenAPI (JSON):** `/api/docs/openapi.json` — importável no Postman, Insomnia ou geradores de cliente.

Para testar rotas protegidas: execute `POST /auth/login` com a conta demo (o exemplo já vem preenchido), copie o `accessToken`, clique em **Authorize** e cole o token. A autorização persiste entre recarregamentos.

### Resumo das rotas

Base: `/api` · Autenticação: `Authorization: Bearer <accessToken>` · Valores em **centavos**.

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/health` | Health check |
| `GET` | `/docs` · `/docs/openapi.json` | Swagger UI · especificação OpenAPI 3 |
| `POST` | `/auth/register` | Cadastro (cria categorias e conta padrão) |
| `POST` | `/auth/login` | Login |
| `POST` | `/auth/refresh` | Novo access token (cookie de refresh) |
| `POST` | `/auth/logout` | Revoga o refresh token |
| `POST` | `/auth/password` | Troca de senha (encerra outras sessões) |
| `GET` `PATCH` `DELETE` | `/me` | Perfil / excluir conta (`{ password }`) |
| `GET` `POST` | `/accounts` | Listar (`?includeArchived=true`) / criar |
| `GET` `PATCH` `DELETE` | `/accounts/:id` | Detalhe com saldo / editar / excluir |
| `GET` `POST` | `/categories` | Listar (`?type=INCOME\|EXPENSE`) / criar |
| `PATCH` `DELETE` | `/categories/:id` | Editar / excluir |
| `GET` | `/transactions` | Lista paginada + resumo. Filtros: `page`, `pageSize`, `month=YYYY-MM`, `from`, `to`, `type`, `accountId`, `categoryId`, `paid`, `search`, `sort`, `order` |
| `GET` | `/transactions/export` | CSV com os mesmos filtros |
| `POST` | `/transactions` | Criar (opcional `recurrence: { mode: "REPEAT"\|"INSTALLMENTS", count }`) |
| `GET` `PATCH` | `/transactions/:id` | Detalhe / editar |
| `DELETE` | `/transactions/:id?scope=single\|series` | Excluir um ou a série inteira |
| `GET` | `/accounts/{id}/statements` | Faturas do cartão (anteriores, aberta e futuras) |
| `GET` | `/accounts/{id}/statements/{month}` | Detalhe da fatura com compras e pagamentos |
| `POST` | `/accounts/{id}/statements/{month}/pay` | Pagar fatura (total ou parcial) |
| `GET` `POST` | `/budgets` | Listar do mês (`?month=`) / criar ou atualizar (upsert) |
| `POST` | `/budgets/copy` | Copiar `{ from, to }` |
| `PATCH` `DELETE` | `/budgets/:id` | Editar / remover |
| `GET` `POST` | `/goals` | Listar / criar |
| `PATCH` `DELETE` | `/goals/:id` | Editar / excluir |
| `POST` | `/goals/:id/contribute` | Aporte (`amount > 0`) ou resgate (`amount < 0`) |
| `POST` | `/imports/preview` | Lê um extrato CSV/OFX (como texto) e devolve a prévia com categorias sugeridas e duplicados |
| `POST` | `/imports/commit` | Grava os lançamentos confirmados (ignora os já importados) |
| `GET` | `/forecast?days=&mode=` | Previsão de saldo (`scheduled` ou `average`) |
| `GET` | `/reports/annual?year=` | Relatório anual com comparação ao ano anterior |
| `GET` | `/reports/compare?a=&b=` | Comparar dois meses (`YYYY-MM`) ou anos (`YYYY`) |
| `GET` `POST` | `/category-rules` | Listar (com contagem de correspondências) / criar (`applyToExisting`) |
| `POST` | `/category-rules/preview` | Simular uma regra sem gravar |
| `PATCH` `DELETE` | `/category-rules/{id}` | Editar / excluir |
| `POST` | `/category-rules/{id}/apply` | Recategorizar lançamentos existentes |
| `GET` | `/categorization/suggest?description=&type=` | Sugerir categoria para uma descrição |
| `GET` | `/bank-connections` | Bancos conectados, contas e destino de cada uma (`enabled: false` sem credenciais) |
| `POST` | `/bank-connections/connect-token` | Token do widget Pluggy Connect (`connectionId` para reconectar) |
| `POST` | `/bank-connections` | Registrar o item criado no widget e importar os lançamentos |
| `PATCH` | `/bank-connections/accounts/{id}` | Escolher a conta do FinTrack que recebe os lançamentos (ou `null` para ignorar) |
| `POST` | `/bank-connections/{id}/sync` · `/{id}/refresh` | Sincronizar (refresh pede dados novos ao banco antes) |
| `DELETE` | `/bank-connections/{id}` | Desconectar (revoga na Pluggy, mantém os lançamentos) |
| `POST` | `/bank-connections/webhook?token=` | Webhook da Pluggy (sem JWT; autenticado pelo token) |
| `GET` | `/push/public-key` | Chave pública VAPID (`enabled: false` sem configuração) |
| `GET` `POST` `DELETE` | `/push/subscriptions` | Dispositivos com push / ativar / desativar |
| `POST` | `/push/test` | Enviar notificação de teste |
| `GET` | `/notifications` | Contas vencidas e a vencer, com resumo e contador de não lidas |
| `POST` | `/notifications/{id}/read` · `/notifications/read-all` | Marcar como lida(s) |
| `GET` | `/dashboard?month=` | Visão geral do mês |
| `GET` | `/dashboard/evolution?month=&months=` | Série mensal de receitas/despesas |
| `GET` | `/dashboard/expenses-by-category?month=` | Despesas agrupadas por categoria |

Exemplo:

```bash
curl -X POST http://localhost:3333/api/transactions \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"type":"EXPENSE","description":"Notebook","amount":450000,"date":"2026-01-10","accountId":"…","categoryId":"…","recurrence":{"mode":"INSTALLMENTS","count":10}}'
```

## 🧪 Testes

**API — 132 testes** (integração com banco real + unitários das regras puras):
- **Autenticação e segurança:** cadastro, login, validação de senha, rotação e reuso de refresh token, logout, troca de senha, isolamento entre usuários
- **Finanças:** saldos com transferências e pendentes, regras de lançamentos, parcelamento (31/jan → 28/fev, distribuição de centavos), filtros, paginação, ordenação, CSV, orçamentos, metas e dashboard
- **Importação:** 40 casos de parsing (valores, datas, aspas, extratos de bancos diferentes, OFX SGML/XML), prévia, sugestão de categoria, duplicados, reimportação idempotente, mapeamento manual e limites
- **Regras de categorização:** correspondência e especificidade, simulação, aplicação, prioridade sobre histórico/palavra-chave e uso na importação
- **Previsão:** saldo inicial sem cartões, pendências e atrasadas, faturas (inclusive parcelas futuras), transferências sem contar em dobro, modo média e validações
- **Relatórios:** totais e variação anual, categorias por mês, média do ano corrente, comparação de meses e anos
- **Faturas:** ciclo (fechamento no mesmo mês ou no seguinte, virada de ano), compras na borda do fechamento, estornos, parcelas, status, pagamento total/parcial e validações
- **Alertas:** orçamento no percentual configurado → estourado → resolvido ao aumentar o limite; só o mês atual; saldo previsto negativo com valor atualizado sem duplicar e resolvido ao agendar receita; preferências e textos do push
- **Notificações e push:** janela de antecedência, contas e faturas, idempotência com sincronizações concorrentes, envio único, resumo, assinaturas expiradas (410) e falhas de rede (com `web-push` simulado)
- **Conexão bancária** (com servidor falso da Pluggy): token do widget com webhook e modo de reconexão, importação com categorias, transferência da fatura, parcelas e saldos iguais aos do banco, idempotência, pendentes que efetivam ou somem, edições do usuário preservadas, conta ignorada/religada, webhook autenticado que não confia no corpo, reautenticação na Pluggy, erros do provedor e isolamento entre usuários
- **Documentação:** especificação OpenAPI validada, segurança das rotas e exemplos executáveis

**End-to-end (Playwright) — 70 testes:**
- **Autenticação:** cadastro, validação de formulário, login, erro de senha, sessão mantida após recarregar, logout, proteção de rotas e 404
- **Dashboard:** indicadores, gráficos, orçamentos, navegação entre meses, tema escuro persistente e link para o Swagger
- **Lançamentos:** criação pelo dashboard, validação, parcelamento com exclusão da série, filtros e busca refletidos na URL, edição, alternância de situação, ordenação e download do CSV
- **Contas e categorias:** saldos após transferência, transferência para a própria conta bloqueada, arquivamento, exclusão e categoria nova usada num lançamento
- **Orçamentos e metas:** percentual gasto, alerta de limite estourado, cópia do mês anterior, aportes, resgate inválido e meta concluída
- **Faturas:** configuração do cartão no formulário, fatura fechada com pagamento total e parcial, saldo da conta pagadora, cartão sem ciclo e atalho "Pagar fatura" pelo sino
- **Alertas:** orçamento a 85% e estourado (lançado pela interface) com atalho para Orçamentos, saldo previsto negativo com atalho para a previsão e preferências no perfil
- **Previsão:** aviso de saldo negativo, indicadores, eventos agrupados por dia com link, horizonte e modo média na URL e resumo no dashboard
- **Relatórios:** indicadores e variação vs. ano anterior, destaques, tabela categoria × mês, alternância receitas/despesas, exportação CSV, estado vazio e comparação de anos e meses
- **Regras:** criação com simulação, recategorização dos existentes, aplicar depois, editar e excluir; sugestão no formulário sem sobrescrever a escolha do usuário; regra criada pela prévia da importação
- **Importação:** OFX com revisão (editar descrição, trocar categoria, desmarcar) e reenvio sem duplicar; CSV com mapeamento manual de colunas; fatura de cartão com inversão de sinais; arquivo em windows-1252; avisos de linhas ignoradas
- **Conexão bancária** (widget substituído por um dublê e Pluggy falsa como servidor): conectar e conferir contas criadas, saldos e lançamentos; gasto novo chegando ao sincronizar sem duplicar; ignorar conta; desconectar mantendo o histórico; consentimento expirado com reconexão em modo de atualização
- **Notificações:** contador no sino, aviso no dashboard, pagar pela notificação, marcar como lidas, abrir o lançamento, fechar com Esc/clique fora, preferências de antecedência e notificações do navegador sem repetição
- **PWA e push:** manifest e ícones, abrir offline pelo cache e retomar quando a rede volta, aviso de conexão perdida, botão de instalar, ativar/desativar push e **mensagem push entregue ao service worker** (via protocolo do Chrome) exibindo a notificação
- **Perfil:** troca de nome, troca de senha e exclusão de conta
- **Mobile (Pixel 7):** sem rolagem horizontal em nenhuma página, menu lateral, lista no lugar da tabela, importação pelo celular e painel de notificações

No CI, o job E2E roda depois dos jobs da API e do frontend.

## 🗺️ Próximos passos (ideias)

- Lembretes por e-mail (resumo diário)
- Recuperação de senha por e-mail
- Tipos do frontend gerados a partir do OpenAPI

## 📄 Licença

MIT
