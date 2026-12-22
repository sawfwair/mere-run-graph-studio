import type { JsonObject, JsonValue, RunEvent } from './types';

// Each model names its stages in its own way, such as `loadingEncoder`,
// `encoding-text`, or `loading_models`. People see one short set of phrases.

const PHRASES: readonly [RegExp, string][] = [
  [/\bvae\b|decod|upsampl|vocod|finish/, 'Finishing up'],
  [/sav(e|ing)|writ(e|ing)|encoding (video|audio)|mux/, 'Saving'],
  [/(encod|process|read).*(reference|keyframe|image|source|audio)|analy/, 'Reading your reference'],
  [/(encod|build|read).*(text|prompt|lyric)|tokeniz|embedding/, 'Reading your prompt'],
  [/load|prepar|start|material|interpolat|inject|warm|quantiz/, 'Loading the model'],
  [/score|plan/, 'Writing the score'],
  [/semantic/, 'Composing'],
  [/acoustic|perform/, 'Performing'],
  [/denois|sampl|generat|window|chunk|frame|stem/, 'Generating'],
];

function words(phase: string): string {
  return phase.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().trim();
}

export function phaseLabel(phase: string): string {
  const plain = words(phase);
  const phrase = PHRASES.find(([pattern]) => pattern.test(plain))?.[1];
  return phrase ?? plain.charAt(0).toUpperCase() + plain.slice(1);
}

const numeric = (value: JsonValue | undefined): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

export interface StepCount { current: number; total: number }

// These phases write until they are done, and their total is only a limit.
const openEnded = ({ phase }: JsonObject): boolean => typeof phase === 'string' && /score|plan|semantic|token/.test(phase);

export function stepCount(progress: JsonObject): StepCount | undefined {
  if (openEnded(progress)) return undefined;
  const current = numeric(progress.current);
  const total = numeric(progress.total);
  return current !== undefined && total !== undefined && total > 0 && current >= 0 && current <= total ? { current, total } : undefined;
}

export function progressFraction(progress: JsonObject): number | undefined {
  if (openEnded(progress)) return undefined;
  const steps = stepCount(progress);
  const ratio = numeric(progress.fraction) ?? (steps ? steps.current / steps.total : undefined);
  return ratio !== undefined && ratio >= 0 && ratio <= 1 ? ratio : undefined;
}

/** Where the counting of steps began, so later steps can be timed against it. */
export interface Pace { phase: string | undefined; step: number; at: number }

/** Restarts whenever the phase changes or a second pass counts from the beginning. */
export function nextPace(previous: Pace | undefined, phase: string | undefined, steps: StepCount | undefined, at: number): Pace | undefined {
  if (!steps || !Number.isFinite(at)) return undefined;
  const continues = previous && previous.phase === phase && steps.current >= previous.step;
  return continues ? previous : { phase, step: steps.current, at };
}

/** Seconds until the last step, or nothing before two steps have been timed. */
export function secondsLeft(pace: Pace | undefined, steps: StepCount | undefined, at: number): number | undefined {
  if (!pace || !steps || steps.current - pace.step < 2) return undefined;
  const perStep = (at - pace.at) / 1000 / (steps.current - pace.step);
  return Math.max(0, perStep * (steps.total - steps.current));
}

/** Rounded so that it reads as the estimate it is. */
export function timeLeftLabel(seconds: number): string {
  if (seconds < 8) return 'a few seconds left';
  if (seconds < 55) return `about ${Math.ceil(seconds / 5) * 5} s left`;
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 90 ? `about ${minutes} min left` : `about ${Math.round(minutes / 60)} h left`;
}

const progressOf = (event: RunEvent): JsonObject | undefined => (typeof event.progress === 'object' ? event.progress : undefined);

const phaseOf = (event: RunEvent): string | undefined => {
  const phase = progressOf(event)?.phase;
  return typeof phase === 'string' ? phase : undefined;
};

/** A run's history without the ticking: each stage of a node appears once, as far as it got. */
export function timelineEvents(events: readonly RunEvent[]): RunEvent[] {
  const latest = new Map<string, RunEvent>();
  const stage = (event: RunEvent): string => `${event.node_id ?? ''}/${phaseOf(event) ?? ''}`;
  for (const event of events) if (event.type === 'node_progress') latest.set(stage(event), event);
  return events.filter((event) => event.type !== 'node_progress' || latest.get(stage(event)) === event);
}

/** What happened and to which node, such as "clip · Generating 8 of 8". */
export function timelineLabel(event: RunEvent): string {
  const steps = stepCount(progressOf(event) ?? {});
  const phase = phaseOf(event);
  const what = event.message ?? (phase ? phaseLabel(phase) : event.phase ?? event.state);
  return [event.node_id, steps ? `${what ?? ''} ${steps.current} of ${steps.total}`.trim() : what].filter(Boolean).join(' · ');
}
