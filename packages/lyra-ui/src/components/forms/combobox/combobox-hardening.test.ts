import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-combobox.js';
import '../../lr-option.js';
import '../../lr-select.js';
import type { ComboboxSourceRow, LyraCombobox } from '../../lr-combobox.js';
import type { LyraOption } from '../../lr-option.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { settleComboboxSource } from '../../../../test/wtr-combobox.js';
import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';

beforeEach(() => rearmDevWarnings('lr-combobox-source-rejected'));

const part = (el: LyraCombobox, name: string): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`);
const inputOf = (el: LyraCombobox): HTMLInputElement =>
  el.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
const listboxOf = (el: LyraCombobox): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
const optionRows = (el: LyraCombobox): HTMLElement[] =>
  Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]'));
const focusedPart = (el: LyraCombobox): string | null =>
  el.shadowRoot!.activeElement?.getAttribute('part') ?? null;
const key = (input: HTMLElement, name: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true, ...init });
  input.dispatchEvent(event);
  return event;
};

/** Collects uncaught listener errors instead of letting the runner fail on them first. */
async function captureUncaught(run: () => Promise<void>): Promise<string[]> {
  const errors: string[] = [];
  const onError = (event: ErrorEvent): void => {
    errors.push(String(event.message));
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    errors.push(String(event.reason));
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener('error', onError, { capture: true });
  window.addEventListener('unhandledrejection', onRejection, { capture: true });
  try {
    await run();
    await aTimeout(0);
  } finally {
    window.removeEventListener('error', onError, { capture: true });
    window.removeEventListener('unhandledrejection', onRejection, { capture: true });
  }
  return errors;
}

const withSilencedWarning = async (run: () => Promise<void>): Promise<void> => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    await run();
  } finally {
    console.warn = originalWarn;
  }
};

describe('lr-combobox failed-source retry focus', () => {
  it('keeps the listbox open while Tab moves focus to the retry control, and closes when focus leaves it', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-combobox label="City" source-delay="0"></lr-combobox>
      <button type="button" id="after">After</button>
    </div>`);
    const el = wrapper.querySelector('lr-combobox') as LyraCombobox;
    await withSilencedWarning(async () => {
      el.source = async () => { throw new Error('offline'); };
      await focusByKeyboard(inputOf(el));
      await waitUntil(() => el.open && part(el, 'retry-button') !== null, 'the retry control renders');
      await waitUntil(
        () => listboxOf(el).hasAttribute('data-positioned') && getComputedStyle(part(el, 'retry-button')!).visibility === 'visible',
        'the failed-source dialog is shown',
      );
      await sendKeys({ press: 'Tab' });
      await el.updateComplete;
      expect(focusedPart(el), 'Tab lands on the retry control').to.equal('retry-button');
      expect(el.open, 'the listbox stays open while focus is inside it').to.equal(true);
      await sendKeys({ press: 'Tab' });
      await waitUntil(() => !el.open, 'focus leaving the listbox closes it');
      expect(document.activeElement?.id).to.equal('after');
    });
  });
});

