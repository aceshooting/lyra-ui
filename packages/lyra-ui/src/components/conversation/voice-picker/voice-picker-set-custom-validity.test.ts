import { resolvedColorIn } from '../../../../test/shadow-style.js';
import { measureListboxRow } from '../../../../test/row-style.js';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-voice-picker.js';
import type { LyraVoicePicker } from '../../lr-voice-picker.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import {
  CATALOG,
  trigger,
  input,
  previewButton,
  syntheticRow,
  supportsCustomStates,
  supportsStateSelector,
  DisabledProbe,
} from '../../../../test/voice-picker-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

// Fixtures below hand over hostile catalog rows on purpose; the one-time truncation diagnostic is expected.
expectDevWarning(collectionTruncationWarningKey('lr-voice-picker', 'catalog'));

function resolvedColor(el: LyraVoicePicker, value: string, scope: HTMLElement = el): string {
  return resolvedColorIn(scope === el ? el.shadowRoot! : scope, value);
}

describe('resting border and fill theme cssprops', () => {
  it('leaves the resting trigger border and fill at the shared tokens when the hooks are unset', async () => {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const sharedBorder = getComputedStyle(el).getPropertyValue('--lr-color-border').trim();
    const sharedFill = getComputedStyle(el).getPropertyValue('--lr-color-surface').trim();
    const borderProbe = document.createElement('div');
    borderProbe.style.color = sharedBorder;
    const fillProbe = document.createElement('div');
    fillProbe.style.color = sharedFill;
    el.shadowRoot!.append(borderProbe, fillProbe);
    const resolvedBorder = getComputedStyle(borderProbe).color;
    const resolvedFill = getComputedStyle(fillProbe).color;
    borderProbe.remove();
    fillProbe.remove();

    expect(getComputedStyle(trigger(el)).borderTopColor).to.equal(resolvedBorder);
    expect(getComputedStyle(trigger(el)).backgroundColor).to.equal(resolvedFill);
  });

  it('themes the resting trigger border and fill through component hooks', async () => {
    const el = (await fixture(html`
      <lr-voice-picker
        .catalog=${CATALOG}
        style="--lr-voice-picker-trigger-border-color: rgb(1, 2, 3); --lr-voice-picker-trigger-fill: rgb(4, 5, 6);"
      ></lr-voice-picker>
    `)) as LyraVoicePicker;
    expect(getComputedStyle(trigger(el)).borderTopColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(trigger(el)).backgroundColor).to.equal('rgb(4, 5, 6)');
  });
});

describe('hover border theme cssprop', () => {
  it('retains the resting border and changes the fill when the hover border hook is unset', async () => {
    const el = (await fixture(
      html`<lr-voice-picker data-lr-theme-scope .catalog=${CATALOG} style="--lr-transition-fast: 0s;"></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const restingBorder = getComputedStyle(trigger(el)).borderTopColor;
    const restingFill = getComputedStyle(trigger(el)).backgroundColor;
    try {
      await hoverUntilMatched(trigger(el), 'the trigger never took the pointer hover state');
      await waitUntil(
        () => getComputedStyle(trigger(el)).backgroundColor !== restingFill,
        'the trigger fill never changed under the pointer',
      );
      expect(getComputedStyle(trigger(el)).borderTopColor).to.equal(restingBorder);
    } finally {
      await resetMouse();
    }
  });

  it('themes the hovered and pressed trigger border independently of the resting border through --lr-voice-picker-trigger-hover-border-color', async () => {
    const el = (await fixture(html`
      <lr-voice-picker data-lr-theme-scope
        .catalog=${CATALOG}
        style="
          --lr-transition-fast: 0s;
          --lr-voice-picker-trigger-border-color: rgb(1, 2, 3);
          --lr-voice-picker-trigger-hover-border-color: rgb(7, 8, 9);
        "
      ></lr-voice-picker>
    `)) as LyraVoicePicker;
    expect(getComputedStyle(trigger(el)).borderTopColor).to.equal('rgb(1, 2, 3)');
    try {
      await hoverUntilMatched(trigger(el), 'the trigger never took the pointer hover state');
      await waitUntil(
        () => getComputedStyle(trigger(el)).borderTopColor === 'rgb(7, 8, 9)',
        'the trigger border never reached its themed hover color',
      );
      expect(getComputedStyle(trigger(el)).borderTopColor).to.equal('rgb(7, 8, 9)');

      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(trigger(el)).borderTopColor === 'rgb(7, 8, 9)',
        'the pressed trigger border never matched the themed hover color',
      );
    } finally {
      await resetMouse();
    }
  });
});

describe('focus halo', () => {
  it('paints no box-shadow on the trigger by default', async () => {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`,
    )) as LyraVoicePicker;
    expect(getComputedStyle(trigger(el)).boxShadow).to.equal('none');
  });

  it('paints the shared focus-halo hook on the focused trigger', async () => {
    const el = (await fixture(html`
      <lr-voice-picker
        .catalog=${CATALOG}
        style="--lr-form-control-focus-shadow: 0 0 0 3px rgb(20, 22, 24);"
      ></lr-voice-picker>
    `)) as LyraVoicePicker;
    trigger(el).focus();
    await waitUntil(
      () => getComputedStyle(trigger(el)).boxShadow.includes('rgb(20, 22, 24)'),
      'the focused trigger never painted the halo',
    );
  });
});

