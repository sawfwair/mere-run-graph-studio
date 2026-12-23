import { describe, expect, it } from 'vitest';

import { ENGINE_CATALOG, ENGINE_GUIDE } from './engine-fixture.test-support';
import { blankDocument, TEST_CATALOG, withNodes } from './fixtures.test-support';
import { EMPTY_GUIDE, pickDownload, withSuggestedModels } from './model-guide';
import { foundModelFixes, readinessIssues, runBlockers, withFixes } from './readiness';
import type { StudioDocument } from './types';

const setArgument = (document: StudioDocument, nodeId: string, values: StudioDocument['inputs']): StudioDocument => ({
  ...document,
  graph: { ...document.graph, nodes: document.graph.nodes.map((node) => (node.id === nodeId ? { ...node, arguments: { ...node.arguments, ...values } } : node)) },
});
const summary = (document: StudioDocument, installed: string[] | null = null) =>
  readinessIssues(document, TEST_CATALOG, installed).map((issue) => `${issue.severity}: ${issue.title}`);

describe('readinessIssues', () => {
  it('starts with the first thing to do', () => {
    expect(summary(blankDocument())).toEqual(['blocker: Add a node to get started']);
  });

  it('says nothing while the catalog is still loading', () => {
    expect(readinessIssues(withNodes('image.upscale'), [], null)).toEqual([]);
  });

  it('warns about an empty prompt without blocking the run', () => {
    const document = withNodes('image.generate');
    expect(summary(document)).toEqual(['warning: Write a prompt for Generate image']);
    expect(runBlockers(readinessIssues(document, TEST_CATALOG, null))).toEqual([]);
    expect(summary(setArgument(document, 'generate', { prompt: 'a fox' }))).toEqual([]);
  });

  it('blocks on media that was never chosen, and skips settings with defaults', () => {
    expect(summary(withNodes('image.upscale'))).toEqual(['blocker: Connect “Image” on Upscale image']);
  });

  it('puts blockers first', () => {
    expect(summary(withNodes('image.generate', 'image.upscale'))[0]).toBe('blocker: Connect “Image” on Upscale image');
  });

  it('finds connections that point at something deleted', () => {
    const document = setArgument(withNodes('image.upscale'), 'upscale', { image: { $ref: 'nodes.gone.outputs.image' } });
    expect(summary(document)).toEqual(['blocker: Reconnect “Image” on Upscale image']);
    const input = setArgument(withNodes('image.generate'), 'generate', { prompt: { $ref: 'inputs.gone' } });
    expect(summary(input)).toEqual(['blocker: Reconnect “Prompt” on Generate image']);
  });

  it('checks workflow inputs against their values', () => {
    const base = setArgument(withNodes('image.generate'), 'generate', { prompt: { $ref: 'inputs.prompt' } });
    const document = { ...base, graph: { ...base.graph, inputs: {
      prompt: { type: 'string' as const, required: true },
      photo: { type: 'asset' as const, required: true },
      notes: { type: 'string' as const, required: true },
      style: { type: 'string' as const, required: true, default: 'film' },
    } }, inputs: { prompt: '', notes: '' } };
    expect(summary(document)).toEqual(['blocker: Choose a file for “Photo”', 'warning: Write a prompt']);
    expect(readinessIssues({ ...document, inputs: { ...document.inputs, prompt: 'x', photo: 'a.png' } }, TEST_CATALOG, null)).toEqual([]);
  });

  it('mentions models only once the target has reported them', () => {
    const document = setArgument(withNodes('image.generate'), 'generate', { prompt: 'a fox', model: 'image-big' });
    expect(summary(document, null)).toEqual([]);
    expect(readinessIssues(document, TEST_CATALOG, ['image-small'])).toMatchObject([{ severity: 'warning', model: 'image-big', nodeId: 'generate' }]);
    expect(summary(document, ['image-big'])).toEqual([]);
  });

  it('warns about nodes this installation does not have', () => {
    const document = withNodes('image.generate');
    document.graph.nodes[0] = { ...document.graph.nodes[0], kind: 'image.unknown' };
    expect(summary(document)).toEqual(['warning: image.unknown isn’t available here']);
  });

  it('leaves unset secrets to the runtime', () => {
    const document = setArgument(withNodes('image.publish'), 'publish', { image: 'photo.png' });
    expect(summary(document)).toEqual([]);
  });

  it('offers an installed model where the engine default may be missing', () => {
    const document = setArgument(withNodes('image.generate'), 'generate', { prompt: 'a fox' });
    const catalog = withSuggestedModels(TEST_CATALOG, ['image-small'], EMPTY_GUIDE, {});
    expect(readinessIssues(document, catalog, ['image-small'])).toMatchObject([
      { title: 'Choose a model for Generate image', nodeId: 'generate', fix: { field: 'model', value: 'image-small' } },
    ]);
    expect(readinessIssues(document, catalog, null)).toEqual([]);
  });

  it('swaps a suggested download for an installed model that turns up, but keeps a chosen one', () => {
    const catalog = withSuggestedModels(ENGINE_CATALOG, ['image-flux3-klein'], ENGINE_GUIDE, {});
    const suggested = pickDownload(ENGINE_CATALOG.find((entry) => entry.kind === 'image.generate')!, ENGINE_GUIDE)!.id;
    const waiting = setArgument(withNodes('image.generate'), 'generate', { model: suggested }).graph;
    const fixes = foundModelFixes(waiting, catalog, suggested, ENGINE_GUIDE);
    expect(withFixes(waiting, fixes).nodes[0].arguments.model).toBe('image-flux3-klein');
    const chosen = setArgument(withNodes('image.generate'), 'generate', { model: 'image-flux2-dev' }).graph;
    expect(foundModelFixes(chosen, catalog, 'image-flux2-dev', ENGINE_GUIDE)).toEqual([]);
    expect(foundModelFixes(waiting, ENGINE_CATALOG, suggested, ENGINE_GUIDE)).toEqual([]);
  });
});
