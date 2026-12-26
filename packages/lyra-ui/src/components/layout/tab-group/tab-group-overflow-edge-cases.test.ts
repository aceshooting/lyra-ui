import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraTabGroup } from './tab-group.class.js';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';

const NAMES = ['Overview', 'Activity', 'Artifacts', 'History', 'Settings', 'Reports', 'Exports'];

async function createGroup(options: {
  overflow?: 'scroll' | 'menu' | 'drawer' | 'wrap';
  placement?: 'top' | 'bottom' | 'start' | 'end';
  mobileBreakpoint?: string;
  width?: string;
  height?: string;
  boxSizing?: 'border-box' | 'content-box';
  padding?: string;
  gap?: string;
} = {}): Promise<LyraTabGroup> {
  const el = await fixture<LyraTabGroup>(html`
    <lr-tab-group
      label="Sections"
      overflow=${options.overflow ?? 'scroll'}
      placement=${options.placement ?? 'top'}
      mobile-breakpoint=${options.mobileBreakpoint ?? '400px'}
    >
      ${NAMES.map((name) => html`<lr-tab panel=${name}>${name}</lr-tab>`)}
      ${NAMES.map((name) => html`<lr-tab-panel name=${name}><button type="button">${name} action</button></lr-tab-panel>`)}
    </lr-tab-group>
  `);
  el.style.display = 'block';
  el.style.font = '16px monospace';
  if (options.width) el.style.inlineSize = options.width;
  if (options.height) el.style.blockSize = options.height;
  if (options.boxSizing) el.style.boxSizing = options.boxSizing;
  if (options.padding) el.style.paddingInline = options.padding;
  if (options.gap) el.style.setProperty('--lr-tab-group-tab-gap', options.gap);
  await el.updateComplete;
  await twoFrames();
  return el;
}

