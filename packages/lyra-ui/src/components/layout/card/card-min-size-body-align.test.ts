import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-card.js';

const part = (el: Element, name: string) => getComputedStyle(el.shadowRoot!.querySelector(`[part="${name}"]`)!);

describe('lr-card min block size and fill-body alignment tokens', () => {
  it('floors the card surface, linked or not, and leaves it content-sized unset', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <lr-card>B</lr-card>
      <lr-card style="--lr-card-min-block-size: 160px">B</lr-card>
      <lr-card href="#x" style="--lr-card-min-block-size: 160px">B</lr-card>
    </div>`);
    const [plain, floored, linked] = Array.from(wrap.querySelectorAll('lr-card'));
    expect(plain!.getBoundingClientRect().height).to.be.lessThan(120);
    expect(Math.round(floored!.getBoundingClientRect().height)).to.equal(160);
    expect(Math.round(linked!.getBoundingClientRect().height)).to.equal(160);
  });

  it('aligns a fill-body column through --lr-card-body-justify and --lr-card-body-align', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <lr-card fill-body>B</lr-card>
      <lr-card fill-body style="--lr-card-body-justify: center; --lr-card-body-align: center">B</lr-card>
    </div>`);
    const [plain, aligned] = Array.from(wrap.querySelectorAll('lr-card'));
    expect([part(plain!, 'body').justifyContent, part(plain!, 'body').alignItems]).to.deep.equal(['normal', 'normal']);
    expect([part(aligned!, 'body').justifyContent, part(aligned!, 'body').alignItems]).to.deep.equal(['center', 'center']);
  });

  it('switches [part="body"] between default block, flex row and grid layouts via custom properties', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <lr-card id="plain"><span>A</span><span>B</span></lr-card>
      <lr-card id="row" style="
        --lr-card-body-display: flex;
        --lr-card-body-direction: row;
        --lr-card-body-gap: 12px;
        --lr-card-body-justify: space-between;
        --lr-card-body-align: center;
      "><span>A</span><span>B</span></lr-card>
      <lr-card id="grid" style="
        inline-size: 220px;
        --lr-card-body-display: grid;
        --lr-card-body-grid-template-columns: 1fr 1fr;
        --lr-card-body-gap: 10px;
      "><span>A</span><span>B</span></lr-card>
    </div>`);
    const plain = part(wrap.querySelector('#plain')!, 'body');
    expect(plain.display).to.equal('block');
    const row = part(wrap.querySelector('#row')!, 'body');
    expect([row.display, row.flexDirection, row.columnGap, row.justifyContent, row.alignItems])
      .to.deep.equal(['flex', 'row', '12px', 'space-between', 'center']);
    const grid = part(wrap.querySelector('#grid')!, 'body');
    expect(grid.display).to.equal('grid');
    expect(grid.gridTemplateColumns.split(' ').length).to.equal(2);
    expect(grid.columnGap).to.equal('10px');
  });
});
