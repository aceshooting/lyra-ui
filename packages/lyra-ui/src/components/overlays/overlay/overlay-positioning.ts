import { attributeOf, childrenOf, localNameOf, shadowRootOf } from '../../../internal/safe-dom-read.js';

/** Bounded node walk budget when checking slotted content for pending custom-element updates. */
const MAX_CONTENT_SCAN_NODES = 64;
/** Maximum number of follow-up passes for nested custom elements mounted by an outer update. */
const MAX_UPDATE_PASSES = 3;
/** Safety bound (ms) so a never-resolving custom-element `updateComplete` cannot stall reveal. */
const MAX_CONTENT_WAIT_MS = 120;

interface PendingContentUpdates {
  readonly promises: Promise<unknown>[];
  readonly needsMicrotask: boolean;
}

interface UpdateAwareElement extends Element {
  readonly isUpdatePending?: unknown;
  readonly updateComplete?: unknown;
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    typeof (value as PromiseLike<unknown>).then === 'function'
  );
}

function collectPendingContentUpdates(host: Element): PendingContentUpdates {
  const promises: Promise<unknown>[] = [];
  let needsMicrotask = false;
  const queue: Element[] = [];
  for (const child of host.children) {
    if (attributeOf(child, 'slot') === 'trigger') continue;
    queue.push(child);
  }
  let visited = 0;
  while (queue.length > 0 && visited < MAX_CONTENT_SCAN_NODES) {
    const element = queue.shift()!;
    visited += 1;
    if (localNameOf(element).includes('-')) {
      const shadow = shadowRootOf(element);
      const candidate = element as UpdateAwareElement;
      if ('isUpdatePending' in candidate) {
        if (candidate.isUpdatePending === true && isThenable(candidate.updateComplete)) {
          promises.push(Promise.resolve(candidate.updateComplete).catch(() => {}));
        }
      } else if (isThenable(candidate.updateComplete)) {
        promises.push(Promise.resolve(candidate.updateComplete).catch(() => {}));
      } else if (!shadow && element.childNodes.length === 0) {
        // An empty custom element without `updateComplete` may populate asynchronously on a
        // microtask right after being appended before `showAt()`.
        needsMicrotask = true;
      }
      if (shadow) {
        for (const shadowChild of shadow.children) {
          if (visited + queue.length >= MAX_CONTENT_SCAN_NODES) break;
          queue.push(shadowChild);
        }
      }
    }
    for (const child of childrenOf(element)) {
      if (visited + queue.length >= MAX_CONTENT_SCAN_NODES) break;
      queue.push(child);
    }
  }
  return { promises, needsMicrotask };
}

export interface PendingContentWaitHandle {
  readonly ready: Promise<void>;
  cancel(): void;
}

/** Read-only check for whether slotted custom elements have pending asynchronous renders. */
export function hasPendingContentUpdates(host: Element): boolean {
  const initial = collectPendingContentUpdates(host);
  return initial.promises.length > 0 || initial.needsMicrotask;
}

/**
 * Checks whether slotted custom elements inside `host` have pending asynchronous renders before
 * initial placement. Returns `null` synchronously when content is already settled so synchronous
 * popovers incur zero extra microtask or timer overhead.
 */
export function waitForPendingContentUpdates(host: Element): PendingContentWaitHandle | null {
  const initial = collectPendingContentUpdates(host);
  if (initial.promises.length === 0 && !initial.needsMicrotask) return null;

  let cancelled = false;
  let timerId: number | undefined;
  let settleTimeout: (() => void) | undefined;
  const view = host.ownerDocument.defaultView;

  const clearTimer = (): void => {
    if (timerId !== undefined) {
      view?.clearTimeout(timerId);
      timerId = undefined;
    }
  };

  const timeoutPromise = new Promise<void>((resolve) => {
    settleTimeout = resolve;
    if (view) {
      timerId = view.setTimeout(() => {
        timerId = undefined;
        resolve();
      }, MAX_CONTENT_WAIT_MS);
    }
  });

  const settleAllPasses = async (): Promise<void> => {
    let pending = initial;
    for (let pass = 0; pass < MAX_UPDATE_PASSES; pass += 1) {
      if (cancelled) return;
      if (pending.promises.length > 0) {
        await Promise.all(pending.promises);
      } else if (pending.needsMicrotask) {
        await Promise.resolve();
      } else {
        return;
      }
      if (cancelled) return;
      pending = collectPendingContentUpdates(host);
      if (pending.promises.length === 0) return;
    }
  };

  const ready = Promise.race([settleAllPasses(), timeoutPromise]).finally(clearTimer);

  return {
    ready,
    cancel: () => {
      cancelled = true;
      clearTimer();
      settleTimeout?.();
    },
  };
}

/**
 * A surface whose mapped default sits flush against its anchor (`<lr-dropdown>`) measures
 * `distance` to the tip of a shown arrow rather than to its panel edge, so that flush default
 * touches the anchor instead of the arrow covering it. The rotated square is centred on the
 * panel's padding edge, so its tip lies half a diagonal out, less the panel's own border.
 */
export function computeArrowTipAllowance(
  host: Element,
  defaultDistance: number,
  rendersArrow: boolean,
  arrowElement: HTMLElement | null,
  popup: HTMLElement,
): number {
  if (defaultDistance !== 0 || !rendersArrow || !arrowElement) return 0;
  const square = Math.max(arrowElement.offsetWidth, arrowElement.offsetHeight);
  const view = host.ownerDocument.defaultView;
  const border = view ? Number.parseFloat(view.getComputedStyle(popup).borderTopWidth) || 0 : 0;
  return Math.max(0, square * Math.SQRT1_2 - border);
}

/**
 * Marks whether the tooltip's active scroll container actually overflows by more than 1px (ignoring
 * fractional line-box rounding) so non-overflowing tooltip and dialog surfaces clip cleanly without
 * phantom scrollbars or accidental focusable scroll containers.
 */
export function syncTooltipOverflowState(popup: HTMLElement, rendersArrow: boolean): void {
  const body = popup.querySelector<HTMLElement>('[part="body"]');
  const target = rendersArrow ? body : popup;
  const other = rendersArrow ? popup : body;
  const overflowing =
    target !== null &&
    (target.scrollHeight > target.clientHeight + 1 || target.scrollWidth > target.clientWidth + 1);
  if (other && other.hasAttribute('data-overflowing')) other.removeAttribute('data-overflowing');
  if (target && target.hasAttribute('data-overflowing') !== overflowing) {
    target.toggleAttribute('data-overflowing', overflowing);
  }
}
