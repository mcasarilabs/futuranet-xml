import { PRODUCT_NAME } from './shared/brand';
import { t } from './shared/messages';

/** Baseline placeholder. The real app shell is built in Milestone 5. */
export function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-page font-sans text-slate-900">
      <div className="rounded-card border border-card-border bg-card p-8 shadow-card">
        <h1 className="text-2xl font-bold">{PRODUCT_NAME}</h1>
        <p className="mt-2 text-sm text-slate-600">{t('baseline.ready')}</p>
      </div>
    </main>
  );
}
