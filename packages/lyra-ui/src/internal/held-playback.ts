import type { ReactiveElement } from 'lit';

/**
 * A play request made before a server-rendered player has hydrated. It starts once the held first
 * update is done, unless it was canceled, a newer request took its place or the player holds another
 * source by then; in that case it resolves without playing.
 */
export class HeldPlayback {
  private request?: { readonly source: unknown };

  /** `source` identifies what the player would play now. */
  constructor(private readonly source: () => unknown) {}

  /** Whether a request for the current source is waiting. */
  get pending(): boolean {
    return this.request !== undefined && this.request.source === this.source();
  }

  /** Drops the waiting request, for a pause or a removed player. */
  cancel(): void {
    this.request = undefined;
  }

  /** Runs `start` after `held`. */
  async after(held: Promise<unknown>, start: () => Promise<void> | void): Promise<void> {
    const request = { source: this.source() };
    this.request = request;
    let wanted = false;
    try {
      await held;
    } finally {
      if (this.request === request) {
        wanted = this.pending;
        this.cancel();
      }
    }
    if (wanted) return start();
  }
}

/** Renders a player that has not rendered yet in the caller's task, so that a play request finds its
 *  media element. Returns a promise only while that first update has to wait, for its code or a style
 *  sheet say. `applying` tells that the update is running, `schedule` starts it. */
export function commitFirstUpdate(
  player: ReactiveElement,
  applying: boolean,
  schedule: () => void | Promise<unknown>,
): Promise<unknown> | undefined {
  if (
    player.hasUpdated || applying || !player.isConnected || !player.isUpdatePending ||
    player.hasAttribute('defer-hydration')
  ) return undefined;
  const held = schedule();
  return player.hasUpdated || !held ? undefined : held;
}
