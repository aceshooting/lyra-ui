import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-app-rail.js';
import type { LyraAppRail } from '../../lr-app-rail.js';

const edges = (el: LyraAppRail) => {
  const base = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!);
  return [base.borderTopStyle, base.borderInlineStartStyle, base.borderInlineEndStyle, base.borderTopWidth];
};

it('borders a card-framed rail from --lr-app-rail-frame-border on every side, with the edge token still owning the inline end', async () => {
  const el = await fixture<LyraAppRail>(html`<lr-app-rail frame="card"></lr-app-rail>`);
  expect(edges(el)).to.deep.equal(['solid', 'solid', 'solid', '1px']);
  el.style.setProperty('--lr-app-rail-frame-border', '2px dashed rgb(1, 2, 3)');
  expect(edges(el)).to.deep.equal(['dashed', 'dashed', 'dashed', '2px']);
  el.style.setProperty('--lr-app-rail-edge-border', '0');
  expect(edges(el)).to.deep.equal(['dashed', 'dashed', 'none', '2px']);
});

it('applies --lr-app-rail-shadow on base and --lr-app-rail-resizer-z-index on resizer', async () => {
  const el = await fixture<LyraAppRail>(
    html`<lr-app-rail resizable icon-only-breakpoint="1px" mobile-breakpoint="0px"></lr-app-rail>`,
  );
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const resizer = el.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!;
  expect(getComputedStyle(base).boxShadow).to.equal('none');
  el.style.setProperty('--lr-app-rail-shadow', '0px 2px 6px rgb(1, 2, 3)');
  el.style.setProperty('--lr-app-rail-resizer-z-index', '42');
  expect(getComputedStyle(base).boxShadow).to.equal('rgb(1, 2, 3) 0px 2px 6px 0px');
  expect(getComputedStyle(resizer).zIndex).to.equal('42');
});
