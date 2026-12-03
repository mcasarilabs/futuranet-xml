import clsx from 'clsx';
import { X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { t } from '../messages';
import { Button } from './Button';

export const TOAST_DURATION_MS = 5000;

type ToastVariant = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}
interface ToastApi {
  show(message: string, variant?: ToastVariant): void;
}

const ToastContext = createContext<ToastApi | null>(null);

const VARIANT_CLASSES: Record<ToastVariant, string> = {
  success: 'border-status-success-fg/30',
  error: 'border-status-danger-fg/40',
  info: 'border-status-info-fg/30',
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const remove = useCallback((id: number) => {
    setItems((current) => current.filter((i) => i.id !== id));
  }, []);

  const show = useCallback(
    (message: string, variant: ToastVariant = 'success') => {
      const id = nextId.current++;
      setItems((current) => [...current, { id, message, variant }]);
      setTimeout(() => remove(id), TOAST_DURATION_MS);
    },
    [remove],
  );

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            role={item.variant === 'error' ? 'alert' : 'status'}
            aria-live={item.variant === 'error' ? undefined : 'polite'}
            className={clsx(
              'flex items-start gap-3 rounded-card border bg-card px-4 py-3 text-sm shadow-card',
              VARIANT_CLASSES[item.variant],
            )}
          >
            <span className="flex-1 text-slate-800">{item.message}</span>
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('toast.close')}
              onClick={() => remove(item.id)}
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
