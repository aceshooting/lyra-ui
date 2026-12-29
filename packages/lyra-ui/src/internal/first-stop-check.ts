import { scheduleFrameOrHidden } from './owner-animation-frame.js';

/**
 * A first render chooses its tab stop by attributes alone; this checks the rendered styles once the
 * browser has computed them for the frame. `check` returns false while it cannot judge yet, for
 * example because the host is not connected; the next request then tries again.
 */
export class FirstStopCheck {
  private cancel?: () => void;
  private done = false;

  constructor(private readonly check: () => boolean) {}

  /** `renew` asks for another check after one that has run, for a stop that was chosen anew. */
  request(doc: Document, renew = false): void {
    if (renew) this.done = false;
    if (this.done) return;
    this.cancel?.();
    this.cancel = scheduleFrameOrHidden(doc, () => {
      // Set first: the check may move the stop, which asks again.
      this.done = true;
      this.done = this.check();
    });
  }
}
