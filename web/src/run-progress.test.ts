import { describe, expect, it } from 'vitest';

import { nodeExecution } from './canvas-execution';
import { phaseLabel, timeLeftLabel, timelineEvents, timelineLabel } from './run-progress';
import type { RunEvent, StudioRun } from './types';

function run(events: RunEvent[]): StudioRun {
  return {
    id: 'run-1', executor: 'local', run_directory: '', state: 'running', created_at: '2026-12-22T10:00:00Z', updated_at: '2026-12-22T10:00:00Z',
    exit_code: null, result: null, stderr: '', remote_reference: null, events,
  };
}

function step(second: number, phase: string, current?: number, total?: number): RunEvent {
  return {
    sequence: second, type: 'node_progress', node_id: 'generate', state: 'running',
    created_at: new Date(Date.UTC(2026, 11, 22, 10, 0, second)).toISOString(),
    progress: current === undefined || total === undefined ? { phase } : { phase, current, total, unit: 'steps', fraction: current / total },
  };
}

const progressOf = (...events: RunEvent[]) => nodeExecution(run(events), ['generate']).generate;

describe('phaseLabel', () => {
  it('puts every engine stage in the same plain words', () => {
    // Stage names from mere.run 1.0's image, video, speech, sound, and music commands.
    expect(Object.fromEntries([
      'loadingEncoder', 'loadingTransformer', 'loading_models', 'materializing-transformer-bf16', 'encodingText', 'encoding-text', 'buildingPrompt',
      'encodingReferenceImages', 'encoding-keyframes', 'preprocessingReference', 'denoising', 'sampling', 'generating', 'loadingVAE', 'decoding-video',
      'saving', 'score', 'semantic', 'acoustic',
    ].map((stage) => [stage, phaseLabel(stage)]))).toEqual({
      loadingEncoder: 'Loading the model', loadingTransformer: 'Loading the model', loading_models: 'Loading the model',
      'materializing-transformer-bf16': 'Loading the model', encodingText: 'Reading your prompt', 'encoding-text': 'Reading your prompt',
      buildingPrompt: 'Reading your prompt', encodingReferenceImages: 'Reading your reference', 'encoding-keyframes': 'Reading your reference',
      preprocessingReference: 'Reading your reference', denoising: 'Generating', sampling: 'Generating', generating: 'Generating',
      loadingVAE: 'Finishing up', 'decoding-video': 'Finishing up', saving: 'Saving', score: 'Writing the score', semantic: 'Composing', acoustic: 'Performing',
    });
  });

  it('shows an unknown stage in readable form', () => {
    expect(phaseLabel('fooBar_baz')).toBe('Foo bar baz');
  });
});

describe('time left', () => {
  it('waits for two timed steps, then projects the rest at that pace', () => {
    expect(progressOf(step(0, 'denoising', 1, 16), step(3, 'denoising', 2, 16)).secondsLeft).toBeUndefined();
    const timed = progressOf(step(0, 'denoising', 1, 16), step(3, 'denoising', 2, 16), step(6, 'denoising', 3, 16));
    expect(timed).toMatchObject({ phase: 'denoising', steps: { current: 3, total: 16 }, fraction: 3 / 16, secondsLeft: 39 });
  });

  it('starts again for a second pass and forgets it in the next phase', () => {
    const first = [step(0, 'denoising', 1, 8), step(2, 'denoising', 4, 8), step(5, 'denoising', 8, 8)];
    expect(progressOf(...first, step(6, 'denoising', 1, 3)).secondsLeft).toBeUndefined();
    const decoding = progressOf(...first, step(7, 'decoding'));
    expect(decoding).toMatchObject({ phase: 'decoding' });
    expect(decoding.fraction ?? decoding.steps ?? decoding.secondsLeft).toBeUndefined();
  });

  it('does not count toward a limit that a phase rarely reaches', () => {
    const writing = progressOf(step(0, 'score', 1, 4096), step(3, 'score', 60, 4096), step(6, 'score', 82, 4096));
    expect(writing.phase).toBe('score');
    expect(writing.fraction ?? writing.steps ?? writing.secondsLeft).toBeUndefined();
  });

  it('rounds to something believable', () => {
    expect([3, 12, 39, 58, 200, 7200].map(timeLeftLabel)).toEqual([
      'a few seconds left', 'about 15 s left', 'about 40 s left', 'about 1 min left', 'about 3 min left', 'about 2 h left',
    ]);
  });

  it('lists each stage once in the run history, as far as it got', () => {
    const tick = (sequence: number, phase: string, current?: number): RunEvent => ({
      type: 'node_progress', node_id: 'clip', sequence, state: 'running', progress: current === undefined ? { phase } : { phase, current, total: 8 },
    });
    const history = timelineEvents([
      { type: 'node_started', node_id: 'clip', sequence: 0, state: 'running' },
      tick(1, 'loadingModel'), tick(2, 'denoising', 0), tick(3, 'denoising', 5), tick(4, 'denoising', 8), tick(5, 'decodingVideo'),
      { type: 'run_finished', sequence: 6, state: 'finished' },
    ]);
    expect(history.map((event) => `${event.sequence}: ${timelineLabel(event)}`)).toEqual([
      '0: clip · running', '1: clip · Loading the model', '4: clip · Generating 8 of 8', '5: clip · Finishing up', '6: finished',
    ]);
  });
});
