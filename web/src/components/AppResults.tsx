import { useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ArrowRight, Download, FileText, Image as ImageIcon, Play, Square, X } from 'lucide-react';

import { outputResults, stepNames, type OutputResult } from '../app-mode';
import { nodeExecution, runActive, runStateLabel } from '../canvas-execution';
import { downloadName, mediaType, saveBlob } from '../media';
import type { NodeRunPreviewItem } from '../run-preview';
import type { CatalogEntry, RunArtifact, StudioRun, WorkflowGraph } from '../types';
import { formatRelativeTime, friendlyLabel } from '../ui';
import { mediaKey, useObjectUrl } from '../use-object-url';
import { ElapsedTime, RunStateIcon } from './CanvasRunBar';

export interface AppVariation {
  label: string;
  run: StudioRun;
}

type LoadArtifact = (runId: string, path: string, contentType?: string) => Promise<Blob>;
type Lightbox = { runId: string; item: NodeRunPreviewItem; caption: string };

interface MediaProps {
  url: string;
  name: string;
  contentType: string;
  large: boolean;
  onOpen?: () => void;
}

function MediaElement({ url, name, contentType, large, onOpen }: MediaProps) {
  if (contentType.startsWith('image/')) {
    return large ? <img src={url} alt={name} />
      : <button className="app-media-open" onClick={onOpen} aria-label={`Open ${name}`}><img src={url} alt={name} /></button>;
  }
  if (contentType.startsWith('video/')) return <video src={url} controls playsInline loop={!large} />;
  if (contentType.startsWith('audio/')) return <audio src={url} controls className="nodrag" />;
  return <a className="app-media-file" href={url} download={name}><ImageIcon size={15} /> {name}</a>;
}

function ScalarResult({ value, large }: { value: NonNullable<NodeRunPreviewItem['value']>; large: boolean }) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, large ? 2 : undefined);
  return <div className={`app-scalar ${large ? 'large' : ''}`}><FileText size={large ? 18 : 13} /><span>{text}</span></div>;
}

/** Shows a result as media, or prints a plain value. */
function ResultMedia({ runId, item, load, large = false, onOpen }: {
  runId: string;
  item: NodeRunPreviewItem;
  load: LoadArtifact;
  large?: boolean;
  onOpen?: () => void;
}) {
  const { artifact, value } = item;
  if (value !== undefined && value !== null) return <ScalarResult value={value} large={large} />;
  if (!artifact) return <div className="app-media-empty"><ImageIcon size={16} /></div>;
  return <ArtifactMedia {...{ runId, artifact, load, large, onOpen }} />;
}

function ArtifactMedia({ runId, artifact, load, large, onOpen }: {
  runId: string;
  artifact: RunArtifact;
  load: LoadArtifact;
  large: boolean;
  onOpen?: () => void;
}) {
  const contentType = artifact.content_type ?? mediaType(artifact.path) ?? '';
  const { url } = useObjectUrl(mediaKey(runId, artifact.path, contentType), () => load(runId, artifact.path, contentType || undefined));
  if (!url) return <div className="app-media-loading" aria-label="Loading result"><span /></div>;
  return <MediaElement url={url} name={artifact.name} contentType={contentType} large={large} onOpen={onOpen} />;
}

function DownloadButton({ label, runId, item, load }: { label: string; runId: string; item: NodeRunPreviewItem; load: LoadArtifact }) {
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const { artifact } = item;
  if (!artifact) return null;
  const download = async () => {
    setState('loading');
    try {
      saveBlob(await load(runId, artifact.path, artifact.content_type), downloadName(label, artifact));
      setState('idle');
    } catch {
      setState('failed');
    }
  };
  const title = state === 'failed' ? `Couldn’t download ${label}. Try again` : `Download ${label}`;
  return <button className={`icon-button small ghost ${state === 'failed' ? 'danger' : ''}`} disabled={state === 'loading'} onClick={() => void download()} title={title} aria-label={title}><Download size={14} /></button>;
}

function OutputCard({ output, runId, load, onOpen }: {
  output: OutputResult;
  runId: string;
  load: LoadArtifact;
  onOpen: (item: NodeRunPreviewItem) => void;
}) {
  const { item } = output;
  const label = friendlyLabel(output.name);
  return (
    <figure className="app-output">
      <div className="app-output-media">
        {item ? <ResultMedia runId={runId} item={item} load={load} onOpen={() => onOpen(item)} /> : <div className="app-media-empty"><ImageIcon size={16} /></div>}
      </div>
      <figcaption><span>{label}</span>{item ? <DownloadButton label={label} runId={runId} item={item} load={load} /> : null}</figcaption>
    </figure>
  );
}

