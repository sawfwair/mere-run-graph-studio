import { catalogEntryFor, referencesIn } from './graph';
import { EMPTY_GUIDE, modelTitle, pickDownload, type ModelGuide } from './model-guide';
import { missingModels, modelFieldFor, referencedModels } from './models';
import { friendlyLabel, portTypeKey } from './ui';
import type { CatalogEntry, CatalogField, GraphInputDefinition, JsonValue, StudioDocument, WorkflowGraph, WorkflowNode } from './types';

// What still stands between this workflow and a useful run, worked out from the
// document alone. A blocker is something the runtime is certain to reject, such
// as a required file that was never chosen. Anything the runtime could still
// accept, such as an empty prompt or a model this computer has not reported, is
// a warning, so the editor never refuses a workflow that would have worked.

export interface ReadinessIssue {
  id: string;
  severity: 'blocker' | 'warning';
  title: string;
  nodeId?: string;
  inputName?: string;
  /** A model to install, along with any fix. */
  model?: string;
  /** A setting that resolves the issue in one step. */
  fix?: { field: string; value: string };
}

const isAsset = (type: CatalogField['type']): boolean => portTypeKey(type) === 'asset';
const isBlank = (value: JsonValue | undefined): boolean => value === undefined || value === null || (typeof value === 'string' && !value.trim());

function brokenReference(graph: WorkflowGraph, reference: string): boolean {
  const [scope, name] = reference.split('.');
  if (scope === 'inputs') return !(name in graph.inputs);
  return !graph.nodes.some((node) => node.id === name);
}

function missingTitle(field: CatalogField, title: string): string {
  const label = friendlyLabel(field.name);
  if (isAsset(field.type)) return `Connect “${label}” on ${title}`;
  return /prompt$/i.test(field.name) ? `Write a prompt for ${title}` : `Fill in “${label}” on ${title}`;
}

/** Required settings left empty. An empty string is only a blocker where it must name a file. */
function requiredIssue(node: WorkflowNode, field: CatalogField, title: string): ReadinessIssue | null {
  const value = node.arguments[field.name];
  if (field.suggested !== undefined) return null;
  if (field.required !== true || field.default !== undefined || field.secret || !isBlank(value)) return null;
  return {
    id: `node:${node.id}:${field.name}`,
    severity: value === undefined || isAsset(field.type) ? 'blocker' : 'warning',
    title: missingTitle(field, title),
    nodeId: node.id,
  };
}

function referenceIssues(graph: WorkflowGraph, node: WorkflowNode, title: string): ReadinessIssue[] {
  return Object.entries(node.arguments).flatMap(([name, value]) => (
    referencesIn(value).some((reference) => brokenReference(graph, reference))
      ? [{ id: `ref:${node.id}:${name}`, severity: 'blocker' as const, title: `Reconnect “${friendlyLabel(name)}” on ${title}`, nodeId: node.id }]
      : []
  ));
}

function nodeIssues(graph: WorkflowGraph, node: WorkflowNode, catalog: CatalogEntry[]): ReadinessIssue[] {
  const entry = catalogEntryFor(node, catalog);
  if (!entry) {
    return [{ id: `kind:${node.id}`, severity: 'warning', title: `${node.kind} isn’t available here`, nodeId: node.id }];
  }
  return [
    ...referenceIssues(graph, node, entry.title),
    ...entry.inputs.map((field) => requiredIssue(node, field, entry.title)).filter((issue) => issue !== null),
  ];
}

function usedInputs(graph: WorkflowGraph): Set<string> {
  return new Set(graph.nodes.flatMap((node) => Object.values(node.arguments).flatMap((value) => referencesIn(value)))
    .filter((reference) => reference.startsWith('inputs.'))
    .map((reference) => reference.slice('inputs.'.length)));
}

function inputIssue(name: string, definition: GraphInputDefinition, value: JsonValue | undefined): ReadinessIssue | null {
  if (!definition.required || definition.default !== undefined || !isBlank(value)) return null;
  const label = friendlyLabel(name);
  const asset = isAsset(definition.type);
  return {
    id: `input:${name}`,
    severity: value === undefined || asset ? 'blocker' : 'warning',
    title: asset ? `Choose a file for “${label}”` : /prompt/i.test(name) ? 'Write a prompt' : `Fill in “${label}”`,
    inputName: name,
  };
}

