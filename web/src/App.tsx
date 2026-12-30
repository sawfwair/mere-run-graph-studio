import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  AlignHorizontalJustifyCenter,
  AlignVerticalJustifyCenter,
  AppWindow,
  ArrowRight,
  BookmarkPlus,
  ClipboardCheck,
  CloudCog,
  Columns2,
  Command,
  Copy,
  Download,
  FileJson2,
  FolderOpen,
  Frame,
  LayoutGrid,
  ListChecks,
  Play,
  Plus,
  Redo2,
  Save,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  SunMoon,
  Undo2,
  Upload,
  Workflow,
  X,
} from 'lucide-react';
import { ReactFlowProvider, useReactFlowStoreApi } from '@xyflow/react';

import type { AppVariation } from './components/AppResults';
import { AppView } from './components/AppView';
import { BoardView } from './components/BoardView';
import { ModelInstallSheet } from './components/ModelInstallSheet';
import { appSetup, applyAppSetup, buildVariationInputs, variationValues, type VariationCandidate } from './app-mode';
import { copyNodes, PASTE_OFFSET, pasteNodes, type GraphFragment } from './clipboard';
import { connectSuggestion, exposeArgument, exposeResult, wireField, wireSuggestions, type LooseWire } from './connections';
import { currentModelId, EMPTY_GUIDE, isInstalled, modelTitle, parseModelGuide, withSuggestedModels, type ModelGuide } from './model-guide';
import { parseUnreadPlaces, type UnreadPlace } from './model-places';
import { buildModelVariants, executorsWithModel, missingModels, parseInstalledModels, parseInstalledModelsByExecutor, parseLocalModelInventory } from './models';
import { CloudLanding } from './components/CloudLanding';
import appIcon from './assets/app-icon.webp';
import { CommandPalette, type PaletteGroup } from './components/CommandPalette';
import { DiagnosticsDrawer } from './components/DiagnosticsDrawer';
import { DesktopSetup } from './components/DesktopSetup';
import { DesktopTools, type SetupRuntime } from './components/DesktopTools';
import { CanvasMenu } from './components/CanvasMenu';
import { GraphCanvas, type CanvasMenuRequest, type CanvasPosition } from './components/GraphCanvas';
import { HelpOverlay } from './components/HelpOverlay';
import { Inspector } from './components/Inspector';
import { Library } from './components/Library';
import { ProgramView } from './components/ProgramView';
import { PrepareView } from './components/PrepareView';
import { RunsView } from './components/RunsView';
import { TemplateForm } from './components/TemplateForm';
import { FileDialogs, type SaveRequest } from './components/FileDialogs';
import { ReadinessChip } from './components/ReadinessChip';
import { StartScreen } from './components/StartScreen';
import { ToastStack } from './components/Toasts';
import { Topbar } from './components/Topbar';
import { Viewbar } from './components/Viewbar';
import { setThemeChoice, THEME_CHOICES } from './theme';
import {
  addCatalogNode,
  addEditorGroup,
  addEditorNote,
  addGraphOutput,
  addGraphInput,
  alignEditorNodes,
  autoLayoutGraph,
  clone,
  collectExecutorReferences,
  commandPayload,
  createGraph,
  createSidecar,
  editorGroupName,
  editorGroupNodeId,
  editorNoteName,
  editorNoteNodeId,
  graphInputName,
  graphInputNodeId,
  graphOutputName,
  layoutEditorNodes,
  inlineMaterialNode,
  promoteNodeArgument,
  referencesIn,
  renameGraphInput,
  renameGraphOutput,
  renameNode,
  saveEditorSelection,
} from './graph';
import { discardRecovery, loadRecoveredDocument, useDocumentHistory } from './history';
import { closeWindow, useCloseGuard } from './use-close-guard';
import {
  addAssetInputs,
  deleteElements,
  moveElements,
  removeEditorItems as removeDocumentEditorItems,
  removeInputs as removeDocumentInputs,
  removeNodes as removeDocumentNodes,
  removeOutputs as removeDocumentOutputs,
  type DeleteRequest,
} from './document-edits';
import { CloudRuntime, type SharedAppVersion } from './cloud-runtime';
import { captureRunSource, runActive } from './canvas-execution';
import { saveBlob } from './media';
import { freePosition, nextNodePosition } from './placement';
import { isApplePlatform, shortcutLabel } from './platform';
import { isBlankDocument, projectSlug } from './project-paths';
import { foundModelFixes, readinessIssues, runBlockers, withFixes, type ReadinessIssue } from './readiness';
import { shortcutCommand, shortcutView, type ShortcutCommand } from './shortcuts';
import { buildStarter, type StarterGoal } from './starters';
import { useDocumentGuard } from './use-document-guard';
import { dialogOpen } from './use-modal-dialog';
import { useRecheckPlaces } from './use-recheck-places';
import { useToasts, type PushToast } from './use-toasts';
import { useCanvasRun } from './use-canvas-run';
import { useModelInstalls, type ModelInstalls } from './use-model-installs';
import { ModelGuideContext, useModelPreferences } from './use-models';
import { prettyJson, useDraft } from './use-draft';
import { removeBoardOutput, saveBoardOutput } from './creative-board';
import { capturePreset, insertPreset, loadPresetLibrary, storePresetLibrary, type SavedPreset } from './presets';
import type { NodeRunPreview, NodeRunPreviewItem } from './run-preview';
import { askIdeas, type AskProposal } from './ask';
import { ASK_PREFERENCE, useAsk } from './use-ask';
import { AskPanel } from './components/AskPanel';
import { ExampleDialog } from './components/Gallery';
import { availableExamples, buildExample, type GalleryExample } from './gallery';
import { CanvasRunBar } from './components/CanvasRunBar';
import { decodeJsonObject, decodeWorkflowGraph, parseJsonValue, recordValue } from './decode';
import {
  isNativeDesktop,
  NativeRuntime,
  type DesktopConfiguration,
  type DesktopStatus,
  type StudioRuntime,
} from './runtime';
import { coerceViewForMode, loadStoredMode, storeMode, targetLabel, type StudioMode, type StudioView } from './ui';
import type {
  CatalogEntry,
  CommandDocument,
  Diagnostic,
  EditorBoardItem,
  EditorSidecar,
  JsonObject,
  JsonValue,
  ProjectSummary,
  StudioDocument,
  StudioRun,
  TemplateEntry,
  WorkflowGraph,
  WorkflowNode,
} from './types';
import './styles.css';

type PaletteScope = 'all' | 'nodes';
type JsonDocument = 'workflow' | 'inputs';
const EMPTY_MODELS: string[] = [];
const NO_PLACES: UnreadPlace[] = [];

function readModelInventory(runtime: StudioRuntime): Promise<CommandDocument<JsonValue> | null> {
  return runtime.executionScope === 'cloud' ? Promise.resolve(null) : runtime.models().catch(() => null);
}

/**
 * What a target has installed, or null while that is unknown. This computer's
 * list is complete even when it is empty; a fleet may simply not report one.
 */
function reportedModels(target: string, available: readonly string[], onTarget: string[] | undefined): string[] | null {
  return onTarget && (target === 'local' || available.length) ? onTarget : null;
}

/** Asking needs a text model on this computer, a workflow to change, and a view that shows the change. */
function canAskHere(runtime: StudioRuntime, graph: WorkflowGraph, view: StudioView): boolean {
  return runtime.ask !== undefined && graph.nodes.length > 0 && (view === 'canvas' || view === 'app');
}

/** The target that model installs go to. */
function homeTarget(runtime: StudioRuntime): string {
  return runtime.executionScope === 'cloud' ? 'relay:fleet' : 'local';
}

/** Everywhere a workflow can run, best default first. */
function executorTargets(executorDocument: CommandDocument<JsonValue>, cloud: boolean): string[] {
  const references = collectExecutorReferences(commandPayload(executorDocument));
  if (!cloud) return ['local', ...references];
  return references.size ? [...references] : ['relay:fleet'];
}

/** Best effort: without it, pickers fall back to model names. */
function readModelGuide(runtime: StudioRuntime): Promise<ModelGuide> {
  return runtime.modelCapabilities?.().then((document) => parseModelGuide(commandPayload(document) ?? undefined)).catch(() => EMPTY_GUIDE)
    ?? Promise.resolve(EMPTY_GUIDE);
}

function installedModelSets(
  executorDocument: CommandDocument<JsonValue>,
  modelDocument: CommandDocument<JsonValue> | null,
  cloud: boolean,
): { available: string[]; byExecutor: Record<string, string[]>; unread: UnreadPlace[] } {
  const reported = parseInstalledModels(commandPayload(executorDocument));
  const inventory = modelDocument ? commandPayload(modelDocument) : undefined;
  const local = parseLocalModelInventory(inventory);
  return {
    available: [...new Set([...reported, ...(local ?? [])])],
    byExecutor: { ...parseInstalledModelsByExecutor(commandPayload(executorDocument)), ...(cloud || !local ? {} : { local }) },
    unread: parseUnreadPlaces(inventory),
  };
}

function decodeDiagnostic(candidate: Record<string, unknown>): Diagnostic | null {
  if (typeof candidate.message !== 'string' || typeof candidate.severity !== 'string') return null;
  const normalized = candidate.severity === 'error' ? 'blocker' : candidate.severity;
  if (normalized !== 'info' && normalized !== 'warning' && normalized !== 'blocker' && normalized !== 'success') return null;
  return {
    severity: normalized,
    title: typeof candidate.title === 'string' ? candidate.title : 'Diagnostic',
    message: candidate.message,
    nodeId: typeof candidate.node_id === 'string' ? candidate.node_id : undefined,
  };
}

function diagnosticsIn(value: unknown, found: Diagnostic[] = []): Diagnostic[] {
  if (Array.isArray(value)) value.forEach((item) => diagnosticsIn(item, found));
  else if (value && typeof value === 'object') {
    const candidate = recordValue(value, 'diagnostic');
    const diagnostic = decodeDiagnostic(candidate);
    if (diagnostic) found.push(diagnostic);
    Object.values(candidate).forEach((item) => diagnosticsIn(item, found));
  }
  return found;
}

function commandDiagnostics(document: CommandDocument<JsonValue>, operation: string): Diagnostic[] {
  const detailed = diagnosticsIn(document.result);
  if (detailed.length) return detailed;
  if (document.exit_code === 0) return [{ severity: 'success', title: `${operation} passed`, message: document.stderr || 'No blockers reported.' }];
  return [{ severity: 'blocker', title: `${operation} failed`, message: document.stderr || document.stdout || 'Command failed.' }];
}

function readFlag(key: string): boolean {
  try { return window.localStorage.getItem(key) === '1'; } catch { return false; }
}
function writeFlag(key: string, value: boolean): void {
  try { window.localStorage.setItem(key, value ? '1' : '0'); } catch { /* private mode */ }
}
function loadCanvasFocus(): boolean {
  try { return window.localStorage.getItem('mere-studio-canvas-focus') !== '0'; }
  catch { return true; }
}
function workspaceShellClass(
  mode: StudioMode, view: StudioView, leftCollapsed: boolean, rightCollapsed: boolean,
  focusCanvas: boolean, selectedNodeCount: number, selectedInputName: string | null,
  selectedOutputName: string | null, selectedEditorItemId: string | null,
): string {
  const hasSelection = view === 'canvas' && Boolean(selectedNodeCount || selectedInputName || selectedOutputName || selectedEditorItemId);
  return `app-shell mode-${mode}${leftCollapsed ? ' left-collapsed' : ''}${rightCollapsed ? ' right-collapsed' : ''}${mode === 'easy' && focusCanvas ? ' canvas-focused' : ''}${hasSelection ? ' canvas-has-selection' : ''}`;
}
function CanvasFocusToggle({ mode, focusCanvas, onToggle }: {
  mode: StudioMode; focusCanvas: boolean; onToggle: () => void;
}) {
  if (mode !== 'easy') return null;
  return <button className="canvas-focus-toggle" aria-pressed={focusCanvas} onClick={onToggle}>
    <Columns2 size={14} /> {focusCanvas ? 'Show panels' : 'Focus canvas'}
  </button>;
}

function editableShortcutTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.matches('input, textarea, select, [contenteditable="true"]');
}

interface ShortcutActions extends Record<ShortcutCommand, () => boolean | void> {
  closePalette: () => void;
  closeHelp: () => void;
  toggleHelp: () => void;
  setView: (view: StudioView) => void;
}

function selectingText(target: EventTarget | null): boolean {
  return editableShortcutTarget(target) || Boolean(window.getSelection()?.toString());
}

function handleCommandShortcut(event: KeyboardEvent, view: StudioView, actions: ShortcutActions): boolean {
  const command = shortcutCommand({
    key: event.key, meta: event.metaKey, ctrl: event.ctrlKey, shift: event.shiftKey,
    editingText: selectingText(event.target), view, apple: isApplePlatform(),
  });
  // A command that had nothing to act on, such as copying no nodes, leaves the
  // key press to the browser.
  if (!command || actions[command]() === false) return false;
  event.preventDefault();
  return true;
}

