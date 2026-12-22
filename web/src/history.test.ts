import { describe, expect, it } from 'vitest';

import { blankDocument, withNodes } from './fixtures.test-support';
import { commitHistory, redoHistory, undoHistory, type DocumentHistory } from './history';
import type { JsonValue, StudioDocument } from './types';

const start = (document: StudioDocument): DocumentHistory => ({ past: [], present: document, future: [], savedKey: '' });
const withArgument = (document: StudioDocument, name: string, value: JsonValue): StudioDocument => {
  const next = structuredClone(document);
  next.graph.nodes[0].arguments[name] = value;
  return next;
};
/** Replays edits made `gap` ms apart. */
const replay = (history: DocumentHistory, edits: ((document: StudioDocument) => StudioDocument)[], gap = 100): DocumentHistory =>
  edits.reduce((current, edit, index) => commitHistory(current, edit(current.present), { at: index * gap }), history);
const typing = (texts: string[]) => texts.map((text) => (document: StudioDocument) => withArgument(document, 'prompt', text));

describe('undo steps', () => {
  it('treats a typed phrase as one step', () => {
    const history = replay(start(withNodes('image.generate')), typing(['a', 'a ', 'a f', 'a fo', 'a fox']));
    expect(history.past).toHaveLength(1);
    expect(undoHistory(history).present.graph.nodes[0].arguments.prompt).toBe('');
    expect(redoHistory(undoHistory(history)).present.graph.nodes[0].arguments.prompt).toBe('a fox');
  });

  it('starts a new step after a pause, or when typing turns into deleting', () => {
    expect(replay(start(withNodes('image.generate')), typing(['a', 'ab', 'abc']), 5000).past).toHaveLength(3);
    const history = replay(start(withNodes('image.generate')), typing(['a fox', 'a fo']));
    expect(undoHistory(history).present.graph.nodes[0].arguments.prompt).toBe('a fox');
  });

  it('merges a slider drag but not edits to different settings', () => {
    const base = withArgument(withArgument(withNodes('image.generate'), 'seed', 0), 'steps', 1);
    const drag = [1, 2, 3].map((seed) => (document: StudioDocument) => withArgument(document, 'seed', seed));
    expect(replay(start(base), drag).past).toHaveLength(1);
    expect(replay(start(base), [...drag, (document) => withArgument(document, 'steps', 2)]).past).toHaveLength(2);
  });

  it('never merges structural edits', () => {
    const add = (...kinds: string[]) => () => withNodes(...kinds);
    expect(replay(start(blankDocument()), [add('image.generate'), add('image.generate', 'image.upscale')]).past).toHaveLength(2);
  });

  it('joins repeated commits of a named gesture', () => {
    const base = withNodes('image.generate', 'image.upscale');
    const nudge = (document: StudioDocument, dx: number): StudioDocument => ({ ...document, sidecar: { ...document.sidecar,
      nodes: Object.fromEntries(Object.entries(document.sidecar.nodes).map(([id, at]) => [id, { ...at, x: at.x + dx }])) } });
    let history = start(base);
    for (let index = 0; index < 4; index += 1) history = commitHistory(history, nudge(history.present, 16), { gesture: 'nudge', at: index * 50 });
    expect(history.past).toHaveLength(1);
    expect(undoHistory(history).present.sidecar.nodes).toEqual(base.sidecar.nodes);
  });

  it('does not let a new edit join one that was undone', () => {
    const history = undoHistory(replay(start(withNodes('image.generate')), typing(['a', 'ab'])));
    expect(commitHistory(history, withArgument(history.present, 'prompt', 'x'), { at: 150 }).past).toHaveLength(1);
  });
});
