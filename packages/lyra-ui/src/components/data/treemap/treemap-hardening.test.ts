import { expect, fixture, html } from '@open-wc/testing';
import type { LyraTreemap, LyraTreemapNode } from './treemap.class.js';
import '../../lr-treemap.js';

const NODES: readonly LyraTreemapNode[] = [
  { id: 'compute', label: 'Compute', value: 60 },
  { id: 'storage', label: 'Storage', value: 30 },
];

function tiles(el: LyraTreemap): SVGGElement[] {
  return [...el.shadowRoot!.querySelectorAll<SVGGElement>('[part~="tile"][role="button"]')];
}

describe('<lr-treemap> hardening', () => {
  it('ignores activation from a disconnected chart and resumes after reconnect', async () => {
    const el = await fixture<LyraTreemap>(html`<lr-treemap label="Spend" style="inline-size: 480px" .nodes=${NODES}></lr-treemap>`);
    const activated: string[] = [];
    el.addEventListener('lr-datum-activate', (event) => activated.push((event as CustomEvent<{ id: string }>).detail.id));
    const parent = el.parentNode!;
    const [first] = tiles(el);
    el.remove();
    first!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    first!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    expect(activated).to.deep.equal([]);
    parent.appendChild(el);
    await el.updateComplete;
    tiles(el)[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(activated).to.deep.equal(['compute']);
  });

  it('keeps an opened data table open across a reconnect and drops its choice when the toggle changes', async () => {
    const el = await fixture<LyraTreemap>(html`<lr-treemap label="Spend" data-table-toggle style="inline-size: 480px" .nodes=${NODES}></lr-treemap>`);
    const shown = () => el.shadowRoot!.querySelector('[part="data-table"]')?.classList.contains('sr-only') === false;
    const initial = shown();
    el.shadowRoot!.querySelector<HTMLButtonElement>('button[aria-controls]')!.click();
    await el.updateComplete;
    expect(shown()).to.equal(!initial);
    const parent = el.parentNode!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    expect(shown(), 'after a reconnect').to.equal(!initial);
    el.dataTableToggle = false;
    await el.updateComplete;
    el.dataTableToggle = true;
    await el.updateComplete;
    expect(shown(), 'after the toggle changed').to.equal(initial);
  });

  it('names blank or whitespace-only labelled nodes by their id', async () => {
    const nodes = [
      { id: 'compute', label: '   ', value: 60 },
      { id: 'storage', label: '', value: 30 },
    ] as LyraTreemapNode[];
    const el = await fixture<LyraTreemap>(html`<lr-treemap label="Spend" with-data-table style="inline-size: 480px; block-size: 320px"
      .nodes=${nodes}></lr-treemap>`);
    const labels = tiles(el).map(tile => tile.getAttribute('aria-label') ?? '');
    expect(labels.some(label => label.includes('compute'))).to.equal(true);
    expect(labels.some(label => label.includes('storage'))).to.equal(true);
    const legend = [...el.shadowRoot!.querySelectorAll('[part="legend-label"]')].map(node => node.textContent?.trim());
    expect(legend).to.deep.equal(['compute', 'storage']);
    const rowHeaders = [...el.shadowRoot!.querySelectorAll('#chart-data th[scope="row"]')].map(node => node.textContent?.trim());
    expect(rowHeaders).to.deep.equal(['compute', 'storage']);
    const visible = [...el.shadowRoot!.querySelectorAll('[part="tile-label"]')].map(node => node.textContent?.trim());
    expect(visible).to.include.members(['compute', 'storage']);
    let activated = '';
    el.addEventListener('lr-datum-activate', (event) => { activated = (event as CustomEvent<{ label: string }>).detail.label; });
    tiles(el)[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(activated).to.equal('compute');
    await expect(el).shadowDom.to.be.accessible();
  });
});
