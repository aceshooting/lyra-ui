import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-segmented.js';
import type { LyraSegmented, LyraSegmentedItem } from '../../lr-segmented.js';

const segments = (el: LyraSegmented): HTMLButtonElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="segment"]')];

const languages = (): LyraSegmentedItem[] => [
  { value: 'fr', label: 'FR', ariaLabel: 'Français', lang: 'fr' },
  { value: 'en', label: 'EN', ariaLabel: 'English', lang: 'en' },
];

describe('lr-segmented per-item names', () => {
  it('leaves the label as the only name when no optional field is set', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="View" .items=${[
      { value: 'day', label: 'Day' },
    ]}></lr-segmented>`);
    const [segment] = segments(el);
    expect(segment!.hasAttribute('aria-label')).to.equal(false);
    expect(segment!.hasAttribute('lang')).to.equal(false);
    expect(segment!.hasAttribute('title')).to.equal(false);
    expect(Object.keys(el.items[0]!)).to.deep.equal(['value', 'label']);
  });

  it('names each language option in its own language', async () => {
    const el = await fixture<LyraSegmented>(
      html`<lr-segmented label="Language" value="fr" .items=${languages()}></lr-segmented>`,
    );
    const [fr, en] = segments(el);
    expect(fr!.getAttribute('aria-label')).to.equal('Français');
    expect(fr!.getAttribute('lang')).to.equal('fr');
    expect(en!.getAttribute('aria-label')).to.equal('English');
    expect(en!.getAttribute('lang')).to.equal('en');
    // The visible short label is unchanged.
    expect(fr!.querySelector('[part="segment-label"]')!.textContent).to.equal('FR');
    await expect(el).to.be.accessible();
  });

  it('gives an icon-only segment a tooltip and an accessible name', async () => {
    const icon = html`<svg viewBox="0 0 16 16" width="16" height="16"><rect width="16" height="16"></rect></svg>`;
    const el = await fixture<LyraSegmented>(html`<lr-segmented label="Layout" .items=${[
      { value: 'grid', label: 'Grid', icon, title: 'Grid view' },
      { value: 'list', label: 'List', icon, ariaLabel: 'List view', title: 'List view' },
    ]}></lr-segmented>`);
    const [grid, list] = segments(el);
    expect(grid!.getAttribute('title')).to.equal('Grid view');
    expect(grid!.hasAttribute('aria-label')).to.equal(false);
    expect(list!.getAttribute('title')).to.equal('List view');
    expect(list!.getAttribute('aria-label')).to.equal('List view');
    await expect(el).to.be.accessible();
  });

  it('ignores blank or non-string optional fields without dropping the item', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented .items=${[
      { value: 'a', label: 'A', ariaLabel: '  ', lang: 7, title: '' },
      { value: 'b', label: 'B', ariaLabel: {}, lang: ' ', title: null },
    ] as unknown as LyraSegmentedItem[]}></lr-segmented>`);
    expect(el.items.map(item => item.value)).to.deep.equal(['a', 'b']);
    for (const segment of segments(el)) {
      expect(segment.hasAttribute('aria-label')).to.equal(false);
      expect(segment.hasAttribute('lang')).to.equal(false);
      expect(segment.hasAttribute('title')).to.equal(false);
    }
    expect(Object.keys(el.items[0]!)).to.deep.equal(['value', 'label']);
  });

  it('updates and removes the attributes when items are replaced', async () => {
    const el = await fixture<LyraSegmented>(
      html`<lr-segmented label="Language" value="fr" .items=${languages()}></lr-segmented>`,
    );
    el.items = [
      { value: 'fr', label: 'FR', ariaLabel: 'French', lang: 'en' },
      { value: 'en', label: 'EN' },
    ];
    await el.updateComplete;
    const [fr, en] = segments(el);
    expect(fr!.getAttribute('aria-label')).to.equal('French');
    expect(fr!.getAttribute('lang')).to.equal('en');
    expect(en!.hasAttribute('aria-label')).to.equal(false);
    expect(en!.hasAttribute('lang')).to.equal(false);
    // Selection and the roving tab stop are unaffected.
    expect(fr!.getAttribute('aria-checked')).to.equal('true');
    expect(fr!.tabIndex).to.equal(0);
  });

  it('keeps per-item names under RTL', async () => {
    const el = await fixture<LyraSegmented>(html`<lr-segmented dir="rtl" label="اللغة" .items=${[
      { value: 'ar', label: 'ع', ariaLabel: 'العربية', lang: 'ar' },
      { value: 'en', label: 'EN', ariaLabel: 'English', lang: 'en' },
    ]}></lr-segmented>`);
    const [ar] = segments(el);
    expect(ar!.getAttribute('aria-label')).to.equal('العربية');
    expect(ar!.getAttribute('lang')).to.equal('ar');
    await expect(el).to.be.accessible();
  });
});