describe('open and synthetic stale-row theme cssprops', () => {
  it('inherits independent open and synthetic stale-row longhands from an ancestor', async () => {
    const wrapper = (await fixture(html`
      <div
        style="
          --lr-voice-picker-open-border-color: rgb(1, 2, 3);
          --lr-voice-picker-option-synthetic-border-style: dotted;
          --lr-voice-picker-option-synthetic-border-color: rgb(4, 5, 6);
          --lr-voice-picker-option-synthetic-font-style: normal;
        "
      >
        <lr-voice-picker value="retired-voice" .catalog=${CATALOG}></lr-voice-picker>
      </div>
    `)) as HTMLDivElement;
    const el = wrapper.querySelector('lr-voice-picker') as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    const stale = syntheticRow(el);
    const label = stale.querySelector('[part="option-label"]') as HTMLElement;

    await waitUntil(
      () => getComputedStyle(trigger(el)).borderTopColor === 'rgb(1, 2, 3)',
      'open trigger border never settled',
    );
    expect(getComputedStyle(trigger(el)).borderTopColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(stale).borderTopStyle).to.equal('dotted');
    expect(getComputedStyle(stale).borderTopColor).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(label).fontStyle).to.equal('normal');
  });

  it('retains the existing shared-token fallback values when no hooks are set', async () => {
    const el = (await fixture(html`
      <lr-voice-picker value="retired-voice" .catalog=${CATALOG}></lr-voice-picker>
    `)) as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    const stale = syntheticRow(el);
    const label = stale.querySelector('[part="option-label"]') as HTMLElement;
    const expectedBrand = resolvedColor(el, 'var(--lr-color-brand)');

    await waitUntil(
      () => getComputedStyle(trigger(el)).borderTopColor === expectedBrand,
      'open trigger border never settled to brand token',
    );
    expect(getComputedStyle(trigger(el)).borderTopColor).to.equal(expectedBrand);
    expect(getComputedStyle(stale).borderTopStyle).to.equal('dashed');
    expect(getComputedStyle(stale).borderTopColor).to.equal(
      resolvedColor(el, 'var(--lr-color-border)', stale),
    );
    expect(getComputedStyle(label).fontStyle).to.equal('italic');
  });

  it('keeps one picker instance’s hooks from changing a sibling instance', async () => {
    const wrapper = (await fixture(html`
      <div>
        <lr-voice-picker
          style="
            --lr-voice-picker-open-border-color: rgb(1, 2, 3);
            --lr-voice-picker-option-synthetic-border-style: dotted;
            --lr-voice-picker-option-synthetic-border-color: rgb(4, 5, 6);
            --lr-voice-picker-option-synthetic-font-style: normal;
          "
          value="retired-voice"
          .catalog=${CATALOG}
        ></lr-voice-picker>
        <lr-voice-picker value="retired-voice" .catalog=${CATALOG}></lr-voice-picker>
      </div>
    `)) as HTMLDivElement;
    const pickers = Array.from(wrapper.querySelectorAll('lr-voice-picker'));
    const themed = pickers[0]!;
    const defaulted = pickers[1]!;
    themed.open = true;
    defaulted.open = true;
    await Promise.all([themed.updateComplete, defaulted.updateComplete]);
    const themedStale = syntheticRow(themed);
    const defaultedStale = syntheticRow(defaulted);
    const themedLabel = themedStale.querySelector('[part="option-label"]') as HTMLElement;
    const defaultedLabel = defaultedStale.querySelector('[part="option-label"]') as HTMLElement;
    const expectedDefaultBrand = resolvedColor(defaulted, 'var(--lr-color-brand)');

    await waitUntil(
      () =>
        getComputedStyle(trigger(themed)).borderTopColor === 'rgb(1, 2, 3)' &&
        getComputedStyle(trigger(defaulted)).borderTopColor === expectedDefaultBrand,
      'open trigger borders never settled',
    );
    expect(getComputedStyle(trigger(themed)).borderTopColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(themedStale).borderTopStyle).to.equal('dotted');
    expect(getComputedStyle(themedStale).borderTopColor).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(themedLabel).fontStyle).to.equal('normal');
    expect(getComputedStyle(trigger(defaulted)).borderTopColor).to.equal(expectedDefaultBrand);
    expect(getComputedStyle(defaultedStale).borderTopStyle).to.equal('dashed');
    expect(getComputedStyle(defaultedStale).borderTopColor).to.equal(
      resolvedColor(defaulted, 'var(--lr-color-border)', defaultedStale),
    );
    expect(getComputedStyle(defaultedLabel).fontStyle).to.equal('italic');
  });
});

