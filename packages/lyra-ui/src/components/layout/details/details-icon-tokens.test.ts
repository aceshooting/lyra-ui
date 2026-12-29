import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-details.js';

const icon = (el: Element) => el.shadowRoot!.querySelector('[part~="icon"]')!;

describe('lr-details icon tokens', () => {
  it('colours and sizes the built-in chevron; unset it follows the summary at 1rem', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <lr-details summary="S" style="--lr-details-summary-color: rgb(9, 9, 9)">Body</lr-details>
      <lr-details summary="S" style="--lr-details-icon-color: rgb(1, 2, 3); --lr-details-icon-size: 22px">Body</lr-details>
    </div>`);
    const [plain, themed] = Array.from(wrap.querySelectorAll('lr-details'));
    expect(getComputedStyle(icon(plain!)).color).to.equal('rgb(9, 9, 9)');
    expect(icon(plain!).querySelector('svg')!.getBoundingClientRect().width).to.equal(16);
    expect(getComputedStyle(icon(themed!)).color).to.equal('rgb(1, 2, 3)');
    const svg = icon(themed!).querySelector('svg')!.getBoundingClientRect();
    expect([svg.width, svg.height]).to.deep.equal([22, 22]);
  });

  it('supports per-side logical header border tokens falling back to --lr-details-header-border', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <lr-details id="ltr" summary="S" style="
        --lr-details-header-border: 1px solid rgb(1, 1, 1);
        --lr-details-header-border-block-start: 2px dashed rgb(2, 2, 2);
        --lr-details-header-border-inline-start: 4px solid rgb(3, 3, 3);
      ">Body</lr-details>
      <lr-details id="rtl" dir="rtl" summary="S" style="
        --lr-details-header-border: 1px solid rgb(1, 1, 1);
        --lr-details-header-border-inline-start: 4px solid rgb(3, 3, 3);
        --lr-details-header-border-inline-end: 0;
      ">Body</lr-details>
    </div>`);
    const ltrHeader = getComputedStyle(wrap.querySelector('#ltr')!.shadowRoot!.querySelector('[part="header"]')!);
    expect([ltrHeader.borderTopWidth, ltrHeader.borderTopStyle, ltrHeader.borderBottomWidth, ltrHeader.borderLeftWidth])
      .to.deep.equal(['2px', 'dashed', '1px', '4px']);
    const rtlHeader = getComputedStyle(wrap.querySelector('#rtl')!.shadowRoot!.querySelector('[part="header"]')!);
    expect([rtlHeader.borderRightWidth, rtlHeader.borderLeftWidth]).to.deep.equal(['4px', '0px']);
  });

  it('fills the header by default, and shrinks and aligns the summary through its tokens', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="inline-size: 400px">
      <lr-details summary="More">Body</lr-details>
      <lr-details summary="More" style="--lr-details-summary-flex: 0 1 auto">Body</lr-details>
      <lr-details summary="More" style="--lr-details-summary-flex: 0 1 auto; --lr-details-summary-margin-inline-start: auto">Body</lr-details>
      <lr-details dir="rtl" summary="More" style="--lr-details-summary-flex: 0 1 auto; --lr-details-summary-margin-inline-start: auto">Body</lr-details>
    </div>`);
    const gaps = Array.from(wrap.querySelectorAll('lr-details'), (el) => {
      const header = el.shadowRoot!.querySelector('[part="header"]')!.getBoundingClientRect();
      const summary = el.shadowRoot!.querySelector('[part="summary"]')!.getBoundingClientRect();
      return [summary.left - header.left > 100, header.right - summary.right > 100];
    });
    expect(gaps).to.deep.equal([[false, false], [false, true], [true, false], [false, true]]);
  });

  it('hides the disabled summary via --lr-details-disabled-summary-display and orders/grows header-actions', async () => {
    const el = await fixture<HTMLElement>(html`
      <lr-details open disabled summary="Locked" style="
        inline-size: 320px;
        --lr-details-disabled-summary-display: none;
        --lr-details-header-actions-flex: 1 1 auto;
        --lr-details-header-actions-order: -1;
      ">
        <button slot="header-actions" type="button">Edit</button>
        Body copy
      </lr-details>
    `);
    const root = el.shadowRoot!;
    const summary = root.querySelector<HTMLElement>('[part="summary"]')!;
    const actions = root.querySelector<HTMLElement>('[part="header-actions"]')!;
    expect(getComputedStyle(summary).display).to.equal('none');
    expect(getComputedStyle(actions).flexGrow).to.equal('1');
    expect(getComputedStyle(actions).order).to.equal('-1');
    expect(actions.getBoundingClientRect().width).to.be.greaterThan(100);

    el.removeAttribute('disabled');
    await (el as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
    expect(getComputedStyle(summary).display).to.not.equal('none');
  });

  it('adds space below the summary only through --lr-details-summary-margin-block-end', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <lr-details open summary="S">Body</lr-details>
      <lr-details open summary="S" style="--lr-details-summary-margin-block-end: 6px">Body</lr-details>
    </div>`);
    const read = Array.from(wrap.querySelectorAll('lr-details'), (el) => {
      const node = (name: string) => el.shadowRoot!.querySelector(`[part="${name}"]`)!;
      return [getComputedStyle(node('summary')).marginBlockEnd,
        Math.round(node('content').getBoundingClientRect().top - node('summary').getBoundingClientRect().bottom)];
    });
    expect(read).to.deep.equal([['0px', 0], ['6px', 6]]);
  });
});
