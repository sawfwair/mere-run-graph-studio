// Keyboard labels follow the machine: ⌘K on a Mac, Ctrl+K elsewhere. The
// handlers already accept both modifiers, so only the wording changes.

const APPLE_SYMBOLS: Record<string, string> = { mod: '⌘', shift: '⇧', alt: '⌥', enter: '⏎', delete: '⌫' };
const OTHER_NAMES: Record<string, string> = { mod: 'Ctrl', shift: 'Shift', alt: 'Alt', enter: 'Enter', delete: 'Del' };

export function isApplePlatform(agent = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  return /mac|iphone|ipad|ipod/i.test(agent);
}

/** Splits `shift+mod+z` into the key caps to print. */
export function shortcutKeys(shortcut: string, apple = isApplePlatform()): string[] {
  const names = apple ? APPLE_SYMBOLS : OTHER_NAMES;
  return shortcut.split('+').map((key) => names[key] ?? key.toUpperCase());
}

export function shortcutLabel(shortcut: string, apple = isApplePlatform()): string {
  return shortcutKeys(shortcut, apple).join(apple ? '' : '+');
}
