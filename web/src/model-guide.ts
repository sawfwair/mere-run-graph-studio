import type { CatalogEntry, JsonObject, JsonValue } from './types';

// What `mere.run model capabilities` says each model can do. Model IDs alone are
// not enough to choose with: an image editor and an image generator both start
// with `image-`, and speech, music, and sound nodes had no filter at all. The
// guide answers three questions from the engine's own data: which models suit a
// node, which installed one to use, and what to download when none does.

export interface ModelProfile {
  id: string;
  title: string;
  /** What the model is for, in the engine's words. */
  summary: string;
  category: string;
  commands: string[];
  downloadBytes: number | null;
  /** Memory the engine recommends for comfortable use. */
  memoryGB: number | null;
  recommended: boolean;
  downloadable: boolean;
  experimental: boolean;
}

export interface ModelGuide {
  profiles: ReadonlyMap<string, ModelProfile>;
  /** Earlier names the engine still accepts, mapped to the current ones. */
  aliases: ReadonlyMap<string, string>;
  /** Unified memory on this computer, or null when it is unknown. */
  memoryGB: number | null;
}

export const EMPTY_GUIDE: ModelGuide = { profiles: new Map(), aliases: new Map(), memoryGB: null };

const isObject = (value: JsonValue | undefined): value is JsonObject =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const text = (value: JsonValue | undefined): string => (typeof value === 'string' ? value : '');
const strings = (value: JsonValue | undefined): string[] =>
  (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
const amount = (value: JsonValue | undefined): number | null => (typeof value === 'number' && value > 0 ? value : null);

/** `Image, FLUX 3 Klein` reads better as `FLUX 3 Klein` where the node already says what it makes. */
function shortTitle(title: string, id: string): string {
  const [, rest] = /^(?:Image|Video|Music|Speech|Text)[^,]*, (.+)$/.exec(title) ?? [];
  const name = rest ?? title;
  return name ? name[0].toUpperCase() + name.slice(1) : id;
}

const PRECISION = /(?: MLX)?(?: (?:BF16|NVFP4|Q\d|\d-bit))?(?: MLX)?$/;

/** Drops a precision ending such as “BF16” wherever that still leaves one model with the name. */
function withoutPrecision(profiles: ModelProfile[]): ModelProfile[] {
  const plain = profiles.map((item) => item.title.replace(PRECISION, ''));
  return profiles.map((item, index) => (
    plain[index] && plain.filter((title) => title === plain[index]).length === 1 ? { ...item, title: plain[index] } : item
  ));
}

function profile(value: JsonValue): ModelProfile | null {
  if (!isObject(value) || typeof value.id !== 'string') return null;
  return {
    id: value.id,
    title: shortTitle(text(value.title), value.id),
    summary: text(value.summary),
    category: text(value.category),
    commands: strings(value.commands),
    downloadBytes: amount(value.estimatedDownloadBytes),
    memoryGB: amount(value.recommendedUnifiedMemoryGB),
    recommended: value.recommendedForSetup === true,
    downloadable: value.managedDownloadAvailable === true && value.supported !== false,
    experimental: /\bexperimental\b/i.test(text(value.summary)),
  };
}

export function parseModelGuide(document: JsonValue | undefined): ModelGuide {
  if (!isObject(document) || !Array.isArray(document.models)) return EMPTY_GUIDE;
  const machine = isObject(document.machine) ? document.machine : {};
  const profiles = withoutPrecision(document.models.map(profile).filter((item) => item !== null));
  const aliases = document.models.filter(isObject).flatMap((item) =>
    strings(item.aliases).map((alias): [string, string] => [alias, text(item.id)]));
  return {
    profiles: new Map(profiles.map((item) => [item.id, item])),
    aliases: new Map(aliases),
    memoryGB: amount(machine.unifiedMemoryGB),
  };
}

/** The current name for a model, so a workflow saved under an earlier name still finds it. */
export function currentModelId(guide: ModelGuide, id: string): string {
  return guide.aliases.get(id) ?? id;
}

export function isInstalled(guide: ModelGuide, id: string, installed: readonly string[]): boolean {
  return installed.includes(id) || installed.includes(currentModelId(guide, id));
}

export function modelTitle(guide: ModelGuide, id: string): string {
  return guide.profiles.get(currentModelId(guide, id))?.title ?? id;
}

// Nodes whose engine command differs from their kind.
const NODE_COMMANDS: Record<string, string> = {
  'text.generate': 'text chat',
  'text.enhance': 'text chat',
  'image.describe': 'text chat',
};
const SEES_IMAGES = new Set(['vision-chat', 'omni-chat']);

// An engine too old to publish capabilities still names its models consistently.
const PREFIXES: Record<string, string[]> = {
  image: ['image-'], video: ['video-'], music: ['music-'], sfx: ['sfx-'],
  speech: ['speech-'], audio: ['audio-', 'speech-'], vision: ['vision-'],
  text: ['text-', 'vision-chat-', 'omni-chat-'],
};

function matchesPrefix(entry: CatalogEntry, id: string): boolean {
  const prefixes = PREFIXES[entry.category ?? ''];
  return !prefixes || prefixes.some((prefix) => id.startsWith(prefix));
}

function runsNode(entry: CatalogEntry, item: ModelProfile): boolean {
  const command = NODE_COMMANDS[entry.kind] ?? entry.kind.replace('.', ' ');
  if (!item.commands.includes(command)) return false;
  return entry.kind !== 'image.describe' || SEES_IMAGES.has(item.category);
}

/** Does this model do the node's job? Falls back to model names when the engine does not say. */
function suitability(entry: CatalogEntry, guide: ModelGuide): (id: string) => boolean {
  const known = [...guide.profiles.values()].some((item) => runsNode(entry, item));
  if (!known) return (id) => matchesPrefix(entry, id);
  return (id) => {
    const item = guide.profiles.get(id);
    return item !== undefined && runsNode(entry, item);
  };
}

// Editors, training bases, planners, and reference-driven models run the same
// command but cannot start from a description alone.
const SPECIALIST = new Set(['edit', 'base', 'raw', 'lm', 'rt2', 'ref2va', 'a2vid', 'layer']);
const FAST = /\b(?:nano|turbo|klein|lightning|distilled|fast|4step|small)/i;

function needsSource(id: string): boolean {
  return id.split('-').some((part) => SPECIALIST.has(part));
}

export function fitsMemory(item: ModelProfile, guide: ModelGuide): boolean {
  return !item.memoryGB || !guide.memoryGB || item.memoryGB <= guide.memoryGB;
}

/** Lower sorts first at each position. */
function rank(id: string, guide: ModelGuide): number[] {
  const item = guide.profiles.get(id);
  if (!item) return [Number(needsSource(id)), 1, 1, Number(!FAST.test(id)), Number.MAX_SAFE_INTEGER];
  return [
    Number(needsSource(id)),
    Number(!fitsMemory(item, guide)),
    Number(!item.recommended),
    Number(!FAST.test(`${id} ${item.title}`)),
    item.downloadBytes ?? Number.MAX_SAFE_INTEGER,
  ];
}

function byRank(guide: ModelGuide): (left: string, right: string) => number {
  return (left, right) => {
    const a = rank(left, guide);
    const b = rank(right, guide);
    const index = a.findIndex((value, position) => value !== b[position]);
    return index < 0 ? 0 : a[index] - b[index];
  };
}

/** Installed models that can run this node, best first. */
export function suitableModels(entry: CatalogEntry | undefined, installed: readonly string[], guide: ModelGuide): string[] {
  if (!entry) return [];
  return [...new Set(installed)].filter(suitability(entry, guide)).sort(byRank(guide));
}

/** The installed model to use when nobody has chosen one, or null when none fits. */
export function pickInstalled(entry: CatalogEntry, installed: readonly string[], guide: ModelGuide, preferred?: string): string | null {
  const suitable = suitableModels(entry, installed, guide);
  const chosen = preferred ? currentModelId(guide, preferred) : undefined;
  if (chosen && suitable.includes(chosen)) return chosen;
  return suitable.find((id) => !needsSource(id)) ?? null;
}

/** The model to offer for download when none is installed: recommended, then proven, then small. */
export function pickDownload(entry: CatalogEntry, guide: ModelGuide): ModelProfile | null {
  const candidates = [...guide.profiles.values()].filter((item) =>
    item.downloadable && runsNode(entry, item) && !needsSource(item.id) && fitsMemory(item, guide));
  const order = (item: ModelProfile): number =>
    (item.recommended ? 0 : 2e15) + (item.experimental ? 1e15 : 0) + (item.downloadBytes ?? 9e14);
  return candidates.sort((left, right) => order(left) - order(right))[0] ?? null;
}

/** The models someone picked themselves, by node kind. */
export type ModelPreferences = Readonly<Record<string, string>>;

/**
 * The catalog with a usable model filled in for each node, so nodes and starter
 * workflows never depend on an engine default that may not be installed.
 */
export function withSuggestedModels(
  catalog: CatalogEntry[],
  installed: readonly string[] | null,
  guide: ModelGuide,
  preferences: ModelPreferences,
): CatalogEntry[] {
  if (!installed) return catalog;
  return catalog.map((entry) => {
    const index = entry.inputs.findIndex((field) => field.name === 'model' && field.type === 'string' && field.default === undefined);
    const model = index < 0 ? null : pickInstalled(entry, installed, guide, preferences[entry.kind]);
    if (!model) return entry;
    return { ...entry, inputs: entry.inputs.map((field, position) => (position === index ? { ...field, suggested: model } : field)) };
  });
}
