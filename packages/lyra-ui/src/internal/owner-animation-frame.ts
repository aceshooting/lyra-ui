interface PendingOwnerFrame {
  owner: Window;
  handle?: number;
  timer?: ReturnType<Window['setTimeout']>;
  resolve(current: boolean): void;
}

/** Runs `callback` on the next animation frame, or via a zero-delay timer when hidden/headless. */
export function scheduleFrameOrHidden(
  doc: Document | null | undefined,
  callback: () => void,
): () => void {
  const view = doc?.defaultView;
  if (!view) {
    let active = true;
    queueMicrotask(() => { if (active) callback(); });
    return () => { active = false; };
  }
  if (doc.hidden || typeof view.requestAnimationFrame !== 'function') {
    const timer = view.setTimeout(callback, 0);
    return () => view.clearTimeout(timer);
  }
  const frame = view.requestAnimationFrame(callback);
  return () => view.cancelAnimationFrame(frame);
}

/** Resolves on the next animation frame, or via a zero-delay timer when the document is hidden. */
export function afterFrameOrHidden(doc: Document | null | undefined): Promise<void> {
  return new Promise<void>((resolve) => {
    scheduleFrameOrHidden(doc, resolve);
  });
}

/** Settles owner-realm animation-frame waits when a host moves or disconnects. */
export class OwnerAnimationFrameWaiter {
  private readonly pending = new Set<PendingOwnerFrame>();

  constructor(private readonly host: HTMLElement) {}

  wait(): Promise<boolean> {
    const doc = this.host.ownerDocument;
    const owner = doc.defaultView;
    if (!owner || !this.host.isConnected) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const frame: PendingOwnerFrame = { owner, resolve };
      this.pending.add(frame);
      const finish = (): void => {
        if (!this.pending.delete(frame)) return;
        resolve(this.host.isConnected && this.host.ownerDocument.defaultView === owner);
      };
      if (doc.hidden || typeof owner.requestAnimationFrame !== 'function') {
        frame.timer = owner.setTimeout(finish, 0);
      } else {
        frame.handle = owner.requestAnimationFrame(finish);
      }
    });
  }

  cancel(): void {
    const frames = [...this.pending];
    this.pending.clear();
    for (const frame of frames) {
      if (frame.handle !== undefined) frame.owner.cancelAnimationFrame(frame.handle);
      if (frame.timer !== undefined) frame.owner.clearTimeout(frame.timer);
      frame.resolve(false);
    }
  }
}