function inputIssues({ graph, inputs }: StudioDocument): ReadinessIssue[] {
  const used = usedInputs(graph);
  return Object.entries(graph.inputs).flatMap(([name, definition]) => {
    const issue = inputIssue(name, definition, inputs[name]);
    if (!issue) return [];
    // An unused empty text input cannot spoil the result.
    return issue.severity === 'warning' && !used.has(name) ? [] : [issue];
  });
}

function missingModelIssues(graph: WorkflowGraph, installed: string[], guide: ModelGuide): ReadinessIssue[] {
  const usage = referencedModels(graph);
  return missingModels(graph, installed, guide).map((model) => ({
    id: `model:${model}`,
    severity: 'warning',
    title: `${modelTitle(guide, model)} isn’t installed on this target`,
    nodeId: usage.find((item) => item.model === model)?.nodeId,
    model,
  }));
}

/** A node without a model runs on an engine default that may not be installed. */
function unchosenModelIssue(node: WorkflowNode, entry: CatalogEntry | undefined, guide: ModelGuide): ReadinessIssue | null {
  const field = entry?.inputs.find((candidate) => candidate.name === modelFieldFor(entry));
  if (!entry || !field || field.default !== undefined || !isBlank(node.arguments[field.name])) return null;
  const issue = { id: `model:${node.id}`, severity: 'warning' as const, nodeId: node.id };
  if (typeof field.suggested === 'string') {
    return { ...issue, title: `Choose a model for ${entry.title}`, fix: { field: field.name, value: field.suggested } };
  }
  const download = pickDownload(entry, guide);
  return download ? { ...issue, title: `Get a model for ${entry.title}`, model: download.id, fix: { field: field.name, value: download.id } } : null;
}

function modelIssues(graph: WorkflowGraph, catalog: CatalogEntry[], installed: string[] | null, guide: ModelGuide): ReadinessIssue[] {
  if (!installed) return [];
  return [
    ...missingModelIssues(graph, installed, guide),
    ...graph.nodes.map((node) => unchosenModelIssue(node, catalogEntryFor(node, catalog), guide)).filter((issue) => issue !== null),
  ];
}

const rank = (issue: ReadinessIssue): number => (issue.severity === 'blocker' ? 0 : 1);

/**
 * Everything left to finish, most urgent first. Pass `installed` as null while
 * the target's models are unknown, and an empty catalog while it is loading.
 */
export function readinessIssues(
  document: StudioDocument,
  catalog: CatalogEntry[],
  installed: string[] | null,
  guide: ModelGuide = EMPTY_GUIDE,
): ReadinessIssue[] {
  const { graph } = document;
  if (!graph.nodes.length) return [{ id: 'empty', severity: 'blocker', title: 'Add a node to get started' }];
  if (!catalog.length) return [];
  return [
    ...inputIssues(document),
    ...graph.nodes.flatMap((node) => nodeIssues(graph, node, catalog)),
    ...modelIssues(graph, catalog, installed, guide),
  ].sort((left, right) => rank(left) - rank(right));
}

export function runBlockers(issues: readonly ReadinessIssue[]): ReadinessIssue[] {
  return issues.filter((issue) => issue.severity === 'blocker');
}

/**
 * Steps set to download `model` only because no installed one could be seen, now
 * that `catalog` suggests one. A model someone chose for themselves is left alone.
 */
export function foundModelFixes(graph: WorkflowGraph, catalog: CatalogEntry[], model: string, guide: ModelGuide): ReadinessIssue[] {
  return graph.nodes.flatMap((node) => {
    const entry = catalog.find((candidate) => candidate.kind === node.kind);
    const field = entry?.inputs.find((candidate) => candidate.name === modelFieldFor(entry));
    if (!entry || !field || typeof field.suggested !== 'string') return [];
    if (node.arguments[field.name] !== model || field.suggested === model || pickDownload(entry, guide)?.id !== model) return [];
    return [{ id: `model:${node.id}`, severity: 'warning' as const, title: `Use an installed model for ${entry.title}`, nodeId: node.id, fix: { field: field.name, value: field.suggested } }];
  });
}

/** The graph with every one-step fix applied. */
export function withFixes(graph: WorkflowGraph, issues: readonly ReadinessIssue[]): WorkflowGraph {
  const fixes = new Map(issues.flatMap((issue) => (issue.fix && issue.nodeId ? [[issue.nodeId, issue.fix] as const] : [])));
  return {
    ...graph,
    nodes: graph.nodes.map((node) => {
      const fix = fixes.get(node.id);
      return fix ? { ...node, arguments: { ...node.arguments, [fix.field]: fix.value } } : node;
    }),
  };
}
