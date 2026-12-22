import { exposeArgument, exposeResult } from './connections';
import { parseJsonValue } from './decode';
import { removeNodes } from './document-edits';
import {
  addCatalogNode, catalogEntryFor, compatibleTypes, connectNodeOutput, isGraphReference, isSecretReference, setNodeArgument, terminalNodes, wouldCreateDependencyCycle,
} from './graph';
import { currentModelId, fitsMemory, modelTitle, pickInstalled, suitableModels, type ModelGuide } from './model-guide';
import { MODEL_FIELD } from './models';
import { freePosition } from './placement';
import { friendlyLabel, portTypeKey } from './ui';
import type { CatalogEntry, CatalogField, JsonObject, JsonValue, StudioDocument, WorkflowGraph, WorkflowNode } from './types';

// Changing a workflow by asking. A text model on this computer proposes edits in
// a small vocabulary, and each one is checked here against the catalog before it
// is shown. The model never writes the document: it can only suggest settings
// that exist, connections that fit, and nodes this installation can run.

export interface AskContext {
  catalog: CatalogEntry[];
  /** Models on the target, or null while they are unknown. */
  installed: string[] | null;
  guide: ModelGuide;
}

export interface AskRequest { system: string; prompt: string }

// Gemma 4 writes more slowly the longer the exchange is: 2.5 tokens a second at
// the length of a request here, against 65 for Qwen4 on the same Mac (engine 1.0,
// December 2026). It still answers when it is chosen or is the only model.
const SLOW_TO_ANSWER = /^text-chat-gemma4-/;

/** Who answers: the person's choice, or the best installed model that answers in seconds. */
export function answeringModel(entry: CatalogEntry, installed: readonly string[], guide: ModelGuide, preferred?: string): string | null {
  const quick = installed.filter((id) => {
    const profile = guide.profiles.get(currentModelId(guide, id));
    return profile && fitsMemory(profile, guide) && !SLOW_TO_ANSWER.test(profile.id);
  });
  const chosen = preferred && suitableModels(entry, installed, guide).includes(currentModelId(guide, preferred)) ? preferred : undefined;
  return pickInstalled(entry, installed, guide, chosen ?? pickInstalled(entry, quick, guide) ?? undefined);
}

/** One edit in words, with what it replaces when that helps to judge it. */
export interface AskChange {
  nodeId: string;
  title: string;
  before?: string;
  after?: string;
  /** Belongs to a step added just above it, rather than standing on its own. */
  part?: true;
}

export interface AskProposal {
  summary: string;
  changes: AskChange[];
  /** Suggestions that did not fit this workflow, in words. */
  skipped: string[];
  document: StudioDocument;
}

/** Enough to offer a choice without making the question long. */
const MODELS_LISTED = 5;

const isObject = (value: JsonValue | undefined): value is JsonObject => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const text = (value: JsonValue | undefined): string => (typeof value === 'string' ? value.trim() : '');
const isAsset = (field: CatalogField): boolean => portTypeKey(field.type) === 'asset';
/** Settings a person can put into words. Files come from connections, and secrets are never discussed. */
const isAskable = (field: CatalogField): boolean => !field.secret && ['string', 'enum', 'integer', 'number', 'boolean'].includes(field.type);
// Left out of what the model reads: a shorter question is a faster answer, and
// these are never what someone means by "make it moodier".
const HIDDEN_CATEGORIES = new Set(['dataset', 'model', 'values', 'value']);
const HIDDEN_KINDS = /\.(?:value|train-[\w-]+|embed|template|join|anonymize)$/;
const HIDDEN_SETTINGS = /^(?:lora|lora_scale|krea_\w+|max_tokens|cfg_scale|backend|format)$/;

// ---- What the model reads ----

function currentValue(document: StudioDocument, value: JsonValue): JsonValue | undefined {
  if (isSecretReference(value)) return undefined;
  if (!isGraphReference(value)) return typeof value === 'object' ? undefined : value;
  const [scope, name, , output] = value.$ref.split('.');
  if (scope === 'nodes') return { from: `${name}.${output}` };
  const definition = document.graph.inputs[name];
  if (definition && portTypeKey(definition.type) === 'asset') return 'a file the person chose';
  const input = document.inputs[name] ?? definition?.default;
  return typeof input === 'object' ? undefined : input;
}

function describeNode(document: StudioDocument, node: WorkflowNode, entry: CatalogEntry | undefined): JsonObject {
  const secrets = new Set(entry?.inputs.filter((field) => field.secret).map((field) => field.name));
  const settings = Object.entries(node.arguments).flatMap(([name, value]): [string, JsonValue][] => {
    const current = secrets.has(name) ? undefined : currentValue(document, value);
    return current === undefined ? [] : [[name, current]];
  });
  return { node: node.id, kind: node.kind, settings: Object.fromEntries(settings) };
}

