import { addCatalogNode, addGraphOutput, catalogEntryFor, compatibleTypes, connectGraphInput, connectNodeOutput, graphInputName, isGraphReference, referencesIn, uniqueId } from './graph';
import type { CanvasPoint } from './document-edits';
import type { CatalogEntry, CatalogField, FieldType, GraphInputDefinition, JsonValue, StudioDocument, WorkflowGraph } from './types';

// What can go on the other end of a wire that was dropped on empty canvas.

export interface LooseWire {
  nodeId: string;
  /** Argument or output name on that node; ignored for workflow inputs. */
  handle: string;
  /** `source` when the wire leaves a result, `target` when it feeds a setting. */
  from: 'source' | 'target';
}

export interface WireSuggestion {
  entry: CatalogEntry;
  field: CatalogField;
}

/** The node port a wire is attached to. */
export function wireField(graph: WorkflowGraph, catalog: CatalogEntry[], wire: LooseWire): CatalogField | undefined {
  const node = graph.nodes.find((candidate) => candidate.id === wire.nodeId);
  const entry = node && catalogEntryFor(node, catalog);
  const fields = wire.from === 'source' ? entry?.outputs : entry?.inputs;
  return fields?.find((field) => field.name === wire.handle);
}

export function wireType(graph: WorkflowGraph, catalog: CatalogEntry[], wire: LooseWire): FieldType | null {
  const inputName = graphInputName(wire.nodeId);
  if (inputName) return graph.inputs[inputName]?.type ?? null;
  return wireField(graph, catalog, wire)?.type ?? null;
}

function fieldScore(field: CatalogField, wire: LooseWire): number {
  return (field.name === wire.handle ? 2 : 0) + (field.required ? 1 : 0);
}

function bestField(fields: CatalogField[], wire: LooseWire, accepts: (field: CatalogField) => boolean): CatalogField | undefined {
  return fields
    .filter((field) => !field.secret && accepts(field))
    .reduce<CatalogField | undefined>((best, field) => (
      !best || fieldScore(field, wire) > fieldScore(best, wire) ? field : best
    ), undefined);
}

function matchingField(entry: CatalogEntry, wire: LooseWire, type: FieldType, skip?: (field: CatalogField) => boolean): CatalogField | undefined {
  return wire.from === 'source'
    ? bestField(entry.inputs, wire, (field) => compatibleTypes(type, field.type) && !skip?.(field))
    : bestField(entry.outputs, wire, (field) => compatibleTypes(field.type, type));
}

/** Catalog nodes that accept this wire, each with the port it should land on. */
export function wireSuggestions(graph: WorkflowGraph, catalog: CatalogEntry[], wire: LooseWire): WireSuggestion[] {
  const type = wireType(graph, catalog, wire);
  if (!type) return [];
  return catalog.flatMap((entry) => {
    const field = matchingField(entry, wire, type);
    return field ? [{ entry, field }] : [];
  });
}

/** The port a wire should use on an existing node, preferring one that is still free. */
export function bestPort(graph: WorkflowGraph, catalog: CatalogEntry[], wire: LooseWire, targetId: string): CatalogField | null {
  const target = graph.nodes.find((node) => node.id === targetId);
  const entry = target && catalogEntryFor(target, catalog);
  const type = wireType(graph, catalog, wire);
  if (!target || !entry || !type || targetId === wire.nodeId) return null;
  const taken = (field: CatalogField) => referencesIn(target.arguments[field.name]).length > 0;
  return matchingField(entry, wire, type, taken) ?? matchingField(entry, wire, type) ?? null;
}

/** Adds the suggested node where the wire was dropped, already connected. */
export function connectSuggestion(
  document: StudioDocument,
  wire: LooseWire,
  { entry, field }: WireSuggestion,
  position: CanvasPoint,
): { document: StudioDocument; nodeId: string } {
  const added = addCatalogNode(document.graph, document.sidecar, entry);
  const inputName = graphInputName(wire.nodeId);
  const graph = wire.from === 'target'
    ? connectNodeOutput(added.graph, added.nodeId, field.name, wire.nodeId, wire.handle)
    : inputName
      ? connectGraphInput(added.graph, inputName, added.nodeId, field.name)
      : connectNodeOutput(added.graph, wire.nodeId, wire.handle, added.nodeId, field.name);
  const sidecar = {
    ...added.sidecar,
    nodes: { ...added.sidecar.nodes, [added.nodeId]: { x: Math.round(position.x), y: Math.round(position.y) } },
  };
  return { document: { ...document, graph, sidecar }, nodeId: added.nodeId };
}

type DefinitionKey = Exclude<keyof GraphInputDefinition, 'type' | 'required'>;
const SHARED_KEYS: DefinitionKey[] = ['values', 'description', 'default', 'minimum', 'maximum', 'step', 'multiline'];

/** A workflow input that offers the same choices and limits as the setting it feeds. */
export function inputDefinitionFor(field: CatalogField): GraphInputDefinition {
  const shared = Object.fromEntries(SHARED_KEYS.flatMap((key) => (field[key] === undefined ? [] : [[key, field[key]]])));
  return {
    type: field.type,
    required: field.required ?? false,
    ...shared,
    ...(field.type === 'string' && /prompt$/.test(field.name) ? { multiline: true } : {}),
  };
}

const emptyFor = (field: CatalogField): JsonValue | undefined => field.default ?? (field.type === 'string' ? '' : undefined);

/**
 * Turns one node setting into a workflow input that keeps its current value, so
 * it becomes a form field in the App view.
 */
export function exposeArgument(
  document: StudioDocument,
  nodeId: string,
  field: CatalogField,
  position: CanvasPoint,
  label = field.name,
): { document: StudioDocument; name: string } {
  const name = uniqueId(label.replaceAll('_', '-'), Object.keys(document.graph.inputs));
  const current = document.graph.nodes.find((node) => node.id === nodeId)?.arguments[field.name];
  const value = current === undefined || isGraphReference(current) ? emptyFor(field) : current;
  const graph = connectGraphInput(
    { ...document.graph, inputs: { ...document.graph.inputs, [name]: inputDefinitionFor(field) } },
    name, nodeId, field.name,
  );
  return {
    name,
    document: {
      ...document,
      graph,
      inputs: value === undefined ? document.inputs : { ...document.inputs, [name]: value },
      sidecar: { ...document.sidecar, inputs: { ...document.sidecar.inputs, [name]: { x: Math.round(position.x), y: Math.round(position.y) } } },
    },
  };
}

/** Declares a node result as a workflow result, with its card where the wire was dropped. */
export function exposeResult(
  document: StudioDocument,
  nodeId: string,
  outputName: string,
  position?: CanvasPoint,
): { document: StudioDocument; name: string } {
  const added = addGraphOutput(document.graph, document.sidecar, nodeId, outputName);
  const sidecar = position
    ? { ...added.sidecar, outputs: { ...added.sidecar.outputs, [added.name]: { x: Math.round(position.x), y: Math.round(position.y) } } }
    : added.sidecar;
  return { document: { ...document, graph: added.graph, sidecar }, name: added.name };
}
