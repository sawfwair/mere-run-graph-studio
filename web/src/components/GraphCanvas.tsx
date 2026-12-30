import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type ReactElement } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  useReactFlowStoreApi,
  useUpdateNodeInternals,
  type Connection,
  type InternalNode,
  type Edge,
  type NodeMouseHandler,
  type OnConnectEnd,
  type OnMove,
  type OnNodesChange,
  type Viewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import { recordValue } from '../decode';
import {
  argumentPathFromHandle,
  argumentPathHandle,
  catalogEntryFor,
  catalogKey,
  compatibleTypes,
  connectGraphInput,
  connectGraphOutput,
  connectNodeOutput,
  connectOrderingDependency,
  EDITOR_COLUMN_SPACING,
  EDITOR_ROW_SPACING,
  editorGroupName,
  editorGroupNodeId,
  editorNoteName,
  editorNoteNodeId,
  fieldTypeAtArgumentPath,
  GRAPH_INPUT_HANDLE,
  GRAPH_OUTPUT_HANDLE,
  graphInputName,
  graphInputNodeId,
  graphOutputName,
  graphOutputNodeId,
  ORDER_INPUT_HANDLE,
  ORDER_OUTPUT_HANDLE,
  referencesWithPaths,
  setNodeArgument,
  type ReferenceLocation,
  wouldCreateDependencyCycle,
} from '../graph';
import { panIntoView, uncovered, viewShowing } from '../placement';
import { bestPort, type LooseWire } from '../connections';
import { portTypeKey, type StudioMode } from '../ui';
import { dialogOpen } from '../use-modal-dialog';
import { useAppearance } from '../theme';
import type { NodeRunPreview, NodeRunPreviewItem } from '../run-preview';
import type { NodeExecutionState } from '../canvas-execution';
import type { DeleteRequest, EdgeRemoval } from '../document-edits';
import type { CatalogEntry, EditorSidecar, JsonObject, JsonValue, WorkflowGraph } from '../types';
import { EditorGroupNode, type EditorGroupFlowNode } from './EditorGroupNode';
import { EditorNoteNode, type EditorNoteFlowNode } from './EditorNoteNode';
import { GraphInputNode, type GraphInputFlowNode } from './GraphInputNode';
import { GraphOutputNode, type GraphOutputFlowNode } from './GraphOutputNode';
import { WorkflowNode, type WorkflowFlowNode } from './WorkflowNode';
import { sameNodeData } from '../node-data';

export const NODE_DRAG_TYPE = 'application/x-mere-studio-node';
export const PRESET_DRAG_TYPE = 'application/x-mere-studio-preset';

export interface CanvasPosition {
  x: number;
  y: number;
}

/** Where the canvas was right-clicked: on a card, or on the empty pane. */
export interface CanvasMenuRequest {
  /** Page coordinates for the menu. */
  x: number;
  y: number;
  /** Canvas coordinates for anything the menu adds. */
  position: CanvasPosition;
  elementId: string | null;
}

interface GraphCanvasProps {
  graph: WorkflowGraph;
  inputs: JsonObject;
  sidecar: EditorSidecar;
  catalog: CatalogEntry[];
  selectedNodeIds: string[];
  selectedInputName: string | null;
  selectedOutputName: string | null;
  selectedEditorItemId: string | null;
  previews: Record<string, NodeRunPreview>;
  execution: Record<string, NodeExecutionState>;
  pinnedPreviews: Record<string, NodeRunPreview>;
  onPinPreview: (nodeId: string) => void;
  onUnpinPreview: (nodeId: string) => void;
  onSaveOutput: (nodeId: string, preview: NodeRunPreview, item: NodeRunPreviewItem) => void;
  onUseOutput?: (nodeId: string, preview: NodeRunPreview, item: NodeRunPreviewItem) => void;
  mode: StudioMode;
  artifactBlob: (runId: string, path: string, contentType?: string) => Promise<Blob>;
  inputAssetBlob: (path: string, contentType?: string) => Promise<Blob>;
  availableModels?: string[];
  onRaceModels?: (nodeId: string, models: string[]) => void;
  canInstallModels?: boolean;
  onInstallModel?: (model: string) => void;
  onGraphChange: (graph: WorkflowGraph) => void;
  onSidecarChange: (sidecar: EditorSidecar) => void;
  onSelectNodes: (ids: string[]) => void;
  onSelectInput: (name: string | null) => void;
  onSelectOutput: (name: string | null) => void;
  onSelectEditorItem: (id: string | null) => void;
  /** One canvas deletion (Delete key or toolbar), applied as a single edit. */
  onDeleteElements: (request: DeleteRequest) => void;
  /** Final positions of every element moved by one drag gesture. */
  onMoveElements: (moved: { id: string; position: CanvasPosition }[]) => void;
  /** One arrow-key step; repeated steps share an undo step. */
  onNudgeElements: (moved: { id: string; position: CanvasPosition }[]) => void;
  /** A wire let go over empty canvas, to be finished by choosing a node. */
  onWireDrop: (wire: LooseWire, position: CanvasPosition) => void;
  onContextMenu: (request: CanvasMenuRequest) => void;
  /** Nodes to bring into view, such as ones just added off screen. */
  /** Cards to bring into view. `changed` ones are framed beside any open panel and glow briefly. */
  reveal: { ids: string[]; changed?: boolean } | null;
  onRevealed: () => void;
  onViewportChange: (viewport: Viewport) => void;
  onDropNode: (entry: CatalogEntry, position: CanvasPosition) => void;
  onDropPreset: (id: string, position: CanvasPosition) => void;
  onDropFiles: (paths: string[], position: CanvasPosition) => void;
  onUnsupportedFileDrop: () => void;
  onQuickAdd: (position: CanvasPosition) => void;
}

