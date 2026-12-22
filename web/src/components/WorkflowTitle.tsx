import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Pencil } from 'lucide-react';

function TitleInput({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const [draft, setDraft] = useState(name);
  const input = useRef<HTMLInputElement>(null);
  // Renaming was just asked for, so typing should replace the name straight away.
  useEffect(() => { input.current?.select(); }, []);
  return (
    <input
      ref={input}
      className="workflow-title-input"
      value={draft}
      maxLength={120}
      aria-label="Workflow name"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => onDone(draft.trim())}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onDone(draft.trim());
        if (event.key === 'Escape') onDone(null);
      }}
    />
  );
}

/** The workflow name, renamed in place. */
export function WorkflowTitle({ name, location, onRename }: {
  name: string;
  location: string | null;
  onRename: (name: string) => void;
}): ReactElement {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return <TitleInput name={name} onDone={(next) => {
      setEditing(false);
      if (next && next !== name) onRename(next);
    }} />;
  }
  return (
    <h1 className="topbar-title" title={location ?? name}>
      <button className="workflow-title" onClick={() => setEditing(true)} aria-label={`Rename workflow ${name}`}>
        <span>{name}</span><Pencil size={12} aria-hidden="true" />
      </button>
    </h1>
  );
}
