import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-widget.js';
import type { LyraWidget } from '../../lr-widget.js';

const part = (el: LyraWidget, name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;

describe('lr-widget label-end slot', () => {
  it('sits right after the label text, before the actions', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget label="Requests" style="inline-size: 30rem">
      <button slot="label-end" type="button">?</button>
      <button slot="actions" type="button">Act</button>B
    </lr-widget>`);
    const label = part(el, 'label').getBoundingClientRect();
    const end = part(el, 'label-end').getBoundingClientRect();
    const actions = part(el, 'actions').getBoundingClientRect();
    expect(part(el, 'label-end').hidden).to.equal(false);
    const rtl = getComputedStyle(el).direction === 'rtl';
    expect(rtl ? end.right <= label.left + 1 : end.left >= label.right - 1).to.equal(true);
    expect(Math.abs(end.left - label.right) < 24 || Math.abs(label.left - end.right) < 24).to.equal(true);
    expect(end.left < actions.left).to.equal(true);
  });

  it('hides the wrapper while empty', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget label="W">B</lr-widget>`);
    expect(part(el, 'label-end').hidden).to.equal(true);
  });

  it('mirrors under rtl', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget dir="rtl" label="Requests" style="inline-size: 30rem">
      <button slot="label-end" type="button">?</button>B</lr-widget>`);
    const label = part(el, 'label').getBoundingClientRect();
    const end = part(el, 'label-end').getBoundingClientRect();
    expect(end.right <= label.left + 1).to.equal(true);
  });

  it('keeps the label truncating on one row while the slotted content stays whole', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget label="A very long title that cannot fit in this narrow panel at all" style="inline-size: 14rem">
      <button slot="label-end" type="button" style="inline-size: 2rem">?</button>B</lr-widget>`);
    const label = part(el, 'label');
    const btn = el.querySelector('button')!.getBoundingClientRect();
    expect(label.scrollWidth).to.be.greaterThan(label.clientWidth);
    expect(btn.width).to.be.closeTo(32, 1);
    expect(part(el, 'header').getBoundingClientRect().height).to.be.lessThan(70);
  });

  it('shows the slot without a label and does not alter the heading semantics', async () => {
    const el = await fixture<LyraWidget>(html`<lr-widget label="T" heading-level="2">
      <span slot="label-end">New</span>B</lr-widget>`);
    const label = part(el, 'label');
    expect(label.getAttribute('role')).to.equal('heading');
    expect(label.contains(part(el, 'label-end'))).to.equal(false);
    const bare = await fixture<LyraWidget>(html`<lr-widget><span slot="label-end">New</span>B</lr-widget>`);
    expect(part(bare, 'title').hidden).to.equal(false);
  });

  it('applies --lr-widget-title-min-inline-size and --lr-widget-label-line-height and keeps actions grouped with built-in controls when narrow', async () => {
    const el = await fixture<LyraWidget>(html`
      <lr-widget
        label="Quarterly revenue and regional forecast"
        collapsible
        expandable
        style="inline-size: 240px; --lr-widget-title-min-inline-size: 140px; --lr-widget-label-line-height: 1.6"
      >
        <button slot="actions" type="button" style="inline-size: 72px">Export</button>
        Body
      </lr-widget>
    `);
    await el.updateComplete;
    expect(getComputedStyle(part(el, 'title')).minInlineSize).to.equal('140px');
    expect(parseFloat(getComputedStyle(part(el, 'label')).lineHeight))
      .to.be.closeTo(parseFloat(getComputedStyle(part(el, 'label')).fontSize) * 1.6, 0.5);

    const titleBox = part(el, 'title').getBoundingClientRect();
    const actionBtnBox = el.querySelector<HTMLElement>('button[slot="actions"]')!.getBoundingClientRect();
    const collapseBox = part(el, 'collapse-button').getBoundingClientRect();
    const fullscreenBox = part(el, 'fullscreen-button').getBoundingClientRect();
    const midY = (rect: DOMRect) => (rect.top + rect.bottom) / 2;
    expect(actionBtnBox.top, 'controls wrap below the wide title').to.be.greaterThan(titleBox.top);
    expect(Math.abs(midY(actionBtnBox) - midY(collapseBox)), 'caller actions stay on the same row as collapse').to.be.at.most(2);
    expect(Math.abs(midY(collapseBox) - midY(fullscreenBox)), 'collapse and fullscreen stay on the same row').to.be.at.most(2);
  });
});
