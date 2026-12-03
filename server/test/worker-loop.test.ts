import { afterEach, describe, expect, it, vi } from 'vitest';
import { runModuleJobs, startWorker } from '../src/worker-loop.js';
import type { ModuleDefinition, ModuleDeps } from '../src/shared/module.js';

function fakeDeps() {
  const error = vi.fn();
  return {
    deps: {
      config: { workerTickMs: 5000 },
      logger: { error, info: vi.fn() },
    } as unknown as ModuleDeps,
    error,
  };
}
const mod = (jobs: ModuleDefinition['jobs']): ModuleDefinition => ({
  name: 'test-mod',
  registerRoutes: async () => {},
  jobs,
});

describe('worker loop', () => {
  afterEach(() => vi.useRealTimers());

  it('runs every job with deps and workerId and survives a failing job', async () => {
    const { deps, error } = fakeDeps();
    const seen: string[] = [];
    const boom = new Error('boom');
    await runModuleJobs(
      [
        mod([
          {
            name: 'a',
            run: async () => {
              throw boom;
            },
          },
          {
            name: 'b',
            run: async (d, w) => {
              seen.push(`${d === deps}:${w}`);
            },
          },
        ]),
      ],
      deps,
      'host:1',
    );
    expect(seen).toEqual(['true:host:1']);
    expect(error).toHaveBeenCalledWith({ err: boom, job: 'a' }, 'job failed');
  });

  it('ticks immediately, then every workerTickMs without overlap, and stops cleanly', async () => {
    vi.useFakeTimers();
    const { deps } = fakeDeps();
    let runs = 0;
    const worker = startWorker(
      [
        mod([
          {
            name: 'count',
            run: async () => {
              runs++;
            },
          },
        ]),
      ],
      deps,
      'host:1',
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(runs).toBe(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(runs).toBe(2);
    await worker.stop();
    await vi.advanceTimersByTimeAsync(20000);
    expect(runs).toBe(2);
  });
});
