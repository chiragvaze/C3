import { createContext } from 'react';

/** Transient confirmation of an action the reader just took (docs/UI-UX.md §12). */

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastOptions {
  tone?: ToastTone;
  /** Optional second line with the detail. */
  description?: string;
}

export interface ToastApi {
  show: (message: string, options?: ToastOptions) => void;
}

export const ToastContext = createContext<ToastApi | null>(null);
