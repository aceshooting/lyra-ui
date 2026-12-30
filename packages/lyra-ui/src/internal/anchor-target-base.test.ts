import { aTimeout, expect, fixture, oneEvent, waitUntil } from '@open-wc/testing';
import { html, type PropertyValues } from 'lit';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
import { LyraElement } from './lyra-element.js';
import * as anchorTarget from './anchor-target.js';
import {
  DocumentAnchorTargetBase,
  HIGHLIGHT_CANDIDATE_LIMIT,
  prioritizedHighlightCandidates,
  type LyraAnchorTargetEventMap,
} from './anchor-target-base.js';
import { HIGHLIGHT_SNAPSHOT_LIMIT } from './highlight-collection.js';
import type { LyraAnchor, LyraAnchorKind } from './document-anchors.js';
import { defineElement } from './prefix.js';

class RegionTargetBase extends LyraElement<LyraAnchorTargetEventMap> {
  override render() {
    return html`<div part="content">region viewer caption</div>${this.renderAnchorLiveRegion()}`;
  }
}

interface RegionTargetBase {
  renderAnchorLiveRegion(): unknown;
}

class RegionTarget extends DocumentAnchorTargetBase(RegionTargetBase) {
  override readonly anchorKinds: readonly LyraAnchorKind[] = ['region'];
  applied: LyraAnchor[] = [];
  allowRegion = true;
  replaceSource(): void { this.cancelPendingAnchor(); }
  moveOn(): void { this.yieldAnchor(); }
  setTiming(intervalMs: number, timeoutMs: number): void {
    this.anchorRetryIntervalMs = intervalMs;
    this.anchorTimeoutMs = timeoutMs;
  }
  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    this.applied.push(anchor);
    return anchor.kind === 'region' && this.allowRegion;
  }
  bind(): void {
    this.bindTextSelection(this.renderRoot.querySelector('[part="content"]')!);
  }
}

class TextTarget extends anchorTarget.DocumentAnchorTarget(RegionTargetBase) {
  bind(): void {
    this.bindTextSelection(this.renderRoot.querySelector('[part="content"]')!);
  }
}

defineElement('anchor-target-base-test-region', RegionTarget);
defineElement('anchor-target-base-test-text', TextTarget);

declare global {
  interface HTMLElementTagNameMap {
    'lr-anchor-target-base-test-region': RegionTarget;
    'lr-anchor-target-base-test-text': TextTarget;
  }
}

function selectContent(host: HTMLElement): () => void {
  const content = host.shadowRoot!.querySelector('[part="content"]')!;
  const range = document.createRange();
  range.selectNodeContents(content.firstChild!);
  const own = Object.getOwnPropertyDescriptor(window, 'getSelection');
  const selection = {
    rangeCount: 1,
    isCollapsed: false,
    getRangeAt: () => range,
    getComposedRanges: () => [range],
  };
  Object.defineProperty(window, 'getSelection', { configurable: true, value: () => selection });
  return () => {
    if (own) Object.defineProperty(window, 'getSelection', own);
    else Reflect.deleteProperty(window, 'getSelection');
  };
}

