import { useMemo, useState, type ReactElement } from 'react';
import { AudioWaveform, Clapperboard, Download, FolderOpen, Image as ImageIcon, MessageSquareQuote, Music, Plus, RotateCw, SlidersHorizontal, Sparkles, Video, Workflow } from 'lucide-react';

import type { GalleryExample } from '../gallery';
import type { UnreadPlace } from '../model-places';
import { shortcutLabel } from '../platform';
import { recentProjects } from '../project-paths';
import { starterGoals, type StarterGoal } from '../starters';
import { formatRelativeTime } from '../ui';
import type { CatalogEntry, ProjectSummary, TemplateEntry } from '../types';
import { ExampleGallery } from './Gallery';
import { StepModelRow, stepModel, type ModelChoice } from './StepModels';
import { UnreadPlacesNote } from './UnreadPlacesNote';

const GOAL_ICONS: Record<StarterGoal['id'], ReactElement> = {
  image: <ImageIcon size={15} />,
  video: <Video size={15} />,
  'image-video': <Clapperboard size={15} />,
  music: <Music size={15} />,
  speech: <MessageSquareQuote size={15} />,
  sfx: <AudioWaveform size={15} />,
};

interface ModelPlaces {
  /** Where installed models may be that mere.run could not read. */
  unreadPlaces: readonly UnreadPlace[];
  onCheckModels: () => Promise<void>;
}

interface StartScreenProps extends ModelChoice, ModelPlaces {
  catalog: CatalogEntry[];
  health: 'connecting' | 'ready' | 'error';
  busy: boolean;
  projects: ProjectSummary[];
  templates: TemplateEntry[];
  /** Files can be dropped straight onto the canvas in the desktop app. */
  canDropFiles: boolean;
  examples: GalleryExample[];
  onExample: (example: GalleryExample) => void;
  onStart: (goal: StarterGoal, prompt: string, run: boolean, models: Record<string, string>) => void;
  onAddNode: () => void;
  onOpen: () => void;
  onOpenProject: (path: string) => void;
  onLoadTemplate: (id: string) => void;
  onReconnect: () => void;
}

function GoalPicker({ goals, goal, onGoal }: { goals: StarterGoal[]; goal: StarterGoal; onGoal: (id: StarterGoal['id']) => void }) {
  return (
    <div className="starter-goals" role="radiogroup" aria-label="What to make">
      {goals.map((candidate) => (
        <button key={candidate.id} type="button" role="radio" aria-checked={candidate.id === goal.id} title={candidate.description}
          className={candidate.id === goal.id ? 'active' : ''} onClick={() => onGoal(candidate.id)}>
          {GOAL_ICONS[candidate.id]} {candidate.title}
        </button>
      ))}
    </div>
  );
}

function PromptStarter({ goals, busy, onStart, unreadPlaces, onCheckModels, ...choice }: { goals: StarterGoal[]; busy: boolean; onStart: StartScreenProps['onStart'] } & ModelChoice & ModelPlaces) {
  const [goalId, setGoalId] = useState(goals[0].id);
  const [prompt, setPrompt] = useState('');
  const goal = goals.find((candidate) => candidate.id === goalId) ?? goals[0];
  const ready = Boolean(prompt.trim()) && !busy;
  const steps = goal.steps.map((entry) => stepModel(entry, choice)).filter((step) => step !== null);
  const needsDownload = steps.some((step) => step.missing);
  const start = (run: boolean) => onStart(goal, prompt, run, Object.fromEntries(steps.map((step) => [step.entry.kind, step.model])));
  return (
    <form className="starter" onSubmit={(event) => { event.preventDefault(); if (ready) start(true); }}>
      <GoalPicker goals={goals} goal={goal} onGoal={setGoalId} />
      <div className="starter-prompt">
        <textarea rows={3} value={prompt} placeholder={goal.placeholder} aria-label={goal.id === 'speech' ? 'Words to read aloud' : 'Describe what to make'}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
            // The page shortcut would run the empty canvas behind this form.
            event.preventDefault();
            event.stopPropagation();
            if (ready) start(true);
          }} />
        <div className="starter-actions">
          <div className="starter-models">
            {steps.length
              ? steps.map((step) => <StepModelRow key={step.entry.kind} step={step} labelled={steps.length > 1} guide={choice.guide} onPreferModel={choice.onPreferModel} />)
              : <span className="starter-model">{goal.description}</span>}
          </div>
          <button className="command-button" type="button" disabled={busy} onClick={() => start(false)} title="Create the workflow without running it"><SlidersHorizontal size={13} /> Set up first</button>
          <button className="command-button primary" type="submit" disabled={!ready} title={needsDownload ? 'Review the download, then generate' : `Create the workflow and run it (${shortcutLabel('mod+enter')})`}>
            {needsDownload ? <><Download size={13} /> Get model and generate</> : <><Sparkles size={13} /> Generate</>}
          </button>
        </div>
      </div>
      {needsDownload ? <UnreadPlacesNote places={unreadPlaces} onCheckAgain={onCheckModels} /> : null}
    </form>
  );
}