describe('row state feedback on the already-selected option', () => {
  const THREE_VOICES = ['alloy', 'verse', 'sage'];


  const openWithSelectedMiddleRow = async (): Promise<LyraVoicePicker> => {
    const el = (await fixture(html`
      <lr-voice-picker data-lr-theme-scope
        value="verse"
        .catalog=${THREE_VOICES}
        style="--lr-transition-fast: 0s; --lr-voice-picker-option-active-bg: rgb(1, 2, 3);"
      ></lr-voice-picker>
    `)) as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    // The listbox is placed by the Floating UI positioner a tick after the open render, so a
    // getBoundingClientRect() taken before that points the pointer at the pre-placement box.
    await waitUntil(() => {
      const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]');
      return listbox !== null && listbox.style.left !== '' && listbox.getBoundingClientRect().height > 0;
    }, 'the listbox was never placed');
    return el;
  };

  it('keeps the active-descendant highlight visible after arrowing onto the selected row', async () => {
    const el = await openWithSelectedMiddleRow();
    // Driven through the component's own ArrowDown handling rather than by hand-stamping
    // [data-active], so this covers the rendered aria-activedescendant highlight itself.
    for (const key of ['ArrowUp', 'ArrowDown']) {
      trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await el.updateComplete;
    }
    const active = el.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-active]');
    expect(active?.getAttribute('aria-selected'), 'arrowing reached the selected row').to.equal('true');
    expect(
      getComputedStyle(active!).backgroundColor,
      'aria-activedescendant highlight on the selected row',
    ).to.equal('rgb(1, 2, 3)');
  });

  const measureRow = (pick: (rows: HTMLElement[]) => HTMLElement) =>
    measureListboxRow(openWithSelectedMiddleRow, pick);

  it('hovers and presses the selected row exactly like an unselected one', async function () {
    const control = await measureRow((rows) => rows.find((row) => row.getAttribute('aria-selected') !== 'true')!);
    const selected = await measureRow((rows) => rows.find((row) => row.getAttribute('aria-selected') === 'true')!);
    expect(control.hover, 'an unselected row hovers to the row tint').to.equal('rgb(1, 2, 3)');
    expect(selected.hover, 'hovered selected row').to.equal(control.hover);
    // Compared against the unselected row rather than asserted absolutely: an option cancels its own
    // mousedown, and Firefox suppresses :active for a cancelled activation while Chromium keeps it.
    // Equality is the contract either way -- the selected row must not be the only one without
    // pressed feedback.
    expect(selected.press, 'pressed selected row').to.equal(control.press);
  });
});

