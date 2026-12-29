import { expect, fixture, html } from '@open-wc/testing';
import { svg } from 'lit';
import '../components/lr-chord.js';
import '../components/lr-choropleth.js';
import '../components/lr-sankey.js';
import '../components/lr-treemap.js';
import { LyraElement } from './lyra-element.js';
import { defineElement, tag } from './prefix.js';
import { SvgChartInteraction } from './svg-chart.js';

class StubSvgChart extends LyraElement {
  readonly interaction = new SvgChartInteraction(this, {
    measure: { width: 200, height: 100 },
  });
  updateRequests = 0;
  readonly activations: number[] = [];

  override requestUpdate(name?: PropertyKey, oldValue?: unknown): void {
    this.updateRequests += 1;
    super.requestUpdate(name, oldValue);
  }

  override render() {
    return this.interaction.render({
      name: 'Sample chart',
      description: 'Sample description',
      viewBox: '0 0 200 100',
      marks: [
        { id: 'a', part: 'mark', label: 'Alpha', shape: svg`<rect x="0" y="0" width="50" height="50"></rect>` },
        { id: 'b', part: 'mark', label: 'Beta', shape: svg`<rect x="60" y="0" width="50" height="50"></rect>` },
      ],
      legendLabel: 'Legend',
      tableLabel: 'Data',
      headers: ['Item', 'Value'],
      rows: [['Alpha', '1'], ['Beta', '2']],
      withDataTable: false,
      dataTableToggle: false,
      rtl: false,
      activate: index => { this.activations.push(index); },
    });
  }
}
defineElement('svg-chart-interaction-test-stub', StubSvgChart);

describe('SvgChartInteraction disconnect guards', () => {
  it('clears active detail on disconnect without scheduling a detached update, and ignores detached hostUpdated()', async () => {
    const parent = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement(tag('svg-chart-interaction-test-stub')) as StubSvgChart;
    parent.append(el);
    await el.updateComplete;

    const firstMark = el.shadowRoot!.querySelector<SVGGElement>('g[data-index="0"]')!;
    firstMark.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    await el.updateComplete;
    expect(el.interaction.detailId).to.equal('a');
    expect(el.shadowRoot!.querySelector('[part="tooltip"]') !== null).to.equal(true);

    const requestsBeforeDisconnect = el.updateRequests;
    el.remove();
    expect(el.interaction.detailId).to.equal(undefined);
    expect(el.updateRequests).to.equal(requestsBeforeDisconnect);

    // A detached hostUpdated() must not re-observe the detached plot or schedule work.
    const internals = el.interaction as unknown as {
      observedPlot?: Element;
      overlay?: unknown;
      plotObserver: { active: boolean };
    };
    el.interaction.hostUpdated();
    expect(internals.observedPlot === undefined).to.equal(true);
    expect(internals.plotObserver.active).to.equal(false);
    expect(internals.overlay).to.equal(undefined);

    // Reconnecting clears the stale pre-disconnect tooltip and restores observation cleanly.
    parent.append(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="tooltip"]') === null).to.equal(true);
    expect(internals.observedPlot !== undefined).to.equal(true);
  });

  it('releases its render options and marks on disconnect and renders them again on reconnect', async () => {
    const parent = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement(tag('svg-chart-interaction-test-stub')) as StubSvgChart;
    parent.append(el);
    await el.updateComplete;
    const internals = el.interaction as unknown as { options?: unknown; projection?: unknown; indexedMarks?: unknown; marksById: ReadonlyMap<string, unknown> };
    const held = () => [internals.options, internals.projection, internals.indexedMarks].filter(value => value !== undefined).length + internals.marksById.size;
    expect(held()).to.be.greaterThan(0);
    el.remove();
    expect(held()).to.equal(0);
    parent.append(el);
    await el.updateComplete;
    el.shadowRoot!.querySelector<SVGGElement>('g[data-index="1"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(el.activations).to.deep.equal([1]);
  });

  it('ignores touch pointerenter and guards pointerleave to the currently hovered mark', async () => {
    const parent = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement(tag('svg-chart-interaction-test-stub')) as StubSvgChart;
    parent.append(el);
    await el.updateComplete;

    const firstMark = el.shadowRoot!.querySelector<SVGGElement>('g[data-index="0"]')!;
    const secondMark = el.shadowRoot!.querySelector<SVGGElement>('g[data-index="1"]')!;
    const baselineRequests = el.updateRequests;

    // Touch entry must not open hover details or schedule an update.
    firstMark.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true, pointerType: 'touch' }));
    await el.updateComplete;
    expect(el.interaction.detailId).to.equal(undefined);
    expect(el.shadowRoot!.querySelector('[part="tooltip"]') === null).to.equal(true);
    expect(el.updateRequests).to.equal(baselineRequests);

    // Leaving an unhovered mark must not schedule an update.
    firstMark.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true, pointerType: 'mouse' }));
    expect(el.updateRequests).to.equal(baselineRequests);

    // Mouse entry sets hoverId; repeating pointerenter on the same mark does not re-request update.
    firstMark.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true, pointerType: 'mouse' }));
    await el.updateComplete;
    expect(el.interaction.detailId).to.equal('a');
    const afterFirstEnter = el.updateRequests;
    firstMark.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true, pointerType: 'mouse' }));
    expect(el.updateRequests).to.equal(afterFirstEnter);

    // Moving to a second mark then receiving a stale leave from the first preserves the second mark.
    secondMark.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true, pointerType: 'mouse' }));
    await el.updateComplete;
    expect(el.interaction.detailId).to.equal('b');
    const afterSecondEnter = el.updateRequests;
    firstMark.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true, pointerType: 'mouse' }));
    expect(el.interaction.detailId).to.equal('b');
    expect(el.updateRequests).to.equal(afterSecondEnter);

    // Leaving the active hovered mark clears hoverId.
    secondMark.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true, pointerType: 'mouse' }));
    await el.updateComplete;
    expect(el.interaction.detailId).to.equal(undefined);
    expect(el.shadowRoot!.querySelector('[part="tooltip"]') === null).to.equal(true);
  });
});

for (const [name, inputs] of [
  ['lr-chord', ['entities', 'matrix']], ['lr-choropleth', []], ['lr-sankey', ['nodes', 'links']], ['lr-treemap', ['nodes']],
] as const) {
  it(`${name} renders while its data and table options are still undefined`, async () => {
    const stage = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement(name) as LyraElement;
    for (const input of [...inputs, 'withDataTable', 'dataTableToggle']) Reflect.set(el, input, undefined);
    stage.append(el);
    await el.updateComplete;
    expect(el.shadowRoot!.childElementCount).to.be.greaterThan(0);
  });
}
