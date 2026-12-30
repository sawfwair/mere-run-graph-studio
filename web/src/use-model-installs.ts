import { useCallback, useEffect, useRef, useState } from 'react';

import { failedModelPull } from './model-install';
import type { StudioRuntime } from './runtime';
import type { CommandDocument, JsonValue, ModelPull } from './types';
import type { PushToast } from './use-toasts';

export interface InstallOptions { acceptLicense: boolean; allowUnsupported: boolean }

interface InstallSheet {
  model: string;
  preflight: CommandDocument<JsonValue> | null;
  preflightError: string | null;
  pull: ModelPull | null;
  starting: boolean;
}

export interface ModelInstalls {
  /** The model under review, or null while the sheet is closed. */
  sheet: InstallSheet | null;
  /** The model in the sheet while its download hasn't started, else null. */
  reviewing: string | null;
  begin: (model: string) => void;
  confirm: (options: InstallOptions) => void;
  close: () => void;
  /** True while this model is downloading, whether or not its sheet is open. */
  pulling: (model: string) => boolean;
}

/**
 * Reviews and installs models. The sheet shows one model at a time, while pulls
 * keep running and still notify after it closes. Each model has one watcher, and
 * updates for a model the sheet is not showing never reach the sheet.
 */
export function useModelInstalls({ runtime, enabled, titleFor, onInstalled, pushToast }: {
  runtime: StudioRuntime;
  enabled: boolean;
  titleFor: (model: string) => string;
  onInstalled: () => void | Promise<void>;
  pushToast: PushToast;
}): ModelInstalls {
  const [sheet, setSheet] = useState<InstallSheet | null>(null);
  const watches = useRef(new Map<string, AbortController>());
  // The last update for each running pull, so its sheet can be reopened midway.
  const latest = useRef(new Map<string, ModelPull>());
  useEffect(() => {
    const active = watches.current;
    return () => { for (const controller of active.values()) controller.abort(); };
  }, []);

  /** Changes the sheet only while it still shows this model. */
  const update = useCallback((model: string, change: Partial<InstallSheet>) => {
    setSheet((current) => (current?.model === model ? { ...current, ...change } : current));
  }, []);

  const begin = useCallback((model: string) => {
    if (!enabled) return;
    const running = watches.current.has(model) ? latest.current.get(model) ?? null : null;
    setSheet({ model, preflight: null, preflightError: null, pull: running, starting: false });
    if (running) return;
    void runtime.modelPreflight(model)
      .then((preflight) => update(model, { preflight }))
      .catch((error: unknown) => update(model, { preflightError: error instanceof Error ? error.message : String(error) }));
  }, [enabled, runtime, update]);

  const close = useCallback(() => setSheet(null), []);
  const pulling = useCallback((model: string) => watches.current.has(model), []);

  const model = sheet?.model;
  const confirm = useCallback((options: InstallOptions) => {
    if (!model) return;
    update(model, { starting: true, pull: null });
    watches.current.get(model)?.abort();
    const controller = new AbortController();
    watches.current.set(model, controller);
    const finish = () => {
      if (watches.current.get(model) !== controller) return;
      watches.current.delete(model);
      latest.current.delete(model);
    };
    const settle = (pull: ModelPull): boolean => {
      latest.current.set(model, pull);
      update(model, { pull, starting: false });
      if (pull.state === 'installed') {
        finish();
        void onInstalled();
        pushToast('success', 'Model installed', titleFor(model));
      } else if (pull.state === 'failed') {
        finish();
        pushToast('error', 'Installation failed', pull.detail ?? titleFor(model));
      }
      return pull.state === 'installed' || pull.state === 'failed';
    };
    const follow = async () => {
      const started = await runtime.startModelPull(model, options);
      if (controller.signal.aborted || settle(started)) return;
      await runtime.watchModelPull(model, (pull) => { if (!controller.signal.aborted) settle(pull); }, controller.signal);
    };
    void follow()
      .catch((error: unknown) => { if (!controller.signal.aborted) settle(failedModelPull(model, error)); })
      .finally(finish);
  }, [model, onInstalled, pushToast, runtime, titleFor, update]);

  const reviewing = sheet && !sheet.pull && !sheet.starting ? sheet.model : null;
  return { sheet, reviewing, begin, confirm, close, pulling };
}
