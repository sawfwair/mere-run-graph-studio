import { ArrowRight, Check, Lock, RotateCcw, Sparkles, Square, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import type { AskChange, AskProposal } from '../ask';
import { formatBytes } from '../model-install';
import { modelTitle, pickDownload } from '../model-guide';
import type { AskController } from '../use-ask';
import { useModelGuide } from '../use-models';
import { ElapsedTime } from './CanvasRunBar';

interface AskPanelProps {
  ask: AskController;
  ideas: string[];
  /** A run on this computer comes first; the answer waits for it. */
  runActive: boolean;
  canInstall: boolean;
  onInstall: (model: string) => void;
  onChooseModel: (model: string) => void;
  onUndo: () => void;
  onRun: () => void;
  onClose: () => void;
}

function Change({ change }: { change: AskChange }): ReactElement {
  return <li className={change.part ? 'part' : undefined}>
    <strong>{change.title}</strong>
    {change.before === undefined ? null : <del>{change.before}</del>}
    {change.after === undefined ? null : <ins>{change.after}</ins>}
  </li>;
}

function Proposal({ proposal, onApply, onDiscard }: { proposal: AskProposal; onApply: () => void; onDiscard: () => void }): ReactElement {
  const { changes, skipped, summary } = proposal;
  const count = changes.filter((change) => !change.part).length;
  return <div className="ask-answer" role="status">
    <p>{summary || (changes.length ? 'Here is what I would change.' : 'There was nothing to change.')}</p>
    {changes.length ? <ul className="ask-changes" aria-label="Suggested changes">
      {changes.map((change, index) => <Change key={`${change.nodeId}-${index}`} change={change} />)}
    </ul> : null}
    {skipped.length ? <details className="ask-skipped">
      <summary>{skipped.length === 1 ? 'One suggestion didn’t fit' : `${skipped.length} suggestions didn’t fit`}</summary>
      <ul>{skipped.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
    </details> : null}
    <div className="ask-actions">
      <button className="command-button subtle" onClick={onDiscard}>{changes.length ? 'Discard' : 'Ask something else'}</button>
      {changes.length ? <button className="command-button primary" onClick={onApply}><Check size={14} /> Apply {count === 1 ? 'change' : `${count} changes`}</button> : null}
    </div>
  </div>;
}

function Working({ ask, runActive }: { ask: AskController; runActive: boolean }): ReactElement | null {
  if (ask.phase.status !== 'working') return null;
  return <div className="ask-answer" role="status">
    <blockquote>{ask.phase.instruction}</blockquote>
    <progress className="progress-line" aria-label="Working on it" />
    {!runActive && ask.models.length > 1 ? <p className="ask-slow">Some models answer more slowly. To try another, stop and choose one below.</p> : null}
    <div className="ask-actions">
      <span className="ask-waiting">{runActive ? 'Starts when your run finishes' : 'Working on it'} <ElapsedTime start={ask.phase.startedAt} active /></span>
      <button className="command-button" onClick={ask.stop}><Square size={11} /> Stop</button>
    </div>
  </div>;
}

function Applied({ ask, onUndo, onRun }: Pick<AskPanelProps, 'ask' | 'onUndo' | 'onRun'>): ReactElement | null {
  if (ask.phase.status !== 'applied') return null;
  return <div className="ask-applied" role="status">
    <span><Check size={14} /> {ask.canUndo ? 'Changed' : 'Change applied'}</span>
    {ask.canUndo ? <button className="command-button subtle" onClick={() => { onUndo(); ask.reset(); }}><RotateCcw size={13} /> Undo</button> : null}
    <button className="command-button" onClick={onRun}>Run it</button>
  </div>;
}

function AskForm({ ask, ideas }: Pick<AskPanelProps, 'ask' | 'ideas'>): ReactElement {
  const failed = ask.phase.status === 'failed' ? ask.phase : null;
  const [text, setText] = useState(failed?.instruction ?? '');
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { field.current?.focus(); }, []);
  return <form className="ask-form" onSubmit={(event) => { event.preventDefault(); ask.submit(text); }}>
    {failed ? <p className="ask-failed" role="alert">{failed.message}</p> : null}
    <textarea ref={field} aria-label="What would you like to change?" placeholder="What would you like to change?" rows={3} value={text}
      onChange={(event) => setText(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
        event.preventDefault();
        ask.submit(text);
      }} />
    <div className="ask-actions">
      <div className="ask-ideas">{ideas.map((idea) => <button key={idea} type="button" onClick={() => ask.submit(idea)}>{idea}</button>)}</div>
      <button className="command-button primary" type="submit" disabled={!text.trim()} aria-label="Ask"><ArrowRight size={16} /></button>
    </div>
  </form>;
}

function NeedsModel({ ask, canInstall, onInstall }: Pick<AskPanelProps, 'ask' | 'canInstall' | 'onInstall'>): ReactElement {
  const guide = useModelGuide();
  const offer = canInstall && ask.entry ? pickDownload(ask.entry, guide) : null;
  return <div className="ask-answer">
    <p>Say what you want in your own words, such as “Make it moodier, then animate it”. This needs a text model on this computer.</p>
    {offer ? <div className="ask-actions">
      <button className="command-button primary" onClick={() => onInstall(offer.id)}>Get {offer.title}{offer.downloadBytes ? ` · ${formatBytes(offer.downloadBytes)}` : ''}</button>
    </div> : null}
  </div>;
}

function Answerer({ ask, onChooseModel }: Pick<AskPanelProps, 'ask' | 'onChooseModel'>): ReactElement | null {
  const guide = useModelGuide();
  if (!ask.model) return null;
  return <footer>
    <span><Lock size={12} /> Answered on this computer</span>
    <select aria-label="Model that answers" value={ask.model} disabled={ask.phase.status === 'working'} onChange={(event) => onChooseModel(event.target.value)}>
      {ask.models.map((id) => <option key={id} value={id}>{modelTitle(guide, id)}</option>)}
    </select>
  </footer>;
}

function AskBody({ ask, ideas, runActive, onUndo, onRun }: AskPanelProps): ReactElement {
  if (ask.phase.status === 'working') return <Working ask={ask} runActive={runActive} />;
  if (ask.proposal) return <Proposal proposal={ask.proposal} onApply={ask.apply} onDiscard={ask.reset} />;
  return <>
    <Applied ask={ask} onUndo={onUndo} onRun={onRun} />
    <AskForm key={ask.phase.status} ask={ask} ideas={ideas} />
  </>;
}

/** Changing the workflow in words, beside the canvas or the app. */
export function AskPanel(props: AskPanelProps): ReactElement {
  const { ask, onClose, onChooseModel } = props;
  return <aside className="ask-panel" aria-label="Ask for a change" onKeyDown={(event) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    onClose();
  }}>
    <header>
      <strong><Sparkles size={15} /> Ask for a change</strong>
      <button className="icon-button small" onClick={onClose} title="Close" aria-label="Close ask"><X size={15} /></button>
    </header>
    {ask.model ? <AskBody {...props} /> : <NeedsModel {...props} />}
    <Answerer ask={ask} onChooseModel={onChooseModel} />
  </aside>;
}