function VariationMedia({ variation, item, load, onOpen }: {
  variation: AppVariation;
  item: NodeRunPreviewItem | null;
  load: LoadArtifact;
  onOpen: (lightbox: Lightbox) => void;
}) {
  const { run, label } = variation;
  if (item) return <ResultMedia runId={run.id} item={item} load={load} onOpen={() => onOpen({ runId: run.id, item, caption: label })} />;
  if (runActive(run.state)) return <div className="app-media-loading"><span /></div>;
  return <div className="app-media-empty failed"><X size={16} /> {runStateLabel(run.state)}</div>;
}

function VariationGrid({ variations, graph, field, onClear, load, onOpen }: {
  variations: AppVariation[];
  graph: WorkflowGraph;
  field: string | null;
  onClear: () => void;
  load: LoadArtifact;
  onOpen: (lightbox: Lightbox) => void;
}) {
  const running = variations.some(({ run }) => runActive(run.state));
  const done = variations.filter(({ run }) => run.state === 'finished').length;
  return (
    <div className="app-results">
      <div className="app-results-head">
        <strong>Variations</strong>
        <small>{field ? `by ${field} · ` : ''}{done}/{variations.length} done{running ? ' · running' : ''}</small>
        <button className="command-button subtle" onClick={onClear}>Clear</button>
      </div>
      <div className="app-variation-grid">
        {variations.map((variation) => {
          const item = outputResults(graph, variation.run).find((output) => output.item)?.item ?? null;
          return (
            <figure className="app-variation" key={variation.run.id}>
              <div className="app-output-media"><VariationMedia variation={variation} item={item} load={load} onOpen={onOpen} /></div>
              <figcaption title={variation.label}><span>{variation.label}</span>
                {item ? <DownloadButton label={variation.label} runId={variation.run.id} item={item} load={load} /> : null}</figcaption>
            </figure>
          );
        })}
      </div>
    </div>
  );
}

type StepNames = ReadonlyMap<string, string>;

function RunSteps({ run, names }: { run: StudioRun; names: StepNames }) {
  const steps = Object.entries(nodeExecution(run, [...names.keys()])).map(([nodeId, step]) => ({ nodeId, step, name: names.get(nodeId) ?? friendlyLabel(nodeId) }));
  return (
    <ol className="app-steps">
      {steps.map(({ nodeId, step, name }) => (
        <li key={nodeId} className={`execution-${step.state}`}>
          <RunStateIcon state={step.state} /><span>{name}</span>
          {step.fraction !== undefined && runActive(step.state) ? <progress aria-label={`${name} progress`} max={1} value={step.fraction} /> : null}
          <small>{runActive(step.state) && step.phase ? step.phase.replaceAll('_', ' ') : runStateLabel(step.state)}</small>
        </li>
      ))}
    </ol>
  );
}

/** What the run is doing now, step by step, so a long wait does not look stuck. */
function RunProgress({ run, names, onCancel }: { run: StudioRun; names: StepNames; onCancel: () => void }) {
  return (
    <section className="app-progress" aria-label="Run progress">
      <header>
        <span className="app-spinner" aria-hidden="true" /><strong>{runStateLabel(run.state)}</strong>
        <ElapsedTime start={run.created_at} active />
        <button className="command-button" onClick={onCancel}><Square size={11} /> Stop</button>
      </header>
      <RunSteps run={run} names={names} />
    </section>
  );
}

function runProblem({ manifest, stderr }: StudioRun): string {
  const error = manifest && typeof manifest === 'object' && !Array.isArray(manifest) ? manifest.error : null;
  return (typeof error === 'string' ? error : stderr).trim().split('\n').at(-1) ?? '';
}

function RunFailed({ run, names, onDetails }: { run: StudioRun; names: StepNames; onDetails: () => void }) {
  const problem = runProblem(run);
  return (
    <div className="app-run-failed" role="status">
      <AlertTriangle size={16} />
      <div><strong>{run.state === 'failed' ? 'The run failed' : 'The run was stopped'}</strong>{problem ? <p>{problem}</p> : null}<RunSteps run={run} names={names} /></div>
      <button className="command-button" onClick={onDetails}>See details <ArrowRight size={12} /></button>
    </div>
  );
}

