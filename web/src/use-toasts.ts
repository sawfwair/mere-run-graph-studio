import { useCallback, useRef, useState } from 'react';

export interface ToastItem {
  id: number;
  tone: 'success' | 'error' | 'info';
  title: string;
  message?: string;
  action?: { label: string; run: () => void };
}

export type PushToast = (tone: ToastItem['tone'], title: string, message?: string, action?: ToastItem['action']) => void;

const VISIBLE_MS = 3600;
const ERROR_VISIBLE_MS = 6000;
// Something to press needs time to be read and reached.
const ACTION_VISIBLE_MS = 9000;

export function useToasts(): { toasts: ToastItem[]; pushToast: PushToast; dismissToast: (id: number) => void } {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);
  const pushToast = useCallback<PushToast>((tone, title, message, action) => {
    nextId.current += 1;
    const id = nextId.current;
    setToasts((current) => [...current.slice(-3), { id, tone, title, message, action }]);
    const lifetime = action ? ACTION_VISIBLE_MS : tone === 'error' ? ERROR_VISIBLE_MS : VISIBLE_MS;
    window.setTimeout(() => dismissToast(id), lifetime);
  }, [dismissToast]);
  return { toasts, pushToast, dismissToast };
}
