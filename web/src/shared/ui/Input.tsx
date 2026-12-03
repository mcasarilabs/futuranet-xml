import clsx from 'clsx';
import { forwardRef, useId, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react';

const FIELD =
  'w-full rounded-lg border border-card-border bg-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary read-only:bg-slate-50';

interface FieldMeta {
  label: string;
  error?: string | null;
  hint?: string;
}

function Described({ id, meta }: { id: string; meta: FieldMeta }) {
  if (meta.error) {
    return (
      <p id={id} className="mt-1 text-xs text-status-danger-fg">
        {meta.error}
      </p>
    );
  }
  if (meta.hint) {
    return (
      <p id={id} className="mt-1 text-xs text-slate-500">
        {meta.hint}
      </p>
    );
  }
  return null;
}

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & FieldMeta
>(function Input({ label, error, hint, className, ...rest }, ref) {
  const id = useId();
  const describedBy = error || hint ? `${id}-desc` : undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <input
        {...rest}
        ref={ref}
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className={clsx(FIELD, className)}
      />
      <Described id={`${id}-desc`} meta={{ label, error, hint }} />
    </div>
  );
});

export function Select({
  label,
  options,
  error,
  hint,
  className,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> &
  FieldMeta & { options: { value: string; label: string }[] }) {
  const id = useId();
  const describedBy = error || hint ? `${id}-desc` : undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <select
        {...rest}
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className={clsx(FIELD, className)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <Described id={`${id}-desc`} meta={{ label, error, hint }} />
    </div>
  );
}