function ResultsNote({ run, current }: { run: StudioRun; current: boolean }) {
  // Results stay up while the form is edited, marked so they are not mistaken for the new settings.
  if (!current) return <small className="app-results-previous">From before your changes. Run again to update.</small>;
  return <small>{runActive(run.state) ? 'Still running' : formatRelativeTime(run.updated_at)}</small>;
}

function EmptyResults({ starting, hasForm }: { starting: boolean; hasForm: boolean }) {
  return (
    <div className="app-results-empty">
      <span className="app-empty-badge">{starting ? <span className="app-spinner" /> : <Play size={22} />}</span>
      <h2>{starting ? 'Starting your run' : 'Your results appear here'}</h2>
      <p>{starting ? 'Checking the workflow and choosing where it runs.' : hasForm ? 'Fill in the form, then select Run.' : 'Select Run to use the settings on the canvas.'}</p>
    </div>
  );
}

function ResultLightbox({ lightbox, load, onClose }: { lightbox: Lightbox; load: LoadArtifact; onClose: () => void }) {
  return createPortal(
    <div className="app-lightbox" role="dialog" aria-modal="true" aria-label="Result preview" onMouseDown={onClose}>
      <button className="app-lightbox-close" onClick={onClose} aria-label="Close preview"><X size={18} /></button>
      <div className="app-lightbox-body" onMouseDown={(event) => event.stopPropagation()}>
        <ResultMedia runId={lightbox.runId} item={lightbox.item} load={load} large />
        <footer><strong>{lightbox.caption}</strong><DownloadButton label={lightbox.caption} runId={lightbox.runId} item={lightbox.item} load={load} /></footer>
      </div>
    </div>,
    window.document.body,
  );
}

export interface AppResultsProps {
  graph: WorkflowGraph;
  catalog: CatalogEntry[];
  /** The latest run of this workflow, even when the form has changed since. */
  run: StudioRun | null;
  /** Whether that run used what the form says now. */
  current: boolean;
  starting: boolean;
  variations: AppVariation[];
  variationField: string | null;
  artifactBlob: LoadArtifact;
  onClearVariations: () => void;
  onCancelRun: () => void;
  onRunDetails: () => void;
}

function SingleRun({ graph, catalog, run, current, load, onCancelRun, onRunDetails, onOpen }: {
  graph: WorkflowGraph;
  catalog: CatalogEntry[];
  run: StudioRun;
  current: boolean;
  load: LoadArtifact;
  onCancelRun: () => void;
  onRunDetails: () => void;
  onOpen: (lightbox: Lightbox) => void;
}) {
  const outputs = outputResults(graph, run);
  const names = stepNames(graph, catalog);
  const ended = ['failed', 'cancelled'].includes(run.state);
  return <>
    {runActive(run.state) ? <RunProgress run={run} names={names} onCancel={onCancelRun} /> : null}
    {ended ? <RunFailed run={run} names={names} onDetails={onRunDetails} /> : null}
    {outputs.some((output) => output.item) ? (
      <div className="app-results">
        <div className="app-results-head"><strong>Results</strong><ResultsNote run={run} current={current} /></div>
        <div className={`app-output-grid ${outputs.length === 1 ? 'single' : ''} ${current ? '' : 'previous'}`}>
          {outputs.map((output) => <OutputCard key={output.name} output={output} runId={run.id} load={load} onOpen={(item) => onOpen({ runId: run.id, item, caption: friendlyLabel(output.name) })} />)}
        </div>
      </div>
    ) : null}
    {run.state === 'finished' && !outputs.some((output) => output.item) ? (
      <div className="app-results-empty"><h2>The run finished without a result to show</h2><p><button className="text-button" onClick={onRunDetails}>See what it did</button></p></div>
    ) : null}
  </>;
}

export function AppResults({ graph, catalog, run, current, starting, hasForm, variations, variationField, artifactBlob, onClearVariations, onCancelRun, onRunDetails }: AppResultsProps & { hasForm: boolean }): ReactElement {
  const [lightbox, setLightbox] = useState<Lightbox | null>(null);
  return (
    <div className="app-result-pane">
      {variations.length ? <VariationGrid variations={variations} graph={graph} field={variationField} onClear={onClearVariations} load={artifactBlob} onOpen={setLightbox} />
        : run && !starting ? <SingleRun {...{ graph, catalog, run, current, onCancelRun, onRunDetails }} load={artifactBlob} onOpen={setLightbox} />
          : <EmptyResults starting={starting} hasForm={hasForm} />}
      {lightbox ? <ResultLightbox lightbox={lightbox} load={artifactBlob} onClose={() => setLightbox(null)} /> : null}
    </div>
  );
}
