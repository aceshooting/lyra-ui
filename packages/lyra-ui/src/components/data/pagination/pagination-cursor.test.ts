import { sendKeys } from '@web/test-runner-commands';
import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-pagination.js';
import type { LyraPagination } from '../../lr-pagination.js';

const part = <T extends HTMLElement = HTMLElement>(el: LyraPagination, name: string): T | null =>
  el.shadowRoot!.querySelector<T>(`[part~="${name}"]`);

const pager = async (template: unknown): Promise<{ el: LyraPagination; requests: number[] }> => {
  const el = await fixture<LyraPagination>(template as ReturnType<typeof html>);
  await el.updateComplete;
  const requests: number[] = [];
  el.addEventListener('lr-before-page-change', (event) => { requests.push(event.detail.page); });
  return { el, requests };
};

const enter = async (el: LyraPagination, value: string): Promise<HTMLInputElement> => {
  const input = part<HTMLInputElement>(el, 'page-input')!;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await el.updateComplete;
  return input;
};

describe('lr-pagination max-page', () => {
  const cases = [
    { name: 'accepts the limit', page: 1, maxPage: 4, typed: '4', max: '4', accepted: true },
    { name: 'rejects a page above the limit', page: 1, maxPage: 4, typed: '5', max: '4', accepted: false },
    { name: 'counts the current page as reachable', page: 6, maxPage: 4, typed: '7', max: '6', accepted: false },
    { name: 'has no limit when unset', page: 1, maxPage: undefined, typed: '900', max: null, accepted: true },
    { name: 'has no limit when zero', page: 1, maxPage: 0, typed: '900', max: null, accepted: true },
    { name: 'has no limit when not a number', page: 1, maxPage: Number.NaN, typed: '900', max: null, accepted: true },
  ];
  for (const { name, page, maxPage, typed, max, accepted } of cases) {
    it(name, async () => {
      const { el, requests } = await pager(html`<lr-pagination total="-1" page=${page} .maxPage=${maxPage}></lr-pagination>`);
      const input = await enter(el, typed);
      expect(input.getAttribute('max')).to.equal(max);
      expect(requests).to.deep.equal(accepted ? [Number(typed)] : []);
      expect(input.getAttribute('aria-invalid')).to.equal(String(!accepted));
      expect(part(el, 'page-error')?.textContent?.includes(max ?? '') ?? false).to.equal(!accepted);
      await expect(el).to.be.accessible();
    });
  }

  it('leaves the next button to has-next and judges a typed page again when the limit moves', async () => {
    const { el, requests } = await pager(html`<lr-pagination total="-1" page="3" max-page="3"></lr-pagination>`);
    const input = await enter(el, '4');
    expect(input.getAttribute('aria-invalid')).to.equal('true');
    el.maxPage = 4;
    await el.updateComplete;
    expect(input.getAttribute('aria-invalid')).to.equal('false');
    el.maxPage = 3;
    await el.updateComplete;
    part(el, 'next-button')!.click();
    expect(requests).to.deep.equal([4]);
  });

  it('drops a typed page, but not a next step, when a listener lowers the limit below it', async () => {
    const { el } = await pager(html`<lr-pagination total="-1" page="2" max-page="5"></lr-pagination>`);
    const changes: number[] = [];
    el.addEventListener('lr-before-page-change', () => { el.maxPage = 2; });
    el.addEventListener('lr-page-change', (event) => { changes.push(event.detail.page); });
    await enter(el, '5');
    expect(changes).to.deep.equal([]);
    part(el, 'next-button')!.click();
    expect(changes).to.deep.equal([3]);
  });

  it('does not limit a pager with a known total', async () => {
    const { el, requests } = await pager(html`<lr-pagination format="compact" total="95" max-page="2"></lr-pagination>`);
    await enter(el, '9');
    expect(requests).to.deep.equal([9]);
  });
});

describe('lr-pagination without-jump', () => {
  for (const [name, template] of [
    ['indeterminate', html`<lr-pagination total="-1" page="2" without-jump></lr-pagination>`],
    ['compact', html`<lr-pagination format="compact" total="95" page="2" without-jump></lr-pagination>`],
  ] as const) {
    it(`shows only the previous and next buttons (${name})`, async () => {
      const { el, requests } = await pager(template);
      expect([...el.shadowRoot!.querySelectorAll('[part="controls"] [part]:not([part$="-icon"])')].map((node) => node.getAttribute('part')))
        .to.deep.equal(['button previous-button', 'button next-button']);
      await expect(el).to.be.accessible();
      el.click();
      expect(requests).to.deep.equal([]);
      part(el, 'next-button')!.click();
      part(el, 'previous-button')!.click();
      expect(requests).to.deep.equal([3, 1]);
    });
  }

  for (const { from, step, partway, end, other, kind, template } of [
    { from: 1, step: 'next', partway: 2, end: 3, other: 'previous' },
    { from: 3, step: 'previous', partway: 2, end: 1, other: 'next' },
  ].flatMap((row) => [{ ...row, kind: 'button', template: '' }, { ...row, kind: 'link', template: '#page-{page}' }])) {
    it(`keeps focus on the ${step} ${kind} and moves it to ${other} at the end`, async () => {
      const { el } = await pager(html`<lr-pagination total="-1" page=${from} href-template=${template} without-jump></lr-pagination>`);
      el.hasNext = from < 3;
      await el.updateComplete;
      const show = (page: number): void => { el.page = page; el.hasNext = page < 3; };
      el.addEventListener('lr-page-change', (event) => show(event.detail.page));
      // An application that routes links itself.
      el.addEventListener('click', (event) => {
        const link = event.composedPath().find((node) => node instanceof HTMLAnchorElement);
        if (!link) return;
        event.preventDefault();
        show(Number(link.hash.replace('#page-', '')));
      });
      const focused = () => el.shadowRoot!.activeElement?.getAttribute('part');
      const press = async () => {
        await sendKeys({ press: 'Enter' });
        await el.updateComplete;
        return [el.page, focused()];
      };
      await focusByKeyboard(part(el, `${step}-button`)!);
      expect(await press()).to.deep.equal([partway, `button ${step}-button`]);
      expect(await press()).to.deep.equal([end, `button ${other}-button`]);
      el.blur();
      expect(focused()).to.equal(undefined);
      el.focus();
      expect(focused()).to.equal(`button ${other}-button`);
    });
  }

  it('focuses the other button after a click on one that did not take the focus', async () => {
    const { el } = await pager(html`<lr-pagination total="-1" page="2" without-jump></lr-pagination>`);
    el.addEventListener('lr-page-change', (event) => {
      el.page = event.detail.page;
      el.hasNext = false;
    });
    part(el, 'next-button')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('button previous-button');
  });

  it('blurs the previous button while next is available', async () => {
    const { el } = await pager(html`<lr-pagination total="-1" page="2" without-jump></lr-pagination>`);
    await focusByKeyboard(part(el, 'previous-button')!);
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('keeps the numbered list, and the page field when unset', async () => {
    const { el: numbered } = await pager(html`<lr-pagination total="95" without-jump></lr-pagination>`);
    expect(part(numbered, 'pages') === null).to.equal(false);
    const { el: field } = await pager(html`<lr-pagination total="-1"></lr-pagination>`);
    expect(part(field, 'page-input') === null).to.equal(false);
  });
});
