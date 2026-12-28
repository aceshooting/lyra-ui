import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-time-input.js';
import type { LyraTimeInput } from './time-input.class.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

const segment = (el: LyraTimeInput, name: string): HTMLElement =>
  el.shadowRoot!.querySelector(`[data-segment="${name}"]`)!;

const key = (target: Element, value: string, init: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, ...init }));
};

expectLocaleFallback('ar-EG', ['fieldRequired', 'timeInputEmptySegment', 'timeInputHour', 'timeInputInvalid', 'timeInputLabel', 'timeInputMinMessage', 'timeInputMinute', 'timeInputOpen', 'timeInputPopup']);

expectLocaleFallback('fa-IR', ['fieldRequired', 'timeInputHour', 'timeInputLabel', 'timeInputMinute', 'timeInputOpen', 'timeInputPopup']);

expectLocaleFallback('de-DE', ['fieldRequired', 'timeInputHour', 'timeInputLabel', 'timeInputMinute', 'timeInputOpen', 'timeInputPopup']);

expectLocaleFallback('ja-JP', ['fieldRequired', 'timeInputEmptySegment', 'timeInputHour', 'timeInputInvalid', 'timeInputLabel', 'timeInputMinute', 'timeInputOpen', 'timeInputPopup']);

describe('lr-time-input overlay stacking', () => {
  it('raises its popup to the overlay-stack index it registers with', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="09:30"></lr-time-input>`);
    await el.show();
    const index = el.style.getPropertyValue('--lr-overlay-stack-index').trim();
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    expect(index, 'the overlay stack assigned an index').to.not.equal('');
    expect(getComputedStyle(popup).zIndex).to.equal(index);
  });
});

describe('lr-time-input valueAsLocalDate and valueAsUTCDate', () => {
  it('reads local clock fields like valueAsDate and UTC clock fields on 1970-01-01, and writes both silently', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="09:30"></lr-time-input>`);
    expect(el.valueAsLocalDate!.getTime()).to.equal(el.valueAsDate!.getTime());
    expect(el.valueAsUTCDate!.toISOString()).to.equal('1970-01-01T09:30:00.000Z');
    let events = 0;
    el.addEventListener('input', () => events++);
    el.addEventListener('change', () => events++);
    el.valueAsUTCDate = new Date(Date.UTC(2026, 9, 6, 14, 5));
    const utc = el.value;
    el.valueAsLocalDate = new Date(2026, 9, 6, 7, 45);
    expect([utc, el.value, events]).to.deep.equal(['14:05', '07:45', 0]);
    el.valueAsUTCDate = null;
    expect(el.value).to.equal('');
  });
});

it('paints the selected column option with the system selection pair under forced colors', async () => {
  const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
  await el.show();
  await el.updateComplete;
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const probe = document.createElement('span');
    probe.style.cssText = 'forced-color-adjust: none; color: Highlight; background: HighlightText';
    el.shadowRoot!.append(probe);
    const selected = getComputedStyle(el.shadowRoot!.querySelector('[part~="column-item-selected"]')!);
    const expected = [getComputedStyle(probe).color, getComputedStyle(probe).backgroundColor].join('|');
    // The option's interactive transition eases into the forced pair.
    await waitUntil(() => [selected.backgroundColor, selected.color].join('|') === expected, 'the selected option takes the system pair', { timeout: 3000 });
    probe.remove();
  } finally {
    await setForcedColors('none');
  }
});

it('queues a focus() requested before the first render onto the active segment', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-time-input') as LyraTimeInput;
  el.label = 'Queued';
  host.append(el);
  el.focus();
  await el.updateComplete;
  await waitUntil(
    () => el.shadowRoot!.activeElement?.hasAttribute('data-segment') === true,
    'the queued focus reaches a segment',
  );
});

