import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-timeline.js';
import '../../lr-timeline-item.js';
import type { LyraTimeline } from '../../lr-timeline.js';
import type { LyraTimelineItem } from '../../lr-timeline-item.js';
import { TIMELINE_ITEM_ORDINAL_OF } from './timeline-cluster.js';

const offsetOf = (item: Element): string => (item as HTMLElement).style.getPropertyValue('--_lr-timeline-item-offset');
const items = (el: LyraTimeline): LyraTimelineItem[] => [...el.querySelectorAll('lr-timeline-item')];

describe('lr-timeline measurement boundaries', () => {
  it('keeps a column while an automatic orientation has no usable width or font size', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 900px; font-size: 0">
      <lr-timeline orientation="auto"><lr-timeline-item>Queued</lr-timeline-item></lr-timeline></div>`);
    const el = wrapper.querySelector('lr-timeline')!;
    await el.updateComplete;
    expect(el.effectiveOrientation).to.equal('vertical');

    const hidden = await fixture<HTMLElement>(html`<div style="display: none; font-size: 16px">
      <lr-timeline orientation="auto"><lr-timeline-item>Queued</lr-timeline-item></lr-timeline></div>`);
    const collapsed = hidden.querySelector('lr-timeline')!;
    await collapsed.updateComplete;
    expect(collapsed.effectiveOrientation).to.equal('vertical');
    hidden.style.display = 'block';
    hidden.style.inlineSize = '900px';
    await waitUntil(() => collapsed.effectiveOrientation === 'horizontal', 'the revealed timeline did not use its room');
  });

  it('ignores unreadable ResizeObserver entries, clears geometry on keyless requestUpdate, and handles unchanged slotchange with pending overflow', async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size:600px;block-size:200px"></iframe>`);
    const frameDoc = iframe.contentDocument!;
    const frameWin = iframe.contentWindow! as Window & { ResizeObserver: typeof ResizeObserver };
    const observedHostCallbacks: ResizeObserverCallback[] = [];
    const OriginalRO = frameWin.ResizeObserver;
    frameWin.ResizeObserver = class FakeRO implements ResizeObserver {
      private readonly cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) { this.cb = cb; }
      observe(target: Element): void {
        if (target.localName === 'lr-timeline') observedHostCallbacks.push(this.cb);
      }
      unobserve(): void {}
      disconnect(): void {}
    };
    const el = document.createElement('lr-timeline') as LyraTimeline;
    el.orientation = 'auto';
    el.scale = 'time';
    const item = document.createElement('lr-timeline-item') as LyraTimelineItem;
    item.timestamp = '2024-01-01';
    el.append(item);
    frameDoc.body.append(el);
    try {
      await el.updateComplete;
      // Deliver an empty ResizeObserver entry only to autoOrientationObserver so readInlineSize returns undefined.
      expect(observedHostCallbacks.length).to.be.greaterThan(0);
      for (const cb of observedHostCallbacks) cb([{} as ResizeObserverEntry], {} as ResizeObserver);
      el.requestUpdate();
      await el.updateComplete;

      // Reconnect sets overflowItemsPending; firing unchanged slotchange before updated() exercises L746.
      el.remove();
      frameDoc.body.append(el);
      el.shadowRoot!.querySelector('slot')!.dispatchEvent(new Event('slotchange'));
      await el.updateComplete;

      // Disconnected ordinal lookup in time mode exercises !this.isConnected in onTimelineItemTimestampChange.
      el.remove();
      el[TIMELINE_ITEM_ORDINAL_OF](item);
      expect(el.isConnected).to.equal(false);
    } finally {
      frameWin.ResizeObserver = OriginalRO;
      el.remove();
    }
  });
});

