import { Fragment, useEffect, useMemo, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Cpu, Download, HardDrive, Loader2, X } from 'lucide-react';

import type { ModelProfile } from '../model-guide';
import { formatBytes, pullFraction, summarizeModelPreflight, type ModelPreflightSummary } from '../model-install';
import type { UnreadPlace } from '../model-places';
import type { CommandDocument, ModelPull } from '../types';
import { UnreadPlacesNote } from './UnreadPlacesNote';

export interface ModelInstallSheetProps {
  model: string;
  title: string;
  /** What the model is for, and its size when the preflight cannot say yet. */
  profile: ModelProfile | undefined;
  /** Where this model may already be, if mere.run could look there. */
  unreadPlaces: readonly UnreadPlace[];
  onCheckModels: () => Promise<void>;
  /** A run starts by itself once this model is installed. */
  runsNext: boolean;
  scope: 'local' | 'cloud';
  /** Preflight document, or null while it is still loading. */
  preflight: CommandDocument | null;
  preflightError: string | null;
  /** Live pull record once install has started, else null. */
  pull: ModelPull | null;
  /** True while the start request is in flight. */
  starting: boolean;
  onConfirm: (options: { acceptLicense: boolean; allowUnsupported: boolean }) => void;
  onClose: () => void;
}

const ACTIVE_STATES = new Set(['preparing', 'downloading', 'installing']);

interface InstallChoice {
  acceptLicense: boolean;
  allowUnsupported: boolean;
}

function ProgressIcon({ done, failed }: { done: boolean; failed: boolean }): ReactElement {
  if (done) return <CheckCircle2 size={16} />;
  if (failed) return <AlertTriangle size={16} />;
  return <Loader2 size={16} className="spin" />;
}

function progressTitle(pull: ModelPull): string {
  if (pull.state === 'installed') return 'Installed';
  if (pull.state === 'failed') return 'Installation failed';
  if (pull.state === 'preparing') return 'Preparing installation';
  return pull.state === 'installing' ? 'Finishing installation' : 'Downloading';
}

function ProgressBar({ fraction, visible }: { fraction: number | null; visible: boolean }): ReactElement | null {
  if (!visible) return null;
  return <div className={`model-install-bar ${fraction === null ? 'indeterminate' : ''}`}>
    <span style={fraction === null ? undefined : { width: `${Math.max(3, fraction * 100)}%` }} />
  </div>;
}

function ProgressDetail({ pull, visible }: { pull: ModelPull; visible: boolean }): ReactElement | null {
  if (pull.total_bytes && pull.received_bytes !== null && visible) {
    return <span className="model-install-detail">
      {formatBytes(pull.received_bytes)} / {formatBytes(pull.total_bytes)}
    </span>;
  }
  return pull.detail ? <span className="model-install-detail" title={pull.detail}>{pull.detail}</span> : null;
}

function InstallProgress({ pull }: { pull: ModelPull }): ReactElement {
  const done = pull.state === 'installed';
  const failed = pull.state === 'failed';
  const fraction = pullFraction(pull.received_bytes, pull.total_bytes, pull.percent);
  const percentLabel = fraction === null ? null : `${Math.round(fraction * 100)}%`;
  const showProgress = !done && !failed;
  return (
    <div className={`model-install-progress ${pull.state}`}>
      <div className="model-install-progress-head">
        <span className="model-install-progress-icon"><ProgressIcon done={done} failed={failed} /></span>
        <strong>{progressTitle(pull)}</strong>
        {percentLabel && showProgress ? <span className="model-install-pct">{percentLabel}</span> : null}
      </div>
      <ProgressBar fraction={fraction} visible={showProgress} />
      <ProgressDetail pull={pull} visible={showProgress} />
    </div>
  );
}

interface ChoiceProps {
  summary: ModelPreflightSummary;
  choice: InstallChoice;
  onChoice: (choice: InstallChoice) => void;
}

