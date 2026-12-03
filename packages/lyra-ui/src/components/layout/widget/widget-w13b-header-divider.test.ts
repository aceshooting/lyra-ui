import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-widget.js';
import type { LyraWidget } from '../../lr-widget.js';

const header = (el: LyraWidget) => getComputedStyle(el.shadowRoot!.querySelector('[part="header"]')!);

describe('lr-widget --lr-widget-header-divider', () => {
  it('keeps the thin subtle rule unset and lets the token restyle or remove it', async () => {
    const plain = await fixture<LyraWidget>(html`<lr-widget label="W">Body</lr-widget>`);
    expect(header(plain).borderBottomWidth).to.equal('1px');
    const coloured = await fixture<LyraWidget>(
      html`<lr-widget label="W" style="--lr-widget-header-divider: 2px solid rgb(1, 2, 3)">Body</lr-widget>`,
    );
    expect([header(coloured).borderBottomWidth, header(coloured).borderBottomColor]).to.deep.equal(['2px', 'rgb(1, 2, 3)']);
    const none = await fixture<LyraWidget>(html`<lr-widget label="W" style="--lr-widget-header-divider: none">Body</lr-widget>`);
    expect(header(none).borderBottomWidth).to.equal('0px');
  });
});

it('allows a wrapping title to align at the start of the header alongside actions', async () => {
  const widget = await fixture<LyraWidget>(html`
    <lr-widget style="inline-size: 15rem" label="A long title with enough words to wrap across multiple lines">
      <button slot="actions" type="button">Action</button>
    </lr-widget>
  `);
  const label = widget.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
  expect([header(widget).alignItems, getComputedStyle(label).whiteSpace]).to.deep.equal(['center', 'nowrap']);
  widget.style.setProperty('--lr-widget-header-align-items', 'start');
  widget.style.setProperty('--lr-widget-label-font-size', '19px');
  widget.style.setProperty('--lr-widget-label-font-weight', '700');
  const nowrapHeight = label.offsetHeight;
  widget.style.setProperty('--lr-widget-label-white-space', 'normal');
  const style = getComputedStyle(label);
  expect([header(widget).alignItems, style.whiteSpace, style.fontSize, style.fontWeight])
    .to.deep.equal(['start', 'normal', '19px', '700']);
  expect(label.offsetHeight).to.be.greaterThan(nowrapHeight);
});
