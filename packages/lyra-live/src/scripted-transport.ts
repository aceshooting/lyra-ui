/**
 * The scripted transport: a branching choice tree answers every turn, with no model and no key.
 * It wraps lyra-gen's `createScriptedConversation`, so revisions, supersession of stale builds,
 * back/restart and scenario controls behave exactly as in a lyra-gen scripted surface. A prompt
 * picks one of the current step's choices by `choiceId`, by label, else by id; the host's `step` function supplies the
 * (already localized) reply, the dashboard title and the view of each step.
 */
import {
  createScriptedConversation,
  type LyraGenScriptedBuildContext,
  type LyraGenScriptedBuildResult,
  type LyraGenScriptedChoice,
  type LyraGenScriptedControls,
  type LyraGenScriptedConversation,
  type LyraGenScriptedPath,
  type LyraGenScriptedStep,
  type LyraGenScriptedTree,
} from '@aceshooting/lyra-gen/scripted-conversation.js';
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import type { LiveSendRequest, LiveTransport } from './transport-types.js';
import type { JsonValue, LiveErrorCode, LiveMessage, LiveWireEvent } from './types.js';

/** What the host's `step` function receives besides the path and the controls. */
export type ScriptedStepContext = LyraGenScriptedBuildContext;

/** One step's output: the reply text, the dashboard title and a view body or patch, or `null` for an empty canvas (for example a start that only offers choices). */
export interface ScriptedStepResult {
  reply: string;
  title: string;
  view: LyraGenScriptedBuildResult;
}

/** A choice of the current step as the element shows it (a suggestion chip). */
export interface ScriptedChoice {
  id: string;
  label: string;
}

/** Options for `scriptedTransport`. */
export interface ScriptedTransportOptions<TCopy = unknown> {
  tree: LyraGenScriptedTree<TCopy>;
  catalog: LyraGenCatalog;
  /** Build one step. Aborted (`ctx.signal`) when a later navigation supersedes it. */
  step(path: LyraGenScriptedPath, controls: LyraGenScriptedControls, ctx: ScriptedStepContext): Promise<ScriptedStepResult> | ScriptedStepResult;
  /** A choice's chip label, different for each choice of a step. Default: the choice's `copy` when it is a string, else `copy.label`, else its id. */
  label?(choice: LyraGenScriptedChoice<TCopy>, step: LyraGenScriptedStep<TCopy>): string;
  /** Simulated thinking time before a reply, in milliseconds; default 650. */
  thinkMs?: number;
  /** Surface id of the views; default `'lyra-live'`. */
  surfaceId?: string;
  /** Initial scenario controls. */
  controls?: LyraGenScriptedControls;
  /** Whether entering a step resets the controls to its own (`'reset'`) or keeps them (`'keep'`, default). */
  controlsOnNavigate?: 'keep' | 'reset';
}

/** The outcome of a navigation outside a turn (`back`, `restart`, `setControls`); `view` is null for an empty step. */
export type ScriptedNavigation = { ok: true; reply: string; title: string; view: JsonValue } | { ok: false; code: LiveErrorCode };

/** The scripted transport plus its navigation surface. */
export interface ScriptedTransport<TCopy = unknown> extends LiveTransport {
  readonly mode: 'scripted';
  /** The current step's choices, in tree order; empty at the end of a branch. */
  choices(): ScriptedChoice[];
  /** Whether `back()` can undo a choice. */
  canGoBack(): boolean;
  /** The current scenario control values. */
  controls(): LyraGenScriptedControls;
  /** Undo the latest choice and rebuild that step; `request` when at the start. */
  back(signal?: AbortSignal): Promise<ScriptedNavigation>;
  /** Return to (or show) the start step. */
  restart(signal?: AbortSignal): Promise<ScriptedNavigation>;
  /** Merge scenario control values and rebuild the current step. */
  setControls(values: LyraGenScriptedControls, signal?: AbortSignal): Promise<ScriptedNavigation>;
  /**
   * The lyra-gen controller, for hosts that bind it to an `lr-gen-view` with
   * `connectScriptedConversation` (focus restoration) or report `markRendered`.
   */
  readonly conversation: LyraGenScriptedConversation<TCopy>;
}

type Outcome = { ok: true; title: string; reply: string; view: JsonValue } | { ok: false; code: LiveErrorCode };

const USAGE = { input: 0, output: 0 };

function defaultLabel(choice: LyraGenScriptedChoice<unknown>): string {
  const copy = choice.copy;
  if (typeof copy === 'string' && copy) return copy;
  if (typeof copy === 'object' && copy !== null && typeof (copy as { label?: unknown }).label === 'string') return (copy as { label: string }).label;
  return choice.id;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return Promise.resolve();
  return new Promise(resolve => {
    const timer = setTimeout(done, ms);
    function done(): void {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done, { once: true });
  });
}

const normalize = (text: string): string => text.trim().toLocaleLowerCase();

/**
 * Create a scripted transport. Throws a `TypeError` for an invalid tree: it needs 3 to 256
 * reachable steps, each with 2 to 16 choices or none (see lyra-gen `validateScriptedTree`). A turn yields `text` (the step's reply), `dashboard` (none for an empty step) and `done`; a prompt
 * matching no choice yields `request`, a step that fails to build yields `failed`, and an aborted
 * or failed turn returns the conversation to the step it started from, unless a later navigation
 * already moved it.
 */
