import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { toRgba } from '../../../../test/color-contrast.js';
import { getToastRegion } from '../../../internal/toast-region.js';
import '../../lr-dialog.js';
import '../../lr-toast.js';
import '../../lr-toast-item.js';
import '../../lr-sheet.js';
import '../../lr-command-palette.js';
import '../../lr-tour.js';
import '../../lr-tree-select.js';
import '../../lr-search-query-input.js';
import '../../lr-period-picker.js';
import type { LyraDialog } from '../../lr-dialog.js';
import type { LyraToast } from '../../lr-toast.js';
import type { LyraSheet } from '../../lr-sheet.js';
import type { LyraCommandPalette } from '../../lr-command-palette.js';
import type { LyraTour } from '../../lr-tour.js';
import type { LyraTreeSelect } from '../../lr-tree-select.js';
import type { LyraSearchQueryInput } from '../../lr-search-query-input.js';
import type { LyraPeriodPicker } from '../../lr-period-picker.js';

const SUPPORTS_BACKDROP =
  CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');

function backdropBlurOf(surface: HTMLElement): string {
  const layer = surface.querySelector<HTMLElement>(':scope > .glass-scroll-layer') ?? surface;
  const before = getComputedStyle(layer, '::before');
  if (before.content === 'none') return 'none';
  return before.backdropFilter || before.getPropertyValue('-webkit-backdrop-filter') || 'none';
}

