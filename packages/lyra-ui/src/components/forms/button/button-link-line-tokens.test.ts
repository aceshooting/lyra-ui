import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-button.js';

const base = (el: Element): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;

describe('lr-button line height and link tokens', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('--lr-button-line-height sets the line height in every appearance; unset it inherits', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="line-height: 17px">
      <lr-button>A</lr-button><lr-button style="--lr-button-line-height: 29px">A</lr-button>
      <lr-button appearance="link" style="--lr-button-line-height: 29px">A</lr-button>
    </div>`);
    const [plain, themed, link] = Array.from(wrap.querySelectorAll('lr-button'));
    expect([plain, themed, link].map((el) => getComputedStyle(base(el!)).lineHeight)).to.deep.equal(['17px', '29px', '29px']);
  });

  it('a link drops its underline at rest and shows it on hover only, with an opt-in height floor', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <lr-button appearance="link">Plain</lr-button>
      <lr-button appearance="link" style="--lr-button-link-text-decoration: none; --lr-button-link-min-height: 30px">Hover</lr-button>
    </div>`);
    const [plain, themed] = Array.from(wrap.querySelectorAll('lr-button'));
    expect(getComputedStyle(base(plain!)).textDecorationLine).to.equal('underline');
    expect(getComputedStyle(base(plain!)).minBlockSize).to.equal('0px');
    const link = base(themed!);
    expect(getComputedStyle(link).textDecorationLine).to.equal('none');
    expect(getComputedStyle(link).minBlockSize).to.equal('30px');
    await hoverUntilMatched(link, 'the pointer reaches the link');
    await waitUntil(() => getComputedStyle(link).textDecorationLine === 'underline', 'hover shows the underline');
  });

  it('themes link hover and press colors without repainting the resting text or fill', async () => {
    const el = await fixture<HTMLElement>(html`<lr-button data-lr-theme-scope appearance="link"
      style="--lr-transition-fast: 0ms; --lr-button-accent: rgb(1, 2, 3); --lr-button-link-hover-color: rgb(4, 5, 6); --lr-button-link-active-color: rgb(7, 8, 9)">Read more</lr-button>`);
    const link = base(el);
    expect(getComputedStyle(link).color).to.equal('rgb(1, 2, 3)');
    await hoverUntilMatched(link, 'the pointer reaches the link');
    await waitUntil(() => getComputedStyle(link).color === 'rgb(4, 5, 6)', 'hover uses the link color override');
    await sendMouse({ type: 'down' });
    await waitUntil(() => link.matches(':active') && getComputedStyle(link).color === 'rgb(7, 8, 9)', 'press uses its own link color override');
    expect(getComputedStyle(link).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    await sendMouse({ type: 'up' });
  });

  it('--lr-button-link-hover-text-decoration owns the hover state', async () => {
    const el = await fixture<HTMLElement>(html`<lr-button appearance="link" style="--lr-button-link-hover-text-decoration: none">A</lr-button>`);
    const link = base(el);
    expect(getComputedStyle(link).textDecorationLine).to.equal('underline');
    await hoverUntilMatched(link, 'the pointer reaches the link');
    await waitUntil(() => getComputedStyle(link).textDecorationLine === 'none', 'hover drops the underline');
  });

  it('exposes --lr-button-link-underline-offset, --lr-button-plain-bg, and --lr-button-pressed-bg', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <lr-button appearance="link" style="--lr-button-link-underline-offset: 6px">Link</lr-button>
      <lr-button data-lr-theme-scope appearance="plain" style="--lr-button-plain-bg: rgb(11, 22, 33); --lr-button-pressed-bg: rgb(44, 55, 66); --lr-transition-fast: 0ms">Plain</lr-button>
    </div>`);
    const [linkEl, plainEl] = Array.from(wrap.querySelectorAll('lr-button'));
    expect(getComputedStyle(base(linkEl!)).textUnderlineOffset).to.equal('6px');
    const plainBase = base(plainEl!);
    expect(getComputedStyle(plainBase).backgroundColor).to.equal('rgb(11, 22, 33)');
    await hoverUntilMatched(plainBase, 'the pointer reaches the plain button');
    await sendMouse({ type: 'down' });
    await waitUntil(() => plainBase.matches(':active') && getComputedStyle(plainBase).backgroundColor === 'rgb(44, 55, 66)', 'pressed uses --lr-button-pressed-bg');
    await sendMouse({ type: 'up' });
  });

  it('restores default appearance and size when attributes are removed or invalid', async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-button']>(html`<lr-button appearance="outlined" size="l">Save</lr-button>`);
    const accent = await fixture<HTMLElementTagNameMap['lr-button']>(html`<lr-button appearance="accent" size="m">Ref</lr-button>`);
    el.removeAttribute('appearance');
    el.removeAttribute('size');
    await el.updateComplete;
    expect(el.appearance).to.equal('accent');
    expect(el.size).to.equal('m');
    expect(getComputedStyle(base(el)).backgroundColor).to.equal(getComputedStyle(base(accent)).backgroundColor);

    el.setAttribute('appearance', 'bogus');
    el.setAttribute('size', 'gigantic');
    await el.updateComplete;
    expect(el.appearance).to.equal('accent');
    expect(el.getAttribute('appearance')).to.equal('accent');
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
  });

  it('rejects unsafe formaction URL schemes while preserving empty, relative, and http/https formaction', async () => {
    const submitted: Array<string | null> = [];
    const form = await fixture<HTMLFormElement>(html`<form action="/fallback">
      <lr-button type="submit">Send</lr-button>
    </form>`);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submitted.push(event.submitter?.getAttribute('formaction') ?? null);
    });
    const button = form.querySelector<HTMLElementTagNameMap['lr-button']>('lr-button')!;
    for (const unsafe of ['javascript:void(0)', 'data:text/html,<svg>', 'vbscript:msgbox(1)', 'java\tscript:void(0)']) {
      button.setAttribute('formaction', unsafe);
      await button.updateComplete;
      button.click();
    }
    expect(submitted).to.deep.equal([]);

    for (const safe of ['', '/safe-target', 'https://example.com/submit']) {
      button.setAttribute('formaction', safe);
      await button.updateComplete;
      button.click();
    }
    expect(submitted).to.deep.equal(['', '/safe-target', 'https://example.com/submit']);
  });

  it('honors --lr-button-caret-display, --lr-button-font-family, and --lr-button-border-width including plain', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="font-family: serif">
      <lr-button with-caret>Default</lr-button>
      <lr-button with-caret style="--lr-button-caret-display: none; --lr-button-font-family: monospace; --lr-button-border-width: 3px">Custom</lr-button>
      <lr-button appearance="plain">Plain default</lr-button>
      <lr-button appearance="plain" style="--lr-button-border-width: 0px; --lr-button-font-family: monospace">Plain zero</lr-button>
      <lr-button appearance="plain" style="--lr-button-border-width: 2px">Plain thick</lr-button>
      <lr-button appearance="link" style="--lr-button-border-width: 4px; --lr-button-font-family: monospace">Link</lr-button>
    </div>`);
    const buttons = Array.from(wrap.querySelectorAll('lr-button'));
    const [defBtn, customBtn, plainDef, plainZero, plainThick, linkBtn] = buttons;

    // Unset regression: caret stays visible (inline-flex blockified to flex inside the flex row), font-family inherits, border-width stays thin (1px) on bordered and plain.
    const defCaret = defBtn!.shadowRoot!.querySelector<HTMLElement>('[part="caret"]')!;
    expect(getComputedStyle(defCaret).display).to.equal('flex');
    expect(getComputedStyle(base(defBtn!)).fontFamily).to.include('serif');
    expect(getComputedStyle(base(defBtn!)).borderTopWidth).to.equal('1px');
    expect(getComputedStyle(base(plainDef!)).borderTopWidth).to.equal('1px');
    expect(getComputedStyle(base(plainDef!)).borderTopColor).to.equal('rgba(0, 0, 0, 0)');

    // --lr-button-caret-display hides [part="caret"] responsively via CSS.
    const customCaret = customBtn!.shadowRoot!.querySelector<HTMLElement>('[part="caret"]')!;
    expect(getComputedStyle(customCaret).display).to.equal('none');

    // --lr-button-font-family overrides font-family across appearances, including plain and link.
    expect(getComputedStyle(base(customBtn!)).fontFamily).to.include('monospace');
    expect(getComputedStyle(base(plainZero!)).fontFamily).to.include('monospace');
    expect(getComputedStyle(base(linkBtn!)).fontFamily).to.include('monospace');

    // --lr-button-border-width applies on bordered and plain buttons, while link keeps border: 0.
    expect(getComputedStyle(base(customBtn!)).borderTopWidth).to.equal('3px');
    expect(getComputedStyle(base(plainZero!)).borderTopWidth).to.equal('0px');
    expect(getComputedStyle(base(plainThick!)).borderTopWidth).to.equal('2px');
    expect(getComputedStyle(base(linkBtn!)).borderTopWidth).to.equal('0px');
  });
});
