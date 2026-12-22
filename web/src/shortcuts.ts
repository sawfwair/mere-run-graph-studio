import type { StudioMode, StudioView } from './ui';

// Which command a key press means. Kept apart from the DOM listener so the rules
// about text fields and views can be tested.

export type ShortcutCommand =
  | 'palette' | 'ask' | 'save' | 'saveAs' | 'open' | 'run' | 'undo' | 'redo'
  | 'copy' | 'cut' | 'paste' | 'duplicate' | 'selectAll';

export interface KeyPress {
  key: string;
  meta: boolean;
  ctrl: boolean;
  shift: boolean;
  /** Typing in a text field, or text is selected on the page. */
  editingText: boolean;
  view: StudioView;
  apple: boolean;
}

const EVERYWHERE: Partial<Record<string, ShortcutCommand>> = {
  k: 'palette', j: 'ask', s: 'save', 'shift+s': 'saveAs', o: 'open', enter: 'run',
};
// Text fields have their own undo and clipboard.
const OUTSIDE_TEXT: Partial<Record<string, ShortcutCommand>> = { z: 'undo', 'shift+z': 'redo' };
const ON_CANVAS: Partial<Record<string, ShortcutCommand>> = {
  a: 'selectAll', c: 'copy', x: 'cut', v: 'paste', d: 'duplicate',
};

function hasModifier({ meta, ctrl, apple, editingText }: KeyPress): boolean {
  // On a Mac, Ctrl+K and Ctrl+O edit text, so only ⌘ counts inside a field.
  return meta || (ctrl && !(apple && editingText));
}

export function shortcutCommand(press: KeyPress): ShortcutCommand | null {
  if (!hasModifier(press)) return null;
  const name = `${press.shift ? 'shift+' : ''}${press.key.toLowerCase()}`;
  const always = EVERYWHERE[name];
  if (always || press.editingText) return always ?? null;
  return OUTSIDE_TEXT[name] ?? (press.view === 'canvas' ? ON_CANVAS[name] : undefined) ?? null;
}

const BASE_VIEWS: Partial<Record<string, StudioView>> = { 0: 'app', 1: 'canvas', 5: 'runs' };
const PRO_VIEWS: Partial<Record<string, StudioView>> = { 2: 'program', 3: 'json', 4: 'prepare' };

export function shortcutView(key: string, mode: StudioMode): StudioView | null {
  return BASE_VIEWS[key] ?? (mode === 'pro' ? PRO_VIEWS[key] : undefined) ?? null;
}
