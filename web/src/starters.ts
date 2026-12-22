import { seedSweep } from './app-mode';
import { addCatalogNode, createGraph, createSidecar } from './graph';
import { connectSuggestion, exposeArgument, exposeResult } from './connections';
import { modelFieldFor } from './models';
import { portTypeKey } from './ui';
import type { CatalogEntry, CatalogField, StudioDocument } from './types';

// The first question a new workflow asks is what to make, not which node to add.
// Goals come from the catalog, so the start screen only offers what this
// installation can actually produce, and each one builds an ordinary graph: a
// prompt input, one or two nodes, and a declared result. That is also exactly
// what the App view needs, so a starter runs as a form with no further setup.

type MediaCategory = 'image' | 'video' | 'music' | 'speech' | 'sfx';

export interface StarterGoal {
  id: MediaCategory | 'image-video';
  title: string;
  description: string;
  placeholder: string;
  /** Catalog entries in the order they run. */
  steps: CatalogEntry[];
}

interface MediaGoal { category: MediaCategory; title: string; description: string; placeholder: string }

const MEDIA: MediaGoal[] = [
  { category: 'image', title: 'Image', description: 'Generate an image from a description', placeholder: 'A red fox asleep in fresh snow, soft morning light' },
  { category: 'video', title: 'Video', description: 'Generate a video from a description', placeholder: 'A slow drift over a misty pine forest at sunrise' },
  { category: 'music', title: 'Music', description: 'Generate music from a description', placeholder: 'Calm lo-fi piano with brushed drums, late at night' },
  { category: 'speech', title: 'Speech', description: 'Read your words aloud', placeholder: 'Welcome aboard. The next ferry leaves in ten minutes.' },
  { category: 'sfx', title: 'Sound effect', description: 'Generate a sound effect from a description', placeholder: 'Rain on a tin roof, thunder far away' },
];

/** What the person writes: a prompt, or for speech the words themselves. */
const promptField = (entry: CatalogEntry): CatalogField | undefined =>
  entry.inputs.find((field) => field.type === 'string' && field.name === 'prompt')
  ?? entry.inputs.find((field) => field.type === 'string' && field.name === 'text' && field.required === true);
const mediaOutput = (entry: CatalogEntry): CatalogField | undefined =>
  entry.outputs.find((field) => portTypeKey(field.type) === 'asset');
const imageField = (entry: CatalogEntry): CatalogField | undefined =>
  entry.inputs.find((field) => field.type === 'asset' && field.name === 'image');

/** A node that turns a prompt into this kind of media with nothing else required. */
function generatorFor(catalog: CatalogEntry[], category: MediaCategory): CatalogEntry | undefined {
  const candidates = catalog.filter((entry) => entry.category === category && promptField(entry) && mediaOutput(entry));
  const standard = category === 'speech' ? 'speech.synthesize' : `${category}.generate`;
  return candidates.find((entry) => entry.kind === standard) ?? candidates[0];
}

function needsImage(entry: CatalogEntry): boolean {
  return imageField(entry)?.required === true;
}

function mediaGoal(catalog: CatalogEntry[], { category, ...copy }: MediaGoal): StarterGoal[] {
  const entry = generatorFor(catalog, category);
  return entry && !needsImage(entry) ? [{ id: category, ...copy, steps: [entry] }] : [];
}

function chainedGoal(catalog: CatalogEntry[]): StarterGoal[] {
  const image = generatorFor(catalog, 'image');
  const video = generatorFor(catalog, 'video');
  if (!image || !video || !imageField(video)) return [];
  return [{
    id: 'image-video',
    title: 'Image, then video',
    description: 'Generate an image, then bring it to life',
    placeholder: 'A paper boat on a glassy lake, camera gliding closer',
    steps: [image, video],
  }];
}

export function starterGoals(catalog: CatalogEntry[]): StarterGoal[] {
  const [image = [], video = [], ...sound] = MEDIA.map((goal) => mediaGoal(catalog, goal));
  return [...image, ...video, ...chainedGoal(catalog), ...sound.flat()];
}

/** A short workflow name taken from the start of the prompt. */
export function titleFromPrompt(prompt: string, fallback: string): string {
  const [clause = ''] = prompt.trim().split(/[\n,.;:!?]/);
  const words = clause.trim().split(/\s+/).filter(Boolean).slice(0, 6).join(' ').slice(0, 48).trim();
  return words ? words[0].toUpperCase() + words.slice(1) : fallback;
}

const LEFT = 48;
const STEP_X = 368;
const STEP_SPACING = 420;
const TOP = 96;

