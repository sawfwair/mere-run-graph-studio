import { useCallback, useMemo, useRef, useState } from 'react';

import { answeringModel, askRequest, parseReply, proposeChanges, type AskContext, type AskProposal } from './ask';
import { documentKey } from './history';
import { suitableModels } from './model-guide';
import type { StudioRuntime } from './runtime';
import type { CatalogEntry, JsonObject, StudioDocument } from './types';

// Asking for a change, from the question to the applied edit. One request at a
// time, nothing changes until the person applies it, and applying is one undo step.

type Phase =
  | { status: 'ready' }
  | { status: 'working'; instruction: string; startedAt: string }
  | { status: 'answered'; instruction: string; reply: JsonObject }
  | { status: 'failed'; instruction: string; message: string }
  | { status: 'applied'; summary: string; key: string };

/** The saved choice of who answers, kept apart from the models workflow steps use. */
export const ASK_PREFERENCE = 'studio.ask';
/** The node whose models can answer. */
const TEXT_KIND = 'text.generate';

interface AskOptions {
  runtime: StudioRuntime;
  document: StudioDocument;
  latestDocument: () => StudioDocument;
  context: AskContext;
  selectedNodeIds: readonly string[];
  /** Models on this computer, wherever the workflow itself will run. */
  localModels: readonly string[];
  preferred: string | undefined;
  onApply: (proposal: AskProposal) => void;
}

export interface AskController {
  phase: Phase;
  proposal: AskProposal | null;
  /** The text step from the catalog, for finding a model to install. */
  entry: CatalogEntry | undefined;
  models: string[];
  model: string | null;
  /** The applied change is still the latest one, so undo takes back exactly that. */
  canUndo: boolean;
  submit: (instruction: string) => void;
  stop: () => void;
  apply: () => void;
  reset: () => void;
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error)).replace(/^Error: /, '');

export function useAsk({ runtime, document, latestDocument, context, selectedNodeIds, localModels, preferred, onApply }: AskOptions): AskController {
  const [phase, setPhase] = useState<Phase>({ status: 'ready' });
  const request = useRef(0);
  const entry = context.catalog.find((candidate) => candidate.kind === TEXT_KIND);
  const models = useMemo(() => suitableModels(entry, localModels, context.guide), [context.guide, entry, localModels]);
  const model = entry ? answeringModel(entry, localModels, context.guide, preferred) : null;

  const submit = useCallback((instruction: string) => {
    if (!runtime.ask || !model || !instruction.trim()) return;
    request.current += 1;
    const current = request.current;
    const settle = (next: Phase) => { if (request.current === current) setPhase(next); };
    setPhase({ status: 'working', instruction, startedAt: new Date().toISOString() });
    runtime.ask({ model, ...askRequest(latestDocument(), instruction, context, selectedNodeIds) }).then(({ cancelled, reply }) => {
      if (cancelled) return settle({ status: 'ready' });
      const parsed = parseReply(reply);
      return settle(parsed
        ? { status: 'answered', instruction, reply: parsed }
        : { status: 'failed', instruction, message: 'The answer didn’t make sense. Try asking in other words.' });
    }).catch((error: unknown) => settle({ status: 'failed', instruction, message: reason(error) }));
  }, [context, latestDocument, model, runtime, selectedNodeIds]);

  const reset = useCallback(() => {
    request.current += 1;
    setPhase({ status: 'ready' });
  }, []);

  const stop = useCallback(() => {
    reset();
    void runtime.cancelAsk?.();
  }, [reset, runtime]);

  // Worked out again whenever the workflow changes, so what is shown is always
  // what applying would do now, even after edits made while waiting.
  const proposal = useMemo(
    () => (phase.status === 'answered' ? proposeChanges(document, phase.reply, context) : null),
    [context, document, phase],
  );

  const apply = useCallback(() => {
    if (!proposal?.changes.length) return;
    onApply(proposal);
    setPhase({ status: 'applied', summary: proposal.summary, key: documentKey(proposal.document) });
  }, [onApply, proposal]);

  const canUndo = phase.status === 'applied' && documentKey(document) === phase.key;
  return { phase, proposal, entry, models, model, canUndo, submit, stop, apply, reset };
}
