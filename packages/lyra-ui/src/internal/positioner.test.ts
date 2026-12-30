import { fixture, expect, html } from '@open-wc/testing';
import { platform as floatingPlatform } from '@floating-ui/dom';
import { place as placePublic } from '../utilities/positioner.js';
import { createPlacementSyncOwnershipController, createPlacementStyleTransaction, place, placeAnchoredSurfaceSession, trackRect, type VirtualAnchor } from './positioner.js';
import { virtualAnchorFromRect } from './positioner-geometry.js';
import { waitFor } from '../../test/frames.js';

it('positions the popup relative to the anchor', async () => {
  const wrap = await fixture(html`
    <div>
      <button id="a" style="position:absolute; top:100px; left:100px;">x</button>
      <div id="p" style="width:50px; height:20px;">pop</div>
    </div>
  `);
  const a = wrap.querySelector('#a') as HTMLElement;
  const p = wrap.querySelector('#p') as HTMLElement;

  const stop = place(a, p);
  // autoUpdate schedules an async computePosition; wait a frame for it to land.
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  await new Promise((r) => requestAnimationFrame(() => r(null)));

  expect(p.style.position).to.equal('fixed');
  expect(p.style.left).to.not.be.empty;
  expect(p.style.top).to.not.be.empty;
  expect(p.style.getPropertyValue('--lr-positioner-available-inline-size')).to.match(/^\d+(?:\.\d+)?px$/);
  expect(p.style.getPropertyValue('--lr-positioner-available-block-size')).to.match(/^\d+(?:\.\d+)?px$/);
  stop();
});

it('defaults an arrow to zero corner padding and honors an explicit positive inset', async () => {
  const wrap = await fixture<HTMLElement>(html`<div>
    <div id="anchor" style="position:fixed;left:140px;top:100px;width:4px;height:20px"></div>
    <div id="popup" style="width:160px;height:60px;margin:0;padding:0;border:0">
      <div id="arrow" style="position:absolute;left:0;top:-5px;width:10px;height:10px;margin:0;padding:0;border:0"></div>
    </div>
  </div>`);
  const anchor = wrap.querySelector<HTMLElement>('#anchor')!;
  const popup = wrap.querySelector<HTMLElement>('#popup')!;
  const arrow = wrap.querySelector<HTMLElement>('#arrow')!;
  const placements: { popupLeft: number; arrowInset: number }[] = [];
  let stop: (() => void) | undefined;
  try {
    for (const arrowPadding of [undefined, 0, 20]) {
      let first: {
        placement: string;
        arrowX: number | undefined;
        popupLeft: number;
        popupTop: number;
        popupWidth: number;
        arrowLeft: number;
        arrowTop: number;
        arrowWidth: number;
        anchorCenter: number;
        anchorBottom: number;
      } | undefined;
      stop = placePublic(anchor, popup, {
        placement: 'bottom-start', flip: false, shift: false, offset: 0, arrow,
        ...(arrowPadding === undefined ? {} : { arrowPadding }),
        onPlaced(result) {
          if (result.arrow?.x !== undefined) arrow.style.left = `${result.arrow.x}px`;
          if (first) return;
          const panel = popup.getBoundingClientRect();
          const tip = arrow.getBoundingClientRect();
          const reference = anchor.getBoundingClientRect();
          first = {
            placement: result.placement, arrowX: result.arrow?.x,
            popupLeft: panel.left, popupTop: panel.top, popupWidth: panel.width,
            arrowLeft: tip.left, arrowTop: tip.top, arrowWidth: tip.width,
            anchorCenter: reference.left + reference.width / 2, anchorBottom: reference.bottom,
          };
        },
      });
      const bounds = await waitFor(() => first, value => value !== undefined);
      if (!bounds) throw new Error('The arrow placement did not publish geometry');
      const expectedInset = arrowPadding ?? 0;
      expect(bounds.placement).to.equal('bottom-start');
      expect(bounds.popupWidth).to.be.closeTo(160, 0.25);
      expect(bounds.popupTop).to.be.closeTo(bounds.anchorBottom, 0.25);
      expect(bounds.arrowWidth).to.be.closeTo(10, 0.25);
      expect(bounds.arrowTop).to.be.closeTo(bounds.popupTop - 5, 0.25);
      expect(bounds.arrowX).to.be.closeTo(expectedInset, 0.25);
      expect(bounds.arrowLeft - bounds.popupLeft, `arrow padding ${String(arrowPadding)}`).to.be.closeTo(expectedInset, 0.25);
      expect(bounds.arrowLeft + bounds.arrowWidth / 2).to.be.closeTo(bounds.anchorCenter, 0.25);
      placements.push({ popupLeft: bounds.popupLeft, arrowInset: bounds.arrowLeft - bounds.popupLeft });
      stop(); stop = undefined;
    }
    expect(placements[0]!.popupLeft).to.be.closeTo(placements[1]!.popupLeft, 0.25);
    expect(placements[0]!.arrowInset).to.be.closeTo(placements[1]!.arrowInset, 0.25);
    expect(placements[2]!.popupLeft).to.be.closeTo(placements[0]!.popupLeft - 20, 0.25);
  } finally {
    stop?.();
  }
});

for (const placement of ['top', 'bottom', 'left', 'right'] as const) {
  it(`shifts across the ${placement} placement axis only when explicitly requested`, async () => {
    const wrap = await fixture(html`<div>
      <div id="boundary" style="position:fixed;left:100px;top:100px;width:200px;height:200px;pointer-events:none"></div>
      <div id="popup" style="width:60px;height:60px"></div>
    </div>`);
    const boundary = wrap.querySelector<HTMLElement>('#boundary')!;
    const popup = wrap.querySelector<HTMLElement>('#popup')!;
    const vertical = placement === 'top' || placement === 'bottom';
    const before = placement === 'top' || placement === 'left';
    const coordinate = before ? 60 : 340;
    const reference = virtualAnchorFromRect({ x: vertical ? 200 : coordinate, y: vertical ? coordinate : 200, contextElement: boundary });
    let stop: (() => void) | undefined;
    try {
      for (const crossAxis of [undefined, false, true]) {
        let bounds: DOMRect | undefined;
        stop = placePublic(reference, popup, {
          placement, flip: false, boundary, padding: 8,
          ...(crossAxis === undefined ? {} : { shiftCrossAxis: crossAxis }),
          onPlaced: () => { bounds ??= popup.getBoundingClientRect(); },
        });
        await waitFor(() => bounds, value => value !== undefined);
        const panel = bounds!;
        const clip = boundary.getBoundingClientRect();
        if (crossAxis) {
          expect(panel.left).to.be.at.least(clip.left + 7);
          expect(panel.right).to.be.at.most(clip.right - 7);
          expect(panel.top).to.be.at.least(clip.top + 7);
          expect(panel.bottom).to.be.at.most(clip.bottom - 7);
        } else if (vertical) {
          expect(before ? panel.bottom < clip.top : panel.top > clip.bottom).to.equal(true);
        } else {
          expect(before ? panel.right < clip.left : panel.left > clip.right).to.equal(true);
        }
        stop(); stop = undefined;
      }
    } finally { stop?.(); }
  });
}

