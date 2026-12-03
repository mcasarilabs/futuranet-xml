import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Clock } from '../clock.js';
import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/client.js';
import { sessions } from '../db/tables/sessions.js';
import { tenants } from '../db/tables/tenants.js';
import { users } from '../db/tables/users.js';

export const SESSION_COOKIE = 'gx_session';

export type UserKind = 'PLATFORM' | 'CUSTOMER';
export type UserRole = 'admin' | 'member';

export interface AuthUser {
  id: string;
  kind: UserKind;
  tenantId: string | null;
  role: UserRole;
  name: string;
  email: string;
}

const sha256hex = (value: string): string => createHash('sha256').update(value).digest('hex');

export class SessionService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly config: AppConfig,
  ) {}

  private expiry(): Date {
    return new Date(this.clock.now().getTime() + this.config.sessionIdleHours * 3_600_000);
  }

  async create(userId: string): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = this.expiry();
    await this.db.insert(sessions).values({ userId, tokenHash: sha256hex(token), expiresAt });
    return { token, expiresAt };
  }

  async resolve(token: string): Promise<AuthUser | null> {
    const tokenHash = sha256hex(token);
    const [row] = await this.db
      .select({
        sessionId: sessions.id,
        expiresAt: sessions.expiresAt,
        user: users,
        suspendedAt: tenants.suspendedAt,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .leftJoin(tenants, eq(tenants.id, users.tenantId))
      .where(eq(sessions.tokenHash, tokenHash))
      .limit(1);
    if (!row) return null;
    const now = this.clock.now();
    if (row.expiresAt.getTime() <= now.getTime()) {
      await this.db.delete(sessions).where(eq(sessions.id, row.sessionId));
      return null;
    }
    if (row.user.disabledAt !== null || row.suspendedAt !== null) return null;
    await this.db
      .update(sessions)
      .set({ expiresAt: this.expiry(), updatedAt: now })
      .where(eq(sessions.id, row.sessionId));
    const u = row.user;
    return {
      id: u.id,
      kind: u.kind,
      tenantId: u.tenantId,
      role: u.role,
      name: u.name,
      email: u.email,
    };
  }

  async revoke(token: string): Promise<void> {
    await this.db.delete(sessions).where(eq(sessions.tokenHash, sha256hex(token)));
  }
}

export async function revokeAllForUser(db: Database, userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