/** The values a setting can take: a list of choices, or its type and range. */
function describeValues(field: CatalogField, kind: string, { catalog, installed, guide }: AskContext): string {
  const values = field.name === MODEL_FIELD
    ? suitableModels(catalog.find((entry) => entry.kind === kind), installed ?? [], guide).slice(0, MODELS_LISTED)
    : field.values ?? [];
  if (values.length) return ` (${values.join('|')})`;
  if (field.type === 'string') return '';
  const range = field.minimum !== undefined && field.maximum !== undefined ? ` ${field.minimum}-${field.maximum}` : '';
  return ` (${field.type}${range})`;
}

function describeField(field: CatalogField, kind: string, context: AskContext): string {
  const name = `${field.name}${field.required ? '*' : ''}`;
  return isAsset(field) ? `${name} (connection)` : `${name}${describeValues(field, kind, context)}`;
}

function describeEntry(entry: CatalogEntry, context: AskContext): string {
  const settings = entry.inputs
    .filter((field) => (isAskable(field) || isAsset(field)) && !HIDDEN_SETTINGS.test(field.name))
    .map((field) => describeField(field, entry.kind, context));
  return `- ${entry.kind} makes ${entry.outputs.map((output) => output.name).join(', ')}: ${settings.join(', ') || 'no settings'}`;
}

/** Leaves out what words cannot set up, such as nodes that need an account or a dataset. */
function offered(context: AskContext): CatalogEntry[] {
  return context.catalog.filter((entry) => !HIDDEN_CATEGORIES.has(entry.category ?? '') && !HIDDEN_KINDS.test(entry.kind)
    && !entry.inputs.some((field) => field.secret && field.required));
}

const INSTRUCTIONS = `You edit a workflow that makes media. The person tells you what to change. Reply with one JSON object and nothing else:
{"summary": "one short sentence, spoken to the person", "changes": [ ... ]}

Each change is one of:
{"action": "set", "node": "<node>", "settings": {"<name>": <new value>}}
{"action": "add", "node": "<new short lowercase name>", "kind": "<kind from the list>", "settings": {"<name>": <value>, "<connection>": {"from": "<node>.<output>"}}}
{"action": "connect", "from": "<node>.<output>", "to": "<node>.<setting>"}
{"action": "remove", "node": "<node>"}

Rules:
- Make the fewest changes that do what was asked. Leave everything else alone.
- To change the mood, style, or subject, rewrite the prompt. Give the complete new prompt, and keep the details that still apply.
- To animate an image, add video.generate with its image connected to the image. Its prompt describes the scene and the movement.
- Settings marked * are required. Use only kinds, settings, and values from the list. Omit settings you have no reason to set.
- Leave model out unless the person asks for a different one.
- Do not add steps that were not asked for.
- If the request cannot be done with this list, reply with no changes and say why in the summary.`;

export function askRequest(document: StudioDocument, instruction: string, context: AskContext, selectedIds: readonly string[] = []): AskRequest {
  const nodes = document.graph.nodes.map((node) => describeNode(document, node, catalogEntryFor(node, context.catalog)));
  const selected = selectedIds.filter((id) => document.graph.nodes.some((node) => node.id === id));
  return {
    system: `${INSTRUCTIONS}\n\nKinds:\n${offered(context).map((entry) => describeEntry(entry, context)).join('\n')}`,
    prompt: [
      `Workflow: ${JSON.stringify(nodes)}`,
      ...(selected.length ? [`Selected: ${selected.join(', ')}`] : []),
      `Request: ${instruction.trim()}`,
    ].join('\n'),
  };
}

// ---- What the model replies ----

const SPOKEN_LENGTH = 300;

