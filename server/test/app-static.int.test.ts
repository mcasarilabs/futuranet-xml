import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from './support/http.js';

function makeDist(): string {
  const dir = mkdtempSync(join(tmpdir(), 'gx-web-'));
  writeFileSync(
    join(dir, 'index.html'),
    '<!doctype html><html><body><div id="root"></div></body></html>',
  );
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets', 'app.js'), 'console.log("ok")');
  return dir;
}

describe('SPA static serving', () => {
  let t: TestApp;
  afterEach(() => t.close());

  it('serves index.html for / and for client routes, and real assets', async () => {
    t = await buildTestApp({ webDistDir: makeDist() });
    for (const url of ['/', '/painel', '/xml-manager/explorador']) {
      const res = await t.app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.body).toContain('id="root"');
    }
    const js = await t.app.inject({ method: 'GET', url: '/assets/app.js' });
    expect(js.statusCode).toBe(200);
    expect(js.body).toBe('console.log("ok")');
  });

  it('unknown /api routes stay JSON 404', async () => {
    t = await buildTestApp({ webDistDir: makeDist() });
    const res = await t.app.inject({ method: 'GET', url: '/api/nao-existe' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' },
    });
  });

  it('without a web build every unknown URL is JSON 404', async () => {
    t = await buildTestApp();
    expect((await t.app.inject({ method: 'GET', url: '/painel' })).json().error.code).toBe(
      'NOT_FOUND',
    );
  });
});
