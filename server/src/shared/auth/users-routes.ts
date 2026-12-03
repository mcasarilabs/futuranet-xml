import type { FastifyInstance } from 'fastify';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { users } from '../db/tables/users.js';
import { AppError } from '../http/errors.js';
import { msg } from '../i18n/messages.pt-BR.js';
import type { ModuleDeps } from '../module.js';
import { requireAdmin } from './auth-plugin.js';
import { hashPassword } from './password.js';
import { revokeAllForUser } from './session-service.js';

export interface UserView {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  disabledAt: string | null;
  createdAt: string;
}

const toView = (u: typeof users.$inferSelect): UserView => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  disabledAt: u.disabledAt?.toISOString() ?? null,
  createdAt: u.createdAt.toISOString(),
});

const createBody = z.object({
  email: z.string().trim().toLowerCase().min(3),
  name: z.string().trim().min(1),
  password: z.string(),
  role: z.enum(['admin', 'member']),
});
const patchBody = z.object({
  name: z.string().trim().min(1).optional(),
  role: z.enum(['admin', 'member']).optional(),
  disabled: z.boolean().optional(),
  password: z.string().optional(),
});
const idParams = z.object({ id: z.uuid() });

const checkPassword = (password: string): void => {
  if (password.length < 10) {
    throw new AppError('VALIDATION_FAILED', msg('users.passwordTooShort'), 400);
  }
};

export async function registerUserRoutes(app: FastifyInstance, deps: ModuleDeps): Promise<void> {
  const { db, clock } = deps;

  app.get('/', async (request) => {
    const { tenantId } = requireAdmin(request);
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.tenantId, tenantId))
      .orderBy(asc(users.name));
    return { items: rows.map(toView) };
  });

  app.post('/', { schema: { body: createBody } }, async (request, reply) => {
    const { tenantId } = requireAdmin(request);
    const body = createBody.parse(request.body);
    checkPassword(body.password);
    try {
      const [row] = await db
        .insert(users)
        .values({
          tenantId,
          kind: 'CUSTOMER',
          email: body.email,
          name: body.name,
          role: body.role,
          passwordHash: await hashPassword(body.password),
        })
        .returning();
      return reply.code(201).send(toView(row!));
    } catch (error) {
      if (
        (error as { code?: string; cause?: { code?: string } }).code === '23505' ||
        (error as { cause?: { code?: string } }).cause?.code === '23505'
      ) {
        throw new AppError('CONFLICT', msg('users.emailTaken'), 409);
      }
      throw error;
    }
  });

  app.patch('/:id', { schema: { params: idParams, body: patchBody } }, async (request) => {
    const { tenantId, user: actor } = requireAdmin(request);
    const { id } = idParams.parse(request.params);
    const body = patchBody.parse(request.body);
    const [existing] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.tenantId, tenantId)))
      .limit(1);
    if (!existing) throw new AppError('NOT_FOUND', msg('users.notFound'), 404);
    if (id === actor.id && (body.role === 'member' || body.disabled === true)) {
      throw new AppError('VALIDATION_FAILED', msg('users.cannotDemoteSelf'), 400);
    }
    const patch: Partial<typeof users.$inferInsert> = { updatedAt: clock.now() };
    if (body.name !== undefined) patch.name = body.name;
    if (body.role !== undefined) patch.role = body.role;
    if (body.password !== undefined) {
      checkPassword(body.password);
      patch.passwordHash = await hashPassword(body.password);
    }
    if (body.disabled !== undefined) patch.disabledAt = body.disabled ? clock.now() : null;
    const [row] = await db
      .update(users)
      .set(patch)
      .where(and(eq(users.id, id), eq(users.tenantId, tenantId)))
      .returning();
    if (body.disabled === true) await revokeAllForUser(db, id);
    return toView(row!);
  });
}
