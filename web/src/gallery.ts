import { proposeChanges, type AskContext } from './ask';
import { exposeArgument } from './connections';
import { catalogEntryFor, createGraph, createSidecar } from './graph';
import type { CatalogEntry, JsonObject, StudioDocument } from './types';

// Real results to start from. Every picture, clip, and voice here was made by the
// workflow it opens, on one Mac, with the prompt and seed it shows. The recipes
// use the same checked edits as asking, so an example only appears when the engine
// can run all of it, and it picks up models that are on this computer.

export type ExampleMedia =
  | { type: 'image'; src: string }
  | { type: 'video'; src: string; poster: string }
  | { type: 'audio'; src: string };

export interface GalleryExample {
  id: string;
  title: string;
  /** What it makes, in a few words. */
  makes: string;
  media: ExampleMedia[];
  /** How the result shown was made. */
  made: { models: string[]; seconds: number };
  steps: { name: string; kind: string; settings: JsonObject }[];
}

/** The computer every example was made on. */
export const GALLERY_COMPUTER = 'a Mac with M5 Max';

const COSMOS = 'image-cosmos3-super-t2i-4step';
const LTX = 'video-ltx25-distilled-bf16';
const QWEN_SPEECH = 'speech-tts-qwen3-1.7b-voicedesign';
const SQUARE = { width: 768, height: 768 };

// `pnpm engine:check` can make these again: see web/engine/gallery.check.ts.
export const GALLERY: GalleryExample[] = [
  {
    id: 'paper-boat', title: 'Paper boat at dawn', makes: 'A picture, brought to life',
    media: [{ type: 'video', src: '/gallery/paper-boat.mp4', poster: '/gallery/paper-boat.webp' }],
    made: { models: [COSMOS, LTX], seconds: 169 },
    steps: [
      { name: 'picture', kind: 'image.generate', settings: { ...SQUARE, seed: 5, prompt: 'A folded paper boat on a glassy mountain lake at dawn, low mist over the water, dark pine slopes behind, first pink light on the peaks, photograph' } },
      { name: 'motion', kind: 'video.generate', settings: { ...SQUARE, duration: 4, prompt: 'The paper boat drifts slowly across the still lake, mist curls over the water, ripples spread, gentle camera push in', image: { from: 'picture.image' } } },
    ],
  },
  {
    id: 'storybook', title: 'Storybook page', makes: 'An illustration, read aloud',
    media: [{ type: 'image', src: '/gallery/storybook.webp' }, { type: 'audio', src: '/gallery/storybook.m4a' }],
    made: { models: [COSMOS, QWEN_SPEECH], seconds: 58 },
    steps: [
      { name: 'page', kind: 'image.generate', settings: { ...SQUARE, seed: 21, prompt: 'A storybook watercolor of a small fox in a yellow raincoat holding a lantern at the edge of a misty birch forest, soft washes, visible paper grain, gentle evening light' } },
      { name: 'reader', kind: 'speech.synthesize', settings: { voice: 'A warm, unhurried storyteller with a gentle smile in the voice', text: 'Every evening, when the mist came in, Fern lit her lantern and walked to the edge of the woods. Someone, she thought, might need help finding the way home.' } },
    ],
  },
  {
    id: 'teapot', title: 'Product photo', makes: 'A picture',
    media: [{ type: 'image', src: '/gallery/teapot.webp' }],
    made: { models: [COSMOS], seconds: 22 },
    steps: [
      { name: 'photo', kind: 'image.generate', settings: { ...SQUARE, seed: 7, prompt: 'A handmade ceramic teapot with a speckled cream glaze on a slab of dark slate, a sprig of eucalyptus beside it, soft window light from the left, shallow depth of field, editorial product photograph' } },
    ],
  },
  {
    id: 'funicular', title: 'Alpine screen print', makes: 'A picture',
    media: [{ type: 'image', src: '/gallery/funicular.webp' }],
    made: { models: [COSMOS], seconds: 22 },
    steps: [
      { name: 'print', kind: 'image.generate', settings: { ...SQUARE, seed: 11, prompt: 'A red funicular climbing a green alpine hillside toward a small village under snowy peaks, wordless mid-century screen print, bold flat shapes, limited palette of teal, cream and vermilion, visible ink texture, full bleed' } },
    ],
  },
  {
    id: 'city-rain', title: 'City in the rain', makes: 'A video',
    media: [{ type: 'video', src: '/gallery/city-rain.mp4', poster: '/gallery/city-rain.webp' }],
    made: { models: [LTX], seconds: 125 },
    steps: [
      { name: 'street', kind: 'video.generate', settings: { ...SQUARE, duration: 4, seed: 14, prompt: 'An empty city street at night in steady rain, neon signs reflected in the wet asphalt, a tram glides past in the distance, slow dolly forward, cinematic' } },
    ],
  },
  {
    id: 'audio-guide', title: 'Museum audio guide', makes: 'A voice',
    media: [{ type: 'audio', src: '/gallery/audio-guide.m4a' }],
    made: { models: [QWEN_SPEECH], seconds: 33 },
    steps: [
      { name: 'guide', kind: 'speech.synthesize', settings: { voice: 'A calm, clear museum guide with a low, friendly voice', text: 'Welcome to room four. In front of you is the oldest map in the collection. Look closely at the coast. The sea monsters were drawn by someone who had never seen the ocean.' } },
    ],
  },
];

const context = (catalog: CatalogEntry[]): AskContext => ({ catalog, installed: null, guide: { profiles: new Map(), aliases: new Map(), memoryGB: null } });

/** The first seed becomes a form field, which is what one-click variations change. */
function withSeedInForm(document: StudioDocument, catalog: CatalogEntry[]): StudioDocument {
  const node = document.graph.nodes.find((candidate) => 'seed' in candidate.arguments);
  const field = node && catalogEntryFor(node, catalog)?.inputs.find((candidate) => candidate.name === 'seed');
  if (!node || !field) return document;
  const position = document.sidecar.nodes[node.id];
  return exposeArgument(document, node.id, field, { x: position.x - 320, y: position.y + 176 }).document;
}

/** The workflow behind an example, or null when this engine cannot run all of it. */
export function buildExample(example: GalleryExample, catalog: CatalogEntry[]): StudioDocument | null {
  const blank: StudioDocument = { graph: { ...createGraph(), name: example.title }, inputs: {}, sidecar: createSidecar() };
  const changes = example.steps.map(({ name, kind, settings }) => ({ action: 'add', node: name, kind, settings }));
  const { document, skipped } = proposeChanges(blank, { changes }, context(catalog));
  return skipped.length ? null : withSeedInForm(document, catalog);
}

export function availableExamples(catalog: CatalogEntry[], examples: GalleryExample[] = GALLERY): GalleryExample[] {
  return examples.filter((example) => buildExample(example, catalog) !== null);
}

/** Such as "20 seconds" or "6 minutes", rounded the way people say it. */
export function madeIn(seconds: number): string {
  if (seconds < 55) return `${Math.max(5, Math.round(seconds / 5) * 5)} seconds`;
  return seconds < 90 ? 'a minute' : `${Math.round(seconds / 60)} minutes`;
}