function handleViewShortcut(event: KeyboardEvent, mode: StudioMode, actions: ShortcutActions): void {
  if (event.key === 'Escape') {
    actions.closeHelp();
    actions.closePalette();
    return;
  }
  if (editableShortcutTarget(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === '?') {
    actions.toggleHelp();
    return;
  }
  const view = shortcutView(event.key, mode);
  if (view) actions.setView(view);
}

/** Tells someone looking elsewhere that a run they started has ended. */
function announceRun(run: StudioRun, name: string, push: PushToast, show: (view: StudioView) => void): void {
  if (run.state === 'finished') push('success', 'Run finished', name, { label: 'See results', run: () => show('app') });
  else if (run.state === 'failed') push('error', 'Run failed', name, { label: 'See why', run: () => show('runs') });
}

function windowTitle(name: string, state: string | undefined): string {
  const prefix = state && runActive(state) ? '◌ ' : state === 'failed' ? '✕ ' : '';
  return `${prefix}${name} · Graph Studio`;
}

const isWorkflowNodeId = (id: string): boolean => !graphInputName(id) && !graphOutputName(id) && !editorGroupName(id) && !editorNoteName(id);

function menuTarget({ elementId }: CanvasMenuRequest): 'node' | 'card' | 'pane' {
  if (!elementId) return 'pane';
  return isWorkflowNodeId(elementId) ? 'node' : 'card';
}

interface RunOptions { keepView?: boolean; executor?: string }

function elementRequest(id: string): DeleteRequest {
  const request: DeleteRequest = { nodeIds: [], inputNames: [], outputNames: [], editorIds: [], edges: [] };
  const inputName = graphInputName(id);
  const outputName = graphOutputName(id);
  if (inputName) request.inputNames.push(inputName);
  else if (outputName) request.outputNames.push(outputName);
  else if (editorGroupName(id) || editorNoteName(id)) request.editorIds.push(id);
  else request.nodeIds.push(id);
  return request;
}

/** The first missing model that another reachable executor has installed. */
function findModelRoute(
  missing: readonly string[],
  installedByExecutor: Record<string, string[]>,
  executor: string,
  executors: readonly string[],
): { model: string; executor: string } | null {
  for (const model of missing) {
    const capable = executorsWithModel(installedByExecutor, model).find((id) => id !== executor && executors.includes(id));
    if (capable) return { model, executor: capable };
  }
  return null;
}

// Exported so the visual harness (web/harness) can mount the real editor shell
// against a mock runtime. Not otherwise used outside this module.
function InstallSheet({ installs, guide, unreadPlaces, onCheckModels, runsNext, scope, onClose }: {
  installs: ModelInstalls;
  unreadPlaces: readonly UnreadPlace[];
  onCheckModels: () => Promise<void>;
  guide: ModelGuide;
  runsNext: boolean;
  scope: StudioRuntime['executionScope'];
  onClose: () => void;
}) {
  if (!installs.sheet) return null;
  return <ModelInstallSheet {...installs.sheet} {...{ unreadPlaces, onCheckModels, runsNext, onClose }}
    title={modelTitle(guide, installs.sheet.model)} profile={guide.profiles.get(currentModelId(guide, installs.sheet.model))} scope={scope === 'cloud' ? 'cloud' : 'local'} onConfirm={installs.confirm} />;
}

export function Workspace({ runtime, settingsVisits, onOpenSettings, onSignOut }: {
  runtime: StudioRuntime;
  /** Changes when Settings closes, to load whatever was installed or chosen there. */
  settingsVisits?: number;
  onOpenSettings?: () => void;
  onSignOut?: () => void;
}): ReactElement {
  const [recoveredDocument] = useState(loadRecoveredDocument);
  const initialDocument = useMemo(() => recoveredDocument ?? {
    graph: createGraph(),
    inputs: {},
    sidecar: createSidecar(),
  }, [recoveredDocument]);
  const {
    document,
    commit: commitDocument,
    latest: latestDocument,
    replace: replaceDocument,
    markSaved,
    undo,
    redo,
    canUndo,
    canRedo,
    dirty,
  } = useDocumentHistory(initialDocument, recoveredDocument === null);
  const { graph, inputs, sidecar, program } = document;
  const boardItems = useMemo(() => sidecar.board ?? [], [sidecar.board]);
  const setGraph = useCallback((next: WorkflowGraph) => {
    commitDocument((current) => ({ ...current, graph: next }));
  }, [commitDocument]);
  const setInputs = useCallback((next: JsonObject) => {
    commitDocument((current) => ({ ...current, inputs: next }));
  }, [commitDocument]);
  const setSidecar = useCallback((next: EditorSidecar) => {
    commitDocument((current) => ({ ...current, sidecar: next }));
  }, [commitDocument]);
  const [mode, setMode] = useState<StudioMode>(loadStoredMode);
  const [leftCollapsed, setLeftCollapsed] = useState(() => readFlag('mere-studio-left-collapsed'));
  const [rightCollapsed, setRightCollapsed] = useState(() => readFlag('mere-studio-right-collapsed'));
  const [focusCanvas, setFocusCanvas] = useState(loadCanvasFocus);
  useEffect(() => writeFlag('mere-studio-left-collapsed', leftCollapsed), [leftCollapsed]);
  useEffect(() => writeFlag('mere-studio-right-collapsed', rightCollapsed), [rightCollapsed]);
  useEffect(() => writeFlag('mere-studio-canvas-focus', focusCanvas), [focusCanvas]);
  const [engineCatalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [executors, setExecutors] = useState(['local']);
  const [executor, setExecutor] = useState('local');
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const selectedNodeId = selectedNodeIds.length === 1 ? selectedNodeIds[0] : null;
  const [selectedInputName, setSelectedInputName] = useState<string | null>(null);
  const [selectedOutputName, setSelectedOutputName] = useState<string | null>(null);
  const [selectedEditorItemId, setSelectedEditorItemId] = useState<string | null>(null);
  const [view, setView] = useState<StudioView>('canvas');
  const [projectPath, setProjectPath] = useState<string | null>(null);
  const [health, setHealth] = useState<'connecting' | 'ready' | 'error'>('connecting');
  const [busy, setBusy] = useState<string | null>(null);
  // Run and Save can also be triggered by shortcuts and the palette, which do
  // not see the disabled toolbar buttons; a ref also blocks a second press that
  // lands before React re-renders.
  const exclusiveTask = useRef(false);
  const beginExclusive = useCallback((label: string) => {
    if (exclusiveTask.current) return false;
    exclusiveTask.current = true;
    setBusy(label);
    return true;
  }, []);
  const endExclusive = useCallback(() => {
    exclusiveTask.current = false;
    setBusy(null);
  }, []);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [diagnosticTitle, setDiagnosticTitle] = useState('Checks');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [example, setExample] = useState<GalleryExample | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteScope, setPaletteScope] = useState<PaletteScope>('all');
  const palettePosition = useRef<CanvasPosition | null>(null);
  // Set while the palette is finishing a wire that was dropped on empty canvas.
  const [looseWire, setLooseWire] = useState<{ wire: LooseWire; at: CanvasPosition } | null>(null);
  const [canvasMenu, setCanvasMenu] = useState<CanvasMenuRequest | null>(null);
  const [clipboard, setClipboard] = useState<{ fragment: GraphFragment; pastes: number } | null>(null);
  const [reveal, setReveal] = useState<{ ids: string[]; changed?: boolean } | null>(null);
  // Remounts the canvas so an opened document starts from its own saved view.
  const [documentRevision, setDocumentRevision] = useState(0);
  const { viewportStore } = useReactFlowStoreApi();
  const { toasts, pushToast, dismissToast } = useToasts();
  const [jsonText, setJsonText] = useDraft(graph, prettyJson);
  const [inputsText, setInputsText] = useDraft(inputs, prettyJson);
  const [jsonDocument, setJsonDocument] = useState<JsonDocument>('workflow');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [runs, setRuns] = useState<StudioRun[]>([]);
  const [selectedRun, setSelectedRun] = useState<StudioRun | null>(null);
  const canvas = useCanvasRun(graph, inputs, runs, runtime);
  const trackCanvasRun = canvas.track;
  const resetCanvasRun = canvas.reset;
  const loadCanvasArtifact = useCallback((id: string, path: string, contentType?: string) => runtime.artifactBlob(id, path, contentType), [runtime]);
  const loadInputAsset = useCallback((path: string, contentType?: string) => runtime.inputAssetBlob(path, contentType), [runtime]);
  const [variations, setVariations] = useState<AppVariation[]>([]);
  const [variationField, setVariationField] = useState<string | null>(null);
  const [variationBusy, setVariationBusy] = useState(false);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [installedByExecutor, setInstalledByExecutor] = useState<Record<string, string[]>>({});
  /** Places on this computer where mere.run keeps models but could not look. */
  const [unreadPlaces, setUnreadPlaces] = useState<UnreadPlace[]>(NO_PLACES);
  const [appRunId, setAppRunId] = useState<string | null>(null);
  const [guide, setGuide] = useState<ModelGuide>(EMPTY_GUIDE);
  const { preferences: modelPreferences, preferModel } = useModelPreferences();
  // Set when a run is waiting for its model to finish installing.
  const [runWhenInstalled, setRunWhenInstalled] = useState(false);
  const afterInstall = useRef<(installed: string[], changed?: WorkflowGraph) => void>(() => {});
  const afterRecheck = useRef<(installed: string[], model: string, unasked: boolean) => void>(() => {});
  const [preflightDocument, setPreflightDocument] = useState<CommandDocument<JsonValue> | null>(null);
  const [preflightComparisons, setPreflightComparisons] = useState<{
    executor: string;
    document: CommandDocument<JsonValue>;
  }[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [templates, setTemplates] = useState<TemplateEntry[]>([]);
  const [presets, setPresets] = useState<SavedPreset[]>(loadPresetLibrary);
  const [presetName, setPresetName] = useState('');
  const [appVersions, setAppVersions] = useState<SharedAppVersion[]>([]);
  const [shareBusy, setShareBusy] = useState(false);
  const [templateDraft, setTemplateDraft] = useState<{
    id: string;
    graph: WorkflowGraph;
    inputs: JsonObject;
    sidecar: EditorSidecar;
  } | null>(null);
  const [publishDraft, setPublishDraft] = useState({ template_id: 'workflow-template', title: '', description: '', tags: '' });
  const [workflowToolsAvailable, setWorkflowToolsAvailable] = useState(false);
  const [saveRequest, setSaveRequest] = useState<SaveRequest | null>(null);
  const [openListShown, setOpenListShown] = useState(false);
  const [comfyWorkflow, setComfyWorkflow] = useState<JsonValue | null>(null);
  const [comfyReport, setComfyReport] = useState<JsonValue | null>(null);
  const [comfyModel, setComfyModel] = useState('image-krea2-turbo');
  const comfyDialog = useRef<HTMLDialogElement>(null);
  const templateDialog = useRef<HTMLDialogElement>(null);
  const publishDialog = useRef<HTMLDialogElement>(null);
  const presetDialog = useRef<HTMLDialogElement>(null);
  const shareDialog = useRef<HTMLDialogElement>(null);
  const loadedShare = useRef<string | null>(null);

  const comfyFile = useRef<HTMLInputElement>(null);
  const projectFile = useRef<HTMLInputElement>(null);

  const showError = useCallback((title: string, error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    setDiagnosticTitle(title);
    setDiagnostics([{ severity: 'blocker', title, message }]);
    setDrawerOpen(true);
    pushToast('error', title, message);
  }, [pushToast]);

  const clearSelection = useCallback(() => {
    setSelectedNodeIds([]);
    setSelectedInputName(null);
    setSelectedOutputName(null);
    setSelectedEditorItemId(null);
  }, []);

  /** The one place that swaps in another document. Guard it with `guard` when work could be lost. */
  const openDocument = useCallback((next: StudioDocument, options: { saved: boolean; path?: string; view?: StudioView }) => {
    resetCanvasRun();
    replaceDocument(next, options.saved);
    setProjectPath(options.path ?? null);
    clearSelection();
    setVariations([]);
    setVariationField(null);
    setAppRunId(null);
    setRunWhenInstalled(false);
    setDocumentRevision((current) => current + 1);
    setView((current) => options.view ?? (current === 'app' ? 'app' : 'canvas'));
  }, [clearSelection, replaceDocument, resetCanvasRun]);

  // Models installed on the selected target, or null until it reports them. They
  // scope every model picker to the place the workflow will actually run.
  const targetModels = reportedModels(executor, availableModels, installedByExecutor[executor]);
  const installedOnTarget = targetModels ?? EMPTY_MODELS;
  const catalog = useMemo(
    () => withSuggestedModels(engineCatalog, targetModels, guide, modelPreferences),
    [engineCatalog, guide, modelPreferences, targetModels],
  );

  const blank = useMemo(() => isBlankDocument(document), [document]);
  const atRisk = dirty && !blank;
  const unsaved = useDocumentGuard(atRisk);
  const { guard } = unsaved;

  useEffect(() => {
    if (!(runtime instanceof CloudRuntime)) return;
    const share = new URLSearchParams(window.location.search).get('share');
    if (!share || loadedShare.current === share) return;
    const match = /^([0-9a-f]{64})\.([0-9a-f-]{36})$/.exec(share);
    if (!match) return;
    loadedShare.current = share;
    void runtime.loadSharedApp(match[1], match[2]).then((snapshot) => guard(() => {
      openDocument(snapshot, { saved: true, view: 'app' });
      pushToast('success', 'Shared app opened', 'Run it on your own paired executor, or save a copy to edit.');
    })).catch((error: unknown) => showError('Could not open shared app', error));
  }, [runtime, guard, openDocument, pushToast, showError]);

  const refreshProjects = useCallback((): Promise<ProjectSummary[]> => runtime.projects()
    .then(({ projects: found }) => {
      setProjects(found);
      return found;
    })
    // The start screen and save suggestions work without the list; opening it reports the error.
    .catch(() => []), [runtime]);
  useEffect(() => { void refreshProjects(); }, [refreshProjects]);

  const refreshRuns = useCallback(async () => {
    try {
      const result = await runtime.listRuns();
      setRuns(result.runs);
      if (selectedRun) {
        const refreshed = result.runs.find((run) => run.id === selectedRun.id);
        if (refreshed) setSelectedRun(await runtime.inspectRun(refreshed.id));
      }
    } catch (error) {
      showError('Run refresh failed', error);
    }
  }, [runtime, selectedRun, showError]);

  useEffect(() => {
    let live = true;
    void runtime.listRuns().then((result) => {
      if (live) setRuns(result.runs);
    }).catch(() => {
      // Run history is optional at startup; explicit refresh surfaces errors.
    });
    return () => { live = false; };
  }, [runtime, settingsVisits]);

  /** Reads what is installed here, or null when it can't. */
  const readInstalledModels = useCallback(async (): Promise<string[] | null> => {
    try {
      const [executorDocument, modelDocument] = await Promise.all([
        runtime.executors(),
        readModelInventory(runtime),
      ]);
      const models = installedModelSets(executorDocument, modelDocument, runtime.executionScope === 'cloud');
      setAvailableModels(models.available);
      setInstalledByExecutor(models.byExecutor);
      setUnreadPlaces(models.unread);
      return models.byExecutor[homeTarget(runtime)] ?? models.available;
    } catch {
      return null; // Best-effort refresh; the prior installed set stays in view.
    }
  }, [runtime]);
  const refreshInstalledModels = useCallback(async () => {
    const installed = await readInstalledModels();
    if (installed) afterInstall.current(installed);
  }, [readInstalledModels]);

  const canInstallModels = runtime.canInstallModels();
  const titleFor = useCallback((model: string) => modelTitle(guide, model), [guide]);
  const installs = useModelInstalls({ runtime, enabled: canInstallModels, titleFor, onInstalled: refreshInstalledModels, pushToast });
  const beginInstall = installs.begin;

  const environmentLoads = useRef(0);
  const fetchEnvironment = useCallback((options?: { quiet?: boolean }) => {
    environmentLoads.current += 1;
    const load = environmentLoads.current;
    // An answer from before the tools changed must not replace a newer one.
    const outdated = () => load !== environmentLoads.current;
    return Promise.all([
      runtime.catalog(), runtime.executors(), runtime.templates(),
      readModelInventory(runtime), readModelGuide(runtime),
    ])
      .then(([catalogDocument, executorDocument, templateDocument, modelDocument, modelGuide]) => {
        if (outdated()) return;
        const cloud = runtime.executionScope === 'cloud';
        setGuide(modelGuide);
        setCatalog(commandPayload(catalogDocument)?.nodes ?? []);
        const models = installedModelSets(executorDocument, modelDocument, cloud);
        setAvailableModels(models.available);
        setInstalledByExecutor(models.byExecutor);
        setUnreadPlaces(models.unread);
        const targets = executorTargets(executorDocument, cloud);
        setExecutors(targets);
        setExecutor((current) => (targets.includes(current) ? current : targets[0]));
        setWorkflowToolsAvailable(templateDocument.available);
        setTemplates(commandPayload(templateDocument.document ?? { result: null })?.templates ?? []);
        setHealth(catalogDocument.exit_code === 0 ? 'ready' : 'error');
        if (catalogDocument.exit_code !== 0 && !options?.quiet) showError('Catalog unavailable', catalogDocument.stderr);
      })
      .catch((error: unknown) => {
        if (outdated()) return;
        setHealth('error');
        if (!options?.quiet) showError('CLI unavailable', error);
      });
  }, [runtime, showError]);

  const loadEnvironment = useCallback((options?: { quiet?: boolean }) => {
    setHealth('connecting');
    return fetchEnvironment(options);
  }, [fetchEnvironment]);

  // Health starts as 'connecting', so the first load only needs the fetch.
  // Later loads leave the open workflow as it is until the answer arrives.
  useEffect(() => { void fetchEnvironment(); }, [fetchEnvironment, settingsVisits]);

  useEffect(() => {
    if (executor === 'local') return undefined;
    let active = true;
    void runtime.probeExecutor(executor).then((document) => {
      if (!active || document.exit_code !== 0) return;
      const installed = parseInstalledModels(commandPayload(document));
      setInstalledByExecutor((current) => ({ ...current, [executor]: installed }));
      setAvailableModels((current) => [...new Set([...current, ...installed])]);
    }).catch(() => { /* An unreachable target has no selectable models. */ });
    return () => { active = false; };
  }, [executor, runtime]);

  // Mirror canvas run updates into the run list while rendering, so the list
  // and the selected run never show a state older than the canvas.
  const [mirroredCanvasRun, setMirroredCanvasRun] = useState(canvas.run);
  if (canvas.run !== mirroredCanvasRun) {
    setMirroredCanvasRun(canvas.run);
    const update = canvas.run;
    if (update) {
      setRuns((current) => [update, ...current.filter((item) => item.id !== update.id)]);
      setSelectedRun((current) => current?.id === update.id ? update : current);
    }
  }

  const selectedRunId = selectedRun?.id;
  const selectedRunState = selectedRun?.state;
  useEffect(() => {
    if (selectedRunId === canvas.runId) return undefined;
    if (!selectedRunId || !selectedRunState || !['starting', 'running', 'submitting', 'queued', 'assigned'].includes(selectedRunState)) return undefined;
    const controller = new AbortController();
    void runtime.watchRun(selectedRunId, (run) => {
      setSelectedRun(run);
      setRuns((current) => [run, ...current.filter((item) => item.id !== run.id)]);
    }, controller.signal).catch((error: unknown) => {
      if (!controller.signal.aborted) showError('Run stream failed', error);
    });
    return () => controller.abort();
  }, [runtime, selectedRunId, selectedRunState, showError, canvas.runId]);

  const updateSelectedNodeIds = useCallback((ids: string[]) => {
    setSelectedNodeIds((current) => (
      current.length === ids.length && current.every((id, index) => id === ids[index]) ? current : ids
    ));
  }, []);

  const selectNode = (id: string | null) => {
    updateSelectedNodeIds(id ? [id] : []);
    setSelectedInputName(null);
    setSelectedOutputName(null);
    setSelectedEditorItemId(null);
  };

  const selectNodes = useCallback((ids: string[]) => {
    updateSelectedNodeIds(ids);
    setSelectedInputName(null);
    setSelectedOutputName(null);
    setSelectedEditorItemId(null);
  }, [updateSelectedNodeIds]);

  const selectInput = (name: string | null) => {
    setSelectedInputName(name);
    setSelectedNodeIds([]);
    setSelectedOutputName(null);
    setSelectedEditorItemId(null);
  };

  const selectOutput = (name: string | null) => {
    setSelectedOutputName(name);
    setSelectedNodeIds([]);
    setSelectedInputName(null);
    setSelectedEditorItemId(null);
  };

  const selectEditorItem = (id: string | null) => {
    setSelectedEditorItemId(id);
    setSelectedNodeIds([]);
    setSelectedInputName(null);
    setSelectedOutputName(null);
  };

  /** The middle of what is on screen, in canvas coordinates. */
  const viewCentre = (): CanvasPosition | null => {
    const { width, height, transform: [x, y, zoom] } = viewportStore.getState();
    return view === 'canvas' && width ? { x: (width / 2 - x) / zoom, y: (height / 2 - y) / zoom } : null;
  };

  const clearReveal = useCallback(() => setReveal(null), []);

  const askContext = useMemo(() => ({ catalog, installed: targetModels, guide }), [catalog, guide, targetModels]);
  const applyAsk = useCallback((proposal: AskProposal) => {
    const changed = [...new Set(proposal.changes.map((change) => change.nodeId))]
      .filter((id) => proposal.document.graph.nodes.some((node) => node.id === id));
    // Its own undo step, even right after typing in the same prompt.
    commitDocument(proposal.document, `ask-${Date.now()}`);
    setReveal({ ids: changed, changed: true });
  }, [commitDocument]);
  const ask = useAsk({
    runtime, document, latestDocument, context: askContext, selectedNodeIds,
    localModels: availableModels, preferred: modelPreferences[ASK_PREFERENCE], onApply: applyAsk,
  });
  const canAsk = canAskHere(runtime, graph, view);

  const showNodes = (ids: string[]) => {
    selectNodes(ids);
    setView('canvas');
    setReveal({ ids });
  };

  const addNode = (entry: CatalogEntry, position?: CanvasPosition) => {
    const result = addCatalogNode(graph, sidecar, entry);
    const { x, y } = position ?? nextNodePosition(sidecar, selectedNodeIds, viewCentre());
    const nodes = { ...result.sidecar.nodes, [result.nodeId]: { x: Math.round(x), y: Math.round(y) } };
    commitDocument((current) => ({ ...current, graph: result.graph, sidecar: { ...result.sidecar, nodes } }));
    showNodes([result.nodeId]);
  };

  const copySelection = (): boolean => {
    const fragment = copyNodes(document, selectedNodeIds);
    if (fragment) setClipboard({ fragment, pastes: 0 });
    return Boolean(fragment);
  };

  const paste = (fragment: GraphFragment, at?: CanvasPosition) => {
    const result = pasteNodes(document, fragment, at);
    commitDocument(result.document);
    showNodes(result.nodeIds);
  };

  const pasteClipboard = (at?: CanvasPosition): boolean => {
    if (!clipboard) return false;
    // Each further paste steps away from the last, so copies never hide each other.
    const offset = (clipboard.pastes + 1) * PASTE_OFFSET;
    const corner = Object.values(clipboard.fragment.positions);
    paste(clipboard.fragment, at ?? {
      x: Math.min(...corner.map((position) => position.x)) + offset,
      y: Math.min(...corner.map((position) => position.y)) + offset,
    });
    setClipboard({ ...clipboard, pastes: clipboard.pastes + 1 });
    return true;
  };

  const duplicateSelection = (): boolean => {
    const fragment = copyNodes(document, selectedNodeIds);
    if (fragment) paste(fragment);
    return Boolean(fragment);
  };

  const removeNodes = (ids: string[]) => {
    commitDocument((current) => removeDocumentNodes(current, ids));
    setSelectedNodeIds((current) => current.filter((id) => !ids.includes(id)));
  };

  const removeNode = (id: string) => removeNodes([id]);

  const cutSelection = (): boolean => {
    if (!copySelection()) return false;
    removeNodes(selectedNodeIds);
    return true;
  };

  const updateNode = (node: WorkflowNode) => {
    const chosen = node.arguments.model;
    if (typeof chosen === 'string' && chosen !== graph.nodes.find((candidate) => candidate.id === node.id)?.arguments.model) preferModel(node.kind, chosen);
    setGraph({ ...graph, nodes: graph.nodes.map((candidate) => (candidate.id === node.id ? node : candidate)) });
  };

  const promoteArgument = (nodeId: string, argumentName: string) => {
    try {
      const result = promoteNodeArgument(graph, sidecar, catalog, nodeId, argumentName);
      commitDocument((current) => ({ ...current, graph: result.graph, sidecar: result.sidecar }));
      selectNode(result.materialNodeId);
    } catch (error) {
      showError('Could not create a value node', error);
    }
  };

  const inlineMaterial = (nodeId: string, consumerNodeId?: string) => {
    try {
      const result = inlineMaterialNode(graph, sidecar, nodeId, consumerNodeId);
      commitDocument((current) => ({ ...current, graph: result.graph, sidecar: result.sidecar }));
      selectNode(result.deleted ? consumerNodeId ?? null : nodeId);
    } catch (error) {
      showError('Could not replace the reference', error);
    }
  };

  const renameSelectedNode = (nodeId: string, desired: string) => {
    try {
      const result = renameNode(graph, sidecar, nodeId, desired);
      commitDocument((current) => ({ ...current, graph: result.graph, sidecar: result.sidecar }));
      selectNode(desired);
    } catch (error) {
      showError('Could not rename the item', error);
    }
  };

  const addInput = () => {
    const result = addGraphInput(graph, inputs);
    const index = Object.keys(result.graph.inputs).length - 1;
    const nextSidecar = clone(sidecar);
    if (index === 0) {
      const positions = Object.values(nextSidecar.nodes);
      const minX = positions.length ? Math.min(...positions.map((position) => position.x)) : 320;
      const shift = Math.max(0, 320 - minX);
      if (shift) {
        nextSidecar.nodes = Object.fromEntries(
          Object.entries(nextSidecar.nodes).map(([id, position]) => [id, { ...position, x: position.x + shift }]),
        );
        nextSidecar.outputs = Object.fromEntries(
          Object.entries(nextSidecar.outputs ?? {}).map(([name, position]) => [name, { ...position, x: position.x + shift }]),
        );
        nextSidecar.groups = Object.fromEntries(
          Object.entries(nextSidecar.groups ?? {}).map(([name, value]) => [name, { ...value, x: value.x + shift }]),
        );
        nextSidecar.notes = Object.fromEntries(
          Object.entries(nextSidecar.notes ?? {}).map(([name, value]) => [name, { ...value, x: value.x + shift }]),
        );
        nextSidecar.promotions = Object.fromEntries(
          Object.entries(nextSidecar.promotions ?? {}).map(([name, value]) => [
            name,
            {
              ...value,
              consumer_position: {
                ...value.consumer_position,
                x: value.consumer_position.x + shift,
              },
            },
          ]),
        );
      }
    }
    nextSidecar.inputs = {
      ...nextSidecar.inputs,
      [result.name]: { x: 32, y: 64 + index * 150 },
    };
    commitDocument((current) => ({
      ...current,
      graph: result.graph,
      inputs: result.values,
      sidecar: nextSidecar,
    }));
    selectInput(result.name);
    setView('canvas');
  };

  const renameInput = (name: string, desired: string) => {
    try {
      const result = renameGraphInput(graph, inputs, name, desired);
      const nextSidecar = clone(sidecar);
      if (nextSidecar.inputs?.[name]) {
        nextSidecar.inputs[desired] = nextSidecar.inputs[name];
        delete nextSidecar.inputs[name];
      }
      commitDocument((current) => ({ ...current, graph: result.graph, inputs: result.values, sidecar: nextSidecar }));
      selectInput(desired);
    } catch (error) {
      showError('Could not rename the item', error);
    }
  };

  const deleteInputs = (names: string[]) => {
    commitDocument((current) => removeDocumentInputs(current, names));
    selectNode(null);
  };
  const deleteInput = (name: string) => deleteInputs([name]);

  const deleteCanvasElements = (request: DeleteRequest) => {
    commitDocument((current) => deleteElements(current, request));
    clearDeletedSelection(request);
  };

  const clearDeletedSelection = (request: DeleteRequest) => {
    setSelectedNodeIds((current) => current.filter((id) => !request.nodeIds.includes(id)));
    setSelectedInputName((current) => (current && request.inputNames.includes(current) ? null : current));
    setSelectedOutputName((current) => (current && request.outputNames.includes(current) ? null : current));
    setSelectedEditorItemId((current) => (current && request.editorIds.includes(current) ? null : current));
  };

  const moveCanvasElements = useCallback((moved: { id: string; position: CanvasPosition }[]) => {
    commitDocument((current) => ({ ...current, sidecar: moveElements(current.sidecar, moved) }));
  }, [commitDocument]);

  const nudgeCanvasElements = useCallback((moved: { id: string; position: CanvasPosition }[]) => {
    commitDocument((current) => ({ ...current, sidecar: moveElements(current.sidecar, moved) }), 'nudge');
  }, [commitDocument]);

  const setViewport = useCallback((viewport: EditorSidecar['viewport']) => {
    commitDocument((current) => ({ ...current, sidecar: { ...current.sidecar, viewport } }));
  }, [commitDocument]);

  const importDroppedFiles = useCallback(async (paths: string[], position: CanvasPosition) => {
    try {
      const result = await runtime.importAssets(paths);
      if (!result.assets.length) return;
      // Plan against the latest document (edits may have landed during the
      // import) and apply the same pure edit inside the commit.
      const { created } = addAssetInputs(latestDocument(), result.assets, position);
      commitDocument((current) => addAssetInputs(current, result.assets, position).document);
      selectInput(created[0] ?? null);
      pushToast(
        'success',
        result.assets.length === 1 ? 'Media added to the graph' : `${result.assets.length} files added to the graph`,
        'Each file is a graph input and can be wired into compatible nodes.',
      );
    } catch (error) {
      showError('File import failed', error);
    }
  }, [commitDocument, latestDocument, pushToast, runtime, showError]);

  const saveOutput = (nodeId: string, preview: NodeRunPreview, item: NodeRunPreviewItem) => {
    try {
      const result = saveBoardOutput(sidecar, nodeId, preview, item);
      if (result.sidecar !== sidecar) setSidecar(result.sidecar);
      pushToast('success', 'Saved to comparison board', result.item.name);
    } catch (error) { showError('Could not save output', error); }
  };

  const applyBoardOutput = async (item: EditorBoardItem) => {
    setBusy('Importing output');
    try {
      const asset = await runtime.importRunArtifact(item.run_id, item.path);
      const latest = latestDocument();
      const origin = latest.sidecar.nodes[item.node_id] ?? { x: 80, y: 80 };
      const position = { x: origin.x + 380, y: origin.y + 60 };
      const { created } = addAssetInputs(latest, [asset], position);
      commitDocument((current) => addAssetInputs(current, [asset], position).document);
      selectInput(created[0] ?? null);
      setView('canvas');
      pushToast('success', 'Output added as input', 'Connect it to a new node to refine or branch.');
    } catch (error) { showError('Could not use output', error); }
    finally { setBusy(null); }
  };

  const useOutput = (nodeId: string, preview: NodeRunPreview, item: NodeRunPreviewItem) => {
    try {
      const saved = saveBoardOutput(sidecar, nodeId, preview, item);
      if (saved.sidecar !== sidecar) setSidecar(saved.sidecar);
      void applyBoardOutput(saved.item);
    } catch (error) { showError('Could not use output', error); }
  };

  const saveReusablePreset = () => {
    try {
      const preset = capturePreset(graph, sidecar, selectedNodeIds, presetName);
      const next = [preset, ...presets];
      storePresetLibrary(next);
      setPresets(next);
      presetDialog.current?.close();
      pushToast('success', 'Preset saved', preset.title);
    } catch (error) { showError('Could not save preset', error); }
  };

  const addPreset = (preset: SavedPreset, position?: CanvasPosition) => {
    try {
      const result = insertPreset(graph, sidecar, preset, position ?? freePosition(sidecar, viewCentre() ?? { x: 120, y: 120 }));
      commitDocument((current) => ({ ...current, graph: result.graph, sidecar: result.sidecar }));
      showNodes(result.nodeIds);
      pushToast('success', 'Preset added', preset.title);
    } catch (error) { showError('Could not add preset', error); }
  };

  const removePreset = (id: string) => {
    try {
      const next = presets.filter((item) => item.id !== id);
      storePresetLibrary(next);
      setPresets(next);
    } catch (error) { showError('Could not remove preset', error); }
  };

  const exposeOutput = (nodeId: string, outputName: string) => {
    const result = addGraphOutput(graph, sidecar, nodeId, outputName);
    commitDocument((current) => ({ ...current, graph: result.graph, sidecar: result.sidecar }));
    selectOutput(result.name);
  };

  const renameOutput = (name: string, desired: string) => {
    try {
      const result = renameGraphOutput(graph, sidecar, name, desired);
      commitDocument((current) => ({ ...current, graph: result.graph, sidecar: result.sidecar }));
      selectOutput(desired);
    } catch (error) {
      showError('Could not rename the item', error);
    }
  };

  const removeOutputs = (names: string[]) => {
    commitDocument((current) => removeDocumentOutputs(current, names));
    if (selectedOutputName && names.includes(selectedOutputName)) selectOutput(null);
  };

  const removeOutput = (name: string) => removeOutputs([name]);

  const removeEditorItems = (ids: string[]) => {
    commitDocument((current) => removeDocumentEditorItems(current, ids));
    if (selectedEditorItemId && ids.includes(selectedEditorItemId)) selectEditorItem(null);
  };

  const alignSelection = (axis: 'horizontal' | 'vertical') => setSidecar(alignEditorNodes(sidecar, selectedNodeIds, axis));
  const layoutSelection = () => setSidecar(layoutEditorNodes(sidecar, selectedNodeIds));
  const autoLayout = () => setSidecar(autoLayoutGraph(graph, sidecar));

  const groupSelection = () => {
    try {
      const result = addEditorGroup(sidecar, selectedNodeIds);
      setSidecar(result.sidecar);
      selectEditorItem(editorGroupNodeId(result.name));
    } catch (error) {
      showError('Could not group the nodes', error);
    }
  };

  const addNote = () => {
    const result = addEditorNote(sidecar);
    setSidecar(result.sidecar);
    selectEditorItem(editorNoteNodeId(result.name));
  };

  const saveSelection = () => {
    try {
      const result = saveEditorSelection(sidecar, selectedNodeIds);
      setSidecar(result.sidecar);
      setDiagnosticTitle('Selection saved');
      setDiagnostics([{ severity: 'success', title: 'Selection saved', message: result.name }]);
    } catch (error) {
      showError('Could not save the selection', error);
    }
  };

  const newWorkflow = () => guard(() => {
    openDocument({ graph: createGraph(), inputs: {}, sidecar: createSidecar() }, { saved: true, view: 'canvas' });
  });

  /** Writes the document and reports whether it is now safely on disk. */
  const writeProject = useCallback(async (path: string, name = graph.name): Promise<boolean> => {
    if (!beginExclusive('Saving')) return false;
    const savedDocument = { graph: name === graph.name ? graph : { ...graph, name }, inputs, sidecar, program };
    try {
      await runtime.saveProject({ path, ...savedDocument });
      setProjectPath(path);
      if (name !== graph.name) commitDocument((current) => ({ ...current, graph: { ...current.graph, name } }));
      markSaved(savedDocument);
      setDiagnosticTitle('Saved');
      setDiagnostics([{ severity: 'success', title: 'Project saved', message: path }]);
      pushToast('success', 'Workflow saved', path);
      void refreshProjects();
      return true;
    } catch (error) {
      showError('Save failed', error);
      return false;
    } finally {
      endExclusive();
    }
  }, [beginExclusive, commitDocument, endExclusive, graph, inputs, markSaved, program, pushToast, refreshProjects, runtime, showError, sidecar]);

  const chooseSaveTarget = useCallback(async (copy: boolean, then: (() => void) | null = null) => {
    // Fetched every time: the list is what stops a save from replacing another project.
    setSaveRequest({ projects: await refreshProjects(), copy, then });
  }, [refreshProjects]);

  const saveProject = useCallback(async () => {
    if (projectPath) await writeProject(projectPath);
    else await chooseSaveTarget(false);
  }, [chooseSaveTarget, projectPath, writeProject]);

  const saveBeforeReplacing = async () => {
    const next = unsaved.take();
    if (!projectPath) await chooseSaveTarget(false, next);
    else if (await writeProject(projectPath)) next?.();
  };

  useCloseGuard({
    atRisk,
    // A workflow without a file asks where to go first, then closes the window.
    save: async () => {
      if (projectPath) return writeProject(projectPath);
      await chooseSaveTarget(false, closeWindow);
      return false;
    },
    discard: discardRecovery,
  });

  const openProjects = useCallback(async () => {
    try {
      const result = await runtime.projects();
      setProjects(result.projects);
      setOpenListShown(true);
    } catch (error) {
      showError('Could not load the project list', error);
    }
  }, [runtime, showError]);

  const loadProject = async (path: string) => {
    setBusy('Opening');
    try {
      const project = await runtime.loadProject(path);
      openDocument({ graph: project.graph, inputs: project.inputs, sidecar: project.sidecar, program: project.program }, { saved: true, path });
      pushToast('success', 'Workflow opened', path);
    } catch (error) {
      showError('Open failed', error);
    } finally {
      setBusy(null);
    }
  };

  const openProject = (path: string) => {
    setOpenListShown(false);
    guard(() => void loadProject(path));
  };

  const exportProject = async () => {
    setBusy('Exporting');
    try {
      const packageDocument = await runtime.exportProject({ graph, inputs, sidecar, program });
      const name = `${projectSlug(graph.name)}.meregraph.json`;
      saveBlob(new Blob([`${JSON.stringify(packageDocument, null, 2)}\n`], { type: 'application/json' }), name);
      setDiagnosticTitle('Exported');
      setDiagnostics([{ severity: 'success', title: 'Project exported', message: name }]);
      pushToast('success', 'Project exported', name);
    } catch (error) {
      showError('Export failed', error);
    } finally {
      setBusy(null);
    }
  };

  const openShareDialog = async () => {
    if (!(runtime instanceof CloudRuntime)) { await exportProject(); return; }
    shareDialog.current?.showModal();
    if (!projectPath) return;
    try { setAppVersions(await runtime.listAppVersions(projectPath)); }
    catch (error) { showError('Could not load app versions', error); }
  };

  const publishAppVersion = async () => {
    if (!(runtime instanceof CloudRuntime) || !projectPath) return;
    setShareBusy(true);
    try {
      const current = { graph, inputs, sidecar, program };
      await runtime.saveProject({ path: projectPath, ...current });
      markSaved(current);
      const version = await runtime.publishAppVersion(projectPath);
      setAppVersions((previous) => [version, ...previous]);
      pushToast('success', 'App version published', 'Anyone with its link can view this snapshot.');
    } catch (error) { showError('App publication failed', error); }
    finally { setShareBusy(false); }
  };

  const revokeAppVersion = async (token: string) => {
    if (!(runtime instanceof CloudRuntime)) return;
    setShareBusy(true);
    try {
      await runtime.revokeAppVersion(token);
      setAppVersions((previous) => previous.filter((version) => version.token !== token));
      pushToast('success', 'App link revoked');
    } catch (error) { showError('Could not revoke app link', error); }
    finally { setShareBusy(false); }
  };

  const importProject = async (file: File) => {
    setBusy('Importing');
    try {
      const project = await runtime.importProject(parseJsonValue(await file.text(), file.name));
      openDocument(
        { graph: project.graph, inputs: project.inputs, sidecar: project.sidecar, program: project.program },
        { saved: false, view: 'canvas' },
      );
      setDiagnosticTitle('Imported');
      setDiagnostics([{ severity: 'success', title: 'Project imported', message: file.name }]);
      pushToast('success', 'Project imported', file.name);
      const missing = (Object.keys(installedByExecutor).length ? missingModels(project.graph, availableModels, guide) : []).map(titleFor);
      if (missing.length) {
        pushToast(
          'info',
          missing.length === 1 ? 'This graph needs a model you haven’t installed' : `This graph needs ${missing.length} models you haven’t installed`,
          `${missing.join(', ')}. Choose another model on the node or use an executor with the required model.`,
        );
      }
    } catch (error) {
      showError('Import failed', error);
    } finally {
      setBusy(null);
    }
  };

  const loadTemplate = async (templateId: string) => {
    setBusy('Loading template');
    try {
      const template = await runtime.loadTemplate(templateId);
      setTemplateDraft({ id: templateId, graph: template.graph, inputs: template.inputs, sidecar: template.sidecar });
      templateDialog.current?.showModal();
    } catch (error) {
      showError('Could not load the template', error);
    } finally {
      setBusy(null);
    }
  };

  const applyTemplate = () => guard(() => {
    if (!templateDraft) return;
    openDocument({ graph: templateDraft.graph, inputs: templateDraft.inputs, sidecar: templateDraft.sidecar }, { saved: false });
    setDiagnosticTitle('Template loaded');
    setDiagnostics([{ severity: 'success', title: 'Template loaded', message: templateDraft.id }]);
    pushToast('success', 'Template loaded', templateDraft.graph.name);
    templateDialog.current?.close();
  });

  const openPublishTemplate = () => {
    setPublishDraft({
      template_id: projectSlug(graph.name),
      title: graph.name,
      description: `Reusable ${graph.name} workflow.`,
      tags: '',
    });
    publishDialog.current?.showModal();
  };

  const publishTemplate = async () => {
    setBusy('Publishing template');
    try {
      await runtime.publishTemplate(graph, inputs, {
        template_id: publishDraft.template_id,
        title: publishDraft.title,
        description: publishDraft.description,
        tags: publishDraft.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      });
      const result = await runtime.templates();
      setTemplates(commandPayload(result.document ?? { result: null })?.templates ?? []);
      setWorkflowToolsAvailable(result.available);
      publishDialog.current?.close();
      setDiagnosticTitle('Template published');
      setDiagnostics([{ severity: 'success', title: 'Template published', message: publishDraft.template_id }]);
      pushToast('success', 'Template published', publishDraft.title);
    } catch (error) {
      showError('Template publishing failed', error);
    } finally {
      setBusy(null);
    }
  };

  const chooseComfyWorkflow = async (file: File) => {
    setBusy('Inspecting import');
    try {
      const workflow = parseJsonValue(await file.text(), file.name);
      const document = await runtime.inspectComfy(workflow);
      setComfyWorkflow(workflow);
      setComfyReport(document.result);
      comfyDialog.current?.showModal();
    } catch (error) {
      showError('ComfyUI inspection failed', error);
    } finally {
      setBusy(null);
    }
  };

  const importComfy = async () => {
    if (comfyWorkflow === null) return;
    setBusy('Importing workflow');
    try {
      const imported = await runtime.importComfy(comfyWorkflow, comfyModel);
      openDocument({ graph: imported.graph, inputs: imported.inputs, sidecar: imported.sidecar }, { saved: false });
      setDiagnosticTitle('Comfy import');
      setDiagnostics(commandDiagnostics(imported.document, 'Comfy import'));
      setDrawerOpen(true);
      comfyDialog.current?.close();
      pushToast('success', 'ComfyUI workflow imported', 'Review the import report in diagnostics.');
    } catch (error) {
      showError('ComfyUI import failed', error);
    } finally {
      setBusy(null);
    }
  };

  const checkGraph = async (mode: 'validate' | 'preflight') => {
    setBusy(mode === 'validate' ? 'Validating' : 'Preflighting');
    try {
      const document = await runtime.check(mode, graph, inputs, executor);
      setDiagnosticTitle(mode === 'validate' ? 'Validation' : 'Preflight');
      setDiagnostics(commandDiagnostics(document, mode === 'validate' ? 'Validation' : 'Preflight'));
      setDrawerOpen(true);
      if (mode === 'preflight') {
        setPreflightDocument(document);
        setPreflightComparisons([]);
        setView('prepare');
      }
    } catch (error) {
      showError(`${mode} failed`, error);
    } finally {
      setBusy(null);
    }
  };

  const comparePreflight = async () => {
    setBusy('Comparing executors');
    try {
      const result = await runtime.comparePreflight(graph, inputs, executors);
      setPreflightComparisons(result.comparisons);
    } catch (error) {
      showError('Executor comparison failed', error);
    } finally {
      setBusy(null);
    }
  };

  const compileProgram = async () => {
    if (!program) return;
    setBusy('Compiling program');
    try {
      const result = await runtime.compileProgram(program);
      commitDocument((current) => ({
        ...current,
        graph: result.graph,
        sidecar: autoLayoutGraph(result.graph, current.sidecar),
      }));
      setDiagnosticTitle('Program compiled');
      setDiagnostics([{ severity: 'success', title: 'Program compiled', message: JSON.stringify(result.report) }]);
      setDrawerOpen(true);
      setView('canvas');
    } catch (error) {
      showError('Program compilation failed', error);
    } finally {
      setBusy(null);
    }
  };

  const issues = useMemo(() => readinessIssues(document, catalog, targetModels, guide), [catalog, document, guide, targetModels]);

  const submitRun = useCallback(async (source: Pick<StudioDocument, 'graph' | 'inputs'>, options?: RunOptions) => {
    const target = options?.executor ?? executor;
    if (!beginExclusive('Submitting')) return;
    try {
      if (options?.executor && options.executor !== executor) setExecutor(options.executor);
      const captured = await captureRunSource(source.graph, source.inputs);
      const run = await runtime.startRun(source.graph, source.inputs, target);
      trackCanvasRun(run, captured);
      setRuns((current) => [run, ...current.filter((item) => item.id !== run.id)]);
      setSelectedRun(run);
      if (options?.keepView) setAppRunId(run.id);
      else setView('canvas');
    } catch (error) {
      showError('Run failed', error);
    } finally {
      endExclusive();
    }
  }, [beginExclusive, endExclusive, executor, runtime, showError, trackCanvasRun]);

  const startWorkflow = (goal: StarterGoal, prompt: string, run: boolean, models: Record<string, string>) => guard(() => {
    const next = buildStarter(goal, prompt, { models });
    openDocument(next, { saved: false, view: run ? 'app' : 'canvas' });
    if (run) void runOrInstall(next, { keepView: true });
  });

  const examples = useMemo(() => availableExamples(catalog), [catalog]);
  const remixExample = (chosen: GalleryExample) => guard(() => {
    const next = buildExample(chosen, catalog);
    setExample(null);
    if (next) openDocument(next, { saved: false, view: 'canvas' });
  });

  const closeInstall = () => {
    // Backing out of the download also drops the run that was waiting for it.
    const waitingFor = runWhenInstalled && installs.sheet && !installs.pulling(installs.sheet.model) ? installs.sheet.model : null;
    if (waitingFor) {
      setRunWhenInstalled(false);
      // Running a known model that isn't here could start its download unannounced.
      const known = guide.profiles.has(currentModelId(guide, waitingFor));
      pushToast('info', 'Not started', `${titleFor(waitingFor)} isn’t installed. Choose another model, or run again to get it.`, known ? undefined : {
        label: 'Run anyway', run: () => void submitRun({ graph, inputs }, { keepView: view === 'app' }),
      });
    }
    installs.close();
  };

  /** Runs now, or installs what is missing first and runs when it is ready. */
  const runOrInstall = async (source: Pick<StudioDocument, 'graph' | 'inputs'>, options?: RunOptions) => {
    const elsewhere = (options?.executor ?? executor) !== homeTarget(runtime);
    const [missing] = targetModels && !elsewhere && canInstallModels ? missingModels(source.graph, targetModels, guide) : [];
    if (missing) {
      setRunWhenInstalled(true);
      beginInstall(missing);
    } else {
      await submitRun(source, options);
    }
  };

  const applyFixes = (fixable: readonly ReadinessIssue[]): WorkflowGraph => {
    const fixed = withFixes(graph, fixable);
    commitDocument((current) => ({ ...current, graph: fixed }));
    const names = [...new Set(fixable.flatMap((issue) => (issue.fix ? [titleFor(issue.fix.value)] : [])))];
    pushToast('info', `Using ${names.join(' and ')}`, 'Choose another model on the node at any time.');
    return fixed;
  };

  const { reviewing } = installs;
  // Looking again takes a moment, so this acts on the workflow and review as they are by then.
  useEffect(() => {
    afterRecheck.current = (installed, model, unasked) => {
      if (reviewing !== model) return;
      const here = isInstalled(guide, model, installed);
      const found = here ? []
        : foundModelFixes(graph, withSuggestedModels(engineCatalog, installed, guide, modelPreferences), model, guide);
      // A look nobody asked for leaves the review alone unless it turned something up.
      if (unasked && !here && !found.length) return;
      const changed = found.length ? applyFixes(found) : graph;
      if (runWhenInstalled) afterInstall.current(installed, changed);
      else if (found.length) installs.close();
      else beginInstall(model);
    };
  });
  /** Looks again while a download is under review, and uses a model that turns up instead. */
  const recheckForInstall = async (unasked = false) => {
    const known = reviewing !== null && isInstalled(guide, reviewing, installedOnTarget);
    const installed = await readInstalledModels();
    if (installed && reviewing && !(unasked && known)) afterRecheck.current(installed, reviewing, unasked);
  };
  useRecheckPlaces(unreadPlaces, () => recheckForInstall(true));

  const showIssue = (issue: ReadinessIssue) => {
    if (issue.fix) applyFixes([issue]);
    if (issue.model && canInstallModels && executor === homeTarget(runtime)) beginInstall(issue.model);
    if (issue.fix) return;
    if (issue.nodeId) {
      selectNodes([issue.nodeId]);
      setReveal({ ids: [issue.nodeId] });
    } else if (issue.inputName) {
      clearSelection();
      setSelectedInputName(issue.inputName);
      setReveal({ ids: [graphInputNodeId(issue.inputName)] });
    }
    setView('canvas');
  };

  const explainBlocker = (blocker: ReadinessIssue, options?: RunOptions) => {
    if (!graph.nodes.length) {
      setView('canvas');
      pushToast('info', 'Nothing to run yet', 'Say what you want to make, or add a node.');
      return;
    }
    // The App form already shows its own empty fields.
    if (!options?.keepView || blocker.nodeId) showIssue(blocker);
    pushToast('info', 'One thing before you can run', blocker.title, {
      label: 'Run anyway', run: () => void submitRun({ graph, inputs }, options),
    });
  };

  /** Stops a run that is certain to be rejected and points at what is missing. */
  const runGraph = async (options?: RunOptions) => {
    const [blocker] = runBlockers(issues);
    if (blocker) {
      explainBlocker(blocker, options);
      return;
    }
    const fixable = options?.executor ? [] : issues.filter((issue) => issue.fix);
    await runOrInstall({ graph: fixable.length ? applyFixes(fixable) : graph, inputs }, options);
  };

  const appRunning = Boolean(
    appRunId && canvas.run?.id === appRunId && runActive(canvas.run.state),
  );

  const showCanvasRun = () => {
    if (canvas.run) setSelectedRun(canvas.run);
    setView('runs');
  };
  const setup = useMemo(() => appSetup(graph, catalog), [catalog, graph]);

  // Say how a run ended when its result is not already on screen.
  const announced = useRef<{ id: string; state: string } | null>(null);
  useEffect(() => {
    const run = canvas.run;
    const previous = announced.current;
    announced.current = run ? { id: run.id, state: run.state } : null;
    if (!run || previous?.id !== run.id || !runActive(previous.state) || runActive(run.state)) return;
    if (view !== 'canvas' && view !== 'app') announceRun(run, graph.name, pushToast, setView);
  }, [canvas.run, graph.name, pushToast, view]);

  useEffect(() => {
    window.document.title = windowTitle(graph.name, canvas.run?.state);
  }, [canvas.run?.state, graph.name]);

  const appMissingModels = useMemo(
    () => (targetModels ? missingModels(graph, targetModels, guide) : []),
    [graph, guide, targetModels],
  );
  // Once a model arrives, install the next one this workflow needs or start the waiting run.
  useEffect(() => {
    afterInstall.current = (installed, changed = graph) => {
      if (!runWhenInstalled || !changed.nodes.length) return;
      const [next] = missingModels(changed, installed, guide);
      if (next) {
        beginInstall(next);
        return;
      }
      setRunWhenInstalled(false);
      installs.close();
      void submitRun({ graph: changed, inputs }, { keepView: view === 'app' });
    };
  });
  const appModelRoute = useMemo(
    () => findModelRoute(appMissingModels, installedByExecutor, executor, executors),
    [appMissingModels, executor, executors, installedByExecutor],
  );

  const runVariations = async (candidate: VariationCandidate, count: number) => {
    setVariationBusy(true);
    try {
      const values = variationValues(graph, inputs, candidate, count);
      const inputSets = buildVariationInputs(inputs, candidate.name, values);
      const started = await Promise.all(inputSets.map((set) => runtime.startRun(graph, set, executor)));
      setVariations(started.map((run, index) => ({ label: values[index]?.label ?? `#${index + 1}`, run })));
      setVariationField(candidate.name);
      setRuns((current) => [...started, ...current.filter((item) => !started.some((run) => run.id === item.id))]);
      pushToast('info', `Running ${started.length} variations`, `Varying ${candidate.label} on ${targetLabel(executor)}`);
    } catch (error) {
      showError('Variations failed', error);
    } finally {
      setVariationBusy(false);
    }
  };

  const clearVariations = () => {
    setVariations([]);
    setVariationField(null);
  };

  const runModelRace = async (nodeId: string, models: string[]) => {
    setVariationBusy(true);
    try {
      const variants = buildModelVariants(graph, nodeId, models);
      const started = await Promise.all(variants.map((variant) => runtime.startRun(variant.graph, inputs, executor)));
      setVariations(started.map((run, index) => ({ label: variants[index]?.model ?? `#${index + 1}`, run })));
      setVariationField('model');
      setRuns((current) => [...started, ...current.filter((item) => !started.some((run) => run.id === item.id))]);
      setView('app');
      pushToast('info', `Comparing ${started.length} models`, `on ${targetLabel(executor)}`);
    } catch (error) {
      showError('Model comparison failed', error);
    } finally {
      setVariationBusy(false);
    }
  };


  const variationWatchKey = variations
    .filter((variation) => ['starting', 'running', 'submitting', 'queued', 'assigned'].includes(variation.run.state))
    .map((variation) => variation.run.id)
    .join(',');

  useEffect(() => {
    if (!variationWatchKey) return undefined;
    const controller = new AbortController();
    for (const id of variationWatchKey.split(',')) {
      void runtime.watchRun(id, (run) => {
        setVariations((current) => current.map((variation) => (variation.run.id === run.id ? { ...variation, run } : variation)));
      }, controller.signal).catch(() => {
        // A failed variation stream leaves that tile in its last state; the run list still records it.
      });
    }
    return () => controller.abort();
  }, [runtime, variationWatchKey]);

  const inspectRun = async (id: string) => {
    try {
      setSelectedRun(await runtime.inspectRun(id));
    } catch (error) {
      showError('Run inspection failed', error);
    }
  };

  const cancelRun = async (id: string) => {
    try {
      setSelectedRun(await runtime.cancelRun(id));
      await refreshRuns();
    } catch (error) {
      showError('Cancellation failed', error);
    }
  };

  const fetchRun = async (id: string, allArtifacts: boolean, artifactNames: string[]) => {
    try {
      setSelectedRun(await runtime.fetchRun(id, allArtifacts, artifactNames));
      await refreshRuns();
      pushToast('success', 'Artifacts downloaded', allArtifacts ? 'All artifacts downloaded.' : 'Selected outputs downloaded.');
    } catch (error) {
      showError('Download failed', error);
    }
  };

  const resumeRun = async (id: string) => {
    try {
      const run = await runtime.resumeRun(id);
      if (canvas.runId === id) trackCanvasRun(run);
      setSelectedRun(run);
      setRuns((current) => [run, ...current.filter((item) => item.id !== run.id)]);
    } catch (error) {
      showError('Resume failed', error);
    }
  };

  const retryRun = async (id: string) => {
    try {
      const run = await runtime.retryRun(id);
      if (canvas.runId === id) trackCanvasRun(run);
      setSelectedRun(run);
      await refreshRuns();
    } catch (error) {
      showError('Retry failed', error);
    }
  };

  const applyJson = () => {
    try {
      if (jsonDocument === 'workflow') {
        setGraph(decodeWorkflowGraph(parseJsonValue(jsonText, 'workflow JSON')));
      } else {
        setInputs(decodeJsonObject(parseJsonValue(inputsText, 'inputs JSON')));
      }
      setJsonError(null);
      pushToast('success', 'JSON applied', jsonDocument === 'workflow' ? 'Workflow updated.' : 'Input values updated.');
      setView('canvas');
    } catch (error) {
      setJsonError(error instanceof Error ? error.message : String(error));
    }
  };

  const formatJson = () => {
    try {
      if (jsonDocument === 'workflow') setJsonText(JSON.stringify(parseJsonValue(jsonText, 'workflow JSON'), null, 2));
      else setInputsText(JSON.stringify(parseJsonValue(inputsText, 'inputs JSON'), null, 2));
      setJsonError(null);
    } catch (error) {
      setJsonError(error instanceof Error ? error.message : String(error));
    }
  };

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonDocument === 'workflow' ? jsonText : inputsText);
      pushToast('success', 'Copied', jsonDocument === 'workflow' ? 'Workflow JSON copied.' : 'Inputs JSON copied.');
    } catch (error) {
      showError('Copy failed', error);
    }
  };

  const downloadJson = () => {
    const text = jsonDocument === 'workflow' ? jsonText : inputsText;
    const suffix = jsonDocument === 'workflow' ? 'workflow' : 'inputs';
    saveBlob(new Blob([text], { type: 'application/json' }), `${projectSlug(graph.name)}.${suffix}.json`);
  };

  const switchMode = useCallback((next: StudioMode) => {
    setMode((current) => {
      if (current === next) return current;
      storeMode(next);
      setView((currentView) => coerceViewForMode(currentView, next));
      pushToast(
        'info',
        next === 'easy' ? 'Easy mode' : 'Pro mode',
        next === 'easy' ? 'The editor shows essential settings. Your workflow stays the same.' : 'The editor shows all workflow and execution settings.',
      );
      return next;
    });
  }, [pushToast]);

  const openPalette = useCallback((scope: PaletteScope = 'all', position: CanvasPosition | null = null) => {
    setPaletteScope(scope);
    palettePosition.current = position;
    setPaletteOpen(true);
  }, []);

  const finishWire = useCallback((wire: LooseWire, position: CanvasPosition) => {
    setLooseWire({ wire, at: position });
    openPalette('nodes', position);
  }, [openPalette]);

  const closePalette = useCallback(() => {
    setPaletteOpen(false);
    setLooseWire(null);
  }, []);

  const edgeCount = useMemo(
    () => graph.nodes.reduce(
      (count, node) => count + Object.values(node.arguments).filter(
        (value) => referencesIn(value).length > 0,
      ).length + (node.depends_on?.length ?? 0),
      Object.keys(graph.outputs).length,
    ),
    [graph.nodes, graph.outputs],
  );

  /** What a dropped wire can become: a workflow input or result, or a compatible node. */
  const wireGroups = (wire: LooseWire, at: CanvasPosition): PaletteGroup[] => {
    const field = wireField(graph, catalog, wire);
    const ends = wire.from === 'source'
      ? { id: 'result', title: 'Show as a result', subtitle: 'Declare it as something this workflow makes', icon: <ArrowRight size={14} />,
        run: () => { const next = exposeResult(document, wire.nodeId, wire.handle, at); commitDocument(next.document); selectOutput(next.name); } }
      : field ? { id: 'ask', title: 'Ask for it each run', subtitle: 'Create a workflow input that appears as a form field in App', icon: <AppWindow size={14} />,
        run: () => { const next = exposeArgument(document, wire.nodeId, field, at); commitDocument(next.document); selectInput(next.name); } } : null;
    return [
      ...(ends && !graphInputName(wire.nodeId) ? [{ title: 'Connect to', items: [ends] }] : []),
      { title: 'Add a connected node', items: wireSuggestions(graph, catalog, wire).map((suggestion) => ({
        id: `wire:${suggestion.entry.kind}:${suggestion.entry.provider?.id ?? ''}`,
        title: suggestion.entry.title,
        subtitle: `${wire.from === 'source' ? 'Into' : 'From'} ${suggestion.field.name}`,
        keywords: `${suggestion.entry.kind} ${suggestion.entry.category ?? ''}`,
        icon: <Plus size={14} />,
        run: () => {
          const next = connectSuggestion(document, wire, suggestion, at);
          commitDocument(next.document);
          showNodes([next.nodeId]);
        },
      })) },
    ];
  };

  const paletteGroups: PaletteGroup[] = (() => {
    if (looseWire) return wireGroups(looseWire.wire, looseWire.at);
    const nodeGroup: PaletteGroup = {
      title: 'Add node',
      items: catalog.map((entry) => ({
        id: `node:${entry.kind}:${entry.provider?.id ?? ''}`,
        title: entry.title,
        subtitle: mode === 'pro' ? entry.kind : entry.description,
        keywords: `${entry.kind} ${entry.category ?? ''} ${entry.description ?? ''}`,
        icon: <Plus size={14} />,
        run: () => addNode(entry, palettePosition.current ?? undefined),
      })),
    };
    if (paletteScope === 'nodes') return [nodeGroup];
    const actions: PaletteGroup = {
      title: 'Actions',
      items: [
        { id: 'run', title: 'Run workflow', subtitle: `on ${targetLabel(executor)}`, hint: shortcutLabel('mod+enter'), icon: <Play size={14} />, run: () => void runGraph() },
        ...(canAsk ? [{ id: 'ask', title: 'Ask for a change', subtitle: 'Say what you want in your own words', keywords: 'ai edit assistant', hint: shortcutLabel('mod+j'), icon: <Sparkles size={14} />, run: () => setAskOpen(true) }] : []),
        { id: 'app', title: 'Run as app', subtitle: 'Run the workflow with a form and view the results', icon: <AppWindow size={14} />, run: () => setView('app') },
        { id: 'validate', title: mode === 'easy' ? 'Check workflow' : 'Validate workflow', icon: <ClipboardCheck size={14} />, run: () => void checkGraph('validate') },
        ...(mode === 'pro' ? [
          { id: 'preflight', title: 'Preflight executor', subtitle: executor, icon: <CloudCog size={14} />, run: () => void checkGraph('preflight') },
          { id: 'program', title: 'Open program editor', icon: <Frame size={14} />, run: () => setView('program') },
          { id: 'prepare', title: 'Open Prepare', icon: <CloudCog size={14} />, run: () => setView('prepare') },
          { id: 'json', title: 'Open workflow JSON', icon: <FileJson2 size={14} />, run: () => setView('json') },
        ] : []),
        { id: 'save', title: 'Save workflow', hint: shortcutLabel('mod+s'), icon: <Save size={14} />, run: () => void saveProject() },
        { id: 'save-as', title: 'Save as a new workflow', keywords: 'duplicate copy', hint: shortcutLabel('shift+mod+s'), icon: <Copy size={14} />, run: () => void chooseSaveTarget(true) },
        { id: 'open', title: 'Open workflow', hint: shortcutLabel('mod+o'), icon: <FolderOpen size={14} />, run: () => void openProjects() },
        { id: 'import-project', title: 'Import project file', icon: <Upload size={14} />, run: () => projectFile.current?.click() },
        { id: 'export-project', title: 'Export project file', icon: <Download size={14} />, run: () => void exportProject() },
        { id: 'new', title: 'New workflow', icon: <Plus size={14} />, run: newWorkflow },
        { id: 'tidy', title: 'Tidy up the layout', keywords: 'auto arrange', icon: <LayoutGrid size={14} />, run: autoLayout },
        { id: 'note', title: 'Add a note', icon: <StickyNote size={14} />, run: addNote },
        { id: 'undo', title: 'Undo', hint: shortcutLabel('mod+z'), icon: <Undo2 size={14} />, run: undo },
        { id: 'redo', title: 'Redo', hint: shortcutLabel('shift+mod+z'), icon: <Redo2 size={14} />, run: redo },
        {
          id: 'mode',
          title: mode === 'easy' ? 'Switch to Pro mode' : 'Switch to Easy mode',
          subtitle: mode === 'easy' ? 'All settings, plus Program, Prepare, and JSON views' : 'Templates and essential controls',
          icon: mode === 'easy' ? <SlidersHorizontal size={14} /> : <Sparkles size={14} />,
          run: () => switchMode(mode === 'easy' ? 'pro' : 'easy'),
        },
        ...THEME_CHOICES.map(({ id, label }) => ({
          id: `theme-${id}`, title: `Appearance: ${label}`, keywords: 'theme color mode', icon: <SunMoon size={14} />, run: () => setThemeChoice(id),
        })),
        { id: 'help', title: 'Shortcuts and tips', keywords: 'help keyboard', hint: '?', icon: <Command size={14} />, run: () => setHelpOpen(true) },
      ],
    };
    const exampleGroup: PaletteGroup = {
      title: 'Examples',
      items: examples.map((item) => ({
        id: `example:${item.id}`, title: item.title, subtitle: item.makes, keywords: 'gallery remix example', icon: <Sparkles size={14} />, run: () => setExample(item),
      })),
    };
    const templateGroup: PaletteGroup = {
      title: 'Templates',
      items: templates.map((template) => ({
        id: `template:${template.id}`,
        title: template.title,
        subtitle: template.description,
        keywords: template.tags.join(' '),
        icon: <Workflow size={14} />,
        run: () => void loadTemplate(template.id),
      })),
    };
    return [actions, nodeGroup, ...(examples.length ? [exampleGroup] : []), ...(templates.length ? [templateGroup] : [])];
  })();

  const showView = (next: StudioView) => {
    setView(next);
    if (next === 'runs') void refreshRuns();
  };

  const keyActions: ShortcutActions = {
    palette: () => openPalette(),
    ask: () => { if (canAsk) setAskOpen((current) => !current); return canAsk; },
    save: () => { void saveProject(); },
    saveAs: () => { void chooseSaveTarget(true); },
    open: () => { void openProjects(); },
    run: () => { void runGraph(); },
    undo,
    redo,
    copy: copySelection,
    cut: cutSelection,
    paste: () => pasteClipboard(),
    duplicate: duplicateSelection,
    selectAll: () => selectNodes(graph.nodes.map((node) => node.id)),
    closePalette,
    closeHelp: () => setHelpOpen(false),
    toggleHelp: () => setHelpOpen((current) => !current),
    setView: showView,
  };
  // The listener is attached once and always sees the actions of the latest render.
  const latestKeys = useRef({ actions: keyActions, mode, view });
  useEffect(() => { latestKeys.current = { actions: keyActions, mode, view }; });
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (dialogOpen()) return;
      const { actions, mode: currentMode, view: currentView } = latestKeys.current;
      if (!handleCommandShortcut(event, currentView, actions)) handleViewShortcut(event, currentMode, actions);
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  const openCanvasMenu = useCallback((request: CanvasMenuRequest) => {
    const { elementId } = request;
    if (elementId && isWorkflowNodeId(elementId)) {
      setSelectedNodeIds((current) => (current.includes(elementId) ? current : [elementId]));
    }
    setCanvasMenu(request);
  }, []);

  const askPresetName = () => {
    setPresetName(selectedNodeIds.length === 1 ? selectedNodeIds[0] : 'Saved group');
    presetDialog.current?.showModal();
  };

  const canvasContextMenu = canvasMenu ? (
    <CanvasMenu
      target={menuTarget(canvasMenu)}
      x={canvasMenu.x}
      y={canvasMenu.y}
      selectedCount={selectedNodeIds.length}
      canPaste={clipboard !== null}
      empty={!graph.nodes.length}
      onClose={() => setCanvasMenu(null)}
      commands={{
        addNode: () => openPalette('nodes', canvasMenu.position),
        addNote,
        copy: () => { copySelection(); },
        cut: () => { cutSelection(); },
        paste: () => { pasteClipboard(canvasMenu.position); },
        duplicate: () => { duplicateSelection(); },
        selectAll: () => selectNodes(graph.nodes.map((node) => node.id)),
        tidy: autoLayout,
        group: groupSelection,
        savePreset: askPresetName,
        remove: () => {
          const id = canvasMenu.elementId;
          if (id) deleteCanvasElements(isWorkflowNodeId(id) ? { ...elementRequest(id), nodeIds: selectedNodeIds } : elementRequest(id));
        },
      }}
    />
  ) : null;

  const library = (
    <Library
      catalog={catalog}
      loading={health === 'connecting'}
      graph={graph}
      templates={templates}
      presets={presets}
      workflowToolsAvailable={workflowToolsAvailable}
      mode={mode}
      collapsed={leftCollapsed}
      onCollapsedChange={setLeftCollapsed}
      onAddNode={addNode}
      onAddInput={addInput}
      onSelectInput={selectInput}
      onLoadTemplate={(templateId) => void loadTemplate(templateId)}
      onImportComfy={() => comfyFile.current?.click()}
      onPublishTemplate={openPublishTemplate}
      onAddPreset={(preset) => addPreset(preset)}
      onRemovePreset={removePreset}
    />
  );

  const inspector = (
    <Inspector
      graph={graph}
      inputs={inputs}
      sidecar={sidecar}
      catalog={catalog}
      availableModels={installedOnTarget}
      selectedNodeId={selectedNodeId}
      selectedNodeIds={selectedNodeIds}
      selectedInputName={selectedInputName}
      selectedOutputName={selectedOutputName}
      selectedEditorItemId={selectedEditorItemId}
      mode={mode}
      collapsed={rightCollapsed}
      onCollapsedChange={setRightCollapsed}
      onGraphChange={setGraph}
      onInputsChange={setInputs}
      onUpdateNode={updateNode}
      onPromoteArgument={promoteArgument}
      onInlineMaterial={inlineMaterial}
      onRenameNode={renameSelectedNode}
      onDeleteNode={removeNode}
      onRenameInput={renameInput}
      onDeleteInput={deleteInput}
      onAddOutput={exposeOutput}
      onRenameOutput={renameOutput}
      onDeleteOutput={removeOutput}
      onSidecarChange={setSidecar}
      onSelectNodes={selectNodes}
      onDeleteEditorItem={(id) => removeEditorItems([id])}
      selectionActions={{
        duplicate: () => { duplicateSelection(); },
        group: groupSelection,
        savePreset: askPresetName,
        remove: () => removeNodes(selectedNodeIds),
      }}
    />
  );

  return (
    <ModelGuideContext value={guide}>
    <div className={workspaceShellClass(mode, view, leftCollapsed, rightCollapsed, focusCanvas,
      selectedNodeIds.length, selectedInputName, selectedOutputName, selectedEditorItemId)}>
      <Topbar
        {...{ mode, health, busy, dirty, canUndo, canRedo, executor, executors, onOpenSettings, onSignOut }}
        name={graph.name}
        location={projectPath}
        empty={!graph.nodes.length}
        runElsewhere={view === 'app'}
        onRename={(name) => setGraph({ ...graph, name })}
        onNew={newWorkflow}
        onOpen={() => void openProjects()}
        onSave={() => void saveProject()}
        onSaveAs={() => void chooseSaveTarget(true)}
        onImport={() => projectFile.current?.click()}
        onExport={() => void exportProject()}
        onUndo={undo}
        onRedo={redo}
        onCheck={() => void checkGraph('validate')}
        onPreflight={() => void checkGraph('preflight')}
        onExecutor={setExecutor}
        onRun={() => void runGraph()}
        onMode={switchMode}
        onReconnect={() => void loadEnvironment()}
      />

      {library}

      {(() => (
      <main className="workspace">
        <Viewbar {...{ view, mode, askOpen, canAsk }} boardCount={sidecar.board?.length ?? 0} onView={showView}
          onSearch={() => openPalette()} onAsk={() => setAskOpen((current) => !current)} />
        {(() => (
        view === 'app' ? (
          <AppView
            graph={graph}
            catalog={catalog}
            inputs={inputs}
            sidecar={sidecar}
            run={canvas.run}
            current={canvas.matches}
            starting={busy === 'Submitting'}
            running={appRunning || busy === 'Submitting'}
            setup={setup}
            onSetup={() => commitDocument((current) => applyAppSetup(current, setup))}
            onCancelRun={() => void canvas.cancel()}
            onRunDetails={showCanvasRun}
            variations={variations}
            variationField={variationField}
            variationBusy={variationBusy}
            missingModels={appMissingModels}
            modelRoute={appModelRoute}
            onInputsChange={setInputs}
            onSidecarChange={setSidecar}
            onRun={() => void runGraph({ keepView: true })}
            onRunVariations={(candidate, count) => void runVariations(candidate, count)}
            onClearVariations={clearVariations}
            onShare={() => void openShareDialog()}
            onEditGraph={() => setView('canvas')}
            onRunOnExecutor={(execId) => void runGraph({ keepView: true, executor: execId })}
            canInstallModels={canInstallModels}
            onInstallModel={beginInstall}
            artifactBlob={loadCanvasArtifact}
            inputAssetBlob={loadInputAsset}
          />
        ) : view === 'board' ? (
          <BoardView items={boardItems} artifactBlob={loadCanvasArtifact}
            onRemove={(id) => setSidecar(removeBoardOutput(sidecar, id))}
            onUse={(item) => void applyBoardOutput(item)} />
        ) : view === 'canvas' ? ((() => (
          <div className="canvas-view">
            <CanvasRunBar run={canvas.run} previous={!canvas.matches} error={canvas.streamError}
              onCancel={canvas.cancel} onReconnect={canvas.reconnect}
              onDetails={showCanvasRun} />
            <div className="canvas-context">
              {!graph.nodes.length ? <span /> : <ReadinessChip issues={catalog.length ? issues : null} health={health} onSelect={showIssue} />}
              <div className="canvas-context-actions">
                <CanvasFocusToggle mode={mode} focusCanvas={focusCanvas} onToggle={() => setFocusCanvas((current) => !current)} />
                <button className="canvas-add" onClick={() => openPalette('nodes')}><Plus size={14} /> Add node</button>
              </div>
            </div>
            {mode === 'pro' ? (
              <div className="canvas-toolstrip" role="toolbar" aria-label="Canvas layout">
                <button className="icon-button small" disabled={!graph.nodes.length} onClick={() => selectNodes(graph.nodes.map((node) => node.id))} title="Select all nodes" aria-label="Select all nodes"><ListChecks size={14} /></button>
                <span className="toolbar-divider" />
                <button className="icon-button small" disabled={selectedNodeIds.length < 2} onClick={() => alignSelection('horizontal')} title="Align horizontally" aria-label="Align horizontally"><AlignHorizontalJustifyCenter size={14} /></button>
                <button className="icon-button small" disabled={selectedNodeIds.length < 2} onClick={() => alignSelection('vertical')} title="Align vertically" aria-label="Align vertically"><AlignVerticalJustifyCenter size={14} /></button>
                <button className="icon-button small" disabled={!selectedNodeIds.length} onClick={layoutSelection} title="Arrange selection" aria-label="Arrange selection"><LayoutGrid size={14} /></button>
                <span className="toolbar-divider" />
                <button className="icon-button small" disabled={!selectedNodeIds.length} onClick={groupSelection} title="Group selection" aria-label="Group selection"><Frame size={14} /></button>
                <button className="icon-button small" onClick={addNote} title="Add note" aria-label="Add note"><StickyNote size={14} /></button>
                <button className="icon-button small" disabled={!selectedNodeIds.length} onClick={saveSelection} title="Save selection" aria-label="Save selection"><BookmarkPlus size={14} /></button>
                <button className="command-button small" disabled={!selectedNodeIds.length} onClick={askPresetName} title="Save selected nodes as a reusable preset">Save preset</button>
                <span className="toolbar-divider" />
                <button className="icon-button small" disabled={!graph.nodes.length} onClick={autoLayout} title="Auto layout" aria-label="Auto layout"><Workflow size={14} /></button>
              </div>
            ) : null}
            <GraphCanvas
              key={documentRevision}
              graph={graph}
              inputs={inputs}
              sidecar={sidecar}
              catalog={catalog}
              selectedNodeIds={selectedNodeIds}
              selectedInputName={selectedInputName}
              selectedOutputName={selectedOutputName}
              selectedEditorItemId={selectedEditorItemId}
              previews={canvas.previews}
              execution={canvas.execution}
              pinnedPreviews={canvas.pins}
              onPinPreview={canvas.pin}
              onUnpinPreview={canvas.unpin}
              onSaveOutput={saveOutput}
              onUseOutput={useOutput}
              mode={mode}
              artifactBlob={loadCanvasArtifact}
              inputAssetBlob={loadInputAsset}
              availableModels={installedOnTarget}
              onRaceModels={(nodeId, models) => void runModelRace(nodeId, models)}
              canInstallModels={canInstallModels}
              onInstallModel={beginInstall}
              onGraphChange={setGraph}
              onSidecarChange={setSidecar}
              onSelectNodes={selectNodes}
              onSelectInput={selectInput}
              onSelectOutput={selectOutput}
              onSelectEditorItem={selectEditorItem}
              onDeleteElements={deleteCanvasElements}
              onMoveElements={moveCanvasElements}
              onNudgeElements={nudgeCanvasElements}
              onWireDrop={finishWire}
              onContextMenu={openCanvasMenu}
              reveal={reveal}
              onRevealed={clearReveal}
              onViewportChange={setViewport}
              onDropNode={(entry, position) => addNode(entry, position)}
              onDropPreset={(id, position) => { const preset = presets.find((item) => item.id === id); if (preset) addPreset(preset, position); }}
              onDropFiles={(paths, position) => void importDroppedFiles(paths, position)}
              onUnsupportedFileDrop={() => {
                if (!isNativeDesktop()) {
                  pushToast('info', 'Use the desktop app to drop files', 'To add files, use the desktop app.');
                }
              }}
              onQuickAdd={(position) => openPalette('nodes', position)}
            />
            {canvasContextMenu}
            {!graph.nodes.length ? (
              <StartScreen
                {...{ catalog, health, projects, templates, guide }}
                installed={targetModels}
                unreadPlaces={executor === 'local' ? unreadPlaces : NO_PLACES}
                onCheckModels={refreshInstalledModels}
                preferences={modelPreferences}
                onPreferModel={preferModel}
                busy={Boolean(busy)}
                canDropFiles={isNativeDesktop()}
                examples={examples}
                onExample={setExample}
                onStart={startWorkflow}
                onAddNode={() => openPalette('nodes')}
                onOpen={() => void openProjects()}
                onOpenProject={openProject}
                onLoadTemplate={(id) => void loadTemplate(id)}
                onReconnect={() => void loadEnvironment()}
              />
            ) : null}
          </div>
        ))()
        ) : view === 'program' ? (
          <ProgramView
            program={program}
            graph={graph}
            catalog={catalog}
            selectedNodeIds={selectedNodeIds}
            busy={Boolean(busy)}
            onChange={(next) => commitDocument((current) => ({ ...current, program: next }))}
            onCompile={() => void compileProgram()}
            onError={showError}
          />
        ) : view === 'json' ? ((() => (
          <div className="json-view">
            <div className="editor-heading">
              <div className="json-tabs" role="tablist">
                <button role="tab" aria-selected={jsonDocument === 'workflow'} className={jsonDocument === 'workflow' ? 'active' : ''} onClick={() => { setJsonDocument('workflow'); setJsonError(null); }}>Workflow</button>
                <button role="tab" aria-selected={jsonDocument === 'inputs'} className={jsonDocument === 'inputs' ? 'active' : ''} onClick={() => { setJsonDocument('inputs'); setJsonError(null); }}>Inputs</button>
              </div>
              <div className="editor-actions">
                <button className="command-button subtle" onClick={formatJson}>Format</button>
                <button className="command-button subtle" onClick={() => void copyJson()}>Copy</button>
                <button className="command-button subtle" onClick={downloadJson}>Download</button>
                <button className="command-button" onClick={applyJson}>Apply</button>
              </div>
            </div>
            <textarea
              value={jsonDocument === 'workflow' ? jsonText : inputsText}
              onChange={(event) => (jsonDocument === 'workflow' ? setJsonText(event.target.value) : setInputsText(event.target.value))}
              spellCheck={false}
            />
            {jsonError ? <div className="json-error">{jsonError}</div> : null}
          </div>
        ))()
        ) : view === 'prepare' ? (
          <PrepareView
            executor={executor}
            executors={executors}
            document={preflightDocument}
            comparisons={preflightComparisons}
            busy={Boolean(busy)}
            onCompare={() => void comparePreflight()}
          />
        ) : view === 'runs' ? (
          <RunsView
            runs={runs}
            selected={selectedRun}
            onSelect={(id) => void inspectRun(id)}
            onRefresh={() => void refreshRuns()}
            onCancel={(id) => void cancelRun(id)}
            onFetch={(id, allArtifacts, artifactNames) => void fetchRun(id, allArtifacts, artifactNames)}
            onRetry={(id) => void retryRun(id)}
            onResume={(id) => void resumeRun(id)}
            artifactBlob={loadCanvasArtifact}
          />
        ) : view === 'catalog' ? (
          <div className="mobile-library-view">{library}</div>
        ) : (
          <div className="mobile-inspector-view">{inspector}</div>
        )
        ))()}
        {askOpen && canAsk ? <AskPanel
          ask={ask}
          ideas={askIdeas(graph, catalog)}
          runActive={executor === 'local' && runActive(canvas.run?.state ?? '')}
          canInstall={canInstallModels}
          onInstall={beginInstall}
          onChooseModel={(model) => preferModel(ASK_PREFERENCE, model)}
          onUndo={undo}
          onRun={() => void runGraph({ keepView: true })}
          onClose={() => setAskOpen(false)}
        /> : null}
      </main>
      ))()}

      {inspector}

      <DiagnosticsDrawer
        diagnostics={diagnostics}
        title={diagnosticTitle}
        open={drawerOpen}
        mode={mode}
        nodeCount={graph.nodes.length}
        edgeCount={edgeCount}
        executor={executor}
        onToggle={() => setDrawerOpen((value) => !value)}
        onSelectNode={(id) => { selectNode(id); setView('canvas'); }}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <CommandPalette
        open={paletteOpen}
        placeholder={looseWire ? 'Connect to…' : paletteScope === 'nodes' ? 'Search nodes' : 'Search actions, nodes, and templates'}
        groups={paletteGroups}
        onClose={closePalette}
      />
      <HelpOverlay open={helpOpen} mode={mode} onClose={() => setHelpOpen(false)} />
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      {(() => (<>
      <dialog ref={shareDialog} className="app-sharing-dialog">
        <div className="dialog-body wide">
          <div className="dialog-heading"><strong>Share Run as App</strong><button className="icon-button small" onClick={() => shareDialog.current?.close()} aria-label="Close app sharing"><X size={15} /></button></div>
          <p>Each published version is an immutable snapshot of the graph, its inputs, and App settings. The link exposes those values. Viewers sign in and run on their own paired executor.</p>
          {!projectPath ? <p>Save this workflow before publishing an app version.</p> : null}
          <div className="dialog-actions"><button className="command-button" onClick={() => shareDialog.current?.close()}>Close</button>
            <button className="command-button primary" disabled={!projectPath || shareBusy || !Object.keys(graph.outputs).length} onClick={() => void publishAppVersion()}>Publish new version</button></div>
          <div className="app-version-list">{appVersions.map((version) => <div className="app-version" key={version.token}>
            <div><strong>{version.title}</strong><small>{new Date(version.created_at).toLocaleString()}</small></div>
            <a href={version.url} target="_blank" rel="noreferrer">Open link</a>
            <button className="command-button" onClick={() => void navigator.clipboard.writeText(new URL(version.url, window.location.origin).href)}>Copy link</button>
            <button className="command-button" disabled={shareBusy} onClick={() => void revokeAppVersion(version.token)}>Revoke</button>
          </div>)}</div>
        </div>
      </dialog>
      <dialog ref={presetDialog}>
        <form method="dialog" className="dialog-body" onSubmit={(event) => { event.preventDefault(); saveReusablePreset(); }}>
          <div className="dialog-heading"><strong>Save reusable preset</strong><button className="icon-button small" type="button" onClick={() => presetDialog.current?.close()} aria-label="Close preset dialog"><X size={15} /></button></div>
          <label className="field">Name<input value={presetName} onChange={(event) => setPresetName(event.target.value)} maxLength={80} required /></label>
          <p>Selected nodes and their internal connections can be reused in another workflow.</p>
          <div className="dialog-actions"><button className="command-button" type="button" onClick={() => presetDialog.current?.close()}>Cancel</button><button className="command-button primary" type="submit">Save preset</button></div>
        </form>
      </dialog>
      <input
        className="visually-hidden"
        ref={projectFile}
        type="file"
        aria-label="Import project file"
        accept="application/json,.meregraph.json,.json"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) guard(() => void importProject(file));
          event.target.value = '';
        }}
      />
      <input
        className="visually-hidden"
        ref={comfyFile}
        type="file"
        aria-label="Import ComfyUI workflow"
        accept="application/json,.json"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void chooseComfyWorkflow(file);
          event.target.value = '';
        }}
      />
      <dialog ref={templateDialog} className="wide-dialog">
        <div className="dialog-body wide">
          <div className="dialog-heading"><strong>{templateDraft?.graph.name ?? 'Workflow template'}</strong><button className="icon-button small" onClick={() => templateDialog.current?.close()} title="Close template dialog" aria-label="Close template dialog"><X size={15} /></button></div>
          {templateDraft ? <TemplateForm
            graph={templateDraft.graph}
            values={templateDraft.inputs}
            onChange={(values) => setTemplateDraft({ ...templateDraft, inputs: values })}
          /> : null}
          <div className="dialog-actions"><button className="command-button" onClick={() => templateDialog.current?.close()}>Cancel</button><button className="command-button primary" onClick={applyTemplate}>Create workflow</button></div>
        </div>
      </dialog>
      <dialog ref={publishDialog} className="wide-dialog">
        <div className="dialog-body wide">
          <div className="dialog-heading"><strong>Publish workflow template</strong><button className="icon-button small" onClick={() => publishDialog.current?.close()} title="Close publish dialog" aria-label="Close publish dialog"><X size={15} /></button></div>
          <label className="field"><span>Template ID</span><input value={publishDraft.template_id} onChange={(event) => setPublishDraft({ ...publishDraft, template_id: event.target.value })} /></label>
          <label className="field"><span>Title</span><input value={publishDraft.title} onChange={(event) => setPublishDraft({ ...publishDraft, title: event.target.value })} /></label>
          <label className="field"><span>Description</span><textarea rows={4} value={publishDraft.description} onChange={(event) => setPublishDraft({ ...publishDraft, description: event.target.value })} /></label>
          <label className="field"><span>Tags</span><input value={publishDraft.tags} onChange={(event) => setPublishDraft({ ...publishDraft, tags: event.target.value })} /></label>
          <div className="dialog-actions"><button className="command-button" onClick={() => publishDialog.current?.close()}>Cancel</button><button className="command-button primary" onClick={() => void publishTemplate()}>Publish</button></div>
        </div>
      </dialog>
      <dialog ref={comfyDialog} className="wide-dialog">
        <div className="dialog-body wide">
          <div className="dialog-heading"><strong>Import ComfyUI workflow</strong><button className="icon-button small" onClick={() => comfyDialog.current?.close()} title="Close import dialog" aria-label="Close import dialog"><X size={15} /></button></div>
          <label className="field"><span>Managed model ID</span><input value={comfyModel} onChange={(event) => setComfyModel(event.target.value)} /></label>
          <pre className="import-report">{JSON.stringify(comfyReport, null, 2)}</pre>
          <div className="dialog-actions"><button className="command-button" onClick={() => comfyDialog.current?.close()}>Cancel</button><button className="command-button primary" onClick={() => guard(() => void importComfy())}>Import</button></div>
        </div>
      </dialog>
      {example ? <ExampleDialog {...{ example, catalog, guide }} installed={targetModels} preferences={modelPreferences}
        onPreferModel={preferModel} onRemix={() => remixExample(example)} onClose={() => setExample(null)} /> : null}
      <InstallSheet
        {...{ installs, guide, unreadPlaces }}
        onCheckModels={() => recheckForInstall()}
        runsNext={runWhenInstalled}
        scope={runtime.executionScope}
        onClose={closeInstall}
      />
      </>))()}

      <FileDialogs
        name={graph.name}
        currentPath={projectPath}
        projects={projects}
        saveRequest={saveRequest}
        openListShown={openListShown}
        unsavedPending={unsaved.pending}
        onSave={({ name, path }, then) => {
          setSaveRequest(null);
          void writeProject(path, name).then((saved) => { if (saved) then?.(); });
        }}
        onCloseSave={() => setSaveRequest(null)}
        onOpen={openProject}
        onImport={() => { setOpenListShown(false); projectFile.current?.click(); }}
        onCloseOpen={() => setOpenListShown(false)}
        onSaveUnsaved={() => void saveBeforeReplacing()}
        onDiscardUnsaved={unsaved.proceed}
        onKeepUnsaved={unsaved.cancel}
      />
    </div>
    </ModelGuideContext>
  );
}

