import { seedSweep } from './app-mode';
import { addCatalogNode, createGraph, createSidecar } from './graph';
import { connectSuggestion, exposeArgument, exposeResult } from './connections';
import { categoryTitle, portTypeKey } from './ui';
import type { CatalogEntry, CatalogField, StudioDocument } from './types';

// The first question a new workflow asks is what to make, not which node to add.
// Goals come from the catalog, so the start screen only offers what this
// installation can actually produce, and each one builds an ordinary graph: a
// prompt input, one or two nodes, and a declared result. That is also exactly
// what the App view needs, so a starter runs as a form with no further setup.

type MediaCategory = 'image' | 'video' | 'audio';

export interface StarterGoal {
  id: 'image' | 'video' | 'image-video' | 'audio';
  title: string;
  description: string;
  placeholder: string;
  /** Catalog entries in the order they run. */
  steps: CatalogEntry[];
}

const MEDIA: MediaCategory[] = ['image', 'video', 'audio'];
const PLACEHOLDERS: Record<MediaCategory, string> = {
  image: 'A red fox asleep in fresh snow, soft morning light',
  video: 'A slow drift over a misty pine forest at sunrise',
  audio: 'Calm lo-fi piano with rain in the background',
};

const promptField = (entry: CatalogEntry): CatalogField | undefined =>
  entry.inputs.find((field) => field.type === 'string' && field.name === 'prompt');
const mediaOutput = (entry: CatalogEntry): CatalogField | undefined =>
  entry.outputs.find((field) => portTypeKey(field.type) === 'asset');
const imageField = (entry: CatalogEntry): CatalogField | undefined =>
  entry.inputs.find((field) => field.type === 'asset' && field.name === 'image');

/** A node that turns a prompt into this kind of media with nothing else required. */
function generatorFor(catalog: CatalogEntry[], category: MediaCategory): CatalogEntry | undefined {
  const candidates = catalog.filter((entry) => entry.category === category && promptField(entry) && mediaOutput(entry));
  return candidates.find((entry) => entry.kind === `${category}.generate`) ?? candidates[0];
}

function needsImage(entry: CatalogEntry): boolean {
  return imageField(entry)?.required === true;
}

function mediaGoal(catalog: CatalogEntry[], category: MediaCategory): StarterGoal[] {
  const entry = generatorFor(catalog, category);
  if (!entry || needsImage(entry)) return [];
  return [{
    id: category,
    title: categoryTitle(category),
    description: `Generate ${category === 'image' ? 'an image' : category === 'video' ? 'a video' : 'audio'} from a description`,
    placeholder: PLACEHOLDERS[category],
    steps: [entry],
  }];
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
  return [...MEDIA.flatMap((category) => mediaGoal(catalog, category)), ...chainedGoal(catalog)];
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

function withPrompt(document: StudioDocument, nodeId: string, field: CatalogField, prompt: string): StudioDocument {
  if (document.graph.inputs.prompt) {
    const nodes = document.graph.nodes.map((node) => (node.id === nodeId
      ? { ...node, arguments: { ...node.arguments, [field.name]: { $ref: 'inputs.prompt' } } } : node));
    return { ...document, graph: { ...document.graph, nodes } };
  }
  const exposed = exposeArgument(document, nodeId, { ...field, required: true }, { x: LEFT, y: TOP });
  return { ...exposed.document, inputs: { ...exposed.document.inputs, [exposed.name]: prompt } };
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

function blankDocument(name: string): StudioDocument {
  return { graph: { ...createGraph(), name }, inputs: {}, sidecar: createSidecar() };
}

/** A complete, runnable document for a goal, laid out left to right. */
export function buildStarter(goal: StarterGoal, prompt: string, random: () => number = Math.random): StudioDocument {
  let document = blankDocument(titleFromPrompt(prompt, `New ${goal.title.toLowerCase()}`));
  let previous: { id: string; entry: CatalogEntry } | null = null;
  for (const [index, entry] of goal.steps.entries()) {
    const step = addStep(document, entry, index, previous);
    const field = promptField(entry);
    document = field ? withPrompt(step.document, step.nodeId, field, prompt.trim()) : step.document;
    if (index === 0) document = withSeed(document, step.nodeId, entry, random);
    previous = { id: step.nodeId, entry };
  }
  return withResults(document, goal);
}

function withResults(document: StudioDocument, goal: StarterGoal): StudioDocument {
  const last = document.graph.nodes.at(-1);
  const output = mediaOutput(goal.steps[goal.steps.length - 1]);
  if (!last || !output) return document;
  return exposeResult(document, last.id, output.name, { x: STEP_X + goal.steps.length * STEP_SPACING, y: TOP }).document;
}