for (const autoSize of [undefined, 'vertical', 'horizontal', 'both'] as const) {
  it(`positions the CSS-constrained box before its first callback with autoSize ${String(autoSize)}`, async () => {
    const wrap = await fixture(html`
      <div>
        <div id="anchor" style="position:fixed;top:150px;left:100px;width:50px;height:20px"></div>
        <div id="popup" style="width:100px;height:300px;
          max-height:var(--lr-positioner-available-block-size,300px)">pop</div>
      </div>
    `);
    const anchor = wrap.querySelector<HTMLElement>('#anchor')!;
    const popup = wrap.querySelector<HTMLElement>('#popup')!;
    let first: { top: number; bottom: number; height: number } | undefined;
    const stop = place(anchor, popup, {
      placement: 'top-start',
      flip: false,
      shift: false,
      padding: 8,
      autoSize,
      autoSizePadding: 12,
      onPlaced() {
        // Preserve the first publication; a later resize delivery cannot repair this evidence.
        if (first) return;
        const { top, bottom, height } = popup.getBoundingClientRect();
        first = { top, bottom, height };
      },
    });
    try {
      const bounds = await waitFor(() => first, (value) => value !== undefined);
      if (!bounds) throw new Error('The first placement did not publish geometry');
      const expectedPadding = autoSize === 'vertical' || autoSize === 'both' ? 12 : 8;
      expect(bounds.top).to.be.at.least(expectedPadding - 1);
      expect(bounds.bottom).to.be.closeTo(anchor.getBoundingClientRect().top - 4, 1);
      expect(bounds.height).to.be.lessThan(300);
    } finally {
      stop();
    }
  });
}

