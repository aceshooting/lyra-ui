import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { nextFrame } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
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

const formatValue = (value: number) => `${value} people`;

function marks(el: LyraSankey, part: 'node' | 'link'): SVGGElement[] {
  return [...el.shadowRoot!.querySelectorAll<SVGGElement>(`[part~="${part}"][role="button"]`)];
}

function mark(el: LyraSankey, part: 'node' | 'link', name: string): SVGGElement {
  const match = marks(el, part).find((item) => item.getAttribute('aria-label')?.includes(name));
  if (!match) throw new Error(`Expected a ${part} for ${name}`);
  return match;
}

function focusName(el: LyraSankey): string | null | undefined {
  return el.shadowRoot!.activeElement?.getAttribute('aria-label');
}

function partText(el: LyraSankey, part: string): string {
  return el.shadowRoot!.querySelector(`[part~="${part}"]`)?.textContent?.trim() ?? '';
}

describe('<lr-sankey>', () => {
  it('renders a named flow with interactive nodes and links and an accessible data table', async () => {
    const el = await fixture<LyraSankey>(html`
      <lr-sankey
        label="Trial conversions"
        description="Direct and referred visitors flow through trial to paid accounts"
        .nodes=${NODES}
        .links=${LINKS}
        .valueFormatter=${formatValue}
      ></lr-sankey>
    `);
    const svg = el.shadowRoot!.querySelector('svg[role="group"]')!;
    expect(svg.getAttribute('aria-label')).to.equal('Trial conversions');
    expect(el.shadowRoot!.getElementById(svg.getAttribute('aria-describedby') ?? '')?.textContent?.trim())
      .to.equal('Direct and referred visitors flow through trial to paid accounts');
    expect(marks(el, 'node').length).to.equal(4);
    expect(marks(el, 'link').length).to.equal(3);
    expect(svg.querySelectorAll('[tabindex="0"]').length).to.equal(1);
    expect(partText(el, 'legend')).to.include('Direct visits').and.include('Referrals');
    expect(partText(el, 'legend')).not.to.include('Paid');
    expect(mark(el, 'node', 'Trial').getAttribute('aria-label')).to.include('100 people');
    expect(mark(el, 'link', 'Direct trials').getAttribute('aria-label')).to.include('60 people');
    expect(el.shadowRoot!.querySelector('[part~="data-table-toggle"]') === null).to.equal(true);
    const rows = [...el.shadowRoot!.querySelectorAll('#chart-data tbody tr')];
    expect(rows.length).to.equal(3);
    expect(rows.map((row) => row.textContent?.replace(/\s+/g, ' ').trim()).join(' '))
      .to.include('Direct visits').and.include('Trial').and.include('60 people');
    await expect(el).to.be.accessible();

    el.setAttribute('aria-label', 'Quarterly conversions');
    await el.updateComplete;
    expect(svg.getAttribute('aria-label')).to.equal('Quarterly conversions');
  });

  it('discloses the formatted link table on keyboard activation', async () => {
    const el = await fixture<LyraSankey>(html`
      <lr-sankey data-table-toggle .nodes=${NODES} .links=${LINKS} .valueFormatter=${formatValue}></lr-sankey>
    `);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="data-table-toggle"]')!;
    const table = el.shadowRoot!.querySelector('table')!;
    expect(button.getAttribute('aria-controls')).to.equal('chart-data chart-data-totals');
    expect(button.getAttribute('aria-expanded')).to.equal('false');

    await focusByKeyboard(button);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(button.getAttribute('aria-expanded')).to.equal('true');
    expect(table.getBoundingClientRect().height).to.be.greaterThan(1);
    expect(table.tBodies[0]?.textContent).to.include('100 people');
    await expect(el).to.be.accessible();

    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(button.getAttribute('aria-expanded')).to.equal('false');
  });

  it('emits distinct node and link activation details', async () => {
    const el = await fixture<LyraSankey>(html`<lr-sankey .nodes=${NODES} .links=${LINKS}></lr-sankey>`);
    const activated: { detail: unknown; bubbles: boolean; composed: boolean }[] = [];
    el.addEventListener('lr-datum-activate', (event) => {
      const { detail, bubbles, composed } = event as CustomEvent<unknown>;
      activated.push({ detail, bubbles, composed });
    });
    await focusByKeyboard(mark(el, 'node', 'Trial'));
    await sendKeys({ press: 'Enter' });
    await focusByKeyboard(mark(el, 'link', 'Direct trials'));
    await sendKeys({ press: 'Enter' });

    expect(activated).to.deep.equal([
      { detail: { kind: 'node', id: 'trial', label: 'Trial', value: 100 }, bubbles: true, composed: true },
      {
        detail: { kind: 'link', id: 'direct-trial', label: 'Direct trials', value: 60, source: 'direct', target: 'trial' },
        bubbles: true,
        composed: true,
      },
    ]);
  });

  it('moves through stage nodes and into the link sequence with the arrow keys', async () => {
    const el = await fixture<LyraSankey>(html`<lr-sankey .nodes=${NODES} .links=${LINKS}></lr-sankey>`);
    await focusByKeyboard(mark(el, 'node', 'Paid'));
    await sendKeys({ press: 'ArrowRight' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('link');

    await sendKeys({ press: 'ArrowLeft' });
    expect(focusName(el)).to.include('Paid');
    await sendKeys({ press: 'End' });
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('link');
    await sendKeys({ press: 'Home' });
    expect(el.shadowRoot!.activeElement === marks(el, 'node')[0]).to.equal(true);
  });

  it('opens formatted link details on keyboard focus and dismisses them with Escape', async () => {
    const el = await fixture<LyraSankey>(html`
      <lr-sankey .nodes=${NODES} .links=${LINKS} .valueFormatter=${formatValue}></lr-sankey>
    `);
    await focusByKeyboard(mark(el, 'link', 'Direct trials'));
    await waitUntil(() => partText(el, 'tooltip').includes('60 people'));
    expect(partText(el, 'tooltip')).to.include('Direct trials');
    await expect(el).to.be.accessible();

    await sendKeys({ press: 'Escape' });
    await waitUntil(() => partText(el, 'tooltip') === '');
    expect(focusName(el)).to.include('Direct trials');
  });

  it('reveals a node tooltip on hover and dismisses it on pointer exit', async () => {
    const el = await fixture<LyraSankey>(html`
      <lr-sankey .nodes=${NODES} .links=${LINKS} .valueFormatter=${formatValue}></lr-sankey>
    `);
    try {
      const bar = mark(el, 'node', 'Direct visits').querySelector('rect')!;
      await hoverUntilMatched(bar, 'The direct visits node did not receive hover');
      await waitUntil(() => partText(el, 'tooltip').includes('60 people'));
      expect(partText(el, 'tooltip')).to.include('Direct visits');
    } finally {
      await resetMouse();
    }
    await waitUntil(() => partText(el, 'tooltip') === '');
  });

  it('fits a 320px RTL panel and reverses the logical stage positions', async () => {
    const el = await fixture<LyraSankey>(html`
      <lr-sankey dir="rtl" style="inline-size: 320px"
        .nodes=${[{ ...NODES[0]!, label: 'Direct campaign visits from regional landing pages' }, ...NODES.slice(1)]}
        .links=${LINKS}
      ></lr-sankey>
    `);
    expect(el.clientWidth).to.equal(320);
    expect(el.scrollWidth).to.be.at.most(321);
    const direct = mark(el, 'node', 'Direct campaign visits');
    const paid = mark(el, 'node', 'Paid');
    const stagePosition = (node: SVGGElement) => node.querySelector('rect')!.getBoundingClientRect().left;
    expect(stagePosition(direct)).to.be.greaterThan(stagePosition(paid));
    const nodes = marks(el, 'node');
    await focusByKeyboard(nodes[0]!);
    await sendKeys({ press: 'ArrowLeft' });
    expect(el.shadowRoot!.activeElement === nodes[1]).to.equal(true);
  });

  it('ignores invalid links and replaces a cyclic graph with a status naming its nodes', async () => {
    const el = await fixture<LyraSankey>(html`
      <lr-sankey
        .nodes=${NODES}
        .links=${[
          ...LINKS,
          { source: 'direct', target: 'missing', value: 30 },
          { source: 'direct', target: 'paid', value: Infinity },
          { source: 'referral', target: 'trial', value: 0 },
        ]}
      ></lr-sankey>
    `);

    expect(marks(el, 'link').length).to.equal(3);
    el.links = [...LINKS, { source: 'paid', target: 'direct', value: 1 }];
    await el.updateComplete;
    expect(marks(el, 'link').length).to.equal(0);
    expect(partText(el, 'error'))
      .to.equal('The links form a cycle through Direct visits, Trial, and Paid, so the flows cannot be drawn.');

    expectLocaleFallback('de', [
      'chart', 'chartData', 'chartLegend', 'chartTableName', 'chartTableSource', 'chartTableTarget',
      'chartTableValue', 'chartTotal', 'chartTotalsCaption', 'chartInputLimit',
    ]);
    el.lang = 'de';
    el.strings = { sankeyCycle: 'Kreislauf: {nodes}' };
    await el.updateComplete;
    const list = new Intl.ListFormat('de', { type: 'conjunction' }).format(['Direct visits', 'Trial', 'Paid']);
    expect(partText(el, 'error')).to.equal(`Kreislauf: ${list}`);

    el.lang = '';
    el.links = LINKS;
    await el.updateComplete;
    expect(partText(el, 'error')).to.equal('');
    expect(marks(el, 'link').length).to.equal(3);
  });

  it('leaves an initial cycle silent and announces a later one', async () => {
    const cyclic = [...LINKS, { source: 'paid', target: 'direct', value: 1 }];
    const message = 'Cycle detected';
    const el = await fixture<LyraSankey>(html`
      <lr-sankey .nodes=${NODES} .links=${cyclic} .strings=${{ sankeyCycle: message }}></lr-sankey>
    `);
    const errors = () => sinkTexts('assertive').filter((entry) => entry === message);
    expect(partText(el, 'error')).to.equal(message);
    expect(errors()).to.deep.equal([]);
    el.links = LINKS;
    await el.updateComplete;
    el.links = cyclic;
    await el.updateComplete;
    await waitUntil(() => errors().length === 1, 'The cycle was not announced');
  });

  it('falls back to locale formatting when the value formatter throws and coerces its result', async () => {
    const formatter = (value: number) => {
      if (value === 40) throw new Error('formatter failed');
      return value as unknown as string;
    };
    const el = await fixture<LyraSankey>(html`
      <lr-sankey .nodes=${NODES} .links=${LINKS} .valueFormatter=${formatter}></lr-sankey>
    `);
    expect(mark(el, 'link', 'Referred trials').getAttribute('aria-label')).to.equal('Referred trials, edge from Referrals to Trial: 40');
    const values = [...el.shadowRoot!.querySelectorAll('#chart-data tbody td:last-child')].map((cell) => cell.textContent);
    expect(values).to.deep.equal(['60', '40', '100']);
  });

  it('lays out in CSS pixels so labels keep the token size and the height stays bounded', async () => {
    const el = await fixture<LyraSankey>(html`
      <lr-sankey style="inline-size: 960px" .nodes=${NODES} .links=${LINKS}></lr-sankey>
    `);
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('svg[part~="plot"]')!;
    await waitUntil(() => Math.abs(svg.viewBox.baseVal.width - svg.clientWidth) < 1 &&
      Math.abs(svg.viewBox.baseVal.height - svg.clientHeight) < 1, 'The viewBox did not follow the plot size');
    expect(svg.clientWidth).to.equal(960);
    expect(svg.clientHeight).to.be.within(150, 480);
    expect(svg.getScreenCTM()!.a).to.be.closeTo(1, 0.01);
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part~="node-label"]')!;
    expect(label.clientWidth).to.be.above(96);
    el.style.setProperty('--lr-sankey-label-max-size', '64px');
    expect(label.clientWidth).to.equal(64);
  });

  it('lists every node total, including isolated nodes, beside the flow table', async () => {
    const el = await fixture<LyraSankey>(html`
      <lr-sankey label="Trial conversions" .nodes=${[...NODES, { id: 'dormant', label: 'Dormant' }]} .links=${LINKS}
        .valueFormatter=${formatValue}></lr-sankey>
    `);
    const texts = (cells: Iterable<Element>) => [...cells].map((cell) => cell.textContent?.trim() ?? '');
    const flows = el.shadowRoot!.getElementById('chart-data')!;
    expect(texts(flows.querySelectorAll('thead th'))).to.deep.equal(['Source', 'Target', 'Name', 'Value']);
    const totals = el.shadowRoot!.getElementById('chart-data-totals')!;
    expect(totals.querySelector('caption')?.textContent?.trim()).to.equal('Totals for Trial conversions');
    expect(texts(totals.querySelectorAll('thead th'))).to.deep.equal(['Name', 'Total']);
    expect([...totals.querySelectorAll('tbody tr')].map((row) => texts(row.children).join('|')).sort()).to.deep.equal([
      'Direct visits|60 people', 'Dormant|0 people', 'Paid|100 people', 'Referrals|40 people', 'Trial|100 people',
    ]);
  });

  it('reserves outer space for end labels in a densely staged flow', async () => {
    const nodes = Array.from({ length: 24 }, (_, i) => ({ id: String(i), label: `Stage ${i + 1}` }));
    const links = nodes.slice(1).map((node, i) => ({ source: nodes[i]!.id, target: node.id, value: 1 }));
    const el = await fixture<LyraSankey>(html`<lr-sankey style="inline-size:630px" .nodes=${nodes} .links=${links}></lr-sankey>`);
    for (const index of [0, nodes.length - 1]) {
      const node = marks(el, 'node')[index]!;
      const box = node.querySelector('[part="node-label"]')!.getBoundingClientRect();
      const bar = node.querySelector('rect')!.getBoundingClientRect();
      expect(index === 0 ? box.right <= bar.left : box.left >= bar.right).to.equal(true);
    }
  });

  it('keeps first- and last-stage labels against the bars they describe in RTL', async () => {
    const el = await fixture<LyraSankey>(html`
      <lr-sankey dir="rtl" style="inline-size: 480px"
        .nodes=${[{ id: 'in', label: 'In' }, { id: 'mid', label: 'Mid' }, { id: 'out', label: 'Out' }]}
        .links=${[{ source: 'in', target: 'mid', value: 5 }, { source: 'mid', target: 'out', value: 5 }]}
      ></lr-sankey>
    `);
    const gaps = ['In', 'Out'].map((name) => {
      const node = mark(el, 'node', name);
      const bar = node.querySelector('rect')!.getBoundingClientRect();
      const label = node.querySelector('[part="node-label"]')!;
      const box = label.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(label);
      const text = range.getBoundingClientRect();
      const gap = box.left >= bar.right ? text.left - bar.right : bar.left - text.right;
      return { name, hugs: gap >= 0 && gap <= (box.width - text.width) / 2 };
    });
    expect(gaps).to.deep.equal([{ name: 'In', hugs: true }, { name: 'Out', hugs: true }]);
  });

  it('takes a detached snapshot of caller records and restores a tab stop when a link disappears', async () => {
    const source = { id: 'source', label: 'Intake' };
    const nodes = [source, { id: 'target', label: 'Review' }];
    const link = { source: 'source', target: 'target', value: 15 };
    const el = await fixture<LyraSankey>(html`
      <lr-sankey .nodes=${nodes} .links=${[link]} .valueFormatter=${formatValue}></lr-sankey>
    `);
    await focusByKeyboard(marks(el, 'link')[0]!);
    source.label = 'Changed source';
    link.value = 85;
    el.description = 'An intake moves into review';
    await el.updateComplete;
    expect(mark(el, 'node', 'Intake').getAttribute('aria-label')).to.include('15 people');
    expect(focusName(el)).to.include('15 people');

    el.links = [{ source: 'source', target: 'target', value: 12, id: 'replacement' }];
    await el.updateComplete;
    expect(marks(el, 'link').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('g[tabindex="0"]').length).to.equal(1);
    expect(marks(el, 'link')[0]?.getAttribute('aria-label')).to.include('12 people');
    expect(partText(el, 'tooltip')).not.to.include('15 people');
  });

  it('shows a localized notice when the input node count exceeds its limit', async () => {
    const nodes = [...NODES, ...Array<LyraSankeyNode>(1000).fill(NODES[0]!)];
    const el = await fixture<LyraSankey>(html`
      <lr-sankey .nodes=${nodes} .links=${LINKS}
        .strings=${{ chartInputLimit: 'Only part of this graph is shown' }}
      ></lr-sankey>
    `);
    expect(marks(el, 'node').length).to.equal(4);
    expect(marks(el, 'link').length).to.equal(3);
    expect(partText(el, 'limit')).to.equal('Only part of this graph is shown');

    el.nodes = NODES;
    el.links = LINKS;
    await el.updateComplete;
    expect(partText(el, 'limit')).to.equal('');
    el.links = [...LINKS, { ...LINKS[0]!, value: 5 }];
    await el.updateComplete;
    expect(marks(el, 'link').length).to.equal(3);
    expect(partText(el, 'limit')).to.equal('Only part of this graph is shown');
  });

  it('uses localized loading and empty states as the graph updates', async () => {
    const el = await fixture<LyraSankey>(html`
      <lr-sankey loading .nodes=${NODES} .links=${LINKS}></lr-sankey>
    `);
    expect(partText(el, 'loading')).to.equal('Loading…');
    expect(marks(el, 'node').length).to.equal(0);
    el.loading = false;
    await el.updateComplete;
    expect(marks(el, 'node').length).to.equal(4);
    el.nodes = [];
    el.links = [];
    el.strings = { noData: 'No flows yet' };
    await el.updateComplete;
    expect(partText(el, 'empty')).to.equal('No flows yet');
    expect(marks(el, 'node').length).to.equal(0);
  });
});

