import { describe, expect, it } from 'vitest';

import { appFields, resolveOutputs, variationCandidates } from './app-mode';
import { ENGINE_CATALOG, ENGINE_GUIDE, ENGINE_INSTALLED } from './engine-fixture.test-support';
import { blankDocument, TEST_CATALOG, testEntry } from './fixtures.test-support';
import { withSuggestedModels } from './model-guide';
import { readinessIssues } from './readiness';
import { buildStarter, starterGoals, titleFromPrompt } from './starters';
import type { CatalogEntry } from './types';

const goal = (id: string, catalog = TEST_CATALOG) => {
  const found = starterGoals(catalog).find((candidate) => candidate.id === id);
  if (!found) throw new Error(`No goal: ${id}`);
  return found;
};

describe('starterGoals', () => {
  it('offers only what the catalog can make', () => {
    expect(starterGoals(TEST_CATALOG).map((item) => item.id)).toEqual(['image', 'video', 'image-video']);
    expect(starterGoals([])).toEqual([]);
    expect(starterGoals([testEntry('image.upscale')])).toEqual([]);
  });

  it('offers a video that needs a picture only as the second step', () => {
    const strict: CatalogEntry = { ...testEntry('video.generate'),
      inputs: [{ name: 'prompt', type: 'string', required: true }, { name: 'image', type: 'asset', required: true }] };
    expect(starterGoals([testEntry('image.generate'), strict]).map((item) => item.id)).toEqual(['image', 'image-video']);
  });

  it('prefers the standard generator over another provider in the same category', () => {
    const other: CatalogEntry = { ...testEntry('image.generate'), kind: 'image.remote', provider: { id: 'someone-else' } };
    expect(goal('image', [other, ...TEST_CATALOG]).steps[0].kind).toBe('image.generate');
  });
});

describe('buildStarter', () => {
  it('builds a workflow that is ready to run as a form', () => {
    const document = buildStarter(goal('image'), '  A red fox asleep in snow, soft light ', { random: () => 0.5 });
    expect(document.graph.name).toBe('A red fox asleep in snow');
    expect(document.inputs).toEqual({ prompt: 'A red fox asleep in snow, soft light', seed: 500_000_000 });
    expect(document.graph.nodes[0].arguments).toMatchObject({ prompt: { $ref: 'inputs.prompt' }, seed: { $ref: 'inputs.seed' } });
    expect(appFields(document.graph, document.sidecar).map((field) => field.name)).toEqual(['prompt', 'seed']);
    expect(resolveOutputs(document.graph)).toEqual([{ name: 'image', nodeId: 'generate', outputName: 'image' }]);
    expect(variationCandidates(document.graph)[0]?.kind).toBe('seed');
    expect(readinessIssues(document, TEST_CATALOG, null)).toEqual([]);
  });

  it('shares one prompt and wires the picture into the video', () => {
    const document = buildStarter(goal('image-video'), 'A paper boat', { random: () => 0.1 });
    const [image, video] = document.graph.nodes;
    expect(Object.keys(document.graph.inputs)).toEqual(['prompt', 'seed']);
    expect(image.arguments.prompt).toEqual({ $ref: 'inputs.prompt' });
    expect(video.arguments).toMatchObject({ prompt: { $ref: 'inputs.prompt' }, image: { $ref: `nodes.${image.id}.outputs.image` } });
    expect(resolveOutputs(document.graph)).toEqual([{ name: 'video', nodeId: video.id, outputName: 'video' }]);
    const columns = [image, video].map((node) => document.sidecar.nodes[node.id].x);
    expect(columns[1]).toBeGreaterThan(columns[0]);
  });

  it('works without a prompt and says what is missing', () => {
    const document = buildStarter(goal('video'), '');
    expect(document.graph.name).toBe('New video');
    expect(readinessIssues(document, TEST_CATALOG, null).map((issue) => issue.title)).toEqual(['Write a prompt']);
    expect(blankDocument().graph.nodes).toEqual([]);
  });
});

describe('with the real engine catalog', () => {
  const catalog = withSuggestedModels(ENGINE_CATALOG, ENGINE_INSTALLED, ENGINE_GUIDE, {});

  it('keeps a first piece of music short and lets the form change it', () => {
    const document = buildStarter(goal('music', ENGINE_CATALOG), 'Warm lo-fi piano');
    expect(document.inputs.duration).toBe(30);
    expect(appFields(document.graph, document.sidecar).map((field) => field.name)).toEqual(['prompt', 'duration', 'seed']);
  });

  it('offers everything the engine can make', () => {
    expect(starterGoals(catalog).map((item) => item.id)).toEqual(['image', 'video', 'image-video', 'music', 'speech', 'sfx']);
  });

  it('starts each goal on an installed model with nothing left to finish', () => {
    const issues = ['image', 'video', 'image-video', 'music', 'speech'].flatMap((id) =>
      readinessIssues(buildStarter(goal(id, catalog), 'A quiet harbour'), catalog, ENGINE_INSTALLED, ENGINE_GUIDE));
    expect(issues).toEqual([]);
  });

  it('says which model to get when none is installed', () => {
    const document = buildStarter(goal('sfx', catalog), 'A door creaks');
    const [issue] = readinessIssues(document, catalog, ENGINE_INSTALLED, ENGINE_GUIDE);
    expect(issue.title).toBe('Get a model for Generate sound');
    expect(issue.model).toMatch(/^sfx-woosh/);
  });

  it('uses the words themselves for speech and the chosen model over the suggested one', () => {
    const document = buildStarter(goal('speech', catalog), 'Hello there', { models: { 'speech.synthesize': 'speech-tts-drama-3' } });
    expect(document.inputs).toEqual({ text: 'Hello there' });
    expect(document.graph.nodes[0].arguments).toMatchObject({ text: { $ref: 'inputs.text' }, model: 'speech-tts-drama-3' });
  });
});

describe('titleFromPrompt', () => {
  it('uses the first clause, kept short', () => {
    expect(titleFromPrompt('a lighthouse. Storm clouds', 'x')).toBe('A lighthouse');
    expect(titleFromPrompt('one two three four five six seven eight', 'x')).toBe('One two three four five six');
    expect(titleFromPrompt('  ', 'New image')).toBe('New image');
    expect(titleFromPrompt('...', 'New image')).toBe('New image');
  });
});
