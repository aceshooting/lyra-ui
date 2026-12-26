import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-pagination.js';
import type { LyraPagination } from '../../lr-pagination.js';
import type { LyraNumberInput } from '../../forms/input/number-input.class.js';
import '../../../translations/fr/data.js';
import '../../../translations/fr/forms.js';
import '../../../translations/fr/shared.js';

describe('pagination request revalidation and page field width', () => {
  it('drops the page change when a before-page-change listener disabled the control', async () => {
    const el = (await fixture(html`<lr-pagination format="compact" total="100" page-size="10" page="1"></lr-pagination>`)) as LyraPagination;
    let changes = 0;
    el.addEventListener('lr-page-change', () => { changes += 1; });
    el.addEventListener('lr-before-page-change', () => { el.disabled = true; });
    const next = el.shadowRoot!.querySelector<HTMLElement>('[part~="next-button"]')!;
    next.click();
    expect(changes).to.equal(0);
  });

  it('widens the compact page field so a four-digit page is not clipped', async () => {
    const el = (await fixture(html`<lr-pagination format="compact" total="123450" page-size="10" page="12345"></lr-pagination>`)) as LyraPagination;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="page-input"]')!;
    expect(input.scrollWidth).to.be.at.most(input.clientWidth);
  });

  it('leaves modified, composing and repeated Enter in the page field uncommitted', async () => {
    const el = (await fixture(html`<lr-pagination format="compact" total="100" page-size="10" page="1"></lr-pagination>`)) as LyraPagination;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="page-input"]')!;
    let changes = 0;
    el.addEventListener('lr-page-change', () => { changes += 1; });
    input.value = '3';
    const init = { key: 'Enter', bubbles: true, composed: true, cancelable: true };
    const held = [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }, { repeat: true }];
    for (const mod of held) {
      const ev = new KeyboardEvent('keydown', { ...init, ...mod });
      input.dispatchEvent(ev);
      expect(ev.defaultPrevented).to.equal(false);
    }
    expect(changes).to.equal(0);
    const plain = new KeyboardEvent('keydown', init);
    input.dispatchEvent(plain);
    expect(plain.defaultPrevented).to.equal(true);
  });

  it('marks the applied page with a system highlight under forced colors', async () => {
    const el = (await fixture(html`<lr-pagination total="100" page-size="10" page="2"></lr-pagination>`)) as LyraPagination;
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const current = el.shadowRoot!.querySelector<HTMLElement>('[part~="page-current"]')!;
      const other = el.shadowRoot!.querySelector<HTMLElement>('[part~="page"]:not([part~="page-current"])')!;
      expect(getComputedStyle(current).backgroundColor).to.not.equal(getComputedStyle(other).backgroundColor);
    } finally {
      await setForcedColors('none');
    }
  });
});

it('discards a request when its target disappears during the proposal', async () => {
  const pager = await fixture<LyraPagination>(html`<lr-pagination total="30" page-size="10"></lr-pagination>`);
  const events: string[] = [];
  pager.addEventListener('lr-before-page-change', () => { pager.total = 5; });
  for (const type of ['lr-page-change', 'lr-activate']) pager.addEventListener(type, () => events.push(type));
  pager.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!.click();
  expect(events).to.deep.equal([]);
});

it('localizes whitespace-only navigation and compact editor labels', async () => {
  const pager = await fixture<LyraPagination>(html`<lr-pagination format="compact" total="20" label="  " previous-label=" "
    next-label=" " page-label=" " .strings=${{ paginationLabel: 'Page controls', previous: 'Back', next: 'Forward', paginationPage: 'Page number' }}>
    </lr-pagination>`);
  for (const [part, label] of [['base', 'Page controls'], ['previous-button', 'Back'], ['next-button', 'Forward'], ['page-input', 'Page number']]) {
    expect(pager.shadowRoot!.querySelector(`[part~="${part}"]`)!.getAttribute('aria-label')).to.equal(label);
  }
});

it('keeps link semantics on unavailable and current page anchors', async () => {
  const pager = await fixture<LyraPagination>(html`<lr-pagination total="200" with-edges href-template="/pages/{page}"></lr-pagination>`);
  for (const node of pager.shadowRoot!.querySelectorAll('a:not([href])')) expect(node.getAttribute('role')).to.equal('link');
  pager.disabled = true;
  await pager.updateComplete;
  const links = [...pager.shadowRoot!.querySelectorAll('a:not([href])')];
  expect(links.length).to.be.greaterThan(5);
  expect(links.every(link => link.getAttribute('role') === 'link')).to.equal(true);
});