describe('lr-combobox focus leaving the failed-source popup', () => {
  const failing = async (): Promise<never> => { throw new Error('offline'); };
  const errorShown = (el: LyraCombobox): Promise<void> => waitUntil(
    () => el.open && part(el, 'source-error-row') !== null && listboxOf(el).hasAttribute('data-positioned') &&
      getComputedStyle(listboxOf(el)).visibility === 'visible',
    'the failed-source content is shown',
  );

  it('commits typed free text when Tab leaves through the retry control', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-combobox label="City" commit="text" source-delay="0"></lr-combobox>
      <button type="button">After</button>
    </div>`);
    const el = wrapper.querySelector('lr-combobox') as LyraCombobox;
    const changes: unknown[] = [];
    el.addEventListener('lr-change', (event) => changes.push((event as CustomEvent<{ value: unknown }>).detail.value));
    await withSilencedWarning(async () => {
      el.source = failing;
      await focusByKeyboard(inputOf(el));
      await sendKeys({ type: 'Oslo' });
      await errorShown(el);
      await sendKeys({ press: 'Tab' });
      expect(focusedPart(el), 'Tab lands on the retry control').to.equal('retry-button');
      expect(changes, 'moving inside the control commits nothing').to.deep.equal([]);
      await sendKeys({ press: 'Tab' });
      await waitUntil(() => !el.open, 'focus leaving the listbox closes it');
      expect(el.value).to.equal('Oslo');
      expect(changes).to.deep.equal(['Oslo']);
    });
  });

  it('stays open while focus is in source-error content a wrapper forwards', async () => {
    const host = await fixture<HTMLElement>(html`<div><button type="button" slot="failure">Sign in</button></div>`);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<lr-combobox label="City" source-delay="0"><slot name="failure" slot="source-error"></slot></lr-combobox>';
    const el = root.querySelector('lr-combobox') as LyraCombobox;
    await el.updateComplete;
    await withSilencedWarning(async () => {
      el.source = failing;
      await focusByKeyboard(inputOf(el));
      await errorShown(el);
      const forwarded = host.querySelector('button')!;
      forwarded.focus();
      await el.updateComplete;
      expect(document.activeElement === forwarded).to.equal(true);
      expect(el.open, 'the forwarded control belongs to the popup').to.equal(true);
      forwarded.blur();
      await waitUntil(() => !el.open, 'focus leaving it closes the popup');
    });
  });
});

describe('lr-combobox readonly bars constraint validation', () => {
  it('reports valid while readonly, keeps the custom error for later, and is not marked interacted', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-combobox name="c" readonly><lr-option value="a">A</lr-option></lr-combobox>
    </form>`);
    const el = form.querySelector('lr-combobox') as LyraCombobox;
    el.setCustomValidity('Rejected by server');
    expect(el.willValidate).to.equal(false);
    expect(el.checkValidity()).to.equal(true);
    expect(form.checkValidity()).to.equal(true);
    expect(el.reportValidity()).to.equal(true);
    el.readonly = false;
    await el.updateComplete;
    expect(el.checkValidity(), 'the retained custom error applies again').to.equal(false);
    expect(el.validationMessage).to.equal('Rejected by server');
    expect(el.matches(':state(user-invalid)'), 'a barred report is not an interaction').to.equal(false);
  });
});

describe('lr-combobox live sync changes', () => {
  it('applies and releases sync="width" while the listbox stays open', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox data-lr-theme-scope style="width: 15rem; --lr-transition-fast: 0s">
        <lr-option value="a">A</lr-option>
      </lr-combobox>
    `);
    el.open = true;
    const listbox = listboxOf(el);
    await waitUntil(() => listbox.hasAttribute('data-positioned'), 'the listbox is positioned');
    expect(listbox.style.width).to.equal('');
    el.sync = 'width';
    await waitUntil(() => listbox.style.width !== '', 'enabling sync while open sizes the listbox');
    const anchor = part(el, 'combobox')!;
    expect(Math.round(parseFloat(listbox.style.width))).to.equal(Math.round(anchor.getBoundingClientRect().width));
    el.sync = undefined;
    await waitUntil(() => listbox.style.width === '', 'unsetting sync while open releases the inline width');
  });
});

describe('lr-combobox sync vocabulary and vetoed closes', () => {
  it('unsets sync for a removed attribute and an unsupported value', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox sync="width"></lr-combobox>`);
    expect(el.sync).to.equal('width');
    el.removeAttribute('sync');
    await el.updateComplete;
    expect(el.sync).to.equal(undefined);
    el.setAttribute('sync', 'sideways');
    await el.updateComplete;
    expect([el.sync, el.hasAttribute('sync')], 'attribute write').to.deep.equal([undefined, false]);
    const authored = await fixture<LyraCombobox>(html`<lr-combobox sync="sideways"></lr-combobox>`);
    expect([authored.sync, authored.hasAttribute('sync')], 'markup').to.deep.equal([undefined, false]);
    el.sync = 'both';
    await el.updateComplete;
    expect(el.getAttribute('sync')).to.equal('both');
    (el as unknown as { sync: string }).sync = 'sideways';
    expect(el.sync, 'synchronous readback').to.equal(undefined);
    await el.updateComplete;
    expect([el.sync, el.hasAttribute('sync')]).to.deep.equal([undefined, false]);
  });

  it('applies a sync change made together with a close that a listener vetoes', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox data-lr-theme-scope style="width: 15rem; --lr-transition-fast: 0s">
        <lr-option value="a">A</lr-option>
      </lr-combobox>
    `);
    el.open = true;
    const listbox = listboxOf(el);
    await waitUntil(() => listbox.hasAttribute('data-positioned'), 'the listbox is positioned');
    el.addEventListener('lr-hide', (event) => event.preventDefault());
    el.sync = 'width';
    el.open = false;
    await el.updateComplete;
    expect(el.open, 'the close was vetoed').to.equal(true);
    await waitUntil(() => listbox.style.width !== '', 'the new sync sizes the still-open listbox');
  });
});

describe('lr-combobox motion', () => {
  it('stops the spinner under the reduced-motion scope and keeps a valid open transition', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox loading style="--_lr-motion-animation: none"><lr-option value="a">A</lr-option></lr-combobox>
    `);
    const spinner = part(el, 'spinner')!;
    expect(getComputedStyle(spinner).animationName).to.equal('none');

    const open = await fixture<LyraCombobox>(html`
      <lr-combobox data-lr-theme-scope style="--lr-transition-fast: 200ms ease-out"><lr-option value="a">A</lr-option></lr-combobox>
    `);
    open.open = true;
    const listbox = listboxOf(open);
    await waitUntil(() => listbox.hasAttribute('data-positioned'), 'the listbox is positioned');
    const durations = getComputedStyle(listbox).transitionDuration.split(',').map((value) => parseFloat(value));
    expect(durations.every((value) => value > 0), `open transition-duration ${durations.join(',')}`).to.equal(true);
    await waitUntil(() => getComputedStyle(listbox).transform === 'none', 'the open listbox settles on no transform');
  });
});

