import { Cpu, Download } from 'lucide-react';
import type { ReactElement } from 'react';

import { formatBytes } from '../model-install';
import { modelTitle, pickDownload, pickInstalled, suitableModels, type ModelGuide, type ModelPreferences } from '../model-guide';
import { modelFieldFor } from '../models';
import type { CatalogEntry } from '../types';

/** The model one step will use, and whether it still has to be downloaded. */
export interface StepModel {
  entry: CatalogEntry;
  model: string;
  choices: string[];
  downloadBytes: number | null;
  missing: boolean;
}

export interface ModelChoice {
  guide: ModelGuide;
  /** Null while the target has not reported its models. */
  installed: string[] | null;
  preferences: ModelPreferences;
  onPreferModel: (kind: string, model: string) => void;
}

export function stepModel(entry: CatalogEntry, { guide, installed, preferences }: Omit<ModelChoice, 'onPreferModel'>): StepModel | null {
  if (!installed || !modelFieldFor(entry)) return null;
  const model = pickInstalled(entry, installed, guide, preferences[entry.kind]);
  if (model) return { entry, model, choices: suitableModels(entry, installed, guide), downloadBytes: null, missing: false };
  const download = pickDownload(entry, guide);
  return download ? { entry, model: download.id, choices: [], downloadBytes: download.downloadBytes, missing: true } : null;
}

export function StepModelRow({ step, labelled, guide, onPreferModel }: { step: StepModel; labelled: boolean } & Pick<ModelChoice, 'guide' | 'onPreferModel'>): ReactElement {
  const title = modelTitle(guide, step.model);
  const label = labelled ? `${step.entry.title} with` : 'Made with';
  if (step.missing) {
    const size = formatBytes(step.downloadBytes);
    return <span className="starter-model missing"><Download size={12} /> <span>{labelled ? `${step.entry.title} needs` : 'Needs'} <b>{title}</b>{size ? `, a ${size} download` : ''}</span></span>;
  }
  if (step.choices.length < 2) return <span className="starter-model"><Cpu size={12} /> {label} <b>{title}</b></span>;
  return (
    <label className="starter-model"><Cpu size={12} /> {label}
      <select value={step.model} aria-label={`Model for ${step.entry.title}`} onChange={(event) => onPreferModel(step.entry.kind, event.target.value)}>
        {step.choices.map((id) => <option key={id} value={id}>{modelTitle(guide, id)}</option>)}
      </select>
    </label>
  );
}
