import clsx from 'clsx';
import type { ReactNode } from 'react';
import { t } from '../messages';
import { Button } from './Button';

export interface TableColumn<T> {
  key: string;
  header: ReactNode;
  render(row: T): ReactNode;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

const ALIGN = { left: 'text-left', right: 'text-right', center: 'text-center' } as const;

export function Table<T>(props: {
  caption: string;
  columns: TableColumn<T>[];
  rows: T[];
  rowKey(row: T): string;
  emptyMessage?: string;
  isRowSelected?(row: T): boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{props.caption}</caption>
        <thead>
          <tr>
            {props.columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={clsx(
                  'px-3 py-2 font-medium text-slate-500',
                  ALIGN[c.align ?? 'left'],
                  c.className,
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.rows.length === 0 ? (
            <tr className="border-t border-card-border">
              <td colSpan={props.columns.length} className="px-3 py-6 text-center text-slate-500">
                {props.emptyMessage ?? t('common.empty')}
              </td>
            </tr>
          ) : (
            props.rows.map((row) => (
              <tr
                key={props.rowKey(row)}
                className={clsx(
                  'border-t border-card-border',
                  props.isRowSelected?.(row) && 'bg-slate-50',
                )}
              >
                {props.columns.map((c) => (
                  <td
                    key={c.key}
                    className={clsx('px-3 py-2', ALIGN[c.align ?? 'left'], c.className)}
                  >
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination(props: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange(page: number): void;
}) {
  const pages = Math.ceil(props.total / props.pageSize);
  if (props.total <= props.pageSize) return null;
  return (
    <nav className="mt-4 flex items-center justify-end gap-3">
      <Button
        variant="secondary"
        size="sm"
        disabled={props.page <= 1}
        onClick={() => props.onPageChange(props.page - 1)}
      >
        {t('common.previous')}
      </Button>
      <span className="text-sm text-slate-600">
        {t('common.pageOf', { page: props.page, pages })}
      </span>
      <Button
        variant="secondary"
        size="sm"
        disabled={props.page >= pages}
        onClick={() => props.onPageChange(props.page + 1)}
      >
        {t('common.next')}
      </Button>
    </nav>
  );
}