describe('shared catalog-picker native event relays', () => {
  async function expectFocusContract(
    wrapper: HTMLElement,
    el: LyraVoicePicker,
    control: HTMLElement,
  ): Promise<void> {
    const before = document.createElement('button');
    const after = document.createElement('button');
    wrapper.prepend(before);
    wrapper.append(after);
    const nativeEvents: FocusEvent[] = [];
    const aliases: string[] = [];
    wrapper.addEventListener('focus', (event) => nativeEvents.push(event as FocusEvent));
    wrapper.addEventListener('blur', (event) => nativeEvents.push(event as FocusEvent));
    wrapper.addEventListener('lr-focus', () => aliases.push('lr-focus'));
    wrapper.addEventListener('lr-blur', () => aliases.push('lr-blur'));

    before.focus();
    control.focus();
    after.focus();

    expect(nativeEvents.map((event) => event.type)).to.deep.equal(['focus', 'blur']);
    expect(nativeEvents.every((event) => event instanceof FocusEvent)).to.be.true;
    expect(nativeEvents.every((event) => event.target === el && event.bubbles && event.composed)).to.be.true;
    expect(nativeEvents[0]!.relatedTarget === before).to.be.true;
    expect(nativeEvents[1]!.relatedTarget === after).to.be.true;
    // v9 dropped the v8 lr-focus/lr-blur compatibility aliases -- only the native pair remains.
    expect(aliases).to.deep.equal([]);
  }

  it('relays exactly one native focus/blur pair, and never lr-focus/lr-blur, in both modes', async () => {
    const closedWrapper = await fixture<HTMLElement>(html`
      <div><lr-voice-picker .catalog=${CATALOG}></lr-voice-picker></div>
    `);
    const closed = closedWrapper.querySelector('lr-voice-picker') as LyraVoicePicker;
    await expectFocusContract(closedWrapper, closed, trigger(closed));

    const freeWrapper = await fixture<HTMLElement>(html`<div><lr-voice-picker></lr-voice-picker></div>`);
    const free = freeWrapper.querySelector('lr-voice-picker') as LyraVoicePicker;
    await expectFocusContract(freeWrapper, free, input(free));
  });

  it('preserves the free-text InputEvent payload without a shadow duplicate', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-voice-picker></lr-voice-picker></div>`);
    const el = wrapper.querySelector('lr-voice-picker') as LyraVoicePicker;
    const control = input(el);
    const events: InputEvent[] = [];
    wrapper.addEventListener('input', (event) => events.push(event as InputEvent));

    control.value = 'a';
    control.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        composed: true,
        data: 'a',
        inputType: 'insertText',
        isComposing: true,
      }),
    );

    expect(events).to.have.lengthOf(1);
    expect(events[0] instanceof InputEvent).to.be.true;
    expect(events[0]!.target === el && events[0]!.bubbles && events[0]!.composed).to.be.true;
    expect(events[0]!.data).to.equal('a');
    expect(events[0]!.inputType).to.equal('insertText');
    expect(events[0]!.isComposing).to.be.true;
  });
});

describe('size', () => {
  it('defaults to the shared medium tier and reflects plain-HTML size assignments', async () => {
    const defaultPicker = (await fixture(
      html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`
    )) as LyraVoicePicker;
    expect(defaultPicker.size).to.equal('m');

    const smallPicker = (await fixture(
      html`<lr-voice-picker size="s" .catalog=${CATALOG}></lr-voice-picker>`
    )) as LyraVoicePicker;
    expect(smallPicker.size).to.equal('s');
    expect(smallPicker.getAttribute('size')).to.equal('s');
  });

  it('renders both picker modes on the shared six-tier control-height ladder', async () => {
    const expected: Record<string, string> = {
      '2xs': '20px',
      xs: '24px',
      s: '32px',
      m: '36px',
      l: '40px',
      xl: '56px',
    };

    for (const [size, height] of Object.entries(expected)) {
      const closed = (await fixture(
        html`<lr-voice-picker size=${size} .catalog=${CATALOG}></lr-voice-picker>`
      )) as LyraVoicePicker;
      const freeText = (await fixture(
        html`<lr-voice-picker size=${size}></lr-voice-picker>`
      )) as LyraVoicePicker;
      const combobox = freeText.shadowRoot!.querySelector('[part="combobox"]') as HTMLElement;
      expect(getComputedStyle(trigger(closed)).minBlockSize, `closed size=${size}`).to.equal(height);
      expect(getComputedStyle(combobox).minBlockSize, `free-text size=${size}`).to.equal(height);
    }
  });

  it('accepts small/medium/large as rendered aliases of s/m/l', async () => {
    const heightAt = async (size: string): Promise<string> => {
      const el = (await fixture(
        html`<lr-voice-picker size=${size} .catalog=${CATALOG}></lr-voice-picker>`
      )) as LyraVoicePicker;
      return getComputedStyle(trigger(el)).minBlockSize;
    };

    expect(await heightAt('small')).to.equal(await heightAt('s'));
    expect(await heightAt('medium')).to.equal(await heightAt('m'));
    expect(await heightAt('large')).to.equal(await heightAt('l'));
    expect(await heightAt('small')).to.not.equal(await heightAt('m'));
  });

  it('keeps compact preview actions at the hit-area floor and grows them with large tiers', async () => {
    const compact = (await fixture(
      html`<lr-voice-picker size="2xs" value="alloy" .catalog=${CATALOG}></lr-voice-picker>`
    )) as LyraVoicePicker;
    const extraLarge = (await fixture(
      html`<lr-voice-picker size="xl" value="alloy" .catalog=${CATALOG}></lr-voice-picker>`
    )) as LyraVoicePicker;

    expect(getComputedStyle(previewButton(compact)).blockSize).to.equal('36px');
    expect(getComputedStyle(previewButton(extraLarge)).blockSize).to.equal('56px');
  });
});

