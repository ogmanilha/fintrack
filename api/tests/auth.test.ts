import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createUser } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';

describe('Auth', () => {
  it('registra usuário com categorias e conta padrão', async () => {
    const u = await createUser();
    expect(u.user.email).toBe(u.email);
    expect(u.user).not.toHaveProperty('passwordHash');
    expect(u.cookie[0]).toMatch(/ft_refresh=.+HttpOnly/);
    const cats = await request(app).get('/api/categories').set(u.auth);
    expect(cats.body.length).toBeGreaterThan(5);
    expect(u.wallet).toBeDefined();
  });

  it('rejeita e-mail duplicado', async () => {
    const u = await createUser();
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Outro', email: u.email, password: 'senha1234' });
    expect(res.status).toBe(409);
  });

  it('valida senha fraca', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Ana', email: 'ana@test.dev', password: '123' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('faz login e rejeita senha errada', async () => {
    const u = await createUser();
    await request(app).post('/api/auth/login').send({ email: u.email, password: u.password }).expect(200);
    const bad = await request(app).post('/api/auth/login').send({ email: u.email, password: 'errada123' });
    expect(bad.status).toBe(401);
  });

  it('protege rotas sem token', async () => {
    await request(app).get('/api/accounts').expect(401);
    await request(app).get('/api/accounts').set('Authorization', 'Bearer invalido').expect(401);
  });

  it('rotaciona refresh token e detecta reuso', async () => {
    const u = await createUser();
    const first = await request(app).post('/api/auth/refresh').set('Cookie', u.cookie).expect(200);
    expect(first.body.accessToken).toBeTruthy();
    const newCookie = first.headers['set-cookie'] as unknown as string[];

    // Token antigo reutilizado depois da janela de tolerância = provável roubo: revoga todas as sessões
    await prisma.refreshToken.updateMany({
      where: { userId: u.user.id, rotatedAt: { not: null } },
      data: { rotatedAt: new Date(Date.now() - 120_000) },
    });
    await request(app).post('/api/auth/refresh').set('Cookie', u.cookie).expect(401);
    await request(app).post('/api/auth/refresh').set('Cookie', newCookie).expect(401);
  });

  it('tolera o reuso de um token recém-trocado (resposta perdida)', async () => {
    const u = await createUser();
    // 1º refresh: o servidor troca o token, mas imagine que a resposta não chegou ao navegador
    const lost = await request(app).post('/api/auth/refresh').set('Cookie', u.cookie).expect(200);
    const lostCookie = lost.headers['set-cookie'] as unknown as string[];

    // O navegador tenta de novo com o token antigo, segundos depois: continua logado
    const retry = await request(app).post('/api/auth/refresh').set('Cookie', u.cookie).expect(200);
    const retryCookie = retry.headers['set-cookie'] as unknown as string[];
    expect(retry.body.user.email).toBe(u.email);

    // Nada foi revogado em cascata: os tokens emitidos seguem válidos
    await request(app).post('/api/auth/refresh').set('Cookie', retryCookie).expect(200);
    await request(app).post('/api/auth/refresh').set('Cookie', lostCookie).expect(200);
  });

  it('logout revoga o refresh token (sem janela de tolerância)', async () => {
    const u = await createUser();
    await request(app).post('/api/auth/logout').set('Cookie', u.cookie).expect(204);
    await request(app).post('/api/auth/refresh').set('Cookie', u.cookie).expect(401);
  });

  it('altera a senha', async () => {
    const u = await createUser();
    await request(app)
      .post('/api/auth/password')
      .set(u.auth)
      .send({ currentPassword: 'errada', newPassword: 'nova12345' })
      .expect(401);
    await request(app)
      .post('/api/auth/password')
      .set(u.auth)
      .send({ currentPassword: u.password, newPassword: 'nova12345' })
      .expect(204);
    await request(app).post('/api/auth/login').send({ email: u.email, password: 'nova12345' }).expect(200);
  });
});
