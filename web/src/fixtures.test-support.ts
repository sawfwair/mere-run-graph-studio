import { addCatalogNode, createGraph, createSidecar } from './graph';
import type { CatalogEntry, StudioDocument } from './types';

// A small catalog with the shapes the real one has: prompts, seeds, optional and
// required media, a value node, and a node whose settings all have defaults.
export const TEST_CATALOG: CatalogEntry[] = [
  { kind: 'image.generate', title: 'Generate image', category: 'image',
    inputs: [{ name: 'prompt', type: 'string', required: true }, { name: 'model', type: 'string', required: false }, { name: 'seed', type: 'integer', required: false, minimum: 0 }],
    outputs: [{ name: 'image', type: 'asset' }] },
  { kind: 'image.upscale', title: 'Upscale image', category: 'image',
    inputs: [{ name: 'image', type: 'asset', required: true }, { name: 'scale', type: 'integer', required: true, default: 2 }],
    outputs: [{ name: 'image', type: 'asset' }] },
  { kind: 'video.generate', title: 'Generate video', category: 'video',
    inputs: [{ name: 'prompt', type: 'string', required: true }, { name: 'image', type: 'asset', required: false }, { name: 'end_image', type: 'asset', required: false }],
    outputs: [{ name: 'video', type: 'asset' }] },
  { kind: 'text.value', title: 'Text', category: 'values', presentation: { style: 'material', primary_argument: 'value' },
    inputs: [{ name: 'value', type: 'string', required: true, multiline: true }], outputs: [{ name: 'text', type: 'string' }] },
  { kind: 'image.publish', title: 'Publish image', category: 'image',
    inputs: [{ name: 'image', type: 'asset', required: true }, { name: 'api_token', type: 'string', secret: true, required: true }], outputs: [] },
];

export const testEntry = (kind: string): CatalogEntry => {
  const entry = TEST_CATALOG.find((candidate) => candidate.kind === kind);
  if (!entry) throw new Error(`No test entry: ${kind}`);
  return entry;
};

export const blankDocument = (): StudioDocument => ({ graph: createGraph(), inputs: {}, sidecar: createSidecar() });

export function withNodes(...kinds: string[]): StudioDocument {
  return kinds.reduce((document, kind) => {
    const added = addCatalogNode(document.graph, document.sidecar, testEntry(kind));
    return { ...document, graph: added.graph, sidecar: added.sidecar };
  }, blankDocument());
}
