import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-button-group.js';
import '../../lr-button.js';

describe('lr-button-group --lr-button-group-justify', () => {
  it('spreads the buttons across a widened host and keeps them packed at the start unset', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="inline-size: 400px">
      <lr-button-group style="display: flex"><lr-button>A</lr-button><lr-button>B</lr-button></lr-button-group>
      <lr-button-group style="display: flex; --lr-button-group-justify: space-between"><lr-button>A</lr-button><lr-button>B</lr-button></lr-button-group>
    </div>`);
    const [plain, spread] = Array.from(wrap.querySelectorAll('lr-button-group'));
    const edges = (group: Element) => {
      const host = group.getBoundingClientRect();
      const buttons = Array.from(group.querySelectorAll('lr-button')).map((b) => b.getBoundingClientRect());
      return { start: buttons[0]!.left - host.left, end: host.right - buttons[1]!.right };
    };
    const spreadEdges = edges(spread!);
    expect(spreadEdges.start).to.be.closeTo(0, 0.5);
    expect(spreadEdges.end).to.be.closeTo(0, 0.5);
    expect(edges(plain!).start).to.be.closeTo(0, 0.5);
    expect(edges(plain!).end).to.be.greaterThan(100);
  });
});
