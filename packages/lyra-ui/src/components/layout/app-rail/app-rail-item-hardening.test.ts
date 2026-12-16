import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-app-rail-item.js';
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
