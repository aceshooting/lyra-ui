import { fixture, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-app-rail-item.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';

async function enterForcedColors(): Promise<boolean> {
  try {
    await setForcedColors('active');
  } catch {
    return false;
  }
  if (matchMedia('(forced-colors: active)').matches) return true;
  await setForcedColors('none');
  return false;
}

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

  it('keeps the disclosure hover fill of a disabled highlight="row" item', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item
      disabled highlight="row"
      style="--lr-app-rail-item-hover-bg: rgb(0, 128, 0); --lr-transition-interactive: none"
    >A<lr-app-rail-item slot="children">B</lr-app-rail-item></lr-app-rail-item>`);
    const toggle = part(item, 'toggle');
    try {
      await hoverUntilMatched(toggle, 'the disclosure never matched :hover');
      await waitUntil(() => getComputedStyle(toggle).backgroundColor === 'rgb(0, 128, 0)', 'the disclosure keeps its hover fill');
    } finally {
      await resetMouse();
    }
  });
});
