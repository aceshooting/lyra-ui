import { expect, fixture, html } from '@open-wc/testing';
import { svg } from 'lit';
import { LyraElement } from './lyra-element.js';
import { defineElement, tag } from './prefix.js';
import { SvgChartInteraction } from './svg-chart.js';

class StubSvgChart extends LyraElement {
  readonly interaction = new SvgChartInteraction(this, {
    measure: { width: 200, height: 100 },
  });
  updateRequests = 0;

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
      activate: () => {},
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
    expect(internals.observedPlot).to.equal(undefined);
    expect(internals.plotObserver.active).to.equal(false);
    expect(internals.overlay).to.equal(undefined);

    // Reconnecting clears the stale pre-disconnect tooltip and restores observation cleanly.
    parent.append(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="tooltip"]')).to.equal(null);
    expect(internals.observedPlot !== undefined).to.equal(true);
  });
});
