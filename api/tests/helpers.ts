import request from 'supertest';
import { createApp } from '../src/app.js';

export const app = createApp();

let counter = 0;

export async function createUser(overrides: Partial<{ name: string; email: string; password: string }> = {}) {
  counter += 1;
  const body = {
    name: 'Teste',
    email: `user${counter}-${Date.now()}@test.dev`,
    password: 'senha1234',
    ...overrides,
  };
  const res = await request(app).post('/api/auth/register').send(body).expect(201);
  const token: string = res.body.accessToken;
  const cookie = res.headers['set-cookie'] as unknown as string[];
  const auth = { Authorization: `Bearer ${token}` };

  const [accounts, categories] = await Promise.all([
    request(app).get('/api/accounts').set(auth),
    request(app).get('/api/categories').set(auth),
  ]);

  return {
    ...body,
    user: res.body.user,
    token,
    cookie,
    auth,
    wallet: accounts.body[0] as { id: string },
    category: (name: string) => categories.body.find((c: { name: string }) => c.name === name) as { id: string },
  };
}
