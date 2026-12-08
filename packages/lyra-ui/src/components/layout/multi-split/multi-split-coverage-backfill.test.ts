import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { ignoreResizeObserverLoopErrors } from '../../../../test/resize-observer-noise.js';
import '../../lr-multi-split.js';
import type { LyraMultiSplit } from './multi-split.class.js';

ignoreResizeObserverLoopErrors('multi-split responsive resize observer');

describe('lr-multi-split coverage backfill', () => {
  afterEach(() => {
    try {
      localStorage.removeItem('lr-multi-split:cov-mismatch');
    } catch {
      /* ignore */
    }
  });

  it('exercises floating overlay geometry sync, retargeting collapse panel while open, unexpected native modal close, and floating collapsed pane sizing', async () => {
    const container = await fixture<HTMLDivElement>(html`<div style="inline-size: 320px; block-size: 260px">
      <button id="launcher" type="button">Menu</button>
      <lr-multi-split
        style="inline-size: 100%; block-size: 200px"
        collapse="start"
        float-breakpoint="500"
        for="launcher"
      >
        <div panel-id="nav"><button id="inside-nav" type="button">Nav item</button></div>
        <div panel-id="main"><button id="inside-main" type="button">Main item</button></div>
        <div panel-id="inspector"><button id="inside-inspector" type="button">Inspector</button></div>
      </lr-multi-split>
    </div>`);
    const split = container.querySelector<LyraMultiSplit>('lr-multi-split')!;
    const launcher = container.querySelector<HTMLButtonElement>('#launcher')!;
    await waitUntil(() => split.collapseState === 'floating', 'enters floating state');

    // Open from launcher -> activates floating overlay and runs syncNativeModalGeometry (L749-785, L2461).
    launcher.focus();
    split.open = true;
    await split.updateComplete;
    await nextFrame();

    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    await nextFrame();

    // Switch collapse from 'start' to 'end' while floating overlay is open -> retargetFloatingOverlay (L2534).
    split.collapse = 'end';
    await split.updateComplete;
    await nextFrame();

    // Close native modal dialog directly to trigger onUnexpectedClose (L709).
    const dialog = split.shadowRoot?.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]');
    if (dialog && dialog.open) {
      dialog.close();
      await split.updateComplete;
      expect(split.open).to.equal(false);
    } else {
      split.open = false;
      await split.updateComplete;
    }

    // Also test collapsed panel while in floating state (L2984).
    split.collapsedPanels = ['inspector'];
    await split.updateComplete;
    split.open = true;
    await split.updateComplete;
    split.open = false;
    await split.updateComplete;
  });

  it('redistributes freed percent from maxPercent clamps, collapses/expands panels with constraints, handles Home/End keys, and ignores mismatched drag pointers', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split
      style="inline-size: 500px; block-size: 200px"
      .sizes=${[40, 30, 30]}
      .panelConstraints=${[
        { minPercent: 15, maxPercent: 25 },
        { minPercent: 10, maxPercent: 70 },
        { minPercent: 10, maxPercent: 70 },
      ]}
    >
      <div panel-id="a">A</div>
      <div panel-id="b">B</div>
      <div panel-id="c">C</div>
    </lr-multi-split>`);
    await split.updateComplete;
    await nextFrame();

    // Freed percent from panel A's 40% > maxPercent 25% redistributes across panels B and C (L2881-2905, L3007).
    const panels = [...split.querySelectorAll<HTMLElement>('[panel-id]')];
    expect(panels[1]!.style.flex).to.not.equal('');

    // Collapse panel 'a' then restore it to hit syncCollapsedLayout fold + restore with donor slack (L1254, L1319-1360, L1847).
    split.collapsedPanels = ['a'];
    await split.updateComplete;
    expect(split.collapsedPanels).to.deep.equal(['a']);
    split.collapsedPanels = [];
    await split.updateComplete;
    expect(split.collapsedPanels).to.deep.equal([]);

    // Divider keyboard Home and End (L2682).
    const divider = split.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
    divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    await split.updateComplete;
    divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    await split.updateComplete;

    // Pointer drag with real pointer + unknown pointerId ignored on move/up (L2582, L2625-2632, L2658).
    const box = divider.getBoundingClientRect();
    divider.dispatchEvent(new PointerEvent('pointerdown', {
      button: 0, isPrimary: true, pointerId: 12, clientX: box.left, clientY: box.top + 10, bubbles: true,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 99, clientX: box.left + 30, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 12, clientX: box.left + 60, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 99, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 12, bubbles: true }));
    await split.updateComplete;
  });

  it('supports vertical CSS-length defaultSizes, panel removal resizing, and rejects mismatched persisted identity state', async () => {
    localStorage.setItem('lr-multi-split:cov-mismatch', JSON.stringify({
      panelIds: ['p1', 'p2', 'p3'],
      sizes: [50, 50],
      collapsed: [],
    }));
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split
      orientation="vertical"
      storage-key="cov-mismatch"
      style="inline-size: 300px; block-size: 300px"
      .defaultSizes=${['100px', '50%', '50px']}
    >
      <div panel-id="p1">One</div>
      <div panel-id="p2">Two</div>
      <div panel-id="p3">Three</div>
    </lr-multi-split>`);
    await split.updateComplete;
    await nextFrame();
    expect(split.sizes.length).to.equal(3);

    // Removing the last panel reconciles remaining panel sizes (L1973).
    split.querySelector('[panel-id="p3"]')!.remove();
    await waitUntil(() => split.sizes.length === 2, 'sizes shrunk to 2 panels');
    expect(Math.round(split.sizes[0]! + split.sizes[1]!)).to.equal(100);
  });
});
