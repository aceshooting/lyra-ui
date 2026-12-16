import { expect, fixture, html } from '@open-wc/testing';
import { place } from './positioner.js';

const frames = async (count: number): Promise<void> => {
  for (let index = 0; index < count; index++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
};

describe('positioner degenerate geometry', () => {
  for (const strategy of ['fixed', 'absolute'] as const) {
    for (const [name, outer] of [['a collapsed scale', 'transform:scale(0)'], ['a zoomed inline ancestor', '']] as const) {
      it(`keeps a ${strategy} popup placed inside an inline containing block under ${name}`, async () => {
        const zoom = outer ? '' : 'zoom:2';
        const root = await fixture<HTMLElement>(html`<div style=${outer}><span style=${zoom}><span style="position:relative;filter:blur(0)"
          ><button>Anchor</button><i style="display:block;position:${strategy};width:40px;height:20px"></i></span></span></div>`);
        const popup = root.querySelector('i')!;
        let placed = 0;
        const stop = place(root.querySelector('button')!, popup, { strategy, flip: false, shift: false, onPlaced: () => { placed++; } });
        try {
          await frames(4);
          expect(placed).to.be.greaterThan(0);
          for (const inset of [popup.style.left, popup.style.top]) expect(Number.isFinite(Number.parseFloat(inset)), inset).to.equal(true);
        } finally { stop(); }
      });
    }
  }

  it('writes no position or bridge when the owner stops during the bridge measurement', async () => {
    const root = await fixture<HTMLElement>(html`<div><button style="position:absolute;top:100px;left:100px;width:40px;height:20px">x</button>
      <div style="width:50px;height:20px"></div><div></div></div>`);
    const [anchor, popup, bridge] = Array.from(root.children) as HTMLElement[];
    const read = anchor!.getBoundingClientRect.bind(anchor);
    const outcomes: boolean[] = [];
    // Stops at every successive anchor read, so one of them is the bridge's own.
    for (let stopAt = 1; stopAt < 12; stopAt++) {
      let reads = 0;
      let placed = 0;
      let stop: (() => void) | undefined;
      anchor!.getBoundingClientRect = () => { if (++reads === stopAt) stop?.(); return read(); };
      stop = place(anchor!, popup!, { flip: false, shift: false, hoverBridge: bridge!, onPlaced: () => { placed++; } });
      await frames(2);
      stop();
      if (placed === 0) {
        expect([popup!.style.left, bridge!.style.getPropertyValue('--lr-positioner-hover-bridge-top-left-x')], `read ${stopAt}`).to.deep.equal(['', '']);
      }
      outcomes.push(placed === 0);
      popup!.removeAttribute('style');
      bridge!.removeAttribute('style');
    }
    expect(outcomes.includes(true)).to.equal(true);
  });
});