export function scriptedTransport<TCopy = unknown>(o: ScriptedTransportOptions<TCopy>): ScriptedTransport<TCopy> {
  /** The copy of the latest unsuperseded build, which is the one that commits. */
  let copy = { reply: '', title: '' };
  const thinkMs = typeof o.thinkMs === 'number' && Number.isFinite(o.thinkMs) ? Math.min(Math.max(o.thinkMs, 0), 10_000) : 650;
  const conversation = createScriptedConversation<TCopy>({
    tree: o.tree,
    catalog: o.catalog,
    surfaceId: o.surfaceId ?? 'lyra-live',
    ...(o.controls ? { controls: o.controls } : {}),
    ...(o.controlsOnNavigate ? { controlsOnNavigate: o.controlsOnNavigate } : {}),
    buildStep: async (path, controls, ctx) => {
      const result = await o.step(path, controls, ctx);
      if (!ctx.signal.aborted) copy = { reply: String(result.reply ?? ''), title: String(result.title ?? '') };
      return result.view;
    },
  });
  const label = (choice: LyraGenScriptedChoice<TCopy>): string => (o.label ? o.label(choice, conversation.snapshot.step) : defaultLabel(choice));

  /** Wait until the build started by the latest transition settles; a later transition supersedes it. */
  const settle = (signal: AbortSignal | undefined): Promise<Outcome> => {
    const generation = conversation.snapshot.generation;
    return new Promise(resolve => {
      let unsubscribe = (): void => {};
      const finish = (outcome: Outcome): void => {
        unsubscribe();
        signal?.removeEventListener('abort', onAbort);
        resolve(outcome);
      };
      const onAbort = (): void => finish({ ok: false, code: 'aborted' });
      const check = (): boolean => {
        const snapshot = conversation.snapshot;
        if (snapshot.status === 'disposed' || snapshot.generation !== generation) finish({ ok: false, code: 'aborted' });
        else if (snapshot.status === 'error') finish({ ok: false, code: 'failed' });
        else if (snapshot.status === 'ready') finish({ ok: true, ...copy, view: (snapshot.document ?? null) as unknown as JsonValue });
        else return false;
        return true;
      };
      if (signal?.aborted) return onAbort();
      if (check()) return;
      signal?.addEventListener('abort', onAbort, { once: true });
      unsubscribe = conversation.subscribe(() => void check());
    });
  };

  const navigate = async (start: () => string, signal?: AbortSignal): Promise<ScriptedNavigation> => {
    if (signal?.aborted) return { ok: false, code: 'aborted' };
    if (start() !== 'accepted') return { ok: false, code: 'request' };
    // Control values set before the first step was shown are stored only; show the start step with them.
    if (conversation.snapshot.status === 'idle') conversation.restart();
    return settle(signal);
  };

  return {
    mode: 'scripted',
    conversation,
    choices: () => conversation.snapshot.choices.map(choice => ({ id: choice.id, label: label(choice) })),
    canGoBack: () => conversation.snapshot.canGoBack,
    controls: () => conversation.snapshot.controls,
    back: signal => navigate(() => conversation.back(), signal),
    restart: signal => navigate(() => conversation.restart(), signal),
    setControls: (values, signal) => navigate(() => conversation.setControls(values), signal),
    async *send(r: LiveSendRequest, signal: AbortSignal): AsyncIterable<LiveWireEvent> {
      if (signal.aborted) {
        yield { type: 'error', code: 'aborted' };
        return;
      }
      const text = typeof r.prompt === 'string' ? r.prompt.trim() : '';
      const prompt = normalize(text);
      const { choices } = conversation.snapshot;
      // The picked choice, then the label as it reads: two may differ only in case (`MW` and `mW`), and
      // the id of another choice may read the same.
      let choice = choices.find(c => c.id === r.choiceId);
      if (!choice && prompt) {
        const labels = choices.map(c => label(c).trim());
        const read = labels.indexOf(text);
        choice = choices[read < 0 ? labels.findIndex(entry => normalize(entry) === prompt) : read] ?? choices.find(c => normalize(c.id) === prompt);
      }
      if (!choice) {
        yield { type: 'error', code: 'request' };
        return;
      }
      const before = conversation.snapshot.path;
      if (conversation.choose(choice.id) !== 'accepted') {
        yield { type: 'error', code: 'request' };
        return;
      }
      const { generation } = conversation.snapshot;
      const [outcome] = await Promise.all([settle(signal), sleep(thinkMs, signal)]);
      const superseded = conversation.snapshot.generation !== generation;
      if (!outcome.ok || signal.aborted || superseded) {
        // Return to the step the turn started from, so the chips match the transcript. A restart()
        // or back() called meanwhile has already chosen another step.
        if (!superseded) conversation.goTo(before);
        yield { type: 'error', code: !signal.aborted && !superseded && !outcome.ok ? outcome.code : 'aborted' };
        return;
      }
      if (outcome.reply) yield { type: 'text', text: outcome.reply };
      if (outcome.view) yield { type: 'dashboard', title: outcome.title, view: outcome.view };
      const history: LiveMessage[] = [...r.history, { role: 'user', parts: [{ type: 'text', text: r.prompt }] }];
      if (outcome.reply) history.push({ role: 'assistant', parts: [{ type: 'text', text: outcome.reply }] });
      yield { type: 'done', provider: 'scripted', model: 'scripted', usage: { ...USAGE }, usageSource: 'browser', stopReason: 'end', history };
    },
  };
}
