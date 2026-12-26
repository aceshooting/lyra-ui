import { fixture, expect, oneEvent, aTimeout, waitUntil } from '@open-wc/testing';
import { html as litHtml } from 'lit';
import { property } from 'lit/decorators.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from './announcer.js';
import { LyraElement } from './lyra-element.js';
import { DocumentAnchorTarget, type LyraAnchorTargetEventMap } from './anchor-target.js';
import { HIGHLIGHT_SNAPSHOT_LIMIT } from './highlight-collection.js';
import { HIGHLIGHT_CANDIDATE_LIMIT, prioritizedHighlightCandidates } from './anchor-target-base.js';
import { observeTextSelection } from './text-selection-observer.js';
import type { LyraAnchor, LyraHighlight } from './document-anchors.js';
import { defineElement } from './prefix.js';
import { resetMouse, sendMouse } from '../../test/wtr-mouse.js';

class StubAnchorTargetBase extends LyraElement<LyraAnchorTargetEventMap> {
  @property({ type: Number, attribute: 'apply-succeeds-after' }) applySucceedsAfter = 0;
  applyCallCount = 0;

  override render() {
    return litHtml`<div part="content">stub content for selection tests</div>${this.renderAnchorLiveRegion()}`;
  }
}

interface StubAnchorTargetBase {
  renderAnchorLiveRegion(): unknown;
}

class StubAnchorTarget extends DocumentAnchorTarget(StubAnchorTargetBase) {
  protected override async applyAnchor(_anchor: LyraAnchor): Promise<boolean> {
    this.applyCallCount++;
    return this.applyCallCount > this.applySucceedsAfter;
  }
}

class DecliningStubAnchorTarget extends DocumentAnchorTarget(StubAnchorTargetBase) {
  protected override computeSelectionAnchor(): LyraAnchor | null {
    return null;
  }
}

/** No override of `scrollToAnchor()` itself (unlike `lr-ebook-viewer`) -- exercises the mixin's
 *  OWN default safety net for a throwing `applyAnchor()`, per `anchor-target.ts`'s
 *  `scrollToAnchor()`/`performScrollToAnchor()` split. */
class ThrowingStubAnchorTarget extends DocumentAnchorTarget(StubAnchorTargetBase) {
  protected override async applyAnchor(_anchor: LyraAnchor): Promise<boolean> {
    throw new Error('applyAnchor boom');
  }
}

class DefaultStubAnchorTarget extends DocumentAnchorTarget(StubAnchorTargetBase) {}

class LightDomStubAnchorTarget extends StubAnchorTarget {
  protected override createRenderRoot(): HTMLElement {
    return this;
  }
}

/** A Lit parent that re-renders around a stable anchor object, as an application template does. */
class AnchorRebindHost extends LyraElement {
  @property({ attribute: false }) anchor: LyraAnchor | null = null;
  @property({ type: Number }) tick = 0;

  override render() {
    return litHtml`<lr-anchor-target-test-stub data-tick=${this.tick} .anchor=${this.anchor}></lr-anchor-target-test-stub>`;
  }
}

defineElement('anchor-target-test-stub', StubAnchorTarget);
defineElement('anchor-target-test-rebind-host', AnchorRebindHost);
defineElement('anchor-target-test-declining', DecliningStubAnchorTarget);
defineElement('anchor-target-test-throwing', ThrowingStubAnchorTarget);
defineElement('anchor-target-test-default', DefaultStubAnchorTarget);
defineElement('anchor-target-test-light-dom', LightDomStubAnchorTarget);

function installComposedSelection(range: Range, shadowRoot: ShadowRoot): () => void {
  const view = shadowRoot.ownerDocument.defaultView!;
  const ownDescriptor = Object.getOwnPropertyDescriptor(view, 'getSelection');
  const composedRange = {
    startContainer: range.startContainer,
    startOffset: range.startOffset,
    endContainer: range.endContainer,
    endOffset: range.endOffset,
    collapsed: range.collapsed,
  } as StaticRange;
  const selection = {
    isCollapsed: range.collapsed,
    rangeCount: 1,
    getRangeAt: () => range,
    getComposedRanges: ({ shadowRoots }: { shadowRoots: ShadowRoot[] }) =>
      shadowRoots.includes(shadowRoot) ? [composedRange] : [],
  } as unknown as Selection & {
    getComposedRanges(options: { shadowRoots: ShadowRoot[] }): StaticRange[];
  };

  Object.defineProperty(view, 'getSelection', {
    configurable: true,
    value: () => selection,
  });
  return () => {
    if (ownDescriptor) Object.defineProperty(view, 'getSelection', ownDescriptor);
    else delete (view as unknown as { getSelection?: unknown }).getSelection;
  };
}

