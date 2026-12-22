import { useCallback, useMemo, useState, type ReactElement } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Layers,
  Lock,
  LockOpen,
  Pencil,
  Play,
  Settings2,
  Share2,
  Shuffle,
  Sparkles,
} from 'lucide-react';

import { formatBytes } from '../model-install';
import { currentModelId, modelTitle } from '../model-guide';
import { useModelGuide } from '../use-models';
import {
  appFields,
  appTagline,
  appTitle,
  defaultVariationField,
  isSeedInput,
  shuffledSeed,
  variationCandidates,
  type AppField,
  type AppSetup,
  type VariationCandidate,
} from '../app-mode';
import { friendlyType, portTypeKey, summarizeValue, textValue } from '../ui';
import { fieldChoices, numberPresets, stringChoices } from '../field-choices';
import { FiniteSelect } from './FiniteSelect';
import { FieldChoiceEditor } from './FieldChoiceEditor';
import { NumberPresetEditor } from './NumberPresetEditor';
import { AppResults, type AppResultsProps } from './AppResults';
import { mediaType } from '../media';
import type { EditorAppConfig, EditorSidecar, JsonObject, JsonValue, WorkflowGraph } from '../types';
import { mediaKey, useObjectUrl } from '../use-object-url';

interface AppViewProps extends AppResultsProps {
  inputs: JsonObject;
  sidecar: EditorSidecar;
  running: boolean;
  variationBusy: boolean;
  /** What a form for this workflow would ask for and return. */
  setup: AppSetup;
  onSetup: () => void;
  onInputsChange: (inputs: JsonObject) => void;
  onSidecarChange: (sidecar: EditorSidecar) => void;
  missingModels: string[];
  modelRoute: { model: string; executor: string } | null;
  onRun: () => void;
  onRunVariations: (candidate: VariationCandidate, count: number) => void;
  onShare: () => void;
  onEditGraph: () => void;
  onRunOnExecutor: (executor: string) => void;
  canInstallModels: boolean;
  onInstallModel: (model: string) => void;
  inputAssetBlob: (path: string, contentType?: string) => Promise<Blob>;
}

function AssetPreview({ path, load }: { path: string; load: (path: string, contentType?: string) => Promise<Blob> }) {
  const contentType = mediaType(path);
  const { url } = useObjectUrl(contentType ? mediaKey(path, contentType) : null, () => load(path, contentType));
  const filename = path.split('/').at(-1);
  return (
    <div className="app-asset-preview">
      {url && contentType?.startsWith('image/') ? <img src={url} alt="" /> : null}
      {url && contentType?.startsWith('video/') ? <video src={url} muted playsInline /> : null}
      <span title={path}>{filename}</span>
    </div>
  );
}

type PatchApp = (mutate: (config: EditorAppConfig) => EditorAppConfig) => void;
type PatchField = (name: string, patch: Partial<NonNullable<EditorAppConfig['fields']>[string]>) => void;
function AppHeader({ title, tagline, fieldCount, showSettings, onToggleSettings, onEditGraph, onShare }: {
  title: string;
  tagline: string;
  fieldCount: number;
  showSettings: boolean;
  onToggleSettings: () => void;
  onEditGraph: () => void;
  onShare: () => void;
}) {
  return (
    <header className="app-form-head">
      <div className="app-identity">
        <span className="app-badge"><Sparkles size={16} /></span>
        <div>
          <h2>{title}</h2>
          <p>{tagline || (fieldCount ? 'Fill in the form, then run it.' : 'Runs with the settings on the canvas.')}</p>
        </div>
      </div>
      <div className="app-head-actions">
        <button className="icon-button small" title="App settings" aria-label="App settings" aria-pressed={showSettings} onClick={onToggleSettings}><Settings2 size={15} /></button>
        <button className="icon-button small" title="Edit the graph" aria-label="Edit the graph" onClick={onEditGraph}><Pencil size={15} /></button>
        <button className="icon-button small" title="Share app" aria-label="Share app" onClick={onShare}><Share2 size={15} /></button>
      </div>
    </header>
  );
}

