import type { FastifyInstance, FastifyRequest } from 'fastify';
import { eq } from 'drizzle-orm';
import rateLimit from '@fastify/rate-limit';
import { z } from 'zod';
import { users } from '../db/tables/users.js';
import { tenants } from '../db/tables/tenants.js';
import { AppError } from '../http/errors.js';
import { msg } from '../i18n/messages.pt-BR.js';
import type { ModuleDeps } from '../module.js';
import { requireUser } from './auth-plugin.js';
import { hashPassword, verifyPassword } from './password.js';
import { SESSION_COOKIE, SessionService } from './session-service.js';

let dummyHash: Promise<string> | undefined;
const getDummyHash = (): Promise<string> =>
  (dummyHash ??= hashPassword('dummy-password-for-timing'));

const loginBody = z.object({
  email: z.string().trim().toLowerCase(),
  password: z.string().min(1),
});

export async function registerAuthRoutes(app: FastifyInstance, deps: ModuleDeps): Promise<void> {
  const sessions = new SessionService(deps.db, deps.clock, deps.config);
  await app.register(rateLimit, { global: false });
  const invalid = () => new AppError('UNAUTHENTICATED', msg('auth.invalidCredentials'), 401);

  app.post(
    '/login',
    {
      schema: { body: loginBody },
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
          hook: 'preHandler',
          keyGenerator: (req: FastifyRequest) =>
            `${req.ip}|${String((req.body as { email?: string } | null)?.email ?? '')
              .trim()
              .toLowerCase()}`,
          errorResponseBuilder: () =>
            new AppError('RATE_LIMITED', msg('auth.tooManyAttempts'), 429),
        },
      },
    },
    async (request, reply) => {
      const { email, password } = loginBody.parse(request.body);
      const [row] = await deps.db
        .select({ user: users, suspendedAt: tenants.suspendedAt })
        .from(users)
        .leftJoin(tenants, eq(tenants.id, users.tenantId))
        .where(eq(users.email, email))
        .limit(1);
      const passwordOk = await verifyPassword(
        row ? row.user.passwordHash : await getDummyHash(),
        password,
      );
      if (!row || !passwordOk || row.user.disabledAt !== null || row.suspendedAt !== null)
        throw invalid();
      const { token, expiresAt } = await sessions.create(row.user.id);
      void reply.setCookie(SESSION_COOKIE, token, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: deps.config.nodeEnv === 'production',
        expires: expiresAt,
      });
      const u = row.user;
      return {
        user: {
          id: u.id,
          kind: u.kind,
          tenantId: u.tenantId,
          role: u.role,
          name: u.name,
          email: u.email,
        },
      };
    },
  );

  app.post('/logout', async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await sessions.revoke(token);
    void reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.code(204).send();
  });

  app.get('/me', async (request) => ({ user: requireUser(request).user }));
}