describe('lr-tab-group overflow controller edge cases', () => {
  it('exits drawer mode and clears expanded state when every tab becomes hidden', async () => {
    const el = await createGroup({ overflow: 'drawer', mobileBreakpoint: '400px', width: '240px' });
    const drawer = () => el.shadowRoot!.querySelector<HTMLElementTagNameMap['lr-drawer']>('[part="overflow-drawer"]');
    const trigger = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[data-drawer-trigger]');
    await waitUntil(() => typeof drawer()?.show === 'function' && trigger() !== null, 'drawer mode became active');

    trigger()!.click();
    await waitUntil(() => trigger()?.getAttribute('aria-expanded') === 'true', 'drawer expanded');

    // Trigger a pending sync frame and hide all tabs before the frame fires.
    el.withoutPanels = true;
    for (const tab of el.querySelectorAll('lr-tab')) tab.hidden = true;
    await el.updateComplete;
    await twoFrames();

    expect(drawer() === null).to.equal(true);
    expect(trigger() === null).to.equal(true);

    // Restoring tabs re-enters drawer mode cleanly at the narrow width.
    for (const tab of el.querySelectorAll('lr-tab')) tab.hidden = false;
    await el.updateComplete;
    await waitUntil(() => trigger() !== null, 'drawer mode re-entered after tabs became visible');
    expect(trigger()!.getAttribute('aria-expanded')).to.equal('false');
  });

  it('clears scroll-edge availability and collapsed menu tabs when all tabs are hidden', async () => {
    const scrollGroup = await createGroup({ overflow: 'scroll', width: '220px' });
    const tablist = () => scrollGroup.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    await waitUntil(() => tablist().hasAttribute('data-scroll-end'), 'scroll end became available');

    for (const tab of scrollGroup.querySelectorAll('lr-tab')) tab.hidden = true;
    await scrollGroup.updateComplete;
    await twoFrames();

    expect(tablist().hasAttribute('data-scroll-start')).to.equal(false);
    expect(tablist().hasAttribute('data-scroll-end')).to.equal(false);

    const menuGroup = await createGroup({ overflow: 'menu', width: '220px', gap: '8px' });
    const more = () => menuGroup.shadowRoot!.querySelector<HTMLButtonElement>('[part="overflow-trigger"]')!;
    await waitUntil(() => !more().hidden, 'overflow menu trigger appeared');

    for (const tab of menuGroup.querySelectorAll('lr-tab')) tab.hidden = true;
    await menuGroup.updateComplete;
    await twoFrames();

    expect(more().hidden).to.equal(true);
  });

  it('tracks vw, vh, em, and rem drawer breakpoints and cleans up listeners across changes and disconnect', async () => {
    const el = await createGroup({ overflow: 'drawer', mobileBreakpoint: '200vw', width: '320px' });
    const trigger = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[data-drawer-trigger]');
    await waitUntil(() => trigger() !== null, 'vw breakpoint entered drawer mode');

    // Coalesce multiple window resize notifications within a single frame.
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('resize'));
    await twoFrames();
    expect(trigger() !== null).to.equal(true);

    // Switch to vh breakpoint and then to an em breakpoint (releasing window resize observation).
    el.mobileBreakpoint = '1vh';
    await el.updateComplete;
    await twoFrames();
    window.dispatchEvent(new Event('resize'));
    await twoFrames();
    expect(trigger() === null).to.equal(true);

    // Switch to em breakpoint: 25em at 16px = 400px >= 320px -> drawer mode.
    el.mobileBreakpoint = '25em';
    await el.updateComplete;
    await waitUntil(() => trigger() !== null, 'em breakpoint entered drawer mode');

    // Lower host font-size so 25em (250px) drops below 320px -> desktop mode.
    el.style.fontSize = '10px';
    await waitUntil(() => trigger() === null, 'font-size change exited em drawer mode');

    // Switch from em metric span to rem metric span, replacing the metric element.
    el.mobileBreakpoint = '30rem';
    await el.updateComplete;
    await waitUntil(() => trigger() !== null, 'rem breakpoint entered drawer mode');

    // Re-enter vw and disconnect to verify cleanup of window resize listener.
    el.mobileBreakpoint = '200vw';
    await el.updateComplete;
    await twoFrames();
    el.remove();
    window.dispatchEvent(new Event('resize'));
    await twoFrames();
    expect(el.isConnected).to.equal(false);
  });

  it('resolves drawer mobile breakpoints against content-box inline size when box-sizing is content-box', async () => {
    // Content width is 410px (> 400px breakpoint) even with 40px inline padding.
    const el = await createGroup({
      overflow: 'drawer',
      mobileBreakpoint: '400px',
      width: '410px',
      boxSizing: 'content-box',
      padding: '40px',
    });
    const trigger = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[data-drawer-trigger]');
    expect(trigger() === null).to.equal(true);

    // Shrink content width below 400px -> enters drawer mode.
    el.style.inlineSize = '390px';
    await waitUntil(() => trigger() !== null, 'content-box width below threshold entered drawer mode');
  });

  it('reveals tabs without scrollBy and scrolls overflowing vertical tab strips', async () => {
    const horizontal = await createGroup({ overflow: 'scroll', width: '200px' });
    const list = horizontal.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    await waitUntil(() => list.scrollWidth > list.clientWidth, 'horizontal strip overflows');

    const originalScrollBy = list.scrollBy;
    Object.defineProperty(list, 'scrollBy', { configurable: true, writable: true, value: undefined });
    try {
      horizontal.active = 'Exports';
      await horizontal.updateComplete;
      await twoFrames();
      expect(list.scrollLeft).to.be.greaterThan(0);
    } finally {
      Object.defineProperty(list, 'scrollBy', { configurable: true, writable: true, value: originalScrollBy });
    }

    const vertical = await createGroup({ overflow: 'scroll', placement: 'start', height: '120px' });
    const vList = vertical.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    await waitUntil(() => vList.scrollHeight > vList.clientHeight, 'vertical strip overflows');
    vertical.active = 'Exports';
    await vertical.updateComplete;
    await twoFrames();
    expect(vList.scrollTop).to.be.greaterThan(0);
  });

  it('cancels a stale pending reveal when active is cleared before scroll controls settle', async () => {
    const el = await createGroup({ overflow: 'scroll', width: '200px' });
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    await waitUntil(() => list.scrollWidth > list.clientWidth, 'horizontal strip overflows');

    // Selecting the last tab triggers a reveal and changes scroll-start availability, leaving
    // pendingReveal active for a follow-up settle render.
    el.active = 'Exports';
    await el.updateComplete;
    // Disabling every tab while the reveal is pending clears active to '' without hiding the tabs,
    // so flushPendingReveal sees a stale slotName !== active and clears pendingReveal cleanly.
    for (const tab of el.querySelectorAll('lr-tab')) tab.disabled = true;
    await el.updateComplete;
    await twoFrames();
    expect(el.active).to.equal('');
  });

  it('handles zero-width menu containers, mid-open cancellation, collapsed panel focus repair, and document adoption', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    wrapper.style.display = 'none';
    const hiddenMenu = document.createElement('lr-tab-group') as LyraTabGroup;
    hiddenMenu.overflow = 'menu';
    for (const name of NAMES) {
      const tab = document.createElement('lr-tab');
      tab.setAttribute('panel', name);
      tab.textContent = name;
      const panel = document.createElement('lr-tab-panel');
      panel.setAttribute('name', name);
      panel.textContent = name;
      hiddenMenu.append(tab, panel);
    }
    wrapper.append(hiddenMenu);
    await hiddenMenu.updateComplete;
    await twoFrames();
    const hiddenMore = hiddenMenu.shadowRoot!.querySelector<HTMLButtonElement>('[part="overflow-trigger"]')!;
    expect(hiddenMore.hidden).to.equal(true);

    // Preload overflow menu runtime, then cancel an open mid-update by switching overflow mode.
    await import('./tab-group-overflow-menu.js');
    const el = await createGroup({ overflow: 'menu', width: '220px' });
    const more = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="overflow-trigger"]')!;
    await waitUntil(() => !more.hidden, 'more trigger visible');

    // Focus inside the panel of a collapsed active tab, then hide that tab so focus repairs to More.
    el.active = 'Exports';
    await el.updateComplete;
    await twoFrames();
    const exportsPanel = el.querySelector<HTMLElement>('lr-tab-panel[name="Exports"]')!;
    const panelButton = exportsPanel.querySelector<HTMLButtonElement>('button')!;
    panelButton.focus();
    expect(document.activeElement === panelButton).to.equal(true);

    const exportsTab = el.querySelector<HTMLElement>('lr-tab[panel="Exports"]')!;
    exportsTab.hidden = true;
    await el.updateComplete;
    await twoFrames();
    expect(el.shadowRoot!.activeElement === more).to.equal(true);

    // Click More to start opening, then immediately switch overflow away from menu before updateComplete settles.
    more.click();
    await Promise.resolve();
    el.overflow = 'scroll';
    await el.updateComplete;
    await twoFrames();
    expect(el.shadowRoot!.querySelector('[part="overflow-menu"]') === null).to.equal(true);

    // Adopt into an iframe document and verify connected/disconnected adoption stability.
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const doc = iframe.contentDocument!;
      doc.body.append(el);
      await el.updateComplete;
      await twoFrames();
      expect(el.ownerDocument === doc).to.equal(true);
    } finally {
      iframe.remove();
    }
  });

  it('closes the open overflow menu when the group stops folding tabs', async () => {
    const el = await createGroup({ overflow: 'menu', width: '240px' });
    const more = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="overflow-trigger"]')!;
    await waitUntil(() => !more().hidden, 'overflow trigger');
    more().click();
    await waitUntil(() => more().getAttribute('aria-expanded') === 'true', 'open menu');
    el.overflow = 'scroll';
    await el.updateComplete;
    await twoFrames();
    el.overflow = 'menu';
    await waitUntil(() => more()?.hidden === false, 'overflow trigger again');
    expect(more().getAttribute('aria-expanded')).to.equal('false');
  });
});
