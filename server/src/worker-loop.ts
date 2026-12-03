import type { ModuleDefinition, ModuleDeps } from './shared/module.js';

/** Runs every job of every module sequentially; a failing job is logged and the next one still runs. */
export async function runModuleJobs(
  modules: readonly ModuleDefinition[],
  deps: ModuleDeps,
  workerId: string,
): Promise<void> {
  for (const mod of modules) {
    for (const job of mod.jobs) {
      try {
        await job.run(deps, workerId);
      } catch (err) {
        deps.logger.error({ err, job: job.name }, 'job failed');
      }
    }
  }
}

/**
 * First tick immediately; the next is scheduled (setTimeout, never setInterval) only after the
 * previous one finished, so ticks never overlap. Wall-clock timers are process scheduling,
 * not domain time.
 */
export function startWorker(
  modules: readonly ModuleDefinition[],
  deps: ModuleDeps,
  workerId: string,
): { stop(): Promise<void> } {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let current: Promise<void> = Promise.resolve();

  async function loop(): Promise<void> {
    if (stopped) return;
    current = runModuleJobs(modules, deps, workerId);
    await current;
    if (!stopped) timer = setTimeout(() => void loop(), deps.config.workerTickMs);
  }

  void loop();
  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      await current;
    },
  };
}
