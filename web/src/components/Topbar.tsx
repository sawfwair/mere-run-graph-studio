import type { ReactElement } from 'react';
import { Check, ClipboardCheck, CloudCog, Copy, Download, FileText, FolderOpen, LogOut, Play, Plus, Redo2, RotateCw, Save, Settings, SlidersHorizontal, Undo2, Upload } from 'lucide-react';

import { shortcutLabel } from '../platform';
import { targetLabel, type StudioMode } from '../ui';
import { BrandMark } from './BrandMark';
import { MenuButton, type MenuAction } from './Menu';
import { WorkflowTitle } from './WorkflowTitle';

export interface FileActions {
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onImport: () => void;
  onExport: () => void;
}

interface TopbarProps extends FileActions {
  name: string;
  /** Where the workflow is saved, once it has been. */
  location: string | null;
  mode: StudioMode;
  health: 'connecting' | 'ready' | 'error';
  busy: string | null;
  dirty: boolean;
  /** Nothing on the canvas yet, so there is nothing to check or run. */
  empty: boolean;
  /** The App view has its own Run button, beside its form. */
  runElsewhere: boolean;
  canUndo: boolean;
  canRedo: boolean;
  executor: string;
  executors: string[];
  onRename: (name: string) => void;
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

function fileItems({ mode, onMode, onNew, onOpen, onSave, onSaveAs, onImport, onExport }: TopbarProps): MenuAction[] {
  return [
    { id: 'new', label: 'New workflow', icon: <Plus size={14} />, run: onNew },
    { id: 'open', label: 'Open…', icon: <FolderOpen size={14} />, shortcut: 'mod+o', run: onOpen },
    { id: 'save', label: 'Save', icon: <Save size={14} />, shortcut: 'mod+s', divided: true, run: onSave },
    { id: 'save-as', label: 'Save as…', icon: <Copy size={14} />, shortcut: 'shift+mod+s', run: onSaveAs },
    { id: 'import', label: 'Import project file…', icon: <Upload size={14} />, divided: true, run: onImport },
    { id: 'export', label: 'Export project file', icon: <Download size={14} />, run: onExport },
    { id: 'mode', label: mode === 'easy' ? 'Switch to Pro mode' : 'Switch to Easy mode', icon: <SlidersHorizontal size={14} />, divided: true, compactOnly: true, run: () => onMode(mode === 'easy' ? 'pro' : 'easy') },
  ];
}

/** The one place that says whether the file matches the screen, and fixes it. */
function SaveState({ dirty, location, onSave }: Pick<TopbarProps, 'dirty' | 'location' | 'onSave'>) {
  if (dirty) return <button className="save-state unsaved" onClick={onSave} title={`Unsaved changes. Save workflow (${shortcutLabel('mod+s')})`} aria-label="Save workflow"><i aria-hidden="true" /><span>Save</span></button>;
  return location ? <span className="save-state" title={location} role="status"><Check size={13} /><span>Saved</span></span> : null;
}

function DocumentControls(props: TopbarProps) {
  const { name, location, onRename } = props;
  return (
    <div className="topbar-document">
      <span className="topbar-mark" title="Graph Studio"><BrandMark size={26} /></span>
      <MenuButton label="File" icon={<FileText size={14} />} items={fileItems(props)} className="file-menu" />
      <WorkflowTitle {...{ name, location, onRename }} />
      <SaveState {...props} />
    </div>
  );
}

function EditControls({ canUndo, canRedo, onUndo, onRedo }: TopbarProps) {
  return <>
    <button className="icon-button ghost" disabled={!canUndo} onClick={onUndo} title={`Undo (${shortcutLabel('mod+z')})`} aria-label="Undo"><Undo2 size={15} /></button>
    <button className="icon-button ghost topbar-redo" disabled={!canRedo} onClick={onRedo} title={`Redo (${shortcutLabel('shift+mod+z')})`} aria-label="Redo"><Redo2 size={15} /></button>
  </>;
}

function RunControls({ mode, busy, empty, runElsewhere, executor, executors, onCheck, onPreflight, onExecutor, onRun }: TopbarProps) {
  const blocked = Boolean(busy) || empty;
  return <>
    <button className="command-button check-button" disabled={blocked} onClick={onCheck} title="Ask the runtime to check this workflow without running it">
      <ClipboardCheck size={14} /> <span>{mode === 'easy' ? 'Check' : 'Validate'}</span>
    </button>
    {mode === 'pro' ? (
      <button className="command-button preflight-button" disabled={blocked} onClick={onPreflight} title="Check that the target can run this workflow"><CloudCog size={14} /> <span>Preflight</span></button>
    ) : null}
    <label className={`executor-picker ${executors.length > 1 ? '' : 'only'}`} title={`Runs on ${targetLabel(executor)}${mode === 'pro' ? ` (${executor})` : ''}`}>
      <span>Runs on</span>
      <select value={executor} onChange={(event) => onExecutor(event.target.value)} aria-label="Executor">
        {executors.map((item) => <option key={item} value={item}>{mode === 'pro' && item !== 'local' ? item : targetLabel(item)}</option>)}
      </select>
    </label>
    {runElsewhere ? null : <button className="command-button primary run-button" disabled={blocked} onClick={onRun} title={`Run workflow (${shortcutLabel('mod+enter')})`}><Play size={13} fill="currentColor" /> Run</button>}
  </>;
}

const HEALTH_LABELS = { ready: '', error: 'Not connected', connecting: 'Connecting' };

function HealthStatus({ health, busy, onReconnect }: Pick<TopbarProps, 'health' | 'busy' | 'onReconnect'>) {
  const label = busy ?? HEALTH_LABELS[health];
  // Being ready is the normal state, so only the exceptions are announced.
  if (!label) return null;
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
      <button role="radio" aria-checked={mode === 'easy'} className={mode === 'easy' ? 'active' : ''} onClick={() => onMode('easy')} title="Easy mode: essential settings only">Easy</button>
      <button role="radio" aria-checked={mode === 'pro'} className={mode === 'pro' ? 'active' : ''} onClick={() => onMode('pro')} title="Pro mode: every setting and view">Pro</button>
    </div>
  );
}

export function Topbar(props: TopbarProps): ReactElement {
  const { busy, onOpenSettings, onSignOut } = props;
  return (
    <header className="topbar">
      <DocumentControls {...props} />
      <HealthStatus {...props} />
      <div className="command-bar" role="toolbar" aria-label="Workflow commands">
        <EditControls {...props} />
        <ModeToggle {...props} />
        <RunControls {...props} />
        {onOpenSettings ? <button className="icon-button ghost" onClick={onOpenSettings} title="Desktop settings" aria-label="Desktop settings"><Settings size={15} /></button> : null}
        {onSignOut ? <button className="icon-button ghost" onClick={onSignOut} title="Sign out" aria-label="Sign out"><LogOut size={15} /></button> : null}
      </div>
      {busy ? <span className="busy-bar" aria-hidden /> : null}
    </header>
  );
}