function TermsChoice({ summary, choice, onChoice }: ChoiceProps): ReactElement | null {
  if (!summary.usageTerms.length) return null;
  return (
    <label className="model-install-check">
      <input type="checkbox" checked={choice.acceptLicense} onChange={(event) => onChoice({ ...choice, acceptLicense: event.target.checked })} />
      <span>
        I have read and accept this model’s terms:
        {summary.usageTerms.map((term) => (
          <Fragment key={term.text}> {term.text}{term.url ? <small className="model-install-terms-url">{term.url}</small> : null}</Fragment>
        ))}
      </span>
    </label>
  );
}

function HardwareChoice({ summary, choice, onChoice }: ChoiceProps): ReactElement | null {
  if (summary.supported) return null;
  return (
    <label className="model-install-check">
      <input type="checkbox" checked={choice.allowUnsupported} onChange={(event) => onChoice({ ...choice, allowUnsupported: event.target.checked })} />
      <span>Install it even though it isn’t verified on this hardware.</span>
    </label>
  );
}

function PreflightSummary({ summary, profile, choice, onChoice }: ChoiceProps & { profile: ModelProfile | undefined }): ReactElement {
  // The engine's own summary counts downloads and blockers; the model's says what it is for.
  const about = summary.cloud ? summary.summary : profile?.summary;
  const downloadBytes = summary.downloadBytes ?? profile?.downloadBytes ?? null;
  return (
    <div className="model-install-body">
      {about ? <p className="model-install-summary">{about}</p> : null}
      {summary.installed ? <p className="model-install-summary"><CheckCircle2 size={14} /> Model installed.</p> : null}
      <div className="model-install-facts">
        {downloadBytes ? <span className="model-install-fact"><Download size={13} /> {formatBytes(downloadBytes)} download</span> : null}
        {summary.availableBytes !== null ? <span className="model-install-fact"><HardDrive size={13} /> {formatBytes(summary.availableBytes)} free</span> : null}
      </div>
      {summary.blockers.map((blocker) => (
        <p className="model-install-blocker" key={blocker}><AlertTriangle size={14} /> {blocker}</p>
      ))}
      {summary.notes.map((note) => <p className="model-install-note" key={note}>{note}</p>)}
      <TermsChoice summary={summary} choice={choice} onChoice={onChoice} />
      <HardwareChoice summary={summary} choice={choice} onChoice={onChoice} />
    </div>
  );
}

function InstallBody({ title, profile, pull, preflightError, summary, choice, onChoice }: {
  title: string;
  profile: ModelProfile | undefined;
  pull: ModelPull | null;
  preflightError: string | null;
  summary: ModelPreflightSummary | null;
  choice: InstallChoice;
  onChoice: (choice: InstallChoice) => void;
}): ReactElement {
  if (pull) return <InstallProgress pull={pull} />;
  if (preflightError) return <div className="model-install-body"><p className="model-install-blocker"><AlertTriangle size={14} /> {preflightError}</p></div>;
  if (!summary) return <div className="model-install-body loading"><Loader2 size={18} className="spin" /> <span>Checking {title}</span></div>;
  return <PreflightSummary summary={summary} profile={profile} choice={choice} onChoice={onChoice} />;
}

function confirmTitle(model: string, termsUnmet: boolean, hardBlocked: boolean): string {
  if (termsUnmet) return 'To install this model, accept the usage terms';
  if (hardBlocked) return 'To install this model, resolve the reported issue';
  return `Install ${model}`;
}