describe('lr-combobox scoped reduced motion while closed', () => {
  it('outranks --hide-duration and drops the vertical offset', async () => {
    const response = await fetch(new URL('../../../preferences.css', import.meta.url));
    expect(response.ok).to.equal(true);
    const preferences = new CSSStyleSheet();
    preferences.replaceSync(await response.text());
    const previousSheets = document.adoptedStyleSheets;
    const closed = async (scope: string): Promise<CSSStyleDeclaration> => {
      const wrapper = await fixture<HTMLElement>(html`<div data-lr-motion=${scope}>
        <lr-combobox style="--hide-duration: 400ms ease-out"><lr-option value="a">A</lr-option></lr-combobox>
      </div>`);
      const listbox = listboxOf(wrapper.querySelector('lr-combobox') as LyraCombobox);
      // A settled closed popup has no box; give it one, as during the outgoing transition.
      listbox.hidden = false;
      return getComputedStyle(listbox);
    };
    const longest = (style: CSSStyleDeclaration): number =>
      Math.max(...style.transitionDuration.split(',').map((value) => parseFloat(value)));
    document.adoptedStyleSheets = [...previousSheets, preferences];
    try {
      const full = await closed('full');
      expect(longest(full), '--hide-duration applies outside the scope').to.be.closeTo(0.4, 0.001);
      expect(full.transform).to.not.equal('none');
      const reduced = await closed('reduce');
      expect(longest(reduced)).to.be.below(0.01);
      expect(reduced.transform).to.equal('none');
    } finally {
      document.adoptedStyleSheets = previousSheets;
    }
  });
});

