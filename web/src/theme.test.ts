import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readThemeChoice, resolveAppearance } from './theme';

describe('appearance setting', () => {
  it('matches the system unless a person chose otherwise', () => {
    expect(readThemeChoice(null)).toBe('system');
    expect(readThemeChoice('sepia')).toBe('system');
    expect(readThemeChoice('dark')).toBe('dark');
    expect(resolveAppearance('system', true)).toBe('dark');
    expect(resolveAppearance('system', false)).toBe('light');
    expect(resolveAppearance('light', true)).toBe('light');
  });
});

describe('applying the appearance', () => {
  const classes = new Set<string>();
  const stored = new Map<string, string>();
  const root = { dataset: {} as Record<string, string>, classList: { toggle: (name: string, on: boolean) => { if (on) classes.add(name); else classes.delete(name); } } };
  const themeColor = { content: '', setAttribute: (_name: string, value: string) => { themeColor.content = value; } };
  const system = { matches: false, change: () => {}, addEventListener: (_type: string, listener: () => void) => { system.change = listener; } };

  beforeEach(() => {
    classes.clear();
    stored.clear();
    system.matches = false;
    vi.stubGlobal('window', {
      document: { documentElement: root, querySelector: () => themeColor },
      localStorage: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value); } },
      matchMedia: () => system,
    });
    vi.resetModules();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('follows the system while the app is open', async () => {
    const { startTheme } = await import('./theme');
    startTheme();
    expect(root.dataset.theme).toBe('light');
    system.matches = true;
    system.change();
    expect(root.dataset.theme).toBe('dark');
    expect(classes.has('dark')).toBe(true);
    expect(themeColor.content).toBe('#1c1d19');
  });

  it('keeps a chosen appearance when the system changes and after a restart', async () => {
    const first = await import('./theme');
    first.startTheme();
    first.setThemeChoice('light');
    system.matches = true;
    system.change();
    expect(root.dataset.theme).toBe('light');
    vi.resetModules();
    (await import('./theme')).startTheme();
    expect(root.dataset.theme).toBe('light');
  });
});