export type StudioFlowNode = WorkflowFlowNode | GraphInputFlowNode | GraphOutputFlowNode | EditorGroupFlowNode | EditorNoteFlowNode;
type GraphEdgeData = { kind: 'data' | 'order' | 'output'; sourceNodeId: string; targetNodeId?: string; targetInput?: string };

const edgeKinds: Record<string, GraphEdgeData['kind']> = { data: 'data', order: 'order', output: 'output' };

function edgeRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? recordValue(value, 'graph edge data') : null;
}

function optionalEdgeString(value: Record<string, unknown>, key: string): string | undefined | null {
  if (!(key in value)) return undefined;
  const candidate = value[key];
  return typeof candidate === 'string' ? candidate : null;
}

function graphEdgeData(value: unknown): GraphEdgeData | undefined {
  const record = edgeRecord(value);
  if (!record) return undefined;
  const kind = typeof record.kind === 'string' ? edgeKinds[record.kind] : undefined;
  if (!kind) return undefined;
  if (typeof record.sourceNodeId !== 'string') return undefined;
  const targetNodeId = optionalEdgeString(record, 'targetNodeId');
  const targetInput = optionalEdgeString(record, 'targetInput');
  if (targetNodeId === null || targetInput === null) return undefined;
  return {
    kind,
    sourceNodeId: record.sourceNodeId,
    targetNodeId,
    targetInput,
  };
}

function referenceRemoval(data: GraphEdgeData): EdgeRemoval | null {
  if (!data.targetNodeId) return null;
  if (data.kind === 'order') return { kind: 'order', sourceNodeId: data.sourceNodeId, targetNodeId: data.targetNodeId };
  return data.targetInput ? { kind: 'data', targetNodeId: data.targetNodeId, targetInput: data.targetInput } : null;
}

function edgeRemoval(edge: Edge): EdgeRemoval | null {
  const data = graphEdgeData(edge.data);
  if (!data) return null;
  if (data.kind !== 'output') return referenceRemoval(data);
  const outputName = graphOutputName(edge.target);
  return outputName ? { kind: 'output', outputName } : null;
}

function presentNames(ids: readonly string[], name: (id: string) => string | null): string[] {
  return ids.map(name).filter((value): value is string => Boolean(value));
}

function deleteRequest(nodes: readonly StudioFlowNode[], edges: readonly Edge[]): DeleteRequest {
  const ids = nodes.map((node) => node.id);
  return {
    nodeIds: nodes.filter((node) => node.type === 'workflow').map((node) => node.id),
    inputNames: presentNames(ids, graphInputName),
    outputNames: presentNames(ids, graphOutputName),
    editorIds: nodes.filter((node) => node.type === 'editor-group' || node.type === 'editor-note').map((node) => node.id),
    edges: edges.map(edgeRemoval).filter((removal): removal is EdgeRemoval => removal !== null),
  };
}

// Workflow node data callbacks that bind only the node id and call through
// useWorkflowNodeActions, which always reaches the latest canvas props.
const WORKFLOW_NODE_CALLBACKS: ReadonlySet<string> = new Set([
  'onArgumentChange', 'onPinPreview', 'onUnpinPreview', 'onSaveOutput', 'onUseOutput',
]);

function mergeDerivedNodes(current: StudioFlowNode[], derived: StudioFlowNode[]): StudioFlowNode[] {
  const previous = new Map(current.map((node) => [node.id, node]));
  return derived.map((node) => {
    const prior = previous.get(node.id);
    if (node.type !== 'workflow' || prior?.type !== 'workflow') return { ...prior, ...node };
    // Catalog arrival can add handles without changing the card size.
    // Let React Flow measure those handles again; preserve measurements
    // for data-only updates so output events do not reobserve every node.
    if (prior.data.entry !== node.data.entry) return node;
    // Keep the card's data object when nothing it shows has changed, so the
    // memoized card skips rendering on unrelated edits and run updates.
    return sameNodeData(prior.data, node.data, WORKFLOW_NODE_CALLBACKS) ? { ...prior, ...node, data: prior.data } : { ...prior, ...node };
  });
}

type WorkflowNodeHandlers = Pick<GraphCanvasProps,
  'graph' | 'onGraphChange' | 'onPinPreview' | 'onUnpinPreview' | 'onSaveOutput' | 'onUseOutput' | 'onRaceModels' | 'onInstallModel'>;

/** Stable node callbacks that always reach the latest canvas props. */
function useWorkflowNodeActions(handlers: WorkflowNodeHandlers) {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  return useMemo(() => ({
    argumentChange: (nodeId: string, name: string, argument: JsonValue | undefined) =>
      latest.current.onGraphChange(setNodeArgument(latest.current.graph, nodeId, name, argument)),
    pin: (nodeId: string) => latest.current.onPinPreview(nodeId),
    unpin: (nodeId: string) => latest.current.onUnpinPreview(nodeId),
    save: (nodeId: string, preview: NodeRunPreview, item: NodeRunPreviewItem) => latest.current.onSaveOutput(nodeId, preview, item),
    use: (nodeId: string, preview: NodeRunPreview, item: NodeRunPreviewItem) => latest.current.onUseOutput?.(nodeId, preview, item),
    race: (nodeId: string, models: string[]) => latest.current.onRaceModels?.(nodeId, models),
    install: (model: string) => latest.current.onInstallModel?.(model),
  }), []);
}