describe('lr-timeline time scale boundaries', () => {
  it('ignores an unreadable range start and spreads an item without a timestamp evenly', async () => {
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time">
      <lr-timeline-item .timestamp=${'2024-01-01'}></lr-timeline-item>
      <lr-timeline-item></lr-timeline-item>
      <lr-timeline-item .timestamp=${'2024-01-11'}></lr-timeline-item>
    </lr-timeline>`);
    el.rangeEnd = '2024-01-21';
    el.rangeStart = revoked.proxy as unknown as Date;
    await el.updateComplete;
    await nextFrame();
    expect(items(el).map(offsetOf)).to.deep.equal(['0%', '50%', '100%']);
  });

  it('places an item by the timestamp it received while the timeline was detached', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-timeline scale="time">
      <lr-timeline-item .timestamp=${'2024-01-01'}></lr-timeline-item>
      <lr-timeline-item .timestamp=${'2024-01-06'}></lr-timeline-item>
      <lr-timeline-item .timestamp=${'2024-01-11'}></lr-timeline-item>
    </lr-timeline></div>`);
    const el = wrapper.querySelector('lr-timeline')!;
    await el.updateComplete;
    expect(items(el).map(offsetOf)).to.deep.equal(['0%', '50%', '100%']);
    el.remove();
    items(el)[1]!.timestamp = '2024-01-03';
    await items(el)[1]!.updateComplete;
    wrapper.append(el);
    await waitUntil(() => offsetOf(items(el)[1]!) === '20%', 'the detached timestamp was not applied');
    for (const [timestamp, offset] of [['2024-01-04', '30%'], ['2024-01-05', '40%']] as const) {
      items(el)[1]!.timestamp = timestamp;
      await waitUntil(() => offsetOf(items(el)[1]!) === offset, 'the connected timestamp was not applied');
    }
  });

  it('does not strip time styles from an item already claimed by another timeline', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div>
        <lr-timeline id="t1" scale="time">
          <lr-timeline-item .timestamp=${'2024-01-01'}>A</lr-timeline-item>
          <lr-timeline-item .timestamp=${'2024-01-11'}>B</lr-timeline-item>
        </lr-timeline>
        <lr-timeline id="t2" scale="time">
          <lr-timeline-item .timestamp=${'2024-01-01'}>C</lr-timeline-item>
        </lr-timeline>
      </div>
    `);
    const t1 = host.querySelector<LyraTimeline>('#t1')!;
    const t2 = host.querySelector<LyraTimeline>('#t2')!;
    await Promise.all([t1.updateComplete, t2.updateComplete]);
    const moved = items(t1)[1]!;
    t2.append(moved);
    // Synchronously let t2 claim ownership of moved before t1 tears down its stale timePositionedItems.
    t2.shadowRoot!.querySelector('slot')!.dispatchEvent(new Event('slotchange'));
    t1.remove();
    await t2.updateComplete;
    expect(offsetOf(moved)).to.equal('100%');
  });

  it('writes the offset again when an item returns to its first timeline', async () => {
    const host = await fixture<HTMLDivElement>(html`<div>
      <lr-timeline id="t1" scale="time">
        <lr-timeline-item .timestamp=${'2024-01-01'}>A</lr-timeline-item><lr-timeline-item .timestamp=${'2024-01-11'}>B</lr-timeline-item>
      </lr-timeline>
      <lr-timeline id="t2" scale="time"><lr-timeline-item .timestamp=${'2024-01-01'}>C</lr-timeline-item></lr-timeline></div>`);
    const t1 = host.querySelector<LyraTimeline>('#t1')!;
    const t2 = host.querySelector<LyraTimeline>('#t2')!;
    await Promise.all([t1.updateComplete, t2.updateComplete]);
    const moved = items(t1)[1]!;
    t2.append(moved);
    t2.shadowRoot!.querySelector('slot')!.dispatchEvent(new Event('slotchange'));
    t1.remove();
    await t2.updateComplete;
    t2.scale = 'flow';
    await t2.updateComplete;
    expect(offsetOf(moved)).to.equal('');
    t1.append(moved);
    host.append(t1);
    await waitUntil(() => offsetOf(moved) === '100%', 'the returned item was not placed');
  });

  it('does not number a step nested inside other content', async () => {
    const el = await fixture<LyraTimeline>(html`<lr-timeline ordered>
      <lr-timeline-item>First</lr-timeline-item>
      <div><lr-timeline-item>Nested</lr-timeline-item></div>
      <lr-timeline-item>Second</lr-timeline-item>
    </lr-timeline>`);
    await el.updateComplete;
    await nextFrame();
    const marks = items(el).map(entry => entry.shadowRoot!.textContent!.match(/\d+/)?.[0]);
    expect(marks).to.deep.equal(['1', undefined, '2']);
  });
});

describe('lr-timeline cluster focus repair fault tolerance', () => {
  it('tolerates throwing capture/apply hooks, null capture snapshots, and missing cluster buttons', async () => {
    // 1) captureComposedFocusRepair throws when reading focusedItem.ownerDocument fails.
    const tThrowCapture = await fixture<LyraTimeline>(html`<lr-timeline scale="time" collision="overlap">
      <lr-timeline-item id="i1" .timestamp=${'2000-01-01'}><button id="bt1" type="button">A</button></lr-timeline-item>
      <lr-timeline-item .timestamp=${'2000-01-02'}>B</lr-timeline-item>
      <lr-timeline-item .timestamp=${'2100-01-01'}>C</lr-timeline-item>
    </lr-timeline>`);
    await tThrowCapture.updateComplete;
    const i1 = tThrowCapture.querySelector<LyraTimelineItem>('#i1')!;
    const bt1 = tThrowCapture.querySelector<HTMLButtonElement>('#bt1')!;
    bt1.focus();
    expect(document.activeElement === bt1).to.equal(true);
    Object.defineProperty(i1, 'ownerDocument', { configurable: true, get() { throw new Error('unreadable doc'); } });
    try {
      tThrowCapture.collision = 'cluster';
      await tThrowCapture.updateComplete;
    } finally {
      Reflect.deleteProperty(i1, 'ownerDocument');
    }

    // 2) captureComposedFocusRepair returns null when focusedItem.ownerDocument mismatches base.ownerDocument.
    const tNullSnap = await fixture<LyraTimeline>(html`<lr-timeline scale="time" collision="overlap">
      <lr-timeline-item id="i2" tabindex="0" .timestamp=${'2000-01-01'}>A</lr-timeline-item>
      <lr-timeline-item .timestamp=${'2000-01-02'}>B</lr-timeline-item>
      <lr-timeline-item .timestamp=${'2100-01-01'}>C</lr-timeline-item>
    </lr-timeline>`);
    await tNullSnap.updateComplete;
    const i2 = tNullSnap.querySelector<LyraTimelineItem>('#i2')!;
    i2.focus();
    const otherDoc = document.implementation.createHTMLDocument('other');
    Object.defineProperty(i2, 'ownerDocument', { configurable: true, get() { return otherDoc; } });
    try {
      tNullSnap.collision = 'cluster';
      await tNullSnap.updateComplete;
    } finally {
      Reflect.deleteProperty(i2, 'ownerDocument');
    }

    // 2b) Cluster collision threshold handles missing cluster marker and zero marker extent cleanly.
    const tZeroMarker = await fixture<LyraTimeline>(html`<lr-timeline scale="time" collision="cluster" style="block-size:200px">
      <lr-timeline-item id="zm0" .timestamp=${'2000-01-01'}>A</lr-timeline-item>
      <lr-timeline-item .timestamp=${'2000-01-02'}>B</lr-timeline-item>
      <lr-timeline-item .timestamp=${'2100-01-01'}>C</lr-timeline-item>
    </lr-timeline>`);
    const zm0 = tZeroMarker.querySelector<LyraTimelineItem>('#zm0')!;
    await waitUntil(() => zm0.shadowRoot!.querySelector('[part="cluster"]') !== null, 'cluster rendered for threshold check');
    const origZmQs = zm0.shadowRoot!.querySelector.bind(zm0.shadowRoot);
    Object.defineProperty(zm0.shadowRoot!, 'querySelector', {
      configurable: true,
      value: (selector: string) => (selector === '[part="cluster"]' ? null : origZmQs(selector)),
    });
    try {
      tZeroMarker.rangeEnd = '2100-01-02';
      await tZeroMarker.updateComplete;
      await nextFrame();
      await nextFrame();
    } finally {
      Reflect.deleteProperty(zm0.shadowRoot!, 'querySelector');
    }

    // 3) applyComposedFocusRepair throws when target.focus() fails, and missing [part="cluster"] falls back to null.
    const tApply = await fixture<LyraTimeline>(html`<lr-timeline scale="time" collision="overlap">
      <lr-timeline-item id="rep" .timestamp=${'2000-01-01'}>Rep</lr-timeline-item>
      <lr-timeline-item .timestamp=${'2000-01-02'}><button id="b3" type="button">Member</button></lr-timeline-item>
      <lr-timeline-item .timestamp=${'2100-01-01'}>Far</lr-timeline-item>
    </lr-timeline>`);
    await tApply.updateComplete;
    const rep = tApply.querySelector<LyraTimelineItem>('#rep')!;
    const b3 = tApply.querySelector<HTMLButtonElement>('#b3')!;
    b3.focus();
    const origQs = rep.shadowRoot!.querySelector.bind(rep.shadowRoot);
    Object.defineProperty(rep.shadowRoot!, 'querySelector', {
      configurable: true,
      value: (selector: string) => (selector === '[part="cluster"]' ? null : origQs(selector)),
    });
    tApply.collision = 'cluster';
    await tApply.updateComplete;
    await rep.updateComplete;
    await aTimeout(0);
    Reflect.deleteProperty(rep.shadowRoot!, 'querySelector');

    const tThrowApply = await fixture<LyraTimeline>(html`<lr-timeline scale="time" collision="cluster">
      <lr-timeline-item .timestamp=${'2000-01-01'}><button id="b4" type="button">A</button></lr-timeline-item>
      <lr-timeline-item .timestamp=${'2000-01-02'}>B</lr-timeline-item>
      <lr-timeline-item .timestamp=${'2100-01-01'}>C</lr-timeline-item>
    </lr-timeline>`);
    const clusterBtn = (): HTMLElement | null => items(tThrowApply)[0]!.shadowRoot!.querySelector<HTMLElement>('[part="cluster"]');
    await waitUntil(() => clusterBtn() !== null, 'cluster mounted for apply catch');
    clusterBtn()!.focus();
    const b4 = tThrowApply.querySelector<HTMLButtonElement>('#b4')!;
    Object.defineProperty(b4, 'focus', { configurable: true, value() { throw new Error('focus failed'); } });
    try {
      tThrowApply.collision = 'overlap';
      await tThrowApply.updateComplete;
      await items(tThrowApply)[0]!.updateComplete;
      await aTimeout(0);
    } finally {
      Reflect.deleteProperty(b4, 'focus');
    }
  });
});

it('does not pull focus back when it is removed while a focused cluster dissolves', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" collision="cluster">
    <lr-timeline-item .timestamp=${'2000-01-01'}><a href="#a">A</a></lr-timeline-item>
    <lr-timeline-item .timestamp=${'2000-01-02'}>B</lr-timeline-item>
    <lr-timeline-item .timestamp=${'2100-01-01'}>C</lr-timeline-item>
  </lr-timeline>`);
  const cluster = (): HTMLElement | null => items(el)[0]!.shadowRoot!.querySelector<HTMLElement>('[part="cluster"]');
  await waitUntil(() => cluster() !== null, 'the coincident items did not cluster');
  cluster()!.focus();
  const wrapper = el.parentElement!;
  el.addEventListener('focusout', () => el.remove(), { once: true });
  el.collision = 'overlap';
  await el.updateComplete;
  el.remove();
  await nextFrame();
  expect(document.activeElement === document.body).to.equal(true);
  wrapper.append(el);
  await waitUntil(() => cluster() === null, 'the cluster survived its mode change');
  expect(document.activeElement === document.body).to.equal(true);
});
