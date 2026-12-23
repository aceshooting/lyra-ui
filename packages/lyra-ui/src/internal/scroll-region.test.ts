import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import {
  ScrollRegionController,
  makeScrollRegionFocusable,
  revealWithinScrollParent,
} from './scroll-region.js';

describe('scroll region', () => {
  it('is tabbable and named only while the body overflows', async () => {
    const body = await fixture<HTMLElement>(html`
      <div style="block-size:40px;overflow:auto"><div style="block-size:200px"></div></div>`);
    const dispose = makeScrollRegionFocusable(body, '  Result  ');
    expect(body.getAttribute('tabindex')).to.equal('0');
    expect(body.getAttribute('role')).to.equal('region');
    expect(body.getAttribute('aria-label')).to.equal('Result');
    body.style.blockSize = '400px';
    await waitUntil(() => !body.hasAttribute('tabindex'), 'tab stop removed once it fits');
    expect(body.hasAttribute('role')).to.equal(false);
    expect(body.hasAttribute('aria-label')).to.equal(false);
    dispose();
  });

  it('drops the kept tabindex once focus leaves a body that stopped overflowing', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><div style="block-size:40px;overflow:auto"><div style="block-size:200px"></div></div><button>after</button></div>`);
    const body = wrapper.firstElementChild as HTMLElement;
    const dispose = makeScrollRegionFocusable(body, 'Result');
    body.focus();
    body.style.blockSize = '400px';
    await waitUntil(() => body.getAttribute('tabindex') === '-1', 'focused body keeps a programmatic stop');
    wrapper.querySelector('button')!.focus();
    await waitUntil(() => !body.hasAttribute('tabindex'), 'stale stop removed after focus leaves');
    expect(body.hasAttribute('role')).to.equal(false);
    dispose();
  });

  it('adds no tab stop to a non-overflowing body, omits a blank name and cleans up', async () => {
    const short = await fixture<HTMLElement>(html`<div style="overflow:auto"><p>short</p></div>`);
    const stop = makeScrollRegionFocusable(short, 'Name');
    expect(short.hasAttribute('tabindex')).to.equal(false);
    stop();
    const tall = await fixture<HTMLElement>(html`
      <div style="block-size:40px;overflow:auto" tabindex="-1"><div style="block-size:200px"></div></div>`);
    const dispose = makeScrollRegionFocusable(tall, '   ');
    expect(tall.getAttribute('tabindex')).to.equal('-1');
    expect(tall.hasAttribute('aria-label')).to.equal(false);
    dispose();
  });

  it('requires the overflowing axis to be scrollable (auto or scroll) and skips getComputedStyle when geometry fits', async () => {
    for (const overflow of ['hidden', 'clip', 'visible']) {
      const clipped = await fixture<HTMLElement>(html`
        <div style="block-size:40px;overflow:${overflow}"><div style="block-size:200px"></div></div>`);
      const dispose = makeScrollRegionFocusable(clipped, 'Clipped');
      expect(clipped.hasAttribute('tabindex'), `overflow:${overflow} must not become tabbable`).to.equal(false);
      expect(clipped.hasAttribute('role'), `overflow:${overflow} must not gain region role`).to.equal(false);
      dispose();
    }

    // Overflowing vertically with overflow-y: hidden and non-overflowing overflow-x: auto is not scrollable.
    const mismatchedAxis = await fixture<HTMLElement>(html`
      <div style="inline-size:200px;block-size:40px;overflow-y:hidden;overflow-x:auto">
        <div style="inline-size:100px;block-size:200px"></div>
      </div>`);
    const stopMismatch = makeScrollRegionFocusable(mismatchedAxis, 'Mismatch');
    expect(mismatchedAxis.hasAttribute('tabindex')).to.equal(false);
    stopMismatch();

    // Horizontal overflow on an overflow-x: scroll axis IS scrollable even with overflow-y: hidden.
    const horizontalScroll = await fixture<HTMLElement>(html`
      <div style="inline-size:80px;block-size:40px;overflow-x:scroll;overflow-y:hidden">
        <div style="inline-size:300px;block-size:20px"></div>
      </div>`);
    const stopHorizontal = makeScrollRegionFocusable(horizontalScroll, 'Wide');
    expect(horizontalScroll.getAttribute('tabindex')).to.equal('0');
    expect(horizontalScroll.getAttribute('role')).to.equal('region');
    stopHorizontal();

    // Fast path: when neither axis overflows geometrically, getComputedStyle is never called.
    const fitting = await fixture<HTMLElement>(html`<div style="block-size:100px;overflow:auto"><div style="block-size:20px"></div></div>`);
    const originalGetComputedStyle = window.getComputedStyle;
    let styleReads = 0;
    (window as unknown as { getComputedStyle: typeof window.getComputedStyle }).getComputedStyle = (...args) => {
      styleReads += 1;
      return originalGetComputedStyle.apply(window, args);
    };
    try {
      const stopFit = makeScrollRegionFocusable(fitting, 'Fits');
      expect(fitting.hasAttribute('tabindex')).to.equal(false);
      expect(styleReads).to.equal(0);
      stopFit();
    } finally {
      window.getComputedStyle = originalGetComputedStyle;
    }
  });

  it('reveals inside the nearest scroll container without moving the page', async () => {
    const wrap = await fixture<HTMLElement>(html`
      <div>
        <div id="box" style="block-size:100px;overflow:auto">
          <div style="block-size:400px"></div><p id="target">target</p><div style="block-size:400px"></div>
        </div>
        <div style="block-size:3000px"></div>
      </div>`);
    const box = wrap.querySelector<HTMLElement>('#box')!;
    const target = wrap.querySelector<HTMLElement>('#target')!;
    const pageBefore = document.scrollingElement!.scrollTop;
    revealWithinScrollParent(target, { block: 'center' });
    expect(box.scrollTop).to.be.greaterThan(300);
    const rect = target.getBoundingClientRect();
    const port = box.getBoundingClientRect();
    expect(rect.top).to.be.at.least(port.top - 1);
    expect(rect.bottom).to.be.at.most(port.bottom + 1);
    expect(document.scrollingElement!.scrollTop).to.equal(pageBefore);
  });

  it('is a no-op when no ancestor scrolls', async () => {
    const el = await fixture<HTMLElement>(html`<p>text</p>`);
    revealWithinScrollParent(el);
    expect(true).to.equal(true);
  });
});

describe('scroll region slotted content', () => {
  it('re-measures when an element assigned to a child slot grows and can keep the own role', async () => {
    const host = await fixture<HTMLElement>(html`<div><p style="margin:0;block-size:10px">a</p></div>`);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<aside style="display:block;block-size:40px;overflow:auto"><slot></slot></aside>';
    const aside = root.querySelector('aside')!;
    const dispose = makeScrollRegionFocusable(aside, 'Pane', { role: false });
    expect(aside.hasAttribute('tabindex')).to.equal(false);
    host.querySelector('p')!.style.blockSize = '200px';
    await waitUntil(() => aside.getAttribute('tabindex') === '0', 'slotted growth is observed');
    expect([aside.hasAttribute('role'), aside.getAttribute('aria-label')]).to.deep.equal([false, 'Pane']);
    dispose();
    expect(aside.hasAttribute('tabindex')).to.equal(false);
  });
});

it('reveals both inline edges across a shadow boundary without moving the outer scroller', async () => {
  const outer = await fixture<HTMLElement>(html`<div style="width:160px;overflow:auto"><div style="width:240px;overflow:auto"></div></div>`);
  const inner = outer.firstElementChild as HTMLElement;
  const root = inner.attachShadow({ mode: 'open' });
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;justify-content:space-between;width:640px';
  const first = document.createElement('button');
  first.textContent = 'First';
  const last = document.createElement('button');
  last.textContent = 'Last';
  row.append(first, last);
  root.append(row);
  revealWithinScrollParent(last);
  expect(inner.scrollLeft).to.be.greaterThan(0);
  expect(last.getBoundingClientRect().right).to.be.at.most(inner.getBoundingClientRect().right + 1);
  revealWithinScrollParent(first);
  expect(inner.scrollLeft).to.equal(0);
  expect(outer.scrollLeft).to.equal(0);
});

describe('scroll region ownership and scrollport', () => {
  it('leaves an attribute its author rewrote after the region added it', async () => {
    const body = await fixture<HTMLElement>(html`
      <div style="block-size:40px;overflow:auto"><div style="block-size:200px"></div></div>`);
    const dispose = makeScrollRegionFocusable(body, 'Result');
    body.setAttribute('aria-label', 'Author label');
    dispose();
    expect([body.getAttribute('aria-label'), body.hasAttribute('tabindex')]).to.deep.equal(['Author label', false]);
  });

  it('reveals slotted content inside the shadow scroller that wraps its slot', async () => {
    const host = await fixture<HTMLElement>(html`<div><p style="block-size:400px">filler</p><p id="slotted">target</p></div>`);
    const scroller = document.createElement('div');
    scroller.style.setProperty('block-size', '100px');
    scroller.style.setProperty('overflow', 'auto');
    scroller.append(document.createElement('slot'));
    host.attachShadow({ mode: 'open' }).append(scroller);
    const target = host.querySelector<HTMLElement>('#slotted')!;
    revealWithinScrollParent(target);
    expect(scroller.scrollTop).to.be.greaterThan(0);
  });

  it('reveals past a thick border into the scrollport', async () => {
    const box = await fixture<HTMLElement>(html`
      <div style="block-size:100px;overflow:auto;border:20px solid transparent">
        <div style="block-size:400px"></div><p id="target" style="margin:0;block-size:10px">target</p><div style="block-size:400px"></div>
      </div>`);
    const target = box.querySelector<HTMLElement>('#target')!;
    revealWithinScrollParent(target);
    const port = box.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    expect(rect.bottom <= port.top + box.clientTop + box.clientHeight + 0.5).to.equal(true);
  });

  it('caches overflow style and skips unchanged children re-observation on repeated refresh()', async () => {
    const body = await fixture<HTMLElement>(html`
      <div style="block-size:40px;overflow:auto"><div style="block-size:200px"></div></div>`);
    const originalGetComputedStyle = window.getComputedStyle;
    const originalResizeObserver = window.ResizeObserver;
    let styleReads = 0;
    let observeCalls = 0;
    (window as unknown as { getComputedStyle: typeof window.getComputedStyle }).getComputedStyle = (...args) => {
      styleReads += 1;
      return originalGetComputedStyle.apply(window, args);
    };
    window.ResizeObserver = class extends originalResizeObserver {
      override observe(target: Element, options?: ResizeObserverOptions): void {
        observeCalls += 1;
        super.observe(target, options);
      }
    };
    let dispose: ReturnType<typeof makeScrollRegionFocusable> | undefined;
    try {
      dispose = makeScrollRegionFocusable(body, 'Result');
      expect(styleReads).to.equal(1);
      const initialObserves = observeCalls;

      // Repeated refreshes without style or child-list changes skip getComputedStyle and observe().
      dispose.refresh();
      dispose.refresh();
      expect(styleReads, 'unchanged overflow style reuses cached result').to.equal(1);
      expect(observeCalls, 'unchanged children are not re-observed').to.equal(initialObserves);

      // Adding a child observes the new child; changing inline overflow invalidates the style cache.
      const extra = document.createElement('div');
      extra.style.blockSize = '50px';
      body.append(extra);
      body.style.overflow = 'hidden';
      dispose.refresh();
      expect(observeCalls).to.equal(initialObserves + 1);
      expect(styleReads).to.equal(2);
      expect(body.hasAttribute('tabindex')).to.equal(false);
    } finally {
      dispose?.();
      window.getComputedStyle = originalGetComputedStyle;
      window.ResizeObserver = originalResizeObserver;
    }
  });

  it('coalesces ScrollRegionController hostUpdated() refreshes into one frame and updates metadata without layout reads', async () => {
    const body = await fixture<HTMLElement>(html`
      <div style="block-size:40px;overflow:auto"><div style="block-size:200px"></div></div>`);
    let layoutReads = 0;
    const origScrollHeight = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!.get!;
    Object.defineProperty(body, 'scrollHeight', {
      configurable: true,
      get: () => {
        layoutReads += 1;
        return origScrollHeight.call(body);
      },
    });
    const controllers: ReactiveController[] = [];
    const host = Object.assign(body, {
      hasUpdated: true,
      addController(c: ReactiveController) { controllers.push(c); },
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    }) as unknown as ReactiveControllerHost & HTMLElement & { readonly hasUpdated: boolean };

    let regionName = 'Initial';
    let includeRole = true;
    const controller = new ScrollRegionController(host, () => [{ el: body, name: regionName, role: includeRole }]);
    try {
      // Multiple hostUpdated() calls in one frame perform zero synchronous layout reads.
      for (const c of controllers) c.hostUpdated?.();
      for (const c of controllers) c.hostUpdated?.();
      expect(layoutReads, 'hostUpdated() defers layout reads to rAF').to.equal(0);

      await nextFrame();
      expect(layoutReads).to.equal(1);
      expect(body.getAttribute('tabindex')).to.equal('0');
      expect(body.getAttribute('role')).to.equal('region');
      expect(body.getAttribute('aria-label')).to.equal('Initial');

      // Metadata-only updates apply synchronously without forcing layout or scheduling a frame.
      const beforeMeta = layoutReads;
      regionName = 'Renamed';
      includeRole = false;
      for (const c of controllers) c.hostUpdated?.();
      expect(layoutReads, 'metadata update performs no sync layout read').to.equal(beforeMeta);
      expect(body.getAttribute('aria-label')).to.equal('Renamed');
      expect(body.hasAttribute('role')).to.equal(false);

      // A structural change queues a frame that elements() flushes synchronously.
      const extra = document.createElement('div');
      extra.style.blockSize = '40px';
      body.append(extra);
      for (const c of controllers) c.hostUpdated?.();
      expect(layoutReads, 'structural change defers layout read until frame or elements()').to.equal(beforeMeta);
      expect(controller.elements().length).to.equal(1);
      expect(layoutReads).to.equal(beforeMeta + 1);

      // Clearing name and toggling role back on applies via metadata updater without layout reads.
      regionName = '';
      includeRole = true;
      for (const c of controllers) c.hostUpdated?.();
      expect(body.hasAttribute('aria-label')).to.equal(false);
      expect(body.getAttribute('role')).to.equal('region');
    } finally {
      for (const c of controllers) c.hostDisconnected?.();
      delete (body as { scrollHeight?: unknown }).scrollHeight;
    }
  });

  it('tracks shadow host attributes, child swaps, target removal, detached hosts, and non-rAF fallback', async () => {
    const hostEl = await fixture<HTMLElement>(html`<div></div>`);
    const shadow = hostEl.attachShadow({ mode: 'open' });
    const body = document.createElement('div');
    body.style.cssText = 'block-size:40px;overflow:auto';
    const childA = document.createElement('div');
    childA.style.blockSize = '200px';
    body.append(childA);
    shadow.append(body);

    const controllers: ReactiveController[] = [];
    const host = Object.assign(hostEl, {
      hasUpdated: true,
      addController(c: ReactiveController) { controllers.push(c); },
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    }) as unknown as ReactiveControllerHost & HTMLElement & { readonly hasUpdated: boolean };

    let includeBody = true;
    let label: string | undefined = 'Shadow body';
    const controller = new ScrollRegionController(host, () => (includeBody ? [{ el: body, name: label }] : []));
    const originalRaf = window.requestAnimationFrame;
    try {
      // hostConnected() after hasUpdated schedules a sync; toggling host attributes invalidates cache.
      for (const c of controllers) c.hostConnected?.();
      await nextFrame();
      expect(body.getAttribute('aria-label')).to.equal('Shadow body');

      hostEl.setAttribute('data-variant', 'compact');
      // Same-count child swap (1 -> 1) forces observeContent to re-observe the new child.
      const childB = document.createElement('div');
      childB.style.blockSize = '220px';
      body.replaceChildren(childB);
      label = 'Updated via sync';
      controller.sync();
      expect(body.getAttribute('aria-label')).to.equal('Updated via sync');

      // Dropping target in sync() cleans up its region.
      includeBody = false;
      controller.sync();
      expect(body.hasAttribute('tabindex')).to.equal(false);

      // Re-add and verify hostUpdated() drops a removed target in syncMetadataWithoutLayout()
      // without scheduling an unnecessary animation frame when no targets remain.
      includeBody = true;
      controller.sync();
      expect(body.getAttribute('tabindex')).to.equal('0');
      let rafCalls = 0;
      window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
        rafCalls += 1;
        return originalRaf.call(window, cb);
      }) as typeof window.requestAnimationFrame;
      includeBody = false;
      for (const c of controllers) c.hostUpdated?.();
      for (const c of controllers) c.hostConnected?.();
      expect(body.hasAttribute('tabindex')).to.equal(false);
      expect(rafCalls, 'empty target lists must not schedule idle animation frames').to.equal(0);

      // Non-rAF fallback runs sync immediately.
      includeBody = true;
      (window as unknown as { requestAnimationFrame?: typeof window.requestAnimationFrame }).requestAnimationFrame = undefined;
      for (const c of controllers) c.hostUpdated?.();
      expect(body.getAttribute('tabindex')).to.equal('0');

      // Detached hostUpdated() and sync() release regions instead of observing detached DOM.
      hostEl.remove();
      for (const c of controllers) c.hostUpdated?.();
      expect(body.hasAttribute('tabindex')).to.equal(false);
      controller.sync();
      expect(controller.elements().length).to.equal(0);
    } finally {
      window.requestAnimationFrame = originalRaf;
      for (const c of controllers) c.hostDisconnected?.();
    }
  });
});