// Leaves room for the buttons above the graph and the run bar below it.
const FIT = { padding: { top: '64px', bottom: '88px', x: '6%' }, maxZoom: 1.1 } as const;

const nodeTypes = {
  workflow: WorkflowNode,
  'graph-input': GraphInputNode,
  'graph-output': GraphOutputNode,
  'editor-group': EditorGroupNode,
  'editor-note': EditorNoteNode,
};

interface CompleteConnection {
  source: string;
  target: string;
  sourceHandle: string;
  targetHandle: string;
}

function completeConnection(connection: Connection | Edge): CompleteConnection | null {
  if (!connection.source || !connection.target || !connection.sourceHandle || !connection.targetHandle) return null;
  return {
    source: connection.source,
    target: connection.target,
    sourceHandle: connection.sourceHandle,
    targetHandle: connection.targetHandle,
  };
}

function validGraphOutputConnection(
  connection: CompleteConnection,
  graph: WorkflowGraph,
  catalog: CatalogEntry[],
): boolean {
  const source = graph.nodes.find((node) => node.id === connection.source);
  return Boolean(
    connection.targetHandle === GRAPH_OUTPUT_HANDLE
    && source
    && catalogEntryFor(source, catalog)?.outputs.some((field) => field.name === connection.sourceHandle),
  );
}

function validOrderingConnection(connection: CompleteConnection, graph: WorkflowGraph): boolean {
  return connection.sourceHandle === ORDER_OUTPUT_HANDLE
    && connection.targetHandle === ORDER_INPUT_HANDLE
    && !wouldCreateDependencyCycle(graph, connection.source, connection.target);
}

function validGraphInputConnection(
  connection: CompleteConnection,
  inputName: string,
  graph: WorkflowGraph,
  catalog: CatalogEntry[],
): boolean {
  const target = graph.nodes.find((node) => node.id === connection.target);
  const targetPath = argumentPathFromHandle(connection.targetHandle) ?? [connection.targetHandle];
  const targetField = target && catalogEntryFor(target, catalog)?.inputs.find((field) => field.name === targetPath[0]);
  const targetType = targetField && fieldTypeAtArgumentPath(targetField, targetPath.slice(1));
  return connection.sourceHandle === GRAPH_INPUT_HANDLE
    && Boolean(targetType && compatibleTypes(graph.inputs[inputName]?.type, targetType));
}

function validNodeConnection(connection: CompleteConnection, graph: WorkflowGraph, catalog: CatalogEntry[]): boolean {
  if (connection.source === connection.target || wouldCreateDependencyCycle(graph, connection.source, connection.target)) return false;
  return compatibleNodeConnection(connection, graph, catalog);
}

function compatibleNodeConnection(connection: CompleteConnection, graph: WorkflowGraph, catalog: CatalogEntry[]): boolean {
  const source = graph.nodes.find((node) => node.id === connection.source);
  const target = graph.nodes.find((node) => node.id === connection.target);
  const sourceField = source && catalogEntryFor(source, catalog)?.outputs.find((field) => field.name === connection.sourceHandle);
  const targetPath = argumentPathFromHandle(connection.targetHandle) ?? [connection.targetHandle];
  const targetField = target && catalogEntryFor(target, catalog)?.inputs.find((field) => field.name === targetPath[0]);
  const targetType = targetField && fieldTypeAtArgumentPath(targetField, targetPath.slice(1));
  return Boolean(sourceField && targetType && compatibleTypes(sourceField.type, targetType));
}

/** The wire being dragged, when it is one that can feed or be fed by another node. */
function looseWire(nodeId: string | undefined, handle: string | null | undefined, from: 'source' | 'target' | undefined): LooseWire | null {
  if (!nodeId || !handle || !from) return null;
  const special = handle === ORDER_INPUT_HANDLE || handle === ORDER_OUTPUT_HANDLE || handle === GRAPH_OUTPUT_HANDLE;
  return special || argumentPathFromHandle(handle) ? null : { nodeId, handle, from };
}

/** Completes a wire dropped on a card rather than exactly on one of its ports. */
function wireToNode(wire: LooseWire, targetId: string, graph: WorkflowGraph, catalog: CatalogEntry[]): Connection | null {
  const port = bestPort(graph, catalog, wire, targetId);
  if (!port) return null;
  return wire.from === 'source'
    ? { source: wire.nodeId, sourceHandle: wire.handle, target: targetId, targetHandle: port.name }
    : { source: targetId, sourceHandle: port.name, target: wire.nodeId, targetHandle: wire.handle };
}

/** Marks a card that just changed without holding any state for it. */
function glow(shell: HTMLElement | null, id: string): void {
  const ring = '0 0 0 3px var(--accent)';
  shell?.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"] > *`)?.animate(
    [{ boxShadow: ring }, { boxShadow: ring, offset: 0.6 }, { boxShadow: '0 0 0 0 transparent' }],
    { duration: 2600, easing: 'ease-out' },
  );
}