function StarterArea({ catalog, health, busy, guide, installed, preferences, unreadPlaces, onCheckModels, onPreferModel, onStart, onReconnect, onAddNode }: StartScreenProps) {
  const goals = useMemo(() => starterGoals(catalog), [catalog]);
  if (goals.length) return <PromptStarter {...{ goals, busy, guide, installed, preferences, unreadPlaces, onCheckModels, onPreferModel, onStart }} />;
  if (health === 'connecting') return <p className="starter-status" role="status"><span className="app-spinner" /> Finding out what this computer can make</p>;
  if (health === 'error') {
    return <div className="starter-status error" role="status"><p>Graph Studio can’t reach mere.run, so it doesn’t know which nodes are available.</p>
      <button className="command-button" onClick={onReconnect}><RotateCw size={13} /> Try again</button></div>;
  }
  return <div className="starter-status"><p>Add nodes and connect them to build a workflow.</p>
    <button className="command-button primary" onClick={onAddNode}><Plus size={14} /> Add a node</button></div>;
}

function StartList({ title, items }: { title: string; items: { id: string; title: string; detail: string; run: () => void }[] }) {
  if (!items.length) return null;
  return (
    <section className="start-list" aria-label={title}>
      <h3>{title}</h3>
      {items.map((item) => (
        <button key={item.id} onClick={item.run}><Workflow size={14} /><span><strong>{item.title}</strong><small>{item.detail}</small></span></button>
      ))}
    </section>
  );
}

/** What an empty canvas shows: say what to make, or pick up where you left off. */
export function StartScreen(props: StartScreenProps): ReactElement {
  const { examples, onExample, projects, templates, canDropFiles, onAddNode, onOpen, onOpenProject, onLoadTemplate } = props;
  const recents = useMemo(() => recentProjects(projects, 3), [projects]);
  return (
    <div className="start-screen">
      <div className="start-card">
        <h2>What do you want to make?</h2>
        <StarterArea {...props} />
        <div className="start-more">
          <button className="command-button subtle" onClick={onAddNode}><Plus size={13} /> Build it node by node</button>
          <button className="command-button subtle" onClick={onOpen}><FolderOpen size={13} /> Open a workflow</button>
        </div>
        {canDropFiles ? <p className="start-note">You can also drop images, videos, or audio here to start from them.</p> : null}
        <ExampleGallery examples={examples} onOpen={onExample} />
        <div className="start-lists">
          <StartList title="Recent" items={recents.map((project) => ({
            id: project.path, title: project.name, detail: `Saved ${formatRelativeTime(project.modified_at)}`, run: () => onOpenProject(project.path),
          }))} />
          <StartList title="Templates" items={templates.slice(0, 3).map((template) => ({
            id: template.id, title: template.title, detail: template.description, run: () => onLoadTemplate(template.id),
          }))} />
        </div>
      </div>
    </div>
  );
}
