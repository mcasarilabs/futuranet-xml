import { t } from '../messages';

export class ApiError extends Error {
  override name = 'ApiError';

  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const BASE = '/api';

async function request(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, credentials: 'same-origin' });
  } catch {
    throw new ApiError(t('errors.network'), 'NETWORK', 0);
  }
  if (res.ok) return res;
  try {
    const body = (await res.json()) as {
      error?: { code?: string; message?: string; details?: Record<string, unknown> };
    };
    if (body.error?.message) {
      throw new ApiError(
        body.error.message,
        body.error.code ?? 'INTERNAL',
        res.status,
        body.error.details,
      );
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
  }
  throw new ApiError(t('errors.unexpected'), 'INTERNAL', res.status);
}

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function apiGet<T>(
  path: string,
  query?: Record<string, string | number | boolean | undefined>,
): Promise<T> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const qs = params.toString();
  return parse<T>(await request(qs ? `${path}?${qs}` : path, { method: 'GET' }));
}

export async function apiSend<T = void>(
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  return parse<T>(
    await request(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    }),
  );
}

export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  return parse<T>(await request(path, { method: 'POST', body: form }));
}

export async function apiDownload(path: string, body: unknown, fileName: string): Promise<void> {
  const res = await request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
