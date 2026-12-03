import { and, count, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Clock } from '../clock.js';
import type { Database } from '../db/client.js';
import { notifications } from '../db/tables/notifications.js';
import { AppError } from '../http/errors.js';
import { msg } from '../i18n/messages.pt-BR.js';

export interface NotificationView {
  id: string;
  companyId: string | null;
  kind: string;
  message: string;
  createdAt: string;
  readAt: string | null;
}

export interface NewNotification {
  kind: string;
  companyId?: string | null;
  messagePt: string;
}

export class NotificationService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async create(tenantId: string, n: NewNotification): Promise<string> {
    const [row] = await this.db
      .insert(notifications)
      .values({
        tenantId,
        kind: n.kind,
        companyId: n.companyId ?? null,
        messagePt: n.messagePt,
        createdAt: this.clock.now(),
      })
      .returning({ id: notifications.id });
    return row!.id;
  }

  async createOnce(tenantId: string, n: NewNotification): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId + n.kind}))`);
      const companyMatch =
        n.companyId == null
          ? isNull(notifications.companyId)
          : eq(notifications.companyId, n.companyId);
      const [existing] = await tx
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.tenantId, tenantId),
            eq(notifications.kind, n.kind),
            companyMatch,
            eq(notifications.messagePt, n.messagePt),
          ),
        )
        .limit(1);
      if (existing) return false;
      await tx.insert(notifications).values({
        tenantId,
        kind: n.kind,
        companyId: n.companyId ?? null,
        messagePt: n.messagePt,
        createdAt: this.clock.now(),
      });
      return true;
    });
  }

  async list(
    tenantId: string,
    q: { unreadOnly?: boolean; page: number; pageSize: number },
  ): Promise<{ items: NotificationView[]; total: number; unreadCount: number }> {
    const base = eq(notifications.tenantId, tenantId);
    const where = q.unreadOnly ? and(base, isNull(notifications.readAt)) : base;
    const rows = await this.db
      .select()
      .from(notifications)
      .where(where)
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize);
    const [totals] = await this.db.select({ n: count() }).from(notifications).where(where);
    const [unread] = await this.db
      .select({ n: count() })
      .from(notifications)
      .where(and(base, isNull(notifications.readAt)));
    return {
      items: rows.map((r) => ({
        id: r.id,
        companyId: r.companyId,
        kind: r.kind,
        message: r.messagePt,
        createdAt: r.createdAt.toISOString(),
        readAt: r.readAt?.toISOString() ?? null,
      })),
      total: totals!.n,
      unreadCount: unread!.n,
    };
  }

  async markRead(tenantId: string, id: string): Promise<void> {
    const [row] = await this.db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.tenantId, tenantId), eq(notifications.id, id)))
      .limit(1);
    if (!row) throw new AppError('NOT_FOUND', msg('notifications.notFound'), 404);
    await this.db
      .update(notifications)
      .set({ readAt: this.clock.now(), updatedAt: this.clock.now() })
      .where(
        and(
          eq(notifications.tenantId, tenantId),
          eq(notifications.id, id),
          isNull(notifications.readAt),
        ),
      );
  }
}
