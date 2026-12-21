/**
 * Reading a turn's events for `<lr-live-chat>`, and what keeps a streaming answer cheap: text reaches
 * the transcript at most once per frame, and a list rebuilt on every render keeps its identity while
 * its entries stay the same, so the control bound to it does no work.
 */
import { orAborted } from './time-limit.js';
import type { LiveWireEvent } from './types.js';

/** The event that ends a turn. */
type FinalEvent = Extract<LiveWireEvent, { type: 'done' | 'error' }>;

/** Longest wait for streamed text while the page draws no frames, as in a hidden tab. */
const NO_FRAME_WAIT_MS = 100;

/** Collects streamed text and hands it over once per frame. */
class FrameText {
  private text = '';
  private frame?: number;
  private timer?: number;

  constructor(private readonly view: Window, private readonly apply: (text: string) => void) {}

  add(text: string): void {
    this.text += text;
    if (this.frame !== undefined) return;
    const flush = (): void => this.flush();
    this.frame = this.view.requestAnimationFrame(flush);
    this.timer = this.view.setTimeout(flush, NO_FRAME_WAIT_MS);
  }

  /** Hand over the waiting text now, so it stays ahead of the event that follows it. */
  flush(): void {
    const { text } = this;
    this.drop();
    if (text) this.apply(text);
  }

  /** Forget the waiting text. */
  drop(): void {
    if (this.frame !== undefined) this.view.cancelAnimationFrame(this.frame);
    this.view.clearTimeout(this.timer);
    this.frame = this.timer = undefined;
    this.text = '';
  }
}

/** Who hears of a turn's events. */
export interface TurnListener {
  signal: AbortSignal;
  /** The window whose frames pace the text. */
  view: Window;
  /** Each event before the final one. */
  onEvent(event: LiveWireEvent): void;
  /** Once: the final event, or undefined when the stream broke off or was aborted. */
  onEnd(event: FinalEvent | undefined): void;
  /** What still follows the final event; a browser-mode store reports there. */
  onLate(event: LiveWireEvent): void;
}

/** Read one turn. It ends with its final event, however long the stream stays open after it. */
export async function readTurn(open: () => AsyncIterable<LiveWireEvent>, o: TurnListener): Promise<void> {
  const text = new FrameText(o.view, piece => o.onEvent({ type: 'text', text: piece }));
  let events: AsyncIterator<LiveWireEvent> | undefined;
  let final: FinalEvent | undefined;
  let failed = false;
  try {
    events = open()[Symbol.asyncIterator]();
    while (!final) {
      const next = await orAborted(events.next(), o.signal);
      if (!next || next.done || o.signal.aborted) break;
      const event = next.value;
      if (event.type === 'text') {
        text.add(event.text);
        continue;
      }
      text.flush();
      if (event.type === 'done' || event.type === 'error') final = event;
      else o.onEvent(event);
    }
  } catch {
    failed = true;
  }
  text.drop();
  o.onEnd(failed ? { type: 'error', code: 'failed' } : final);
  try {
    if (failed || !final) await events?.return?.();
    else for (let next = await events!.next(); !next.done; next = await events!.next()) o.onLate(next.value);
  } catch {
    // The turn already has its outcome.
  }
}

/** Returns the list last kept under `name` while `list` has the same entries, else `list`. */
export type KeepList = <T>(name: string, list: T[]) => T[];

/** A `KeepList` with its own memory; entries are compared as JSON. */
export function listKeeper(): KeepList {
  const kept = new Map<string, { entries: string; list: unknown[] }>();
  return <T>(name: string, list: T[]): T[] => {
    const entries = JSON.stringify(list);
    const last = kept.get(name);
    if (last?.entries === entries) return last.list as T[];
    kept.set(name, { entries, list });
    return list;
  };
}