/** The changes in a reply. A model that has none to make often just says so, and that is shown as it is. */
export function parseReply(reply: string): JsonObject | null {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  const [spoken] = reply.trim().split(/\n\s*\n/);
  if (start < 0) return spoken ? { summary: spoken.slice(0, SPOKEN_LENGTH), changes: [] } : null;
  if (end <= start) return null;
  try {
    const parsed = parseJsonValue(reply.slice(start, end + 1));
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

class Unfit extends Error {}

interface Draft {
  document: StudioDocument;
  changes: AskChange[];
  /** Names the model gave to nodes it added, and the ids they received. */
  names: Map<string, string>;
  /** Workflow inputs already given a new value by this reply. */
  written: Map<string, JsonValue>;
  added: string[];
}

interface Step { draft: Draft; context: AskContext }

function findNode({ draft, context }: Step, name: string): { node: WorkflowNode; entry: CatalogEntry; title: string } {
  const id = draft.names.get(name) ?? name;
  const node = draft.document.graph.nodes.find((candidate) => candidate.id === id);
  if (!node) throw new Unfit(name ? `There is no step called “${name}”.` : 'A change did not say which step it was for.');
  const entry = catalogEntryFor(node, context.catalog);
  if (!entry) throw new Unfit(`${node.kind} isn’t available here.`);
  return { node, entry, title: entry.title };
}

function findField(entry: CatalogEntry, name: string): CatalogField {
  const field = entry.inputs.find((candidate) => candidate.name === name);
  if (!field || field.secret) throw new Unfit(`${entry.title} has no “${friendlyLabel(name || 'unnamed')}” setting.`);
  return field;
}

function inRange({ minimum, maximum }: CatalogField, number: number): boolean {
  return (minimum === undefined || number >= minimum) && (maximum === undefined || number <= maximum);
}

function asNumber(field: CatalogField, value: JsonValue): number | undefined {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number)) return undefined;
  const whole = field.type !== 'integer' || Number.isInteger(number);
  return whole && inRange(field, number) ? number : undefined;
}

function acceptedValue(field: CatalogField, value: JsonValue): JsonValue | undefined {
  if (field.type === 'boolean') return typeof value === 'boolean' ? value : undefined;
  if (field.type === 'integer' || field.type === 'number') return asNumber(field, value);
  if (typeof value !== 'string' || !value.trim()) return undefined;
  return !field.values?.length || field.values.includes(value) ? value : undefined;
}

function acceptedModel(entry: CatalogEntry, value: JsonValue, { installed, guide }: AskContext): JsonValue | undefined {
  const id = currentModelId(guide, text(value));
  return suitableModels(entry, installed ?? [], guide).find((candidate) => currentModelId(guide, candidate) === id);
}

function checkedValue(entry: CatalogEntry, field: CatalogField, value: JsonValue, context: AskContext): JsonValue {
  const accepted = !isAskable(field) ? undefined : field.name === MODEL_FIELD ? acceptedModel(entry, value, context) : acceptedValue(field, value);
  if (accepted === undefined) throw new Unfit(`“${friendlyLabel(field.name)}” on ${entry.title} can’t be set to ${JSON.stringify(value)}.`);
  return accepted;
}

function shown(value: JsonValue | undefined, field: CatalogField, guide: ModelGuide): string | undefined {
  if (value === undefined || value === '' || (isObject(value) && 'from' in value)) return undefined;
  return field.name === MODEL_FIELD && typeof value === 'string' ? modelTitle(guide, value) : typeof value === 'string' ? value : JSON.stringify(value);
}

/** A field in the App form can feed several steps. They stay together until the reply tells them apart. */
function writeInput({ draft }: Step, node: WorkflowNode, field: CatalogField, name: string, value: JsonValue): StudioDocument {
  const { document } = draft;
  const earlier = draft.written.get(name);
  if (earlier === undefined || earlier === value) {
    draft.written.set(name, value);
    return { ...document, inputs: { ...document.inputs, [name]: value } };
  }
  const position = document.sidecar.inputs?.[name] ?? { x: 32, y: 64 };
  const separate = { ...document, graph: setNodeArgument(document.graph, node.id, field.name, value) };
  return exposeArgument(separate, node.id, field, { x: position.x, y: position.y + 176 }).document;
}

function writeSetting(step: Step, node: WorkflowNode, field: CatalogField, value: JsonValue): StudioDocument {
  const { document } = step.draft;
  const current = node.arguments[field.name];
  if (isGraphReference(current)) {
    const [scope, name] = current.$ref.split('.');
    if (scope === 'inputs' && name in document.graph.inputs) return writeInput(step, node, field, name, value);
    const source = document.graph.nodes.find((candidate) => candidate.id === name);
    if (source?.kind === 'text.value') return { ...document, graph: setNodeArgument(document.graph, source.id, 'value', value) };
  }
  return { ...document, graph: setNodeArgument(document.graph, node.id, field.name, value) };
}

/** One change can hold several settings, or name a single one. */
function applySettings(step: Step, change: JsonObject): void {
  const settings = isObject(change.settings) ? Object.entries(change.settings) : [];
  if (!settings.length) {
    applySet(step, change);
    return;
  }
  for (const [setting, value] of settings) attempt(step, { action: 'set', node: change.node, setting, value }, applySet);
}