function addStep(document: StudioDocument, entry: CatalogEntry, index: number, previous: { id: string; entry: CatalogEntry } | null): { document: StudioDocument; nodeId: string } {
  const position = { x: STEP_X + index * STEP_SPACING, y: TOP };
  const source = previous && mediaOutput(previous.entry);
  const target = imageField(entry);
  if (previous && source && target) {
    return connectSuggestion(document, { nodeId: previous.id, handle: source.name, from: 'source' }, { entry, field: target }, position);
  }
  const added = addCatalogNode(document.graph, document.sidecar, entry);
  return {
    nodeId: added.nodeId,
    document: { ...document, graph: added.graph, sidecar: { ...added.sidecar, nodes: { ...added.sidecar.nodes, [added.nodeId]: position } } },
  };
}

interface Written { document: StudioDocument; input: string | null }

/** Connects a step to the description, which the first step turns into a workflow input. */
function withPrompt({ document, input }: Written, nodeId: string, field: CatalogField, prompt: string): Written {
  if (input) {
    const nodes = document.graph.nodes.map((node) => (node.id === nodeId
      ? { ...node, arguments: { ...node.arguments, [field.name]: { $ref: `inputs.${input}` } } } : node));
    return { document: { ...document, graph: { ...document.graph, nodes } }, input };
  }
  const exposed = exposeArgument(document, nodeId, { ...field, required: true }, { x: LEFT, y: TOP });
  return { document: { ...exposed.document, inputs: { ...exposed.document.inputs, [exposed.name]: prompt } }, input: exposed.name };
}

function withModel(document: StudioDocument, nodeId: string, entry: CatalogEntry, model: string | undefined): StudioDocument {
  const field = modelFieldFor(entry);
  if (!field || !model) return document;
  const nodes = document.graph.nodes.map((node) => (node.id === nodeId ? { ...node, arguments: { ...node.arguments, [field]: model } } : node));
  return { ...document, graph: { ...document.graph, nodes } };
}

// A seed input is what makes one-click variations possible. It starts random, so
// two workflows from the same prompt do not return the same picture.
function withSeed(document: StudioDocument, nodeId: string, entry: CatalogEntry, random: () => number): StudioDocument {
  const field = entry.inputs.find((candidate) => candidate.name === 'seed' && candidate.type === 'integer');
  if (!field) return document;
  const exposed = exposeArgument(document, nodeId, field, { x: LEFT, y: TOP + 176 });
  const [seed] = seedSweep(1, random);
  return { ...exposed.document, inputs: { ...exposed.document.inputs, [exposed.name]: seed } };
}

// A whole song can take half an hour to write. A first try should not.
const FIRST_LENGTHS: Record<string, number> = { 'music.generate': 30 };

/** Sets a short length that the form shows, so making it longer is one change. */
function withLength(document: StudioDocument, nodeId: string, entry: CatalogEntry): StudioDocument {
  const seconds = FIRST_LENGTHS[entry.kind];
  const field = entry.inputs.find((candidate) => candidate.name === 'duration' && candidate.type === 'number');
  if (!field || seconds === undefined) return document;
  const exposed = exposeArgument(document, nodeId, field, { x: LEFT, y: TOP + 352 });
  const definition = { ...exposed.document.graph.inputs[exposed.name], description: 'Seconds. Longer pieces take longer to make.' };
  return {
    ...exposed.document,
    graph: { ...exposed.document.graph, inputs: { ...exposed.document.graph.inputs, [exposed.name]: definition } },
    inputs: { ...exposed.document.inputs, [exposed.name]: seconds },
  };
}

function blankDocument(name: string): StudioDocument {
  return { graph: { ...createGraph(), name }, inputs: {}, sidecar: createSidecar() };
}

export interface StarterOptions {
  /** Models to use instead of the suggested ones, by node kind. */
  models?: Readonly<Record<string, string>>;
  random?: () => number;
}

/** A complete, runnable document for a goal, laid out left to right. */
export function buildStarter(goal: StarterGoal, prompt: string, { models = {}, random = Math.random }: StarterOptions = {}): StudioDocument {
  let written: Written = { document: blankDocument(titleFromPrompt(prompt, `New ${goal.title.toLowerCase()}`)), input: null };
  let previous: { id: string; entry: CatalogEntry } | null = null;
  for (const [index, entry] of goal.steps.entries()) {
    const step = addStep(written.document, entry, index, previous);
    const field = promptField(entry);
    written = { ...written, document: withModel(step.document, step.nodeId, entry, models[entry.kind]) };
    if (field) written = withPrompt(written, step.nodeId, field, prompt.trim());
    written = { ...written, document: withLength(written.document, step.nodeId, entry) };
    if (index === 0) written = { ...written, document: withSeed(written.document, step.nodeId, entry, random) };
    previous = { id: step.nodeId, entry };
  }
  return withResults(written.document, goal);
}

function withResults(document: StudioDocument, goal: StarterGoal): StudioDocument {
  const last = document.graph.nodes.at(-1);
  const output = mediaOutput(goal.steps[goal.steps.length - 1]);
  if (!last || !output) return document;
  return exposeResult(document, last.id, output.name, { x: STEP_X + goal.steps.length * STEP_SPACING, y: TOP }).document;
}