type DesktopRuntime = StudioRuntime & SetupRuntime & Pick<NativeRuntime, 'status' | 'configure'>;

/** First-run setup, then the editor, with Settings opening over it. */
export function DesktopApp({ runtime }: { runtime: DesktopRuntime }): ReactElement {
  const [status, setStatus] = useState<DesktopStatus | null>(null);
  // The editor stays mounted behind Settings, so the workflow, its undo history, and
  // its runs stay put. `visits` counts the times Settings has closed over it.
  const [editor, setEditor] = useState<{ folder: string; visits: number } | null>(null);
  const [settings, setSettings] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showEditor = useCallback((next: DesktopStatus) => {
    if (!next.onboarding_complete || !next.mere_run.available) return;
    setError(null);
    setSettings(false);
    setEditor((current) => ({ folder: next.workspace, visits: current ? current.visits + 1 : 0 }));
  }, []);

  useEffect(() => {
    void runtime.status()
      .then((found) => { setStatus(found); showEditor(found); })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
  }, [runtime, showEditor]);

  const saveConfiguration = async (configuration: DesktopConfiguration) => {
    setSaving(true);
    setError(null);
    try {
      const next = await runtime.configure(configuration);
      setStatus(next);
      showEditor(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };

  if (!status) {
    return <main className="desktop-setup"><div className="setup-loading"><span /><strong>{error ?? 'Starting Graph Studio'}</strong></div></main>;
  }
  return <>
    {editor ? (
      <ReactFlowProvider key={editor.folder}>
        <Workspace runtime={runtime} settingsVisits={editor.visits} onOpenSettings={() => setSettings(true)} />
      </ReactFlowProvider>
    ) : null}
    {settings || !editor ? (
      <DesktopSetup
        status={status}
        tools={<DesktopTools runtime={runtime} status={status} onStatus={(next) => {
          setStatus(next);
          if (!editor) showEditor(next);
        }} />}
        settings={settings || status.onboarding_complete}
        overlay={editor !== null}
        saving={saving}
        error={error}
        onSave={(configuration) => void saveConfiguration(configuration)}
        onCancel={editor && status.mere_run.available ? () => showEditor(status) : undefined}
      />
    ) : null}
  </>;
}

function NativeApp() {
  const runtime = useMemo(() => new NativeRuntime(), []);
  return <DesktopApp runtime={runtime} />;
}

function CloudApp() {
  const runtime = useMemo(() => new CloudRuntime(), []);
  const [session, setSession] = useState<'loading' | 'ready' | 'guest'>('loading');
  const inStudio = window.location.pathname === '/app' || window.location.pathname.startsWith('/app/');

  useEffect(() => {
    if (!inStudio) return;
    void fetch('/auth/session')
      .then((response) => setSession(response.ok ? 'ready' : 'guest'))
      .catch(() => setSession('guest'));
  }, [inStudio]);

  if (!inStudio) return <CloudLanding />;
  if (session === 'loading') return <main className="cloud-gate"><span /><strong>Checking your sign-in session</strong></main>;
  if (session === 'guest') {
    return <main className="cloud-gate"><div><img src={appIcon} width={72} height={72} alt="" /><h1>Graph Studio</h1><p>Sign in with Mere World to open your projects and run workflows on connected machines.</p><a className="cloud-button large" href={`/auth/start?return_to=${encodeURIComponent(window.location.pathname + window.location.search)}`}>Sign in <ArrowRight size={17} /></a></div></main>;
  }
  return <ReactFlowProvider><Workspace runtime={runtime} onSignOut={() => window.location.assign('/auth/logout')} /></ReactFlowProvider>;
}

function DesktopDevelopmentGate() {
  return (
    <main className="cloud-gate">
      <div>
        <Workflow size={24} />
        <h1>Desktop Graph Studio</h1>
        <p>To open this development build, run <code>pnpm desktop:dev</code>. The desktop app runs local workflows without a Mere World account.</p>
      </div>
    </main>
  );
}

export default function App(): ReactElement {
  if (__MERE_GRAPH_STUDIO_CLOUD__) return <CloudApp />;
  return isNativeDesktop() ? <NativeApp /> : <DesktopDevelopmentGate />;
}