describe('lr-combobox rich option markup isolation', () => {
  it('strips ids, classes, slots and id references from row html', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox label="Pick" hint="Real hint" source-delay="0" open></lr-combobox>`);
    el.dataSource = () => [{
      value: 'x',
      label: 'X',
      html: '<span id="combobox-hint" class="sr-only" slot="x" aria-describedby="combobox-error"' +
        ' aria-labelledby="combobox-hint" aria-controls="a" aria-owns="b">Hijack</span>' +
        '<label for="combobox-input">L</label><svg><g id="combobox-error"></g></svg>',
    }];
    await waitUntil(() => el.shadowRoot!.querySelector('[part="option-html"]') !== null, 'the markup renders');
    const rich = el.shadowRoot!.querySelector<HTMLElement>('[part="option-html"]')!;
    expect(rich.textContent).to.include('Hijack');
    expect(rich.querySelectorAll(
      '[id], [class], [slot], [for], [aria-describedby], [aria-labelledby], [aria-controls], [aria-owns]',
    ).length).to.equal(0);
    const ids = (inputOf(el).getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    expect(ids.length).to.be.greaterThan(0);
    for (const id of ids) {
      const target = el.shadowRoot!.getElementById(id);
      expect(Boolean(target && listboxOf(el).contains(target)), `${id} resolves outside the listbox`).to.equal(false);
    }
  });
});

describe('lr-option attribute removal', () => {
  it('restores empty strings and keeps combobox filtering working', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox>
      <lr-option value="a" search-text="fruit" title="T" group="G" sub="S" dot-color="red">Apple</lr-option>
      <lr-option value="b">Banana</lr-option>
    </lr-combobox>`);
    const option = el.querySelector('lr-option') as LyraOption;
    for (const name of ['value', 'search-text', 'title', 'group', 'sub', 'dot-color']) option.removeAttribute(name);
    await option.updateComplete;
    expect([option.value, option.searchText, option.title, option.group, option.sub, option.dotColor])
      .to.deep.equal(['', '', '', '', '', '']);
    const errors = await captureUncaught(async () => {
      el.open = true;
      el.inputValue = 'ban';
      const input = inputOf(el);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: 'n' }));
      await el.updateComplete;
      await aTimeout(0);
    });
    expect(errors).to.deep.equal([]);
    expect(optionRows(el).map((row) => row.textContent!.trim())).to.deep.equal(['Banana']);
  });

  it('tolerates a null searchText written by script', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox open>
      <lr-option value="a">Apple</lr-option><lr-option value="b">Banana</lr-option>
    </lr-combobox>`);
    (el.querySelector('lr-option') as unknown as { searchText: unknown }).searchText = null;
    const errors = await captureUncaught(async () => {
      const input = inputOf(el);
      input.value = 'app';
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: 'p' }));
      await el.updateComplete;
      await aTimeout(0);
    });
    expect(errors).to.deep.equal([]);
    expect(optionRows(el).length).to.equal(1);
  });
});

for (const name of ['select', 'combobox'] as const) {
  it(`${name} disables rows whose option or ancestor becomes aria-hidden`, async () => {
    const wrapper = await fixture<HTMLDivElement>(
      `<div><lr-${name}><lr-option value="a">Alpha</lr-option><lr-option value="b">Bravo</lr-option></lr-${name}></div>`,
    );
    const picker = wrapper.firstElementChild as HTMLElementTagNameMap[`lr-${typeof name}`];
    await picker.show();
    const row = (): HTMLElement => picker.shadowRoot!.querySelector<HTMLElement>('[role="option"]')!;
    expect(row().getAttribute('aria-disabled')).to.equal('false');
    const option = picker.querySelector('lr-option')!;
    option.setAttribute('aria-hidden', 'true');
    await waitUntil(() => row().getAttribute('aria-disabled') === 'true', 'option aria-hidden disables its row');
    option.removeAttribute('aria-hidden');
    await waitUntil(() => row().getAttribute('aria-disabled') === 'false', 'removing it restores the row');
    wrapper.setAttribute('aria-hidden', 'true');
    await waitUntil(() => row().getAttribute('aria-disabled') === 'true', 'ancestor aria-hidden disables the row');
    wrapper.removeAttribute('aria-hidden');
    await waitUntil(() => row().getAttribute('aria-disabled') === 'false', 'removing it restores the row');
  });
}

describe('lr-option pressed feedback without tabindex', () => {
  it('paints the pressed background over the hover state on a non-focusable option', async () => {
    const option = await fixture<LyraOption>(html`
      <lr-option data-lr-theme-scope value="a" style="
        --lr-transition-fast: 0s;
        --lr-option-hover-bg: rgb(4, 5, 6);
        --lr-option-active-bg: rgb(1, 2, 3);
      ">Alpha</lr-option>
    `);
    const base = option.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    try {
      await hoverUntilMatched(base, 'the pointer never reached the option');
      await waitUntil(() => getComputedStyle(base).backgroundColor === 'rgb(4, 5, 6)', 'hover tint');
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(base).backgroundColor === 'rgb(1, 2, 3)',
        `pressed background never won (now ${getComputedStyle(base).backgroundColor})`,
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });
});

describe('lr-combobox tag removal focus', () => {
  it('does not open the closed listbox when the last tag is removed by keyboard', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox multiple label="Fruit">
      <lr-option value="a" selected>Apple</lr-option><lr-option value="b">Banana</lr-option>
    </lr-combobox>`);
    const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="tag__remove-button"]')!;
    await focusByKeyboard(remove);
    expect(el.open).to.equal(false);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    await waitUntil(() => focusedPart(el) === 'combobox-input', 'focus returns to the input');
    await aTimeout(0);
    expect(el.value).to.deep.equal([]);
    expect(el.open).to.equal(false);
  });
});

