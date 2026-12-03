import clsx from 'clsx';
import { useId } from 'react';

export function Switch(props: {
  label: string;
  description?: string;
  checked: boolean;
  onChange(next: boolean): void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={props.checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={props.description ? `${id}-desc` : undefined}
        disabled={props.disabled}
        onClick={() => props.onChange(!props.checked)}
        className={clsx(
          'relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50',
          props.checked ? 'bg-primary' : 'bg-slate-300',
        )}
      >
        <span
          className={clsx(
            'inline-block h-5 w-5 rounded-full bg-white shadow transition-transform',
            props.checked ? 'translate-x-5' : 'translate-x-0.5',
          )}
        />
      </button>
      <div>
        <span id={`${id}-label`} className="text-sm font-medium text-slate-800">
          {props.label}
        </span>
        {props.description ? (
          <p id={`${id}-desc`} className="text-xs text-slate-500">
            {props.description}
          </p>
        ) : null}
      </div>
    </div>
  );
}
