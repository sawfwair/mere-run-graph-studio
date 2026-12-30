import { useState, type ReactElement, type ReactNode } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { CheckCircle2, ChevronRight, FolderOpen, HardDrive, TerminalSquare, X } from 'lucide-react';

import appIcon from '../assets/app-icon.webp';
import type { DesktopConfiguration, DesktopStatus } from '../runtime';
import { useModalDialog } from '../use-modal-dialog';

interface DesktopSetupProps {
  status: DesktopStatus;
  settings?: boolean;
  /** Opens over the editor instead of taking the whole window. */
  overlay?: boolean;
  saving: boolean;
  error: string | null;
  onSave: (configuration: DesktopConfiguration) => void;
  onCancel?: () => void;
  tools?: ReactNode;
}

function SetupHeading({ status, settings, onCancel }: Pick<DesktopSetupProps, 'status' | 'settings' | 'onCancel'>) {
  return (
    <div className="setup-heading">
      <img src={appIcon} width={64} height={64} alt="" />
      <div>
        <span className="setup-eyebrow">Mere Graph Studio {status.app_version}</span>
        <h1 id="setup-title">{settings ? 'Desktop settings' : 'Set up Graph Studio'}</h1>
        <p>{settings ? 'Choose where your work is kept and which tools run it.' : 'Build image, video, and audio workflows, and run them on this computer.'}</p>
      </div>
      {onCancel ? <button className="icon-button setup-close" onClick={onCancel} title="Close settings" aria-label="Close settings"><X size={16} /></button> : null}
    </div>
  );
}

function CommandPathField({ title, description, path, placeholder, available, configuredPath, version, optional, onPath, onChoose }: {
  title: string;
  description: string;
  path: string;
  placeholder: string;
  available: boolean;
  configuredPath?: string | null;
  version?: string | null;
  optional?: boolean;
  onPath: (path: string) => void;
  onChoose: () => void;
}) {
  const valid = available && path === (configuredPath ?? "");
  return (
    <label className={`setup-field ${optional ? 'optional' : ''}`}>
      <span><TerminalSquare size={16} /><strong>{title}</strong><small>{description}</small></span>
      <div><input value={path} onChange={(event) => onPath(event.target.value)} placeholder={placeholder} /><button onClick={onChoose} type="button"><FolderOpen size={15} /> Choose</button></div>
      {valid ? <em className="setup-valid"><CheckCircle2 size={13} /> {version}</em> : null}
    </label>
  );
}

function submitLabel(saving: boolean, settings: boolean): string {
  if (saving) return 'Checking configuration';
  return settings ? 'Save settings' : 'Open Graph Studio';
}

function SetupFooter({ saving, settings, workspace, mereRun, onSubmit }: {
  saving: boolean;
  settings: boolean;
  workspace: string;
  mereRun: string;
  onSubmit: () => void;
}) {
  const missing = [mereRun.trim() ? '' : 'mere.run', workspace.trim() ? '' : 'a workspace folder'].filter(Boolean);
  return (
    <footer className="setup-footer">
      <small>{missing.length ? `Still needed: ${missing.join(' and ')}.` : 'You can change these later in Desktop settings.'}</small>
      <button className="command-button primary setup-continue" disabled={saving || missing.length > 0} onClick={onSubmit}>
        {submitLabel(saving, settings)}
      </button>
    </footer>
  );
}

function SettingsDialog({ onClose, children }: { onClose?: () => void; children: ReactNode }) {
  const ref = useModalDialog();
  return (
    <dialog ref={ref} className="settings-dialog" aria-labelledby="setup-title" onCancel={(event) => {
      // Escape asks the parent to unmount instead of closing behind its back.
      event.preventDefault();
      onClose?.();
    }}>
      {children}
    </dialog>
  );
}

function SetupFrame({ overlay, onClose, children }: { overlay: boolean; onClose?: () => void; children: ReactNode }) {
  if (overlay) return <SettingsDialog onClose={onClose}>{children}</SettingsDialog>;
  return <main className="desktop-setup">{children}</main>;
}

export function DesktopSetup({ status, settings = false, overlay = false, saving, error, onSave, onCancel, tools }: DesktopSetupProps): ReactElement {
  const [workspace, setWorkspace] = useState(status.workspace);
  const [mereRun, setMereRun] = useState(status.mere_run.path ?? '');
  const [workflowTools, setWorkflowTools] = useState(status.workflow_tools.path ?? '');

  // A new status from the host (after save or re-detection) replaces the fields.
  const [shownStatus, setShownStatus] = useState(status);
  if (shownStatus !== status) {
    setShownStatus(status);
    setWorkspace(status.workspace);
    setMereRun(status.mere_run.path ?? '');
    setWorkflowTools(status.workflow_tools.path ?? '');
  }

  const chooseWorkspace = async () => {
    const selected = await open({ directory: true, multiple: false, title: 'Choose a Graph Studio workspace' });
    if (typeof selected === 'string') setWorkspace(selected);
  };

  const chooseCommand = async (title: string, update: (path: string) => void) => {
    const selected = await open({ directory: false, multiple: false, title });
    if (typeof selected === 'string') update(selected);
  };

  const submit = () => onSave({
    workspace: workspace.trim(),
    mere_run_command: mereRun.trim(),
    workflow_tools_command: workflowTools.trim(),
    onboarding_complete: true,
  });

  return (
    <SetupFrame overlay={overlay} onClose={onCancel}>
      <section className="setup-card" aria-labelledby="setup-title">
        <SetupHeading status={status} settings={settings} onCancel={onCancel} />

        {tools}

        <div className="setup-grid">
          <label className="setup-field">
            <span><HardDrive size={16} /><strong>Workspace folder</strong><small>Your workflows and everything they make are kept here</small></span>
            <div><input value={workspace} onChange={(event) => setWorkspace(event.target.value)} /><button onClick={() => void chooseWorkspace()} type="button"><FolderOpen size={15} /> Choose</button></div>
          </label>
        </div>
        <details className="setup-advanced" open={settings || undefined}>
          <summary><ChevronRight size={14} /> Tool locations <small>Only if Graph Studio can’t find them</small></summary>
          <CommandPathField title="mere.run" description="Required to validate and run workflows" path={mereRun} placeholder="Select the mere.run executable" available={status.mere_run.available} configuredPath={status.mere_run.path} version={status.mere_run.version} onPath={setMereRun} onChoose={() => void chooseCommand('Choose the mere.run executable', setMereRun)} />
          <CommandPathField title="Workflow tools" description="Install Dataset Tools for templates, programs, and ComfyUI import" path={workflowTools} placeholder="Use the install managed by mere.run" available={status.workflow_tools.available} configuredPath={status.workflow_tools.path} version={status.workflow_tools.version} optional onPath={setWorkflowTools} onChoose={() => void chooseCommand('Choose workflow tools', setWorkflowTools)} />
        </details>

        {error ? <div className="setup-error" role="alert">{error}</div> : null}
        <SetupFooter saving={saving} settings={settings} workspace={workspace} mereRun={mereRun} onSubmit={submit} />
      </section>
    </SetupFrame>
  );
}