describe('DocumentAnchorTargetBase', () => {
  it('is the base the text-capable mixin shares without re-exporting dead barrel bindings', () => {
    expect('DocumentAnchorTargetBase' in anchorTarget).to.equal(false);
    expect('HIGHLIGHT_CANDIDATE_LIMIT' in anchorTarget).to.equal(false);
    expect('prioritizedHighlightCandidates' in anchorTarget).to.equal(false);
    expect('HIGHLIGHT_SNAPSHOT_LIMIT' in anchorTarget).to.equal(false);
    expect(typeof prioritizedHighlightCandidates).to.equal('function');
    expect(HIGHLIGHT_SNAPSHOT_LIMIT).to.be.greaterThan(0);
    expect(typeof DocumentAnchorTargetBase).to.equal('function');
    expect(HIGHLIGHT_CANDIDATE_LIMIT).to.be.greaterThan(0);
  });

  it('navigates anchors and highlight ids without the text-quote default', async () => {
    const el = await fixture<RegionTarget>(html`<lr-anchor-target-base-test-region></lr-anchor-target-base-test-region>`);
    el.highlights = [{ id: 'crop', anchor: { kind: 'region', page: 1, rect: { x: 0, y: 0, width: 0.5, height: 0.5 } } }];
    const result = oneEvent(el, 'lr-anchor-result');
    expect(await el.scrollToAnchor('crop')).to.equal(true);
    expect((await result).detail.found).to.equal(true);
    expect(el.activeHighlightId).to.equal('crop');
    expect(el.applied.map((anchor) => anchor.kind)).to.deep.equal(['region']);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="anchor-live-region"]')!.textContent!.trim()).to.not.equal('');
  });

  it('emits a selection with no anchor by default while the text-capable mixin builds a text quote', async () => {
    const region = await fixture<RegionTarget>(html`<lr-anchor-target-base-test-region></lr-anchor-target-base-test-region>`);
    const text = await fixture<TextTarget>(html`<lr-anchor-target-base-test-text></lr-anchor-target-base-test-text>`);
    region.bind();
    text.bind();
    for (const [el, kind] of [[region, null], [text, 'text-quote']] as const) {
      const restore = selectContent(el);
      try {
        const selected = oneEvent(el, 'lr-text-select');
        el.shadowRoot!.querySelector('[part="content"]')!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        const { detail } = await selected;
        expect(detail.text).to.equal('region viewer caption');
        expect(detail.anchor?.kind ?? null).to.equal(kind);
        expect(Object.isFrozen(detail)).to.equal(true);
      } finally {
        restore();
      }
    }
  });

  it('cancels in-flight declarative anchor retries when anchor is cleared to null', async () => {
    const el = await fixture<RegionTarget>(html`<lr-anchor-target-base-test-region></lr-anchor-target-base-test-region>`);
    el.setTiming(20, 400);
    el.allowRegion = false;
    const results: boolean[] = [];
    el.addEventListener('lr-anchor-result', (event) => { results.push(event.detail.found); });

    el.anchor = { kind: 'region', page: 1, rect: { x: 0, y: 0, width: 0.5, height: 0.5 } };
    await el.updateComplete;
    await new Promise<void>((resolve) => setTimeout(resolve, 35));
    const attemptsBeforeCancel = el.applied.length;
    expect(attemptsBeforeCancel).to.be.greaterThan(0);

    el.anchor = null;
    await el.updateComplete;
    el.allowRegion = true;
    await new Promise<void>((resolve) => setTimeout(resolve, 80));

    expect(el.applied.length).to.equal(attemptsBeforeCancel);
    expect(results).to.deep.equal([]);
  });

  it('does not trigger scrollToAnchor or lr-anchor-result when anchor is assigned undefined', async () => {
    const el = await fixture<RegionTarget>(html`<lr-anchor-target-base-test-region></lr-anchor-target-base-test-region>`);
    const results: boolean[] = [];
    el.addEventListener('lr-anchor-result', (event) => { results.push(event.detail.found); });

    (el as unknown as { anchor: LyraAnchor | string | null | undefined }).anchor = undefined;
    await el.updateComplete;
    await new Promise<void>((resolve) => setTimeout(resolve, 20));

    expect(el.applied.length).to.equal(0);
    expect(results).to.deep.equal([]);
  });

  it('does not cancel an imperative scrollToAnchor called before the initial update', async () => {
    const el = document.createElement('lr-anchor-target-base-test-region') as RegionTarget;
    document.body.append(el);
    try {
      const result = oneEvent(el, 'lr-anchor-result');
      const ok = await el.scrollToAnchor({ kind: 'region', page: 1, rect: { x: 0, y: 0, width: 0.5, height: 0.5 } });
      expect(ok).to.equal(true);
      expect((await result).detail.found).to.equal(true);
    } finally {
      el.remove();
    }
  });

  it('keeps an anchor assigned to a viewer that leaves the page until the viewer is back', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-anchor-target-base-test-region></lr-anchor-target-base-test-region></div>`);
    const el = wrapper.firstElementChild as RegionTarget;
    const results: boolean[] = [];
    el.addEventListener('lr-anchor-result', (event) => { results.push(event.detail.found); });
    el.anchor = { kind: 'region', page: 1, rect: { x: 0, y: 0, width: 0.5, height: 0.5 } };
    el.remove();
    await el.updateComplete;
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect([el.applied.length, results.length]).to.deep.equal([0, 0]);
    wrapper.append(el);
    await waitUntil(() => results.length === 1, 'the jump runs after the reconnect');
    el.remove();
    wrapper.append(el);
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect([el.applied.length, results]).to.deep.equal([1, [true]]);
  });

  it('drops an anchor that waits for the page when something newer replaces it', async () => {
    const anchor: LyraAnchor = { kind: 'region', page: 1, rect: { x: 0, y: 0, width: 0.5, height: 0.5 } };
    const cases: [act: (el: RegionTarget) => void, results: boolean[], applied: number][] = [
      [(el) => { el.replaceSource(); }, [], 0],
      [(el) => { el.moveOn(); }, [false], 0],
      [(el) => { el.anchor = null; }, [], 0],
      [(el) => { el.replaceSource(); el.anchor = { ...anchor }; }, [true], 1],
    ];
    for (const [index, [act, expected, applied]] of cases.entries()) {
      const wrapper = await fixture<HTMLDivElement>(html`<div><lr-anchor-target-base-test-region></lr-anchor-target-base-test-region></div>`);
      const el = wrapper.firstElementChild as RegionTarget;
      const results: boolean[] = [];
      el.addEventListener('lr-anchor-result', (event) => { results.push(event.detail.found); });
      el.remove();
      el.anchor = anchor;
      await el.updateComplete;
      act(el);
      await el.updateComplete;
      wrapper.append(el);
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
      expect([el.applied.length, results], `case ${index}`).to.deep.equal([applied, expected]);
    }
  });

  it('continues a pending anchor retry in the new window after a detached adoption', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="First document"></iframe>`);
    const el = await fixture<RegionTarget>(html`<lr-anchor-target-base-test-region></lr-anchor-target-base-test-region>`);
    el.remove();
    frame.contentDocument!.adoptNode(el);
    el.setTiming(60_000, 120_000);
    el.allowRegion = false;
    const result = el.scrollToAnchor({ kind: 'region', page: 1, rect: { x: 0, y: 0, width: 0.5, height: 0.5 } });
    await waitUntil(() => el.applied.length === 1);
    await new Promise<void>((resolve) => setTimeout(resolve));
    document.adoptNode(el);
    // The first window's timers die with it.
    frame.remove();
    el.allowRegion = true;
    const outcome = await Promise.race([result, new Promise<string>((resolve) => setTimeout(() => resolve('pending'), 1000))]);
    expect([outcome, el.applied.length]).to.deep.equal([true, 2]);
  });

  it('observes selections in its new document after a detached adoption', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="First document"></iframe>`);
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-anchor-target-base-test-region></lr-anchor-target-base-test-region></div>`);
    const el = wrapper.firstElementChild as RegionTarget;
    el.remove();
    frame.contentDocument!.adoptNode(el);
    el.bind();
    wrapper.append(el);
    const restore = selectContent(el);
    let selections = 0;
    el.addEventListener('lr-text-select', () => { selections += 1; });
    try {
      document.dispatchEvent(new Event('selectionchange'));
      await waitUntil(() => selections === 1, 'the new document reports the selection');
    } finally {
      restore();
    }
    el.remove();
  });
});