function installLegacySelection(range: Range, shadowRoot: ShadowRoot): () => void {
  const view = shadowRoot.ownerDocument.defaultView!;
  const viewDescriptor = Object.getOwnPropertyDescriptor(view, 'getSelection');
  const shadowDescriptor = Object.getOwnPropertyDescriptor(shadowRoot, 'getSelection');
  const selection = {
    isCollapsed: false,
    rangeCount: 1,
    getRangeAt: () => range,
  } as unknown as Selection;

  Object.defineProperty(view, 'getSelection', {
    configurable: true,
    value: () => selection,
  });
  Object.defineProperty(shadowRoot, 'getSelection', {
    configurable: true,
    value: () => selection,
  });
  return () => {
    if (viewDescriptor) Object.defineProperty(view, 'getSelection', viewDescriptor);
    else delete (view as unknown as { getSelection?: unknown }).getSelection;
    if (shadowDescriptor) Object.defineProperty(shadowRoot, 'getSelection', shadowDescriptor);
    else delete (shadowRoot as unknown as { getSelection?: unknown }).getSelection;
  };
}

function installMissingComposedSelection(shadowRoot: ShadowRoot): () => void {
  const view = shadowRoot.ownerDocument.defaultView!;
  const descriptor = Object.getOwnPropertyDescriptor(view, 'getSelection');
  const selection = {
    isCollapsed: true,
    rangeCount: 0,
    getComposedRanges: () => [],
  } as unknown as Selection & { getComposedRanges(): StaticRange[] };
  Object.defineProperty(view, 'getSelection', {
    configurable: true,
    value: () => selection,
  });
  return () => {
    if (descriptor) Object.defineProperty(view, 'getSelection', descriptor);
    else delete (view as unknown as { getSelection?: unknown }).getSelection;
  };
}

function installGlobalSelection(range: Range): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'getSelection');
  const selection = {
    isCollapsed: false,
    rangeCount: 1,
    getRangeAt: () => range,
  } as unknown as Selection;
  Object.defineProperty(window, 'getSelection', {
    configurable: true,
    value: () => selection,
  });
  return () => {
    if (descriptor) Object.defineProperty(window, 'getSelection', descriptor);
    else delete (window as unknown as { getSelection?: unknown }).getSelection;
  };
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-anchor-target-test-stub': StubAnchorTarget;
    'lr-anchor-target-test-light-dom': LightDomStubAnchorTarget;
    'lr-anchor-target-test-declining': DecliningStubAnchorTarget;
    'lr-anchor-target-test-throwing': ThrowingStubAnchorTarget;
    'lr-anchor-target-test-default': DefaultStubAnchorTarget;
  }
}

