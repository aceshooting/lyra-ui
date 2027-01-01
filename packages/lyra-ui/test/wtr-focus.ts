import { sendKeys } from '@web/test-runner-commands';
import { expect } from '@open-wc/testing';
import { resetMouse, sendMouse } from './wtr-mouse.js';
import { composedParentElement, deepActiveElementIn } from '../src/internal/active-element.js';

/**
 * Focus-modality helpers for keyboard-gated hover/focus surfaces.
 *
 * In a shared wtr page the recorded input modality -- and the browser's own `:focus-visible`
 * heuristic -- carry over from earlier tests, so a bare `.focus()` is order-dependent. Every
 * modality-sensitive test sets the modality explicitly with one of these helpers.
 */

/** True for a native modal or popover the test itself authored. One rendered by a Lyra component is
 *  reached through its host, whose shadow tree stays untouched; a Lyra host that is itself a
 *  popover (the toast region) manages its children, so a sentinel never goes inside it. */
function isAuthoredTopLayer(node: Element): boolean {
  if (node.localName.startsWith('lr-') || !node.matches(':modal, :popover-open')) return false;
  const host = (node.getRootNode() as Partial<ShadowRoot>).host;
  return !host?.localName.startsWith('lr-');
}

/** The nearest composed ancestor that is an open modal overlay host or an authored native modal or
 *  popover, else `document.body`. Sentinels go there, never beside the target: a sibling of a
 *  slotted trigger would become `lr-tooltip`/`lr-popover` content, a click outside an open modal or
 *  auto popover would light-dismiss it, and the page behind a modal is inert. */
function sentinelScope(target: Element): Element {
  for (let node = composedParentElement(target); node; node = composedParentElement(node)) {
    if (
      /-(dialog|drawer)$/.test(node.localName)
      && (node as Element & { open?: unknown }).open === true
    ) {
      return node;
    }
    if (isAuthoredTopLayer(node)) return node;
  }
  return target.ownerDocument.body;
}

function sentinel(doc: Document, label: string): HTMLButtonElement {
  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = label;
  // Fixed so the temporary insertion never shifts the fixture under an already-placed pointer.
  button.style.cssText = 'position:fixed;inset-block-start:0;inset-inline-start:0;z-index:2147483647;';
  return button;
}

const isWebKit = typeof navigator !== 'undefined'
  && /AppleWebKit/.test(navigator.userAgent)
  && !/Chrome|Chromium|Edg/.test(navigator.userAgent);
const nativeRaf = typeof globalThis.requestAnimationFrame === 'function'
  ? globalThis.requestAnimationFrame
  : undefined;
const nativeSetTimeout = globalThis.setTimeout;
const nativeClearTimeout = globalThis.clearTimeout;

/**
 * WebKit schedules native focus-reveal scrolling asynchronously across 1 to 2 animation frames,
 * even for an already-visible target. Wait past that reveal so a test that scrolls right after
 * focusing is not snapped back to the focused element.
 */
async function settleWebKitFocusReveal(doc: Document): Promise<void> {
  if (!isWebKit) return;
  const view = doc.defaultView;
  if (!view || doc.visibilityState === 'hidden') return;
  const nextNativeFrame = (): Promise<void> => new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = (): void => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) nativeClearTimeout.call(globalThis, timer);
      resolve();
    };
    // Guard with a native timeout so fake timers or backgrounded tabs never stall the helper.
    timer = nativeSetTimeout.call(globalThis, done, 50);
    if (nativeRaf) {
      try {
        nativeRaf.call(view, done);
        return;
      } catch {
        // Cross-realm or detached view: fall back to the view's own rAF or timeout.
      }
    }
    if (typeof view.requestAnimationFrame === 'function') view.requestAnimationFrame(done);
  });
  await nextNativeFrame();
  await nextNativeFrame();
}

/**
 * Establishes keyboard modality with a real Tab between two temporary sentinels, then focuses
 * `target` by script. Real Tab is the only key every engine treats as keyboard modality, and it
 * leaves the following script focus `:focus-visible`.
 */
export async function focusByKeyboard(target: HTMLElement | SVGElement, scope?: Element): Promise<void> {
  const host = scope ?? sentinelScope(target);
  const doc = target.ownerDocument;
  const first = sentinel(doc, 'keyboard sentinel 1');
  const second = sentinel(doc, 'keyboard sentinel 2');
  host.prepend(first, second);
  try {
    first.focus({ preventScroll: true });
    await sendKeys({ press: 'Tab' });
    expect(deepActiveElementIn(doc) === second, 'Tab reached the second sentinel').to.equal(true);
    target.focus();
  } finally {
    first.remove();
    second.remove();
  }
  await settleWebKitFocusReveal(doc);
}

/** Let the browser repeat a held key, including any native action at the new focus target. */
export async function holdKey(key: string, beforeRepeat?: () => Promise<unknown>): Promise<void> {
  try {
    await sendKeys({ down: key });
    if (beforeRepeat) await beforeRepeat();
    await sendKeys({ down: key });
  } finally {
    await sendKeys({ up: key });
  }
}

/**
 * Establishes pointer modality with a real click on a temporary sentinel, then focuses `target`
 * by script -- the shape of a drawer's initial focus, or focus restoration, after a tap.
 */
export async function focusAfterPointer(target: HTMLElement | SVGElement, scope?: Element): Promise<void> {
  const host = scope ?? sentinelScope(target);
  const doc = target.ownerDocument;
  const button = sentinel(doc, 'pointer sentinel');
  host.prepend(button);
  try {
    const rect = button.getBoundingClientRect();
    try {
      await sendMouse({
        type: 'click',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
    } finally {
      await resetMouse();
    }
    target.focus();
  } finally {
    button.remove();
  }
  await settleWebKitFocusReveal(doc);
}
