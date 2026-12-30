import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { CheckCircle2, Download, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import { arrayValue, booleanValue, recordValue, stringValue } from '../decode';
import type { DesktopStatus, NativeRuntime } from '../runtime';
import type { JsonObject, JsonValue } from '../types';

interface Plugin { id: string; name: string; installed: boolean; verified: boolean }
export type SetupRuntime = Pick<NativeRuntime, 'plugins' | 'setupPlugin' | 'verifyLocal' | 'discoverTools' | 'openRuntimeDownloads'>;

export function setupPlugins(value: JsonValue): Plugin[] {
  const root = recordValue(value, 'Plugin catalog');
  return arrayValue(root.plugins, 'Plugin catalog.plugins').map((item) => {
    const plugin = recordValue(item, 'Plugin');
    return { id: stringValue(plugin.id, 'Plugin.id'), name: stringValue(plugin.name, 'Plugin.name'),
      installed: booleanValue(plugin.installed, 'Plugin.installed'), verified: booleanValue(plugin.verified, 'Plugin.verified') };
  });
}

function PluginRows({ plugins, busy, onPlan }: { plugins: Plugin[]; busy: boolean; onPlan: (id: string) => void }) {
  return <div className="setup-plugins">{plugins.map((plugin) => <div key={plugin.id}>
    <span><strong>{plugin.name}</strong><small>{plugin.verified ? 'Installed and verified' : plugin.installed ? 'Installed; verification needed' : 'Not installed'}</small></span>
    <button className="command-button" disabled={busy} onClick={() => onPlan(plugin.id)}><Download size={13} /> {plugin.installed ? 'Review update' : 'Review installation'}</button>
  </div>)}</div>;
}

async function readPlugins(runtime: SetupRuntime): Promise<Plugin[]> {
  const document = await runtime.plugins();
  if (document.exit_code !== 0) throw Error(document.stderr || 'Could not read plugin catalog');
  return setupPlugins(document.result);
}

/** Looks again when someone returns from installing mere.run, so they needn't press anything. */
function useDetectOnReturn(runtime: SetupRuntime, missing: boolean, onStatus: (status: DesktopStatus) => void) {
  useEffect(() => {
    if (!missing) return undefined;
    let live = true;
    let looking = false;
    const look = () => {
      if (looking) return;
      looking = true;
      void (async () => {
        try {
          const next = await runtime.discoverTools();
          if (live && next.mere_run.available) onStatus(next);
        } catch { /* Find tools reports what went wrong. */ } finally {
          looking = false;
        }
      })();
    };
    window.addEventListener('focus', look);
    return () => { live = false; window.removeEventListener('focus', look); };
  }, [missing, onStatus, runtime]);
}

function RuntimeStatus({ status: { mere_run: tool } }: { status: DesktopStatus }) {
  if (tool.available) {
    return <div className="setup-runtime ready"><CheckCircle2 size={20} /><div><h2>mere.run is ready</h2>
      <p>{tool.version ? `Version ${tool.version}. ` : ''}Workflows run on this computer, with no account needed.</p></div></div>;
  }
  return <div className="setup-runtime"><Download size={20} /><div><h2>First, get mere.run</h2>
    <p>It’s what runs your workflows on this computer. You don’t need an account. Install it, then come back: Graph Studio looks for it when you return.</p>
    {tool.path && tool.error ? <p className="setup-runtime-error">{tool.path} didn’t work: {tool.error}</p> : null}</div></div>;
}

function Extras({ plugins, source, busy, reviewing, onSource, onPlan }: {
  /** Null until the list has loaded. */
  plugins: Plugin[] | null;
  source: boolean;
  busy: boolean;
  reviewing: boolean;
  onSource: (source: boolean) => void;
  onPlan: (id: string) => void;
}) {
  return <>
    <p>You choose models inside Graph Studio, on each node. It shows the download size and any license terms before downloading.</p>
    <details><summary>Optional plugins {plugins ? <small>{plugins.filter((plugin) => plugin.verified).length} verified</small> : null}</summary>
      <label><input type="checkbox" checked={source} disabled={busy || reviewing} onChange={(event) => onSource(event.target.checked)} /> Install from source with pipx</label>
      <PluginRows plugins={plugins ?? []} busy={busy} onPlan={onPlan} />
    </details>
  </>;
}

function InstallPlan({ plan, busy, onCancel, onInstall }: { plan: { id: string; text: string }; busy: boolean; onCancel: () => void; onInstall: () => void }) {
  return <div className="setup-install-plan"><strong>Install {plan.id}</strong><pre>{plan.text}</pre><p>This uses the runtime's official installer and needs internet access. Review its installation method above.</p>
    <div className="setup-tool-actions"><button className="command-button" disabled={busy} onClick={onCancel}>Cancel</button><button className="command-button primary" disabled={busy} onClick={onInstall}>Install plugin</button></div>
  </div>;
}

function Verified({ result }: { result: JsonObject }) {
  return <div className="setup-verification" role="status"><ShieldCheck size={18} /><span><strong>Local execution verified</strong><small>Three connected nodes completed and their output matched.</small>
    <code>{typeof result.run_directory === 'string' ? result.run_directory : ''}</code></span></div>;
}

export function DesktopTools({ runtime, status, onStatus }: { runtime: SetupRuntime; status: DesktopStatus; onStatus: (status: DesktopStatus) => void }): ReactElement {
  const [plugins, setPlugins] = useState<Plugin[] | null>(null);
  const [plan, setPlan] = useState<{ id: string; text: string; source: boolean } | null>(null)
  const [source, setSource] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [verification, setVerification] = useState<JsonObject | null>(null);

  const ready = status.mere_run.available;
  useDetectOnReturn(runtime, !ready, onStatus);

  const loadPlugins = useCallback(async () => {
    setPlugins(await readPlugins(runtime));
  }, [runtime]);
  useEffect(() => {
    if (!status.mere_run.available) return undefined;
    let live = true;
    void (async () => {
      try {
        const next = await readPlugins(runtime);
        if (live) setPlugins(next);
      } catch (reason) {
        if (live) setError(String(reason));
      }
    })();
    return () => { live = false; };
  }, [runtime, status.mere_run.path, status.mere_run.available]);

  const action = async (label: string, operation: () => Promise<void>) => {
    setBusy(label); setError(null);
    try { await operation(); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(null); }
  };
  const review = async (id: string) => {
    const document = await runtime.setupPlugin(id, false, source);
    if (document.exit_code !== 0) throw Error(document.stderr || 'Installation plan failed');
    setPlan({ id, text: document.stdout || document.stderr, source });
  };
  const install = async () => {
    if (!plan) return;
    const document = await runtime.setupPlugin(plan.id, true, plan.source);
    if (document.exit_code !== 0) throw Error(document.stderr || document.stdout || 'Installation failed');
    setPlan(null); await loadPlugins(); onStatus(await runtime.discoverTools());
  };

  return <section className="desktop-tools" aria-label="Local execution setup">
    <RuntimeStatus status={status} />
    <div className="setup-tool-actions">
      <button className={`command-button ${ready ? '' : 'primary'}`} disabled={!!busy} onClick={() => void action('Opening downloads', async () => { await runtime.openRuntimeDownloads(); })}>{ready ? <><ExternalLink size={14} /> See the latest version</> : <><Download size={14} /> Get mere.run</>}</button>
      <button className="command-button" disabled={!!busy} onClick={() => void action('Finding tools', async () => { onStatus(await runtime.discoverTools()); })}><RefreshCw size={14} /> Find tools</button>
      {ready ? <button className="command-button" disabled={!!busy} onClick={() => void action('Running a small test workflow', async () => { setVerification(await runtime.verifyLocal()); })}><ShieldCheck size={14} /> Verify local execution</button> : null}
    </div>
    {ready ? <Extras plugins={plugins} source={source} busy={!!busy} reviewing={plan !== null} onSource={setSource}
      onPlan={(id) => void action('Reviewing installation', () => review(id))} /> : null}
    {plan ? <InstallPlan plan={plan} busy={!!busy} onCancel={() => setPlan(null)} onInstall={() => void action('Installing plugin', install)} /> : null}
    {busy ? <p role="status">{busy}…</p> : null}
    {error ? <div className="setup-error" role="alert">{error}</div> : null}
    {verification ? <Verified result={verification} /> : null}
  </section>;
}
