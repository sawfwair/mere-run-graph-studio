import { clone, referencesIn, replaceReferencesMatching, uniqueId } from './graph';
import { remapValue } from './presets';
import type { CanvasPoint } from './document-edits';
import type { EditorNodeState, JsonValue, StudioDocument, WorkflowGraph, WorkflowNode } from './types';

// Copy and paste for canvas nodes. The fragment keeps the original wiring, so
// pasting beside the source keeps upstream connections and pasting into another
// workflow drops only the references that have nothing to point at there.

export interface GraphFragment {
  nodes: WorkflowNode[];
  positions: Record<string, EditorNodeState>;
}

export const PASTE_OFFSET = 48;

export function copyNodes(document: StudioDocument, nodeIds: readonly string[]): GraphFragment | null {
  const wanted = new Set(nodeIds);
  const nodes = document.graph.nodes.filter((node) => wanted.has(node.id));
  if (!nodes.length) return null;
  return {
    nodes: clone(nodes),
    positions: Object.fromEntries(nodes.map((node, index) => [
      node.id, { ...(document.sidecar.nodes[node.id] ?? { x: 80 + index * PASTE_OFFSET, y: 80 }) },
    ])),
  };
}

function resolvable(graph: WorkflowGraph, copied: ReadonlySet<string>): (reference: string) => boolean {
  const nodeIds = new Set([...graph.nodes.map((node) => node.id), ...copied]);
  return (reference) => {
    const [scope, name] = reference.split('.');
    return scope === 'inputs' ? name in graph.inputs : nodeIds.has(name);
  };
}

function pasteArguments(
  node: WorkflowNode,
  ids: ReadonlyMap<string, string>,
  resolves: (reference: string) => boolean,
): Record<string, JsonValue> {
  return Object.fromEntries(Object.entries(node.arguments).flatMap(([name, value]) => {
    const dangling = referencesIn(value).filter((reference) => !resolves(reference));
    if (!dangling.length) return [[name, remapValue(value, ids)]];
    if (dangling.length === 1 && value && typeof value === 'object' && '$ref' in value) return [];
    return [[name, remapValue(replaceReferencesMatching(value, (reference) => !resolves(reference)), ids)]];
  }));
}

function pasteDependencies(node: WorkflowNode, ids: ReadonlyMap<string, string>, graph: WorkflowGraph): string[] {
  return (node.depends_on ?? [])
    .map((id) => ids.get(id) ?? id)
    .filter((id) => [...ids.values()].includes(id) || graph.nodes.some((candidate) => candidate.id === id));
}

function pastedNode(node: WorkflowNode, ids: ReadonlyMap<string, string>, graph: WorkflowGraph): WorkflowNode {
  const { depends_on: _dependencies, ...rest } = clone(node);
  const dependencies = pasteDependencies(node, ids, graph);
  return {
    ...rest,
    id: ids.get(node.id) ?? node.id,
    arguments: pasteArguments(node, ids, resolvable(graph, new Set(ids.keys()))),
    ...(dependencies.length ? { depends_on: dependencies } : {}),
  };
}

function fragmentOrigin(fragment: GraphFragment): CanvasPoint {
  const positions = Object.values(fragment.positions);
  return { x: Math.min(...positions.map((item) => item.x)), y: Math.min(...positions.map((item) => item.y)) };
}

/** Adds a copied fragment with its top-left corner at `at`, or just beside the original. */
export function pasteNodes(
  document: StudioDocument,
  fragment: GraphFragment,
  at?: CanvasPoint,
): { document: StudioDocument; nodeIds: string[] } {
  const taken = new Set(document.graph.nodes.map((node) => node.id));
  const ids = new Map<string, string>();
  for (const node of fragment.nodes) {
    const id = uniqueId(node.id.replace(/-\d+$/, ''), taken);
    taken.add(id);
    ids.set(node.id, id);
  }
  const origin = fragmentOrigin(fragment);
  const target = at ?? { x: origin.x + PASTE_OFFSET, y: origin.y + PASTE_OFFSET };
  const positions = Object.fromEntries(fragment.nodes.map((node) => {
    const source = fragment.positions[node.id];
    return [ids.get(node.id) ?? node.id, {
      ...source,
      x: Math.round(target.x + source.x - origin.x),
      y: Math.round(target.y + source.y - origin.y),
    }];
  }));
  return {
    document: {
      ...document,
      graph: { ...document.graph, nodes: [...document.graph.nodes, ...fragment.nodes.map((node) => pastedNode(node, ids, document.graph))] },
      sidecar: { ...document.sidecar, nodes: { ...document.sidecar.nodes, ...positions } },
    },
    nodeIds: [...ids.values()],
  };
}
