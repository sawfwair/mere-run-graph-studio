import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import { X } from 'lucide-react';

/**
 * A native modal that is open for as long as it is mounted, so a parent shows it
 * by rendering it and every opening starts from fresh state.
 */
export function ModalDialog({ title, closeLabel, wide = false, className, onClose, children }: {
  title: string;
  closeLabel: string;
  wide?: boolean;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}): ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog?.open) dialog?.showModal();
    // Opening moves focus to the first control, the close button; start on the useful one.
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={[wide ? 'wide-dialog' : '', className ?? ''].join(' ').trim() || undefined}
      onCancel={(event) => {
        // Escape asks the parent to unmount instead of closing behind its back.
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className={`dialog-body ${wide ? 'wide' : ''}`}>
        <div className="dialog-heading">
          <strong>{title}</strong>
          <button className="icon-button small" type="button" onClick={onClose} title={closeLabel} aria-label={closeLabel}><X size={15} /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
