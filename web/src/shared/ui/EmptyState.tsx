import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';

export function EmptyState(props: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <Inbox aria-hidden="true" className="h-8 w-8 text-slate-400" />
      <h3 className="text-base font-semibold text-slate-800">{props.title}</h3>
      {props.description ? <p className="text-sm text-slate-500">{props.description}</p> : null}
      {props.action}
    </div>
  );
}
