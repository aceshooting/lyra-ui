import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-pagination.js';
import type { LyraPagination } from '../../lr-pagination.js';
import type { LyraNumberInput } from '../../forms/input/number-input.class.js';

async function mount(template: ReturnType<typeof html>): Promise<LyraPagination> {
  const el = await fixture<LyraPagination>(template);
  await el.updateComplete;
  return el;
}

describe('lr-pagination inactive current page', () => {
  for (const state of ['disabled', 'loading'] as const) {
    it(`keeps the resting current-page paint under the pointer while ${state}`, async () => {
      const el = await mount(html`<lr-pagination data-lr-theme-scope href-template="#p{page}" total="50" page-size="10" page="2"
        ?disabled=${state === 'disabled'} ?loading=${state === 'loading'}
        style="--lr-transition-fast: 0s; --lr-pagination-current-bg: rgb(200, 0, 0); --lr-pagination-current-hover-bg: rgb(0, 0, 200);"></lr-pagination>`);
      const current = el.shadowRoot!.querySelector<HTMLElement>('[part~="page-current"]')!;
      expect(current.getAttribute('aria-disabled')).to.equal('true');
      try {
        await hoverUntilMatched(current, 'the current page never reported :hover');
        expect(getComputedStyle(current).backgroundColor).to.equal('rgb(200, 0, 0)');
      } finally {
        await resetMouse();
      }
    });
  }

  it('eases every pointer-repainted control through the shared interactive transition', async () => {
    const el = await mount(html`<lr-pagination format="compact" total="50" page-size="10" page="2" .pageSizeOptions=${[10, 20]}
      style="--lr-transition-interactive: opacity 7s linear;"></lr-pagination>`);
    for (const selector of ['[part~="next-button"]', '[part="page-input"]', '[part="page-size"]']) {
      const style = getComputedStyle(el.shadowRoot!.querySelector(selector)!);
      expect(style.transitionDuration, selector).to.equal('7s');
    }
    const standard = await mount(html`<lr-pagination total="50" page-size="10" page="2"
      style="--lr-transition-interactive: opacity 7s linear;"></lr-pagination>`);
    const current = standard.shadowRoot!.querySelector('[part~="page-current"]')!;
    expect(getComputedStyle(current).transitionDuration).to.equal('7s');
  });
});

describe('lr-pagination focus return', () => {
  it('returns focus to the page field when focus fell back to the document element', async () => {
    const root = document.documentElement;
    root.tabIndex = -1;
    try {
      const el = await mount(html`<lr-pagination format="compact" total="100" page-size="10" page="1"></lr-pagination>`);
      el.addEventListener('lr-page-change', (event) => {
        root.focus();
        el.page = (event as CustomEvent<{ page: number }>).detail.page;
      });
      const next = el.shadowRoot!.querySelector<HTMLElement>('[part~="next-button"]')!;
      await focusByKeyboard(next);
      await sendKeys({ press: 'Enter' });
      await el.updateComplete;
      expect(el.page).to.equal(2);
      expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('page-input');
    } finally {
      root.removeAttribute('tabindex');
    }
  });
});

describe('lr-pagination page-field event containment', () => {
  const leaking = ['beforeinput', 'input', 'change', 'lr-change-request', 'lr-invalid', 'lr-input', 'lr-change'];

  it('keeps the localized page field events inside and an ancestor cannot veto the jump', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-pagination format="compact" locale="en-u-nu-arab"
      total="100" page-size="10" page="1"></lr-pagination></div>`);
    const el = wrapper.querySelector<LyraPagination>('lr-pagination')!;
    await el.updateComplete;
    const field = el.shadowRoot!.querySelector<LyraNumberInput>('lr-number-input[part="page-input"]')!;
    await field.updateComplete;
    const seen: string[] = [];
    for (const type of leaking) {
      wrapper.addEventListener(type, (event) => {
        seen.push(type);
        if (type === 'lr-change-request' || type === 'beforeinput') event.preventDefault();
      });
    }
    const pages: number[] = [];
    el.addEventListener('lr-page-change', (event) => pages.push((event as CustomEvent<{ page: number }>).detail.page));
    const inner = field.shadowRoot!.querySelector('input')!;
    inner.focus();
    await sendKeys({ press: 'Backspace' });
    await sendKeys({ type: '٤' });
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(seen).to.deep.equal([]);
    expect(pages).to.deep.equal([4]);
  });

  it('keeps the native page field input and beforeinput events inside', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-pagination format="compact" total="100" page-size="10" page="1"></lr-pagination></div>`);
    const el = wrapper.querySelector<LyraPagination>('lr-pagination')!;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input[part="page-input"]')!;
    const seen: string[] = [];
    for (const type of leaking) wrapper.addEventListener(type, () => seen.push(type));
    input.focus();
    input.select();
    await sendKeys({ type: '3' });
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(seen).to.deep.equal([]);
  });
});

describe('lr-pagination invalid page reporting', () => {
  it('marks a typed jump past the known last page invalid when has-next is false', async () => {
    const el = await mount(html`<lr-pagination total="-1" page="4" .hasNext=${false}></lr-pagination>`);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="page-input"]')!;
    input.value = '9';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(input.getAttribute('aria-invalid')).to.equal('true');
    input.value = '3';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(input.getAttribute('aria-invalid')).to.equal('false');
  });

  it('marks unparseable typed text invalid in the native page field', async function () {
    const el = await mount(html`<lr-pagination format="compact" total="100" page-size="10" page="1"></lr-pagination>`);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input[part="page-input"]')!;
    input.focus();
    input.select();
    await sendKeys({ type: '1e' });
    await el.updateComplete;
    if (!input.validity.badInput) this.skip();
    expect(input.getAttribute('aria-invalid')).to.equal('true');
  });

  it('marks unparseable typed text invalid in the localized page field', async () => {
    const el = await mount(html`<lr-pagination format="compact" locale="en-u-nu-arab" total="100" page-size="10" page="1"></lr-pagination>`);
    const field = el.shadowRoot!.querySelector<LyraNumberInput>('lr-number-input[part="page-input"]')!;
    await field.updateComplete;
    const inner = field.shadowRoot!.querySelector('input')!;
    inner.value = 'x';
    inner.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    await field.updateComplete;
    expect(field.validity.badInput).to.equal(true);
    expect(field.getAttribute('aria-invalid')).to.equal('true');
  });
});

describe('lr-pagination offset re-engagement', () => {
  it('re-derives the page when offset is re-assigned its previous value after a page write', async () => {
    const el = await mount(html`<lr-pagination total="100" page-size="10"></lr-pagination>`);
    el.offset = 0;
    await el.updateComplete;
    expect(el.page).to.equal(1);
    el.page = 5;
    await el.updateComplete;
    el.offset = 0;
    await el.updateComplete;
    expect(el.page).to.equal(1);
  });

  it('still lets a page written in the same update win over a repeated offset', async () => {
    const el = await mount(html`<lr-pagination total="100" page-size="10"></lr-pagination>`);
    el.offset = 20;
    await el.updateComplete;
    el.page = 5;
    el.offset = 20;
    await el.updateComplete;
    expect(el.page).to.equal(5);
  });
});