describe('overlay glass parity and top-layer independent roots', () => {
  it('keeps lr-toast-item Glass active when lr-toast is promoted inside a modal lr-dialog', async function () {
    if (!SUPPORTS_BACKDROP || typeof HTMLElement.prototype.showPopover !== 'function') this.skip();
    const dialog = await fixture<LyraDialog>(html`
      <lr-dialog label="Modal host">
        <p>Inside modal</p>
      </lr-dialog>
    `);
    try {
      await dialog.show();
      const toast = getToastRegion<LyraToast>('top-end');
      const item = await toast.create('Modal notification', { duration: 0 });
      await toast.updateComplete;
      await item.updateComplete;
      await waitUntil(() => toast.matches(':popover-open'));

      const surface = item.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
      expect(toRgba(getComputedStyle(surface).backgroundColor)[3]).to.be.below(255);
      expect(backdropBlurOf(surface)).to.match(/blur\(/);

      item.setAttribute('data-lr-surface', 'solid');
      expect(backdropBlurOf(surface)).to.equal('none');
      expect(toRgba(getComputedStyle(surface).backgroundColor)[3]).to.equal(255);
      item.remove();
    } finally {
      await dialog.close('api');
    }
  });

  it('paints Glass on lr-sheet panel, keeps it inside a nested modal, and honors solid opt-out', async function () {
    if (!SUPPORTS_BACKDROP) this.skip();
    const dialog = await fixture<LyraDialog>(html`
      <lr-dialog label="Outer modal">
        <lr-sheet label="Nested sheet" data-lr-motion="reduce"><p>Sheet body</p></lr-sheet>
      </lr-dialog>
    `);
    const sheet = dialog.querySelector<LyraSheet>('lr-sheet')!;
    try {
      await dialog.show();
      await sheet.show();
      await sheet.updateComplete;
      const panel = sheet.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
      expect(toRgba(getComputedStyle(panel).backgroundColor)[3]).to.be.below(255);
      expect(backdropBlurOf(panel)).to.match(/blur\(/);

      sheet.setAttribute('data-lr-surface', 'solid');
      expect(backdropBlurOf(panel)).to.equal('none');
      expect(toRgba(getComputedStyle(panel).backgroundColor)[3]).to.equal(255);
    } finally {
      await sheet.hide();
      await dialog.close('api');
    }
  });

  it('paints Glass on lr-command-palette dialog and honors solid opt-out', async function () {
    if (!SUPPORTS_BACKDROP) this.skip();
    const palette = await fixture<LyraCommandPalette>(html`
      <lr-command-palette
        .commands=${[{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }]}
      ></lr-command-palette>
    `);
    try {
      palette.open = true;
      await palette.updateComplete;
      const surface = palette.shadowRoot!.querySelector<HTMLElement>('[part="dialog"]')!;
      expect(getComputedStyle(surface).position).to.equal('relative');
      expect(toRgba(getComputedStyle(surface).backgroundColor)[3]).to.be.below(255);
      expect(backdropBlurOf(surface)).to.match(/blur\(/);

      palette.setAttribute('data-lr-surface', 'solid');
      expect(backdropBlurOf(surface)).to.equal('none');
      expect(toRgba(getComputedStyle(surface).backgroundColor)[3]).to.equal(255);
    } finally {
      palette.open = false;
      await palette.updateComplete;
    }
  });

  it('paints Glass on scrolling lr-tour popover with glass-scroll-layer and honors solid opt-out', async function () {
    if (!SUPPORTS_BACKDROP) this.skip();
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <button id="tour-glass-anchor" type="button">Anchor</button>
        <lr-tour
          .steps=${[{ stepId: 'one', target: '#tour-glass-anchor', heading: 'Welcome', content: 'Tour step details' }]}
        ></lr-tour>
      </div>
    `);
    const tour = root.querySelector<LyraTour>('lr-tour')!;
    try {
      tour.start();
      await tour.updateComplete;
      const popover = tour.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
      expect(popover.querySelector(':scope > .glass-scroll-layer')).to.not.equal(null);
      expect(toRgba(getComputedStyle(popover).backgroundColor)[3]).to.be.below(255);
      expect(backdropBlurOf(popover)).to.match(/blur\(/);

      tour.setAttribute('data-lr-surface', 'solid');
      expect(backdropBlurOf(popover)).to.equal('none');
      expect(toRgba(getComputedStyle(popover).backgroundColor)[3]).to.equal(255);
    } finally {
      tour.end('api');
      await tour.updateComplete;
    }
  });

  it('paints Glass on lr-tree-select popup and honors solid opt-out', async function () {
    if (!SUPPORTS_BACKDROP) this.skip();
    const treeSelect = await fixture<LyraTreeSelect>(html`
      <lr-tree-select
        label="Category"
        .nodes=${[{ id: 'root', label: 'Root', children: [{ id: 'leaf', label: 'Leaf' }] }]}
      ></lr-tree-select>
    `);
    try {
      treeSelect.open = true;
      await treeSelect.updateComplete;
      const popup = treeSelect.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
      expect(toRgba(getComputedStyle(popup).backgroundColor)[3]).to.be.below(255);
      expect(backdropBlurOf(popup)).to.match(/blur\(/);

      treeSelect.setAttribute('data-lr-surface', 'solid');
      expect(backdropBlurOf(popup)).to.equal('none');
      expect(toRgba(getComputedStyle(popup).backgroundColor)[3]).to.equal(255);
    } finally {
      treeSelect.open = false;
      await treeSelect.updateComplete;
    }
  });

  it('paints Glass on lr-search-query-input listbox and honors solid opt-out', async function () {
    if (!SUPPORTS_BACKDROP) this.skip();
    const search = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        .facets=${[{ key: 'status', label: 'Status', options: [{ value: 'open', label: 'Open' }] }]}
      ></lr-search-query-input>
    `);
    const input = search.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
    await search.updateComplete;

    const listbox = search.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    await waitUntil(() => !listbox.hidden);
    expect(toRgba(getComputedStyle(listbox).backgroundColor)[3]).to.be.below(255);
    expect(backdropBlurOf(listbox)).to.match(/blur\(/);

    search.setAttribute('data-lr-surface', 'solid');
    expect(backdropBlurOf(listbox)).to.equal('none');
    expect(toRgba(getComputedStyle(listbox).backgroundColor)[3]).to.equal(255);
  });

  it('paints Glass on lr-period-picker popup and honors solid opt-out', async function () {
    if (!SUPPORTS_BACKDROP) this.skip();
    const picker = await fixture<LyraPeriodPicker>(html`
      <lr-period-picker value="month:2026-11"></lr-period-picker>
    `);
    const trigger = picker.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    trigger.click();
    await picker.updateComplete;

    const popup = picker.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    expect(toRgba(getComputedStyle(popup).backgroundColor)[3]).to.be.below(255);
    expect(backdropBlurOf(popup)).to.match(/blur\(/);

    picker.setAttribute('data-lr-surface', 'solid');
    expect(backdropBlurOf(popup)).to.equal('none');
    expect(toRgba(getComputedStyle(popup).backgroundColor)[3]).to.equal(255);
  });

  it('keeps the blur over the visible part of a scrolled suggestion list and period popup', async function () {
    if (!SUPPORTS_BACKDROP) this.skip();
    const search = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        .facets=${[{ key: 'status', label: 'Status', options: Array.from({ length: 40 }, (_, i) => ({ value: `s${i}`, label: `Option ${i}` })) }]}
      ></lr-search-query-input>
    `);
    const input = search.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    input.focus();
    input.value = 'status:';
    input.setSelectionRange(7, 7);
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await search.updateComplete;
    const picker = await fixture<LyraPeriodPicker>(html`<lr-period-picker value="month:2026-11"></lr-period-picker>`);
    const listbox = search.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    await waitUntil(() => !listbox.hidden && listbox.hasAttribute('data-positioned'));
    const check = async (surface: HTMLElement): Promise<void> => {
      surface.style.maxBlockSize = '80px';
      await waitUntil(() => surface.scrollHeight > surface.clientHeight + 20, 'the popup must overflow');
      surface.scrollTop = surface.scrollHeight;
      await waitUntil(() => surface.scrollTop > 0);
      const layer = surface.querySelector<HTMLElement>(':scope > .glass-scroll-layer');
      expect(layer === null, 'the blur is painted by a layer of its own').to.equal(false);
      await waitUntil(
        () => Math.abs(layer!.getBoundingClientRect().top - surface.getBoundingClientRect().top) <= 2,
        'the blur scrolled away with the content',
      );
      expect(backdropBlurOf(surface)).to.match(/blur\(/);
    };
    await check(listbox);
    picker.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!.click();
    await picker.updateComplete;
    await check(picker.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!);
  });
});
