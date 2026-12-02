import { afterEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { AppError, registerErrorHandler } from '../../../src/shared/http/errors.js';

let app: FastifyInstance | undefined;

async function build(): Promise<FastifyInstance> {
  const instance = Fastify({ logger: false });
  app = instance;
  registerErrorHandler(instance);
  instance.get('/locked', async () => {
    throw new AppError('COMPANY_LOCKED', 'Bloqueado', 409, { until: '2026-11-27T13:05:00.000Z' });
  });
  instance.get('/plain', async () => {
    throw new AppError('NOT_FOUND', 'Recurso não encontrado.', 404);
  });
  instance.get('/boom', async () => {
    throw new Error('database password leaked');
  });
  instance.post(
    '/validated',
    {
      schema: {
        body: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } },
      },
    },
    async () => ({ ok: true }),
  );
  await instance.ready();
  return instance;
}

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('AppError', () => {
  it('exposes code, status and details', () => {
    const error = new AppError('QUOTA_EXCEEDED', 'Limite', 429, { used: 18 });
    expect(error).toBeInstanceOf(Error);
    expect([error.code, error.status, error.details, error.message]).toEqual([
      'QUOTA_EXCEEDED',
      429,
      { used: 18 },
      'Limite',
    ]);
  });
});

describe('registerErrorHandler', () => {
  it('renders an AppError as the error envelope with details', async () => {
    const res = await (await build()).inject({ method: 'GET', url: '/locked' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({
      error: {
        code: 'COMPANY_LOCKED',
        message: 'Bloqueado',
        details: { until: '2026-11-27T13:05:00.000Z' },
      },
    });
  });

  it('omits details when the AppError has none', async () => {
    const res = await (await build()).inject({ method: 'GET', url: '/plain' });
    expect(res.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' },
    });
  });

  it('hides unexpected errors behind INTERNAL', async () => {
    const res = await (await build()).inject({ method: 'GET', url: '/boom' });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({
      error: { code: 'INTERNAL', message: 'Erro interno. Tente novamente em instantes.' },
    });
    expect(res.body).not.toContain('password');
  });

  it('maps schema validation failures to VALIDATION_FAILED', async () => {
    const res = await (await build()).inject({ method: 'POST', url: '/validated', payload: {} });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_FAILED');
    expect(res.json().error.message).toBe(
      'Dados inválidos. Verifique os campos e tente novamente.',
    );
  });

  it('renders unknown routes as NOT_FOUND', async () => {
    const res = await (await build()).inject({ method: 'GET', url: '/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' },
    });
  });
});