function InstallActions({ model, pull, installing, starting, disabled, termsUnmet, hardBlocked, choice, onConfirm, onClose }: {
  model: string;
  pull: ModelPull | null;
  installing: boolean;
  starting: boolean;
  disabled: boolean;
  termsUnmet: boolean;
  hardBlocked: boolean;
  choice: InstallChoice;
  onConfirm: (choice: InstallChoice) => void;
  onClose: () => void;
}): ReactElement {
  const done = pull?.state === 'installed';
  const failed = pull?.state === 'failed';
  if (done || failed) {
    return <footer className="model-install-actions">
      {failed ? <button className="command-button subtle" onClick={() => onConfirm(choice)}>Try again</button> : null}
      <button className="command-button" onClick={onClose}>Done</button>
    </footer>;
  }
  if (installing) {
    return <footer className="model-install-actions">
      <span className="model-install-hint">You can keep working while this downloads.</span>
      <button className="command-button" onClick={onClose}>Continue in background</button>
    </footer>;
  }
  return <footer className="model-install-actions">
    <button className="command-button subtle" onClick={onClose} disabled={starting}>Cancel</button>
    <button
      className="command-button primary"
      onClick={() => onConfirm(choice)}
      disabled={disabled}
      title={confirmTitle(model, termsUnmet, hardBlocked)}
    >
      {starting ? <Loader2 size={13} className="spin" /> : <Download size={13} />} Install
    </button>
  </footer>;
}

function installDisabled(
  starting: boolean,
  summary: ModelPreflightSummary | null,
  termsUnmet: boolean,
  unsupportedBlocked: boolean,
  hardBlocked: boolean,
): boolean {
  return starting || !summary || termsUnmet || unsupportedBlocked || hardBlocked;
}

function installGuards(summary: ModelPreflightSummary | null, choice: InstallChoice, starting: boolean) {
  const termsUnmet = Boolean(summary?.usageTerms.length) && !choice.acceptLicense;
  const unsupportedBlocked = Boolean(summary && !summary.supported && !choice.allowUnsupported);
  const hardBlocked = Boolean(summary?.blocked);
  return {
    termsUnmet,
    hardBlocked,
    disabled: installDisabled(starting, summary, termsUnmet, unsupportedBlocked, hardBlocked),
  };
}

export function ModelInstallSheet(props: ModelInstallSheetProps): ReactElement {
  const { model, title, profile, unreadPlaces, onCheckModels, runsNext, scope, preflight, preflightError, pull, starting, onConfirm, onClose } = props;
  const summary = useMemo(
    () => (preflight ? summarizeModelPreflight(model, preflight) : null),
    [model, preflight],
  );
  const [acceptLicense, setAcceptLicense] = useState(false);
  const [allowUnsupported, setAllowUnsupported] = useState(false);

  const installing = pull !== null && ACTIVE_STATES.has(pull.state);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const choice = { acceptLicense, allowUnsupported };
  const guards = installGuards(summary, choice, starting);
  const setChoice = (next: InstallChoice) => {
    setAcceptLicense(next.acceptLicense);
    setAllowUnsupported(next.allowUnsupported);
  };

  return createPortal(
    <div
      className="model-install-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={`Install ${title}`}
      onMouseDown={onClose}
    >
      <div className="model-install-sheet" onMouseDown={(event) => event.stopPropagation()}>
        <header className="model-install-head">
          <span className="model-install-badge"><Cpu size={16} /></span>
          <div className="model-install-title">
            <strong>{title}</strong>
            <small>{title === model ? '' : `${model} · `}{scope === 'cloud' ? 'Install on your fleet' : 'Install on this computer'}</small>
          </div>
          <button className="icon-button small" onClick={onClose} aria-label="Close model installation"><X size={16} /></button>
        </header>

        <InstallBody
          title={title}
          profile={profile}
          pull={pull}
          preflightError={preflightError}
          summary={summary}
          choice={choice}
          onChoice={setChoice}
        />
        {pull ? null : <UnreadPlacesNote places={unreadPlaces} onCheckAgain={onCheckModels} />}
        {runsNext && pull?.state !== 'failed' ? <p className="model-install-next">Your workflow starts as soon as this is installed.</p> : null}
        <InstallActions
          model={model}
          pull={pull}
          installing={installing}
          starting={starting}
          disabled={guards.disabled}
          termsUnmet={guards.termsUnmet}
          hardBlocked={guards.hardBlocked}
          choice={choice}
          onConfirm={onConfirm}
          onClose={onClose}
        />
      </div>
    </div>,
    document.body,
  );
}