describe('lr-time-input draft, validity and overlay integrity', () => {
  it('drops the pending digit buffer when Home/End jumps a segment', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:30"></lr-time-input>`);
    key(segment(el, 'hour'), '1');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal('1');
    key(segment(el, 'hour'), 'End');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim(), 'the jumped-to bound is shown').to.equal('23');
    expect(el.value).to.equal('23:30');
    key(segment(el, 'hour'), '5');
    expect(el.value, 'the next digit starts a fresh entry').to.equal('05:30');
    key(segment(el, 'minute'), '4');
    key(segment(el, 'minute'), 'Home');
    key(segment(el, 'minute'), '7');
    expect(el.value).to.equal('05:07');
  });

  it('repaints a discarded partial draft on a same-value write after blur', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" with-clear></lr-time-input>`);
    const blank = segment(el, 'hour').textContent?.trim();
    key(segment(el, 'hour'), '0');
    key(segment(el, 'hour'), '9');
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal('09');
    expect(el.value).to.equal('');
    el.blur();
    el.value = '';
    await el.updateComplete;
    expect(segment(el, 'hour').textContent?.trim()).to.equal(blank);
    expect(el.shadowRoot!.querySelector('[part~="clear-button"]') === null, 'nothing left to clear').to.equal(true);
    expect(el.validity.badInput).to.equal(false);
  });

  it('does not mark a barred control interacted when reportValidity() runs', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input required disabled></lr-time-input>`);
    expect(el.reportValidity()).to.equal(true);
    el.disabled = false;
    await el.updateComplete;
    expect(el.validity.valueMissing).to.equal(true);
    expect(el.hasAttribute('data-invalid'), 'no user-invalid paint before any interaction').to.equal(false);
    el.readonly = true;
    el.reportValidity();
    el.readonly = false;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
  });

  it('stays open for a press inside a higher stacked popup', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-time-input id="lower" hour-format="24" value="09:00"></lr-time-input>
      <lr-time-input id="upper" hour-format="24" value="10:00"></lr-time-input>
    </div>`);
    const lower = wrapper.querySelector<LyraTimeInput>('#lower')!;
    const upper = wrapper.querySelector<LyraTimeInput>('#upper')!;
    await lower.show();
    await upper.show();
    const popup = upper.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    popup.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await lower.updateComplete;
    expect([lower.open, upper.open]).to.deep.equal([true, true]);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await upper.updateComplete;
    expect([lower.open, upper.open], 'an outside press closes the topmost popup first').to.deep.equal([true, false]);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await lower.updateComplete;
    expect(lower.open).to.equal(false);
  });

  it('projects the grid base for a step too large to express in milliseconds', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" step="1e306"></lr-time-input>`);
    await el.show();
    await el.updateComplete;
    const columns = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="column"]')];
    expect(columns.map((column) => column.querySelectorAll('[role="option"]').length)).to.deep.equal([1, 1]);
    el.step = 1 / 3;
    await el.updateComplete;
    expect(columns[0]!.querySelectorAll('[role="option"]').length, 'every whole second lies on a 1/3 s grid').to.equal(24);
  });

  it('offers seconds for a step of a day or more only when the grid base has them', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24"></lr-time-input>`);
    const columns = async (step: number, min: string): Promise<number> => {
      el.step = step;
      el.min = min;
      await el.updateComplete;
      return el.shadowRoot!.querySelectorAll('[part="column"]').length;
    };
    await el.show();
    expect([
      await columns(86_401, ''), await columns(86_401, '09:00:30'), await columns(86_399, ''),
    ]).to.deep.equal([2, 3, 3]);
  });

  it('fills the columns directly, without scanning the day, for a sub-second step whose remainder rounds just under the step', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24"></lr-time-input>`);
    // 1000 % 0.1 is 0.0999..., not 0: every whole second is still on the 0.1 ms grid.
    el.step = 0.0001;
    const internals = el as unknown as { projectPickerGrid(...args: unknown[]): void };
    const original = internals.projectPickerGrid;
    let scans = 0;
    internals.projectPickerGrid = function (this: unknown, ...args: unknown[]) {
      scans++;
      original.apply(this, args);
    };
    await el.show();
    await el.updateComplete;
    const counts = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="column"]')]
      .map((column) => column.querySelectorAll('[role="option"]').length);
    expect(counts.slice(0, 2)).to.deep.equal([24, 60]);
    expect(scans).to.equal(0);
  });

  it('keeps the hidden autofill field on the committed value after a rejected or rewritten edit', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="09:00" readonly></lr-time-input>`);
    const native = el.shadowRoot!.querySelector<HTMLInputElement>('input[data-autofill]')!;
    native.value = '10:00';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText' }));
    native.value = '11:00';
    native.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect([el.value, native.value]).to.deep.equal(['09:00', '09:00']);
    el.readonly = false;
    el.addEventListener('lr-input', () => { el.value = '09:00'; }, { once: true });
    native.value = '12:00';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText' }));
    await el.updateComplete;
    expect([el.value, native.value]).to.deep.equal(['09:00', '09:00']);
  });
});
