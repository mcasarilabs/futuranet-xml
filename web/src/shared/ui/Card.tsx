import clsx from 'clsx';
import { useId, type ReactNode } from 'react';

export function Card(props: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  const classes = clsx(
    'bg-card border border-card-border rounded-card shadow-card p-5',
    props.className,
  );
  if (!props.title) return <div className={classes}>{props.children}</div>;
  return (
    <section aria-labelledby={id} className={classes}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={id} className="text-base font-semibold text-slate-900">
          {props.title}
        </h2>
        {props.action}
      </div>
      {props.children}
    </section>
  );
}
