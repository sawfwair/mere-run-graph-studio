import { Keyboard, MousePointerClick, X } from 'lucide-react';
import type { ReactElement } from 'react';

import { shortcutKeys } from '../platform';
import type { StudioMode } from '../ui';

interface ShortcutRow {
  /** Such as `mod+k`; printed for the current keyboard. */
  keys: string;
  label: string;
  proOnly?: boolean;
}

const KEYBOARD_SHORTCUTS: ShortcutRow[] = [
  { keys: 'mod+k', label: 'Search actions, nodes, and templates' },
  { keys: 'mod+j', label: 'Ask for a change, in the desktop app' },
  { keys: 'mod+enter', label: 'Run workflow' },
  { keys: 'mod+s', label: 'Save workflow' },
  { keys: 'shift+mod+s', label: 'Save as a new workflow' },
  { keys: 'mod+o', label: 'Open workflow' },
  { keys: 'mod+z', label: 'Undo' },
  { keys: 'shift+mod+z', label: 'Redo' },
  { keys: '0', label: 'App view' },
  { keys: '1', label: 'Canvas view' },
  { keys: '2', label: 'Program view', proOnly: true },
  { keys: '3', label: 'JSON view', proOnly: true },
  { keys: '4', label: 'Prepare view', proOnly: true },
  { keys: '5', label: 'Runs view' },
  { keys: '?', label: 'Open this help' },
];

const CANVAS_SHORTCUTS: ShortcutRow[] = [
  { keys: 'mod+c', label: 'Copy selected nodes' },
  { keys: 'mod+v', label: 'Paste, in this workflow or another' },
  { keys: 'mod+d', label: 'Duplicate selected nodes' },
  { keys: 'mod+a', label: 'Select all nodes' },
  { keys: 'delete', label: 'Delete the selection' },
];

const POINTER_TIPS = [
  'Drag from a port onto empty canvas to add a node that fits it.',
  'Double-click empty canvas to add a node there. Right-click for more.',
  'Shift-drag to select several nodes with a box.',
  'Scroll to zoom. Drag empty canvas to move around.',
  'In the desktop app, drop files onto the canvas to use them as inputs.',
];

function ShortcutRows({ rows }: { rows: ShortcutRow[] }) {
  return rows.map(({ keys, label }) => (
    <div className="help-row" key={label}>
      <span className="help-keys">{shortcutKeys(keys).map((key) => <kbd key={key}>{key}</kbd>)}</span>
      <span>{label}</span>
    </div>
  ));
}

export function HelpOverlay({ open, mode, onClose }: { open: boolean; mode: StudioMode; onClose: () => void }): ReactElement | null {
  if (!open) return null;
  const shortcuts = KEYBOARD_SHORTCUTS.filter((row) => !row.proOnly || mode === 'pro');
  return (
    <div className="overlay-scrim" onMouseDown={onClose} role="presentation">
      <section className="help-overlay" role="dialog" aria-label="Keyboard shortcuts" onMouseDown={(event) => event.stopPropagation()}>
        <header className="help-heading">
          <strong>Shortcuts and tips</strong>
          <button className="icon-button small ghost" onClick={onClose} aria-label="Close help">
            <X size={15} />
          </button>
        </header>
        <div className="help-columns">
          <div>
            <h3><Keyboard size={13} /> Keyboard</h3>
            <ShortcutRows rows={shortcuts} />
          </div>
          <div>
            <h3><MousePointerClick size={13} /> Canvas</h3>
            <ShortcutRows rows={CANVAS_SHORTCUTS} />
            {POINTER_TIPS.map((tip) => <div className="help-row wide" key={tip}><span>{tip}</span></div>)}
            <p className="help-note">
              {mode === 'easy'
                ? 'Easy mode shows templates and essential settings. The execution target stays visible in the toolbar.'
                : 'Pro mode adds Program, Prepare, and JSON views, layout tools, cache settings, references, and secret references.'}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