describe('lr-combobox source normalization ceilings', () => {
  it('converts at most the row ceiling of dataSource elements and isolates a throwing element', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox source-delay="0" open></lr-combobox>`);
    let lateReads = 0;
    el.dataSource = () => Array.from({ length: 2_500 }, (_unused, index) => {
      const option = document.createElement('option');
      option.value = `v${index}`;
      option.textContent = `Row ${index}`;
      if (index === 0) Object.defineProperty(option, 'label', { get: () => { throw new Error('hostile'); } });
      if (index >= 2_000) Object.defineProperty(option, 'label', { get: () => { lateReads++; return `Row ${index}`; } });
      return option;
    });
    await settleComboboxSource(el);
    await waitUntil(() => optionRows(el).length > 0, 'the surviving rows render');
    expect(optionRows(el)[0]!.dataset['value']).to.equal('v1');
    expect(lateReads, 'rows past the ceiling are never converted').to.equal(0);
  });

  it('reads each source row once', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox source-delay="0" open></lr-combobox>`);
    let reads = 0;
    const rows = new Proxy([{ value: 'a', label: 'Alpha' }], {
      get(target, property, receiver) {
        if (property === '0') reads++;
        return Reflect.get(target, property, receiver) as unknown;
      },
    });
    el.source = async () => rows;
    await settleComboboxSource(el);
    await waitUntil(() => optionRows(el).length === 1, 'the row renders');
    expect(reads).to.equal(1);
  });

  it('drops oversized adornments and counts adornment text against the text ceiling', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox source-delay="0" open max-render="1000"></lr-combobox>`);
    el.source = async () => [
      { value: 'big', label: 'Big', icon: 'x'.repeat(5_000) },
      { value: 'many', label: 'Many', start: Array.from({ length: 1_000 }, () => 's') },
    ];
    await settleComboboxSource(el);
    await waitUntil(() => optionRows(el).length === 2, 'both rows render');
    expect(el.shadowRoot!.querySelectorAll('[part="option-icon"], [part="option-start"]').length).to.equal(0);

    el.source = async () => Array.from({ length: 100 }, (_unused, index): ComboboxSourceRow => ({
      value: `v${index}`, label: `Row ${index}`, end: 'e'.repeat(4_000),
    }));
    await settleComboboxSource(el);
    await waitUntil(() => optionRows(el).length > 0 && optionRows(el)[0]!.dataset['value'] === 'v0', 'rows render');
    await aTimeout(0);
    expect(optionRows(el).length, 'adornment text consumes the 250,000-unit budget').to.be.lessThan(100);
  });

  it('survives a throwing or non-string getUnknownLabel', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox><lr-option value="a">A</lr-option></lr-combobox>`);
    const errors = await captureUncaught(async () => {
      el.getUnknownLabel = () => { throw new Error('hostile'); };
      el.value = 'zzz';
      await el.updateComplete;
      await aTimeout(0);
    });
    expect(errors).to.deep.equal([]);
    expect(inputOf(el).value).to.equal('zzz');
    const numberErrors = await captureUncaught(async () => {
      el.getUnknownLabel = (() => 42) as unknown as (value: string) => string;
      el.value = 'yyy';
      await el.updateComplete;
      await aTimeout(0);
    });
    expect(numberErrors).to.deep.equal([]);
    expect(inputOf(el).value).to.equal('yyy');
  });
});

