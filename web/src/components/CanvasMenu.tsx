import type { ReactElement } from 'react';
import { BookmarkPlus, ClipboardPaste, Copy, CopyPlus, Frame, ListChecks, Plus, Scissors, StickyNote, Trash2, Workflow } from 'lucide-react';

import { MenuList, type MenuAction } from './Menu';

export interface CanvasCommands {
  addNode: () => void;
  addNote: () => void;
  copy: () => void;
  cut: () => void;
  paste: () => void;
  duplicate: () => void;
  selectAll: () => void;
  tidy: () => void;
  group: () => void;
  savePreset: () => void;
  remove: () => void;
}

const MENU_WIDTH = 230;
const ROW_HEIGHT = 34;
const MARGIN = 8;

function nodeItems(commands: CanvasCommands, count: number): MenuAction[] {
  return [
    { id: 'duplicate', label: count > 1 ? `Duplicate ${count} nodes` : 'Duplicate', icon: <CopyPlus size={14} />, shortcut: 'mod+d', run: commands.duplicate },
    { id: 'copy', label: 'Copy', icon: <Copy size={14} />, shortcut: 'mod+c', run: commands.copy },
    { id: 'cut', label: 'Cut', icon: <Scissors size={14} />, shortcut: 'mod+x', run: commands.cut },
    { id: 'group', label: 'Group', icon: <Frame size={14} />, divided: true, run: commands.group },
    { id: 'preset', label: 'Save as a preset…', icon: <BookmarkPlus size={14} />, run: commands.savePreset },
    { id: 'delete', label: count > 1 ? `Delete ${count} nodes` : 'Delete', icon: <Trash2 size={14} />, shortcut: 'delete', danger: true, divided: true, run: commands.remove },
  ];
}

function paneItems(commands: CanvasCommands, canPaste: boolean, empty: boolean): MenuAction[] {
  return [
    { id: 'add', label: 'Add a node here…', icon: <Plus size={14} />, run: commands.addNode },
    { id: 'note', label: 'Add a note', icon: <StickyNote size={14} />, run: commands.addNote },
    { id: 'paste', label: 'Paste', icon: <ClipboardPaste size={14} />, shortcut: 'mod+v', disabled: !canPaste, divided: true, run: commands.paste },
    { id: 'select-all', label: 'Select all nodes', icon: <ListChecks size={14} />, shortcut: 'mod+a', disabled: empty, run: commands.selectAll },
    { id: 'tidy', label: 'Tidy up the layout', icon: <Workflow size={14} />, disabled: empty, run: commands.tidy },
  ];
}

/** The right-click menu for nodes, for other cards, and for empty canvas. */
export function CanvasMenu({ target, x, y, selectedCount, canPaste, empty, commands, onClose }: {
  target: 'node' | 'card' | 'pane';
  x: number;
  y: number;
  selectedCount: number;
  canPaste: boolean;
  empty: boolean;
  commands: CanvasCommands;
  onClose: () => void;
}): ReactElement {
  const items = target === 'node' ? nodeItems(commands, selectedCount)
    : target === 'pane' ? paneItems(commands, canPaste, empty)
      : [{ id: 'delete', label: 'Delete', icon: <Trash2 size={14} />, shortcut: 'delete', danger: true, run: commands.remove }];
  const left = Math.max(MARGIN, Math.min(x, window.innerWidth - MENU_WIDTH - MARGIN));
  const top = Math.max(MARGIN, Math.min(y, window.innerHeight - items.length * ROW_HEIGHT - 3 * MARGIN));
  return <MenuList label="Canvas" className="canvas-menu" items={items} style={{ left, top }} onClose={onClose} />;
}
