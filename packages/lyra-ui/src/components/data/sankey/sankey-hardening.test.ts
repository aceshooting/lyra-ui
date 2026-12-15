import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraSankey, LyraSankeyLink, LyraSankeyNode } from './sankey.class.js';
import '../../lr-sankey.js';

const NODES: readonly LyraSankeyNode[] = [
  { id: 'direct', label: 'Direct visits' },
  { id: 'referral', label: 'Referrals' },
  { id: 'trial', label: 'Trial' },
  { id: 'paid', label: 'Paid' },
];
const LINKS: readonly LyraSankeyLink[] = [
  { id: 'direct-trial', source: 'direct', target: 'trial', value: 60, label: 'Direct trials' },
  { id: 'referral-trial', source: 'referral', target: 'trial', value: 40, label: 'Referred trials' },
  { id: 'trial-paid', source: 'trial', target: 'paid', value: 100, label: 'Converted trials' },
];

const twoFrames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
const tableText = (el: LyraSankey) => el.shadowRoot!.querySelector('tbody')?.textContent ?? '';

it('recomputes the projection when a keyless requestUpdate joins a pending interaction update', async () => {
  let unit = 'credits';
  const formatter = (value: number) => `${value} ${unit}`;
  const el = await fixture<LyraSankey>(html`<lr-sankey data-table-toggle
    .nodes=${NODES} .links=${LINKS} .valueFormatter=${formatter}></lr-sankey>`);
  await twoFrames();
  // The disclosure toggle queues a controller-only update; a caller refresh joins it in the same task.
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-toggle"]')!.click();
  unit = 'points';
  el.requestUpdate();
  await el.updateComplete;
  expect(tableText(el)).to.include('points');

  // An activation listener refreshing in-place state coalesces with the click's own detail update.
  el.addEventListener('lr-datum-activate', () => { unit = 'votes'; el.requestUpdate(); }, { once: true });
  el.shadowRoot!.querySelector<SVGGElement>('[part~="node"][role="button"]')!
    .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(tableText(el)).to.include('votes');
});

it('sizes node and link label boxes to the rendered line under an enlarged root font size', async () => {
  const boxHeights = (el: LyraSankey) => [...el.shadowRoot!.querySelectorAll('foreignObject')]
    .map(box => (box as SVGForeignObjectElement).height.baseVal.value);
  const standard = await fixture<LyraSankey>(html`<lr-sankey style="inline-size: 960px" .nodes=${NODES} .links=${LINKS}></lr-sankey>`);
  await waitUntil(() => boxHeights(standard).length > 0);
  expect(new Set(boxHeights(standard))).to.deep.equal(new Set([18]));
  const root = document.documentElement;
  const previous = root.style.fontSize;
  root.style.fontSize = '32px';
  try {
    const el = await fixture<LyraSankey>(html`<lr-sankey style="inline-size: 960px" .nodes=${NODES} .links=${LINKS}></lr-sankey>`);
    const labels = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="node-label"], [part~="link-label"]')];
    const clipped = () => labels()
      .filter(label => label.offsetHeight > (label.parentNode as SVGForeignObjectElement).height.baseVal.value + 0.5).length;
    await waitUntil(() => labels().length > 0 && clipped() === 0, 'plot labels stay clipped by their boxes');
    expect(Math.min(...boxHeights(el))).to.be.above(18);
  } finally {
    root.style.fontSize = previous;
  }
});