function eventPoint(event: globalThis.MouseEvent | TouchEvent): CanvasPosition {
  const point = 'changedTouches' in event ? event.changedTouches[0] : event;
  return { x: point.clientX, y: point.clientY };
}

function cardIdAt(event: globalThis.MouseEvent | TouchEvent): string | null {
  const { x, y } = eventPoint(event);
  return window.document.elementFromPoint(x, y)?.closest<HTMLElement>('.react-flow__node')?.dataset.id ?? null;
}

/** A workflow that was never looked at, such as a template, has no view of its own yet. */
function neverFramed({ viewport, nodes }: EditorSidecar): boolean {
  return viewport.x === 0 && viewport.y === 0 && viewport.zoom === 1 && Object.keys(nodes).length > 0;
}

/** Where a document opens: its saved view, everything in sight, or on a phone the first card at a readable size. */
function openingView(graph: WorkflowGraph, sidecar: EditorSidecar, mode: StudioMode): { viewport: EditorSidecar['viewport']; fit: boolean } {
  if (mode !== 'easy' || !window.matchMedia('(max-width: 680px)').matches) {
    return { viewport: sidecar.viewport, fit: neverFramed(sidecar) || window.matchMedia('(max-width: 1080px)').matches };
  }
  const [firstNode] = graph.nodes;
  const first = firstNode
    ? sidecar.nodes[firstNode.id] ?? { x: 80, y: 80 }
    : Object.values(sidecar.inputs ?? {})[0] ?? { x: 32, y: 64 };
  return { viewport: { x: 28 - first.x * 0.82, y: 100 - first.y * 0.82, zoom: 0.82 }, fit: false };
}

type EntryMap = Map<string, CatalogEntry | undefined>;

function referenceTargetHandle(inputName: string, location: ReferenceLocation): string {
  return location.path.length === 1 ? inputName : argumentPathHandle(location.path);
}

function inputReferenceEdge(
  inputName: string,
  location: ReferenceLocation,
  targetId: string,
  graph: WorkflowGraph,
  entries: EntryMap,
  selectedInputName: string | null,
  selectedNodeIds: string[],
): Edge | null {
  const match = /^inputs\.([a-z][a-z0-9-]*)$/.exec(location.reference);
  if (!match || !entries.get(targetId)) return null;
  const sourceName = match[1];
  const targetHandle = referenceTargetHandle(inputName, location);
  const sourceType = graph.inputs[sourceName]?.type;
  const active = selectedInputName === sourceName || selectedNodeIds.includes(targetId);
  return {
    id: `input:${sourceName}:${targetId}:${targetHandle}`,
    source: graphInputNodeId(sourceName),
    sourceHandle: GRAPH_INPUT_HANDLE,
    target: targetId,
    targetHandle,
    type: 'default',
    className: `edge-t-${sourceType ? portTypeKey(sourceType) : 'data'} ${active ? 'edge-active' : ''}`,
    animated: active,
    markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
    data: { kind: 'data', sourceNodeId: graphInputNodeId(sourceName), targetNodeId: targetId, targetInput: targetHandle } satisfies GraphEdgeData,
  };
}

function nodeReferenceEdge(
  inputName: string,
  location: ReferenceLocation,
  targetId: string,
  entries: EntryMap,
  selectedNodeIds: string[],
): Edge | null {
  const match = /^nodes\.([a-z][a-z0-9-]*)\.outputs\.([a-zA-Z0-9_-]+)$/.exec(location.reference);
  if (!match || !entries.get(targetId)) return null;
  const sourceType = entries.get(match[1])?.outputs.find((field) => field.name === match[2])?.type;
  if (!sourceType) return null;
  const targetHandle = referenceTargetHandle(inputName, location);
  const active = selectedNodeIds.includes(match[1]) || selectedNodeIds.includes(targetId);
  return {
    id: `${match[1]}:${match[2]}:${targetId}:${targetHandle}`,
    source: match[1],
    sourceHandle: match[2],
    target: targetId,
    targetHandle,
    type: 'default',
    className: `edge-t-${portTypeKey(sourceType)} ${active ? 'edge-active' : ''}`,
    animated: active,
    markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
    data: { kind: 'data', sourceNodeId: match[1], targetNodeId: targetId, targetInput: targetHandle } satisfies GraphEdgeData,
  };
}

function referenceEdge(
  inputName: string,
  location: ReferenceLocation,
  targetId: string,
  graph: WorkflowGraph,
  entries: EntryMap,
  selectedInputName: string | null,
  selectedNodeIds: string[],
): Edge | null {
  return inputReferenceEdge(inputName, location, targetId, graph, entries, selectedInputName, selectedNodeIds)
    ?? nodeReferenceEdge(inputName, location, targetId, entries, selectedNodeIds);
}

function orderingEdge(sourceId: string, targetId: string): Edge {
  return {
    id: `order:${sourceId}:${targetId}`,
    source: sourceId,
    sourceHandle: ORDER_OUTPUT_HANDLE,
    target: targetId,
    targetHandle: ORDER_INPUT_HANDLE,
    type: 'smoothstep',
    className: 'ordering-edge',
    markerEnd: { type: MarkerType.ArrowClosed, width: 13, height: 13 },
    data: { kind: 'order', sourceNodeId: sourceId, targetNodeId: targetId } satisfies GraphEdgeData,
  };
}

