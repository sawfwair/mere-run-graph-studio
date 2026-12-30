import { useEffect, useRef, type RefObject } from 'react';

/** A native modal that is open for as long as it is mounted. */
export function useModalDialog(): RefObject<HTMLDialogElement | null> {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog?.open) dialog?.showModal();
    // Opening moves focus to the first control, the close button; start on the useful one.
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => dialog?.close();
  }, []);
  return ref;
}

/** Whether a dialog covers the page, so keys and dropped files aren't meant for the canvas behind it. */
export function dialogOpen(): boolean {
  return window.document.querySelector('dialog[open]') !== null;
}