function MissingModelsBanner({ missingModels, modelRoute, canInstallModels, onInstallModel, onRunOnExecutor, onEditGraph }:
  Pick<AppViewProps, 'missingModels' | 'modelRoute' | 'canInstallModels' | 'onInstallModel' | 'onRunOnExecutor' | 'onEditGraph'>) {
  const guide = useModelGuide();
  if (!missingModels.length) return null;
  const names = missingModels.map((model) => modelTitle(guide, model));
  const size = formatBytes(guide.profiles.get(currentModelId(guide, missingModels[0]))?.downloadBytes ?? null);
  return (
    <div className="app-missing" role="status">
      <span className="app-missing-icon"><Download size={15} /></span>
      <div className="app-missing-body">
        <strong>{names.length === 1 ? `This needs ${names[0]}` : `This needs ${names.length} more models`}</strong>
        <p title={missingModels.join(', ')}>{names.length > 1 ? names.join(', ') : size ? `A ${size} download. It runs on this computer afterwards.` : 'It isn’t installed where this will run.'}</p>
      </div>
      <div className="app-missing-actions">
        {canInstallModels ? (
          <button className="command-button primary" onClick={() => onInstallModel(missingModels[0])} title={`Review and install ${missingModels[0]}`}>
            <Download size={12} /> Get {names[0]}
          </button>
        ) : null}
        {modelRoute ? (
          <button className="command-button subtle" onClick={() => onRunOnExecutor(modelRoute.executor)} title={`Run on ${modelRoute.executor}, which has ${modelRoute.model}`}>
            Run on {modelRoute.executor} <ArrowUpRight size={12} />
          </button>
        ) : null}
        <button className="command-button subtle" onClick={onEditGraph}>Choose another model</button>
      </div>
    </div>
  );
}

function AppSettingsRow({ name, config, patchField, moveField }: {
  name: string;
  config: NonNullable<EditorAppConfig['fields']>[string] | undefined;
  patchField: PatchField;
  moveField: (name: string, direction: -1 | 1) => void;
}) {
  const hidden = config?.hidden === true;
  const locked = config?.locked === true;
  return (
    <div className={`app-settings-row ${hidden ? 'is-hidden' : ''}`}>
      <FieldVisibilityButton hidden={hidden} onClick={() => patchField(name, { hidden: !hidden })} />
      <FieldLockButton locked={locked} onClick={() => patchField(name, { locked: !locked })} />
      <input className="app-settings-label" value={config?.label ?? ''} placeholder={name} onChange={(event) => patchField(name, { label: event.target.value })} />
      <div className="app-settings-move">
        <button className="icon-button tiny" title="Move field earlier" aria-label="Move field earlier" onClick={() => moveField(name, -1)}><ChevronUp size={13} /></button>
        <button className="icon-button tiny" title="Move field later" aria-label="Move field later" onClick={() => moveField(name, 1)}><ChevronDown size={13} /></button>
      </div>
    </div>
  );
}

function FieldVisibilityButton({ hidden, onClick }: { hidden: boolean; onClick: () => void }) {
  const title = hidden ? 'Show field' : 'Hide field';
  return <button className="icon-button tiny" title={title} aria-label={title} onClick={onClick}>{hidden ? <EyeOff size={13} /> : <Eye size={13} />}</button>;
}

function FieldLockButton({ locked, onClick }: { locked: boolean; onClick: () => void }) {
  const title = locked ? 'Unlock field' : 'Lock field';
  return <button className="icon-button tiny" title={title} aria-label={title} onClick={onClick}>{locked ? <Lock size={13} /> : <LockOpen size={13} />}</button>;
}

function AppSettings({ visible, graph, sidecar, title, patchApp, patchField, moveField }: {
  visible: boolean;
  graph: WorkflowGraph;
  sidecar: EditorSidecar;
  title: string;
  patchApp: PatchApp;
  patchField: PatchField;
  moveField: (name: string, direction: -1 | 1) => void;
}) {
  if (!visible) return null;
  const names = Object.keys(graph.inputs);
  return (
    <section className="app-settings" aria-label="App settings">
      <label className="field"><span>App title</span>
        <input value={sidecar.app?.title ?? ''} placeholder={title} onChange={(event) => patchApp((config) => ({ ...config, title: event.target.value }))} />
      </label>
      <label className="field"><span>Tagline</span>
        <input value={sidecar.app?.tagline ?? ''} placeholder="Describe the output" onChange={(event) => patchApp((config) => ({ ...config, tagline: event.target.value }))} />
      </label>
      <div className="app-settings-fields">
        <span className="app-settings-legend">Fields</span>
        {names.map((name) => <AppSettingsRow key={name} name={name} config={sidecar.app?.fields?.[name]} patchField={patchField} moveField={moveField} />)}
        {!names.length ? <p className="app-empty-hint">To add form fields, create workflow inputs on the canvas.</p> : null}
      </div>
    </section>
  );
}