describe('touched state — blur guard against platform-forced blur', () => {
  it('does not mark touched from a blur caused by the trigger itself becoming disabled', async () => {
    // Regression test for the same disabled-forced-blur behavior (see lr-input's identical fix).
    // The browser force-blurs a focused native control when it becomes disabled -- not a user
    // interaction -- so onControlBlur() unconditionally marking `touched = true` for it could reenter an
    // in-flight update and trip Lit's dev-mode "scheduled an update after an update completed"
    // warning for a state flip nothing observable needed (a disabled control is barred from
    // validation regardless). Proven observably here: re-enabling afterwards must still see the
    // field as untouched, not retroactively user-invalid from a blur the user never caused.
    const el = (await fixture(
      html`<lr-voice-picker required .catalog=${CATALOG}></lr-voice-picker>`
    )) as LyraVoicePicker;
    const isTouched = () => (el as unknown as { touched: boolean }).touched;
    trigger(el).focus();
    await new Promise((resolve) => setTimeout(resolve, 0));

    el.disabled = true;
    expect(isTouched(), 'a disable-forced blur must not mark touched').to.be.false;
    await el.updateComplete;
    el.disabled = false;
    await el.updateComplete;
    expect(isTouched(), 'still not touched after re-enabling').to.be.false;

    // A genuine user-driven blur (not caused by disablement) still marks touched, unchanged.
    trigger(el).dispatchEvent(new Event('blur', { bubbles: true }));
    expect(isTouched(), 'a real blur still marks touched').to.be.true;
  });

  it('does not mark touched from a blur caused by the free-text combobox input itself becoming disabled', async () => {
    // Same regression, for the free-text mode's internal <input> (onControlBlur).
    const el = (await fixture(html`<lr-voice-picker allow-custom required></lr-voice-picker>`)) as LyraVoicePicker;
    const isTouched = () => (el as unknown as { touched: boolean }).touched;
    input(el).focus();
    await new Promise((resolve) => setTimeout(resolve, 0));

    el.disabled = true;
    expect(isTouched(), 'a disable-forced blur must not mark touched').to.be.false;
    await el.updateComplete;
    el.disabled = false;
    await el.updateComplete;
    expect(isTouched(), 'still not touched after re-enabling').to.be.false;

    input(el).dispatchEvent(new Event('blur', { bubbles: true }));
    expect(isTouched(), 'a real blur still marks touched').to.be.true;
  });
});

// -- Keyboard, pointer, focus and slot contracts ----------------------------
// Closed-dropdown mode (a non-empty catalog with allow-custom unset) drives the trigger button;
// setting allow-custom switches the same component to the free-text combobox input.