describe('DocumentAnchorTarget mixin', () => {
  it('defaults highlights/activeHighlightId/anchor/anchorKinds', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    expect(el.highlights).to.deep.equal([]);
    expect(el.activeHighlightId).to.be.null;
    expect(el.anchor).to.be.null;
    expect(el.anchorKinds).to.deep.equal([]);
  });

  it('takes a frozen highlight snapshot synchronously while preserving anchor identity', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    const anchor: LyraAnchor = { kind: 'page', page: 1 };
    const source = [{ id: 'cite-1', label: 'Original', anchor }];

    el.highlights = source;
    source[0]!.label = 'Mutated';
    source.push({ id: 'later', label: 'Later', anchor });

    expect(el.highlights).to.deep.equal([{ id: 'cite-1', label: 'Original', anchor }]);
    expect(el.highlights[0]!.anchor).to.equal(anchor);
    expect(Object.isFrozen(el.highlights)).to.be.true;
    expect(Object.isFrozen(el.highlights[0])).to.be.true;
  });

  it('retains the first unique nonempty highlight id after trimming', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    const anchor: LyraAnchor = { kind: 'page', page: 1 };

    el.highlights = [
      { id: '', label: 'Empty', anchor },
      { id: '   ', label: 'Blank', anchor },
      { id: ' cite-1 ', label: 'First', anchor },
      { id: 'cite-1', label: 'Duplicate', anchor },
      { id: 'cite-2', label: 'Second', anchor },
    ];

    expect(el.highlights.map((highlight) => [highlight.id, highlight.label])).to.deep.equal([
      ['cite-1', 'First'],
      ['cite-2', 'Second'],
    ]);
  });

  it('drops highlights whose anchors are missing, null, arrays, blank, or non-discriminated while retaining later valid siblings', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    const validAnchor: LyraAnchor = { kind: 'page', page: 1 };

    el.highlights = [
      { id: 'a' },
      { id: 'b', anchor: null },
      { id: 'c', anchor: [] },
      { id: 'd', anchor: {} },
      { id: 'e', anchor: { kind: '   ' } },
      { id: 'f', anchor: validAnchor },
    ] as unknown as readonly LyraHighlight[];

    expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal(['f']);
    expect(el.highlights[0]!.anchor).to.equal(validAnchor);
  });

  it('keeps later valid highlights when an earlier anchor getter throws', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    const validAnchor: LyraAnchor = { kind: 'page', page: 1 };
    const hostile = { id: 'hostile' } as Record<string, unknown>;
    Object.defineProperty(hostile, 'anchor', {
      enumerable: true,
      get() {
        throw new Error('hostile anchor getter');
      },
    });

    el.highlights = [hostile, { id: 'safe', anchor: validAnchor }] as unknown as readonly LyraHighlight[];

    expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal(['safe']);
    expect(el.highlights[0]!.anchor).to.equal(validAnchor);
  });

  it('bounds snapshot admission while allowing one ignored entry to be replaced', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    let idReads = 0;
    const source = Array.from({ length: HIGHLIGHT_SNAPSHOT_LIMIT + 1 }, (_, index) => ({
      get id() {
        idReads++;
        return index === 0 ? '' : `highlight-${index}`;
      },
      anchor: { kind: 'page' as const, page: 1 },
    }));

    el.highlights = source;

    expect(idReads).to.equal(HIGHLIGHT_SNAPSHOT_LIMIT + 1);
    expect(el.highlights).to.have.length(HIGHLIGHT_SNAPSHOT_LIMIT);
    expect(el.highlights.at(-1)?.id).to.equal(`highlight-${HIGHLIGHT_SNAPSHOT_LIMIT}`);
  });

  it('retains an active candidate at the end of the bounded snapshot', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    const anchor: LyraAnchor = { kind: 'page', page: 1 };
    el.highlights = Array.from({ length: HIGHLIGHT_SNAPSHOT_LIMIT }, (_, index) => ({
      id: `highlight-${index}`,
      anchor,
    }));

    const candidates = prioritizedHighlightCandidates(
      el.highlights,
      `highlight-${HIGHLIGHT_SNAPSHOT_LIMIT - 1}`,
    );

    expect(candidates).to.have.length(HIGHLIGHT_CANDIDATE_LIMIT);
    expect(candidates[0]?.id).to.equal(`highlight-${HIGHLIGHT_SNAPSHOT_LIMIT - 1}`);
  });

  it('scrollToAnchor retries until applyAnchor succeeds, then resolves true', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub apply-succeeds-after="2"></lr-anchor-target-test-stub>`);
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 500;
    const ok = await el.scrollToAnchor({ kind: 'page', page: 1 });
    expect(ok).to.be.true;
    expect(el.applyCallCount).to.be.greaterThan(2);
  });

  it('declines anchors through the mixin default when a consumer has no resolver', async () => {
    const el = await fixture<DefaultStubAnchorTarget>(
      litHtml`<lr-anchor-target-test-default></lr-anchor-target-test-default>`,
    );
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 0;
    const eventPromise = oneEvent(el, 'lr-anchor-result');

    expect(await el.scrollToAnchor({ kind: 'page', page: 1 })).to.be.false;
    expect((await eventPromise).detail).to.deep.equal({ found: false });
  });

  it('scrollToAnchor times out to false and announces anchorNotFound', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub apply-succeeds-after="9999"></lr-anchor-target-test-stub>`);
    el.strings = { anchorNotFound: 'Passage not found in this document.' };
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    const eventPromise = oneEvent(el, 'lr-anchor-result');
    const ok = await el.scrollToAnchor({ kind: 'page', page: 1 });
    expect(ok).to.be.false;
    expect((await eventPromise).detail).to.deep.equal({ found: false });
    await el.updateComplete;
    const region = el.shadowRoot!.querySelector('[part="anchor-live-region"]')!;
    expect(region.textContent).to.contain('Passage not found in this document.');
    expect(region.getAttribute('aria-hidden')).to.equal('true');
    expect(region.hasAttribute('role')).to.be.false;
    expect(region.hasAttribute('aria-live')).to.be.false;
    expect(
      document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent,
    ).to.contain('Passage not found in this document.');
  });

  it('scrollToAnchor degrades a throwing applyAnchor to a resolved false and still emits lr-anchor-result', async () => {
    // Regression for the mixin's default scrollToAnchor()/performScrollToAnchor() safety net
    // when applyAnchor() throws: the failure must not leave scrollToAnchor()'s documented
    // "always reports a definite
    // result" contract broken by rejecting instead of resolving.
    const el = await fixture<ThrowingStubAnchorTarget>(
      litHtml`<lr-anchor-target-test-throwing></lr-anchor-target-test-throwing>`,
    );
    const eventPromise = oneEvent(el, 'lr-anchor-result');
    const result = await el.scrollToAnchor({ kind: 'page', page: 1 });
    expect(result).to.be.false;
    expect((await eventPromise).detail).to.deep.equal({ found: false });
  });

  it('pre-mounts a light-DOM sink, appends repeated results, and releases it on disconnect', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    el.strings = { anchorJumpedToPage: 'Jumped to page {page}.' };
    const selector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`;
    const sink = document.querySelector<HTMLElement>(selector)!;

    expect(Boolean(sink), 'the region is mounted before the first result').to.be.true;
    expect(sink.parentElement === document.body).to.be.true;
    expect(sink.childElementCount).to.equal(0);

    await el.scrollToAnchor({ kind: 'page', page: 2 });
    await el.scrollToAnchor({ kind: 'page', page: 2 });
    expect(Array.from(sink.children, (child) => child.textContent)).to.deep.equal([
      'Jumped to page 2.',
      'Jumped to page 2.',
    ]);

    el.remove();
    expect(document.querySelector(selector) === null, 'the last holder removes the shared region').to.be.true;

    document.body.append(el);
    const reconnected = document.querySelector<HTMLElement>(selector)!;
    expect(Boolean(reconnected), 'reconnect acquires in the current owner document').to.be.true;
    expect(reconnected.childElementCount, 'reconnect does not replay the previous result').to.equal(0);
    el.remove();
  });

  it('keeps anchor-result announcements silent while the host is hidden', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`
      <lr-anchor-target-test-stub hidden></lr-anchor-target-test-stub>
    `);
    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
    )!;

    expect(await el.scrollToAnchor({ kind: 'page', page: 2 })).to.be.true;
    expect(sink.childElementCount).to.equal(0);
  });

  it('keeps anchor-result announcements silent behind inaccessible composed ancestors', async () => {
    const wrapper = await fixture<HTMLElement>(litHtml`
      <div><lr-anchor-target-test-stub></lr-anchor-target-test-stub></div>
    `);
    const el = wrapper.querySelector('lr-anchor-target-test-stub') as StubAnchorTarget;
    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
    )!;
    const scenarios: Array<[string, () => void, () => void]> = [
      [
        'inert',
        () => { wrapper.inert = true; },
        () => { wrapper.inert = false; },
      ],
      [
        'case-insensitive aria-hidden',
        () => { wrapper.setAttribute('aria-hidden', ' TRUE '); },
        () => { wrapper.removeAttribute('aria-hidden'); },
      ],
      [
        'display none',
        () => { wrapper.style.display = 'none'; },
        () => { wrapper.style.display = ''; },
      ],
      [
        'visibility hidden',
        () => { wrapper.style.visibility = 'hidden'; },
        () => { wrapper.style.visibility = ''; },
      ],
      [
        'visibility collapse',
        () => { wrapper.style.visibility = 'collapse'; },
        () => { wrapper.style.visibility = ''; },
      ],
      [
        'content visibility hidden',
        () => { wrapper.style.contentVisibility = 'hidden'; },
        () => { wrapper.style.contentVisibility = ''; },
      ],
    ];

    for (const [name, hide, restore] of scenarios) {
      hide();
      expect(await el.scrollToAnchor({ kind: 'page', page: 3 }), name).to.be.true;
      expect(sink.childElementCount, name).to.equal(0);
      restore();
    }
  });

  it('schedules and cancels retries in the adopted owner realm alongside its sink', async () => {
    const frame = document.createElement('iframe');
    const loaded = oneEvent(frame, 'load');
    frame.srcdoc = '<!doctype html><html><body></body></html>';
    document.body.append(frame);
    await loaded;

    const frameDocument = frame.contentDocument!;
    const frameWindow = frame.contentWindow!;
    const originalFrameSetTimeout = frameWindow.setTimeout;
    const originalFrameClearTimeout = frameWindow.clearTimeout;
    const originalParentSetTimeout = window.setTimeout;
    const originalParentClearTimeout = window.clearTimeout;
    let frameSchedules = 0;
    let frameCancels = 0;
    let parentSchedules = 0;
    let parentCancels = 0;

    frameWindow.setTimeout = ((_handler: TimerHandler, timeout?: number) => {
      if (timeout === 5000) frameSchedules += 1;
      return 81;
    }) as typeof frameWindow.setTimeout;
    frameWindow.clearTimeout = ((handle?: number) => {
      if (handle === 81) frameCancels += 1;
    }) as typeof frameWindow.clearTimeout;
    window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
      if (timeout === 5000) parentSchedules += 1;
      return originalParentSetTimeout(handler, timeout, ...args);
    }) as typeof window.setTimeout;
    window.clearTimeout = ((handle?: number) => {
      if (handle !== undefined) parentCancels += 1;
      originalParentClearTimeout(handle);
    }) as typeof window.clearTimeout;

    let el: StubAnchorTarget | undefined;
    try {
      el = await fixture<StubAnchorTarget>(litHtml`
        <lr-anchor-target-test-stub apply-succeeds-after="9999"></lr-anchor-target-test-stub>
      `);
      el.remove();
      frameDocument.body.append(frameDocument.adoptNode(el));
      (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5000;
      (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 10000;

      expect(
        frameDocument.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`) !== null,
      ).to.be.true;
      expect(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`) === null).to.be
        .true;

      const pending = el.scrollToAnchor({ kind: 'page', page: 1 });
      await waitUntil(() => frameSchedules + parentSchedules > 0, 'a retry should be scheduled');
      expect(frameSchedules).to.equal(1);
      expect(parentSchedules).to.equal(0);

      el.remove();
      expect(frameCancels).to.equal(1);
      expect(parentCancels).to.equal(0);
      expect(await pending).to.be.false;
      expect(
        frameDocument.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`) === null,
      ).to.be.true;
    } finally {
      el?.remove();
      frameWindow.setTimeout = originalFrameSetTimeout;
      frameWindow.clearTimeout = originalFrameClearTimeout;
      window.setTimeout = originalParentSetTimeout;
      window.clearTimeout = originalParentClearTimeout;
      frame.remove();
    }
  });

  it('a second scrollToAnchor call supersedes the first (generation guard)', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub apply-succeeds-after="9999"></lr-anchor-target-test-stub>`);
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 5000;
    const firstCall = el.scrollToAnchor({ kind: 'page', page: 1 });
    // wait-reason: let the 5 ms retry loop run several real intervals before superseding it
    await aTimeout(20);
    el.applySucceedsAfter = 0; // the second call's applyAnchor will succeed immediately
    const secondCall = el.scrollToAnchor({ kind: 'page', page: 2 });
    expect(await firstCall).to.be.false; // superseded, not timed out
    expect(await secondCall).to.be.true;
  });

  it('scrollToAnchor with a highlight id sets activeHighlightId on success', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    el.highlights = [{ id: 'cite-1', anchor: { kind: 'page', page: 1 } }];
    await el.updateComplete;
    const ok = await el.scrollToAnchor('cite-1');
    expect(ok).to.be.true;
    expect(el.activeHighlightId).to.equal('cite-1');
  });

  it('scrollToAnchor with an unknown highlight id resolves false without calling applyAnchor', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    const ok = await el.scrollToAnchor('does-not-exist');
    expect(ok).to.be.false;
    expect(el.applyCallCount).to.equal(0);
  });

  it('setting the anchor property auto-runs scrollToAnchor and emits lr-anchor-result', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    const eventPromise = oneEvent(el, 'lr-anchor-result');
    el.anchor = { kind: 'page', page: 1 };
    expect((await eventPromise).detail).to.deep.equal({ found: true });
  });

  it('treats re-assigning the identical anchor as no new request; scrollToAnchor() repeats the jump', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    el.highlights = [{ id: 'cite-1', anchor: { kind: 'page', page: 2 } }];
    let results = 0;
    el.addEventListener('lr-anchor-result', () => results++);
    const anchor: LyraAnchor = { kind: 'page', page: 1 };
    const first = oneEvent(el, 'lr-anchor-result');
    el.anchor = anchor;
    await first;

    el.anchor = anchor;
    el.anchor = el.anchor;
    await el.updateComplete;
    // wait-reason: asserting no further jump happens
    await aTimeout(20);
    expect(results, 'the same object, or its retained copy, does not jump again').to.equal(1);
    expect(el.applyCallCount).to.equal(1);

    const repeated = oneEvent(el, 'lr-anchor-result');
    expect(await el.scrollToAnchor(anchor), 'the explicit repeat still resolves').to.equal(true);
    await repeated;
    expect(results).to.equal(2);

    const byId = oneEvent(el, 'lr-anchor-result');
    el.anchor = 'cite-1';
    await byId;
    el.anchor = 'cite-1';
    await el.updateComplete;
    // wait-reason: asserting no further jump happens
    await aTimeout(20);
    expect(results, 'an identical highlight id does not jump again either').to.equal(3);
  });

  it('does not re-scroll when a parent template re-renders with the same anchor object', async () => {
    const host = await fixture<AnchorRebindHost>(litHtml`<lr-anchor-target-test-rebind-host></lr-anchor-target-test-rebind-host>`);
    const viewer = host.shadowRoot!.querySelector('lr-anchor-target-test-stub') as StubAnchorTarget;
    let results = 0;
    viewer.addEventListener('lr-anchor-result', () => results++);
    const first = oneEvent(viewer, 'lr-anchor-result');
    host.anchor = { kind: 'page', page: 3 };
    await first;
    for (let tick = 1; tick <= 3; tick += 1) {
      host.tick = tick;
      await host.updateComplete;
      await viewer.updateComplete;
    }
    // wait-reason: asserting no further jump happens
    await aTimeout(20);
    expect(results, 'each parent render re-commits the binding without a new jump').to.equal(1);
    expect(viewer.applyCallCount).to.equal(1);
  });

  it('bindTextSelection emits lr-text-select once per selection end with a text-quote anchor by default', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    const content = el.shadowRoot!.querySelector('[part="content"]')!;
    (el as unknown as { bindTextSelection: (root: Element) => void }).bindTextSelection(content);

    const range = document.createRange();
    range.selectNodeContents(content.firstChild!);
    const restoreSelection = installComposedSelection(range, el.shadowRoot!);
    try {
      const eventPromise = oneEvent(el, 'lr-text-select');
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      const detail = (await eventPromise).detail;
      expect(detail.text).to.equal('stub content for selection tests');
      expect(detail.anchor).to.exist;
      expect(detail.anchor!.kind).to.equal('text-quote');
      expect(detail.rects).to.be.an('array');
      expect(Object.isFrozen(detail)).to.be.true;
      expect(Object.isFrozen(detail.anchor)).to.be.true;
      expect(Object.isFrozen(detail.rects)).to.be.true;
    } finally {
      restoreSelection();
    }
  });

  it('bindTextSelection emits once when a pointer drag ends, never while the button is held', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    (el as unknown as { bindTextSelection: (root: Element) => void }).bindTextSelection(content);
    let events = 0;
    el.addEventListener('lr-text-select', () => events++);
    const frames = async (count = 2): Promise<void> => {
      for (let index = 0; index < count; index += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
    };
    const rect = content.getBoundingClientRect();
    const y = Math.round(rect.top + rect.height / 2);
    const startX = Math.round(rect.left + 1);
    const endX = Math.round(rect.right - 2);
    try {
      await sendMouse({ type: 'move', position: [startX, y] });
      await sendMouse({ type: 'down' });
      for (let step = 1; step <= 6; step += 1) {
        await sendMouse({ type: 'move', position: [Math.min(endX, startX + step * 30), y] });
        await frames();
      }
      expect(events, 'no event while the selecting button is still held').to.equal(0);
      await sendMouse({ type: 'up' });
      await frames(3);
      expect(events, 'one event for the finished selection').to.equal(1);
      content.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control', bubbles: true }));
      await frames();
      expect(events, 'a keystroke that leaves the selection unchanged does not re-fire').to.equal(1);
    } finally {
      await resetMouse();
      window.getSelection()?.removeAllRanges();
    }
  });

  it('treats re-assigning the same highlights source, or its retained snapshot, as a no-op', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    const source: LyraHighlight[] = [{ id: 'h1', anchor: { kind: 'page', page: 1 } }];
    el.highlights = source;
    await el.updateComplete;
    const retained = el.highlights;

    el.highlights = source;
    expect(el.highlights === retained, 'the identical source keeps its retained snapshot').to.equal(true);
    el.highlights = retained;
    expect(el.highlights === retained, 'round-tripping the getter keeps it too').to.equal(true);
    expect(el.isUpdatePending, 'neither assignment requests a render').to.equal(false);

    el.highlights = [...source];
    expect(el.highlights === retained, 'a new source is snapshotted again').to.equal(false);
    expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal(['h1']);
  });

  it('bindTextSelection reports a null anchor when computeSelectionAnchor declines', async () => {
    const el = await fixture<DecliningStubAnchorTarget>(litHtml`
      <lr-anchor-target-test-declining></lr-anchor-target-test-declining>
    `);
    const content = el.shadowRoot!.querySelector('[part="content"]')!;
    (el as unknown as { bindTextSelection: (root: Element) => void }).bindTextSelection(content);

    const range = document.createRange();
    range.selectNodeContents(content.firstChild!);
    const restoreSelection = installComposedSelection(range, el.shadowRoot!);
    try {
      const eventPromise = oneEvent(el, 'lr-text-select');
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      expect((await eventPromise).detail.anchor).to.be.null;
    } finally {
      restoreSelection();
    }
  });

  it('bindTextSelection falls back to ShadowRoot.getSelection when composed ranges are unavailable', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`
      <lr-anchor-target-test-stub></lr-anchor-target-test-stub>
    `);
    const content = el.shadowRoot!.querySelector('[part="content"]')!;
    (el as unknown as { bindTextSelection: (root: Element) => void }).bindTextSelection(content);
    const range = document.createRange();
    range.selectNodeContents(content.firstChild!);
    const restoreSelection = installLegacySelection(range, el.shadowRoot!);
    try {
      const eventPromise = oneEvent(el, 'lr-text-select');
      content.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
      expect((await eventPromise).detail.text).to.equal('stub content for selection tests');
    } finally {
      restoreSelection();
    }
  });

  it('bindTextSelection uses the document selection for a light-DOM renderer', async () => {
    const el = await fixture<LightDomStubAnchorTarget>(litHtml`
      <lr-anchor-target-test-light-dom></lr-anchor-target-test-light-dom>
    `);
    const content = el.querySelector('[part="content"]')!;
    (el as unknown as { bindTextSelection: (root: Element) => void }).bindTextSelection(content);
    const range = document.createRange();
    range.selectNodeContents(content.firstChild!);
    const restoreSelection = installGlobalSelection(range);
    try {
      const eventPromise = oneEvent(el, 'lr-text-select');
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      expect((await eventPromise).detail.text).to.equal('stub content for selection tests');
    } finally {
      restoreSelection();
    }
  });

  it('bindTextSelection ignores a composed selection API that returns no range', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`
      <lr-anchor-target-test-stub></lr-anchor-target-test-stub>
    `);
    const content = el.shadowRoot!.querySelector('[part="content"]')!;
    (el as unknown as { bindTextSelection: (root: Element) => void }).bindTextSelection(content);
    const restoreSelection = installMissingComposedSelection(el.shadowRoot!);
    let events = 0;
    el.addEventListener('lr-text-select', () => events++);
    try {
      content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      expect(events).to.equal(0);
    } finally {
      restoreSelection();
    }
  });

  it('handles selectionchange synchronously in an owner document without a browsing context', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`
      <lr-anchor-target-test-stub></lr-anchor-target-test-stub>
    `);
    const ownerlessDocument = document.implementation.createHTMLDocument('ownerless selection');
    el.remove();
    ownerlessDocument.body.append(ownerlessDocument.adoptNode(el));
    const content = el.shadowRoot!.querySelector('[part="content"]')!;
    const selectionBinding = el as unknown as {
      bindTextSelection: (root: Element) => void;
      unbindTextSelection: () => void;
    };
    selectionBinding.bindTextSelection(content);
    let events = 0;
    el.addEventListener('lr-text-select', () => events++);
    try {
      ownerlessDocument.dispatchEvent(new Event('selectionchange'));
      expect(events).to.equal(0);
    } finally {
      selectionBinding.unbindTextSelection();
      el.remove();
    }
  });

  it('is accessible', async () => {
    const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
    await expect(el).to.be.accessible();
  });
});

it('shares document selection listeners and one scheduled frame across one thousand bindings', async () => {
  const el = await fixture<StubAnchorTarget>(litHtml`<lr-anchor-target-test-stub></lr-anchor-target-test-stub>`);
  const originalAdd = document.addEventListener;
  const originalFrame = window.requestAnimationFrame;
  const watched = new Set(['selectionchange', 'pointerdown', 'pointerup', 'pointercancel']);
  let listeners = 0; let frames = 0;
  const hosts: StubAnchorTarget[] = [];
  document.addEventListener = function (...args: Parameters<Document['addEventListener']>) {
    if (watched.has(args[0])) listeners++;
    return originalAdd.apply(this, args);
  };
  window.requestAnimationFrame = callback => { frames++; return originalFrame.call(window, callback); };
  try {
    for (let index = 0; index < 1000; index++) {
      const host = index === 0 ? el : document.createElement('lr-anchor-target-test-stub') as StubAnchorTarget;
      const root = document.createElement('div'); root.textContent = 'Selectable'; host.append(root); hosts.push(host);
      (host as unknown as { bindTextSelection(root: Element): void }).bindTextSelection(root);
    }
    expect(listeners).equal(4);
    document.dispatchEvent(new Event('selectionchange'));
    expect(frames).equal(1);
  } finally {
    for (const host of hosts) (host as unknown as { unbindTextSelection(): void }).unbindTextSelection();
    document.addEventListener = originalAdd; window.requestAnimationFrame = originalFrame;
  }
});
it('routes a document selection to its owning root and releases pending delivery on disconnect', async () => {
  const wrapper = await fixture<HTMLElement>(litHtml`<div><lr-anchor-target-test-stub></lr-anchor-target-test-stub><lr-anchor-target-test-stub></lr-anchor-target-test-stub></div>`);
  const hosts = [...wrapper.children] as StubAnchorTarget[]; await Promise.all(hosts.map(host => host.updateComplete));
  const roots = hosts.map(host => host.shadowRoot!.querySelector('[part="content"]')!);
  hosts.forEach((host, index) => (host as unknown as { bindTextSelection(root: Element): void }).bindTextSelection(roots[index]!));
  let first = 0; let second = 0;
  hosts[0]!.addEventListener('lr-text-select', () => first++); hosts[1]!.addEventListener('lr-text-select', () => second++);
  const range = document.createRange(); range.selectNodeContents(roots[1]!.firstChild!);
  const restore = installComposedSelection(range, hosts[1]!.shadowRoot!);
  try {
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    expect(first).equal(0); expect(second).equal(1);
    range.setEnd(roots[1]!.firstChild!, 3);
    document.dispatchEvent(new Event('selectionchange')); hosts[1]!.remove();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    expect(second).equal(1);
    wrapper.append(hosts[1]!);
    (hosts[1] as unknown as { bindTextSelection(root: Element): void }).bindTextSelection(roots[1]!);
    document.dispatchEvent(new Event('selectionchange'));
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    expect(second).equal(2);
  } finally { restore(); }
});

for (const documentSelection of ['missing', 'empty', 'collapsed', 'outside'] as const) {
  it(`routes legacy shadow selections when the document selection is ${documentSelection}`, async () => {
    const wrapper = await fixture<HTMLElement>(litHtml`
      <div><span>outside the viewers</span><lr-anchor-target-test-stub></lr-anchor-target-test-stub><lr-anchor-target-test-stub></lr-anchor-target-test-stub></div>
    `);
    const hosts = [...wrapper.querySelectorAll('lr-anchor-target-test-stub')];
    await Promise.all(hosts.map(host => host.updateComplete));
    const shadows = hosts.map(host => host.shadowRoot!);
    const roots = shadows.map(shadow => shadow.querySelector('[part="content"]')!);
    const ranges = roots.map(root => {
      const range = document.createRange();
      range.selectNodeContents(root.firstChild!);
      return range;
    });
    const outside = document.createRange();
    outside.selectNodeContents(wrapper.querySelector('span')!);
    const viewDescriptor = Object.getOwnPropertyDescriptor(window, 'getSelection');
    const shadowDescriptors = shadows.map(shadow => Object.getOwnPropertyDescriptor(shadow, 'getSelection'));
    let active: number | undefined = 0;
    const events: string[][] = [[], []];
    const settleSelection = async (): Promise<void> => {
      document.dispatchEvent(new Event('selectionchange'));
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    };
    try {
      Object.defineProperty(window, 'getSelection', {
        configurable: true,
        value: () => documentSelection === 'missing' ? null : {
          rangeCount: documentSelection === 'empty' ? 0 : 1,
          isCollapsed: documentSelection !== 'outside',
          getRangeAt: () => outside,
        },
      });
      shadows.forEach((shadow, index) => Object.defineProperty(shadow, 'getSelection', {
        configurable: true,
        value: () => ({ rangeCount: active === index ? 1 : 0, isCollapsed: active !== index, getRangeAt: () => ranges[index]! }),
      }));
      hosts.forEach((host, index) => {
        (host as unknown as { bindTextSelection(root: Element): void }).bindTextSelection(roots[index]!);
        host.addEventListener('lr-text-select', event => events[index]!.push(event.detail.text));
      });

      await settleSelection();
      await settleSelection();
      expect(events.map(values => values.length), 'unchanged selections emit once in their owning viewer').to.deep.equal([1, 0]);
      active = undefined;
      await settleSelection();
      active = 0;
      await settleSelection();
      expect(events.map(values => values.length), 'clearing a selection permits the same range to be selected again').to.deep.equal([2, 0]);
      active = 1;
      await settleSelection();
      expect(events).to.deep.equal([
        ['stub content for selection tests', 'stub content for selection tests'],
        ['stub content for selection tests'],
      ]);
      ranges[1]!.setEnd(roots[1]!.firstChild!, 4);
      document.dispatchEvent(new Event('selectionchange'));
      hosts[1]!.remove();
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      expect(events[1]).to.deep.equal(['stub content for selection tests']);
    } finally {
      hosts.forEach(host => (host as unknown as { unbindTextSelection(): void }).unbindTextSelection());
      if (viewDescriptor) Object.defineProperty(window, 'getSelection', viewDescriptor);
      else delete (window as unknown as { getSelection?: unknown }).getSelection;
      shadows.forEach((shadow, index) => {
        const descriptor = shadowDescriptors[index];
        if (descriptor) Object.defineProperty(shadow, 'getSelection', descriptor);
        else delete (shadow as unknown as { getSelection?: unknown }).getSelection;
      });
    }
  });
}

describe('observeTextSelection', () => {
  const setup = async () => {
    const page = await fixture<HTMLElement>(
      litHtml`<div><p id="inside">selected inside the content</p><p id="outside">selected elsewhere on the page</p></div>`,
    );
    const inside = page.querySelector<HTMLElement>('#inside')!;
    const outside = page.querySelector<HTMLElement>('#outside')!;
    const texts: string[] = [];
    const release = observeTextSelection(page, inside, (_range, text) => texts.push(text));
    const select = (node: Node): void => {
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      const range = document.createRange();
      range.selectNodeContents(node);
      selection.addRange(range);
    };
    return { inside, outside, texts, release, select };
  };

  it('reports a selection ending inside the content once, and not again while unchanged', async () => {
    const { inside, texts, release, select } = await setup();
    try {
      select(inside);
      inside.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      inside.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      expect(texts.join('|')).to.equal('selected inside the content');
    } finally {
      release();
      window.getSelection()!.removeAllRanges();
    }
  });

  it('ignores a selection made elsewhere on the page when the pointer is released over the content', async () => {
    const { inside, outside, texts, release, select } = await setup();
    try {
      select(outside);
      inside.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      expect(texts.length).to.equal(0);
    } finally {
      release();
      window.getSelection()!.removeAllRanges();
    }
  });

  it('does not report a selection that holds only whitespace', async () => {
    const { inside, texts, release, select } = await setup();
    try {
      inside.textContent = '   ';
      select(inside);
      inside.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      expect(texts.length).to.equal(0);
    } finally {
      release();
      window.getSelection()!.removeAllRanges();
    }
  });

  it('stops reporting once released', async () => {
    const { inside, texts, release, select } = await setup();
    release();
    select(inside);
    inside.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    window.getSelection()!.removeAllRanges();
    expect(texts.length).to.equal(0);
  });
});
