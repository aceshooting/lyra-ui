import '../../../hydration.js';
import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { captureKeyedWarnings } from '../../../../test/expected-dev-warnings.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import '../../lr-app-rail.js';
import '../../lr-app-rail-item.js';
import type { LyraAppRail } from '../../lr-app-rail.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';

/** The computed value of a system colour keyword for one property. */
function systemColor(keyword: string, property: 'color' | 'backgroundColor' = 'color'): string {
  const probe = document.createElement('span');
  probe.style[property] = keyword;
  document.body.append(probe);
  const value = getComputedStyle(probe)[property];
  probe.remove();
  return value;
}

const part = (item: LyraAppRailItem, name: string): HTMLElement =>
  item.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;

describe('lr-app-rail-item forced colors', () => {
  it('paints a current highlight="row" item as one Highlight row with HighlightText', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item highlight="row" current href="#a">A</lr-app-rail-item>`);
    if (!(await enterForcedColors())) return;
    try {
      const highlight = systemColor('Highlight', 'backgroundColor');
      const highlightText = systemColor('HighlightText');
      // Fills and text colour transition, so the forced-colors switch settles over a few frames.
      await waitUntil(
        () =>
          getComputedStyle(part(item, 'row')).backgroundColor === highlight &&
          getComputedStyle(part(item, 'base')).color === highlightText,
        'the current row paints Highlight with HighlightText'
      );
    } finally {
      await setForcedColors('none');
    }
  });

  it('keeps the current Highlight fill while the current base item is hovered', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item current href="#a">A</lr-app-rail-item>`);
    if (!(await enterForcedColors())) return;
    const base = part(item, 'base');
    try {
      const highlight = systemColor('Highlight', 'backgroundColor');
      await hoverUntilMatched(base, 'the current item never matched :hover');
      await waitUntil(() => getComputedStyle(base).backgroundColor === highlight, 'hovered current fill stays Highlight');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

describe('lr-app-rail-item interaction fills', () => {
  it('mixes the pressed current fill from the current fill token', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item
      current
      style="--lr-app-rail-item-current-bg: rgb(200, 0, 0); --lr-transition-interactive: none; --lr-duration-fast: 0s"
    >A</lr-app-rail-item>`);
    const base = part(item, 'base');
    try {
      await hoverUntilMatched(base, 'the current item never matched :hover');
      await sendMouse({ type: 'down' });
      await waitUntil(() => base.matches(':active'), 'the item never matched :active');
      await new Promise((resolve) => setTimeout(resolve, 50));
      const red = getComputedStyle(base).backgroundColor;
      item.style.setProperty('--lr-app-rail-item-current-bg', 'rgb(0, 0, 200)');
      await waitUntil(() => getComputedStyle(base).backgroundColor !== red, 'the pressed fill follows the current fill token');
    } finally {
      await resetMouse();
    }
  });

  it('gives the disabled disclosure of a disabled highlight="row" item no hover fill', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item
      disabled highlight="row"
      style="--lr-app-rail-item-hover-bg: rgb(0, 128, 0); --lr-transition-interactive: none"
    >A<lr-app-rail-item slot="children">B</lr-app-rail-item></lr-app-rail-item>`);
    const toggle = part(item, 'toggle') as HTMLButtonElement;
    expect(toggle.disabled).to.equal(true);
    expect(getComputedStyle(toggle).cursor).to.equal('not-allowed');
    const sheet = [...item.shadowRoot!.adoptedStyleSheets].flatMap(s => [...s.cssRules]).map(r => r.cssText).join('\n');
    expect(sheet).to.not.match(/\[part="toggle"\]:hover\s*\{/);
  });
});

describe('lr-app-rail-item highlight="row" forced-colors pairing', () => {
  it('outlines only the row and paints meta text in HighlightText', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item highlight="row" current href="#a"
      style="--lr-transition-interactive: none">A<span slot="meta">12</span></lr-app-rail-item>`);
    await waitUntil(() => !part(item, 'meta').hidden, 'the meta part shows');
    if (!(await enterForcedColors())) return;
    try {
      await waitUntil(
        () => getComputedStyle(part(item, 'meta')).color === systemColor('HighlightText'),
        'meta text pairs with the Highlight row'
      );
      expect(getComputedStyle(part(item, 'row')).outlineStyle).to.equal('solid');
      expect(getComputedStyle(part(item, 'base')).outlineStyle, 'no second outline inside the row').to.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('lr-app-rail-item focus repair and hydration', () => {
  it('leaves focus on the base control when icon-only hides the disclosure and focus already moved to base', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item>Parent
      <lr-app-rail-item slot="children">Child</lr-app-rail-item>
    </lr-app-rail-item>`);
    await item.updateComplete;
    part(item, 'toggle').focus();
    expect(item.shadowRoot!.activeElement === part(item, 'toggle')).to.equal(true);
    item.setAttribute('icon-only', '');
    item.focus();
    await item.updateComplete;
    await nextFrame();
    expect(item.shadowRoot!.activeElement === part(item, 'base')).to.equal(true);
  });

  it('falls back to the owning rail when removing children and disabling the item together', async () => {
    const rail = await fixture<LyraAppRail>(html`<lr-app-rail force-mode="full" label="Nav">
      <lr-app-rail-item id="parent" expanded>Parent
        <lr-app-rail-item id="child" slot="children">Child</lr-app-rail-item>
      </lr-app-rail-item>
    </lr-app-rail>`);
    const parent = rail.querySelector<LyraAppRailItem>('#parent')!;
    const child = rail.querySelector<LyraAppRailItem>('#child')!;
    await Promise.all([rail.updateComplete, parent.updateComplete, child.updateComplete]);
    child.focus();
    expect(document.activeElement === child).to.equal(true);
    child.remove();
    parent.disabled = true;
    await waitUntil(() => deepActiveElementIn(document) === rail.shadowRoot!.querySelector('[part="base"]'),
      'focus falls back to the rail base');
    expect(parent.disabled).to.equal(true);
  });

  it('moves focus from the disclosure to the base control when the last child leaves', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item>Parent
      <lr-app-rail-item id="only-child" slot="children">Child</lr-app-rail-item>
    </lr-app-rail-item>`);
    await item.updateComplete;
    const toggle = part(item, 'toggle');
    toggle.focus();
    expect(item.shadowRoot!.activeElement === toggle).to.equal(true);
    item.querySelector('#only-child')!.remove();
    await waitUntil(() => item.shadowRoot!.querySelector('[part="toggle"]') === null,
      'disclosure unmounts when last child is removed');
    await item.updateComplete;
    expect(item.shadowRoot!.activeElement === part(item, 'base')).to.equal(true);
  });

  it('aligns meta aria-describedby with the server shadow root during hydrating first render', async () => {
    const declarative = (shadow: string): string =>
      `<template shadowrootmode="open"><!--lit-part AEmR7W+R0Ak=-->${shadow}<!--/lit-part--></template>`;
    const holder = await fixture<HTMLDivElement & { setHTMLUnsafe(value: string): void }>(html`<div></div>`);
    let withId!: LyraAppRailItem;
    let withoutId!: LyraAppRailItem;
    const warnings = await captureKeyedWarnings(
      { captures: (key) => key.startsWith('lyra-hydration:mismatch:') },
      async () => {
        holder.setHTMLUnsafe(
          `<lr-app-rail-item stacked>${declarative('<span part="meta" id="meta-description"></span>')}` +
          'With ID<span slot="meta">3</span></lr-app-rail-item>' +
          `<lr-app-rail-item stacked>${declarative('<span part="meta"></span>')}` +
          'Without ID<span slot="meta">5</span></lr-app-rail-item>',
        );
        [withId, withoutId] = [...holder.querySelectorAll<LyraAppRailItem>('lr-app-rail-item')] as [LyraAppRailItem, LyraAppRailItem];
        await waitUntil(() =>
          part(withId, 'base')?.getAttribute('aria-describedby') === 'meta-description' &&
          part(withoutId, 'base')?.getAttribute('aria-describedby') === 'meta-description',
          'both items settle with meta-description after hydration',
        );
      },
    );
    expect(warnings.map(({ key }) => key)).to.deep.equal(['lyra-hydration:mismatch:lr-app-rail-item']);
    expect(part(withId, 'meta').getAttribute('id')).to.equal('meta-description');
    expect(part(withoutId, 'meta').getAttribute('id')).to.equal('meta-description');
  });
});