function graphOutputEdge(name: string, reference: string, entries: EntryMap): Edge | null {
  const match = /^nodes\.([a-z][a-z0-9-]*)\.outputs\.([a-zA-Z0-9_-]+)$/.exec(reference);
  if (!match || !entries.get(match[1])?.outputs.some((field) => field.name === match[2])) return null;
  return {
    id: `output:${name}`,
    source: match[1],
    sourceHandle: match[2],
    target: graphOutputNodeId(name),
    targetHandle: GRAPH_OUTPUT_HANDLE,
    type: 'default',
    className: 'graph-output-edge',
    markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
    data: { kind: 'output', sourceNodeId: match[1] } satisfies GraphEdgeData,
  };
}

function lostHandleBounds(node: InternalNode): boolean {
  return !node.hidden && Boolean(node.measured.width && node.measured.height) && !node.internals.handleBounds;
}

/**
 * Re-measures nodes that React Flow knows the size of but whose handle bounds
 * were dropped. React Flow forgets handle bounds whenever it receives a node
 * without `measured`, which happens when a nodes update reaches it before the
 * matching measurement has made it back into our state. It only measures
 * again when a node is first shown or resized, so a card with a fixed size
 * (graph inputs and outputs) would otherwise keep its edges hidden for good.
 */
function useRemeasureLostHandles(): void {
  const { nodesStore } = useReactFlowStoreApi();
  const updateNodeInternals = useUpdateNodeInternals();
  useEffect(() => {
    let frame = 0;
    const check = () => {
      if (frame) return;
      const lost = [...nodesStore.getState().nodeLookup.values()].filter(lostHandleBounds).map((node) => node.id);
      if (!lost.length) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        updateNodeInternals(lost);
      });
    };
    check();
    const unsubscribe = nodesStore.subscribe(check);
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
    };
  }, [nodesStore, updateNodeInternals]);
}

