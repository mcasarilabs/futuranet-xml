import { vi } from 'vitest';

export interface MockRequest {
  method: string;
  path: string;
  params: Record<string, string>;
  query: URLSearchParams;
  body: unknown;
  headers: Headers;
  credentials: RequestCredentials | undefined;
}

export interface MockResponseSpec {
  __mock: 'response';
  status: number;
  body?: unknown;
}

export type MockHandler = unknown | ((req: MockRequest) => unknown | Promise<unknown>);

export function mockResponse(status: number, body?: unknown): MockResponseSpec {
  return { __mock: 'response', status, body };
}

export function apiError(
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): MockResponseSpec {
  return mockResponse(status, { error: { code, message, details } });
}

function isSpec(v: unknown): v is MockResponseSpec {
  return typeof v === 'object' && v !== null && (v as { __mock?: string }).__mock === 'response';
}

function compile(key: string): { method: string; regex: RegExp; names: string[] } {
  const space = key.indexOf(' ');
  const method = key.slice(0, space);
  const names: string[] = [];
  const pattern = key
    .slice(space + 1)
    .split('/')
    .map((seg) => {
      if (seg.startsWith(':')) {
        names.push(seg.slice(1));
        return '([^/]+)';
      }
      return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { method, regex: new RegExp(`^${pattern}$`), names };
}

export function mockApi(routes: Record<string, MockHandler>) {
  const handlers = new Map<string, MockHandler>(Object.entries(routes));
  const calls: MockRequest[] = [];
  const matched = new Map<MockRequest, string>();

  const impl = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input), 'http://localhost');
    const method = (init.method ?? 'GET').toUpperCase();
    let body: unknown;
    if (init.body instanceof FormData) body = init.body;
    else if (typeof init.body === 'string' && init.body !== '') body = JSON.parse(init.body);
    const req: MockRequest = {
      method,
      path: url.pathname,
      params: {},
      query: url.searchParams,
      body,
      headers: new Headers(init.headers),
      credentials: init.credentials,
    };
    calls.push(req);
    for (const [key, handler] of handlers) {
      const c = compile(key);
      const m = c.regex.exec(url.pathname);
      if (c.method !== method || !m) continue;
      c.names.forEach((n, i) => {
        req.params[n] = decodeURIComponent(m[i + 1]!);
      });
      matched.set(req, key);
      const result = typeof handler === 'function' ? await handler(req) : handler;
      if (result instanceof Response) return result;
      if (isSpec(result)) {
        return new Response(result.status === 204 ? null : JSON.stringify(result.body ?? null), {
          status: result.status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({
        error: { code: 'NOT_FOUND', message: `Unmocked route: ${method} ${url.pathname}` },
      }),
      { status: 404, headers: { 'Content-Type': 'application/json' } },
    );
  };

  vi.stubGlobal('fetch', vi.fn(impl));
  return {
    calls,
    callsTo: (routeKey: string) => calls.filter((c) => matched.get(c) === routeKey),
    set(routeKey: string, handler: MockHandler) {
      handlers.set(routeKey, handler);
    },
  };
}