function applySet(step: Step, change: JsonObject): void {
  const { draft, context } = step;
  const { node, entry, title } = findNode(step, text(change.node));
  const field = findField(entry, text(change.setting));
  const source = connectionSource(change.value);
  if (source) {
    connect(step, source, { node, field, title });
    return;
  }
  const value = checkedValue(entry, field, change.value, context);
  const before = node.arguments[field.name] === undefined ? undefined : currentValue(draft.document, node.arguments[field.name]);
  if (before === value) return;
  draft.document = writeSetting(step, node, field, value);
  if (draft.added.includes(node.id)) {
    draft.changes.push({ nodeId: node.id, title: friendlyLabel(field.name), after: shown(value, field, context.guide), part: true });
    return;
  }
  draft.changes.push({ nodeId: node.id, title: `${title}: ${friendlyLabel(field.name)}`, before: shown(before, field, context.guide), after: shown(value, field, context.guide) });
}

/** Accepts the format we ask for and the two others models tend to write. */
function connectionSource(value: JsonValue | undefined): string | null {
  if (typeof value === 'string') return /^@[\w-]+\.\w+$/.test(value) ? value.slice(1) : null;
  if (!isObject(value)) return null;
  const reference = /^nodes\.([\w-]+)\.outputs\.(\w+)$/.exec(text(value.$ref));
  return reference ? `${reference[1]}.${reference[2]}` : text(value.from) || null;
}

interface Port { node: WorkflowNode; field: CatalogField; title: string }

function connect(step: Step, source: string, target: Port): void {
  const { draft } = step;
  const [name, outputName] = source.split('.');
  const from = findNode(step, name);
  const output = from.entry.outputs.find((candidate) => candidate.name === outputName) ?? (from.entry.outputs.length === 1 ? from.entry.outputs[0] : undefined);
  if (!output || !compatibleTypes(output.type, target.field.type)) {
    throw new Unfit(`${from.title} can’t feed “${friendlyLabel(target.field.name)}” on ${target.title}.`);
  }
  if (from.node.id === target.node.id || wouldCreateDependencyCycle(draft.document.graph, from.node.id, target.node.id)) {
    throw new Unfit(`${from.title} already depends on ${target.title}.`);
  }
  const value = { $ref: `nodes.${from.node.id}.outputs.${output.name}` };
  if (JSON.stringify(target.node.arguments[target.field.name]) === JSON.stringify(value)) return;
  draft.document = { ...draft.document, graph: connectNodeOutput(draft.document.graph, from.node.id, output.name, target.node.id, target.field.name) };
  if (draft.added.includes(target.node.id)) {
    draft.changes.push({ nodeId: target.node.id, title: friendlyLabel(target.field.name), after: `From ${from.title}`, part: true });
    return;
  }
  draft.changes.push({ nodeId: target.node.id, title: `Send the ${friendlyLabel(output.name).toLowerCase()} from ${from.title} to ${target.title}` });
}

function applyConnect(step: Step, change: JsonObject): void {
  const [name, setting] = text(change.to).split('.');
  const { node, entry, title } = findNode(step, name);

  connect(step, text(change.from), { node, field: findField(entry, setting ?? ''), title });
}

// A new step leaves room on its left for the card that holds its words.
const WORDS_GAP = 320;
const STEP_GAP = 330 + WORDS_GAP;
const FIRST_STEP = { x: 80 + WORDS_GAP, y: 80 };

/** Beside the step that feeds it, so a workflow keeps reading left to right. */
function placeStep({ document, names }: Draft, settings: JsonObject): { x: number; y: number } {
  const { nodes } = document.sidecar;
  const sources = Object.values(settings).flatMap((value) => connectionSource(value)?.split('.')[0] ?? []);
  const before = [...sources.map((name) => names.get(name) ?? name), document.graph.nodes.at(-1)?.id ?? ''].find((id) => id in nodes);
  return freePosition(document.sidecar, before ? { x: nodes[before].x + STEP_GAP, y: nodes[before].y } : FIRST_STEP);
}

