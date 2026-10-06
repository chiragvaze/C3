import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../Icon';
import { ToastContext, type ToastOptions, type ToastTone } from './ToastContext';

/**
 * Toast notifications.
 *
 * Used for confirmation of an action that has already happened — "Report
 * dismissed", "Saved" — where an inline alert would push the page around.
 * Messages that the reader must act on stay inline as an `<Alert>`.
 *
 * The viewport is a single polite live region, so a screen reader announces
 * each message once without stealing focus.
 */

const DISMISS_AFTER_MS = 5000;

interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
  description?: string | undefined;
}

const TONE_STYLES: Record<ToastTone, { icon: IconName; iconClass: string; ring: string }> = {
  success: { icon: 'check', iconClass: 'text-positive', ring: 'ring-positive/25' },
  error: { icon: 'alert', iconClass: 'text-danger', ring: 'ring-danger/25' },
  info: { icon: 'info', iconClass: 'text-accent', ring: 'ring-accent/25' },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (message: string, options: ToastOptions = {}) => {
      const id = nextId.current++;
      setToasts((current) => [
        ...current.slice(-2),
        { id, message, tone: options.tone ?? 'success', description: options.description },
      ]);

      timers.current.set(
        id,
        setTimeout(() => {
          dismiss(id);
        }, DISMISS_AFTER_MS),
      );
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    };
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}

      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:items-end lg:bottom-0"
      >
        {toasts.map((toast) => {
          const style = TONE_STYLES[toast.tone];

          return (
            <div
              key={toast.id}
              className={`glass animate-pop pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border px-4 py-3 ring-1 ring-inset ${style.ring}`}
            >
              <Icon name={style.icon} className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconClass}`} />

              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">{toast.message}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs text-muted">{toast.description}</p>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  dismiss(toast.id);
                }}
                aria-label="Dismiss notification"
                className="-mr-1 shrink-0 rounded-lg p-1 text-faint transition-colors hover:bg-subtle hover:text-ink"
              >
                <Icon name="close" className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
