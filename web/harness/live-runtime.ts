import { jsonRecord } from '../src/canvas-execution';
import { sha256Canonical } from '../src/cloud-contract';
import type { StudioRuntime } from '../src/runtime';
import type { JsonObject, StudioRun, WorkflowGraph } from '../src/types';

/** Moves a held run to its next stage. */
export const NEXT_STAGE = 'harness:next-stage';

interface LiveOptions {
  fail?: boolean;
  faults?: boolean;
  /** Wait for `NEXT_STAGE` after the first stage, so a slow machine can't miss a stage it has to check. */
  hold?: boolean;
}

/** Resolves when the stage is due, or at once when nobody is watching any more. */
function stageDue(stage: number, hold: boolean, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = new AbortController();
    const finish = () => { done.abort(); resolve(); };
    signal.addEventListener('abort', finish, { once: true, signal: done.signal });
    if (hold && stage > 1) window.addEventListener(NEXT_STAGE, finish, { once: true, signal: done.signal });
    else {
      const timer = window.setTimeout(finish, stage === 1 ? 300 : 1800);
      done.signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true });
    }
  });
}

// This timeline exercises canvas behavior without starting inference or contacting Relay.
export function liveRuntime(base: StudioRuntime, { fail = false, faults = false, hold = false }: LiveOptions = {}): StudioRuntime {
  const runs = new Map<string, StudioRun>();
  // The first node plays the fast one and the second its slower follow-up.
  const nodeIds = new Map<string, string[]>();
  let sequence = 0;
  let disconnect = faults;
  let rejectCancel = faults;
  const advance = (id: string, stage: number) => {
    const prior = runs.get(id);
    if (!prior || prior.state === 'cancelled') return prior;
    const now = new Date().toISOString();
    const manifest = jsonRecord(prior.manifest);
    const [first = 'render', second] = nodeIds.get(id) ?? [];
    const nodes = [imageNode(first, stage, prior.created_at, now), ...(second ? [videoNode(second, stage, fail, prior.created_at, now)] : [])];
    const next: StudioRun = { ...prior, state: finalState(stage, fail), updated_at: now,
      stderr: stage >= 3 && fail ? 'Not enough memory to load the video model.' : '',
      manifest: { ...manifest, nodes },
      artifacts: [publishedImage(first, stage)],
      events: liveEvents(first, second, stage, prior.created_at, now),
    };
    runs.set(id, next); return next;
  };
  return { ...base,
    listRuns: async () => ({ runs: [...runs.values()].reverse() }),
    startRun: async (graph: WorkflowGraph, inputs: JsonObject) => {
      const id = `live-${++sequence}`;
      const now = new Date().toISOString();
      const run: StudioRun = { id, executor: 'relay:fleet', state: 'queued', created_at: now, updated_at: now,
        exit_code: null, run_directory: '', remote_reference: id, result: null, stderr: '',
        manifest: { source_graph_fingerprint: await sha256Canonical(graph), source_input_fingerprint: await sha256Canonical(inputs), nodes: [] } };
      nodeIds.set(id, graph.nodes.map((node) => node.id));
      runs.set(id, run); return run;
    },
    inspectRun: async (id) => { const run = runs.get(id); if (!run) throw Error('Run unavailable'); return run; },
    watchRun: async (id, onRun, signal) => {
      if (disconnect) { disconnect = false; throw Error('Harness disconnection'); }
      for (let stage = 1; stage <= 3 && !signal.aborted; stage++) {
        await stageDue(stage, hold, signal);
        if (signal.aborted) return;
        const run = advance(id, stage); if (run) onRun(run);
      }
    },
    cancelRun: async (id) => {
      if (rejectCancel) { rejectCancel = false; throw Error('Harness cancellation failure'); }
      const prior = runs.get(id); if (!prior) throw Error('Run unavailable');
      const next = { ...prior, state: 'cancelled', updated_at: new Date().toISOString() }; runs.set(id, next); return next;
    },
    artifactBlob: async (id) => new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="380"><rect width="640" height="380" fill="${id === 'live-1' ? '#284859' : '#4a355a'}"/><circle cx="470" cy="110" r="54" fill="#e9d499"/><path d="M0 340L210 90 430 340Z" fill="#789b9b"/><path d="M180 380L420 140 640 380Z" fill="#557681"/><text x="24" y="354" fill="white" font-family="sans-serif" font-size="22">Harness output ${id}</text></svg>`], { type: 'image/svg+xml' }),
  };
}

function finalState(stage: number, fail: boolean): string {
  if (stage < 3) return 'running';
  return fail ? 'failed' : 'finished';
}
function imageNode(id: string, stage: number, started: string, now: string): JsonObject {
  return { id, state: stage >= 2 ? 'finished' : 'running', started_at: started, completed_at: stage >= 2 ? now : null,
    artifacts: [publishedImage(id, stage)], outputs: [], models: [{ id: 'image-example' }] };
}
function videoNode(id: string, stage: number, fail: boolean, started: string, now: string): JsonObject {
  const state = stage >= 2 ? finalState(stage, fail) : 'planned';
  return { id, state, started_at: stage >= 2 ? started : null, completed_at: stage >= 3 ? now : null,
    outputs: stage >= 3 && !fail ? [{ name: 'summary', value: 'Video render complete' }] : [] };
}
/** Like the engine's log, it only grows. */
function liveEvents(first: string, second: string | undefined, stage: number, started: string, now: string): StudioRun['events'] {
  const progress = (sequence: number, node_id: string, value: JsonObject, created_at: string) => ({ sequence, type: 'node_progress', node_id, state: 'running', progress: value, created_at });
  if (stage < 1) return [];
  const events: NonNullable<StudioRun['events']> = [{ sequence: 1, type: 'node_started', node_id: first, state: 'running', created_at: started },
    ...[1, 4, 7].map((current) => progress(1 + current, first, { phase: 'denoising', current, total: 20, unit: 'steps' }, new Date(Date.parse(started) + current * 1500).toISOString()))];
  if (stage >= 2) events.push(progress(9, first, { phase: 'denoising', current: 20, total: 20, unit: 'steps' }, now), { sequence: 10, type: 'node_finished', node_id: first, state: 'finished', created_at: now });
  if (stage >= 2 && second) events.push({ sequence: 13, type: 'node_started', node_id: second, state: 'running', created_at: now },
    progress(14, second, { phase: 'loadingTransformer' }, now));
  return events;
}

function publishedImage(id: string, stage: number) {
  const digest = (stage >= 2 ? 'a' : 'b').repeat(64);
  return { name: `_live-${id}-${digest}`, path: `.relay-publications/${digest}`,
    sha256: digest, content_type: 'image/svg+xml', kind: stage >= 2 ? 'graph.node-output' : 'graph.preview' };
}
