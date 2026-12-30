import { createRoot } from 'react-dom/client';
import { ReactFlowProvider } from '@xyflow/react';

import { CloudLanding } from '../src/components/CloudLanding';
import { liveRuntime } from './live-runtime';
import { SharingRuntime } from './sharing-runtime';
import { NODE_FIXTURE } from './node-fixture';
import { CHOICE_PROJECT } from './choice-fixture';
import { DesktopApp, Workspace } from '../src/App';
import type { DesktopConfiguration, DesktopStatus, NativeRuntime } from '../src/runtime';
import { createMockRuntime, HARNESS_PROJECT } from './mock-runtime';
import { startTheme } from '../src/theme';
import '../src/styles.css';

// Entry point for the visual harness. State is driven by URL query params so the
// screenshot script (shoot.mjs) can capture many states without editing code:
//   ?left=1        collapse the library rail
//   ?right=1       collapse the inspector rail
//   ?mode=pro      start in Pro mode (default: easy)
//   ?theme=dark    dark colors, or `system` (default: light)
//   ?empty=1       start with an empty graph (default: a 2-node / 1-link graph)
//   ?local=1       run on this computer instead of a fleet
//   ?models=none   no models installed, `locked` for drives that can't be read at first,
//                  or `asking` for drives waiting on a macOS message
//   ?desktop=1     the desktop app, with Settings (or `slow` for a runtime that answers late)
//   ?setup=missing the desktop app before mere.run is installed

const params = new URLSearchParams(window.location.search);
const set = (key: string, value: string) => { try { window.localStorage.setItem(key, value); } catch { /* private mode */ } };

set('mere-studio-theme', params.get('theme') ?? 'light');
startTheme();
set('mere-studio-mode', params.get('mode') === 'pro' ? 'pro' : 'easy');
set('mere-studio-left-collapsed', params.get('left') === '1' ? '1' : '0');
set('mere-studio-right-collapsed', params.get('right') === '1' ? '1' : '0');
set('mere-studio-canvas-focus', params.get('focus') === '0' ? '0' : '1');
if (params.get('empty') === '1') {
  try { window.localStorage.removeItem('mere.graph-studio.recovery.v1'); } catch { /* ignore */ }
} else {
  const project = structuredClone(params.has('controls') ? CHOICE_PROJECT : params.has('example') ? NODE_FIXTURE : HARNESS_PROJECT);
  if (params.has('sharing')) project.graph.outputs = { image: { $ref: 'nodes.render.outputs.image' } };
  if (params.has('video-unwired')) delete project.graph.nodes[1]?.arguments.image;
  set('mere.graph-studio.recovery.v1', JSON.stringify(project));
}

const mock = createMockRuntime(params.has('example'), params.has('template'), params.has('controls'), params.has('local'), params.get('models') === 'none', params.get('models') === 'locked' ? 'denied' : params.get('models') === 'asking' ? 'asking' : null);
const timeline = params.has('live') ? liveRuntime(mock, { fail: params.get('live') === 'failed', faults: params.get('live') === 'faults', hold: params.has('hold') }) : mock;
const runtime = params.has('sharing') ? new SharingRuntime(timeline) : timeline;
const desktopStatus: DesktopStatus = {
  app_version: '0.4.0', platform: 'macos', architecture: 'arm64',
  config_path: '/Users/creator/Library/Application Support/Mere Graph Studio/config.json',
  workspace: '/Users/creator/Graph Studio', onboarding_complete: true,
  mere_run: { path: '/Applications/MereRun.app/Contents/Helpers/mere.run', available: true, version: '1.1.0', error: null },
  workflow_tools: { path: '/Users/creator/.local/bin/mere-dataset-tools', available: true, version: '0.4.0', error: null },
};
const desktopTools: Pick<NativeRuntime, 'plugins' | 'setupPlugin' | 'verifyLocal' | 'discoverTools' | 'openRuntimeDownloads'> = {
  plugins: async () => ({ exit_code: 0, result: { plugins: [
    { id: 'mere-workflow-tools', name: 'Workflow tools', installed: true, verified: true },
    { id: 'mere-image-compose', name: 'Image compose', installed: false, verified: false },
  ] }, stdout: '', stderr: '' }),
  setupPlugin: async () => ({ exit_code: 0, result: null, stdout: 'Install signed image compose bundle after publisher and hash verification.', stderr: '' }),
  verifyLocal: async () => ({ verified: true, run_directory: '/Users/creator/Graph Studio/runs/local-verification-abc' }),
  // A first-time setup is still incomplete after the tools are found.
  discoverTools: async () => ({ ...desktopStatus, onboarding_complete: setupStatus.onboarding_complete }),
  openRuntimeDownloads: async () => ({ opened: true }),
};
const setupStatus: DesktopStatus = params.get('setup') === 'missing'
  ? { ...desktopStatus, onboarding_complete: false, mere_run: { path: null, available: false, version: null, error: 'Command has not been configured.' },
      workflow_tools: { path: null, available: false, version: null, error: null } }
  : desktopStatus;

let catalogLoads = 0;
const desktopRuntime = {
  ...timeline,
  ...desktopTools,
  status: async () => setupStatus,
  configure: async ({ workspace, onboarding_complete }: DesktopConfiguration) => ({ ...desktopStatus, workspace, onboarding_complete }),
  catalog: async () => {
    catalogLoads += 1;
    if (params.get('desktop') === 'slow') {
      // The first answer waits for the check, and later ones take a moment.
      const first = catalogLoads === 1;
      await new Promise((resolve) => {
        if (first) window.addEventListener('harness:catalog', resolve, { once: true });
        else setTimeout(resolve, 1500);
      });
    }
    return timeline.catalog();
  },
};

createRoot(document.getElementById('root')!).render(
  params.has('setup') || params.has('desktop') ? <DesktopApp runtime={desktopRuntime} /> : (
    <ReactFlowProvider>
      {params.has('landing') ? <CloudLanding /> : <Workspace runtime={runtime} />}
    </ReactFlowProvider>
  ),
);
