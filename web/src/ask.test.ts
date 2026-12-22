import { describe, expect, it } from 'vitest';

import { answeringModel, askIdeas, askRequest, parseReply, proposeChanges, type AskContext } from './ask';
import { ENGINE_CATALOG, ENGINE_GUIDE, ENGINE_INSTALLED, engineEntry } from './engine-fixture.test-support';
import { withSuggestedModels } from './model-guide';
import { readinessIssues } from './readiness';
import { buildStarter, starterGoals } from './starters';
import type { JsonObject, StudioDocument } from './types';

const catalog = withSuggestedModels(ENGINE_CATALOG, ENGINE_INSTALLED, ENGINE_GUIDE, {});
const context: AskContext = { catalog, installed: ENGINE_INSTALLED, guide: ENGINE_GUIDE };

function starter(id: string, prompt = 'A lighthouse at noon'): StudioDocument {
  const goal = starterGoals(catalog).find((item) => item.id === id);
  if (!goal) throw new Error(`No ${id} goal`);
  return buildStarter(goal, prompt, { random: () => 0.5 });
}

const propose = (document: StudioDocument, ...changes: JsonObject[]) => proposeChanges(document, { summary: 'Done.', changes }, context);

describe('answeringModel', () => {
  const gemma = 'text-chat-gemma4-26b-a4b-nvfp4';
  const qwen = 'vision-chat-qwen4-35b-4bit';
  const answers = (installed: string[], memoryGB: number, preferred?: string) =>
    answeringModel(engineEntry('text.generate'), installed, { ...ENGINE_GUIDE, memoryGB }, preferred);

  it('starts with a model that answers in seconds', () => {
    expect(answers(ENGINE_INSTALLED, 128)).toBe(qwen);
    expect(answers(['text-chat-gemma4-turbo', qwen], 128)).toBe(qwen);
  });

  it('uses the slower one when it is chosen, the only one, or the only one that fits', () => {
    expect(answers(ENGINE_INSTALLED, 128, gemma)).toBe(gemma);
    expect(answers([gemma], 128)).toBe(gemma);
    expect(answers([gemma, qwen], 32)).toBe(gemma);
    expect(answers([gemma, qwen], 128, 'text-chat-removed')).toBe(qwen);
    expect(answers(['image-flux3-klein'], 128)).toBeNull();
  });
});

describe('askRequest', () => {
  it('describes the workflow with the values people see, and only installed models', () => {
    const { system, prompt } = askRequest(starter('image'), ' Make it moodier ', context, ['generate']);
    expect(prompt).toContain('"prompt":"A lighthouse at noon"');
    expect(prompt).toContain('Selected: generate');
    expect(prompt).toMatch(/Request: Make it moodier$/);
    expect(system).toContain('- video.generate makes video:');
    expect(system).not.toMatch(/train-lora|text\.value/);
    expect(system.length).toBeLessThan(4600);
    expect(system).toContain('image-flux3-klein');
    expect(system).not.toContain('sfx-woosh');
  });

  it('never sends secrets or the paths of chosen files', () => {
    const document = starter('image');
    document.graph.inputs.photo = { type: 'asset', required: true };
    document.inputs.photo = { path: '/Users/someone/private.png' };
    document.graph.nodes[0].arguments.input = { $ref: 'inputs.photo' };
    document.graph.nodes[0].arguments.negative_prompt = { $secret: 'token-name' };
    const { prompt } = askRequest(document, 'Brighter', context);
    expect(prompt).not.toMatch(/private\.png|token-name/);
  });
});

describe('parseReply', () => {
  it('reads JSON with or without words around it, and rejects what is broken', () => {
    expect(parseReply('```json\n{"summary":"Hi","changes":[]}\n```')).toEqual({ summary: 'Hi', changes: [] });
    expect(parseReply('{"summary": oops}')).toBeNull();
    expect(parseReply('{"summary": "cut off')).toBeNull();
    expect(parseReply('  ')).toBeNull();
  });

  it('shows what a model says when it answers in plain words', () => {
    const reply = parseReply('I can’t order a pizza. I only change workflows.\n\nIf you’d like, I can add a new step.');
    expect(reply).toEqual({ summary: 'I can’t order a pizza. I only change workflows.', changes: [] });
    expect(propose(starter('image')).changes).toEqual([]);
  });
});

