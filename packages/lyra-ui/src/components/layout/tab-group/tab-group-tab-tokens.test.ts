import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';

async function mount(style = ''): Promise<LyraTabGroup> {
  const el = await fixture<LyraTabGroup>(html`<lr-tab-group style=${style}>
    <lr-tab panel="general">General</lr-tab>
    <lr-tab panel="advanced">Advanced</lr-tab>
    <lr-tab-panel name="general">General body</lr-tab-panel>
    <lr-tab-panel name="advanced">Advanced body</lr-tab-panel>
  </lr-tab-group>`);
  await el.updateComplete;
  return el;
}

const tabOf = (el: LyraTabGroup): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="tab"]')!;
const tablistOf = (el: LyraTabGroup): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;

const tabMetrics = (el: LyraTabGroup) => {
  const style = getComputedStyle(tabOf(el));
  return [style.paddingBlockStart, style.paddingInlineStart, style.fontSize, Math.round(tabOf(el).getBoundingClientRect().height)];
};

describe('lr-tab-group tab tokens', () => {
  afterEach(async () => { await resetMouse(); });

  it('themes the navigation track, tab corners and separate pointer fills', async () => {
    const el = await mount('--lr-transition-interactive: none; --lr-tab-group-nav-bg: rgb(1, 2, 3); --lr-tab-group-nav-border: 2px solid rgb(4, 5, 6); --lr-tab-group-nav-radius: 12px; --lr-tab-group-nav-padding: 3px 6px; --lr-tab-group-nav-shadow: 0 1px 2px rgb(4, 5, 6); --lr-tab-group-tab-radius: 8px; --lr-tab-group-tab-hover-bg: rgb(7, 8, 9); --lr-tab-group-tab-selected-bg: rgb(10, 11, 12); --lr-tab-group-active-bg: rgb(13, 14, 15)');
    const nav = getComputedStyle(el.shadowRoot!.querySelector('[part="nav"]')!);
    expect([nav.backgroundColor, nav.borderTopWidth, nav.borderRadius, nav.padding, nav.boxShadow])
      .to.deep.equal(['rgb(1, 2, 3)', '2px', '12px', '3px 6px', 'rgb(4, 5, 6) 0px 1px 2px 0px']);
    const selected = el.shadowRoot!.querySelector<HTMLElement>('[part="tab"][aria-selected="true"]')!;
    const inactive = el.shadowRoot!.querySelector<HTMLElement>('[part="tab"][aria-selected="false"]')!;
    expect(getComputedStyle(selected).borderRadius).to.equal('8px');
    await hoverUntilMatched(selected, 'the pointer reaches the selected tab');
    expect(getComputedStyle(selected).backgroundColor).to.equal('rgb(10, 11, 12)');
    await hoverUntilMatched(inactive, 'the pointer reaches the unselected tab');
    await waitUntil(() => getComputedStyle(inactive).backgroundColor === 'rgb(7, 8, 9)', 'hover uses its own fill');
    await sendMouse({ type: 'down' });
    await waitUntil(() => inactive.matches(':active') && getComputedStyle(inactive).backgroundColor === 'rgb(13, 14, 15)', 'press uses its own fill');
    await sendMouse({ type: 'up' });
  });

  it('keeps the default tab metrics while unset', async () => {
    const plain = await mount();
    const explicit = await mount(
      '--lr-tab-group-tab-padding: var(--lr-space-s) var(--lr-space-xs); --lr-tab-group-tab-font-size: inherit; --lr-tab-group-tab-min-block-size: auto; --lr-tab-group-track-width: var(--lr-border-width-thin)',
    );
    expect(tabMetrics(plain)).to.deep.equal(tabMetrics(explicit));
    expect(getComputedStyle(tablistOf(plain)).borderBlockEndWidth).to.equal(getComputedStyle(tablistOf(explicit)).borderBlockEndWidth);
  });

  it('applies tab padding, font size and min block size tokens', async () => {
    const el = await mount('--lr-tab-group-tab-padding: 3px 4px; --lr-tab-group-tab-font-size: 21px; --lr-tab-group-tab-min-block-size: 64px');
    const [blockPadding, inlinePadding, fontSize, height] = tabMetrics(el);
    expect([blockPadding, inlinePadding, fontSize]).to.deep.equal(['3px', '4px', '21px']);
    expect(height).to.be.at.least(64);
  });

  it('sizes the track with --lr-tab-group-track-width, behind the upstream --track-width alias', async () => {
    const el = await mount('--lr-tab-group-track-width: 5px');
    const own = [getComputedStyle(tablistOf(el)).borderBlockEndWidth, getComputedStyle(tabOf(el)).marginBlockEnd];
    el.style.setProperty('--track-width', '2px');
    const alias = getComputedStyle(tablistOf(el)).borderBlockEndWidth;
    expect(own).to.deep.equal(['5px', '-5px']);
    expect(alias).to.equal('2px');
  });

  it('sizes a vertical track with --lr-tab-group-track-width', async () => {
    const el = await mount('--lr-tab-group-track-width: 6px');
    el.placement = 'start';
    await el.updateComplete;
    expect(getComputedStyle(tablistOf(el)).borderInlineEndWidth).to.equal('6px');
  });

  it('suppresses the tab navigation bar under @media print', async () => {
    const el = await mount();
    const sheets = el.shadowRoot!.adoptedStyleSheets;
    const printNavRules: CSSStyleRule[] = [];
    for (const sheet of sheets) {
      for (const rule of Array.from(sheet.cssRules)) {
        if (rule instanceof CSSMediaRule && rule.media.mediaText.includes('print')) {
          for (const inner of Array.from(rule.cssRules)) {
            if (inner instanceof CSSStyleRule && inner.selectorText.includes('nav')) {
              printNavRules.push(inner);
            }
          }
        }
      }
    }
    expect(printNavRules.some((rule) => rule.style.display === 'none')).to.equal(true);
  });

  it('supports CSS-only tablist wrapping and equal-width tab layout tokens while keeping defaults unset', async () => {
    const plain = await mount();
    expect(getComputedStyle(tablistOf(plain)).flexWrap).to.equal('nowrap');
    expect([
      getComputedStyle(tabOf(plain)).flexGrow,
      getComputedStyle(tabOf(plain)).justifyContent,
      getComputedStyle(tabOf(plain)).whiteSpace,
    ]).to.deep.equal(['0', 'normal', 'nowrap']);

    const equal = await mount(
      'inline-size: 320px; --lr-tab-group-tablist-wrap: wrap; --lr-tab-group-tab-flex: 1 1 0%; --lr-tab-group-tab-justify: center; --lr-tab-group-tab-white-space: normal',
    );
    expect(getComputedStyle(tablistOf(equal)).flexWrap).to.equal('wrap');
    const tabs = Array.from(equal.shadowRoot!.querySelectorAll<HTMLElement>('[part="tab"]'));
    expect(tabs.length).to.equal(2);
    expect(getComputedStyle(tabs[0]!).flexGrow).to.equal('1');
    expect(getComputedStyle(tabs[0]!).justifyContent).to.equal('center');
    expect(getComputedStyle(tabs[0]!).whiteSpace).to.equal('normal');
    expect(tabs[0]!.getBoundingClientRect().width).to.be.closeTo(tabs[1]!.getBoundingClientRect().width, 2);
  });

  it('caps horizontal tabs with --lr-tab-group-tab-max-inline-size and shortens the label, in both directions', async () => {
    const labels = (el: LyraTabGroup) => Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[data-tab-label]'));
    const widths = (el: LyraTabGroup) => Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tab"]'), tab => Math.round(tab.getBoundingClientRect().width));
    const long = 'A document name that is much longer than one tab should be';
    for (const dir of ['ltr', 'rtl']) {
      const el = await mount();
      el.dir = dir;
      const tabs = el.querySelectorAll('lr-tab');
      tabs[0]!.textContent = long;
      tabs[1]!.textContent = 'B';
      await el.updateComplete;
      const free = widths(el);
      expect(free[0], 'no limit while unset').to.be.greaterThan(200);
      expect(labels(el).every(label => label.scrollWidth <= label.clientWidth + 1), 'nothing cut while unset').to.equal(true);

      el.style.setProperty('--lr-tab-group-tab-max-inline-size', '120px');
      expect(widths(el)).to.deep.equal([120, free[1]]);
      const [label] = labels(el);
      const tab = tabOf(el).getBoundingClientRect();
      const clip = label!.getBoundingClientRect();
      expect(clip.left >= tab.left && clip.right <= tab.right, 'the label stays inside its tab').to.equal(true);
      expect(label!.scrollWidth).to.be.greaterThan(label!.clientWidth);
      expect([getComputedStyle(label!).overflowX, getComputedStyle(label!).textOverflow]).to.deep.equal(['clip', 'ellipsis']);
      await expect(el).to.be.accessible();

      el.style.setProperty('--lr-tab-group-tab-white-space', 'normal');
      expect(label!.scrollWidth, 'a wrapping label is not cut').to.be.at.most(label!.clientWidth + 1);
    }
  });

  it('keeps the close button of a capped tab in view and shortens only its label', async () => {
    for (const [dir, placement] of [['ltr', 'top'], ['rtl', 'top'], ['ltr', 'start']] as const) {
      const el = await mount('--lr-tab-group-tab-max-inline-size: 120px; --lr-tab-group-vertical-nav-max-inline-size: 120px');
      el.dir = dir;
      el.placement = placement;
      const descriptor = el.querySelector('lr-tab')!;
      descriptor.closable = true;
      descriptor.textContent = 'A document name that is much longer than one tab should be';
      await descriptor.updateComplete;
      await el.updateComplete;
      const [tab, close, label] = [tabOf(el), ...['close-button', 'base'].map(name => descriptor.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!)];
      const [outer, button, text] = [tab!, close!, label!].map(item => item.getBoundingClientRect());
      expect(outer!.width, placement).to.be.at.most(120.5);
      expect(button!.width).to.be.greaterThan(20);
      expect(button!.left >= outer!.left && button!.right <= outer!.right, `${dir} ${placement}`).to.equal(true);
      expect(dir === 'ltr' ? text!.right <= button!.left : text!.left >= button!.right).to.equal(true);
      expect(label!.scrollWidth).to.be.greaterThan(label!.clientWidth);
    }
  });
});

