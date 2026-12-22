import type { ReactElement } from 'react';

import { ModalDialog } from './ModalDialog';

export function UnsavedDialog({ name, onSave, onDiscard, onCancel }: {
  name: string;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}): ReactElement {
  return (
    <ModalDialog title="Save your changes?" closeLabel="Keep editing" className="unsaved-dialog" onClose={onCancel}>
      <p>“{name}” has changes that aren’t saved. If you don’t save them, you can’t get them back.</p>
      <div className="dialog-actions split">
        <button className="command-button danger" type="button" onClick={onDiscard}>Don’t save</button>
        <span />
        <button className="command-button" type="button" onClick={onCancel}>Cancel</button>
        <button className="command-button primary" type="button" data-autofocus onClick={onSave}>Save</button>
      </div>
    </ModalDialog>
  );
}