describe('closed-dropdown keyboard contract', () => {
  const open = async (el: LyraVoicePicker): Promise<void> => {
    trigger(el).focus();
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await el.updateComplete;
  };
  const press = async (el: LyraVoicePicker, key: string): Promise<KeyboardEvent> => {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    trigger(el).dispatchEvent(event);
    await el.updateComplete;
    return event;
  };
  const active = (el: LyraVoicePicker): number => (el as unknown as { activeIndex: number }).activeIndex;

  it('ArrowDown opens the closed listbox, then walks down and clamps at the last row', async () => {
    const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
    expect(el.open).to.be.false;
    await open(el);
    expect(el.open).to.be.true;
    expect(active(el)).to.equal(-1);
    await press(el, 'ArrowDown');
    expect(active(el)).to.equal(0);
    await press(el, 'ArrowDown');
    expect(active(el)).to.equal(1);
    await press(el, 'ArrowDown');
    expect(active(el), 'clamps at rows.length - 1').to.equal(1);
  });

  it('ArrowUp opens the closed listbox, then walks up and clamps at the first row', async () => {
    const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await el.updateComplete;
    expect(el.open, 'ArrowUp on a closed picker opens it rather than moving').to.be.true;
    await press(el, 'End');
    expect(active(el)).to.equal(1);
    await press(el, 'ArrowUp');
    expect(active(el)).to.equal(0);
    await press(el, 'ArrowUp');
    expect(active(el), 'clamps at 0').to.equal(0);
  });

  it('Home and End jump to the first and last row, and only while open', async () => {
    const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
    const closed = await press(el, 'Home');
    expect(closed.defaultPrevented, 'Home is inert while closed').to.be.false;
    expect(el.open).to.be.false;
    await open(el);
    const end = await press(el, 'End');
    expect(end.defaultPrevented).to.be.true;
    expect(active(el)).to.equal(1);
    const home = await press(el, 'Home');
    expect(home.defaultPrevented).to.be.true;
    expect(active(el)).to.equal(0);
  });

  it('Enter and Space commit the active row, and close without committing when there is none', async () => {
    const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
    await open(el);
    const dismissed = await press(el, 'Enter');
    expect(dismissed.defaultPrevented).to.be.true;
    expect(el.open, 'Enter with no active row just closes').to.be.false;
    expect(el.value).to.equal('');

    await open(el);
    await press(el, 'ArrowDown');
    const changed = oneEvent(el, 'lr-change');
    const committed = await press(el, ' ');
    expect(committed.defaultPrevented).to.be.true;
    expect((await changed).detail).to.deep.equal({
      value: 'alloy',
      inCatalog: true,
    });
    expect(el.value).to.equal('alloy');
    expect(el.open).to.be.false;
  });

  it('Escape closes an open listbox and is inert while already closed', async () => {
    const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
    const inert = await press(el, 'Escape');
    expect(inert.defaultPrevented).to.be.false;
    await open(el);
    const dismiss = await press(el, 'Escape');
    expect(dismiss.defaultPrevented).to.be.true;
    expect(el.open).to.be.false;
  });

  it('ignores an unhandled key entirely', async () => {
    const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
    await open(el);
    const tab = await press(el, 'Tab');
    expect(tab.defaultPrevented).to.be.false;
    expect(el.open).to.be.true;
  });
});

describe('free-text keyboard contract', () => {
  const freeText = (): Promise<LyraVoicePicker> =>
    fixture(html`<lr-voice-picker .catalog=${CATALOG} allow-custom></lr-voice-picker>`) as Promise<LyraVoicePicker>;
  const press = async (el: LyraVoicePicker, key: string): Promise<KeyboardEvent> => {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    input(el).dispatchEvent(event);
    await el.updateComplete;
    return event;
  };
  const active = (el: LyraVoicePicker): number => (el as unknown as { activeIndex: number }).activeIndex;

  it('ArrowDown/ArrowUp open the suggestion list before they move within it', async () => {
    const el = await freeText();
    expect(el.open).to.be.false;
    await press(el, 'ArrowDown');
    expect(el.open).to.be.true;
    await press(el, 'ArrowDown');
    expect(active(el)).to.equal(0);
    await press(el, 'ArrowUp');
    expect(active(el)).to.equal(0);

    const second = await freeText();
    await press(second, 'ArrowUp');
    expect(second.open, 'ArrowUp also opens from closed').to.be.true;
  });

  it('Home and End bound the active suggestion while open', async () => {
    const el = await freeText();
    const closed = await press(el, 'End');
    expect(closed.defaultPrevented).to.be.false;
    await press(el, 'ArrowDown');
    const end = await press(el, 'End');
    expect(end.defaultPrevented).to.be.true;
    expect(active(el)).to.equal(1);
    const home = await press(el, 'Home');
    expect(home.defaultPrevented).to.be.true;
    expect(active(el)).to.equal(0);
  });

  it('Enter commits the typed text and Escape restores the committed label', async () => {
    const el = await freeText();
    input(el).value = 'custom-voice';
    input(el).dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const changed = oneEvent(el, 'lr-change');
    const commit = await press(el, 'Enter');
    expect(commit.defaultPrevented).to.be.true;
    expect((await changed).detail).to.deep.equal({
      value: 'custom-voice',
      inCatalog: false,
    });

    input(el).dispatchEvent(new Event('focus', { bubbles: true }));
    await el.updateComplete;
    input(el).value = 'half-typed';
    input(el).dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const escape = await press(el, 'Escape');
    expect(escape.defaultPrevented).to.be.true;
    expect(el.open).to.be.false;
    expect(input(el).value, 'Escape reverts to the committed value').to.equal('custom-voice');
  });

  it('Enter and Escape are inert while the list is closed', async () => {
    const el = await freeText();
    const enter = await press(el, 'Enter');
    const escape = await press(el, 'Escape');
    expect(enter.defaultPrevented).to.be.false;
    expect(escape.defaultPrevented).to.be.false;
  });
});

