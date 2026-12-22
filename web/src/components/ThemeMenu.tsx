import type { ReactElement } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

import { setThemeChoice, THEME_CHOICES, useThemeChoice, type ThemeChoice } from '../theme';
import { MenuButton } from './Menu';

const ICONS: Record<ThemeChoice, ReactElement> = { system: <Monitor size={14} />, light: <Sun size={14} />, dark: <Moon size={14} /> };

export function ThemeMenu(): ReactElement {
  const choice = useThemeChoice();
  return <MenuButton label="Appearance" icon={ICONS[choice]} className="theme-menu opens-up"
    items={THEME_CHOICES.map(({ id, label }) => ({ id, label, icon: ICONS[id], checked: id === choice, run: () => setThemeChoice(id) }))} />;
}