it('presses a served tab link from its hover fill, like a rendered tab', async () => {
  // The served markup of a group: its style sheets over a nav slot that holds the tabs themselves.
  const group = await mount();
  const host = await fixture<HTMLElement>(html`<div style="--lr-tab-group-tab-hover-bg: rgb(200, 0, 0); --lr-transition-interactive: none"><lr-tab slot="nav" href="#a">Served</lr-tab></div>`);
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.adoptedStyleSheets = group.shadowRoot!.adoptedStyleSheets;
  shadow.innerHTML = '<slot name="nav"></slot>';
  const tab = host.querySelector<HTMLElement>('lr-tab')!;
  const red = (): number => Number(/[\d.]+/.exec(getComputedStyle(tab).backgroundColor.replace(/^color\(srgb/, ''))?.[0] ?? 0);
  try {
    await hoverUntilMatched(tab, 'the served tab is hovered');
    await waitUntil(() => getComputedStyle(tab).backgroundColor === 'rgb(200, 0, 0)', 'the hover fill is painted');
    await sendMouse({ type: 'down' });
    await waitUntil(() => tab.matches(':active') && getComputedStyle(tab).backgroundColor !== 'rgb(200, 0, 0)', 'the press has its own fill');
    const pressed = getComputedStyle(tab).backgroundColor;
    expect(red() > (pressed.startsWith('rgb') ? 100 : 0.4), pressed).to.equal(true);
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});