describe('pagination localized field, sentinels and naming', () => {
  const localized = async (template: ReturnType<typeof html>) => {
    const el = await fixture<LyraPagination>(template);
    await el.updateComplete;
    const field = el.shadowRoot!.querySelector<LyraNumberInput>('lr-number-input[part="page-input"]');
    if (!field) throw new Error('expected the localized page field');
    await field.updateComplete;
    return { el, field };
  };

  it('draws the localized page field as one control-sized frame with one visible error', async () => {
    const { el, field } = await localized(html`<lr-pagination format="compact" locale="en-u-nu-arab" total="100" page-size="10"></lr-pagination>`);
    const host = getComputedStyle(field);
    expect([host.borderTopStyle, host.paddingTop]).to.deep.equal(['none', '0px']);
    const frame = field.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!.getBoundingClientRect().height;
    const next = el.shadowRoot!.querySelector<HTMLElement>('[part~="next-button"]')!.getBoundingClientRect().height;
    expect(Math.abs(frame - next)).to.be.below(1);
    const input = field.shadowRoot!.querySelector('input')!;
    input.value = '٩٩';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    await field.updateComplete;
    const messages = [...el.shadowRoot!.querySelectorAll('[part="page-error"]'), ...field.shadowRoot!.querySelectorAll('[part="error"]')];
    const shown = messages.filter((node) => getComputedStyle(node).display !== 'none' && node.textContent!.trim() !== '');
    expect(shown.length).to.equal(1);
    expect(input.getAttribute('aria-invalid')).to.equal('true');
  });

  it('hands focus to the localized page field when the last enabled button disables', async () => {
    const { el } = await localized(html`<lr-pagination format="compact" locale="en-u-nu-arab" total="20" page-size="10"></lr-pagination>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part~="next-button"]')!);
    el.total = 10;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('page-input');
  });

  it('renders a hydrating page field against the server number locale before the browser locale', async () => {
    Object.defineProperty(navigator, 'language', { configurable: true, get: () => 'fr' });
    try {
      const container = await fixture<HTMLDivElement & { setHTMLUnsafe(markup: string): void }>(html`<div></div>`);
      container.setHTMLUnsafe('<lr-pagination format="compact" locale="fr" total="100" page-size="10"><template shadowrootmode="open"></template></lr-pagination>');
      const el = container.firstElementChild as LyraPagination;
      await el.updateComplete;
      const field = () => el.shadowRoot!.querySelector('[part="page-input"]')?.localName;
      expect(field()).to.equal('lr-number-input');
      await waitUntil(() => field() === 'input');
    } finally {
      Reflect.deleteProperty(navigator, 'language');
    }
  });

  it('enters indeterminate mode only for the exact -1 sentinel and a positive page size', async () => {
    const fractional = await fixture<LyraPagination>(html`<lr-pagination total="-1.5"></lr-pagination>`);
    expect(fractional.shadowRoot!.querySelector('[part="page-input"]') === null).to.equal(true);
    const sizeless = await fixture<LyraPagination>(html`<lr-pagination total="-1" page-size="0"></lr-pagination>`);
    const controls = [...sizeless.shadowRoot!.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input')];
    expect(controls.length).to.be.greaterThan(1);
    expect(controls.every((control) => control.disabled)).to.equal(true);
  });

  it('ignores a whitespace-only host aria-label in favour of label', async () => {
    const el = await fixture<LyraPagination>(html`<lr-pagination total="30" aria-label="   " label="Result pages"></lr-pagination>`);
    expect(el.shadowRoot!.querySelector('nav')!.getAttribute('aria-label')).to.equal('Result pages');
  });

  it('renders a button for a page whose href function throws', async () => {
    const href = (page: number): string => {
      if (page === 3) throw new Error('no route');
      return `/pages/${page}`;
    };
    const el = await fixture<LyraPagination>(html`<lr-pagination total="100" .hrefTemplate=${href}></lr-pagination>`);
    const pages = [...el.shadowRoot!.querySelectorAll('[part~="page"]')].map((node) => `${node.localName}:${node.textContent!.trim()}`);
    expect(pages.slice(0, 3)).to.deep.equal(['a:1', 'a:2', 'button:3']);
  });

  it('keeps a long page-size selector inside a narrow host', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 10rem">
      <lr-pagination total="100" .pageSizeOptions=${[10, 20]}
        .strings=${{ paginationPageSizeOption: '{count} results shown on every single page' }}></lr-pagination>
    </div>`);
    const el = wrapper.querySelector<LyraPagination>('lr-pagination')!;
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="page-size"]')!;
    expect(select.getBoundingClientRect().right).to.be.at.most(el.getBoundingClientRect().right + 0.5);
  });

  it('suppresses spurious host blur and focus events when moving focus between internal pagination controls', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <lr-pagination total="100" page="2" .pageSizeOptions=${[10, 20]}></lr-pagination>
        <button id="outside" type="button">Outside</button>
      </div>
    `);
    const el = wrap.querySelector<LyraPagination>('lr-pagination')!;
    const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
    await el.updateComplete;

    let hostFocus = 0;
    let hostBlur = 0;
    el.addEventListener('focus', () => { hostFocus += 1; });
    el.addEventListener('blur', () => { hostBlur += 1; });

    const prev = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="previous-button"]')!;
    const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
    const pageSize = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="page-size"]')!;

    prev.focus();
    expect(hostFocus).to.equal(1);
    expect(hostBlur).to.equal(0);

    next.focus();
    pageSize.focus();
    expect(hostFocus).to.equal(1);
    expect(hostBlur).to.equal(0);

    outside.focus();
    expect(hostBlur).to.equal(1);
  });
});
