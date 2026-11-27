import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createUser } from './helpers.js';
import { ruleMatches, sortRules } from '../src/modules/categorization/matching.js';

type User = Awaited<ReturnType<typeof createUser>>;

async function tx(u: User, description: string, category: string, type = 'EXPENSE') {
  await request(app)
    .post('/api/transactions')
    .set(u.auth)
    .send({ type, description, amount: 1000, date: '2026-11-10', accountId: u.wallet.id, categoryId: u.category(category).id })
    .expect(201);
}

const rule = (u: User, body: object) => request(app).post('/api/category-rules').set(u.auth).send(body);

describe('Correspondência de regras', () => {
  it('compara texto normalizado conforme o tipo', () => {
    expect(ruleMatches({ normalized: 'uber', matchType: 'CONTAINS' }, 'pag uber trip')).toBe(true);
    expect(ruleMatches({ normalized: 'uber', matchType: 'STARTS_WITH' }, 'pag uber trip')).toBe(false);
    expect(ruleMatches({ normalized: 'pag', matchType: 'STARTS_WITH' }, 'pag uber trip')).toBe(true);
    expect(ruleMatches({ normalized: 'netflix com', matchType: 'EQUALS' }, 'netflix com')).toBe(true);
    expect(ruleMatches({ normalized: 'netflix', matchType: 'EQUALS' }, 'netflix com')).toBe(false);
  });

  it('prioriza regras mais específicas', () => {
    const sorted = sortRules([
      { normalized: 'uber', matchType: 'CONTAINS' as const },
      { normalized: 'uber eats', matchType: 'CONTAINS' as const },
      { normalized: 'uber', matchType: 'EQUALS' as const },
    ]);
    expect(sorted.map((r) => `${r.matchType}:${r.normalized}`)).toEqual(['EQUALS:uber', 'CONTAINS:uber eats', 'CONTAINS:uber']);
  });
});

