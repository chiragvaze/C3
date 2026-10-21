import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../Icon';
import { ToastContext, type ToastOptions, type ToastTone } from './ToastContext';

/**
 * Toast notifications.
 *
 * Used for confirmation of an action that has already happened — "Added to
 * saved", "Link copied" — where an inline alert would push the page around.
 * Messages that the reader must act on stay inline as an `<Alert>`.
 *
 * Each toast is a title, an optional line of detail and a quiet progress
 * line showing how long it will stay. Hovering or focusing a toast pauses
 * it, so nobody loses a message while reading it. The viewport is a single
 * polite live region: a screen reader announces each message once without
 * stealing focus.
 */

const DEFAULT_DURATION: Record<ToastTone, number> = {
  success: 4000,
  info: 5000,
  error: 8000,
};

interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
  description?: string | undefined;
  duration: number;
}

const TONE_STYLES: Record<ToastTone, { icon: IconName; chip: string; bar: string }> = {
  success: { icon: 'check', chip: 'bg-positive-soft text-positive', bar: 'bg-positive/50' },
  error: { icon: 'alert', chip: 'bg-danger-soft text-danger', bar: 'bg-danger/50' },
  info: { icon: 'info', chip: 'bg-accent-soft text-accent', bar: 'bg-accent/50' },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback((message: string, options: ToastOptions = {}) => {
    const id = nextId.current++;
    const tone = options.tone ?? 'success';
    setToasts((current) => [
      // The same message twice in a row replaces itself rather than stacking.
      ...current.filter((toast) => toast.message !== message).slice(-2),
      {
        id,
        message,
        tone,
        description: options.description,
        duration: options.duration ?? DEFAULT_DURATION[tone],
      },
    ]);
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}

      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-3 sm:inset-x-auto sm:right-0 sm:items-end sm:px-4 lg:bottom-4"
      >
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const style = TONE_STYLES[toast.tone];
  const [paused, setPaused] = useState(false);
  // Time left survives pauses: each resume schedules only what remains.
  const remaining = useRef(toast.duration);
  const startedAt = useRef(0);

  useEffect(() => {
    if (paused) return;
    startedAt.current = Date.now();
    const timer = setTimeout(() => {
      onDismiss(toast.id);
    }, remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current));
    };
  }, [paused, onDismiss, toast.id]);

  function pause() {
    setPaused(true);
  }
  function resume() {
    setPaused(false);
  }

  return (
    <div
      onPointerEnter={pause}
      onPointerLeave={resume}
      onFocus={pause}
      onBlur={resume}
      className="floating animate-pop pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-xl border py-3 pr-2.5 pl-3"
    >
      <span
        aria-hidden="true"
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${style.chip}`}
      >
        <Icon name={style.icon} className="h-3.5 w-3.5" strokeWidth={2.2} />
      </span>

      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-sm leading-snug font-medium text-ink">{toast.message}</p>
        {toast.description && (
          <p className="mt-0.5 text-xs leading-relaxed text-muted">{toast.description}</p>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          onDismiss(toast.id);
        }}
        aria-label="Dismiss notification"
        className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-faint transition-colors hover:bg-subtle hover:text-ink pointer-coarse:h-11 pointer-coarse:w-11"
      >
        <Icon name="close" className="h-3.5 w-3.5" />
      </button>

      {/* How long is left. Decorative; pauses with the timer. */}
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 bottom-0 h-0.5 origin-left motion-reduce:hidden ${style.bar}`}
        style={{
          animation: `toast-progress ${String(toast.duration)}ms linear forwards`,
          animationPlayState: paused ? 'paused' : 'running',
        }}
      />
    </div>
  );
}
