import { expect, fixture, fixtureCleanup, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { activateOverlay } from '../../../internal/overlay-manager.js';
import '../../lr-select.js';
import type { LyraSelect } from '../../lr-select.js';
import {
  addAnchor, base, captureCloses, closeButton, content, deepActive, hidden, isPlaced, mountMap, placed,
  restoreMapEnvironment, stubMapEnvironment, zIndex,
} from '../../../../test/map-anchors.js';
import type { LyraMap } from '../../lr-map.js';
import type { LyraMapAnchor } from '../../lr-map-anchor.js';

/** An anchor built in this file, so accessibility evidence names its own instance. */
function anchorAt(map: LyraMap, lngLat: readonly [number, number], label: string): LyraMapAnchor {
  const anchor = document.createElement('lr-map-anchor');
  anchor.lngLat = lngLat; anchor.closable = true; anchor.label = label;
  anchor.append(content(`${label} action`));
  map.append(anchor);
  return anchor;
}

function slotted(): HTMLElement {
  const card = content('Slot action'); card.slot = 'anchor'; return card;
}

function containerLeft(map: LyraMap): number {
  return map.shadowRoot!.querySelector('[part="container"]')!.getBoundingClientRect().left;
}

function centreX(map: LyraMap, anchor: LyraMapAnchor): number {
  const rect = base(anchor).getBoundingClientRect();
  return rect.left + rect.width / 2 - containerLeft(map);
}


describe('lr-map-anchor placement, coexistence and close ownership', () => {
  beforeEach(() => { stubMapEnvironment(); });
  afterEach(async () => { await resetMouse(); fixtureCleanup(); restoreMapEnvironment(); });

  it('themes both anchor surfaces and moves their close buttons into the header corner', async () => {
    const { map } = await mountMap(element => {
      element.anchorClosable = true;
      element.anchorLngLat = [0, 0];
      element.append(slotted());
    });
    const anchor = anchorAt(map, [10, 4], 'Station');
    anchor.open = true;
    await placed(anchor);
    const tokens = {
      '--lr-map-anchor-bg': 'rgb(3, 5, 7)',
      '--lr-map-anchor-radius': '5px',
      '--lr-map-anchor-padding': '2px',
      '--lr-map-anchor-shadow': '0 1px 2px rgb(1, 2, 3)',
      '--lr-map-anchor-body-overflow': 'clip',
      '--lr-map-anchor-close-position': 'absolute',
      '--lr-map-anchor-close-inset-block-start': '7px',
      '--lr-map-anchor-close-inset-inline-end': '8px',
    };
    for (const [name, value] of Object.entries(tokens)) map.style.setProperty(name, value);
    const slotPanel = map.shadowRoot!.querySelector('[part="anchor"]')!;
    const slotBody = map.shadowRoot!.querySelector('[part="anchor-body"]')!;
    const anchorBody = anchor.shadowRoot!.querySelector('[part="body"]')!;
    for (const panel of [slotPanel, base(anchor)]) {
      const style = getComputedStyle(panel);
      expect(style.backgroundColor).to.equal('rgb(3, 5, 7)');
      expect(style.borderRadius).to.equal('5px');
      expect(style.boxShadow).to.equal('rgb(1, 2, 3) 0px 1px 2px 0px');
    }
    expect(getComputedStyle(slotPanel).paddingBlockStart).to.equal('2px');
    expect(getComputedStyle(anchorBody).paddingBlockStart).to.equal('2px');
    for (const body of [slotBody, anchorBody]) expect(getComputedStyle(body).overflow).to.equal('clip');
    for (const button of [map.shadowRoot!.querySelector('[part="anchor-close"]')!, closeButton(anchor)]) {
      const style = getComputedStyle(button);
      expect(style.position).to.equal('absolute');
      expect(style.insetBlockStart).to.equal('7px');
      expect(style.insetInlineEnd).to.equal('8px');
    }
  });

  it('places two anchors independently, follows the camera and hides only the one that leaves the map', async () => {
    const { map, engine } = await mountMap();
    const west = addAnchor(map, { lngLat: [-10, 4] }), east = addAnchor(map, { lngLat: [10, -4] });
    await placed(west, east);
    expect(centreX(map, west)).to.be.closeTo(140, 2); expect(centreX(map, east)).to.be.closeTo(340, 2);
    expect(west.slot).to.equal('anchors'); expect(west.lngLat).to.deep.equal([-10, 4]);
    engine.pan(5);
    await waitUntil(() => Math.abs(centreX(map, west) - 90) < 2 && Math.abs(centreX(map, east) - 290) < 2, 'anchors followed the camera');
    engine.pan(-15);
    await hidden(east);
    await waitUntil(() => Math.abs(centreX(map, west) - 290) < 2, 'the remaining anchor kept following');
    expect(isPlaced(west)).to.equal(true); expect(east.open).to.equal(true);
    engine.pan(0);
    await placed(east);
  });

  it('points an opt-in arrow toward the projected coordinate through camera shifts and flips in RTL', async () => {
    const { map, engine } = await mountMap(element => {
      element.dir = 'rtl';
      element.style.setProperty('--lr-map-anchor-bg', 'rgb(3, 5, 7)');
      element.style.setProperty('--lr-map-anchor-arrow-size', '9px');
      element.append(slotted());
      element.anchorLngLat = [0, 0];
    });
    const card = content();
    card.style.inlineSize = '160px';
    const anchor = addAnchor(map, { content: card, closable: true });
    await placed(anchor);
    const panel = base(anchor);
    const pointer = () => panel.querySelector<HTMLElement>('[part~="arrow"]');
    expect(anchor.arrow).to.equal(false);
    expect(pointer() === null).to.equal(true);
    expect(getComputedStyle(panel).overflow).to.equal('hidden');

    anchor.setAttribute('arrow', '');
    const container = map.shadowRoot!.querySelector('[part="container"]')!;
    const pointsAt = (x: number, y: number, below: boolean): boolean => {
      const arrow = pointer();
      if (!arrow || getComputedStyle(arrow).visibility !== 'visible') return false;
      const r = arrow.getBoundingClientRect();
      const surface = panel.getBoundingClientRect();
      const origin = container.getBoundingClientRect();
      return Math.abs(r.left + r.width / 2 - origin.left - x) < 2 &&
        (below ? surface.top > origin.top + y && r.top < surface.top
          : surface.bottom < origin.top + y && r.bottom > surface.bottom);
    };
    await waitUntil(() => pointsAt(240, 160, false), 'pointer below the centered panel');
    expect(pointer()!.getAttribute('aria-hidden')).to.equal('true');
    expect(getComputedStyle(pointer()!).pointerEvents).to.equal('none');
    // The pointer is a border-colored triangle under a surface-colored one, so it carries the panel border.
    expect(getComputedStyle(pointer()!, '::after').backgroundColor).to.equal('rgb(3, 5, 7)');
    expect(getComputedStyle(pointer()!, '::before').backgroundColor).to.equal(getComputedStyle(panel).borderTopColor);
    expect(pointer()!.getBoundingClientRect().width).to.equal(18);

    engine.pan(-19, -14);
    await waitUntil(() => pointsAt(430, 20, true), 'pointer above the flipped and shifted panel');
    expect(Math.abs(centreX(map, anchor) - 430)).to.be.greaterThan(20);
    const mapBounds = container.getBoundingClientRect();
    const arrowBounds = pointer()!.getBoundingClientRect();
    expect(arrowBounds.top).to.be.greaterThan(mapBounds.top);
    expect(arrowBounds.right).to.be.lessThan(mapBounds.right);
    expect(map.shadowRoot!.querySelector('[part="anchor"]')!.querySelector('[part~="arrow"]') === null).to.equal(true);

    engine.pan(19, -14);
    await waitUntil(() => pointsAt(50, 20, true), 'pointer above the panel shifted at the other inline edge');
    engine.pan(30, 0);
    await hidden(anchor);
    expect(anchor.open).to.equal(true);
    engine.pan(0);
    await waitUntil(() => pointsAt(240, 160, false), 'pointer below the panel after the coordinate returns');

    anchor.arrow = false;
    await anchor.updateComplete;
    expect(anchor.hasAttribute('arrow')).to.equal(false);
    expect(pointer() === null).to.equal(true);
    await placed(anchor);
    anchor.arrow = true;
    await waitUntil(() => pointsAt(240, 160, false), 'pointer restored');
    const closes = captureCloses(anchor);
    closeButton(anchor).click();
    await hidden(anchor);
    expect(closes.order).to.deep.equal(['request:close-button', 'close:close-button']);
  });

  it('keeps a large arrow tip short of the projected coordinate', async () => {
    const { map } = await mountMap(element => {
      element.style.setProperty('--lr-map-anchor-arrow-size', '18px');
      element.append(slotted());
      element.anchorLngLat = [0, 0];
    });
    const card = content();
    card.style.inlineSize = '160px';
    const anchor = addAnchor(map, { content: card });
    anchor.arrow = true;
    await placed(anchor);
    const container = map.shadowRoot!.querySelector('[part="container"]')!;
    const arrow = () => base(anchor).querySelector<HTMLElement>('[part~="arrow"]');
    await waitUntil(() => arrow() !== null && getComputedStyle(arrow()!).visibility === 'visible', 'arrow shown');
    const origin = container.getBoundingClientRect();
    const tip = arrow()!.getBoundingClientRect();
    expect(base(anchor).getBoundingClientRect().bottom).to.be.lessThan(origin.top + 160);
    // The default 6px arrow leaves a 6px gap to the coordinate; a larger arrow keeps that gap.
    expect(origin.top + 160 - tip.bottom).to.be.closeTo(6, 1);
    // So does one whose size changes while it is shown.
    for (const [size, height] of [['8px', 8], ['20px', 20]] as const) {
      anchor.style.setProperty('--lr-map-anchor-arrow-size', size);
      await waitUntil(() => {
        const live = arrow()!.getBoundingClientRect();
        return getComputedStyle(arrow()!).visibility === 'visible' && Math.abs(live.height - height) < 1 &&
          Math.abs(origin.top + 160 - live.bottom - 6) < 1;
      }, `the panel follows an arrow of ${size}`);
    }
  });

  it('keeps the arrow the configured distance from the panel corners', async () => {
    const { map, engine } = await mountMap(element => { element.append(slotted()); element.anchorLngLat = [0, 0]; });
    const card = content();
    card.style.inlineSize = '160px';
    const anchor = addAnchor(map, { content: card });
    anchor.arrow = true;
    expect(anchor.arrowPadding).to.equal(8);
    anchor.setAttribute('arrow-padding', '40');
    expect(anchor.arrowPadding).to.equal(40);
    anchor.setAttribute('arrow-padding', '');
    expect(anchor.arrowPadding).to.equal(8);
    anchor.arrowPadding = 40;
    await placed(anchor);
    engine.pan(19, -14);
    const clearance = (): number => {
      const arrow = base(anchor).querySelector<HTMLElement>('[part~="arrow"]')!.getBoundingClientRect();
      const surface = base(anchor).getBoundingClientRect();
      return Math.min(arrow.left - surface.left, surface.right - arrow.right);
    };
    await waitUntil(() => clearance() < 60 && getComputedStyle(base(anchor).querySelector('[part~="arrow"]')!).visibility === 'visible', 'arrow at the shifted edge');
    expect(clearance()).to.be.at.least(39);
    anchor.arrowPadding = 8;
    await waitUntil(() => clearance() < 39, 'arrow uses the default clearance');
    const defaultClearance = clearance();
    anchor.arrowPadding = 40;
    await waitUntil(() => clearance() >= 39, 'configured clearance is restored');
    anchor.arrowPadding = Number.POSITIVE_INFINITY;
    await waitUntil(() => Math.abs(clearance() - defaultClearance) < 1, 'non-finite padding uses the default');
  });

  it('adds no box, accessibility node, event or z-index change to a map without child anchors', async () => {
    const { map } = await mountMap(element => { element.append(slotted()); element.anchorLngLat = [0, 0]; });
    const panel = map.shadowRoot!.querySelector<HTMLElement>('[part="anchor"]')!;
    await waitUntil(() => !panel.hidden && panel.style.left !== '', 'slot anchor placed');
    const events: string[] = [];
    for (const type of ['lr-map-anchor-dismiss-request', 'lr-map-anchor-dismiss']) map.addEventListener(type, () => { events.push(type); });
    expect(map.shadowRoot!.querySelectorAll('slot[name="anchors"]').length).to.equal(0);
    expect(getComputedStyle(panel).zIndex).to.equal('2');
    expect(panel.style.getPropertyValue('--_lr-map-anchor-rank')).to.equal('');
    expect(map.closeAnchor()).to.equal(true);
    expect(events).to.deep.equal([]);
  });

  it('publishes the placed CSS state to consumer styles and removes it when hidden or closed', async () => {
    const { map, engine, wrapper } = await mountMap();
    const style = document.createElement('style');
    style.textContent = 'lr-map-anchor:state(placed)::part(base) { border-top-style: double; }';
    wrapper.append(style);
    const anchor = addAnchor(map); await placed(anchor);
    expect(getComputedStyle(base(anchor)).borderTopStyle).to.equal('double');
    engine.projected = { x: -50, y: 20 }; engine.fire('move'); await hidden(anchor);
    expect(anchor.matches(':state(placed)')).to.equal(false);
    expect(getComputedStyle(base(anchor)).borderTopStyle).to.equal('solid');
    engine.projected = undefined; engine.fire('move'); await placed(anchor);
    expect(getComputedStyle(base(anchor)).borderTopStyle).to.equal('double');
    expect(anchor.close()).to.equal(true); await anchor.updateComplete;
    expect(anchor.matches(':state(placed)')).to.equal(false);
    expect(getComputedStyle(base(anchor)).borderTopStyle).to.equal('solid');
  });

  it('keeps the slot anchor and child anchors separate', async () => {
    const { map } = await mountMap(element => { element.append(slotted()); element.anchorLngLat = [-12, 0]; element.anchorClosable = true; });
    const panel = map.shadowRoot!.querySelector<HTMLElement>('[part="anchor"]')!;
    const child = addAnchor(map, { lngLat: [12, 0], closable: true }), log = captureCloses(child);
    const slotCloses: unknown[] = [];
    map.addEventListener('lr-map-anchor-close', event => { slotCloses.push(event.detail); });
    await placed(child);
    await waitUntil(() => !panel.hidden && panel.style.left !== '', 'slot anchor placed');
    expect(child.close()).to.equal(true);
    expect(log.order).to.deep.equal(['request:api', 'close:api']);
    expect(slotCloses).to.deep.equal([]);
    expect(map.anchorLngLat).to.deep.equal([-12, 0]); expect(panel.hidden).to.equal(false);
    child.open = true; await placed(child);
    expect(map.closeAnchor()).to.equal(true);
    expect(slotCloses).to.deep.equal([{ reason: 'api' }]); expect(log.closes.length).to.equal(1);
    expect(isPlaced(child)).to.equal(true); expect(child.open).to.equal(true);
  });

  for (const edge of ['blockStart', 'blockEnd'] as const) {
    it(`keeps each panel and close button inside its own growing ${edge} safe area`, async () => {
      const { map, engine } = await mountMap(element => { element.style.blockSize = '544px'; });
      const west = addAnchor(map, { lngLat: [-8, 0], closable: true }), east = addAnchor(map, { lngLat: [8, 0], closable: true });
      for (const anchor of [west, east]) (anchor.firstElementChild as HTMLElement).style.blockSize = '48px';
      await placed(west, east);
      const camera = { ...engine.center };
      west.safeArea = { [edge]: 396 }; east.safeArea = { [edge]: 100 };
      await waitUntil(() => parseFloat(getComputedStyle(base(west)).maxHeight) <= 132 &&
        parseFloat(getComputedStyle(base(east)).maxHeight) <= 428, 'each anchor resized to its own safe area');
      await nextFrame();
      const frame = map.getBoundingClientRect();
      for (const [anchor, inset] of [[west, 396], [east, 100]] as const) {
        const top = frame.top + (edge === 'blockStart' ? inset : 0) + 8, bottom = frame.bottom - (edge === 'blockEnd' ? inset : 0) - 8;
        const panel = base(anchor).getBoundingClientRect(), close = closeButton(anchor).getBoundingClientRect();
        expect(panel.top).to.be.at.least(top - 1); expect(panel.bottom).to.be.at.most(bottom + 1);
        expect(close.top).to.be.at.least(top - 1); expect(close.bottom).to.be.at.most(bottom + 1);
      }
      expect(engine.center).to.deep.equal(camera);
      expect(west.lngLat).to.deep.equal([-8, 0]); expect(east.lngLat).to.deep.equal([8, 0]);
    });
  }

  it('inherits the map safe area and boundary while its own are undefined, live, and opts out with {} and []', async () => {
    const { map, wrapper } = await mountMap(element => { element.style.blockSize = '544px'; });
    const inherits = addAnchor(map, { lngLat: [-8, 0] }), own = addAnchor(map, { lngLat: [8, 0] });
    own.safeArea = {}; own.boundary = [];
    await placed(inherits, own);
    map.anchorSafeArea = { blockStart: 396 };
    await waitUntil(() => parseFloat(getComputedStyle(base(inherits)).maxHeight) <= 132, 'inherited the map safe area');
    await nextFrame();
    expect(parseFloat(getComputedStyle(base(own)).maxHeight)).to.be.greaterThan(400);
    map.anchorSafeArea = { blockEnd: 396 };
    await waitUntil(() => base(inherits).getBoundingClientRect().bottom <= map.getBoundingClientRect().bottom - 396 - 7, 'followed the live map safe area');
    const frame = map.getBoundingClientRect(), boundary = document.createElement('div');
    boundary.style.cssText = `position:fixed;left:${frame.left + 20}px;top:${frame.top}px;width:110px;height:${frame.height}px;pointer-events:none`;
    wrapper.append(boundary); map.anchorSafeArea = undefined; map.anchorBoundary = boundary;
    await waitUntil(() => base(inherits).getBoundingClientRect().right <= boundary.getBoundingClientRect().right - 7, 'inherited the map boundary');
    expect(base(own).getBoundingClientRect().left).to.be.greaterThan(boundary.getBoundingClientRect().right);
    expect(isPlaced(own)).to.equal(true);
  });

  it('intersects each anchor\'s own boundaries and hides only an anchor whose boundary is invalid or throws', async () => {
    const { map, wrapper } = await mountMap();
    const west = addAnchor(map, { lngLat: [-8, 0] }), east = addAnchor(map, { lngLat: [8, 0] });
    (west.firstElementChild as HTMLElement).style.inlineSize = '300px';
    const frame = map.getBoundingClientRect(), boundary = document.createElement('div');
    boundary.style.cssText = `position:fixed;left:${frame.left + 40}px;top:${frame.top}px;width:180px;height:${frame.height}px;pointer-events:none`;
    wrapper.append(boundary); west.boundary = boundary;
    await placed(west, east);
    await waitUntil(() => base(west).getBoundingClientRect().right <= boundary.getBoundingClientRect().right - 7, 'clipped to its boundary');
    expect(base(west).getBoundingClientRect().left).to.be.at.least(boundary.getBoundingClientRect().left + 7);
    east.boundary = document.createElement('div');
    await hidden(east); expect(isPlaced(west)).to.equal(true);
    const throwing = document.createElement('div'); wrapper.append(throwing);
    throwing.getBoundingClientRect = () => { throw new Error('Private boundary failure'); };
    east.boundary = throwing; await east.updateComplete; await nextFrame();
    expect(base(east).hidden).to.equal(true); expect(isPlaced(west)).to.equal(true);
    expect(east.shadowRoot!.textContent).not.to.include('Private boundary failure');
    east.boundary = undefined; await placed(east);
  });

  for (const priority of ['', ' !important']) {
    it(`keeps off-screen and closed anchors hidden and the host boxless under consumer display rules${priority}`, async () => {
      const { map, engine, wrapper } = await mountMap();
      const anchor = addAnchor(map, { closable: true }); anchor.classList.add('consumer-anchor');
      const style = document.createElement('style');
      style.textContent = `lr-map-anchor.consumer-anchor { display: block${priority}; } lr-map-anchor.consumer-anchor::part(base) { display: grid${priority}; }`;
      wrapper.append(style);
      await placed(anchor);
      expect(getComputedStyle(anchor).display).to.equal('contents');
      expect(getComputedStyle(base(anchor)).display).to.equal('grid');
      engine.projected = { x: -50, y: 20 }; engine.fire('move');
      await hidden(anchor);
      expect(getComputedStyle(base(anchor)).display).to.equal('none'); expect(base(anchor).getClientRects().length).to.equal(0);
      engine.projected = undefined; engine.fire('move'); await placed(anchor);
      expect(getComputedStyle(base(anchor)).display).to.equal('grid');
      expect(anchor.close()).to.equal(true); await anchor.updateComplete;
      expect(getComputedStyle(base(anchor)).display).to.equal('none'); expect(base(anchor).getClientRects().length).to.equal(0);
      anchor.open = true; await placed(anchor);
      expect(getComputedStyle(base(anchor)).display).to.equal('grid');
    });
  }

  for (const direction of ['ltr', 'rtl'] as const) {
    it(`wraps long content inside a 320px ${direction} allocation with the close action at the inline end, and two open named anchors pass axe`, async () => {
      const { map } = await mountMap(element => {
        element.setAttribute('dir', direction); element.style.inlineSize = '320px';
        element.anchorSafeArea = { inlineStart: 70, inlineEnd: 20, blockStart: 15, blockEnd: 25 };
      });
      const first = anchorAt(map, [-3, 0], 'Place details'), second = anchorAt(map, [3, 3], 'Power line');
      first.querySelector('button')!.textContent = 'A very long anchored action label that must wrap within the available map allocation';
      first.open = true; second.open = true;
      await placed(first, second);
      const frame = map.getBoundingClientRect(), panel = base(first).getBoundingClientRect(), close = closeButton(first).getBoundingClientRect();
      const [left, right] = direction === 'rtl' ? [20, 70] : [70, 20];
      expect(panel.left).to.be.at.least(frame.left + left + 7); expect(panel.right).to.be.at.most(frame.right - right - 7);
      expect(panel.top).to.be.at.least(frame.top + 15 + 7); expect(panel.bottom).to.be.at.most(frame.bottom - 25 - 7);
      if (direction === 'rtl') expect(close.left - panel.left).to.be.at.most(20);
      else expect(panel.right - close.right).to.be.at.most(20);
      expect(base(first).getAttribute('role')).to.equal('group'); expect(base(first).getAttribute('aria-label')).to.equal('Place details');
      await expect(first).to.be.accessible();
      await expect(second).to.be.accessible();
    });
  }

  it('closes once from the close button with frozen request and close details, and a vetoed request stays open', async () => {
    const { map } = await mountMap();
    const anchor = addAnchor(map, { closable: true }), log = captureCloses(anchor);
    await placed(anchor);
    anchor.addEventListener('lr-map-anchor-dismiss-request', event => { event.preventDefault(); }, { once: true });
    await focusByKeyboard(closeButton(anchor)); await sendKeys({ press: 'Enter' }); await anchor.updateComplete;
    expect(log.order).to.deep.equal(['request:close-button']); expect(anchor.open).to.equal(true); expect(isPlaced(anchor)).to.equal(true);
    await sendKeys({ press: 'Enter' }); await anchor.updateComplete;
    expect(log.order).to.deep.equal(['request:close-button', 'request:close-button', 'close:close-button']);
    expect(log.requests.every(detail => Object.isFrozen(detail))).to.equal(true); expect(Object.isFrozen(log.closes[0])).to.equal(true);
    expect(anchor.open).to.equal(false); expect(anchor.hasAttribute('open')).to.equal(false); expect(base(anchor).hidden).to.equal(true);
  });

  it('reports close() truthfully for shown, off-screen, unattached and closed anchors', async () => {
    const { map, engine, wrapper } = await mountMap();
    const anchor = addAnchor(map), log = captureCloses(anchor);
    await placed(anchor);
    engine.projected = { x: 9999, y: 0 }; engine.fire('move'); await hidden(anchor);
    expect(anchor.close()).to.equal(true); expect(anchor.open).to.equal(false); expect(anchor.close()).to.equal(false);
    expect(log.order).to.deep.equal(['request:api', 'close:api']);
    const loose = document.createElement('lr-map-anchor'), looseLog = captureCloses(loose);
    loose.slot = 'elsewhere'; wrapper.append(loose); loose.open = true;
    expect(loose.close()).to.equal(true); expect(looseLog.order).to.deep.equal(['request:api', 'close:api']);
    engine.projected = undefined;
    const vetoed = addAnchor(map); await placed(vetoed);
    vetoed.addEventListener('lr-map-anchor-dismiss-request', event => { event.preventDefault(); });
    expect(vetoed.close()).to.equal(false); expect(vetoed.open).to.equal(true); expect(isPlaced(vetoed)).to.equal(true);
  });

  it('treats open = false as a silent state write that hides, retires Escape and repairs focus', async () => {
    const outside = await fixture<HTMLButtonElement>(html`<button>Return here</button>`); await focusByKeyboard(outside);
    const { map } = await mountMap();
    const anchor = addAnchor(map, { closable: true }), log = captureCloses(anchor);
    await placed(anchor);
    expect(anchor.focusContent()).to.equal(true);
    expect(deepActive() === anchor.querySelector('button')).to.equal(true);
    anchor.open = false; await anchor.updateComplete;
    expect(base(anchor).hidden).to.equal(true); expect(log.order).to.deep.equal([]);
    expect(deepActive() === outside).to.equal(true);
    const prevented: boolean[] = [];
    const observe = (event: KeyboardEvent): void => { if (event.key === 'Escape') prevented.push(event.defaultPrevented); };
    document.addEventListener('keydown', observe);
    try { await sendKeys({ press: 'Escape' }); expect(prevented).to.deep.equal([false]); }
    finally { document.removeEventListener('keydown', observe); }
  });

  it('abandons a close whose request listener changes the coordinate or removes the anchor, and keeps a reopen from the close listener', async () => {
    const { map } = await mountMap();
    const moved = addAnchor(map, { closable: true }), log = captureCloses(moved);
    await placed(moved);
    moved.addEventListener('lr-map-anchor-dismiss-request', () => { moved.lngLat = [2, 2]; }, { once: true });
    expect(moved.close()).to.equal(false); expect(log.closes.length).to.equal(0); expect(moved.open).to.equal(true);
    await placed(moved);
    const reopened = addAnchor(map), reopenedLog = captureCloses(reopened);
    await placed(reopened);
    reopened.addEventListener('lr-map-anchor-dismiss-request', () => { reopened.open = false; reopened.open = true; }, { once: true });
    expect(reopened.close()).to.equal(false); expect(reopenedLog.closes.length).to.equal(0); expect(reopened.open).to.equal(true);
    const removed = addAnchor(map, { lngLat: [-4, 0] }), removedLog = captureCloses(removed);
    await placed(removed);
    removed.addEventListener('lr-map-anchor-dismiss-request', () => { removed.remove(); }, { once: true });
    expect(removed.close()).to.equal(false); expect(removedLog.closes.length).to.equal(0); expect(removed.open).to.equal(true);
    const reattached = addAnchor(map, { closable: true }), reattachedLog = captureCloses(reattached);
    await placed(reattached);
    reattached.addEventListener('lr-map-anchor-dismiss-request', () => { reattached.remove(); map.append(reattached); }, { once: true });
    expect(reattached.close()).to.equal(false); expect(reattachedLog.closes.length).to.equal(0);
    expect(reattached.open).to.equal(true); await placed(reattached);
    moved.addEventListener('lr-map-anchor-dismiss', () => { moved.open = true; }, { once: true });
    expect(moved.close()).to.equal(true); expect(moved.open).to.equal(true);
    await placed(moved); expect(log.order).to.deep.equal(['request:api', 'request:api', 'close:api']);
  });

  it('routes Escape to an overlay nested in an anchor first, then to the anchor containing focus', async () => {
    const { map } = await mountMap();
    const first = addAnchor(map, { lngLat: [-8, 0], closable: true }), firstLog = captureCloses(first);
    await placed(first);
    const panel = document.createElement('section'), nestedButton = document.createElement('button');
    nestedButton.textContent = 'Nested action'; panel.append(nestedButton); first.append(panel);
    let nestedClosed = false;
    const nested = activateOverlay({ host: panel, panel: () => panel, modal: false, trapFocus: false, lockScroll: false,
      beforeInitialFocus: () => false, onEscape: () => { nestedClosed = true; nested.deactivate({ restoreFocus: false }); } });
    try {
      // Another module opens a second anchor while focus is inside the first.
      await focusByKeyboard(nestedButton);
      const second = addAnchor(map, { lngLat: [8, 0], closable: true }), secondLog = captureCloses(second);
      await placed(second);
      await sendKeys({ press: 'Escape' });
      expect(nestedClosed).to.equal(true); expect(firstLog.closes.length).to.equal(0); expect(secondLog.closes.length).to.equal(0);
      await focusByKeyboard(first.querySelector('button')!);
      await sendKeys({ press: 'Escape' }); await first.updateComplete;
      expect(firstLog.order).to.deep.equal(['request:escape', 'close:escape']); expect(secondLog.closes.length).to.equal(0);
      expect(second.open).to.equal(true);
    } finally { nested.deactivate({ restoreFocus: false }); }
  });

  it('closes a select listbox open inside an anchor before the anchor itself on Escape', async () => {
    const { map } = await mountMap(element => { element.style.blockSize = '480px'; });
    const select = document.createElement('lr-select') as LyraSelect; select.label = 'Layer';
    for (const value of ['roads', 'rivers']) {
      const option = document.createElement('lr-option'); option.setAttribute('value', value); option.textContent = value; select.append(option);
    }
    const holder = document.createElement('div'); holder.append(select);
    const anchor = addAnchor(map, { lngLat: [0, -6], closable: true, content: holder }), log = captureCloses(anchor);
    await placed(anchor); await select.updateComplete;
    const other = addAnchor(map, { lngLat: [8, 6], closable: true }), otherLog = captureCloses(other);
    await placed(other);
    await focusByKeyboard(select);
    await select.show();
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !select.open, 'the nested listbox closed first');
    expect(log.closes.length + otherLog.closes.length).to.equal(0); expect(isPlaced(anchor)).to.equal(true);
    await sendKeys({ press: 'Escape' }); await anchor.updateComplete;
    expect(log.order).to.deep.equal(['request:escape', 'close:escape']); expect(other.open).to.equal(true);
  });

  it('closes the frontmost anchor on Escape with focus outside, after an unrelated topmost overlay', async () => {
    const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
    const { map } = await mountMap();
    const first = addAnchor(map, { lngLat: [-8, 0], closable: true }), firstLog = captureCloses(first);
    await placed(first);
    const second = addAnchor(map, { lngLat: [8, 0], closable: true }), secondLog = captureCloses(second);
    await placed(second);
    const popover = document.createElement('div'); document.body.append(popover);
    let unrelated = false;
    const overlay = activateOverlay({ host: popover, panel: () => popover, modal: false, trapFocus: false, lockScroll: false,
      beforeInitialFocus: () => false, onEscape: () => { unrelated = true; overlay.deactivate({ restoreFocus: false }); } });
    try {
      await focusByKeyboard(outside);
      await sendKeys({ press: 'Escape' });
      expect(unrelated).to.equal(true); expect(firstLog.closes.length + secondLog.closes.length).to.equal(0);
      await sendKeys({ press: 'Escape' }); await second.updateComplete;
      expect(secondLog.order).to.deep.equal(['request:escape', 'close:escape']); expect(first.open).to.equal(true);
      second.open = true; await placed(second);
      // A press brings the first anchor to the front of the paint and Escape order.
      const rect = base(first).getBoundingClientRect();
      await sendMouse({ type: 'click', position: [Math.round(rect.left + 4), Math.round(rect.top + 4)] });
      await waitUntil(() => zIndex(first) > zIndex(second), 'the pressed anchor painted in front');
      await sendKeys({ press: 'Escape' }); await first.updateComplete;
      expect(firstLog.order).to.deep.equal(['request:escape', 'close:escape']); expect(second.open).to.equal(true);
      await sendKeys({ press: 'Escape' }); await second.updateComplete;
      expect(secondLog.closes.length).to.equal(2);
    } finally { overlay.deactivate({ restoreFocus: false }); popover.remove(); }
  });

  it('localizes the close action with its English fallback and a strings override', async () => {
    const { map } = await mountMap();
    const anchor = addAnchor(map, { closable: true }), log = captureCloses(anchor);
    await placed(anchor);
    expect(closeButton(anchor).getAttribute('aria-label')).to.equal('Close');
    expect(closeButton(anchor).querySelector('[part~="close-icon"]')!.getAttribute('aria-hidden')).to.equal('true');
    anchor.strings = { close: 'Fermer le panneau' }; await anchor.updateComplete;
    expect(closeButton(anchor).getAttribute('aria-label')).to.equal('Fermer le panneau');
    closeButton(anchor).click(); await anchor.updateComplete;
    expect(log.requests).to.deep.equal([{ reason: 'close-button' }]);
  });

  it('qualifies each named anchor close button with that anchor name', async () => {
    const { map } = await mountMap();
    const first = addAnchor(map, { closable: true, label: 'Harbor' });
    const second = addAnchor(map, { closable: true, label: 'Station' });
    await placed(first); await placed(second);
    expect([closeButton(first), closeButton(second)].map(button => button.getAttribute('aria-label')))
      .to.deep.equal(['Close Harbor', 'Close Station']);
    second.strings = { mapCloseWithLabel: 'Fermer {label}' }; await second.updateComplete;
    expect(closeButton(second).getAttribute('aria-label')).to.equal('Fermer Station');
  });

  it('gives the close button the icon hit area, interaction states and the inherited popup close properties', async () => {
    const { map } = await mountMap(element => {
      element.style.setProperty('--lr-map-popup-close-button-hover-bg', 'rgb(1, 2, 3)');
      element.style.setProperty('--lr-map-popup-close-button-hover-color', 'rgb(4, 5, 6)');
    });
    const anchor = addAnchor(map, { closable: true }); await placed(anchor);
    const button = closeButton(anchor), size = button.getBoundingClientRect();
    const minimum = parseFloat(getComputedStyle(button).minInlineSize);
    expect(minimum).to.be.greaterThan(0); expect(size.width).to.be.at.least(minimum - 0.5); expect(size.height).to.be.at.least(minimum - 0.5);
    expect(getComputedStyle(button).transitionProperty).to.include('background-color');
    button.style.transition = 'none';
    try {
      await hoverUntilMatched(button, 'pointer over the close button');
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(1, 2, 3)', 'inherited hover background');
      expect(getComputedStyle(button).color).to.equal('rgb(4, 5, 6)');
    } finally { await resetMouse(); }
    await focusByKeyboard(button);
    expect(getComputedStyle(button).outlineStyle).to.equal('solid');
  });
  it('keeps the arrow joined to the panel and gives the close button a system hover and pressed edge under forced colors', async function () {
    // Emulate forced colors before mounting: WebKit does not re-evaluate media rules in
    // already-adopted shadow stylesheets when the emulated preference flips later.
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const { map } = await mountMap();
      const anchor = addAnchor(map, { closable: true });
      anchor.arrow = true;
      await placed(anchor);
      const arrow = () => base(anchor).querySelector<HTMLElement>('[part~="arrow"]');
      await waitUntil(() => arrow() !== null && getComputedStyle(arrow()!).visibility === 'visible', 'arrow shown');
      const panel = getComputedStyle(base(anchor)), pointer = arrow()!;
      const edge = getComputedStyle(pointer, '::before').backgroundColor, fill = getComputedStyle(pointer, '::after').backgroundColor;
      // Resolve the system colours in this engine; WebKit emulates the media query without
      // forcing the panel's own border, so compare the pointer with the system pair directly.
      const probe = document.createElement('span');
      probe.style.color = 'CanvasText'; probe.style.backgroundColor = 'Canvas';
      document.body.append(probe);
      const system = [getComputedStyle(probe).color, getComputedStyle(probe).backgroundColor];
      probe.remove();
      expect([edge, fill], 'the pointer paints the system edge and fill').to.deep.equal(system);
      expect(fill, 'the pointer fill joins the panel fill').to.equal(panel.backgroundColor);
      expect(edge === fill, 'the pointer edge stays distinct from its fill').to.equal(false);
      const button = closeButton(anchor);
      button.style.transition = 'none';
      await hoverUntilMatched(button, 'pointer over the close button');
      await waitUntil(() => getComputedStyle(button).outlineStyle === 'dashed', 'a system hover edge on the close button');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(button).outlineStyle === 'double', 'a pressed edge on the close button');
      const pressed = getComputedStyle(button);
      expect(parseFloat(pressed.outlineOffset), 'the pressed edge stays inside the button').to.equal(-parseFloat(pressed.outlineWidth));
    } finally { await resetMouse(); await setForcedColors('none'); }
  });

  it('lets keyboard users scroll overflowing read-only content and keeps content controls first for focusContent()', async () => {
    const { map } = await mountMap();
    const details = document.createElement('div');
    details.style.inlineSize = '200px';
    details.textContent = 'Opening hours, access notes and other read-only details. '.repeat(80);
    const anchor = addAnchor(map, { content: details });
    await placed(anchor);
    const body = anchor.shadowRoot!.querySelector<HTMLElement>('[part~="body"]')!;
    await waitUntil(() => body.getAttribute('tabindex') === '0', 'the overflowing body takes a tab stop');
    expect([body.scrollHeight > body.clientHeight, body.hasAttribute('role')]).to.deep.equal([true, false]);
    expect(anchor.focusContent(), 'the scrolling body is the last focus target').to.equal(true);
    expect(anchor.shadowRoot!.activeElement === body).to.equal(true);
    await focusByKeyboard(body);
    expect(getComputedStyle(body).outlineStyle, 'keyboard focus ring').to.equal('solid');
    await expect(anchor).to.be.accessible();
    const action = document.createElement('button');
    action.type = 'button'; action.textContent = 'Directions';
    details.append(action);
    expect(anchor.focusContent(), 'a content control comes before the body').to.equal(true);
    expect(document.activeElement === action).to.equal(true);
    details.textContent = 'Short';
    await waitUntil(() => !body.hasAttribute('tabindex'), 'content that fits drops the tab stop');
  });

  it('lets ancestors handle child anchor dismissals by their specific event names', async () => {
    const { map } = await mountMap();
    const anchor = addAnchor(map);
    await placed(anchor);
    const events: string[] = [];
    map.addEventListener('lr-map-anchor-dismiss-request', event => {
      events.push(event.type);
      event.preventDefault();
    }, { once: true });
    map.addEventListener('lr-map-anchor-dismiss', event => events.push(event.type));
    expect(anchor.close()).to.equal(false);
    expect(anchor.open).to.equal(true);
    expect(anchor.close()).to.equal(true);
    expect(events).to.deep.equal(['lr-map-anchor-dismiss-request', 'lr-map-anchor-dismiss']);
  });

});