it('starts one placement per popup viewport resize even without a context element', async () => {
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="Positioning"></iframe>`);
  const viewport = iframe.contentWindow!.visualViewport;
  if (!viewport) return;
  const doc = iframe.contentDocument!;
  const popup = doc.body.appendChild(doc.createElement('div'));
  let reads = 0;
  const stop = place({
    getBoundingClientRect() {
      reads++;
      return new DOMRect(10, 10, 20, 20);
    },
  }, popup);
  try {
    // Each placement validates the reference synchronously before computing geometry.
    const before = reads;
    viewport.dispatchEvent(new Event('resize'));
    expect(reads - before).to.equal(1);
  } finally {
    stop();
  }
  const stopped = reads;
  viewport.dispatchEvent(new Event('resize'));
  expect(reads).to.equal(stopped);
});

it('refreshes available space when the visual viewport changes', async () => {
  const wrap = await fixture(html`
    <div>
      <button id="a" style="position:absolute; top:100px; left:100px;">x</button>
      <div id="p" style="width:50px; height:20px;">pop</div>
    </div>
  `);
  const a = wrap.querySelector('#a') as HTMLElement;
  const p = wrap.querySelector('#p') as HTMLElement;
  const visualViewport = window.visualViewport;

  if (!visualViewport) return;

  const stop = place(a, p);
  await waitFor(
    () => p.style.getPropertyValue('--lr-positioner-available-block-size'),
    (value) => value !== '',
  );
  const initialTop = p.style.top;
  visualViewport.dispatchEvent(new Event('resize'));
  await waitFor(
    () => p.style.top,
    (top) => top !== '' && top === initialTop,
  );
  expect(p.style.getPropertyValue('--lr-positioner-available-block-size')).to.match(/^\d+(?:\.\d+)?px$/);
  stop();
});

for (const autoSize of [undefined, 'vertical', 'horizontal', 'both'] as const) {
  it(`positions the width-constrained box before its first callback with autoSize ${String(autoSize)}`, async () => {
    const wrap = await fixture(html`
      <div>
        <div id="anchor" style="position:fixed;top:100px;left:150px;width:20px;height:50px"></div>
        <div id="popup" style="width:300px;height:100px;
          max-width:var(--lr-positioner-available-inline-size,300px)">pop</div>
      </div>
    `);
    const anchor = wrap.querySelector<HTMLElement>('#anchor')!;
    const popup = wrap.querySelector<HTMLElement>('#popup')!;
    let first: { left: number; right: number; width: number } | undefined;
    const stop = place(anchor, popup, {
      placement: 'left-start',
      flip: false,
      shift: false,
      padding: 8,
      autoSize,
      autoSizePadding: 12,
      onPlaced() {
        // Preserve the first publication; a later resize delivery cannot repair this evidence.
        if (first) return;
        const { left, right, width } = popup.getBoundingClientRect();
        first = { left, right, width };
      },
    });
    try {
      const bounds = await waitFor(() => first, (value) => value !== undefined);
      if (!bounds) throw new Error('The first placement did not publish geometry');
      const expectedPadding = autoSize === 'horizontal' || autoSize === 'both' ? 12 : 8;
      expect(bounds.left).to.be.at.least(expectedPadding - 1);
      expect(bounds.right).to.be.closeTo(anchor.getBoundingClientRect().left - 4, 1);
      expect(bounds.width).to.be.lessThan(300);
    } finally {
      stop();
    }
  });
}

it('tracks visual viewport rect changes until its cleanup runs', async () => {
  const target = await fixture<HTMLElement>(html`<div style="inline-size: 80px; block-size: 30px"></div>`);
  const updates: DOMRect[] = [];
  const stop = trackRect(target, (rect) => updates.push(rect));
  const visualViewport = window.visualViewport;

  expect(updates.length, 'trackRect reports the initial rect exactly once').to.equal(1);
  const initial = updates[0]!;
  const expectedInitial = target.getBoundingClientRect();
  expect([initial.left, initial.top, initial.width, initial.height]).to.deep.equal([
    expectedInitial.left,
    expectedInitial.top,
    expectedInitial.width,
    expectedInitial.height,
  ]);

  if (!visualViewport) {
    stop();
    return;
  }

  try {
    for (const type of ['resize', 'scroll']) {
      const before = updates.length;
      visualViewport.dispatchEvent(new Event(type));
      expect(updates.length - before, `one rect per viewport ${type}`).to.equal(1);
    }
  } finally {
    stop();
  }
  const afterStop = updates.length;
  visualViewport.dispatchEvent(new Event('resize'));
  visualViewport.dispatchEvent(new Event('scroll'));
  expect(updates.length, 'cleanup removes the visual viewport listeners').to.equal(afterStop);
});

it('publishes a hover bridge quad for every placement axis and direction', async () => {
  const wrap = await fixture(html`
    <div>
      <button id="anchor" style="position: fixed; top: 240px; left: 320px; width: 80px; height: 40px;">Anchor</button>
      <div id="popup" style="width: 60px; height: 30px;">Popup</div>
      <div id="bridge"></div>
    </div>
  `);
  const anchor = wrap.querySelector('#anchor') as HTMLElement;
  const popup = wrap.querySelector('#popup') as HTMLElement;
  const bridge = wrap.querySelector('#bridge') as HTMLElement;
  const corners = ['top-left', 'top-right', 'bottom-right', 'bottom-left'] as const;
  const scenarios: Array<{
    placement: 'bottom' | 'top' | 'right' | 'left';
    expected(anchorRect: DOMRect, popupRect: DOMRect): number[][];
  }> = [
    {
      placement: 'bottom',
      expected: (anchorRect, popupRect) => [
        [anchorRect.left, anchorRect.bottom],
        [anchorRect.right, anchorRect.bottom],
        [popupRect.right, popupRect.top],
        [popupRect.left, popupRect.top],
      ],
    },
    {
      placement: 'top',
      expected: (anchorRect, popupRect) => [
        [popupRect.left, popupRect.bottom],
        [popupRect.right, popupRect.bottom],
        [anchorRect.right, anchorRect.top],
        [anchorRect.left, anchorRect.top],
      ],
    },
    {
      placement: 'right',
      expected: (anchorRect, popupRect) => [
        [anchorRect.right, anchorRect.top],
        [popupRect.left, popupRect.top],
        [popupRect.left, popupRect.bottom],
        [anchorRect.right, anchorRect.bottom],
      ],
    },
    {
      placement: 'left',
      expected: (anchorRect, popupRect) => [
        [popupRect.right, popupRect.top],
        [anchorRect.left, anchorRect.top],
        [anchorRect.left, anchorRect.bottom],
        [popupRect.right, popupRect.bottom],
      ],
    },
  ];

  for (const scenario of scenarios) {
    for (const corner of corners) {
      bridge.style.removeProperty(`--lr-positioner-hover-bridge-${corner}-x`);
      bridge.style.removeProperty(`--lr-positioner-hover-bridge-${corner}-y`);
    }
    let resolvedPlacement = '';
    const stop = place(anchor, popup, {
      placement: scenario.placement,
      flip: false,
      shift: false,
      hoverBridge: bridge,
      onPlaced: ({ placement }) => {
        resolvedPlacement = placement;
      },
    });

    await waitFor(
      () => bridge.style.getPropertyValue('--lr-positioner-hover-bridge-top-left-x'),
      (value) => value !== '',
    );
    await waitFor(
      () => resolvedPlacement,
      (placement) => placement === scenario.placement,
    );

    const quad = corners.map((corner) => [
      Number.parseFloat(bridge.style.getPropertyValue(`--lr-positioner-hover-bridge-${corner}-x`)),
      Number.parseFloat(bridge.style.getPropertyValue(`--lr-positioner-hover-bridge-${corner}-y`)),
    ]);
    expect(quad, `${scenario.placement} bridge corners`).to.deep.equal(
      scenario.expected(anchor.getBoundingClientRect(), popup.getBoundingClientRect()),
    );
    stop();
  }
});

it('keeps tracking the anchor via autoUpdate until stop() is called', async () => {
  const wrap = await fixture(html`
    <div>
      <button id="a" style="position:absolute; top:100px; left:100px; height:20px;">x</button>
      <div id="p" style="width:50px; height:20px;">pop</div>
    </div>
  `);
  const a = wrap.querySelector('#a') as HTMLElement;
  const p = wrap.querySelector('#p') as HTMLElement;

  const stop = place(a, p);
  await waitFor(
    () => p.style.top,
    (top) => top !== '',
  );
  const initialTop = parseFloat(p.style.top);

  // Growing the anchor (ResizeObserver-driven) pushes the anchor's bottom
  // edge down; autoUpdate should recompute and follow it without any
  // explicit re-invocation of place().
  a.style.height = '200px';
  await waitFor(
    () => parseFloat(p.style.top),
    (top) => top > initialTop,
  );
  const trackedTop = parseFloat(p.style.top);
  expect(trackedTop).to.be.greaterThan(initialTop);

  // Once stopped, further anchor changes must no longer move the popup.
  stop();
  a.style.height = '400px';
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  // wait-reason: asserting the popup does NOT move after stop()
  await new Promise((r) => setTimeout(r, 50));
  expect(parseFloat(p.style.top)).to.equal(trackedTop);
});

it('invalidates an in-flight placement before cleanup returns', async () => {
  const wrap = await fixture(html`
    <div>
      <button id="a" style="position:absolute; top:100px; left:100px;">x</button>
      <div id="p" style="width:50px; height:20px;">pop</div>
    </div>
  `);
  const anchor = wrap.querySelector('#a') as HTMLElement;
  const popup = wrap.querySelector('#p') as HTMLElement;
  let placedCount = 0;

  const stop = place(anchor, popup, { onPlaced: () => placedCount++ });
  stop();
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

  expect(popup.style.left).to.equal('');
  expect(popup.style.top).to.equal('');
  expect(placedCount).to.equal(0);
});

it('lets a replacement placement win while the cleaned-up run is still in flight', async () => {
  const wrap = await fixture(html`
    <div>
      <button id="first" style="position:absolute; top:40px; left:40px;">first</button>
      <button id="second" style="position:absolute; top:180px; left:300px;">second</button>
      <div id="popup" style="width:50px; height:20px;">pop</div>
    </div>
  `);
  const first = wrap.querySelector('#first') as HTMLElement;
  const second = wrap.querySelector('#second') as HTMLElement;
  const popup = wrap.querySelector('#popup') as HTMLElement;
  let obsoletePlacements = 0;
  let currentPlacements = 0;

  const stopFirst = place(first, popup, { onPlaced: () => obsoletePlacements++ });
  stopFirst();
  const stopSecond = place(second, popup, { onPlaced: () => currentPlacements++ });
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

  expect(obsoletePlacements).to.equal(0);
  expect(currentPlacements).to.be.greaterThan(0);
  expect(parseFloat(popup.style.left)).to.be.closeTo(300, 1);
  stopSecond();
});

it('does not let an older rollback replace a newer identical committed style write', async () => {
  const element = await fixture<HTMLElement>(html`<div></div>`);
  element.style.setProperty('--transaction-probe', 'baseline', 'important');
  const older = createPlacementStyleTransaction();
  const newer = createPlacementStyleTransaction();

  older.set(element, '--transaction-probe', 'shared', 'important');
  newer.set(element, '--transaction-probe', 'shared', 'important');
  newer.commit();
  older.rollback();

  expect(element.style.getPropertyValue('--transaction-probe')).to.equal('shared');
  expect(element.style.getPropertyPriority('--transaction-probe')).to.equal('important');
});

it('preserves an observable external value and priority written over a placement transaction', async () => {
  const element = await fixture<HTMLElement>(html`<div></div>`);
  element.style.setProperty('--transaction-probe', 'baseline', 'important');
  const transaction = createPlacementStyleTransaction();

  transaction.set(element, '--transaction-probe', 'owned');
  element.style.setProperty('--transaction-probe', 'external', 'important');
  transaction.rollback();

  expect(element.style.getPropertyValue('--transaction-probe')).to.equal('external');
  expect(element.style.getPropertyPriority('--transaction-probe')).to.equal('important');
});

it('rebases a repeated write after a newer placement transaction commits', async () => {
  const element = await fixture<HTMLElement>(html`<div></div>`);
  element.style.setProperty('--transaction-probe', 'baseline', 'important');
  const older = createPlacementStyleTransaction();
  const newer = createPlacementStyleTransaction();

  older.set(element, '--transaction-probe', 'older-first');
  newer.set(element, '--transaction-probe', 'newer-committed', 'important');
  newer.commit();
  older.set(element, '--transaction-probe', 'older-second');
  older.rollback();

  expect(element.style.getPropertyValue('--transaction-probe')).to.equal('newer-committed');
  expect(element.style.getPropertyPriority('--transaction-probe')).to.equal('important');
});

it('rebases a repeated write after an observable external style change', async () => {
  const element = await fixture<HTMLElement>(html`<div></div>`);
  element.style.setProperty('--transaction-probe', 'baseline', 'important');
  const transaction = createPlacementStyleTransaction();

  transaction.set(element, '--transaction-probe', 'owned-first');
  element.style.setProperty('--transaction-probe', 'external', 'important');
  transaction.set(element, '--transaction-probe', 'owned-second');
  transaction.rollback();

  expect(element.style.getPropertyValue('--transaction-probe')).to.equal('external');
  expect(element.style.getPropertyPriority('--transaction-probe')).to.equal('important');
});

it('fails closed when a public virtual anchor rejects positioning', async () => {
  const popup = await fixture<HTMLElement>(html`
    <div style="width:50px; height:20px; left:11px; top:12px;">pop</div>
  `);
  popup.style.setProperty('--lr-positioner-available-inline-size', 'sentinel-inline');
  popup.style.setProperty('--lr-positioner-available-block-size', 'sentinel-block');
  const failure = new Error('hostile virtual anchor geometry');
  let geometryReads = 0;
  let placedCount = 0;
  const unhandled: unknown[] = [];
  const onUnhandled = (event: PromiseRejectionEvent) => {
    unhandled.push(event.reason);
    event.preventDefault();
  };
  window.addEventListener('unhandledrejection', onUnhandled);

  let stop: () => void = () => {};
  try {
    stop = place(
      {
        getBoundingClientRect() {
          geometryReads += 1;
          throw failure;
        },
      },
      popup,
      { onPlaced: () => placedCount++ },
    );
    await waitFor(() => geometryReads, (reads) => reads > 0);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(unhandled.length).to.equal(0);
    expect(placedCount).to.equal(0);
    expect(popup.style.left).to.equal('11px');
    expect(popup.style.top).to.equal('12px');
    expect(popup.style.getPropertyValue('--lr-positioner-available-inline-size')).to.equal('sentinel-inline');
    expect(popup.style.getPropertyValue('--lr-positioner-available-block-size')).to.equal('sentinel-block');

    const readsAfterFailure = geometryReads;
    window.dispatchEvent(new Event('resize'));
    window.visualViewport?.dispatchEvent(new Event('resize'));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(geometryReads).to.equal(readsAfterFailure);
  } finally {
    stop();
    window.removeEventListener('unhandledrejection', onUnhandled);
  }
});

it('fails closed before committing placement when hover-bridge geometry throws', async () => {
  const wrap = await fixture(html`
    <div>
      <button id="stable-anchor" style="position: fixed; top: 20px; left: 20px;">anchor</button>
      <div
        id="popup"
        style="--sentinel-width: 50px; --sentinel-height: 20px;
          width: var(--sentinel-width); height: var(--sentinel-height); left: 11px; top: 12px;"
      >
        pop
      </div>
      <div id="bridge"></div>
    </div>
  `);
  const stableAnchor = wrap.querySelector('#stable-anchor') as HTMLElement;
  const popup = wrap.querySelector('#popup') as HTMLElement;
  const bridge = wrap.querySelector('#bridge') as HTMLElement;
  popup.style.setProperty('--lr-positioner-available-inline-size', 'sentinel-inline');
  popup.style.setProperty('--lr-positioner-available-block-size', 'sentinel-block');
  bridge.style.setProperty('--lr-positioner-hover-bridge-top-left-x', 'sentinel-x');
  bridge.style.setProperty('--lr-positioner-hover-bridge-top-left-y', 'sentinel-y');
  const failure = new Error('late hostile virtual anchor geometry');
  const anchorRect = new DOMRect(100, 100, 50, 20);
  let geometryReads = 0;
  let placedCount = 0;
  const unhandled: unknown[] = [];
  const onUnhandled = (event: PromiseRejectionEvent) => {
    unhandled.push(event.reason);
    event.preventDefault();
  };
  window.addEventListener('unhandledrejection', onUnhandled);

  let stop: () => void = () => {};
  let stopUnsynced: () => void = () => {};
  try {
    stop = place(
      {
        getBoundingClientRect() {
          geometryReads += 1;
          if (geometryReads === 1) return anchorRect;
          throw failure;
        },
      },
      popup,
      {
        flip: false,
        hoverBridge: bridge,
        onPlaced: () => placedCount++,
        shift: false,
        sync: 'both',
      },
    );
    await waitFor(() => geometryReads, (reads) => reads > 1);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(unhandled.length).to.equal(0);
    expect(placedCount).to.equal(0);
    expect(popup.style.left).to.equal('11px');
    expect(popup.style.top).to.equal('12px');
    expect(popup.style.width).to.equal('var(--sentinel-width)');
    expect(popup.style.height).to.equal('var(--sentinel-height)');
    expect(popup.style.getPropertyValue('--lr-positioner-available-inline-size')).to.equal('sentinel-inline');
    expect(popup.style.getPropertyValue('--lr-positioner-available-block-size')).to.equal('sentinel-block');
    expect(bridge.style.getPropertyValue('--lr-positioner-hover-bridge-top-left-x')).to.equal('sentinel-x');
    expect(bridge.style.getPropertyValue('--lr-positioner-hover-bridge-top-left-y')).to.equal('sentinel-y');

    stopUnsynced = place(stableAnchor, popup, { flip: false, shift: false });
    await waitFor(() => popup.style.left, (value) => value !== '11px');
    expect(popup.style.width).to.equal('var(--sentinel-width)');
    expect(popup.style.height).to.equal('var(--sentinel-height)');
    stopUnsynced();

    const readsAfterFailure = geometryReads;
    window.dispatchEvent(new Event('resize'));
    window.visualViewport?.dispatchEvent(new Event('resize'));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(geometryReads).to.equal(readsAfterFailure);
  } finally {
    stopUnsynced();
    stop();
    window.removeEventListener('unhandledrejection', onUnhandled);
  }
});

it('does not release newer external dimensions after a synced replacement rolls back', async () => {
  const wrap = await fixture(html`
    <div>
      <button id="stable-anchor" style="position: fixed; width: 80px; height: 30px;">anchor</button>
      <div id="popup" style="width: 41px !important; height: 42px !important;">pop</div>
      <div id="bridge"></div>
    </div>
  `);
  const stableAnchor = wrap.querySelector('#stable-anchor') as HTMLElement;
  const popup = wrap.querySelector('#popup') as HTMLElement;
  const bridge = wrap.querySelector('#bridge') as HTMLElement;
  let initialPlacements = 0;
  const stopInitial = place(stableAnchor, popup, {
    flip: false,
    onPlaced: () => initialPlacements++,
    shift: false,
    sync: 'both',
  });
  await waitFor(() => initialPlacements, (count) => count > 0);
  stopInitial();

  const anchorRect = new DOMRect(100, 100, 50, 20);
  let geometryReads = 0;
  let stopFailed: () => void = () => {};
  let stopUnsynced: () => void = () => {};
  try {
    stopFailed = place(
      {
        getBoundingClientRect() {
          geometryReads += 1;
          if (geometryReads === 1) return anchorRect;
          popup.style.setProperty('width', '99px', 'important');
          popup.style.setProperty('height', '44px', 'important');
          throw new Error('late synced replacement failure');
        },
      },
      popup,
      { flip: false, hoverBridge: bridge, shift: false, sync: 'both' },
    );
    await waitFor(() => geometryReads, (reads) => reads > 1);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    expect(popup.style.width).to.equal('99px');
    expect(popup.style.getPropertyPriority('width')).to.equal('important');
    expect(popup.style.height).to.equal('44px');
    expect(popup.style.getPropertyPriority('height')).to.equal('important');

    stopUnsynced = place(stableAnchor, popup, { flip: false, shift: false });
    expect(popup.style.width).to.equal('99px');
    expect(popup.style.getPropertyPriority('width')).to.equal('important');
    expect(popup.style.height).to.equal('44px');
    expect(popup.style.getPropertyPriority('height')).to.equal('important');
  } finally {
    stopUnsynced();
    stopFailed();
  }
});

it('does not claim external dimensions written before a synced replacement commits', async () => {
  const wrap = await fixture(html`
    <div>
      <button id="stable-anchor" style="position: fixed; width: 80px; height: 30px;">anchor</button>
      <div id="popup" style="width: 41px !important; height: 42px !important;">pop</div>
      <div id="bridge"></div>
    </div>
  `);
  const stableAnchor = wrap.querySelector('#stable-anchor') as HTMLElement;
  const popup = wrap.querySelector('#popup') as HTMLElement;
  const bridge = wrap.querySelector('#bridge') as HTMLElement;
  let initialPlacements = 0;
  const stopInitial = place(stableAnchor, popup, {
    flip: false,
    onPlaced: () => initialPlacements++,
    shift: false,
    sync: 'both',
  });
  await waitFor(() => initialPlacements, (count) => count > 0);
  stopInitial();

  const anchorRect = new DOMRect(100, 100, 50, 20);
  let geometryReads = 0;
  let replacementPlacements = 0;
  let stopReplacement: () => void = () => {};
  let stopUnsynced: () => void = () => {};
  try {
    stopReplacement = place(
      {
        getBoundingClientRect() {
          geometryReads += 1;
          if (geometryReads > 1) {
            popup.style.setProperty('width', '99px', 'important');
            popup.style.setProperty('height', '44px', 'important');
          }
          return anchorRect;
        },
      },
      popup,
      {
        flip: false,
        hoverBridge: bridge,
        onPlaced: () => replacementPlacements++,
        shift: false,
        sync: 'both',
      },
    );
    await waitFor(() => replacementPlacements, (count) => count > 0);
    stopReplacement();

    expect(popup.style.width).to.equal('99px');
    expect(popup.style.getPropertyPriority('width')).to.equal('important');
    expect(popup.style.height).to.equal('44px');
    expect(popup.style.getPropertyPriority('height')).to.equal('important');

    stopUnsynced = place(stableAnchor, popup, { flip: false, shift: false });
    expect(popup.style.width).to.equal('99px');
    expect(popup.style.getPropertyPriority('width')).to.equal('important');
    expect(popup.style.height).to.equal('44px');
    expect(popup.style.getPropertyPriority('height')).to.equal('important');
  } finally {
    stopUnsynced();
    stopReplacement();
  }
});

it('does not let an older sync completion erase a newer sync release marker', async () => {
  const popup = await fixture<HTMLElement>(html`<div style="width: 60px; height: 25px;"></div>`);
  const ownership = createPlacementSyncOwnershipController();
  const older = ownership.beginPlacement(popup);
  const olderUpdate = ownership.beginUpdate(older);
  const newer = ownership.beginPlacement(popup);
  const newerUpdate = ownership.beginUpdate(newer);

  ownership.publish(popup, newerUpdate, {
    width: { value: '60px', priority: '' },
    height: { value: '25px', priority: '' },
  });
  // The older computation settles last without owning either dimension. Its empty publication
  // must not erase the newer run's marker, which a later unsynced placement uses for release.
  ownership.publish(popup, olderUpdate, {});
  ownership.release(popup, ownership.beginPlacement(popup));

  expect([popup.style.width, popup.style.height]).to.deep.equal(['', '']);
});

it('lets an older successful sync own dimensions after a newer sync fails', async () => {
  const popup = await fixture<HTMLElement>(html`<div style="width: 50px; height: 20px;"></div>`);
  const ownership = createPlacementSyncOwnershipController();
  const older = ownership.beginPlacement(popup);
  const olderUpdate = ownership.beginUpdate(older);
  const newer = ownership.beginPlacement(popup);
  ownership.beginUpdate(newer); // The newer computation starts, then fails without publishing.

  ownership.publish(popup, olderUpdate, {
    width: { value: '50px', priority: '' },
    height: { value: '20px', priority: '' },
  });
  ownership.release(popup, ownership.beginPlacement(popup));

  expect([popup.style.width, popup.style.height]).to.deep.equal(['', '']);
});

it('does not let an obsolete placement recreate sync ownership after an unsynced release', async () => {
  const popup = await fixture<HTMLElement>(html`<div></div>`);
  const ownership = createPlacementSyncOwnershipController();
  const obsolete = ownership.beginPlacement(popup);
  const obsoleteUpdate = ownership.beginUpdate(obsolete);
  ownership.release(popup, ownership.beginPlacement(popup));

  popup.style.width = '50px';
  popup.style.height = '20px';
  ownership.publish(popup, obsoleteUpdate, {
    width: { value: '50px', priority: '' },
    height: { value: '20px', priority: '' },
  });
  ownership.release(popup, ownership.beginPlacement(popup));

  expect([popup.style.width, popup.style.height]).to.deep.equal(['50px', '20px']);
});

it('synchronously restores open middleware writes when placement is disposed', async () => {
  const wrap = await fixture(html`
    <div>
      <div
        id="popup"
        style="--sentinel-width: 50px; --sentinel-height: 20px;
          width: var(--sentinel-width) !important; height: var(--sentinel-height) !important;
          left: 11px; top: 12px;"
      >
        pop
      </div>
      <div id="bridge"></div>
    </div>
  `);
  const popup = wrap.querySelector('#popup') as HTMLElement;
  const bridge = wrap.querySelector('#bridge') as HTMLElement;
  popup.style.setProperty('--lr-positioner-available-inline-size', 'sentinel-inline', 'important');
  popup.style.setProperty('--lr-positioner-available-block-size', 'sentinel-block', 'important');
  const anchorRect = new DOMRect(100, 100, 50, 20);
  const snapshot = () => ({
    width: [popup.style.width, popup.style.getPropertyPriority('width')],
    height: [popup.style.height, popup.style.getPropertyPriority('height')],
    availableInline: [
      popup.style.getPropertyValue('--lr-positioner-available-inline-size'),
      popup.style.getPropertyPriority('--lr-positioner-available-inline-size'),
    ],
    availableBlock: [
      popup.style.getPropertyValue('--lr-positioner-available-block-size'),
      popup.style.getPropertyPriority('--lr-positioner-available-block-size'),
    ],
  });
  const sentinel = {
    width: ['var(--sentinel-width)', 'important'],
    height: ['var(--sentinel-height)', 'important'],
    availableInline: ['sentinel-inline', 'important'],
    availableBlock: ['sentinel-block', 'important'],
  };
  let geometryReads = 0;
  let beforeStop: ReturnType<typeof snapshot> | undefined;
  let afterStop: ReturnType<typeof snapshot> | undefined;
  let stop: () => void = () => {};

  stop = place(
    {
      getBoundingClientRect() {
        geometryReads += 1;
        if (geometryReads > 3) {
          beforeStop = snapshot();
          stop();
          afterStop = snapshot();
        }
        return anchorRect;
      },
    },
    popup,
    { flip: false, hoverBridge: bridge, shift: false, sync: 'both' },
  );
  await waitFor(() => geometryReads, (reads) => reads > 3);

  expect(beforeStop?.width).to.deep.equal(['50px', '']);
  expect(beforeStop?.height).to.deep.equal(['20px', '']);
  expect(beforeStop?.availableInline[0]).to.match(/^\d+(?:\.\d+)?px$/);
  expect(beforeStop?.availableInline[1]).to.equal('');
  expect(beforeStop?.availableBlock[0]).to.match(/^\d+(?:\.\d+)?px$/);
  expect(beforeStop?.availableBlock[1]).to.equal('');
  expect(afterStop).to.deep.equal(sentinel);

  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(snapshot()).to.deep.equal(sentinel);
  expect(popup.style.left).to.equal('11px');
  expect(popup.style.top).to.equal('12px');
});

it('handles a rejected placement after cleanup and disconnect without a global rejection', async () => {
  const popup = await fixture<HTMLElement>(html`<div style="width:50px; height:20px;">pop</div>`);
  const unhandled: unknown[] = [];
  const onUnhandled = (event: PromiseRejectionEvent) => {
    unhandled.push(event.reason);
    event.preventDefault();
  };
  window.addEventListener('unhandledrejection', onUnhandled);

  try {
    const stop = place(
      { getBoundingClientRect: () => { throw new Error('late disconnected geometry'); } },
      popup,
    );
    popup.remove();
    stop();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(unhandled.length).to.equal(0);
    expect(popup.style.left).to.equal('');
    expect(popup.style.top).to.equal('');
  } finally {
    window.removeEventListener('unhandledrejection', onUnhandled);
  }
});

it('does not swallow an exception deliberately thrown by onPlaced', async function () {
  // WTR's own client-side test harness (index.html) registers its global unhandledrejection/error
  // handlers before any test module runs, and reports to the runner via console.error immediately
  // -- independent of, and ahead of, this test's own later-added listener calling
  // event.preventDefault() (listener order on the same target is FIFO; WTR's handler has already
  // reported by the time this one's turn comes). This test's whole premise -- proving an onPlaced
  // exception becomes a genuine, engine-level uncaught rejection -- is therefore structurally
  // incompatible with strict-console mode (WTR_STRICT_CONSOLE=1, set by CI's full-engine.yml): no
  // amount of test-side event handling can suppress WTR's own report. Every other engine/lane still
  // runs this test with strict console off, so the guarantee itself stays covered.
  if (globalThis.__LYRA_WTR_STRICT_CONSOLE__) this.skip();
  const popup = await fixture<HTMLElement>(html`<div style="width:50px; height:20px;">pop</div>`);
  const anchor: VirtualAnchor = {
    getBoundingClientRect: () => new DOMRect(100, 100, 0, 0),
  };
  const failure = new Error('consumer onPlaced failure');
  let failureThrown = false;
  let stop: () => void = () => {};
  const unhandled: unknown[] = [];
  const onUnhandled = (event: PromiseRejectionEvent) => {
    unhandled.push(event.reason);
    event.preventDefault();
  };
  window.addEventListener('unhandledrejection', onUnhandled);

  try {
    stop = place(anchor, popup, {
      onPlaced: () => {
        if (failureThrown) return;
        failureThrown = true;
        // Stop the auto-update loop before surfacing the deliberate consumer failure. Otherwise a
        // callback already queued by the initial observer pass could surface the same failure twice.
        stop();
        throw failure;
      },
    });
    await waitFor(() => unhandled.length, (count) => count > 0);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(unhandled).to.deep.equal([failure]);
  } finally {
    stop();
    window.removeEventListener('unhandledrejection', onUnhandled);
  }
});

it('honors a custom offset from PlaceOptions', async () => {
  const wrap = await fixture(html`
    <div>
      <button id="a" style="position:absolute; top:100px; left:100px; width:80px; height:20px;">x</button>
      <div id="p" style="width:50px; height:20px;">pop</div>
    </div>
  `);
  const a = wrap.querySelector('#a') as HTMLElement;
  const p = wrap.querySelector('#p') as HTMLElement;

  const stop = place(a, p, { offset: 50 });
  await waitFor(
    () => p.style.top,
    (top) => top !== '',
  );

  // Default placement is 'bottom-start', so the gap between the anchor's
  // bottom edge and the popup's top edge should equal the requested offset,
  // not the built-in default of 4.
  const gap = p.getBoundingClientRect().top - a.getBoundingClientRect().bottom;
  expect(gap).to.be.closeTo(50, 1);
  stop();
});

it('honors a custom placement from PlaceOptions', async () => {
  const wrap = await fixture(html`
    <div>
      <button id="a" style="position:absolute; top:200px; left:100px; width:80px; height:20px;">x</button>
      <div id="p" style="width:50px; height:20px;">pop</div>
    </div>
  `);
  const a = wrap.querySelector('#a') as HTMLElement;
  const p = wrap.querySelector('#p') as HTMLElement;

  const stop = place(a, p, { placement: 'top-end' });
  await waitFor(
    () => p.style.top,
    (top) => top !== '',
  );

  const anchorRect = a.getBoundingClientRect();
  const popupRect = p.getBoundingClientRect();
  // A 'top-*' placement puts the popup above the anchor, unlike the default
  // 'bottom-start' (which would put it below).
  expect(popupRect.bottom).to.be.at.most(anchorRect.top);
  // '-end' alignment lines the popup's trailing edge up with the anchor's
  // trailing edge (the right edge, in this LTR fixture).
  expect(popupRect.right).to.be.closeTo(anchorRect.right, 1);
  stop();
});

it('positions the popup relative to a virtual anchor with no backing DOM element', async () => {
  const wrap = await fixture(html`
    <div>
      <div id="p" style="width:50px; height:20px;">pop</div>
    </div>
  `);
  const p = wrap.querySelector('#p') as HTMLElement;
  const anchor: VirtualAnchor = {
    getBoundingClientRect: () => new DOMRect(100, 100, 0, 0),
  };

  const stop = place(anchor, p);
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  await new Promise((r) => requestAnimationFrame(() => r(null)));

  expect(p.style.position).to.equal('fixed');
  expect(p.style.left).to.not.be.empty;
  expect(p.style.top).to.not.be.empty;
  // Default placement 'bottom-start' + default 4px offset puts the popup's
  // top edge 4px below the anchor's (zero-height) point.
  expect(parseFloat(p.style.top)).to.be.closeTo(104, 1);
  expect(parseFloat(p.style.left)).to.be.closeTo(100, 1);
  stop();
});

it('honors an optional contextElement on a virtual anchor without throwing', async () => {
  const wrap = await fixture(html`
    <div>
      <div id="p" style="width:50px; height:20px;">pop</div>
    </div>
  `);
  const p = wrap.querySelector('#p') as HTMLElement;
  const anchor: VirtualAnchor = {
    getBoundingClientRect: () => new DOMRect(20, 30, 0, 0),
    contextElement: wrap as unknown as Element,
  };

  const stop = place(anchor, p);
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  await new Promise((r) => requestAnimationFrame(() => r(null)));

  expect(p.style.left).to.not.include('NaN');
  expect(p.style.top).to.not.include('NaN');
  stop();
});

it('preserves the latest open owner through interleaved journal rollback', async () => {
  const popup = await fixture<HTMLElement>(html`<div></div>`);
  const first = createPlacementStyleTransaction();
  const intervening = createPlacementStyleTransaction();
  const newest = createPlacementStyleTransaction();
  first.set(popup, 'width', '10px');
  intervening.set(popup, 'width', '20px');
  first.set(popup, 'width', '30px');
  newest.set(popup, 'width', '40px');
  newest.rollback();
  expect(first.ownedValue(popup, 'width')?.value).to.equal('30px');
  intervening.rollback();
  expect(first.ownedValue(popup, 'width')?.value).to.equal('30px');
  first.rollback();
  expect(popup.style.width).to.equal('');
});

it('restores an earlier open journal owner after a foreign rollback', async () => {
  const popup = await fixture<HTMLElement>(html`<div></div>`);
  const first = createPlacementStyleTransaction();
  const intervening = createPlacementStyleTransaction();
  first.set(popup, 'width', '10px', 'important');
  intervening.set(popup, 'width', '20px');
  intervening.rollback();
  expect(first.ownedValue(popup, 'width')).to.deep.equal({ value: '10px', priority: 'important' });
  popup.style.setProperty('width', '12px', 'important');
  expect(first.ownedValue(popup, 'width')).to.equal(undefined);
  first.rollback();
  expect(popup.style.width).to.equal('12px');
});

it('gives an identical width write to the newer journal and restores the earlier open owner', async () => {
  const popup = await fixture<HTMLElement>(html`<div style="width:12px;height:25px!important"></div>`);
  const first = createPlacementStyleTransaction();
  const newer = createPlacementStyleTransaction();
  try {
    first.set(popup, 'width', '30px', 'important');
    expect(first.ownedValue(popup, 'width')).to.deep.equal({ value: '30px', priority: 'important' });
    expect(first.ownedValue(popup, 'height')).to.equal(undefined);
    newer.set(popup, 'width', '30px', 'important');
    expect(first.ownedValue(popup, 'width'), 'equal CSS does not confer ownership on an older live journal').to.equal(undefined);
    expect(newer.ownedValue(popup, 'width')).to.deep.equal({ value: '30px', priority: 'important' });
    expect(newer.ownedValue(popup, 'height')).to.equal(undefined);
    expect([popup.style.width, popup.style.getPropertyPriority('width')]).to.deep.equal(['30px', 'important']);

    newer.rollback();
    expect(newer.ownedValue(popup, 'width')).to.equal(undefined);
    expect(first.ownedValue(popup, 'width')).to.deep.equal({ value: '30px', priority: 'important' });
    expect(first.ownedValue(popup, 'height')).to.equal(undefined);
    expect([popup.style.width, popup.style.getPropertyPriority('width')]).to.deep.equal(['30px', 'important']);
    first.rollback();
    expect([popup.style.width, popup.style.getPropertyPriority('width')]).to.deep.equal(['12px', '']);
    expect([popup.style.height, popup.style.getPropertyPriority('height')]).to.deep.equal(['25px', 'important']);
  } finally {
    newer.rollback();
    first.rollback();
  }
});

it('resolves the popup offset parent once per placement pass, not once per middleware', async () => {
  const wrap = await fixture<HTMLElement>(html`
    <div style="padding: 40px">
      <div><div><div>
        <button id="offset-anchor">anchor</button>
        <div id="offset-popup" style="position: fixed; inline-size: 60px; block-size: 30px">popup</div>
      </div></div></div>
    </div>
  `);
  const anchor = wrap.querySelector<HTMLElement>('#offset-anchor')!;
  const popup = wrap.querySelector<HTMLElement>('#offset-popup')!;
  const mutablePlatform = floatingPlatform as unknown as {
    getOffsetParent: (element: Element, polyfill?: unknown) => Promise<Element | Window>;
  };
  const originalGetOffsetParent = mutablePlatform.getOffsetParent;
  let popupLookups = 0;
  let passes = 0;
  mutablePlatform.getOffsetParent = function (element, polyfill) {
    if (element === popup) popupLookups += 1;
    return originalGetOffsetParent.call(this, element, polyfill);
  };
  let stop: (() => void) | undefined;
  try {
    stop = place(anchor, popup, { placement: 'bottom-start', onPlaced: () => passes++ });
    await waitFor(() => passes, (count) => count > 0);
  } finally {
    stop?.();
    mutablePlatform.getOffsetParent = originalGetOffsetParent;
  }
  // One more pass may already be computing when the first one lands; each pass resolves the
  // popup's offset parent once, where every overflow-detecting middleware used to repeat it.
  expect(popupLookups, `${passes} placement pass(es)`).to.be.at.most(passes + 1);
});

for (const finish of ['commit', 'rollback'] as const) {
  it(`keeps a placement style transaction closed after ${finish}`, async () => {
    const popup = await fixture<HTMLElement>(html`<div style="width:12px!important"></div>`);
    const transaction = createPlacementStyleTransaction();
    transaction.set(popup, 'width', '30px');
    transaction[finish]();
    expect(popup.style.width).to.equal(finish === 'commit' ? '30px' : '12px');
    expect(popup.style.getPropertyPriority('width')).to.equal(finish === 'commit' ? '' : 'important');
    expect(transaction.ownedValue(popup, 'width')).to.equal(undefined);
    transaction.set(popup, 'width', '99px'); transaction.commit(); transaction.rollback();
    expect(popup.style.width).to.equal(finish === 'commit' ? '30px' : '12px');
    popup.style.setProperty('width', '41px', 'important');
    transaction.set(popup, 'width', '111px'); transaction.rollback(); transaction.commit();
    expect(popup.style.width).to.equal('41px'); expect(popup.style.getPropertyPriority('width')).to.equal('important');
  });
}

it('keeps newer synchronized dimensions when an obsolete placement releases its ownership', async () => {
  const popup = await fixture<HTMLElement>(html`<div style="width:40px;height:25px!important"></div>`);
  const ownership = createPlacementSyncOwnershipController();
  const older = ownership.beginPlacement(popup), newer = ownership.beginPlacement(popup);
  ownership.publish(popup, ownership.beginUpdate(newer), {
    width: { value: '40px', priority: '' }, height: { value: '25px', priority: 'important' },
  });
  ownership.release(popup, older);
  expect([popup.style.width, popup.style.height]).to.deep.equal(['40px', '25px']);
  expect(popup.style.getPropertyPriority('height')).to.equal('important');
  ownership.release(popup, newer);
  expect([popup.style.width, popup.style.height]).to.deep.equal(['', '']);
});

it('builds a virtual anchor without a DOMRect constructor, as during server rendering', () => {
  const scope = globalThis as { DOMRect?: typeof DOMRect };
  const original = scope.DOMRect;
  scope.DOMRect = undefined;
  try {
    const rect = virtualAnchorFromRect({ x: 2, y: 3, width: 4, height: 5 }).getBoundingClientRect();
    expect([rect.left, rect.top, rect.right, rect.bottom, rect.width, rect.height]).to.deep.equal([2, 3, 6, 8, 4, 5]);
  } finally {
    scope.DOMRect = original;
  }
});

it('reuses the cached placementPlatform offset parent during hoverBridge conversion', async () => {
  const wrap = await fixture<HTMLElement>(html`
    <div style="padding: 40px">
      <button id="bridge-anchor">anchor</button>
      <div id="bridge-el" style="position: fixed; inset: 0; pointer-events: none"></div>
      <div id="bridge-popup" style="position: fixed; inline-size: 60px; block-size: 30px">popup</div>
    </div>
  `);
  const anchor = wrap.querySelector<HTMLElement>('#bridge-anchor')!;
  const bridge = wrap.querySelector<HTMLElement>('#bridge-el')!;
  const popup = wrap.querySelector<HTMLElement>('#bridge-popup')!;
  const mutablePlatform = floatingPlatform as unknown as {
    getOffsetParent: (element: Element, polyfill?: unknown) => Promise<Element | Window>;
  };
  const originalGetOffsetParent = mutablePlatform.getOffsetParent;
  let popupLookups = 0;
  let passes = 0;
  mutablePlatform.getOffsetParent = function (element, polyfill) {
    if (element === popup) popupLookups += 1;
    return originalGetOffsetParent.call(this, element, polyfill);
  };
  let stop: (() => void) | undefined;
  try {
    stop = place(anchor, popup, {
      placement: 'bottom-start',
      hoverBridge: bridge,
      onPlaced: () => { passes += 1; },
    });
    await waitFor(() => passes, (count) => count > 0);
  } finally {
    stop?.();
    mutablePlatform.getOffsetParent = originalGetOffsetParent;
  }
  expect(popupLookups, `hoverBridge must reuse placementPlatform.getOffsetParent (${passes} pass(es))`).to.be.at.most(passes);
});

it('does not commit reference-hidden state when a hoverBridge pass aborts before styleTransaction.commit()', async () => {
  const wrap = await fixture<HTMLElement>(html`
    <div style="overflow: hidden; width: 100px; height: 100px; position: relative">
      <button id="ctx">ctx</button>
      <div id="bridge" style="position: fixed; inset: 0"></div>
      <div id="popup" style="width: 40px; height: 20px">popup</div>
    </div>
  `);
  const ctx = wrap.querySelector<HTMLElement>('#ctx')!;
  const bridge = wrap.querySelector<HTMLElement>('#bridge')!;
  const popup = wrap.querySelector<HTMLElement>('#popup')!;

  let session: ReturnType<typeof placeAnchoredSurfaceSession> | undefined;
  let placed = 0;
  let abortOnNextPopupRect = false;
  const originalPopupRect = popup.getBoundingClientRect.bind(popup);
  let popupRectReads = 0;
  // First 2 reads occur during computePosition; the read inside popupRectAtPosition for hoverBridge
  // invalidates the session right before the style transaction commits.
  Object.defineProperty(popup, 'getBoundingClientRect', {
    configurable: true,
    value: () => {
      popupRectReads += 1;
      if (abortOnNextPopupRect) {
        abortOnNextPopupRect = false;
        session?.invalidate();
      }
      return originalPopupRect();
    },
  });

  // Off-screen rect triggers hide({ strategy: 'referenceHidden' }) => referenceHidden: true.
  let anchorReads = 0;
  const reference: VirtualAnchor = {
    contextElement: ctx,
    getBoundingClientRect: () => {
      anchorReads += 1;
      // The hoverBridge read follows preflight (1) and computePosition's reference read (2).
      if (anchorReads >= 3) abortOnNextPopupRect = true;
      return new DOMRect(-400, -400, 40, 20);
    },
  };

  try {
    session = placeAnchoredSurfaceSession(reference, popup, {
      placement: 'bottom',
      flip: false,
      shift: false,
      hoverBridge: bridge,
      onPlaced: () => { placed += 1; },
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(popupRectReads).to.be.greaterThan(0);
    expect(placed, 'invalidated pass never commits').to.equal(0);
    expect(
      popup.style.getPropertyValue('visibility'),
      'commitResolved must not apply referenceHidden before styleTransaction.commit()',
    ).to.equal('');
  } finally {
    Reflect.deleteProperty(popup, 'getBoundingClientRect');
    session?.();
  }
});

it('keeps the options of a running placement when the caller reuses the object', async () => {
  const wrap = await fixture<HTMLElement>(html`<div>
    <div id="a" style="position:fixed;left:100px;top:100px;width:40px;height:20px"></div>
    <div id="p" style="width:50px;height:20px;margin:0"></div>
  </div>`);
  const popup = wrap.querySelector<HTMLElement>('#p')!;
  const placements: string[] = [];
  const fallbacks: ('top' | 'bottom' | 'right')[] = ['right'];
  const options = {
    placement: 'bottom' as 'bottom' | 'top', offset: 4, flipFallbackPlacements: fallbacks,
    onPlaced: ({ placement }: { placement: string }) => { placements.push(placement); },
  };
  const stop = placePublic(wrap.querySelector('#a')!, popup, options);
  try {
    options.placement = 'top';
    options.offset = Number.NaN;
    fallbacks[0] = 'top';
    await waitFor(() => placements.length, (count) => count > 0);
    expect([placements[0], popup.style.top]).to.deep.equal(['bottom', '124px']);
    const before = placements.length;
    window.visualViewport!.dispatchEvent(new Event('resize'));
    await waitFor(() => placements.length, (count) => count > before);
    expect(placements.at(-1)).to.equal('bottom');
  } finally {
    stop();
  }
});
