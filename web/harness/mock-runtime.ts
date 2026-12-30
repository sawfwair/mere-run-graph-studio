import { nodeFixtureRun } from './node-fixture';
import { CHOICE_CATALOG, CHOICE_PROJECT } from './choice-fixture';
import { ENGINE_CAPABILITIES, ENGINE_NODES, INSTALLED_MODELS } from './engine-data';
import { projectStore } from './project-store';
import type { StudioRuntime } from '../src/runtime';
import type { CatalogEntry, CommandDocument, ModelPull, StudioDocument } from '../src/types';

// A canned StudioRuntime for the visual harness: enough real-looking data to
// render every editor surface, no network / Tauri / relay. Extend as needed
// when a surface you want to screenshot calls a method that currently throws.

const ok = <T>(result: T | null, error = ''): CommandDocument<T> => ({ exit_code: error ? 1 : 0, result, stdout: '', stderr: error });
const idle = (): ModelPull => ({ model: '', state: 'installed', percent: 100, received_bytes: null, total_bytes: null, detail: '', install_path: null, stderr: '', updated_at: '' });

const LOCKED_DRIVES = [
  { path: '/Volumes/Studio Drive/models/image', problem: 'denied' },
  { path: '/Volumes/Studio Drive/models/video', problem: 'denied' },
  { path: '/Volumes/Archive/models', problem: 'denied' },
];
// Drives behind a macOS message nobody has answered yet.
const ASKING_DRIVES = LOCKED_DRIVES.map(({ path }) => ({ path, problem: 'unresponsive' }));

// One node from a plugin, so provider badges and picture-only inputs are covered.
const PLUGIN_NODES: CatalogEntry[] = [
  { kind: 'image.upscale', title: 'Upscale image', category: 'image', provider: { id: 'mere-image-compose' }, inputs: [{ name: 'image', type: 'asset', required: true }], outputs: [{ name: 'image', type: 'asset' }] },
];
export const HARNESS_CATALOG: CatalogEntry[] = [...ENGINE_NODES, ...PLUGIN_NODES];

/** What `mere.run model list` reports: every known model, and the places it could not read. */
function modelInventory(installed: readonly string[], unread: { path: string; problem: string }[]) {
  const missing = INSTALLED_MODELS.filter((id) => !installed.includes(id));
  return { inventory: {
    rows: [
      ...installed.map((id) => ({ id, status: 'installed', runtimeAvailable: true })),
      ...missing.map((id) => ({ id, status: 'missing', runtimeAvailable: false })),
    ],
    complete: unread.length === 0, locationIssues: unread,
  } };
}