function NoFields({ allHidden, setup, onSetup, onEditGraph }: Pick<AppViewProps, 'setup' | 'onSetup' | 'onEditGraph'> & { allHidden: boolean }) {
  if (allHidden) return <div className="app-no-fields"><p>Every field is hidden. Show the ones you want in App settings.</p></div>;
  if (!setup.fields.length) {
    return <div className="app-no-fields"><p>There’s nothing to fill in. Run the workflow as it is, or set it up on the canvas.</p>
      <button className="command-button" onClick={onEditGraph}><Pencil size={13} /> Open the canvas</button></div>;
  }
  return (
    <section className="app-setup" aria-label="Create a form">
      <h3>Turn this workflow into a form</h3>
      <p>Change these here each time you run, without touching the canvas:</p>
      <ul>{setup.fields.map(({ nodeId, field, label }) => <li key={`${nodeId}.${field.name}`}>{label}</li>)}</ul>
      <div>
        <button className="command-button primary" onClick={onSetup}><Sparkles size={13} /> Create form</button>
        <button className="command-button subtle" onClick={onEditGraph}>Choose on the canvas</button>
      </div>
    </section>
  );
}

function AppFields({ fields, inputs, onValue, inputAssetBlob, ...empty }: {
  fields: AppField[];
  inputs: JsonObject;
  onValue: (name: string, value: JsonValue | undefined) => void;
  inputAssetBlob: AppViewProps['inputAssetBlob'];
} & Parameters<typeof NoFields>[0]) {
  return (
    <div className="app-fields">
      {fields.map((field) => <AppFieldInput key={field.name} field={field} value={inputs[field.name] ?? field.definition.default} onChange={(value) => onValue(field.name, value)} inputAssetBlob={inputAssetBlob} />)}
      {!fields.length ? <NoFields {...empty} /> : null}
    </div>
  );
}

