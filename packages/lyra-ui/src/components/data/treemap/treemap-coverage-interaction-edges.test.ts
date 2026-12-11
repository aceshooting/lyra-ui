import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import type { LyraTreemap, LyraTreemapNode } from './treemap.class.js';
import '../../lr-treemap.js';

const NODES: readonly LyraTreemapNode[] = [
  { id: 'batch', label: 'Batch processing', value: 60 },
  { id: 'web', label: 'Web servers', value: 30 },
  { id: 'storage', label: 'Storage', value: 10 },
];

function tile(el: LyraTreemap, name: string): SVGGElement {
  const match = [...el.shadowRoot!.querySelectorAll<SVGGElement>('[part~="tile"][role="button"]')]
    .find((mark) => mark.getAttribute('aria-label')?.includes(name));
  if (!match) throw new Error(`Expected a tile for ${name}`);
  return match;
}

const focusName = (el: LyraTreemap) => el.shadowRoot!.activeElement?.getAttribute('aria-label') ?? '';
const tooltipText = (el: LyraTreemap) => el.shadowRoot!.querySelector('[part~="tooltip"]')?.textContent?.trim() ?? '';

describe('lr-treemap interaction edges', () => {
  it('leaves modified and already-handled arrow keys to the page', async () => {
    const el = await fixture<LyraTreemap>(html`<lr-treemap .nodes=${NODES}></lr-treemap>`);
    const seen: string[] = [];
    const record = (event: KeyboardEvent) => seen.push(`${event.key}:${event.defaultPrevented}`);
    el.addEventListener('keydown', record);
    const claim = (event: KeyboardEvent) => event.preventDefault();
    try {
      await focusByKeyboard(tile(el, 'Batch processing'));
      await sendKeys({ press: 'Control+ArrowRight' });
      expect(focusName(el)).to.include('Batch processing');

      window.addEventListener('keydown', claim, { capture: true });
      await sendKeys({ press: 'ArrowRight' });
      window.removeEventListener('keydown', claim, { capture: true });
      expect(focusName(el)).to.include('Batch processing');

      await sendKeys({ press: 'ArrowRight' });
      expect(focusName(el)).to.not.include('Batch processing');
      expect(seen).to.deep.equal(['Control:false', 'ArrowRight:false', 'ArrowRight:true', 'ArrowRight:true']);
    } finally {
      window.removeEventListener('keydown', claim, { capture: true });
      el.removeEventListener('keydown', record);
    }
  });

  it('drops the hover detail when the hovered tile leaves the data', async () => {
    const el = await fixture<LyraTreemap>(html`<lr-treemap .nodes=${NODES}></lr-treemap>`);
    try {
      await hoverUntilMatched(tile(el, 'Batch processing'), 'The batch tile did not receive hover');
      await waitUntil(() => tooltipText(el).includes('Batch processing'), 'The hovered tile had no tooltip');
      el.nodes = NODES.slice(1);
      await el.updateComplete;
      expect(tooltipText(el)).to.not.include('Batch processing');
      expect(() => tile(el, 'Batch processing')).to.throw('Expected a tile for Batch processing');
    } finally {
      await resetMouse();
    }
  });

  it('keeps the last measured layout while the chart is hidden', async () => {
    const el = await fixture<LyraTreemap>(html`<lr-treemap style="inline-size: 320px" .nodes=${NODES}></lr-treemap>`);
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('svg[part~="plot"]')!;
    await waitUntil(() => Math.abs(svg.viewBox.baseVal.width - 320) < 1, 'The plot was never measured');
    const measured = svg.getAttribute('viewBox');

    el.hidden = true;
    await twoFrames();
    await el.updateComplete;
    expect(svg.getAttribute('viewBox')).to.equal(measured);
    expect(tile(el, 'Storage').getAttribute('aria-label')).to.include('Storage');

    el.hidden = false;
    await twoFrames();
    await el.updateComplete;
    expect(svg.getAttribute('viewBox')).to.equal(measured);
  });
});
