/** One capture-phase `pointerdown` listener on the host's current document. Binding again for the
 *  same document keeps the existing listener; presses after a disconnect or a move to another
 *  document are ignored. */
export class DocumentPointerListener {
  document?: Document;
  listener?: (event: PointerEvent) => void;

  constructor(
    private readonly host: Element,
    private readonly handler: (event: PointerEvent) => void,
  ) {}

  bind(): void {
    const doc = this.host.ownerDocument;
    if (this.document === doc && this.listener) return;
    this.unbind();
    const listener = (event: PointerEvent): void => {
      if (this.listener === listener && this.host.isConnected && this.host.ownerDocument === doc) this.handler(event);
    };
    this.document = doc;
    this.listener = listener;
    doc.addEventListener('pointerdown', listener, true);
  }

  unbind(): void {
    if (this.document && this.listener) this.document.removeEventListener('pointerdown', this.listener, true);
    this.document = undefined;
    this.listener = undefined;
  }
}

/** Options for {@link listenUntilPointerEnd}. */
export interface PointerEndListenOptions {
  /** `true` captures every listener. `'end'` captures only the end of the press, so content that stops
   *  the release cannot hide it, while a move that content handles and stops stays with that content. */
  capture?: boolean | 'end';
  passive?: boolean;
  /** Also treats `lostpointercapture` as an end of the press. */
  lostCapture?: boolean;
  /** Further listeners (for example `pointermove`) bound and released together with the end listeners. */
  extra?: Readonly<Record<string, (event: Event) => void>>;
}

/**
 * Binds `pointerup` and `pointercancel` (optionally `lostpointercapture`) on `target` as one set,
 * calling `onEnd` for each. The returned release removes every listener, is idempotent, and may be
 * called from inside `onEnd`.
 */
export function listenUntilPointerEnd(
  target: EventTarget,
  onEnd: (event: PointerEvent) => void,
  options: PointerEndListenOptions = {},
): () => void {
  const passive = options.passive ?? false;
  const endOptions = { capture: !!options.capture, passive };
  const extraOptions = { capture: options.capture === true, passive };
  const end = (event: Event): void => onEnd(event as PointerEvent);
  const bound: Array<[string, (event: Event) => void, AddEventListenerOptions]> = [];
  for (const type of ['pointerup', 'pointercancel', ...(options.lostCapture ? ['lostpointercapture'] : [])]) {
    bound.push([type, end, endOptions]);
  }
  for (const [type, listener] of Object.entries(options.extra ?? {})) bound.push([type, listener, extraOptions]);
  for (const args of bound) target.addEventListener(...args);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    for (const args of bound) target.removeEventListener(...args);
  };
}
