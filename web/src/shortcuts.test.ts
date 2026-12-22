import { describe, expect, it } from 'vitest';

import { shortcutCommand, shortcutView, type KeyPress } from './shortcuts';

const press = (key: string, changes: Partial<KeyPress> = {}): KeyPress => ({
  key, meta: true, ctrl: false, shift: false, editingText: false, view: 'canvas', apple: true, ...changes,
});

describe('keyboard commands', () => {
  it('needs a modifier', () => {
    expect(shortcutCommand(press('s', { meta: false }))).toBeNull();
    expect(shortcutCommand(press('s', { meta: false, ctrl: true, apple: false }))).toBe('save');
  });

  it('tells apart the shifted commands', () => {
    expect(shortcutCommand(press('S', { shift: true }))).toBe('saveAs');
    expect(shortcutCommand(press('z'))).toBe('undo');
    expect(shortcutCommand(press('Z', { shift: true }))).toBe('redo');
  });

  it('leaves text fields their own clipboard, undo and Mac editing keys', () => {
    for (const key of ['c', 'v', 'x', 'a', 'z']) expect(shortcutCommand(press(key, { editingText: true }))).toBeNull();
    expect(shortcutCommand(press('Enter', { editingText: true }))).toBe('run');
    expect(shortcutCommand(press('k', { meta: false, ctrl: true, editingText: true }))).toBeNull();
    expect(shortcutCommand(press('k', { meta: false, ctrl: true, editingText: true, apple: false }))).toBe('palette');
  });

  it('copies nodes only on the canvas', () => {
    expect(shortcutCommand(press('c'))).toBe('copy');
    expect(shortcutCommand(press('d'))).toBe('duplicate');
    expect(shortcutCommand(press('c', { view: 'runs' }))).toBeNull();
  });

  it('switches views by number', () => {
    expect(shortcutView('0', 'easy')).toBe('app');
    expect(shortcutView('3', 'easy')).toBeNull();
    expect(shortcutView('3', 'pro')).toBe('json');
  });
});
