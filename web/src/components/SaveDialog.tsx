import { useState, type ReactElement } from 'react';
import { AlertTriangle, FolderOpen } from 'lucide-react';

import { normalizeProjectPath, projectAtPath, suggestedProjectPath } from '../project-paths';
import type { ProjectSummary } from '../types';
import { ModalDialog } from './ModalDialog';

export interface SaveTarget { name: string; path: string }

/** Names a workflow and shows where it goes, before anything is written. */
export function SaveDialog({ name: initialName, currentPath, projects, onSave, onClose }: {
  name: string;
  /** Set for "Save as", so the copy gets its own name and path. */
  currentPath: string | null;
  projects: ProjectSummary[];
  onSave: (target: SaveTarget) => void;
  onClose: () => void;
}): ReactElement {
  const [name, setName] = useState(currentPath ? `${initialName} copy` : initialName);
  const [customPath, setCustomPath] = useState<string | null>(null);
  const path = customPath ?? suggestedProjectPath(name, projects);
  const replaces = projectAtPath(path, projects);
  const ready = Boolean(name.trim() && normalizeProjectPath(path));

  return (
    <ModalDialog title={currentPath ? 'Save as' : 'Save workflow'} closeLabel="Close save dialog" onClose={onClose}>
      <form className="save-form" onSubmit={(event) => {
        event.preventDefault();
        if (ready) onSave({ name: name.trim(), path: normalizeProjectPath(path) });
      }}>
        <label className="field"><span>Name</span>
          <input value={name} data-autofocus maxLength={120} onFocus={(event) => event.target.select()} onChange={(event) => setName(event.target.value)} />
        </label>
        {customPath === null ? (
          <p className="save-location"><FolderOpen size={13} /><span>Saves to <code>{path}</code></span>
            <button className="text-button" type="button" onClick={() => setCustomPath(path)}>Change</button></p>
        ) : (
          <label className="field"><span>Location in your workspace</span>
            <input value={customPath} spellCheck={false} onChange={(event) => setCustomPath(event.target.value)} />
          </label>
        )}
        {replaces ? <p className="dialog-warning" role="alert"><AlertTriangle size={14} /><span>“{replaces.name}” is already saved here. Saving replaces it.</span></p> : null}
        <div className="dialog-actions">
          <button className="command-button" type="button" onClick={onClose}>Cancel</button>
          <button className={`command-button ${replaces ? 'danger' : 'primary'}`} type="submit" disabled={!ready}>{replaces ? 'Replace' : 'Save'}</button>
        </div>
      </form>
    </ModalDialog>
  );
}
