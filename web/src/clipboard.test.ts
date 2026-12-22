import { describe, expect, it } from 'vitest';

import { copyNodes, PASTE_OFFSET, pasteNodes } from './clipboard';
import { blankDocument, withNodes } from './fixtures.test-support';
import type { GraphFragment } from './clipboard';
import type { StudioDocument } from './types';

function chain(): StudioDocument {
  const document = withNodes('image.generate', 'image.upscale');
  document.graph.inputs = { prompt: { type: 'string' } };
  document.graph.nodes[0].arguments.prompt = { $ref: 'inputs.prompt' };
  document.graph.nodes[1].arguments.image = { $ref: 'nodes.generate.outputs.image' };
  document.graph.nodes[1].depends_on = ['generate'];
  return document;
}
const copied = (document: StudioDocument, ids: string[]): GraphFragment => {
  const fragment = copyNodes(document, ids);
  if (!fragment) throw new Error('Nothing was copied');
  return fragment;
};

describe('copy and paste', () => {
  it('copies nothing when nothing is selected', () => {
    expect(copyNodes(chain(), [])).toBeNull();
    expect(copyNodes(chain(), ['missing'])).toBeNull();
  });

  it('rewires connections inside the copy to the copy', () => {
    const document = chain();
    const { document: next, nodeIds } = pasteNodes(document, copied(document, ['generate', 'upscale']));
    expect(nodeIds).toEqual(['generate-2', 'upscale-2']);
    const upscale = next.graph.nodes.find((node) => node.id === 'upscale-2');
    expect(upscale?.arguments.image).toEqual({ $ref: 'nodes.generate-2.outputs.image' });
    expect(upscale?.depends_on).toEqual(['generate-2']);
    expect(document.graph.nodes).toHaveLength(2);
  });

  it('keeps the upstream connection when only the later node is duplicated', () => {
    const document = chain();
    const { document: next } = pasteNodes(document, copied(document, ['upscale']));
    expect(next.graph.nodes.at(-1)).toMatchObject({ id: 'upscale-2', arguments: { image: { $ref: 'nodes.generate.outputs.image' } }, depends_on: ['generate'] });
  });

  it('drops only what cannot be resolved in another workflow', () => {
    const document = chain();
    document.graph.nodes[1].arguments.layers = [{ $ref: 'nodes.generate.outputs.image' }, 'photo.png'];
    const { document: next } = pasteNodes(blankDocument(), copied(document, ['upscale']));
    expect(next.graph.nodes[0].arguments).toEqual({ scale: 2, layers: [null, 'photo.png'] });
    expect(next.graph.nodes[0]).not.toHaveProperty('depends_on');
    expect(pasteNodes(blankDocument(), copied(document, ['generate'])).document.graph.nodes[0].arguments).not.toHaveProperty('prompt');
  });

  it('lands beside the original, or where it was asked to', () => {
    const document = chain();
    const source = document.sidecar.nodes.generate;
    const beside = pasteNodes(document, copied(document, ['generate']));
    expect(beside.document.sidecar.nodes['generate-2']).toEqual({ x: source.x + PASTE_OFFSET, y: source.y + PASTE_OFFSET });
    const placed = pasteNodes(document, copied(document, ['generate', 'upscale']), { x: 1000, y: 500 });
    expect(placed.document.sidecar.nodes['generate-2']).toMatchObject({ x: 1000, y: 500 });
    expect(placed.document.sidecar.nodes['upscale-2'].x).toBeGreaterThan(1000);
  });

  it('is not affected by later edits to the original', () => {
    const document = chain();
    const fragment = copied(document, ['generate']);
    document.graph.nodes[0].arguments.prompt = 'changed';
    expect(fragment.nodes[0].arguments.prompt).toEqual({ $ref: 'inputs.prompt' });
  });
});