describe('validity custom states', () => {
  it('publishes required/optional and valid/invalid, matchable with :state()', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-voice-picker label="Voice" .catalog=${CATALOG}></lr-voice-picker>`
    )) as LyraVoicePicker;
    await el.updateComplete;
    expect(el.matches(':state(optional)'), 'pristine and not required').to.be.true;
    expect(el.matches(':state(required)')).to.be.false;
    expect(el.matches(':state(valid)')).to.be.true;
    expect(el.matches(':state(invalid)')).to.be.false;

    el.required = true;
    await el.updateComplete;
    expect(el.matches(':state(required)')).to.be.true;
    expect(el.matches(':state(optional)')).to.be.false;
    expect(el.matches(':state(invalid)')).to.be.true;
    expect(el.matches(':state(valid)')).to.be.false;

    el.value = 'verse';
    await el.updateComplete;
    expect(el.matches(':state(valid)')).to.be.true;
    expect(el.matches(':state(invalid)')).to.be.false;
  });

  it('withholds user-valid/user-invalid until the user has actually interacted', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-voice-picker label="Voice" required .catalog=${CATALOG}></lr-voice-picker>`
    )) as LyraVoicePicker;
    await el.updateComplete;
    // A pristine required picker really is invalid -- but painting it red before the user has done
    // anything is hostile, which is exactly what the user-* pair exists to prevent.
    expect(el.matches(':state(invalid)')).to.be.true;
    expect(el.matches(':state(user-invalid)')).to.be.false;
    expect(el.matches(':state(user-valid)')).to.be.false;

    trigger(el).focus();
    trigger(el).blur();
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)')).to.be.true;
    expect(el.matches(':state(user-valid)')).to.be.false;

    el.value = 'verse';
    await el.updateComplete;
    expect(el.matches(':state(user-valid)')).to.be.true;
    expect(el.matches(':state(user-invalid)')).to.be.false;
  });

  it('counts a reportValidity() call — what a submit attempt runs — as interaction', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-voice-picker label="Voice" required .catalog=${CATALOG}></lr-voice-picker>`
    )) as LyraVoicePicker;
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)')).to.be.false;
    el.reportValidity();
    expect(el.matches(':state(user-invalid)'), 'synchronously, not on the next Lit update').to.be.true;
  });

  it('goes pristine again after a form reset', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const form = await fixture<HTMLFormElement>(
      html`<form>
        <lr-voice-picker name="voice" label="Voice" required .catalog=${CATALOG}></lr-voice-picker>
      </form>`
    );
    const el = form.querySelector('lr-voice-picker') as LyraVoicePicker;
    await el.updateComplete;
    el.reportValidity();
    expect(el.matches(':state(user-invalid)')).to.be.true;
    form.reset();
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)')).to.be.false;
    expect(el.matches(':state(invalid)'), 'still invalid, just no longer "the user saw it"').to.be.true;
  });
});

describe('setCustomValidity()', () => {
  it('treats a nullish custom-validity message as a request to clear it', async () => {
    const el = (await fixture(
      html`<lr-voice-picker label="Voice" .catalog=${CATALOG}></lr-voice-picker>`
    )) as LyraVoicePicker;
    el.setCustomValidity('Rejected by the server.');
    expect(el.validity.customError).to.be.true;

    (el as unknown as { setCustomValidity(message: string | null | undefined): void }).setCustomValidity(undefined);
    expect(el.validity.customError).to.be.false;
    expect(el.validationMessage).to.equal('');
  });

  it('blocks form submission with a consumer-supplied error, and reports it as validationMessage', async () => {
    const form = await fixture<HTMLFormElement>(
      html`<form>
        <lr-voice-picker name="voice" label="Voice" .catalog=${CATALOG}></lr-voice-picker>
      </form>`
    );
    const el = form.querySelector('lr-voice-picker') as LyraVoicePicker;
    await el.updateComplete;
    let submits = 0;
    // Registered before any requestSubmit() below, so a successful submission can never navigate
    // the test page.
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submits += 1;
    });
    expect(el.checkValidity(), 'valid before the custom error').to.be.true;

    el.setCustomValidity('That voice is no longer offered.');
    expect(el.validity.customError).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal('That voice is no longer offered.');
    expect(form.checkValidity()).to.be.false;
    form.requestSubmit();
    expect(submits, 'a custom error blocks submission').to.equal(0);

    el.setCustomValidity('');
    expect(el.validity.customError).to.be.false;
    expect(el.validationMessage).to.equal('');
    form.requestSubmit();
    expect(submits, 'submission is unblocked once the custom error is cleared').to.equal(1);
  });

  it('keeps a custom error through an intrinsic revalidation', async () => {
    const el = (await fixture(
      html`<lr-voice-picker label="Voice" required .catalog=${CATALOG}></lr-voice-picker>`
    )) as LyraVoicePicker;
    await el.updateComplete;
    el.setCustomValidity('Rejected by the server.');
    expect(el.validity.customError).to.be.true;

    // Committing a value re-runs updateValidity() -- the traffic that would otherwise wipe the
    // consumer's error out on every change.
    el.value = 'verse';
    await el.updateComplete;
    expect(el.validity.valueMissing, 'the intrinsic error cleared').to.be.false;
    expect(el.validity.customError, 'the custom error survived the recomputation').to.be.true;
    expect(el.validationMessage).to.equal('Rejected by the server.');
    expect(el.checkValidity()).to.be.false;
  });

  it('keeps a custom error across a form reset, matching native setCustomValidity semantics', async () => {
    // Native `form.reset()` restores a control's value and pristine-ness, but never clears a
    // consumer-set custom error -- only another `setCustomValidity('')` does. This control matches.
    const form = await fixture<HTMLFormElement>(
      html`<form>
        <lr-voice-picker name="voice" label="Voice" value="verse" .catalog=${CATALOG}></lr-voice-picker>
      </form>`
    );
    const el = form.querySelector('lr-voice-picker') as LyraVoicePicker;
    await el.updateComplete;
    el.value = 'alloy';
    el.setCustomValidity('That voice is not enabled for your account.');

    form.reset();
    await el.updateComplete;
    expect(el.value, 'the reset restored the declarative default').to.equal('verse');
    expect(el.validity.customError, 'the custom error outlives the reset').to.be.true;
    expect(el.validationMessage).to.equal('That voice is not enabled for your account.');
    expect(el.checkValidity()).to.be.false;
  });

  it('restores the computed validity when a custom error is cleared, rather than forcing the control valid', async () => {
    const el = (await fixture(
      html`<lr-voice-picker label="Voice" required .catalog=${CATALOG}></lr-voice-picker>`
    )) as LyraVoicePicker;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'required and empty to begin with').to.be.true;

    el.setCustomValidity('Rejected by the server.');
    expect(el.validity.customError).to.be.true;

    el.setCustomValidity('');
    expect(el.validity.customError).to.be.false;
    expect(el.validity.valueMissing, 'an empty required picker still has no value').to.be.true;
    expect(el.checkValidity(), 'clearing the custom error must not force the control valid').to.be.false;
    expect(el.validationMessage.length, 'the intrinsic message is republished').to.be.greaterThan(0);
  });

  it('publishes a custom error through the validity custom states', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-voice-picker label="Voice" .catalog=${CATALOG} value="verse"></lr-voice-picker>`
    )) as LyraVoicePicker;
    await el.updateComplete;
    expect(el.matches(':state(valid)'), 'valid before the custom error').to.be.true;

    el.setCustomValidity('Rejected by the server.');
    expect(el.matches(':state(invalid)'), 'synchronously, not on the next Lit update').to.be.true;
    expect(el.matches(':state(valid)')).to.be.false;
    expect(el.matches(':state(user-invalid)'), 'still pristine until the user has a turn').to.be.false;

    el.reportValidity();
    expect(el.matches(':state(user-invalid)'), 'a reported validation counts as interaction').to.be.true;

    el.setCustomValidity('');
    expect(el.matches(':state(valid)')).to.be.true;
    expect(el.matches(':state(user-valid)')).to.be.true;
    expect(el.matches(':state(user-invalid)')).to.be.false;
  });
});

customElements.define('test-voice-picker-disabled-probe', DisabledProbe);
