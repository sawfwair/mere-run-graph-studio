import type { ReactElement } from 'react';

import type { ProjectSummary } from '../types';
import { OpenDialog } from './OpenDialog';
import { SaveDialog, type SaveTarget } from './SaveDialog';
import { UnsavedDialog } from './UnsavedDialog';

export interface SaveRequest {
  projects: ProjectSummary[];
  /** "Save as": the open file stays as it is and a copy is written. */
  copy: boolean;
  /** What was waiting for this save, such as opening another workflow. */
  then: (() => void) | null;
}

interface FileDialogsProps {
  name: string;
  currentPath: string | null;
  projects: ProjectSummary[];
  saveRequest: SaveRequest | null;
  openListShown: boolean;
  unsavedPending: boolean;
  onSave: (target: SaveTarget, then: SaveRequest['then']) => void;
  onCloseSave: () => void;
  onOpen: (path: string) => void;
  onImport: () => void;
  onCloseOpen: () => void;
  onSaveUnsaved: () => void;
  onDiscardUnsaved: () => void;
  onKeepUnsaved: () => void;
}

/** Everything the app asks before it writes over, opens, or lets go of a workflow. */
export function FileDialogs(props: FileDialogsProps): ReactElement {
  const { name, currentPath, projects, saveRequest, openListShown, unsavedPending } = props;
  return <>
    {saveRequest ? <SaveDialog
      name={name}
      currentPath={saveRequest.copy ? currentPath : null}
      projects={saveRequest.projects}
      onClose={props.onCloseSave}
      onSave={(target) => props.onSave(target, saveRequest.then)}
    /> : null}
    {openListShown ? <OpenDialog
      projects={projects}
      currentPath={currentPath}
      onOpen={props.onOpen}
      onImport={props.onImport}
      onClose={props.onCloseOpen}
    /> : null}
    {unsavedPending ? <UnsavedDialog
      name={name}
      onSave={props.onSaveUnsaved}
      onDiscard={props.onDiscardUnsaved}
      onCancel={props.onKeepUnsaved}
    /> : null}
  </>;
}
