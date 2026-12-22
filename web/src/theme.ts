import { useSyncExternalStore } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';

import { isNativeDesktop } from './runtime';

export type ThemeChoice = 'system' | 'light' | 'dark';
export type Appearance = 'light' | 'dark';

export const THEME_CHOICES: { id: ThemeChoice; label: string }[] = [
  { id: 'system', label: 'Match system' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

const STORAGE_KEY = 'mere-studio-theme';
const PAPER: Record<Appearance, string> = { light: '#faf8f3', dark: '#1c1d19' };
const listeners = new Set<() => void>();

export function readThemeChoice(stored: string | null): ThemeChoice {
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}

export function resolveAppearance(choice: ThemeChoice, systemDark: boolean): Appearance {
  if (choice !== 'system') return choice;
  return systemDark ? 'dark' : 'light';
}

function loadChoice(): ThemeChoice {
  try { return readThemeChoice(window.localStorage.getItem(STORAGE_KEY)); } catch { return 'system'; }
}

let choice: ThemeChoice = 'system';
let appearance: Appearance = 'light';

function systemDark(): MediaQueryList {
  return window.matchMedia('(prefers-color-scheme: dark)');
}

function apply(): void {
  appearance = resolveAppearance(choice, systemDark().matches);
  const root = window.document.documentElement;
  root.classList.toggle('dark', appearance === 'dark');
  root.dataset.theme = appearance;
  window.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', PAPER[appearance]);
  for (const listener of listeners) listener();
}

/** Colors the page before anything is drawn, and follows the system from then on. */
export function startTheme(): void {
  choice = loadChoice();
  apply();
  systemDark().addEventListener('change', apply);
  if (choice !== 'system') matchWindow();
}

/** The desktop title bar belongs to the system, so it is told separately. */
function matchWindow(): void {
  if (isNativeDesktop()) void getCurrentWindow().setTheme(choice === 'system' ? null : choice).catch(() => { /* the page still changes */ });
}

export function setThemeChoice(next: ThemeChoice): void {
  choice = next;
  try { window.localStorage.setItem(STORAGE_KEY, next); } catch { /* private mode */ }
  apply();
  matchWindow();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, () => choice);
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, () => appearance);
}
