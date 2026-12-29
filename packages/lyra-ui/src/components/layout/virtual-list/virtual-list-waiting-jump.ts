import { AfterRender } from '../../../internal/after-render.js';

type Host = ConstructorParameters<typeof AfterRender>[0] & {
  readonly activeItemId: unknown;
  readonly scrollElement?: unknown;
};

/** A jump that waits for the render of new data, until the reader or the page asks for another position. */
export class WaitingJump {
  readonly #afterRender: AfterRender;
  /** What the call started from. */
  #origin?: { top: number; readonly activeItemId: unknown; readonly scrollElement: unknown } | undefined;

  constructor(
    private readonly host: Host,
    private readonly position: () => { readonly top: number; readonly max: number } | null | undefined,
  ) {
    this.#afterRender = new AfterRender(host);
  }

  run(jump: () => void): void {
    const { activeItemId, isUpdatePending, scrollElement } = this.host;
    const origin = isUpdatePending ? { top: this.position()?.top ?? 0, activeItemId, scrollElement } : undefined;
    const done = () => { this.#origin = undefined; };
    this.#afterRender.run(() => {
      const replaced = this.#replaced;
      done();
      if (!replaced) jump();
    }, done);
    this.#origin = origin;
  }

  cancel(): void {
    this.#afterRender.cancel();
  }

  /** The list has moved its scroller itself, which is no newer request. */
  accept(): void {
    if (this.#origin) this.#origin.top = this.position()?.top ?? 0;
  }

  cancelIfReplaced(): void {
    if (this.#replaced) this.cancel();
  }

  get #replaced(): boolean {
    const origin = this.#origin;
    if (!origin) return false;
    const { top = 0, max = 0 } = this.position() ?? {};
    // The browser itself moves a scroller whose content has become shorter.
    return Math.abs(top - Math.min(origin.top, max)) > 1 ||
      origin.activeItemId !== this.host.activeItemId ||
      origin.scrollElement !== this.host.scrollElement;
  }
}
