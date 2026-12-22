import type { StudioDocument } from './types';

// Undo works in the steps a person thinks in. Typing a sentence or dragging a
// slider reaches the document as dozens of small edits, which used to be dozens
// of undo steps and pushed real changes out of the history. Edits that continue
// the previous one share its step; switching from typing to deleting starts a
// new one, as native text fields do.

const MERGE_WINDOW_MS = 1200;

export interface EditMark { key: string; at: number }

interface Change { path: string; before: unknown; after: unknown }

function isContainer(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function entriesOf(value: object): Map<string, unknown> {
  return new Map(Object.entries(value));
}

/** Differing leaves, stopping early because only a single change is of interest. */
function changedLeaves(before: unknown, after: unknown, path: string, found: Change[]): Change[] {
  if (Object.is(before, after) || found.length > 1) return found;
  if (!isContainer(before) || !isContainer(after)) {
    found.push({ path, before, after });
    return found;
  }
  const left = entriesOf(before);
  const right = entriesOf(after);
  for (const key of new Set([...left.keys(), ...right.keys()])) {
    changedLeaves(left.get(key), right.get(key), `${path}/${key}`, found);
  }
  return found;
}

/** Names the kind of edit when it is one that can continue, such as typing in one field. */
export function continuingEdit(before: StudioDocument, after: StudioDocument): string | null {
  const [change, another] = changedLeaves(before, after, '', []);
  if (!change || another) return null;
  if (typeof change.before === 'number' && typeof change.after === 'number') return `number:${change.path}`;
  if (typeof change.before !== 'string' || typeof change.after !== 'string') return null;
  return `${change.after.length >= change.before.length ? 'typing' : 'deleting'}:${change.path}`;
}

export function continues(previous: EditMark | null | undefined, next: EditMark | null): boolean {
  return Boolean(previous && next && previous.key === next.key && next.at - previous.at <= MERGE_WINDOW_MS);
}
