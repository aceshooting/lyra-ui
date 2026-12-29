/** The settings of the activity display of `<lr-live-chat>`; the display itself loads with the first question. */
import type { LyraLiveStringKey } from './localization.js';

/** What shows while a reply is awaited: the headline with the steps, the headline alone, a typing indicator, or nothing. */
export type LiveActivityMode = 'steps' | 'line' | 'dots' | 'none';
/** What stays of the steps and the reasoning once the reply begins: a closed list, an open one, or nothing. */
export type LiveActivityAfter = 'collapse' | 'open' | 'hide';

/** Where a tool step stands. */
export type LiveStepState = 'running' | 'done' | 'error';

export interface ActivitySettings {
  mode: LiveActivityMode;
  after: LiveActivityAfter;
  rows: number;
  reasoningLines: number;
  time: boolean;
}

export const ACTIVITY_MODES: readonly LiveActivityMode[] = ['steps', 'line', 'dots', 'none'];
export const ACTIVITY_AFTER: readonly LiveActivityAfter[] = ['collapse', 'open', 'hide'];
export const ACTIVITY_ROWS = 4;
export const REASONING_LINES = 3;

/** `value` when it is one of `values`, else the first of them. */
export const oneOf = <T extends string>(values: readonly T[], value: unknown): T => values.find(known => known === value) ?? values[0]!;

/** `value` as a whole number from `min` to 10, else `fallback`. */
export const countUpToTen = (value: unknown, min: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(10, Math.max(min, Math.round(value))) : fallback;

/** The question was sent and no word of the reply has arrived. */
export const isWaiting = (turn: { readonly status: 'running' | 'done'; readonly reply: string }): boolean => turn.status === 'running' && !turn.reply;

export const STEP_KEYS: Record<LiveStepState, LyraLiveStringKey> = {
  running: 'liveStepRunning',
  done: 'liveStepDone',
  error: 'liveStepError',
};