function applyAdd(step: Step, change: JsonObject): void {
  const { draft, context } = step;
  const kind = text(change.kind);
  const entry = offered(context).find((candidate) => candidate.kind === kind);
  if (!entry) throw new Unfit(kind ? `There is no “${kind}” step here.` : 'A new step did not say what it should do.');
  const settings = isObject(change.settings) ? change.settings : {};
  const position = placeStep(draft, settings);
  const added = addCatalogNode(draft.document.graph, draft.document.sidecar, entry);
  draft.document = {
    ...draft.document,
    graph: added.graph,
    sidecar: { ...added.sidecar, nodes: { ...added.sidecar.nodes, [added.nodeId]: position } },
  };
  draft.names.set(text(change.node) || added.nodeId, added.nodeId);
  draft.added.push(added.nodeId);
  draft.changes.push({ nodeId: added.nodeId, title: `Add ${entry.title}` });
  for (const [setting, value] of Object.entries(settings)) {
    attempt(step, { action: 'set', node: added.nodeId, setting, value }, applySet);
  }
  draft.document = withPromptInForm(draft.document, added.nodeId, entry);
}

/** The words behind a new step stay editable in the App view, like the ones a starter begins with. */
function withPromptInForm(document: StudioDocument, nodeId: string, entry: CatalogEntry): StudioDocument {
  const node = document.graph.nodes.find((candidate) => candidate.id === nodeId);
  const field = entry.inputs.find((candidate) => (candidate.name === 'prompt' || candidate.name === 'text') && candidate.type === 'string');
  if (!node || !field || typeof node.arguments[field.name] !== 'string') return document;
  const position = document.sidecar.nodes[nodeId];
  return exposeArgument(document, nodeId, field, { x: position.x - WORDS_GAP, y: position.y }, `${entry.category ?? 'step'}-${field.name}`).document;
}

function applyRemove(step: Step, change: JsonObject): void {
  const { node, title } = findNode(step, text(change.node));
  step.draft.document = removeNodes(step.draft.document, [node.id]);
  step.draft.changes.push({ nodeId: node.id, title: `Remove ${title}` });
}

const ACTIONS: Record<string, (step: Step, change: JsonObject) => void> = { set: applySettings, add: applyAdd, connect: applyConnect, remove: applyRemove };
const skippedReasons = new WeakMap<Draft, string[]>();

/** Applies one suggestion, or records in words why it does not fit. */
function attempt(step: Step, change: JsonObject, apply = ACTIONS[text(change.action)]): void {
  const reasons = skippedReasons.get(step.draft) ?? [];
  skippedReasons.set(step.draft, reasons);
  try {
    if (!apply) throw new Unfit('One suggestion wasn’t a kind of change Graph Studio can make.');
    apply(step, change);
  } catch (error) {
    if (!(error instanceof Unfit)) throw error;
    reasons.push(error.message);
  }
}

/** Whatever the new steps make at the end becomes a result, so the App view shows it. */
function withNewResults(draft: Draft, context: AskContext): StudioDocument {
  const last = new Set(terminalNodes(draft.document.graph).map((node) => node.id));
  return draft.added.filter((id) => last.has(id)).reduce((document, id) => {
    const node = document.graph.nodes.find((candidate) => candidate.id === id);
    const output = node && catalogEntryFor(node, context.catalog)?.outputs.find(isAsset);
    const position = document.sidecar.nodes[id];
    return output ? exposeResult(document, id, output.name, position && { x: position.x + 420, y: position.y }).document : document;
  }, draft.document);
}

/** Checks a reply against the workflow and returns what applying it would do. */
export function proposeChanges(document: StudioDocument, reply: JsonObject, context: AskContext): AskProposal {
  const draft: Draft = { document, changes: [], names: new Map(), written: new Map(), added: [] };
  const step = { draft, context };
  const changes = Array.isArray(reply.changes) ? reply.changes.filter(isObject) : [];
  for (const change of changes) attempt(step, change);
  return {
    summary: text(reply.summary),
    changes: draft.changes,
    skipped: skippedReasons.get(draft) ?? [],
    document: withNewResults(draft, context),
  };
}

// ---- Ideas to start from ----

const IDEAS: Record<string, string[]> = {
  image: ['Make it moodier', 'Make it a wide banner'],
  video: ['Make it dreamier', 'Slow the camera down'],
  music: ['Make it more upbeat', 'Make it a minute long'],
  sfx: ['Make it sound far away'],
  speech: ['Make it shorter and friendlier'],
};

/** Requests that suit what the workflow makes now. */
export function askIdeas(graph: WorkflowGraph, catalog: CatalogEntry[]): string[] {
  const categories = terminalNodes(graph).map((node) => catalogEntryFor(node, catalog)?.category ?? '');
  const canAnimate = categories.includes('image') && catalog.some((entry) => entry.kind === 'video.generate' && entry.inputs.some((field) => field.name === 'image'));
  return [...new Set([...(canAnimate ? ['Animate it'] : []), ...categories.flatMap((category) => IDEAS[category] ?? [])])].slice(0, 3);
}
