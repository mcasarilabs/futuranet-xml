import { eq } from 'drizzle-orm';
import type { Clock } from '../clock.js';
import type { Database } from '../db/client.js';
import { tenantSettings } from '../db/tables/tenant-settings.js';

export interface TenantSettingsView {
  manualCiencia: boolean;
}

export class SettingsService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async get(tenantId: string): Promise<TenantSettingsView> {
    const [row] = await this.db
      .select({ manualCiencia: tenantSettings.manualCiencia })
      .from(tenantSettings)
      .where(eq(tenantSettings.tenantId, tenantId))
      .limit(1);
    return { manualCiencia: row?.manualCiencia ?? false };
  }

  async update(tenantId: string, patch: TenantSettingsView): Promise<TenantSettingsView> {
    await this.db
      .insert(tenantSettings)
      .values({ tenantId, manualCiencia: patch.manualCiencia })
      .onConflictDoUpdate({
        target: tenantSettings.tenantId,
        set: { manualCiencia: patch.manualCiencia, updatedAt: this.clock.now() },
      });
    return this.get(tenantId);
  }
}