describe('a viewer whose updates do not settle', () => {
  before(() => expectDevWarning('change-in-update'));
  class RestlessTarget extends RegionTarget {
    restless = false;
    stalled = false;
    protected override async scheduleUpdate(): Promise<void> {
      if (this.stalled) await new Promise<void>(() => {});
      if (this.restless) await new Promise(requestAnimationFrame);
      await super.scheduleUpdate();
    }
    protected override updated(changed: PropertyValues): void {
      super.updated(changed);
      if (this.restless) this.requestUpdate();
    }
  }
  defineElement('anchor-target-base-test-restless', RestlessTarget);
  const create = async (): Promise<RestlessTarget> => {
    const el = await fixture<RestlessTarget>(html`<lr-anchor-target-base-test-restless></lr-anchor-target-base-test-restless>`);
    el.setTiming(20, 150);
    return el;
  };
  const anchor: LyraAnchor = { kind: 'region', rect: { x: 0, y: 0, width: 1, height: 1 } };
  // wait-reason: only the upper limit that turns a jump without an end into a failure
  const within = <T>(work: Promise<T>): Promise<T | 'waits'> => Promise.race([work, aTimeout(1000).then(() => 'waits' as const)]);

  it('ends a jump by its time limit, and still reaches a place that is there', async () => {
    const el = await create();
    el.restless = true;
    el.requestUpdate();
    try {
      expect(await within(el.scrollToAnchor(anchor))).to.equal(true);
      el.allowRegion = false;
      const result = oneEvent(el, 'lr-anchor-result');
      expect(await within(el.scrollToAnchor(anchor))).to.equal(false);
      expect((await result).detail).to.deep.equal({ found: false });
    } finally {
      el.restless = false;
    }
  });

  for (const end of ['its time limit', 'removal'] as const) {
    it(`ends a jump during a stalled update by ${end}`, async () => {
      const el = await create();
      if (end === 'removal') el.setTiming(20, 60_000);
      el.allowRegion = false;
      const jump = el.scrollToAnchor(anchor);
      await waitUntil(() => el.applied.length > 0);
      el.stalled = true;
      el.requestUpdate();
      await aTimeout(50); // wait-reason: the next attempt waits for the update that never ends
      if (end === 'removal') el.remove();
      expect(await within(jump)).to.equal(false);
    });
  }
});