it('reuses the chart projection for table disclosure and refreshes on explicit requestUpdate', async () => {
  let calls = 0;
  let unit = 'credits';
  const formatter = (value: number) => { calls++; return `${value} ${unit}`; };
  const el = await fixture<LyraSankey>(html`<lr-sankey data-table-toggle
    .nodes=${NODES} .links=${LINKS} .valueFormatter=${formatter}></lr-sankey>`);
  await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-toggle"]')!;
  expect(calls).to.be.greaterThan(0);
  calls = 0;
  toggle.click();
  await el.updateComplete;
  expect(toggle.getAttribute('aria-expanded')).to.equal('true');
  expect(calls).to.equal(0);

  unit = 'points';
  el.requestUpdate();
  await el.updateComplete;
  expect(calls).to.be.greaterThan(0);
  expect(el.shadowRoot!.querySelector('tbody')?.textContent).to.include('points');
});

it('drops the plot label halo on the forced-colors plate', async () => {
  const el = await fixture<LyraSankey>(html`<lr-sankey style="inline-size: 960px" .nodes=${NODES} .links=${LINKS}></lr-sankey>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part~="node-label"]') !== null);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part~="node-label"]')!;
    expect(getComputedStyle(label).getPropertyValue('-webkit-text-stroke-width')).to.equal('0px');
  } finally {
    await setForcedColors('none');
  }
});

it('reflects without-legend and omits the built-in legend while keeping nodes, links and tables intact', async () => {
  const el = await fixture<LyraSankey>(html`<lr-sankey
    label="Flow"
    .nodes=${[{ id: 'a', label: 'Source' }, { id: 'b', label: 'Sink' }]}
    .links=${[{ source: 'a', target: 'b', value: 10 }]}
  ></lr-sankey>`);
  await el.updateComplete;
  expect(el.withoutLegend).to.equal(false);
  expect(el.hasAttribute('without-legend')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="legend"]') !== null).to.equal(true);

  el.withoutLegend = true;
  await el.updateComplete;
  expect(el.hasAttribute('without-legend')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="legend"]') === null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(2);
  expect(el.shadowRoot!.querySelector('[part="data-table"]') !== null).to.equal(true);

  el.withoutLegend = false;
  await el.updateComplete;
  expect(el.hasAttribute('without-legend')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="legend"]') !== null).to.equal(true);

  el.withDataTable = true;
  el.dataTableToggle = true;
  await el.updateComplete;
  expect(el.hasAttribute('with-data-table')).to.equal(true);
  expect(el.hasAttribute('data-table-toggle')).to.equal(true);
  el.withDataTable = false;
  el.dataTableToggle = false;
  await el.updateComplete;
  expect(el.hasAttribute('with-data-table')).to.equal(false);
  expect(el.hasAttribute('data-table-toggle')).to.equal(false);
});

it('keeps its marks while only the tooltip changes and renews them with every other change', async () => {
  const el = await fixture<LyraSankey>(html`<lr-sankey .nodes=${NODES} .links=${LINKS} .valueFormatter=${formatValue}></lr-sankey>`);
  await nextFrame();
  await el.updateComplete;
  const chart = el['chart'] as unknown as { mark: (...args: unknown[]) => unknown };
  let built = 0;
  const build = chart.mark.bind(chart);
  chart.mark = (...args) => { built += 1; return build(...args); };
  const calls = async () => { await el.updateComplete; const count = built; built = 0; return count; };
  const plot = () => el.shadowRoot!.querySelector('[part="base"]')!.innerHTML.replace(/<!--.*?-->/g, '');
  const total = NODES.length + LINKS.length;

  for (const name of ['Direct trials', 'Referred trials']) {
    mark(el, 'link', name).dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    expect(await calls(), name).to.equal(0);
    expect(partText(el, 'tooltip')).to.include(name);
    const kept = plot();
    el.requestUpdate();
    expect(await calls()).to.equal(total);
    expect(plot()).to.equal(kept);
  }
  await focusByKeyboard(mark(el, 'node', 'Paid'));
  expect(await calls()).to.be.greaterThan(0);
  expect(mark(el, 'node', 'Paid').getAttribute('tabindex')).to.equal('0');
  el.valueFormatter = (value: number) => `${value} visitors`;
  expect(await calls()).to.equal(total);
  expect(mark(el, 'node', 'Paid').getAttribute('aria-label')).to.include('100 visitors');
  el.links = LINKS.slice(0, 2);
  expect(await calls()).to.be.greaterThan(0);
  expect(marks(el, 'link').length).to.equal(2);
});
