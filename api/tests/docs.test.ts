import { describe, expect, it } from 'vitest';
import request from 'supertest';
import SwaggerParser from '@apidevtools/swagger-parser';
import { app } from './helpers.js';

describe('Documentação OpenAPI', () => {
  it('publica uma especificação OpenAPI 3 válida', async () => {
    const res = await request(app).get('/api/docs/openapi.json').expect(200);
    // Lança erro se o documento violar a especificação OpenAPI
    await SwaggerParser.validate(structuredClone(res.body));

    expect(res.body.openapi).toBe('3.0.3');
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining([
        '/auth/login',
        '/accounts/{id}',
        '/transactions',
        '/transactions/export',
        '/budgets/copy',
        '/goals/{id}/contribute',
        '/dashboard',
      ]),
    );
  });

  it('marca rotas protegidas com bearerAuth e as públicas sem segurança', async () => {
    const { body } = await request(app).get('/api/docs/openapi.json');
    expect(body.paths['/accounts'].get.security).toEqual([{ bearerAuth: [] }]);
    expect(body.paths['/auth/login'].post.security).toEqual([]);
  });

  it('o exemplo de login da documentação funciona de verdade', async () => {
    const { body } = await request(app).get('/api/docs/openapi.json');
    const example = body.paths['/auth/register'].post.requestBody.content['application/json'].example;
    await request(app).post('/api/auth/register').send(example).expect(201);
  });

  it('serve a interface do Swagger UI sem autenticação', async () => {
    const res = await request(app).get('/api/docs/').expect(200);
    expect(res.text).toContain('swagger-ui');
  });
});