describe('lr-combobox appearance contrast', () => {
  it('keeps unknown-value badges, the clear button and the spinner on the trigger text color', async () => {
    const loading = await fixture<LyraCombobox>(html`
      <lr-combobox data-lr-theme-scope appearance="accent" loading><lr-option value="a">A</lr-option></lr-combobox>
    `);
    expect(getComputedStyle(part(loading, 'spinner')!).color).to.equal(getComputedStyle(inputOf(loading)).color);
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox data-lr-theme-scope appearance="accent" clearable value="zzz" style="--lr-transition-fast: 0s">
        <lr-option value="a">A</lr-option>
      </lr-combobox>
    `);
    await el.updateComplete;
    const text = getComputedStyle(inputOf(el)).color;
    expect(getComputedStyle(part(el, 'unknown-value')!).color).to.equal(text);
    expect(getComputedStyle(part(el, 'clear-button')!).color).to.equal(text);
    const clear = part(el, 'clear-button')!;
    try {
      await hoverUntilMatched(clear, 'the pointer never reached the clear button');
      await aTimeout(0);
      expect(getComputedStyle(clear).color, 'hover keeps the on-brand color').to.equal(text);
    } finally {
      await resetMouse();
    }
  });

  it('renders the tag unknown-value badge in the tag text color', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox data-lr-theme-scope multiple>
      <lr-option value="a">A</lr-option>
    </lr-combobox>`);
    el.value = ['zzz'];
    await el.updateComplete;
    const tag = part(el, 'tag')!;
    const badge = tag.querySelector<HTMLElement>('[part="unknown-value"]')!;
    expect(getComputedStyle(badge).color).to.equal(getComputedStyle(tag).color);
  });
});

describe('lr-combobox keyboard and pointer guards', () => {
  it('leaves Shift+Home and Shift+End to the text field while open', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox open>
      <lr-option value="a">Apple</lr-option><lr-option value="b">Banana</lr-option>
    </lr-combobox>`);
    const input = inputOf(el);
    key(input, 'ArrowDown');
    await el.updateComplete;
    const before = el.shadowRoot!.querySelector('[data-active]')?.getAttribute('data-value');
    for (const name of ['Home', 'End']) {
      const event = key(input, name, { shiftKey: true });
      await el.updateComplete;
      expect(event.defaultPrevented, `Shift+${name}`).to.equal(false);
      expect(el.shadowRoot!.querySelector('[data-active]')?.getAttribute('data-value')).to.equal(before);
    }
  });

  it('ignores a non-primary mousedown on the trigger', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox><lr-option value="a">A</lr-option></lr-combobox>`);
    const icon = part(el, 'expand-icon')!;
    const event = new MouseEvent('mousedown', { button: 2, bubbles: true, composed: true, cancelable: true });
    icon.dispatchEvent(event);
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(event.defaultPrevented).to.equal(false);
  });

  it('handles a mousedown whose target is a slotted text node', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox>
      <span slot="start">Go</span><lr-option value="a">A</lr-option>
    </lr-combobox>`);
    const text = el.querySelector('[slot="start"]')!.firstChild!;
    const errors = await captureUncaught(async () => {
      text.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
    });
    expect(errors).to.deep.equal([]);
    expect(el.open).to.equal(true);
  });

  it('highlights the row whose label matches the committed text when Arrow opens a commit="text" combobox', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox commit="text">
      <lr-option value="art-1">Steel bracket</lr-option><lr-option value="art-2">Steel bolt</lr-option>
    </lr-combobox>`);
    el.value = 'Steel bolt';
    await el.updateComplete;
    key(inputOf(el), 'ArrowDown');
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(el.shadowRoot!.querySelector('[data-active]')?.getAttribute('data-value')).to.equal('art-2');
  });
});

