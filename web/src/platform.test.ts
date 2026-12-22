import { describe, expect, it } from 'vitest';

import { isApplePlatform, shortcutKeys, shortcutLabel } from './platform';

describe('shortcut labels', () => {
  it('match the keyboard in front of the user', () => {
    expect(shortcutLabel('mod+k', true)).toBe('⌘K');
    expect(shortcutLabel('mod+k', false)).toBe('Ctrl+K');
    expect(shortcutKeys('shift+mod+z', true)).toEqual(['⇧', '⌘', 'Z']);
    expect(shortcutLabel('mod+enter', false)).toBe('Ctrl+Enter');
  });

  it('recognise Apple devices', () => {
    expect(isApplePlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe(true);
    expect(isApplePlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(false);
  });
});