describe('proposeChanges', () => {
  it('rewrites the prompt where the person typed it and leaves the original alone', () => {
    const document = starter('image');
    const proposal = propose(document, { action: 'set', node: 'generate', setting: 'prompt', value: 'A lighthouse in a storm at night' });
    expect(proposal.document.inputs.prompt).toBe('A lighthouse in a storm at night');
    expect(document.inputs.prompt).toBe('A lighthouse at noon');
    expect(proposal.changes).toEqual([{
      nodeId: 'generate', title: 'Generate image: Prompt', before: 'A lighthouse at noon', after: 'A lighthouse in a storm at night',
    }]);
  });

  it('adds a connected video step whose result shows in the app, ready to run', () => {
    const proposal = propose(starter('image'), {
      action: 'add', node: 'animate', kind: 'video.generate', settings: { prompt: 'Waves crash, slow push in', image: { from: 'generate.image' } },
    });
    const video = proposal.document.graph.nodes.at(-1);
    expect(proposal.document.inputs['video-prompt']).toBe('Waves crash, slow push in');
    expect(video?.arguments).toMatchObject({ prompt: { $ref: 'inputs.video-prompt' }, image: { $ref: 'nodes.generate.outputs.image' } });
    expect(Object.values(proposal.document.graph.outputs)).toContainEqual({ $ref: `nodes.${video?.id}.outputs.video` });
    expect(proposal.skipped).toEqual([]);
    expect(readinessIssues(proposal.document, catalog, ENGINE_INSTALLED, ENGINE_GUIDE)).toEqual([]);
  });

  it('accepts later changes that use the name the reply gave a new step', () => {
    const proposal = propose(starter('image'),
      { action: 'add', node: 'clip', kind: 'video.generate', settings: { prompt: 'Drift' } },
      { action: 'connect', from: 'generate.image', to: 'clip.image' },
      { action: 'set', node: 'clip', setting: 'duration', value: 4 });
    expect(proposal.document.graph.nodes.at(-1)?.arguments).toMatchObject({ image: { $ref: 'nodes.generate.outputs.image' }, duration: 4 });
  });

  it('keeps a shared prompt shared until the reply tells the steps apart', () => {
    const document = starter('image-video');
    const [image, video] = document.graph.nodes;
    const same = propose(document,
      { action: 'set', node: image.id, setting: 'prompt', value: 'Night' }, { action: 'set', node: video.id, setting: 'prompt', value: 'Night' });
    expect(same.document.inputs.prompt).toBe('Night');
    expect(Object.keys(same.document.graph.inputs)).toEqual(Object.keys(document.graph.inputs));
    const split = propose(document,
      { action: 'set', node: image.id, setting: 'prompt', value: 'Night' }, { action: 'set', node: video.id, setting: 'prompt', value: 'Waves roll' });
    expect(split.document.inputs).toMatchObject({ prompt: 'Night', 'prompt-2': 'Waves roll' });
  });

  it('refuses what does not exist, does not fit, or would loop, and says why', () => {
    const document = starter('image-video');
    const [image, video] = document.graph.nodes;
    const proposal = propose(document,
      { action: 'set', node: image.id, setting: 'sparkle', value: 3 },
      { action: 'set', node: image.id, setting: 'model', value: 'image-made-up' },
      { action: 'set', node: image.id, setting: 'steps', value: 'lots' },
      { action: 'add', kind: 'hologram.generate' },
      { action: 'connect', from: `${video.id}.video`, to: `${image.id}.input` },
      { action: 'explode' },
      { action: 'remove', node: 'nobody' });
    expect(proposal.changes).toEqual([]);
    expect(proposal.skipped).toHaveLength(7);
    expect(proposal.document).toEqual(document);
  });

  it('removes a step and leaves nothing pointing at it', () => {
    const document = starter('image-video');
    const video = document.graph.nodes[1];
    const proposal = propose(document, { action: 'remove', node: video.id });
    expect(proposal.document.graph.nodes.map((node) => node.id)).toEqual(['generate']);
    expect(JSON.stringify(proposal.document.graph)).not.toContain(`nodes.${video.id}`);
    expect(proposal.changes[0].title).toBe('Remove Generate video');
  });

  it('accepts several settings in one change', () => {
    const proposal = propose(starter('image'), { action: 'set', node: 'generate', settings: { width: 1536, height: 640 } });
    expect(proposal.document.graph.nodes[0].arguments).toMatchObject({ width: 1536, height: 640 });
    expect(proposal.changes.map((change) => change.title)).toEqual(['Generate image: Width', 'Generate image: Height']);
  });

  it('says nothing changed when the reply repeats the current value', () => {
    expect(propose(starter('image'), { action: 'set', node: 'generate', setting: 'prompt', value: 'A lighthouse at noon' }).changes).toEqual([]);
  });
});

describe('askIdeas', () => {
  it('suggests what suits the workflow, and offers to animate only a still image', () => {
    expect(askIdeas(starter('image').graph, catalog)[0]).toBe('Animate it');
    expect(askIdeas(starter('image-video').graph, catalog)).not.toContain('Animate it');
    expect(askIdeas(starter('music').graph, catalog)).toContain('Make it a minute long');
  });
});
