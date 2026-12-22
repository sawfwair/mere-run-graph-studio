import type { ReactElement } from 'react';
import { Check, CloudCog, Copy, Download, FileText, FolderOpen, LogOut, Play, Plus, Redo2, RotateCw, Save, Settings, SlidersHorizontal, Sparkles, Undo2, Upload } from 'lucide-react';

import { shortcutLabel } from '../platform';
import { targetLabel, type StudioMode } from '../ui';
import { MenuButton, type MenuAction } from './Menu';

export interface FileActions {
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onImport: () => void;
  onExport: () => void;
}

interface TopbarProps extends FileActions {
  mode: StudioMode;
  health: 'connecting' | 'ready' | 'error';
  busy: string | null;
  dirty: boolean;
  /** Nothing on the canvas yet, so there is nothing to check or run. */
  empty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  executor: string;
  executors: string[];
  onUndo: () => void;
  onRedo: () => void;
  onCheck: () => void;
  onPreflight: () => void;
  onExecutor: (executor: string) => void;
  onRun: () => void;
  onMode: (mode: StudioMode) => void;
  onReconnect: () => void;
  onOpenSettings?: () => void;
  onSignOut?: () => void;
}

function fileItems({ onNew, onOpen, onSave, onSaveAs, onImport, onExport }: FileActions): MenuAction[] {
  return [
    { id: 'new', label: 'New workflow', icon: <Plus size={14} />, run: onNew },
    { id: 'open', label: 'Open…', icon: <FolderOpen size={14} />, shortcut: 'mod+o', run: onOpen },
    { id: 'save', label: 'Save', icon: <Save size={14} />, shortcut: 'mod+s', divided: true, run: onSave },
    { id: 'save-as', label: 'Save as…', icon: <Copy size={14} />, shortcut: 'shift+mod+s', run: onSaveAs },
    { id: 'import', label: 'Import project file…', icon: <Upload size={14} />, divided: true, run: onImport },
    { id: 'export', label: 'Export project file', icon: <Download size={14} />, run: onExport },
  ];
}

function EditControls(props: TopbarProps) {
  const { dirty, canUndo, canRedo, onSave, onUndo, onRedo } = props;
  return <>
    <MenuButton label="File" icon={<FileText size={14} />} items={fileItems(props)} className="file-menu" />
    <button className={`icon-button topbar-save ${dirty ? 'attention' : ''}`} onClick={onSave} title={`Save workflow (${shortcutLabel('mod+s')})`} aria-label="Save workflow"><Save size={15} /></button>
    <span className="toolbar-divider" />
    <button className="icon-button" disabled={!canUndo} onClick={onUndo} title={`Undo (${shortcutLabel('mod+z')})`} aria-label="Undo"><Undo2 size={15} /></button>
    <button className="icon-button topbar-redo" disabled={!canRedo} onClick={onRedo} title={`Redo (${shortcutLabel('shift+mod+z')})`} aria-label="Redo"><Redo2 size={15} /></button>
  </>;
}

function RunControls({ mode, busy, empty, executor, executors, onCheck, onPreflight, onExecutor, onRun }: TopbarProps) {
  return <>
    <button className="command-button check-button" disabled={Boolean(busy) || empty} onClick={onCheck} title="Ask the runtime to check this workflow without running it">
      <Check size={14} /> {mode === 'easy' ? 'Check' : 'Validate'}
    </button>
    {mode === 'pro' ? (
      <button className="command-button" disabled={Boolean(busy) || empty} onClick={onPreflight} title="Check that the target can run this workflow"><CloudCog size={14} /> Preflight</button>
    ) : null}
    <label className={`executor-picker ${executors.length > 1 ? '' : 'only'}`} title={`Runs on ${targetLabel(executor)}${mode === 'pro' ? ` (${executor})` : ''}`}>
      <span>Runs on</span>
      <select value={executor} onChange={(event) => onExecutor(event.target.value)} aria-label="Executor">
        {executors.map((item) => <option key={item} value={item}>{mode === 'pro' && item !== 'local' ? item : targetLabel(item)}</option>)}
      </select>
    </label>
    <button className="command-button primary run-button" disabled={Boolean(busy) || empty} onClick={onRun} title={`Run workflow (${shortcutLabel('mod+enter')})`}><Play size={13} fill="currentColor" /> Run</button>
  </>;
}

const HEALTH_LABELS = { ready: 'Ready', error: 'Not connected', connecting: 'Connecting' };

function HealthStatus({ health, busy, onReconnect }: Pick<TopbarProps, 'health' | 'busy' | 'onReconnect'>) {
  const label = busy ?? HEALTH_LABELS[health];
  return <>
    <div className={`health ${health}`} title={label} role="status"><span /><strong>{label}</strong></div>
    {health === 'error' && !busy ? (
      <button className="icon-button ghost health-retry" onClick={onReconnect} title="Reconnect and reload the catalog" aria-label="Reconnect"><RotateCw size={14} /></button>
    ) : null}
  </>;
}

function ModeToggle({ mode, onMode }: Pick<TopbarProps, 'mode' | 'onMode'>) {
  return (
    <div className="mode-toggle" role="radiogroup" aria-label="Editor mode">
      <button role="radio" aria-checked={mode === 'easy'} className={mode === 'easy' ? 'active' : ''} onClick={() => onMode('easy')} title="Easy mode: essential settings only"><Sparkles size={13} /> Easy</button>
      <button role="radio" aria-checked={mode === 'pro'} className={mode === 'pro' ? 'active' : ''} onClick={() => onMode('pro')} title="Pro mode: every setting and view"><SlidersHorizontal size={13} /> Pro</button>
    </div>
  );
}

export function Topbar(props: TopbarProps): ReactElement {
  const { busy, onOpenSettings, onSignOut } = props;
  return (
    <header className="topbar">
      <div className="brand-block">
        <span className="brand-mark"><img src="/brand/mark.svg" alt="" /></span>
        <span className="brand-copy"><strong>Graph Studio<span className="brand-period">.</span></strong><small>by mere.run</small></span>
      </div>
      <div className="command-bar" role="toolbar" aria-label="Workflow commands">
        <EditControls {...props} />
        <span className="toolbar-divider" />
        <RunControls {...props} />
      </div>
      <div className="topbar-right">
        {onOpenSettings ? <button className="icon-button ghost desktop-settings-button" onClick={onOpenSettings} title="Desktop settings" aria-label="Desktop settings"><Settings size={15} /></button> : null}
        {onSignOut ? <button className="icon-button ghost desktop-settings-button" onClick={onSignOut} title="Sign out" aria-label="Sign out"><LogOut size={15} /></button> : null}
        <ModeToggle {...props} />
        <HealthStatus {...props} />
      </div>
      {busy ? <span className="busy-bar" aria-hidden /> : null}
    </header>
  );
}
