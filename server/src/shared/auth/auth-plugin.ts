import cookie from '@fastify/cookie';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AppError } from '../http/errors.js';
import { msg } from '../i18n/messages.pt-BR.js';
import type { ModuleDeps } from '../module.js';
import { type AuthUser, SESSION_COOKIE, SessionService } from './session-service.js';

export type { AuthUser, UserKind, UserRole } from './session-service.js';
export { SESSION_COOKIE } from './session-service.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null;
  }
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ALLOWED_MEDIA_TYPES = new Set(['application/json', 'multipart/form-data']);

/** Registers cookie parsing, session resolution and the content-type CSRF guard on the root app. */
export async function registerAuth(app: FastifyInstance, deps: ModuleDeps): Promise<void> {
  const sessions = new SessionService(deps.db, deps.clock, deps.config);
  await app.register(cookie);
  app.decorateRequest('user', null);

  app.addHook('onRequest', async (request) => {
    const token = request.cookies[SESSION_COOKIE];
    request.user = token ? await sessions.resolve(token) : null;
  });

  app.addHook('onRequest', async (request) => {
    if (!MUTATING.has(request.method)) return;
    const header = request.headers['content-type'];
    if (!header) return;
    const mediaType = header.split(';')[0]!.trim().toLowerCase();
    if (!ALLOWED_MEDIA_TYPES.has(mediaType)) {
      throw new AppError('VALIDATION_FAILED', msg('http.unsupportedContentType'), 415);
    }
  });
}

export function requireUser(request: FastifyRequest): { user: AuthUser } {
  if (!request.user) throw new AppError('UNAUTHENTICATED', msg('errors.unauthenticated'), 401);
  return { user: request.user };
}

export function requireCustomer(request: FastifyRequest): { user: AuthUser; tenantId: string } {
  const { user } = requireUser(request);
  if (user.kind !== 'CUSTOMER' || user.tenantId === null) {
    throw new AppError('FORBIDDEN', msg('errors.forbidden'), 403);
  }
  return { user, tenantId: user.tenantId };
}

export function requireAdmin(request: FastifyRequest): { user: AuthUser; tenantId: string } {
  const result = requireCustomer(request);
  if (result.user.role !== 'admin') throw new AppError('FORBIDDEN', msg('errors.forbidden'), 403);
  return result;
}
