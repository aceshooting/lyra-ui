import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { sinkTexts } from '../../../../test/announcements.js';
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
    for (const mode of ['link', 'button'] as const) {
      it(`keeps the resting current-page ${mode} paint under the pointer and a press while ${state}`, async () => {
        const el = await mount(html`<lr-pagination data-lr-theme-scope total="50" page-size="10" page="2"
          .hrefTemplate=${mode === 'link' ? '#p{page}' : undefined}
          style="--lr-transition-interactive: none; --lr-pagination-current-bg: rgb(200, 0, 0);
            --lr-pagination-current-hover-bg: rgb(0, 0, 200); --lr-pagination-current-active-bg: rgb(0, 200, 0);"></lr-pagination>`);
        const current = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="page-current"]')!;
        const paint = (): string => getComputedStyle(current()).backgroundColor;
        try {
          // The same pointer does repaint the enabled chip, so the tokens under test are live.
          await hoverUntilMatched(current(), 'the enabled current page never reported :hover');
          if (mode === 'button') await waitUntil(() => paint() === 'rgb(0, 0, 200)', 'no hover paint while enabled');
          await resetMouse();
          el[state] = true;
          await el.updateComplete;
          if (mode === 'link') expect(current().getAttribute('aria-disabled')).to.equal('true');
          else expect(current().matches(':disabled')).to.equal(true);
          await hoverUntilMatched(current(), 'the current page never reported :hover');
          expect(paint()).to.equal('rgb(200, 0, 0)');
          await sendMouse({ type: 'down' });
          await new Promise((resolve) => requestAnimationFrame(resolve));
          expect(paint()).to.equal('rgb(200, 0, 0)');
        } finally {
          await resetMouse();
        }
      });
    }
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

  it('treats focus nested inside the localized page field as its own', async () => {
    const el = await mount(html`<lr-pagination format="compact" locale="en-u-nu-arab" total="100" page-size="10" page="1"></lr-pagination>`);
    const field = el.shadowRoot!.querySelector<LyraNumberInput>('lr-number-input[part="page-input"]')!;
    await field.updateComplete;
    const inner = field.shadowRoot!.querySelector('input')!;
    el.addEventListener('lr-page-change', (event) => {
      inner.focus();
      el.page = (event as CustomEvent<{ page: number }>).detail.page;
    });
    const requested: string[] = [];
    const focus = field.focus.bind(field);
    field.focus = (options?: FocusOptions) => { requested.push('field'); focus(options); };
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part~="next-button"]')!);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(el.page).to.equal(2);
    expect(requested, 'the pager still places focus on its page field').to.deep.equal(['field']);
    expect(field.shadowRoot!.activeElement === inner).to.equal(true);
  });

  it('leaves focus a listener moved to a sibling inside a closed shadow root', async () => {
    const shell = await fixture<HTMLDivElement>(html`<div></div>`);
    const closed = shell.attachShadow({ mode: 'closed' });
    const el = document.createElement('lr-pagination') as LyraPagination;
    Object.assign(el, { total: 100, pageSize: 10, page: 1, format: 'compact' });
    const sibling = document.createElement('button');
    closed.append(el, sibling);
    await el.updateComplete;
    el.addEventListener('lr-page-change', (event) => {
      sibling.focus();
      el.page = (event as CustomEvent<{ page: number }>).detail.page;
    });
    const next = el.shadowRoot!.querySelector<HTMLElement>('[part~="next-button"]')!;
    next.focus();
    next.click();
    await el.updateComplete;
    expect(el.page).to.equal(2);
    expect(closed.activeElement === sibling, 'the sibling keeps focus').to.equal(true);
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

describe('lr-pagination native event boundaries', () => {
  for (const locale of ['en', 'en-u-nu-arab']) {
    it(`lets the Enter key out once and keeps change inside (${locale})`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div><lr-pagination format="compact" locale=${locale}
        total="100" page-size="10" page="1"></lr-pagination></div>`);
      const el = wrapper.querySelector<LyraPagination>('lr-pagination')!;
      await el.updateComplete;
      const field = el.shadowRoot!.querySelector<LyraNumberInput>('[part="page-input"]')!;
      await field.updateComplete;
      const inner = field.shadowRoot?.querySelector('input') ?? (field as unknown as HTMLInputElement);
      const seen: string[] = [];
      for (const type of ['keydown', 'change']) {
        wrapper.addEventListener(type, (event) => seen.push(type === 'keydown' ? `${(event as KeyboardEvent).key}:${event.defaultPrevented}` : type));
      }
      const pages: number[] = [];
      el.addEventListener('lr-page-change', (event) => pages.push((event as CustomEvent<{ page: number }>).detail.page));
      inner.focus();
      inner.select();
      await sendKeys({ type: locale === 'en' ? '3' : '٣' });
      seen.length = 0;
      await sendKeys({ press: 'Enter' });
      await el.updateComplete;
      expect(pages).to.deep.equal([3]);
      expect(seen).to.deep.equal(['Enter:true']);
      field.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      expect(seen).to.deep.equal(['Enter:true']);
    });
  }

  it('keeps the page-size selector input and change events inside', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-pagination total="100" page-size="10" page="1"
      .pageSizeOptions=${[10, 25]}></lr-pagination></div>`);
    const el = wrapper.querySelector<LyraPagination>('lr-pagination')!;
    await el.updateComplete;
    const seen: string[] = [];
    for (const type of ['input', 'change', 'lr-page-size-change']) wrapper.addEventListener(type, () => seen.push(type));
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="page-size"]')!;
    select.value = '25';
    select.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(seen).to.deep.equal(['lr-page-size-change']);
  });
});

describe('lr-pagination open-ended limits', () => {
  for (const locale of ['en', 'en-u-nu-arab']) {
    it(`names the last page once has-next is false (${locale})`, async () => {
      const el = await mount(html`<lr-pagination locale=${locale} .strings=${{ paginationInvalidPage: 'max {max}', paginationInvalidPageUnknownTotal: 'open' }}
        total="-1" page="4"></lr-pagination>`);
      const field = (): HTMLInputElement => el.shadowRoot!.querySelector<HTMLInputElement>('[part="page-input"]')!;
      const error = (): string | null => el.shadowRoot!.querySelector('[part="page-error"]')?.textContent ?? null;
      const four = new Intl.NumberFormat(locale).format(4);
      const type = async (value: string): Promise<void> => {
        field().value = value;
        field().dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        await el.updateComplete;
      };
      expect(field().hasAttribute('max')).to.equal(false);
      await type('9');
      expect(error()).to.equal(null);

      // The limit arrives while the draft is typed, and is lifted again.
      el.hasNext = false;
      await el.updateComplete;
      expect(field().getAttribute('max')).to.equal('4');
      expect(field().getAttribute('aria-invalid')).to.equal('true');
      expect(error()).to.equal(`max ${four}`);
      const before = sinkTexts('polite').length;
      field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
      expect(sinkTexts('polite').slice(before)).to.deep.equal([`max ${four}`]);
      el.hasNext = true;
      await el.updateComplete;
      expect(field().hasAttribute('max')).to.equal(false);
      expect(field().getAttribute('aria-invalid')).to.equal('false');
      expect(error()).to.equal(null);
      expect(field().value, 'the typed draft survives').to.equal('9');

      await type('0');
      expect(error()).to.equal('open');
    });
  }
});
