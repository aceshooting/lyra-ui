import { expect, fixture } from '@open-wc/testing';
import type { LyraTooltip } from './tooltip.class.js';
import '../../lr-tooltip.js';

describe('lr-tooltip full-width-trigger', () => {
  it('stretches the host, the trigger wrapper and the slotted trigger, and stays off by default', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      `<div style="inline-size: 400px"><lr-tooltip content="Full title"><button slot="trigger">Card</button></lr-tooltip><lr-tooltip full-width-trigger content="Full title"><button slot="trigger">Card</button></lr-tooltip></div>`,
    );
    const [plain, full] = [...wrapper.querySelectorAll<LyraTooltip>('lr-tooltip')];
    await Promise.all([plain!.updateComplete, full!.updateComplete]);
    const width = (node: Element) => Math.round(node.getBoundingClientRect().width);
    expect(plain!.fullWidthTrigger).to.equal(false);
    expect(full!.fullWidthTrigger).to.equal(true);
    expect(width(plain!)).to.be.lessThan(400);
    const trigger = full!.shadowRoot!.querySelector('[part="trigger"]')!;
    expect([width(full!), width(trigger), width(full!.querySelector('button')!)]).to.deep.equal([400, 400, 400]);
  });

  it('stretches a trigger in the default slot', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      `<div style="inline-size: 400px"><lr-tooltip full-width-trigger content="Full title"><button>Card</button></lr-tooltip></div>`,
    );
    await wrapper.querySelector<LyraTooltip>('lr-tooltip')!.updateComplete;
    expect(Math.round(wrapper.querySelector('button')!.getBoundingClientRect().width)).to.equal(400);
  });

  it('reflects the property and lets a truncated block trigger ellipsize inside a grid column', async () => {
    const grid = await fixture<HTMLDivElement>(
      `<div style="display: grid; grid-template-columns: 160px 160px"><lr-tooltip content="A very long suggestion title that cannot fit"><div slot="trigger" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis">A very long suggestion title that cannot fit</div></lr-tooltip></div>`,
    );
    const tooltip = grid.querySelector<LyraTooltip>('lr-tooltip')!;
    tooltip.fullWidthTrigger = true;
    await tooltip.updateComplete;
    expect(tooltip.hasAttribute('full-width-trigger')).to.equal(true);
    const title = tooltip.querySelector<HTMLElement>('[slot="trigger"]')!;
    expect(Math.round(tooltip.getBoundingClientRect().width)).to.equal(160);
    expect(title.scrollWidth > title.clientWidth).to.equal(true);
    expect(Math.round(title.getBoundingClientRect().width)).to.equal(160);
  });
});

it('leaves one gap between toolbar controls in external trigger mode', async () => {
  for (const layout of ['flex', 'grid']) {
    const row = await fixture<HTMLDivElement>(
      `<div style="display:${layout};grid-auto-flow:column;grid-auto-columns:max-content;gap:12px">
        <button id="help">Help</button><lr-tooltip for="help" content="More information"></lr-tooltip><button>Next</button></div>`,
    );
    const tooltip = row.querySelector('lr-tooltip')!;
    await tooltip.updateComplete;
    const [first, next] = row.querySelectorAll('button');
    expect(Math.round(next!.getBoundingClientRect().left - first!.getBoundingClientRect().right)).to.equal(12);
    const trigger = document.createElement('button');
    trigger.slot = 'trigger';
    trigger.textContent = 'Local';
    tooltip.append(trigger);
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    expect(tooltip.getBoundingClientRect().width).to.be.greaterThan(0);
  }
});