describe('lr-combobox lifecycle and visible-options', () => {
  it('drops a deferred selectedRows write on form reset and on a later value write', async () => {
    const rows: ComboboxSourceRow[] = [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }];
    const form = await fixture<HTMLFormElement>(html`<form><lr-combobox name="c" source-delay="0"></lr-combobox></form>`);
    const el = form.querySelector('lr-combobox') as LyraCombobox;
    el.source = async () => rows;
    el.selectedRows = [{ value: 'x', label: 'X' }];
    form.reset();
    el.open = true;
    await el.updateComplete;
    await settleComboboxSource(el);
    await waitUntil(() => optionRows(el).length === 2, 'the source rows arrive');
    expect(el.value, 'reset supersedes the deferred row write').to.equal('');

    const second = await fixture<LyraCombobox>(html`<lr-combobox source-delay="0"></lr-combobox>`);
    second.source = async () => rows;
    second.selectedRows = [{ value: 'x', label: 'X' }];
    second.value = 'y';
    second.open = true;
    await second.updateComplete;
    await settleComboboxSource(second);
    await waitUntil(() => optionRows(second).length === 2, 'the source rows arrive');
    expect(second.value, 'a newer value write supersedes the deferred row write').to.equal('y');
  });

  const capPx = (el: LyraCombobox): number => {
    const match = /min\((\d+(?:\.\d+)?)px/.exec(listboxOf(el).style.getPropertyValue('max-block-size'));
    return match ? Number(match[1]) : NaN;
  };

  for (const scale of [0.5, 2]) {
    it(`shows the requested number of rows under an ancestor scale(${scale})`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div style=${`transform: scale(${scale}); transform-origin: 0 0; width: 20rem;`}>
        <lr-combobox visible-options="3" positioning-strategy="absolute" open>
          ${Array.from({ length: 8 }, (_unused, index) => html`<lr-option value=${`v${index}`}>Row ${index}</lr-option>`)}
        </lr-combobox>
      </div>`);
      const el = wrapper.querySelector('lr-combobox') as LyraCombobox;
      await waitUntil(() => optionRows(el).length === 8 && Number.isFinite(capPx(el)), 'the cap is measured');
      const rowHeight = optionRows(el)[0]!.offsetHeight;
      expect(rowHeight).to.be.greaterThan(0);
      await waitUntil(
        () => capPx(el) >= rowHeight * 3 && capPx(el) < rowHeight * 3.75,
        `three rows of ${rowHeight}px got a cap of ${capPx(el)}px`,
      );
    });
  }

  it('re-measures the visible-options cap when rich row markup arrives', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox source-delay="0" visible-options="3" open></lr-combobox>`);
    el.dataSource = () => Array.from({ length: 8 }, (_unused, index) => ({
      value: `v${index}`, label: `Row ${index}`, html: `<b>Row ${index}</b><br>second<br>third`,
    }));
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="option-html"]').length === 8, 'rich rows render');
    const listbox = listboxOf(el);
    const measure = (): number => {
      const rows = optionRows(el);
      return Math.ceil(rows[3]!.getBoundingClientRect().top - listbox.getBoundingClientRect().top + listbox.scrollTop);
    };
    await waitUntil(() => Math.abs(capPx(el) - measure()) <= 1, `cap ${capPx(el)} never matched rich rows ${measure()}`);
  });
});

describe('lr-combobox closed-set attribute normalization', () => {
  it('restores declared defaults on attribute removal and rejects an unsupported placement', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox size="l" label-display="hidden"
      label-placement="start" stale-results="loading" placement="top"></lr-combobox>`);
    for (const name of ['size', 'label-display', 'label-placement', 'stale-results', 'placement']) el.removeAttribute(name);
    await el.updateComplete;
    expect([el.size, el.labelDisplay, el.labelPlacement, el.staleResults, el.placement])
      .to.deep.equal(['m', 'visible', 'top', 'keep', 'bottom']);
    el.setAttribute('placement', 'sideways');
    el.setAttribute('stale-results', 'bogus');
    await el.updateComplete;
    expect(el.placement).to.equal('bottom');
    expect(el.staleResults).to.equal('keep');
    for (const name of ['size', 'label-display', 'label-placement']) el.setAttribute(name, 'bogus');
    await el.updateComplete;
    expect([el.size, el.labelDisplay, el.labelPlacement]).to.deep.equal(['m', 'visible', 'top']);
  });
});

it('reads a forwarded option label below a form with a control named parentElement', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><input name="parentElement" hidden></form>`);
  const wrapper = document.createElement('div');
  wrapper.append('Paris');
  const picker = document.createElement('lr-combobox') as LyraCombobox;
  const option = document.createElement('lr-option') as LyraOption;
  option.value = 'a';
  option.append(document.createElement('slot'));
  picker.append(option);
  wrapper.attachShadow({ mode: 'open' }).append(picker);
  form.append(wrapper);
  await picker.updateComplete;
  expect(option.defaultLabel).to.equal('Paris');
});
