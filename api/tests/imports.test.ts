import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createUser } from './helpers.js';

const fixture = (name: string) => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

type PreviewRow = { date: string; description: string; amount: number; type: string; categoryId: string | null; externalId: string; status: string };

function preview(u: Awaited<ReturnType<typeof createUser>>, content: string, extra: object = {}) {
  return request(app).post('/api/imports/preview').set(u.auth).send({ accountId: u.wallet.id, content, ...extra });
}

const toCommit = (rows: PreviewRow[]) =>
  rows.map(({ date, description, amount, type, categoryId, externalId }) => ({ date, description, amount, type, categoryId, externalId }));

describe('Importação de extratos', () => {
  it('gera prévia de CSV com categorias sugeridas e resumo', async () => {
    const u = await createUser();
    const res = await preview(u, fixture('nubank-conta.csv'), { filename: 'nubank.csv' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      format: 'CSV',
      filename: 'nubank.csv',
      account: { id: u.wallet.id, name: 'Carteira' },
      summary: { total: 4, new: 4, duplicate: 0, imported: 0, income: 850000, expense: 129180 },
    });
    const byDesc = (d: string) => res.body.rows.find((r: PreviewRow) => r.description.includes(d));
    expect(byDesc('Salário')).toMatchObject({ type: 'INCOME', amount: 850000, categoryId: u.category('Salário').id });
    expect(byDesc('IFOOD')).toMatchObject({ type: 'EXPENSE', categoryId: u.category('Alimentação').id });
    expect(byDesc('ALUGUEL')).toMatchObject({ categoryId: u.category('Moradia').id });
  });

  it('importa, atualiza o saldo e não duplica ao reimportar o mesmo arquivo', async () => {
    const u = await createUser();
    const first = await preview(u, fixture('banco-sgml.ofx'));
    const commit = await request(app)
      .post('/api/imports/commit')
      .set(u.auth)
      .send({ accountId: u.wallet.id, rows: toCommit(first.body.rows) })
      .expect(201);
    expect(commit.body).toEqual({ imported: 3, skipped: 0 });

    const account = await request(app).get(`/api/accounts/${u.wallet.id}`).set(u.auth);
    expect(account.body.balance).toBe(350000 - 8990 - 3210);

    // Segunda prévia marca tudo como já importado
    const again = await preview(u, fixture('banco-sgml.ofx'));
    expect(again.body.summary).toMatchObject({ new: 0, imported: 3 });

    // E mesmo forçando o commit, a restrição única impede duplicar
    const forced = await request(app)
      .post('/api/imports/commit')
      .set(u.auth)
      .send({ accountId: u.wallet.id, rows: toCommit(again.body.rows) })
      .expect(201);
    expect(forced.body).toEqual({ imported: 0, skipped: 3 });
  });

  it('marca como possível duplicado o lançamento já digitado manualmente', async () => {
    const u = await createUser();
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'EXPENSE', description: 'Netflix', amount: 8990, date: '2026-11-02T12:00:00.000Z', accountId: u.wallet.id, categoryId: u.category('Assinaturas').id })
      .expect(201);

    const res = await preview(u, fixture('banco-sgml.ofx'));
    expect(res.body.summary).toMatchObject({ new: 2, duplicate: 1 });
    expect(res.body.rows[0]).toMatchObject({ description: 'NETFLIX.COM', status: 'duplicate' });
  });

  it('aprende a categoria com lançamentos anteriores de descrição parecida', async () => {
    const u = await createUser();
    await request(app)
      .post('/api/transactions')
      .set(u.auth)
      .send({ type: 'EXPENSE', description: 'PIX ENVIADO; JOAO', amount: 100, date: '2026-10-01', accountId: u.wallet.id, categoryId: u.category('Lazer').id })
      .expect(201);

    const res = await preview(u, fixture('itau-extrato.csv'));
    const pix = res.body.rows.find((r: PreviewRow) => r.description.startsWith('PIX'));
    expect(pix.categoryId).toBe(u.category('Lazer').id);
    expect(res.body.warnings).toHaveLength(2);
  });

  it('pede mapeamento manual quando não reconhece as colunas', async () => {
    const u = await createUser();
    const csv = 'quando|o que|quanto\n01/11/2026|Café|-7,50';
    const res = await preview(u, csv);
    expect(res.status).toBe(422);
    expect(res.body.error).toMatchObject({ code: 'CSV_COLUMNS_NOT_FOUND', details: { headers: ['quando', 'o que', 'quanto'] } });

    const mapped = await preview(u, csv, { mapping: { date: 0, description: 1, amount: 2 } }).expect(200);
    expect(mapped.body.rows[0]).toMatchObject({ amount: 750, type: 'EXPENSE' });
  });

  it('valida conta, categorias e tipos no commit', async () => {
    const u = await createUser();
    const other = await createUser();
    const row = { date: '2026-11-01', description: 'X', amount: 100, type: 'EXPENSE', categoryId: u.category('Lazer').id };

    await request(app).post('/api/imports/preview').set(other.auth).send({ accountId: u.wallet.id, content: 'x' }).expect(404);
    await request(app).post('/api/imports/commit').set(other.auth).send({ accountId: u.wallet.id, rows: [row] }).expect(404);

    const mismatch = await request(app)
      .post('/api/imports/commit')
      .set(u.auth)
      .send({ accountId: u.wallet.id, rows: [{ ...row, categoryId: u.category('Salário').id }] });
    expect(mismatch.body.error.code).toBe('CATEGORY_TYPE_MISMATCH');

    const foreign = await request(app)
      .post('/api/imports/commit')
      .set(u.auth)
      .send({ accountId: u.wallet.id, rows: [{ ...row, categoryId: other.category('Lazer').id }] });
    expect(foreign.body.error.code).toBe('INVALID_CATEGORY');

    await request(app).post('/api/imports/commit').set(u.auth).send({ accountId: u.wallet.id, rows: [] }).expect(422);
  });

  it('aceita arquivos maiores que o limite padrão de JSON e rejeita acima de 2 MB', async () => {
    const u = await createUser();
    const lines = Array.from({ length: 1500 }, (_, i) => `2026-11-01,Compra número ${i} com descrição longa para ocupar espaço,-1.00`);
    const csv = `date,description,amount\n${lines.join('\n')}`;
    expect(csv.length).toBeGreaterThan(100_000);
    const res = await preview(u, csv).expect(200);
    expect(res.body.summary.total).toBe(1500);

    const huge = await preview(u, 'x'.repeat(2_100_000));
    expect([413, 422]).toContain(huge.status);
  });
});