function AppRunDock({ busy, running, candidates, sweepName, sweepCount, sweepCandidate, onSweepName, onSweepCount, onRun, onRunVariations }: {
  busy: boolean;
  running: boolean;
  candidates: VariationCandidate[];
  sweepName: string;
  sweepCount: number;
  sweepCandidate: VariationCandidate | null;
  onSweepName: (name: string) => void;
  onSweepCount: (count: number) => void;
  onRun: () => void;
  onRunVariations: AppViewProps['onRunVariations'];
}) {
  return (
    <div className="app-run-dock">
      <button className="command-button primary app-run" disabled={busy} onClick={onRun}>
        <Play size={14} fill="currentColor" /> {running ? 'Running' : 'Run'}
      </button>
      {candidates.length ? (
        <div className="app-sweep">
          <span className="app-sweep-label" title="Run the workflow with a different value for each variation">Variations</span>
          <select value={sweepName} onChange={(event) => onSweepName(event.target.value)} aria-label="Dimension to vary">
            {candidates.map((candidate) => <option key={candidate.name} value={candidate.name}>{candidate.label}</option>)}
          </select>
          <input type="number" min={2} max={24} value={sweepCount} aria-label="Number of variations" onChange={(event) => onSweepCount(Math.max(2, Math.min(24, Number(event.target.value) || 2)))} />
          <button className="command-button" disabled={busy || !sweepCandidate} onClick={() => { if (sweepCandidate) onRunVariations(sweepCandidate, sweepCount); }}>
            <Layers size={13} /> Run ×{sweepCount}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function AppView(props: AppViewProps): ReactElement {
  const {
    graph, inputs, sidecar, running, variationBusy, setup, onSetup,
    missingModels, modelRoute,
    onInputsChange, onSidecarChange, onRun, onRunVariations, onShare, onEditGraph, onRunOnExecutor,
    canInstallModels, onInstallModel, inputAssetBlob,
  } = props;

  const fields = useMemo(() => appFields(graph, sidecar), [graph, sidecar]);
  const title = appTitle(graph, sidecar);
  const tagline = appTagline(sidecar);
  const candidates = useMemo(() => variationCandidates(graph), [graph]);
  const [showSettings, setShowSettings] = useState(false);
  const [sweepChoice, setSweepName] = useState<string>('');
  const [sweepCount, setSweepCount] = useState(6);

  // Keep the chosen sweep field while it still exists; otherwise fall back to
  // the graph's preferred field.
  const sweepName = candidates.some((candidate) => candidate.name === sweepChoice)
    ? sweepChoice
    : defaultVariationField(graph)?.name ?? '';

  const setValue = (name: string, value: JsonValue | undefined) => onInputsChange(value === undefined
    ? Object.fromEntries(Object.entries(inputs).filter(([key]) => key !== name))
    : { ...inputs, [name]: value });

  const patchApp = useCallback((mutate: (config: EditorAppConfig) => EditorAppConfig) => {
    onSidecarChange({ ...sidecar, app: mutate(sidecar.app ?? {}) });
  }, [onSidecarChange, sidecar]);

  const patchField = useCallback((name: string, patch: Partial<NonNullable<EditorAppConfig['fields']>[string]>) => {
    patchApp((config) => ({
      ...config,
      fields: { ...config.fields, [name]: { ...config.fields?.[name], ...patch } },
    }));
  }, [patchApp]);

  const moveField = useCallback((name: string, direction: -1 | 1) => {
    const ordered = appFields(graph, sidecar).map((field) => field.name);
    const index = ordered.indexOf(name);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ordered.length) return;
    const next = [...ordered];
    next.splice(index, 1);
    next.splice(target, 0, name);
    patchApp((config) => ({
      ...config,
      fields: next.reduce<NonNullable<EditorAppConfig['fields']>>((accumulator, fieldName, position) => {
        accumulator[fieldName] = { ...config.fields?.[fieldName], order: position };
        return accumulator;
      }, { ...config.fields }),
    }));
  }, [graph, patchApp, sidecar]);

  const sweepCandidate = candidates.find((candidate) => candidate.name === sweepName) ?? null;
  const busy = running || variationBusy;
  return (
    <div className="app-view">
      <div className="app-form-pane">
        <AppHeader title={title} tagline={tagline} fieldCount={fields.length} showSettings={showSettings} onToggleSettings={() => setShowSettings((value) => !value)} onEditGraph={onEditGraph} onShare={onShare} />
        <MissingModelsBanner {...{ missingModels, modelRoute, canInstallModels, onInstallModel, onRunOnExecutor, onEditGraph }} />
        <AppSettings visible={showSettings} {...{ graph, sidecar, title, patchApp, patchField, moveField }} />
        <AppFields fields={fields} inputs={inputs} onValue={setValue} allHidden={Object.keys(graph.inputs).length > 0} {...{ inputAssetBlob, setup, onSetup, onEditGraph }} />
        <AppRunDock {...{ busy, running, candidates, sweepName, sweepCount, sweepCandidate, onRun, onRunVariations }} onSweepName={setSweepName} onSweepCount={setSweepCount} />
      </div>
      <AppResults {...props} hasForm={fields.length > 0} />
    </div>
  );
}

interface AppFieldControlProps {
  field: AppField;
  value: JsonValue | undefined;
  onChange: (value: JsonValue | undefined) => void;
  inputAssetBlob: (path: string, contentType?: string) => Promise<Blob>;
}

function appNumberStep(field: AppField): number | 'any' {
  if (field.definition.step !== undefined) return field.definition.step;
  return field.definition.type === 'integer' ? 1 : 'any';
}

function appNumberValue(field: AppField, value: JsonValue | undefined): number {
  if (typeof value === 'number') return value;
  return Number(field.definition.default ?? field.definition.minimum ?? 0);
}

function parseAppNumber(field: AppField, text: string, rounded = false): number {
  if (field.definition.type !== 'integer') return Number(text);
  return rounded ? Math.round(Number(text)) : Number.parseInt(text, 10);
}

function AppNumberControl({ field, value, onChange }: Omit<AppFieldControlProps, 'inputAssetBlob'>) {
  const { definition } = field;
  const hasRange = definition.minimum !== undefined && definition.maximum !== undefined;
  const step = appNumberStep(field);
  return (
    <div className="app-number-row">
      {hasRange ? (
        <input type="range" min={definition.minimum} max={definition.maximum}
          step={step} value={appNumberValue(field, value)}
          onChange={(event) => onChange(parseAppNumber(field, event.target.value, true))} />
      ) : null}
      <input type="number" min={definition.minimum} max={definition.maximum}
        step={step}
        value={typeof value === 'number' ? value : ''}
        onChange={(event) => { if (event.target.value !== '') onChange(parseAppNumber(field, event.target.value)); }} />
    </div>
  );
}

function AppBooleanControl({ value, onChange }: Pick<AppFieldControlProps, 'value' | 'onChange'>) {
  return (
    <button type="button" className={`app-switch ${value ? 'on' : ''}`} role="switch" aria-checked={Boolean(value)} onClick={() => onChange(!value)}>
      <span /><small>{value ? 'On' : 'Off'}</small>
    </button>
  );
}

function AppChoiceControl({ field, value, onChange }: Omit<AppFieldControlProps, 'inputAssetBlob'>) {
  const { definition } = field;
  const choices = stringChoices(definition) ?? [];
  if (!choices.length || choices.length > 4 || (typeof value === 'string' && !choices.includes(value))) {
    return <FiniteSelect choices={choices} value={typeof value === 'string' ? value : undefined}
      onChange={onChange} ariaLabel={field.label} emptyLabel={definition.required ? 'Choose an option' : 'Use default'} />;
  }
  const selected = typeof value === 'string' ? value : undefined;
  return (
    <div className="app-choice-row">
      {choices.map((option) => <button type="button" key={option} className={`app-choice ${selected === option ? 'active' : ''}`} onClick={() => onChange(option)}>{option}</button>)}
    </div>
  );
}

function AppAssetControl({ value, inputAssetBlob }: Pick<AppFieldControlProps, 'value' | 'inputAssetBlob'>) {
  if (typeof value === 'string') return <AssetPreview path={value} load={inputAssetBlob} />;
  return <div className="app-asset-empty">Drop media on the canvas to fill this input.</div>;
}

function promptField(field: AppField): boolean {
  return field.definition.type === 'string' && (field.definition.multiline === true || /prompt/i.test(field.name));
}

function AppFieldControl(props: AppFieldControlProps) {
  const { field, value, onChange, inputAssetBlob } = props;
  const { definition, locked } = field;
  if (locked) return <div className="app-locked-value" title="Locked in this app">{summarizeValue(value, 96)}</div>;
  if (definition.type === 'boolean') return <AppBooleanControl value={value} onChange={onChange} />;
  const choices = fieldChoices(definition);
  if (choices) return <AppFiniteControl {...props} choices={choices} />;
  if (definition.type === 'integer' || definition.type === 'number') {
    return <AppNumericControl {...props} />;
  }
  if (portTypeKey(definition.type) === 'asset') return <AppAssetControl value={value} inputAssetBlob={inputAssetBlob} />;
  if (promptField(field)) {
    const text = textValue(value);
    return (
      <div className="app-prompt">
        <textarea rows={4} value={text} placeholder="Describe the output" onChange={(event) => onChange(event.target.value)} />
        <small>{text.trim().length} characters</small>
      </div>
    );
  }
  return <input type="text" value={textValue(value)} onChange={(event) => onChange(event.target.value)} />;
}

function AppFiniteControl(props: AppFieldControlProps & { choices: (string | number)[] }) {
  const { field, choices, value, onChange } = props;
  if (field.definition.type !== 'integer') return <AppChoiceControl {...props} />;
  return <FieldChoiceEditor field={{ ...field.definition, name: field.name }} label={field.label} {...{ choices, value, onChange }} />;
}

function SeedControl({ field, value, onChange }: Omit<AppFieldControlProps, 'inputAssetBlob'>) {
  return (
    <div className="app-seed-row">
      <AppNumberControl {...{ field, value, onChange }} />
      <button type="button" className="command-button" onClick={() => onChange(shuffledSeed(field.definition))} title="Pick a new random number for a different result"><Shuffle size={13} /> Shuffle</button>
    </div>
  );
}

function AppNumericControl(props: AppFieldControlProps) {
  const { field, value, onChange } = props;
  if (isSeedInput(field.name, field.definition)) return <SeedControl {...{ field, value, onChange }} />;
  const numericField = { ...field.definition, name: field.name };
  const presets = numberPresets(numericField);
  if (presets && (field.definition.minimum === undefined || field.definition.maximum === undefined)) {
    return <NumberPresetEditor field={numericField} presets={presets} value={value} onChange={onChange} />;
  }
  return <AppNumberControl {...props} />;
}

function AppFieldInput(props: AppFieldControlProps) {
  const { field } = props;
  const { definition, label, locked } = field;
  const type = portTypeKey(definition.type);
  const isPrompt = promptField(field);

  return (
    <label className={`app-field t-${type} ${isPrompt ? 'is-prompt' : ''}`}>
      <div className="app-field-head">
        <span className="app-field-label">{isPrompt ? <Sparkles size={13} /> : null}{label}{definition.required ? <em>*</em> : null}</span>
        <small>{locked ? 'locked' : friendlyType(definition.type)}</small>
      </div>
      <AppFieldControl {...props} />
      {definition.description && !locked ? <small className="app-field-hint">{definition.description}</small> : null}
    </label>
  );
}
