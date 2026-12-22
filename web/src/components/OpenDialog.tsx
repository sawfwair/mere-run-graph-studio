import { useState, type ReactElement } from 'react';
import { Search, Upload, Workflow } from 'lucide-react';

import { matchingProjects } from '../project-paths';
import { formatRelativeTime } from '../ui';
import type { ProjectSummary } from '../types';
import { ModalDialog } from './ModalDialog';

export function OpenDialog({ projects, currentPath, onOpen, onImport, onClose }: {
  projects: ProjectSummary[];
  currentPath: string | null;
  onOpen: (path: string) => void;
  onImport: () => void;
  onClose: () => void;
}): ReactElement {
  const [query, setQuery] = useState('');
  const shown = matchingProjects(projects, query);
  return (
    <ModalDialog title="Open workflow" closeLabel="Close open dialog" wide onClose={onClose}>
      {projects.length > 6 ? (
        <label className="search-field open-search"><Search size={14} />
          <input value={query} data-autofocus placeholder="Search saved workflows" aria-label="Search saved workflows" onChange={(event) => setQuery(event.target.value)} />
        </label>
      ) : null}
      <div className="project-list">
        {shown.map((project) => (
          <button key={project.path} onClick={() => onOpen(project.path)}>
            <Workflow size={15} />
            <span><strong>{project.name}{project.path === currentPath ? <em> · open now</em> : null}</strong><small>{project.path}</small></span>
            <time dateTime={project.modified_at} title={new Date(project.modified_at).toLocaleString()}>{formatRelativeTime(project.modified_at)}</time>
          </button>
        ))}
        {!projects.length ? <div className="empty-state">Nothing saved yet. Workflows you save appear here.</div> : null}
        {projects.length && !shown.length ? <div className="empty-state">No saved workflow matches “{query}”.</div> : null}
      </div>
      <div className="dialog-actions split">
        <button className="command-button" type="button" onClick={onImport}><Upload size={13} /> Import a project file</button>
        <span />
        <button className="command-button" type="button" onClick={onClose}>Close</button>
      </div>
    </ModalDialog>
  );
}
