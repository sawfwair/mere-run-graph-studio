import { describe, expect, it } from 'vitest';

import { bestPort, connectSuggestion, exposeArgument, exposeResult, inputDefinitionFor, wireSuggestions, wireType } from './connections';
import { TEST_CATALOG, testEntry, withNodes } from './fixtures.test-support';
import type { WireSuggestion } from './connections';

const kinds = (suggestions: WireSuggestion[]) => suggestions.map(({ entry, field }) => `${entry.kind}.${field.name}`);

describe('wire suggestions', () => {
  it('offers nodes that accept a result, on the port that fits best', () => {
    const wire = { nodeId: 'generate', handle: 'image', from: 'source' as const };
    expect(kinds(wireSuggestions(withNodes('image.generate').graph, TEST_CATALOG, wire)))
      .toEqual(['image.upscale.image', 'video.generate.image', 'image.publish.image']);
  });

  it('offers nodes that can feed a setting', () => {
    const wire = { nodeId: 'generate', handle: 'prompt', from: 'target' as const };
    expect(kinds(wireSuggestions(withNodes('image.generate').graph, TEST_CATALOG, wire))).toEqual(['text.value.text']);
  });

  it('never lands on a secret and ignores unknown ports', () => {
    const text = { nodeId: 'value', handle: 'text', from: 'source' as const };
    expect(kinds(wireSuggestions(withNodes('text.value').graph, TEST_CATALOG, text))).not.toContain('image.publish.api_token');
    expect(wireSuggestions(withNodes('text.value').graph, TEST_CATALOG, { ...text, handle: 'missing' })).toEqual([]);
  });

  it('reads the type of a workflow input', () => {
    const document = withNodes('image.generate');
    document.graph.inputs = { photo: { type: 'asset' } };
    const wire = { nodeId: 'graph-input:photo', handle: '__graph-input', from: 'source' as const };
    expect(wireType(document.graph, TEST_CATALOG, wire)).toBe('asset');
    const next = connectSuggestion(document, wire, { entry: testEntry('image.upscale'), field: testEntry('image.upscale').inputs[0] }, { x: 10.4, y: 20 });
    expect(next.document.graph.nodes.at(-1)?.arguments.image).toEqual({ $ref: 'inputs.photo' });
    expect(next.document.sidecar.nodes[next.nodeId]).toEqual({ x: 10, y: 20 });
  });
});

describe('bestPort', () => {
  const wire = { nodeId: 'generate', handle: 'image', from: 'source' as const };

  it('uses a free port before replacing a connection', () => {
    const document = withNodes('image.generate', 'video.generate');
    expect(bestPort(document.graph, TEST_CATALOG, wire, 'generate-2')?.name).toBe('image');
    document.graph.nodes[1].arguments.image = { $ref: 'nodes.generate.outputs.image' };
    expect(bestPort(document.graph, TEST_CATALOG, wire, 'generate-2')?.name).toBe('end_image');
    document.graph.nodes[1].arguments.end_image = { $ref: 'nodes.generate.outputs.image' };
    expect(bestPort(document.graph, TEST_CATALOG, wire, 'generate-2')?.name).toBe('image');
  });

  it('finds nothing on the same node or an incompatible one', () => {
    const document = withNodes('image.generate', 'text.value');
    expect(bestPort(document.graph, TEST_CATALOG, wire, 'generate')).toBeNull();
    expect(bestPort(document.graph, TEST_CATALOG, wire, 'value')).toBeNull();
    expect(bestPort(document.graph, TEST_CATALOG, { nodeId: 'generate', handle: 'prompt', from: 'target' }, 'value')?.name).toBe('text');
  });
});

describe('connectSuggestion', () => {
  it('wires in the direction the wire was dragged', () => {
    const document = withNodes('image.generate');
    const forward = connectSuggestion(document, { nodeId: 'generate', handle: 'image', from: 'source' },
      { entry: testEntry('video.generate'), field: testEntry('video.generate').inputs[1] }, { x: 0, y: 0 });
    expect(forward.document.graph.nodes.at(-1)?.arguments.image).toEqual({ $ref: 'nodes.generate.outputs.image' });
    const backward = connectSuggestion(document, { nodeId: 'generate', handle: 'prompt', from: 'target' },
      { entry: testEntry('text.value'), field: testEntry('text.value').outputs[0] }, { x: 0, y: 0 });
    expect(backward.document.graph.nodes[0].arguments.prompt).toEqual({ $ref: 'nodes.value.outputs.text' });
    expect(document.graph.nodes).toHaveLength(1);
  });
});

describe('exposing settings and results', () => {
  it('keeps the current value, limits and choices', () => {
    const document = withNodes('image.generate');
    document.graph.nodes[0].arguments.prompt = 'a fox';
    const { document: next, name } = exposeArgument(document, 'generate', testEntry('image.generate').inputs[0], { x: 1, y: 2 });
    expect(name).toBe('prompt');
    expect(next.graph.inputs.prompt).toEqual({ type: 'string', required: true, multiline: true });
    expect(next.inputs.prompt).toBe('a fox');
    expect(next.graph.nodes[0].arguments.prompt).toEqual({ $ref: 'inputs.prompt' });
    expect(next.sidecar.inputs?.prompt).toEqual({ x: 1, y: 2 });
    expect(inputDefinitionFor({ name: 'size', type: 'enum', values: ['s', 'm'], default: 's' }))
      .toEqual({ type: 'enum', required: false, values: ['s', 'm'], default: 's' });
  });

  it('gives a second field its own name', () => {
    const field = testEntry('image.generate').inputs[0];
    const first = exposeArgument(withNodes('image.generate', 'video.generate'), 'generate', field, { x: 0, y: 0 });
    expect(exposeArgument(first.document, 'generate-2', field, { x: 0, y: 0 }).name).toBe('prompt-2');
  });

  it('does not copy a connection into the form value', () => {
    const document = withNodes('image.generate');
    document.graph.nodes[0].arguments.prompt = { $ref: 'nodes.other.outputs.text' };
    expect(exposeArgument(document, 'generate', testEntry('image.generate').inputs[0], { x: 0, y: 0 }).document.inputs.prompt).toBe('');
  });

  it('declares a result with or without a position', () => {
    const document = withNodes('image.generate');
    expect(exposeResult(document, 'generate', 'image', { x: 5.2, y: 6 }).document.sidecar.outputs?.image).toEqual({ x: 5, y: 6 });
    expect(exposeResult(document, 'generate', 'image').document.graph.outputs.image).toEqual({ $ref: 'nodes.generate.outputs.image' });
  });
});