export function createMockRuntime(example = false, templates = false, controls = false, local = false, noModels = false, lockedDrives: 'denied' | 'asking' | null = null): StudioRuntime {
  let drivesLocked = lockedDrives !== null;
  let looks = 0;
  // The macOS message stays unanswered until the check says so, however slow the computer is.
  if (lockedDrives === 'asking') window.addEventListener('harness:drives-answered', () => { drivesLocked = false; }, { once: true });
  const mock: StudioRuntime = {
    executionScope: local ? 'local' as const : 'cloud' as const,
    catalog: async () => ok({ nodes: [...HARNESS_CATALOG, ...(controls ? CHOICE_CATALOG.filter((entry) => !HARNESS_CATALOG.some((known) => known.kind === entry.kind)) : [])] }),
    executors: async () => ok({ executors: local ? [] : [{ reference: 'relay:fleet', kind: 'relay', name: 'fleet', installed_model_ids: INSTALLED_MODELS }] }),
    // Access is granted by the second look, as if someone had just changed it in System Settings.
    models: async () => {
      looks += 1;
      if (lockedDrives && looks > 1) await new Promise((resolve) => { setTimeout(resolve, 400); }); // drives take a moment
      const unread = !drivesLocked ? [] : lockedDrives === 'asking' ? ASKING_DRIVES : LOCKED_DRIVES;
      const document = ok(modelInventory(noModels || drivesLocked ? [] : INSTALLED_MODELS, unread));
      if (lockedDrives === 'denied') drivesLocked = false;
      return document;
    },
    modelCapabilities: async () => ok(ENGINE_CAPABILITIES),
    ...(local ? { ask: answerAsk, cancelAsk: async () => undefined } : {}),
    probeExecutor: async () => ok({ installed_model_ids: INSTALLED_MODELS }),
    templates: async () => ({ available: templates, document: ok({ templates: templates ? [
      { id: 'product-hero', title: 'Product hero', description: 'Create a product image and video.', tags: ['image', 'video'] },
    ] : [] }) }),
    ...projectStore(HARNESS_PROJECT),
    listRuns: async () => ({ runs: example ? [await nodeFixtureRun()] : [] }),
    inspectRun: async () => { if (example) return nodeFixtureRun(); throw new Error('harness: no runs'); },
    watchRun: async () => {},
    canInstallModels: () => true,
    // The shape mere.run 1.0 returns for a model with terms: blocked until they are accepted.
    modelPreflight: async (model) => ok({ status: 'blocked', summary: '0 model(s) selected for download, 1 blocker(s), 0 warning(s).',
      diagnostics: [{ id: 'model_usage_terms_unacknowledged', severity: 'blocker', title: 'Third-party model terms require acceptance', message: 'Pass --accept-model-license.' }],
      result: {
        estimated_download_bytes: 0, model_store: { available_bytes: 41_000_000_000 },
        models: [{ id: model, supported: true, installed: false, status: 'blocked_usage_terms', estimated_download_bytes: 0,
          usage_terms: [{ component: 'model', license: 'CC BY-NC 4.0', license_url: 'https://github.com/SonyResearch/Woosh/blob/v1.0.0/LICENSE', summary: 'Woosh model weights are licensed CC BY-NC 4.0 for non-commercial use.' }] }],
      } }),
    startModelPull: async () => idle(),
    inspectModelPull: async () => idle(),
    watchModelPull: async () => {},
    artifactBlob: async () => new Blob([]),
    inputAssetBlob: async () => new Blob([]),
    importAssets: async () => ({ assets: [] }),
    importRunArtifact: async () => ({ name: 'output.png', path: 'assets/harness/output.png', content_type: 'image/png', size_bytes: 100 }),
    exportProject: async (project) => ({ contract_version: 'mere.run/graph-studio-project.v1', ...project }),
    check: async () => ok({ valid: true }),
    comparePreflight: async () => ({ comparisons: [] }),
    compileProgram: async () => { throw new Error('harness: compile unsupported'); },
    startRun: async () => { throw new Error('harness: run unsupported'); },
    cancelRun: async () => { throw new Error('harness: run unsupported'); },
    fetchRun: async () => { throw new Error('harness: run unsupported'); },
    retryRun: async () => { throw new Error('harness: run unsupported'); },
    resumeRun: async () => { throw new Error('harness: run unsupported'); },
    loadTemplate: async () => {
      if (!templates) throw new Error('harness: templates unsupported');
      if (controls) return { ...CHOICE_PROJECT, document: ok(null) };
      return {
        graph: { ...HARNESS_PROJECT.graph, name: 'Product hero', inputs: {
          product: { type: 'string' as const, required: true, default: 'Ceramic lamp' },
          description: { type: 'string' as const, required: true, default: 'Product photograph on a pale green set' },
        } },
        inputs: { product: 'Ceramic lamp', description: 'Product photograph on a pale green set' },
        sidecar: HARNESS_PROJECT.sidecar,
        document: ok(null),
      };
    },
    publishTemplate: async () => { throw new Error('harness: templates unsupported'); },
    inspectComfy: async () => ok(null, 'harness: comfy unsupported'),
    importComfy: async () => { throw new Error('harness: comfy unsupported'); },
  };
  return mock;
}

export const HARNESS_PROJECT: StudioDocument = {
  graph: {
    schema_version: 1,
    kind: 'mere.run/workflow-graph',
    name: 'Product hero shots',
    inputs: {},
    nodes: [
      { id: 'render', kind: 'image.generate', arguments: { prompt: 'a red sports car', seed: 7 } },
      { id: 'clip', kind: 'video.generate', arguments: { prompt: 'orbit the car', image: { $ref: 'nodes.render.outputs.image' } } },
    ],
    outputs: {},
  },
  inputs: {},
  sidecar: {
    schema_version: 1,
    kind: 'mere.run/workflow-editor',
    viewport: { x: 120, y: 80, zoom: 0.85 },
    nodes: { render: { x: 120, y: 120 }, clip: { x: 520, y: 260 } },
  },
};

/** A real reply from a local model to this request, plus one that never comes, for the waiting state. */
async function answerAsk({ prompt }: { prompt: string }): Promise<{ cancelled: boolean; reply: string }> {
  if (prompt.endsWith('wait')) return new Promise(() => undefined);
  if (prompt.endsWith('pizza')) return { cancelled: false, reply: 'I can’t order a pizza. I only change media workflows.\n\nIf you’d like, I can add a new step.' };
  if (prompt.endsWith('fail')) throw new Error('Error: Inference was not started because only 14.2 GB of disk space is available; at least 16 GB is reserved.');
  return { cancelled: false, reply: JSON.stringify({
    summary: 'I gave the picture a stormy mood and added sound to match.',
    changes: [
      { action: 'set', node: 'render', settings: { prompt: 'a red sports car on a rain-soaked road at night, heavy clouds, dramatic low light' } },
      { action: 'add', node: 'score', kind: 'music.generate', settings: { prompt: 'Slow, brooding strings with distant thunder', duration: 30 } },
      { action: 'set', node: 'render', settings: { sparkle: 11 } },
    ],
  }) };
}
