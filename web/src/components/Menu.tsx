import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';

import { shortcutLabel } from '../platform';

export interface MenuAction {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Such as `mod+s`; printed for the current keyboard. */
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  /** One of a set of choices, and whether it is the current one. */
  checked?: boolean;
  /** Shown only where the toolbar has no room for this command. */
  compactOnly?: boolean;
  /** Starts a new block of related commands. */
  divided?: boolean;
  run: () => void;
}

function focusItem(menu: HTMLElement | null, move: (index: number, count: number) => number): void {
  const items = [...(menu?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? [])];
  const shown = items.filter((item) => item.checkVisibility());
  const index = shown.findIndex((item) => item === window.document.activeElement);
  shown[move(index, shown.length)]?.focus();
}

const MOVES: Partial<Record<string, (index: number, count: number) => number>> = {
  ArrowDown: (index, count) => (index + 1) % count,
  ArrowUp: (index, count) => (index <= 0 ? count - 1 : index - 1),
  Home: () => 0,
  End: (_index, count) => count - 1,
};

/** The list itself, shared by the File menu and the canvas context menu. */
export function MenuList({ label, items, style, className, onClose }: {
  label: string;
  items: MenuAction[];
  style?: { left: number; top: number };
  className?: string;
  onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const menu = ref.current;
    const opener = window.document.activeElement;
    focusItem(menu, () => 0);
    // The trigger toggles its own menu, so a press on it is not an outside press.
    const owner = menu?.closest('.menu-anchor') ?? menu;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !owner?.contains(event.target)) onClose();
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('blur', onClose);
      if (menu?.contains(window.document.activeElement) && opener instanceof HTMLElement) opener.focus();
    };
  }, [onClose]);

  const onKeyDown = (event: KeyboardEvent) => {
    const move = MOVES[event.key];
    if (move) focusItem(ref.current, move);
    else if (event.key === 'Escape' || event.key === 'Tab') onClose();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className={`menu-list ${className ?? ''}`} role="menu" aria-label={label} tabIndex={-1} ref={ref} style={style} onKeyDown={onKeyDown} onContextMenu={(event) => event.preventDefault()}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
          aria-checked={item.checked}
          tabIndex={-1}
          disabled={item.disabled}
          className={`menu-item ${item.danger ? 'danger' : ''} ${item.divided ? 'divided' : ''} ${item.compactOnly ? 'compact-only' : ''}`}
          onClick={() => { onClose(); item.run(); }}
        >
          <span className="menu-icon" aria-hidden="true">{item.icon}</span>
          <span>{item.label}</span>
          {item.shortcut ? <kbd aria-hidden="true">{shortcutLabel(item.shortcut)}</kbd> : null}
          {item.checked ? <Check size={13} aria-hidden="true" /> : null}
        </button>
      ))}
    </div>
  );
}

export function MenuButton({ label, icon, items, className, triggerClass = '' }: {
  label: string;
  icon?: ReactNode;
  items: MenuAction[];
  className?: string;
  triggerClass?: string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <div className={`menu-anchor ${className ?? ''}`}>
      <button type="button" className={`command-button menu-trigger ${triggerClass} ${open ? 'open' : ''}`} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label}
        onClick={() => setOpen((current) => !current)}>
        {icon}<span>{label}</span><ChevronDown size={12} />
      </button>
      {open ? <MenuList label={label} items={items} onClose={close} /> : null}
    </div>
  );
}
