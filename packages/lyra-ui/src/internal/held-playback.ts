/**
 * A play request made before a server-rendered player has hydrated. It starts once the held first
 * update is done, unless it was canceled, a newer request took its place or the player holds another
 * source by then; in that case it resolves without playing.
 */
export class HeldPlayback {
  private request?: { readonly source: string };

  /** `source` identifies what the player would play now. */
  constructor(private readonly source: () => string) {}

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