export function GraphCanvas({
  graph,
  inputs,
  sidecar,
  catalog,
  selectedNodeIds,
  selectedInputName,
  selectedOutputName,
  selectedEditorItemId,
  previews,
  execution, pinnedPreviews, onPinPreview, onUnpinPreview, onSaveOutput, onUseOutput,
  mode,
  artifactBlob,
  inputAssetBlob,
  availableModels,
  onRaceModels,
  canInstallModels,
  onInstallModel,
  onGraphChange,
  onSidecarChange,
  onSelectNodes,
  onSelectInput,
  onSelectOutput,
  onSelectEditorItem,
  onDeleteElements,
  onMoveElements,
  onNudgeElements,
  onWireDrop,
  onContextMenu,
  reveal,
  onRevealed,
  onViewportChange,
  onDropNode,
  onDropPreset,
  onDropFiles,
  onUnsupportedFileDrop,
  onQuickAdd,
}: GraphCanvasProps): ReactElement {
  const appearance = useAppearance();
  const { screenToFlowPosition, flowToScreenPosition, getNode, getNodesBounds, getViewport, setViewport } = useReactFlow<StudioFlowNode>();
  const actions = useWorkflowNodeActions({
    graph, onGraphChange, onPinPreview, onUnpinPreview, onSaveOutput, onUseOutput, onRaceModels, onInstallModel,
  });
  const canUseOutput = Boolean(onUseOutput);
  const canRaceModels = Boolean(onRaceModels);
  const canInstallHandler = Boolean(onInstallModel);
  useRemeasureLostHandles();
  const shellRef = useRef<HTMLDivElement>(null);
  const [fileDropActive, setFileDropActive] = useState(false);
  const opening = openingView(graph, sidecar, mode);
  const derivedNodes = useMemo<StudioFlowNode[]>(
    () => {
      const inputNodes: GraphInputFlowNode[] = Object.entries(graph.inputs).map(([name, definition], index) => ({
        id: graphInputNodeId(name),
        type: 'graph-input',
        position: sidecar.inputs?.[name] ?? { x: 32, y: 64 + index * 150 },
        data: {
          name,
          definition,
          value: inputs[name],
          assetBlob: inputAssetBlob,
          onSelect: () => {
            onSelectNodes([]);
            onSelectOutput(null);
            onSelectEditorItem(null);
            onSelectInput(name);
          },
        },
        ariaLabel: `Graph input ${name}`,
        selected: selectedInputName === name,
        deletable: true,
        zIndex: 3,
      }));
      const workflowNodes: WorkflowFlowNode[] = graph.nodes.map((value, index) => ({
        id: value.id,
        type: 'workflow',
        position: sidecar.nodes[value.id] ?? { x: 80 + (index % 3) * EDITOR_COLUMN_SPACING, y: 80 + Math.floor(index / 3) * EDITOR_ROW_SPACING },
        data: {
          value,
          entry: catalogEntryFor(value, catalog),
          ordinal: index + 1,
          mode,
          preview: previews[value.id],
          execution: execution[value.id],
          pinnedPreview: pinnedPreviews[value.id],
          onPinPreview: () => actions.pin(value.id),
          onUnpinPreview: () => actions.unpin(value.id),
          onSaveOutput: (preview, item) => actions.save(value.id, preview, item),
          onUseOutput: canUseOutput ? (preview, item) => actions.use(value.id, preview, item) : undefined,
          artifactBlob,
          availableModels,
          onRaceModels: canRaceModels ? actions.race : undefined,
          canInstallModels,
          onInstallModel: canInstallHandler ? actions.install : undefined,
          onArgumentChange: (name, argument) => actions.argumentChange(value.id, name, argument),
        },
        ariaLabel: `Workflow node ${value.id}`,
        selected: selectedNodeIds.includes(value.id),
        zIndex: 2,
      }));
      const outputNodes: GraphOutputFlowNode[] = Object.entries(graph.outputs).map(([name, reference], index) => ({
        id: graphOutputNodeId(name),
        type: 'graph-output',
        position: sidecar.outputs?.[name] ?? { x: 80 + ((graph.nodes.length % 3) + 1) * EDITOR_COLUMN_SPACING, y: 80 + index * 112 },
        data: {
          name,
          reference,
          onSelect: () => {
            onSelectNodes([]);
            onSelectEditorItem(null);
            onSelectOutput(name);
          },
        },
        ariaLabel: `Graph output ${name}`,
        selected: selectedOutputName === name,
        deletable: true,
        zIndex: 3,
      }));
      const groupNodes: EditorGroupFlowNode[] = Object.entries(sidecar.groups ?? {}).map(([name, value]) => ({
        id: editorGroupNodeId(name),
        type: 'editor-group',
        position: { x: value.x, y: value.y },
        style: { width: value.width, height: value.height },
        data: {
          name,
          value,
          onResize: (width, height) => onSidecarChange({
            ...sidecar,
            groups: { ...sidecar.groups, [name]: { ...value, width, height } },
          }),
          onSelect: () => {
            onSelectNodes([]);
            onSelectOutput(null);
            onSelectEditorItem(editorGroupNodeId(name));
          },
        },
        ariaLabel: `Editor group ${name}`,
        selected: selectedEditorItemId === editorGroupNodeId(name),
        deletable: true,
        zIndex: 0,
      }));
      const noteNodes: EditorNoteFlowNode[] = Object.entries(sidecar.notes ?? {}).map(([name, value]) => ({
        id: editorNoteNodeId(name),
        type: 'editor-note',
        position: { x: value.x, y: value.y },
        style: { width: value.width, height: value.height },
        data: {
          name,
          value,
          onResize: (width, height) => onSidecarChange({
            ...sidecar,
            notes: { ...sidecar.notes, [name]: { ...value, width, height } },
          }),
          onSelect: () => {
            onSelectNodes([]);
            onSelectOutput(null);
            onSelectEditorItem(editorNoteNodeId(name));
          },
        },
        ariaLabel: `Editor note ${name}`,
        selected: selectedEditorItemId === editorNoteNodeId(name),
        deletable: true,
        zIndex: 1,
      }));
      return [...groupNodes, ...noteNodes, ...inputNodes, ...workflowNodes, ...outputNodes];
    },
    [
      actions,
      canInstallHandler,
      canRaceModels,
      canUseOutput,
      catalog,
      execution, pinnedPreviews,
      artifactBlob,
      graph,
      inputAssetBlob,
      availableModels,
      canInstallModels,
      inputs,
      mode,
      onSelectEditorItem,
      onSelectNodes,
      onSelectInput,
      onSelectOutput,
      onSidecarChange,
      selectedEditorItemId,
      selectedNodeIds,
      selectedInputName,
      selectedOutputName,
      sidecar,
      previews,
    ],
  );

  // React Flow is a controlled flow: it will not apply live drag or selection to
  // the `nodes` prop without an onNodesChange handler. We keep a local copy that
  // takes React Flow's changes during interaction (so nodes follow the cursor and
  // select on click), and resync it whenever the derived nodes change. Drags are
  // persisted to the sidecar on drag-stop, and arrow-key moves as they happen.
  const [nodes, setNodes] = useState<StudioFlowNode[]>(derivedNodes);
  const [syncedNodes, setSyncedNodes] = useState(derivedNodes);
  if (syncedNodes !== derivedNodes) {
    setSyncedNodes(derivedNodes);
    setNodes((current) => mergeDerivedNodes(current, derivedNodes));
  }
  const dragging = useRef(false);
  const onNodesChange = useCallback<OnNodesChange<StudioFlowNode>>(
    (changes) => {
      setNodes((current) => changes.applyTo(current));
      // A settled position outside a drag comes from the arrow keys.
      const nudged = changes.getByType('position').flatMap((change) => (
        change.dragging === false && change.position && !dragging.current
          ? [{ id: change.id, position: change.position }] : []
      ));
      if (nudged.length) onNudgeElements(nudged);
    },
    [onNudgeElements],
  );
  const endDrag = useCallback((dragged: StudioFlowNode[]) => {
    dragging.current = false;
    onMoveElements(dragged.map((node) => ({ id: node.id, position: node.position })));
  }, [onMoveElements]);

  // Dragging a box selects inside React Flow only; tell the editor once it ends.
  const boxed = useRef<string[]>([]);
  const selectBoxed = useCallback(() => {
    window.setTimeout(() => onSelectNodes(boxed.current), 0);
  }, [onSelectNodes]);

  useEffect(() => {
    if (!reveal) return undefined;
    // Wait for the cards to be measured before asking where they are.
    const timer = window.setTimeout(() => {
      const shell = shellRef.current?.getBoundingClientRect();
      const targets = reveal.ids.filter((id) => getNode(id));
      if (!shell || !targets.length) return;
      const bounds = getNodesBounds(targets);
      if (reveal.changed) {
        const panel = window.document.querySelector('.ask-panel')?.getBoundingClientRect();
        void setViewport(viewShowing(bounds, uncovered(shell, panel), getViewport().zoom), { duration: 320 });
        targets.forEach((id) => glow(shellRef.current, id));
        onRevealed();
        return;
      }
      const first = flowToScreenPosition({ x: bounds.x, y: bounds.y });
      const last = flowToScreenPosition({ x: bounds.x + bounds.width, y: bounds.y + bounds.height });
      const x = panIntoView(first.x, last.x, shell.left, shell.right);
      const y = panIntoView(first.y, last.y, shell.top, shell.bottom);
      const view = getViewport();
      if (x || y) void setViewport({ ...view, x: view.x + x, y: view.y + y }, { duration: 280 });
      onRevealed();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [reveal, onRevealed, flowToScreenPosition, getNode, getNodesBounds, getViewport, setViewport]);

  const edges = useMemo<Edge[]>(() => {
    const entries = new Map(graph.nodes.map((node) => {
      const rendered = nodes.find((candidate) => candidate.id === node.id);
      return [node.id, rendered?.type === 'workflow' ? rendered.data.entry : undefined];
    }));
    const result: Edge[] = [];
    for (const target of graph.nodes) {
      for (const [inputName, value] of Object.entries(target.arguments)) {
        for (const location of referencesWithPaths(value, [inputName])) {
          const edge = referenceEdge(inputName, location, target.id, graph, entries, selectedInputName, selectedNodeIds);
          if (edge) result.push(edge);
        }
      }
      for (const dependency of target.depends_on ?? []) {
        result.push(orderingEdge(dependency, target.id));
      }
    }
    for (const [name, reference] of Object.entries(graph.outputs)) {
      const edge = graphOutputEdge(name, reference.$ref, entries);
      if (edge) result.push(edge);
    }
    return result;
  }, [graph, nodes, selectedInputName, selectedNodeIds]);

  const validConnection = useCallback(
    (connection: Connection | Edge) => {
      const complete = completeConnection(connection);
      if (!complete) return false;
      if (graphOutputName(complete.target)) return validGraphOutputConnection(complete, graph, catalog);
      const ordering = complete.sourceHandle === ORDER_OUTPUT_HANDLE || complete.targetHandle === ORDER_INPUT_HANDLE;
      if (ordering) return validOrderingConnection(complete, graph);
      const inputName = graphInputName(complete.source);
      if (inputName) return validGraphInputConnection(complete, inputName, graph, catalog);
      return validNodeConnection(complete, graph, catalog);
    },
    [catalog, graph],
  );

  const connect = useCallback(
    (connection: Connection) => {
      if (!validConnection(connection) || !connection.sourceHandle || !connection.targetHandle) return;
      const outputName = graphOutputName(connection.target);
      const inputName = graphInputName(connection.source);
      if (outputName) {
        onGraphChange(connectGraphOutput(graph, outputName, connection.source, connection.sourceHandle));
      } else if (inputName) {
        onGraphChange(connectGraphInput(graph, inputName, connection.target, connection.targetHandle));
      } else if (connection.sourceHandle === ORDER_OUTPUT_HANDLE && connection.targetHandle === ORDER_INPUT_HANDLE) {
        onGraphChange(connectOrderingDependency(graph, connection.source, connection.target));
      } else {
        onGraphChange(
          connectNodeOutput(graph, connection.source, connection.sourceHandle, connection.target, connection.targetHandle),
        );
      }
    },
    [graph, onGraphChange, validConnection],
  );

  const endWire: OnConnectEnd = useCallback((event, state) => {
    if (state.isValid) return;
    const wire = looseWire(state.fromNode?.id, state.fromHandle?.id, state.fromHandle?.type);
    if (!wire) return;
    const cardId = cardIdAt(event);
    const connection = cardId ? wireToNode(wire, cardId, graph, catalog) : null;
    if (connection) connect(connection);
    else if (!cardId) onWireDrop(wire, screenToFlowPosition(eventPoint(event)));
  }, [catalog, connect, graph, onWireDrop, screenToFlowPosition]);

  const openMenu = useCallback((event: MouseEvent | globalThis.MouseEvent, elementId: string | null) => {
    event.preventDefault();
    onContextMenu({ x: event.clientX, y: event.clientY, elementId, position: screenToFlowPosition({ x: event.clientX, y: event.clientY }) });
  }, [onContextMenu, screenToFlowPosition]);

  const selectNode: NodeMouseHandler<StudioFlowNode> = useCallback(
    (event, node) => {
      const outputName = graphOutputName(node.id);
      const inputName = graphInputName(node.id);
      const groupName = editorGroupName(node.id);
      const noteName = editorNoteName(node.id);
      // Each of these handlers already clears the other selection kinds, so
      // call exactly one. Calling the others afterwards (to "clear" them) would
      // wipe the selection just made — which is what broke node click-select.
      if (outputName) {
        onSelectOutput(outputName);
      } else if (inputName) {
        onSelectInput(inputName);
      } else if (groupName || noteName) {
        onSelectEditorItem(node.id);
      } else {
        const additive = event.metaKey || event.ctrlKey || event.shiftKey;
        onSelectNodes(additive
          ? selectedNodeIds.includes(node.id)
            ? selectedNodeIds.filter((id) => id !== node.id)
            : [...selectedNodeIds, node.id]
          : [node.id]);
      }
    },
    [onSelectEditorItem, onSelectInput, onSelectNodes, onSelectOutput, selectedNodeIds],
  );

  const moveEnd: OnMove = useCallback((_event, viewport) => onViewportChange(viewport), [onViewportChange]);

  const paneClick = useCallback(
    (event: MouseEvent) => {
      if (event.detail === 2) {
        onQuickAdd(screenToFlowPosition({ x: event.clientX, y: event.clientY }));
        return;
      }
      onSelectNodes([]);
      onSelectInput(null);
      onSelectOutput(null);
      onSelectEditorItem(null);
    },
    [onQuickAdd, onSelectEditorItem, onSelectInput, onSelectNodes, onSelectOutput, screenToFlowPosition],
  );

  const dropNode = useCallback(
    (event: DragEvent) => {
      const presetId = event.dataTransfer.getData(PRESET_DRAG_TYPE);
      if (presetId) {
        event.preventDefault();
        onDropPreset(presetId, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
        return;
      }
      const key = event.dataTransfer.getData(NODE_DRAG_TYPE);
      if (!key) {
        if (event.dataTransfer.files.length) {
          event.preventDefault();
          onUnsupportedFileDrop();
        }
        return;
      }
      event.preventDefault();
      const entry = catalog.find((candidate) => catalogKey(candidate) === key);
      if (!entry) return;
      onDropNode(entry, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
    },
    [catalog, onDropNode, onDropPreset, onUnsupportedFileDrop, screenToFlowPosition],
  );

  useEffect(() => {
    if (!('__TAURI_INTERNALS__' in window)) return undefined;
    let live = true;
    let unlisten: (() => void) | undefined;
    const currentWindow = getCurrentWindow();
    void currentWindow.onDragDropEvent(({ payload }) => {
      if (dialogOpen()) return;
      void (async () => {
      if (!live) return;
      if (payload.type === 'leave') {
        setFileDropActive(false);
        return;
      }
      const scale = await currentWindow.scaleFactor();
      const point = { x: payload.position.x / scale, y: payload.position.y / scale };
      const bounds = shellRef.current?.getBoundingClientRect();
      const inside = Boolean(
        bounds
          && point.x >= bounds.left
          && point.x <= bounds.right
          && point.y >= bounds.top
          && point.y <= bounds.bottom,
      );
      if (payload.type === 'enter' || payload.type === 'over') {
        setFileDropActive(inside);
      } else if (payload.type === 'drop') {
        setFileDropActive(false);
        if (inside && payload.paths.length) {
          onDropFiles(payload.paths, screenToFlowPosition(point));
        }
      }
      })();
    }).then((stop) => {
      if (live) unlisten = stop;
      else stop();
    });
    return () => {
      live = false;
      unlisten?.();
    };
  }, [onDropFiles, screenToFlowPosition]);

  return (
    <div className={`graph-canvas-shell ${fileDropActive ? 'file-drop-active' : ''}`} ref={shellRef}>
      <ReactFlow<StudioFlowNode>
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      nodeTypes={nodeTypes}
      defaultViewport={opening.viewport}
      fitView={opening.fit}
      minZoom={0.25}
      maxZoom={1.8}
      fitViewOptions={FIT}
      snapToGrid
      snapGrid={[16, 16]}
      deleteKeyCode={['Backspace', 'Delete']}
      multiSelectionKeyCode={['Meta', 'Control', 'Shift']}
      zoomOnDoubleClick={false}
      onConnect={connect}
      onConnectEnd={endWire}
      isValidConnection={validConnection}
      onNodeClick={selectNode}
      onPaneClick={paneClick}
      selectionMode={SelectionMode.Partial}
      onSelectionChange={({ nodes: selected }) => {
        boxed.current = selected.filter((node) => node.type === 'workflow').map((node) => node.id);
      }}
      onSelectionEnd={selectBoxed}
      onNodeDragStart={() => { dragging.current = true; }}
      onSelectionDragStart={() => { dragging.current = true; }}
      onNodeDragStop={(_event, _node, dragged) => endDrag(dragged)}
      onSelectionDragStop={(_event, dragged) => endDrag(dragged)}
      onNodeContextMenu={(event, node) => openMenu(event, node.id)}
      onSelectionContextMenu={(event, selected) => openMenu(event, selected[0]?.id ?? null)}
      onPaneContextMenu={(event) => openMenu(event, null)}
      onBeforeDelete={async () => !dialogOpen()}
      onDelete={({ nodes: deletedNodes, edges: deletedEdges }) => onDeleteElements(deleteRequest(deletedNodes, deletedEdges))}
      onMoveEnd={moveEnd}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes(NODE_DRAG_TYPE) || event.dataTransfer.types.includes(PRESET_DRAG_TYPE)) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        } else if (event.dataTransfer.types.includes('Files')) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={dropNode}
      forceColorMode={appearance}
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} color="var(--canvas-dot)" />
      <Controls position="bottom-left" orientation="horizontal" showInteractive={false} />
      {mode === 'pro' ? (
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          nodeColor={(node) => (node.selected ? 'var(--accent)' : 'var(--minimap-node)')}
          maskColor="var(--minimap-mask)"
        />
      ) : null}
      </ReactFlow>
      <div className="canvas-file-drop" aria-hidden={!fileDropActive}>
        <strong>Drop media into the graph</strong>
        <span>Each file becomes a visual, wireable input card.</span>
      </div>
    </div>
  );
}