describe('Regras de categorização', () => {
  it('cria, lista com contagens, edita e remove', async () => {
    const u = await createUser();
    await tx(u, 'UBER *TRIP 123', 'Outras despesas');
    await tx(u, 'Uber Eats', 'Alimentação');
    await tx(u, 'Padaria', 'Alimentação');

    const created = await rule(u, { pattern: 'Úber', categoryId: u.category('Transporte').id }).expect(201);
    expect(created.body).toMatchObject({ pattern: 'Úber', matchType: 'CONTAINS', applied: 0, category: { name: 'Transporte' } });
    expect(created.body).not.toHaveProperty('normalized');

    const list = await request(app).get('/api/category-rules').set(u.auth).expect(200);
    expect(list.body[0]).toMatchObject({ matchCount: 2, pendingCount: 2 });

    const upd = await request(app).patch(`/api/category-rules/${created.body.id}`).set(u.auth).send({ matchType: 'STARTS_WITH', pattern: 'uber *trip' }).expect(200);
    expect(upd.body.matchType).toBe('STARTS_WITH');
    const after = await request(app).get('/api/category-rules').set(u.auth);
    expect(after.body[0]).toMatchObject({ pattern: 'uber *trip', matchCount: 1 });

    await request(app).delete(`/api/category-rules/${created.body.id}`).set(u.auth).expect(204);
    expect((await request(app).get('/api/category-rules').set(u.auth)).body).toHaveLength(0);
  });

  it('pré-visualiza e aplica a lançamentos existentes do mesmo tipo', async () => {
    const u = await createUser();
    await tx(u, 'UBER TRIP', 'Outras despesas');
    await tx(u, 'UBER TRIP', 'Transporte');
    await tx(u, 'Reembolso Uber', 'Outras receitas', 'INCOME');

    const body = { pattern: 'uber', categoryId: u.category('Transporte').id };
    const preview = await request(app).post('/api/category-rules/preview').set(u.auth).send(body).expect(200);
    expect(preview.body).toEqual({ matchCount: 2, pendingCount: 1, examples: ['UBER TRIP'] });

    const created = await rule(u, { ...body, applyToExisting: true }).expect(201);
    expect(created.body.applied).toBe(1);

    const list = await request(app).get('/api/transactions?search=uber').set(u.auth);
    const byType = Object.fromEntries(list.body.data.map((t: { type: string; category: { name: string } }) => [t.type, t.category.name]));
    expect(byType).toEqual({ EXPENSE: 'Transporte', INCOME: 'Outras receitas' }); // receita não é afetada

    // Aplicar de novo não muda nada
    const again = await request(app).post(`/api/category-rules/${created.body.id}/apply`).set(u.auth).expect(200);
    expect(again.body).toEqual({ updated: 0 });
  });

  it('valida duplicidade, texto, categoria e isolamento', async () => {
    const u = await createUser();
    const other = await createUser();
    const categoryId = u.category('Lazer').id;
    await rule(u, { pattern: 'Cinema', categoryId }).expect(201);
    await rule(u, { pattern: 'CINEMA', categoryId }).expect(409);
    await rule(u, { pattern: 'cinema', matchType: 'EQUALS', categoryId }).expect(201);
    await rule(u, { pattern: '!!', categoryId }).expect(422);
    await rule(u, { pattern: 'show', categoryId: other.category('Lazer').id }).expect(422);

    const mine = await request(app).get('/api/category-rules').set(u.auth);
    await request(app).delete(`/api/category-rules/${mine.body[0].id}`).set(other.auth).expect(404);
    expect((await request(app).get('/api/category-rules').set(other.auth)).body).toHaveLength(0);
  });

  it('regras são removidas junto com a categoria', async () => {
    const u = await createUser();
    const pets = await request(app).post('/api/categories').set(u.auth).send({ name: 'Pets', type: 'EXPENSE' }).expect(201);
    await rule(u, { pattern: 'petz', categoryId: pets.body.id }).expect(201);
    await request(app).delete(`/api/categories/${pets.body.id}`).set(u.auth).expect(204);
    expect((await request(app).get('/api/category-rules').set(u.auth)).body).toHaveLength(0);
  });

  it('sugere categoria para o formulário com prioridade para regras', async () => {
    const u = await createUser();
    const suggest = (description: string, type = 'EXPENSE') =>
      request(app).get('/api/categorization/suggest').set(u.auth).query({ description, type }).expect(200);

    expect((await suggest('Algo sem pista')).body).toEqual({ categoryId: null, source: null });
    expect((await suggest('IFOOD *LOJA')).body).toMatchObject({ categoryId: u.category('Alimentação').id, source: 'keyword' });

    await tx(u, 'IFOOD *LOJA', 'Lazer');
    expect((await suggest('IFOOD *LOJA')).body).toMatchObject({ categoryId: u.category('Lazer').id, source: 'history' });

    const r = await rule(u, { pattern: 'ifood', categoryId: u.category('Compras').id }).expect(201);
    expect((await suggest('IFOOD *LOJA')).body).toEqual({ categoryId: u.category('Compras').id, source: 'rule', ruleId: r.body.id });
    // Regra de despesa não vale para receita
    expect((await suggest('IFOOD reembolso', 'INCOME')).body.source).not.toBe('rule');
  });

  it('é aplicada na prévia da importação', async () => {
    const u = await createUser();
    await rule(u, { pattern: 'drogasil', categoryId: u.category('Compras').id }).expect(201);
    const content = fs.readFileSync(new URL('./fixtures/banco-sgml.ofx', import.meta.url), 'utf8');
    const res = await request(app).post('/api/imports/preview').set(u.auth).send({ accountId: u.wallet.id, content }).expect(200);
    const drogasil = res.body.rows.find((r: { description: string }) => r.description.startsWith('DROGASIL'));
    expect(drogasil).toMatchObject({ categoryId: u.category('Compras').id, categorySource: 'rule' });
    expect(res.body.rows[0].categorySource).toBe('keyword'); // Netflix
  });
});
