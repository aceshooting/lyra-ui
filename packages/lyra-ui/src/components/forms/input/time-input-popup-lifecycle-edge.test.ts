import { resolvedMaxInlineSizeInShadow as resolvedInShadow } from '../../../../test/shadow-style.js';
import { settleEnterSubmission } from '../../../../test/contracts/enter-submit.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-time-input.js';
import type { LyraTimeInput } from './time-input.class.js';

const segment = (el: LyraTimeInput, name: string): HTMLElement =>
  el.shadowRoot!.querySelector(`[data-segment="${name}"]`)!;

const key = (target: Element, value: string, init: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, ...init }));
};

expectLocaleFallback('ar-EG', ['fieldRequired', 'timeInputEmptySegment', 'timeInputHour', 'timeInputInvalid', 'timeInputLabel', 'timeInputMinMessage', 'timeInputMinute', 'timeInputOpen', 'timeInputPopup']);

expectLocaleFallback('fa-IR', ['fieldRequired', 'timeInputHour', 'timeInputLabel', 'timeInputMinute', 'timeInputOpen', 'timeInputPopup']);

expectLocaleFallback('de-DE', ['fieldRequired', 'timeInputHour', 'timeInputLabel', 'timeInputMinute', 'timeInputOpen', 'timeInputPopup']);

expectLocaleFallback('ja-JP', ['fieldRequired', 'timeInputEmptySegment', 'timeInputHour', 'timeInputInvalid', 'timeInputLabel', 'timeInputMinute', 'timeInputOpen', 'timeInputPopup']);

describe('lr-time-input popup and lifecycle edge cases', () => {
  it('supports direct assignment to the open and step accessors', async () => {
    // A direct property assignment bypasses the attribute converter's own positive-number guard,
    // so the accessor's own fallback must still catch a non-positive value.
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    el.step = -5;
    expect(el.step).to.equal(60);

    // Setting `open` directly before the element has ever connected/updated takes the silent
    // (non-announcing) path: no lr-show/lr-after-show fires, unlike show().
    const detached = document.createElement('lr-time-input') as LyraTimeInput;
    let sawShow = false;
    detached.addEventListener('lr-show', () => { sawShow = true; });
    try {
      detached.open = true;
      document.body.append(detached);
      await detached.updateComplete;
      expect(detached.open).to.equal(true);
      expect(sawShow, 'no announced show event before the element ever connected/updated').to.equal(false);
    } finally {
      detached.remove();
    }
  });

  it('announces show/after-show when the open property is assigned directly on an already-mounted control', async () => {
    // Unlike the pre-connect direct-assignment case above, this element is already connected and
    // has already completed its first update, so the `open` setter's own
    // `this.isConnected && this.hasUpdated` announce guard evaluates true here.
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
    const afterShow = oneEvent(el, 'lr-after-show');
    el.open = true;
    await afterShow;
    expect(el.open).to.equal(true);
  });

  it('skips overlay activation when the host reports disconnected at update-flush time', async () => {
    // `activatePopup()` guards on `this.isConnected` to avoid wiring a positioner/light-dismiss
    // listener for a host that is no longer in the document by the time its scheduled update
    // flushes. Overriding the accessor (rather than actually removing the element, which would
    // also run disconnectedCallback's own forceClose) isolates that one guard.
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
    Object.defineProperty(el, 'isConnected', { configurable: true, get: () => false });
    try {
      await el.show();
      expect(el.open, 'the open flag itself still flips').to.equal(true);
      const popup = el.shadowRoot!.querySelector('[part="popup"]')!;
      expect(popup.hasAttribute('data-hidden'), 'render still reflects the open state').to.equal(false);
      expect((popup as HTMLElement).style.left, 'nothing places the popup').to.equal('');
    } finally {
      delete (el as unknown as { isConnected?: unknown }).isConnected;
    }
  });

  it('commits the same value string regardless of whether value or step is assigned first', async () => {
    const valueFirst = document.createElement('lr-time-input') as LyraTimeInput;
    valueFirst.value = '14:30';
    valueFirst.step = 1;
    document.body.append(valueFirst);
    await valueFirst.updateComplete;

    const stepFirst = document.createElement('lr-time-input') as LyraTimeInput;
    stepFirst.step = 1;
    stepFirst.value = '14:30';
    document.body.append(stepFirst);
    await stepFirst.updateComplete;

    try {
      expect(valueFirst.value).to.equal('14:30:00');
      expect(stepFirst.value).to.equal('14:30:00');
      expect(valueFirst.value).to.equal(stepFirst.value);
    } finally {
      valueFirst.remove();
      stepFirst.remove();
    }
  });

  it('recomputes seconds in both step directions and rehomes focus when a segment disappears', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input hour-format="24" step="60" value="09:30"></lr-time-input>
    `);
    expect(el.shadowRoot!.querySelector('[data-segment="second"]') === null).to.be.true;

    el.step = 30;
    await el.updateComplete;
    const second = segment(el, 'second');
    second.focus();
    expect(el.shadowRoot!.activeElement === second).to.be.true;

    el.step = 60;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-segment="second"]') === null).to.be.true;
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['segment']).to.equal('hour');

    el.step = 30;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-segment="second"]')).not.to.equal(null);
  });

  it('reconnects a forced-closed popup with property, DOM, ARIA, and custom state in agreement', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div><lr-time-input value="09:30"></lr-time-input></div>
    `);
    const el = host.querySelector('lr-time-input') as LyraTimeInput;
    await el.show();
    await el.updateComplete;
    expect(el.matches(':state(open)')).to.equal(true);

    el.remove();
    host.append(el);
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLElement>('[part="input"]')!;
    const expand = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-button"]')!;
    const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    expect(el.matches(':state(open)')).to.equal(false);
    expect(input.hasAttribute('aria-expanded')).to.equal(false);
    expect(expand.getAttribute('aria-expanded')).to.equal('false');
    expect(popup.hasAttribute('data-hidden')).to.equal(true);
  });

  it('preserves every partial-edit tuple across adoption and reconnect', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const cases: Array<{ name: 'hour' | 'minute' | 'second' | 'dayPeriod'; step?: number }> = [
      { name: 'hour' },
      { name: 'minute' },
      { name: 'second', step: 30 },
      { name: 'dayPeriod' },
    ];

    for (const entry of cases) {
      const el = document.createElement('lr-time-input') as LyraTimeInput;
      el.hourFormat = entry.name === 'dayPeriod' ? '12' : '24';
      if (entry.step) el.step = entry.step;
      document.body.append(el);
      await el.updateComplete;
      key(segment(el, entry.name), entry.name === 'dayPeriod' ? 'p' : '1');
      await el.updateComplete;
      const beforeText = segment(el, entry.name).textContent?.trim();
      expect(el.value, entry.name).to.equal('');
      expect(el.validity.badInput, entry.name).to.equal(true);

      el.remove();
      frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(el));
      await el.updateComplete;
      const expectedText = entry.name === 'dayPeriod' ? beforeText : '01';
      expect(segment(el, entry.name).textContent?.trim(), entry.name).to.equal(expectedText);
      expect(el.value, entry.name).to.equal('');
      expect(el.validity.badInput, entry.name).to.equal(true);
      el.remove();
    }
  });

  it('ignores a superseded show/hide transition instead of emitting a stale after-event', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input style="--show-duration: 0.001ms; --hide-duration: 0.001ms"></lr-time-input>`,
    );
    const events: string[] = [];
    el.addEventListener('lr-after-show', () => events.push('after-show'));
    el.addEventListener('lr-after-hide', () => events.push('after-hide'));
    const showPromise = el.show();
    const hidePromise = el.hide();
    await Promise.all([showPromise, hidePromise]);
    expect(el.open).to.equal(false);
    expect(events, 'the superseded show transition never announces').to.deep.equal(['after-hide']);
  });

  it('repositions the popup when placement or distance changes while open', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00" style="inline-size: 24rem"></lr-time-input>`);
    await el.show();
    const box = (part: string): DOMRect => el.shadowRoot!.querySelector(`[part~="${part}"]`)!.getBoundingClientRect();
    expect(box('popup').left).to.be.closeTo(box('time-input').left, 1);
    const top = box('popup').top;
    el.placement = 'bottom-end';
    await waitUntil(() => Math.abs(box('popup').right - box('time-input').right) <= 1, 'the popup did not move to the end edge');
    el.distance = 24;
    await waitUntil(() => Math.abs(box('popup').top - top - 24) <= 1, 'the popup did not take the distance');
    expect(el.open).to.equal(true);
    await el.hide();
  });

  it('recovers focus to a valid segment if the active one no longer exists after a format change', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="12" value="09:30"></lr-time-input>`);
    segment(el, 'dayPeriod').focus();
    expect((el.shadowRoot!.activeElement) === (segment(el, 'dayPeriod'))).to.equal(true);
    let focusRelays = 0;
    let blurRelays = 0;
    el.addEventListener('focus', () => focusRelays++);
    el.addEventListener('blur', () => blurRelays++);

    el.setAttribute('hour-format', '24');
    await el.updateComplete;
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['segment'],
      'falls back to a segment that still exists',
    ).to.equal('hour');
    expect(focusRelays, 'logical focus continuity does not emit another focus event').to.equal(0);
    expect(blurRelays, 'logical focus continuity does not emit a blur event').to.equal(0);
  });

  it('does not reclaim foreign focus when a controlled format change removes a segment', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-time-input hour-format="12" value="09:30"></lr-time-input>
        <button id="time-input-foreign-focus" type="button">Outside action</button>
      </div>
    `);
    const el = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    const foreign = wrapper.querySelector('button')!;
    foreign.focus();

    el.hourFormat = '24';
    await el.updateComplete;

    expect(document.activeElement?.id).to.equal('time-input-foreign-focus');
  });

  it('closes the popup on Enter and otherwise triggers implicit form submission', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-time-input name="start" value="09:30" hour-format="24"></lr-time-input></form>
    `);
    const el = form.querySelector('lr-time-input') as LyraTimeInput;
    await el.show();
    key(segment(el, 'hour'), 'Enter');
    await el.updateComplete;
    expect(el.open, 'Enter closes the open popup first').to.equal(false);

    let submits = 0;
    form.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
    key(segment(el, 'hour'), 'Enter');
    await settleEnterSubmission();
    expect(submits, 'Enter with the popup closed submits the ancestor form').to.equal(1);

    const readonlyForm = await fixture<HTMLFormElement>(html`
      <form><lr-time-input name="start" readonly value="09:30"></lr-time-input></form>
    `);
    const readonlyEl = readonlyForm.querySelector('lr-time-input') as LyraTimeInput;
    let readonlySubmits = 0;
    readonlyForm.addEventListener('submit', (event) => { event.preventDefault(); readonlySubmits += 1; });
    key(segment(readonlyEl, 'hour'), 'Enter');
    await settleEnterSubmission();
    expect(readonlySubmits, 'readonly never submits on Enter').to.equal(0);
  });

  it('ignores a forced click on Now/Clear while readonly or disabled', async () => {
    const readonly = await fixture<LyraTimeInput>(
      html`<lr-time-input with-now with-clear readonly value="09:30"></lr-time-input>`,
    );
    await readonly.show();
    readonly.shadowRoot!
      .querySelector<HTMLButtonElement>('[part="now-button"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(readonly.value).to.equal('09:30');
    readonly.shadowRoot!
      .querySelector<HTMLButtonElement>('[part="clear-button"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(readonly.value, 'the native disabled attribute already blocks .click(); this forces the listener').to.equal(
      '09:30',
    );

    const disabled = await fixture<LyraTimeInput>(html`<lr-time-input with-now disabled value="09:30"></lr-time-input>`);
    disabled.shadowRoot!
      .querySelector<HTMLButtonElement>('[part="now-button"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(disabled.value).to.equal('09:30');

    disabled.shadowRoot!
      .querySelector<HTMLButtonElement>('[part="expand-button"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(disabled.open, 'a forced click on the expand button never opens a disabled control').to.equal(false);
  });
});

describe('lr-time-input validity, value coercion, and slots', () => {
  it('reports NaN from valueAsNumber while blank', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    expect(Number.isNaN(el.valueAsNumber)).to.equal(true);
  });

  it('normalizes a minute-precision value to include seconds under a sub-minute step', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input step="1"></lr-time-input>`);
    el.value = '09:30';
    expect(el.value).to.equal('09:30:00');
  });

  it('reports ordinary range underflow and overflow with distinct messages', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input min="09:00" max="17:00" hour-format="24"></lr-time-input>`,
    );
    el.value = '08:00';
    expect(el.validity.rangeUnderflow).to.equal(true);
    const underflowMessage = el.validationMessage;
    expect(underflowMessage.length).to.be.greaterThan(0);

    el.value = '18:00';
    expect(el.validity.rangeOverflow).to.equal(true);
    expect(el.validationMessage.length).to.be.greaterThan(0);
    expect(el.validationMessage).to.not.equal(underflowMessage);
  });

  it('renders a seconds-precision min/max constraint through the same locale pattern in range messages', async () => {
    // `displayTime()` derives `includeSeconds` from the *constraint* value's own parsed precision,
    // not from the component's visible-seconds state -- exercising its `second` pattern-part arm.
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input hour-format="24" min="09:00:30" max="17:00:45"></lr-time-input>`,
    );
    el.value = '08:00:00';
    expect(el.validity.rangeUnderflow).to.equal(true);
    expect(el.validationMessage).to.include('30');

    el.value = '18:00:00';
    expect(el.validity.rangeOverflow).to.equal(true);
    expect(el.validationMessage).to.include('45');
  });

  it('tracks dynamic label/hint/error/start/end slot content and updates aria-describedby', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input required value="09:30"></lr-time-input>`);
    el.reportValidity(); // touches the control so its (currently valid) message state is live
    await el.updateComplete;

    const makeSlotted = (name: string): HTMLSpanElement => {
      const span = document.createElement('span');
      span.slot = name;
      span.textContent = name;
      return span;
    };
    const label = makeSlotted('label');
    const hint = makeSlotted('hint');
    const error = makeSlotted('error');
    const start = makeSlotted('start');
    const end = makeSlotted('end');
    el.append(label, hint, error, start, end);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part~="form-control-label"]')!.hasAttribute('hidden')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="hint"]')!.hasAttribute('hidden')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="error"]')!.hasAttribute('hidden')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="start"]')!.hasAttribute('hidden')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="end"]')!.hasAttribute('hidden')).to.equal(false);

    const describedBy = el.shadowRoot!.querySelector('[part="input"]')!.getAttribute('aria-describedby')?.split(' ');
    expect(describedBy, 'both the error and hint ids are referenced once both are shown').to.include.members([
      el.shadowRoot!.querySelector('[part="error"]')!.id,
      el.shadowRoot!.querySelector('[part="hint"]')!.id,
    ]);
    const group = el.shadowRoot!.querySelector('[part="input"]')!;
    expect(group.getAttribute('aria-invalid')).to.equal('true');
    expect(
      [...el.shadowRoot!.querySelectorAll('[role="spinbutton"]')].map((segment) => segment.getAttribute('aria-invalid')),
    ).to.deep.equal([...el.shadowRoot!.querySelectorAll('[role="spinbutton"]')].map(() => 'true'));
    expect(el.checkValidity(), 'visible consumer error chrome does not rewrite FACE validity').to.be.true;
  });

  it('projects explicit required state to every supported segment owner without erasing it when disabled', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    const requiredStates = (): Array<string | null> =>
      [...el.shadowRoot!.querySelectorAll('[role="spinbutton"]')]
        .map((segment) => segment.getAttribute('aria-required'));

    expect(requiredStates()).to.deep.equal(requiredStates().map(() => 'false'));
    el.required = true;
    await el.updateComplete;
    expect(requiredStates()).to.deep.equal(requiredStates().map(() => 'true'));

    el.disabled = true;
    await el.updateComplete;
    expect(requiredStates()).to.deep.equal(requiredStates().map(() => 'true'));
  });

  it('adds a localized group-level required description that gives way to an error and keeps the hint', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input
        required
        hint="Enter local time"
        .strings=${{ fieldRequired: 'Heure obligatoire.' }}
      ></lr-time-input>
    `);
    const group = el.shadowRoot!.querySelector<HTMLElement>('[part="input"]')!;
    const description = el.shadowRoot!.querySelector<HTMLElement>('[data-required-description]')!;
    const ids = group.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];

    expect(description.textContent?.trim()).to.equal('Heure obligatoire.');
    expect(ids).to.include(description.id);
    expect(ids).to.include(el.shadowRoot!.querySelector('[part="hint"]')!.id);

    el.errorText = 'Time missing';
    await el.updateComplete;
    const errorIds = group.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
    expect(errorIds).not.to.include(description.id);
    expect(errorIds).to.include(el.shadowRoot!.querySelector('[part="error"]')!.id);

    el.errorText = '';
    el.required = false;
    await el.updateComplete;
    const optionalIds = group.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
    expect(optionalIds).not.to.include(description.id);
    expect(optionalIds).to.include(el.shadowRoot!.querySelector('[part="hint"]')!.id);
  });
});

// A segment is <span part="segment" role="spinbutton">, which can never itself match :disabled --
// only the host's own disabled content attribute (or an ancestor <fieldset disabled>'s cascade)
// does, the same way lr-time-range's handles are gated. Driven through the real pointer rather
// than the stylesheet text, the same way lr-checkbox's/lr-time-range's hover-feedback tests are:
// reading the painted background back is the only assertion that can tell a guarded rule from an
// unguarded one that happens not to be reached by keyboard-only coverage. Colour STRINGS are
// compared, never elements -- a DOM node as chai's actual/expected hangs the whole file.
describe('lr-time-input disabled segment hover/press feedback', () => {
  it('does not tint a segment on hover or press while disabled', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input data-lr-theme-scope disabled value="10:00" style="--lr-transition-fast: 0s"></lr-time-input>`,
    );
    const target = segment(el, 'hour');
    const resting = getComputedStyle(target).backgroundColor;
    try {
      // A hover that must change nothing cannot be polled for: an unprocessed pointer event and a
      // correctly inert one read identically. hoverUntilMatched() proves the pointer really
      // landed (it re-reads the rect and re-dispatches until :hover matches), and settlePointer()
      // then gives the browser two frames to apply any tint it would have applied.
      await hoverUntilMatched(target, 'the disabled segment never reported :hover');
      await settlePointer();
      expect(getComputedStyle(target).backgroundColor, 'hover must not tint a disabled segment').to.equal(
        resting,
      );
      await sendMouse({ type: 'down' });
      // A press that must change nothing cannot be polled for; settle first so the read is real.
      await settlePointer();
      expect(getComputedStyle(target).backgroundColor, 'press must not tint a disabled segment').to.equal(
        resting,
      );
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('does not tint a segment on hover or press while disabled purely via an ancestor fieldset', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <fieldset disabled>
          <lr-time-input data-lr-theme-scope value="10:00" style="--lr-transition-fast: 0s"></lr-time-input>
        </fieldset>
      </form>
    `);
    const el = form.querySelector('lr-time-input') as LyraTimeInput;
    await el.updateComplete;
    const target = segment(el, 'hour');
    const resting = getComputedStyle(target).backgroundColor;
    try {
      // Same reasoning as the `disabled` case above: land the pointer for real, then settle two
      // frames, because neither read here can be polled for.
      await hoverUntilMatched(
        target,
        'the fieldset-disabled segment never reported :hover',
      );
      await settlePointer();
      expect(
        getComputedStyle(target).backgroundColor,
        'hover must not tint a segment disabled via an ancestor fieldset',
      ).to.equal(resting);
      await sendMouse({ type: 'down' });
      await settlePointer();
      expect(
        getComputedStyle(target).backgroundColor,
        'press must not tint a segment disabled via an ancestor fieldset',
      ).to.equal(resting);
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('still tints a segment on hover and press while enabled (control)', async () => {
    const el = await fixture<LyraTimeInput>(
      html`<lr-time-input data-lr-theme-scope value="10:00" style="--lr-transition-fast: 0s"></lr-time-input>`,
    );
    const target = segment(el, 'hour');
    const resting = getComputedStyle(target).backgroundColor;
    try {
      // The control direction CAN be polled: land the pointer, then wait for the tint to appear.
      // Reading it straight after sendMouse samples before the browser processed the event.
      await hoverUntilMatched(target, 'the enabled segment never reported :hover');
      let hovered = resting;
      await waitUntil(() => {
        hovered = getComputedStyle(target).backgroundColor;
        return hovered !== resting;
      }, 'hover must move the fill off its resting colour');
      expect(hovered, 'hover must move the fill off its resting colour').to.not.equal(resting);
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(target).backgroundColor !== hovered, 'press vs hover');
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });
});

describe('lr-time-input disabled action hover/press feedback', () => {
  for (const testCase of [
    {
      name: 'disabled picker toggle',
      template: html`<lr-time-input data-lr-theme-scope disabled value="09:30" style="--lr-transition-fast: 0s"></lr-time-input>`,
      part: 'expand-button',
    },
    {
      name: 'readonly clear action',
      template: html`<lr-time-input data-lr-theme-scope readonly with-clear value="09:30" style="--lr-transition-fast: 0s"></lr-time-input>`,
      part: 'clear-button',
    },
  ]) {
    it(`does not tint the ${testCase.name}`, async () => {
      const el = await fixture<LyraTimeInput>(testCase.template);
      const target = el.shadowRoot!.querySelector<HTMLElement>(`[part="${testCase.part}"]`)!;
      const resting = getComputedStyle(target).backgroundColor;
      try {
        // A single `move` can land on nothing when a late layout settle shifts the target, and
        // its `:hover` may never arrive; hoverUntilMatched() re-reads the rect and re-dispatches
        // until the browser has actually applied :hover.
        await hoverUntilMatched(target, `the ${testCase.name} never reported :hover`);
        // A hover that must change nothing cannot be polled for; settle first so the read is real.
        await settlePointer();
        expect(getComputedStyle(target).backgroundColor, 'hover').to.equal(resting);
        await sendMouse({ type: 'down' });
        await waitUntil(() => target.matches(':active'));
        // A press that must change nothing cannot be polled for; settle first so the read is real.
        await settlePointer();
        expect(getComputedStyle(target).backgroundColor, 'press').to.equal(resting);
        await sendMouse({ type: 'up' });
      } finally {
        await resetMouse();
      }
    });
  }
});

// Every other value-bearing control here -- lr-input, lr-date-picker, lr-slider, lr-known-date --
// ships setters alongside these getters, and the native `<input type="time">` this mirrors accepts
// both. lr-time-input was the only one that did not, so `el.valueAsNumber = ms` threw
// "only a getter" in strict mode and silently no-opped otherwise.
describe('valueAsNumber / valueAsDate assignment', () => {
  const blank = () => fixture(html`<lr-time-input></lr-time-input>`) as Promise<LyraTimeInput>;

  it('sets the value from milliseconds since local midnight', async () => {
    const el = await blank();
    el.valueAsNumber = 13 * 3_600_000 + 45 * 60_000;
    await el.updateComplete;

    expect(el.value).to.equal('13:45');
    expect(el.valueAsNumber).to.equal(13 * 3_600_000 + 45 * 60_000);
  });

  it('keeps seconds and milliseconds when the assigned figure carries them', async () => {
    const el = await blank();
    el.valueAsNumber = 60_000 + 2_000 + 345;
    await el.updateComplete;

    expect(el.value).to.equal('00:01:02.345');
  });

  it('clears rather than wrapping an out-of-range or non-finite assignment', async () => {
    for (const invalid of [-1, 24 * 3_600_000, Number.NaN, Number.POSITIVE_INFINITY]) {
      const el = await blank();
      el.valueAsNumber = 9 * 3_600_000;
      await el.updateComplete;
      el.valueAsNumber = invalid;
      await el.updateComplete;

      expect(el.value, `${invalid} must clear, not wrap`).to.equal('');
    }
  });

  it('round-trips a Date through valueAsDate using local clock fields', async () => {
    const el = await blank();
    const source = new Date();
    source.setHours(7, 8, 9, 0);
    el.valueAsDate = source;
    await el.updateComplete;

    expect(el.value).to.equal('07:08:09');
    const read = el.valueAsDate!;
    expect([read.getHours(), read.getMinutes(), read.getSeconds()]).to.deep.equal([7, 8, 9]);
  });

  it('clears on a null or invalid Date', async () => {
    for (const invalid of [null, new Date(Number.NaN)]) {
      const el = await blank();
      el.valueAsDate = new Date(2024, 0, 1, 5, 30);
      await el.updateComplete;
      el.valueAsDate = invalid;
      await el.updateComplete;

      expect(el.value).to.equal('');
    }
  });

  it('assignment is silent, like the native property', async () => {
    const el = await blank();
    let events = 0;
    for (const type of ['lr-change', 'lr-input', 'change', 'input']) {
      el.addEventListener(type, () => {
        events += 1;
      });
    }

    el.valueAsNumber = 3_600_000;
    await el.updateComplete;

    expect(events).to.equal(0);
  });
});

// -- Control height hooks ----------------------------------------------------

describe('lr-time-input control height hooks', () => {

  function row(el: LyraTimeInput): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('[part~="time-input"]')!;
  }

  it('keeps the shared form-control height as a floor only when nothing is set (unset regression)', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    const control = row(el);
    expect(getComputedStyle(control).minBlockSize).to.equal(
      resolvedInShadow(el, 'var(--lr-form-control-height)'),
      'a time field is exactly as tall as the lr-input beside it'
    );
    const baselineBlockSize = getComputedStyle(control).blockSize;
    el.style.setProperty('--lr-form-control-font-size', '4rem');
    expect(
      parseFloat(getComputedStyle(control).blockSize) > parseFloat(baselineBlockSize)
    ).to.equal(true, 'without an exact height the row is still content-sized');
    el.style.removeProperty('--lr-form-control-font-size');
    expect(getComputedStyle(control).blockSize).to.equal(baselineBlockSize);
  });

  it('pins an exact row height through --lr-time-input-control-height', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    const control = row(el);
    const baselineBlockSize = getComputedStyle(control).blockSize;
    el.style.setProperty('--lr-time-input-control-height', '64px');
    expect(getComputedStyle(control).minBlockSize).to.equal('64px');
    expect(getComputedStyle(control).blockSize).to.equal('64px');
    // It caps as well as floors. Grown through the font size rather than the padding, because
    // padding plus border is a hard floor on a border-box element and would prove nothing.
    el.style.setProperty('--lr-form-control-font-size', '4rem');
    expect(getComputedStyle(control).blockSize).to.equal('64px');
    el.style.removeProperty('--lr-form-control-font-size');
    el.style.removeProperty('--lr-time-input-control-height');
    expect(getComputedStyle(control).blockSize).to.equal(
      baselineBlockSize,
      'removing the exact height returns the row to its shipped geometry'
    );
  });

  it('exposes a floor-only hook that the exact height overrides', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input></lr-time-input>`);
    const control = row(el);
    el.style.setProperty('--lr-time-input-control-min-height', '72px');
    expect(getComputedStyle(control).minBlockSize).to.equal('72px');
    expect(getComputedStyle(control).blockSize).to.equal('72px');
    el.style.setProperty('--lr-time-input-control-height', '48px');
    expect(getComputedStyle(control).minBlockSize).to.equal('48px');
    expect(getComputedStyle(control).blockSize).to.equal('48px');
  });

  it('lets an ancestor theme wrapper pin the height, in both writing directions', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="--lr-time-input-control-height: 56px">
        <lr-time-input></lr-time-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    await el.updateComplete;
    expect(getComputedStyle(el).direction).to.equal('rtl');
    expect(getComputedStyle(row(el)).blockSize).to.equal('56px');
    expect(getComputedStyle(row(el)).minBlockSize).to.equal('56px');
  });
});

describe('lr-time-input clipped column focus', () => {
  for (const offset of [0, 2, -4]) {
    it(`keeps the first keyboard-focused option ring inside its column with offset ${offset}px`, async () => {
      const el = await fixture<LyraTimeInput>(html`
        <lr-time-input data-lr-theme-scope value="01:00" style=${`--lr-theme-focus-ring-width: 3px; --lr-theme-focus-ring-offset: ${offset}px; --lr-theme-color-focus: rgb(255, 0, 0)`}></lr-time-input>
      `);
      await el.show();
      await el.updateComplete;
      const column = el.shadowRoot!.querySelector<HTMLElement>('[part="column"]')!;
      const option = column.querySelector<HTMLElement>('[part~="column-item"]')!;
      await focusByKeyboard(option);
      await waitUntil(() => option.matches(':focus-visible'), 'the first hour option never gained keyboard focus');
      const columnBounds = column.getBoundingClientRect();
      const optionBounds = option.getBoundingClientRect();
      const computed = getComputedStyle(option);
      const width = parseFloat(computed.outlineWidth);
      const renderedOffset = parseFloat(computed.outlineOffset);
      const outerExtent = width + renderedOffset;

      expect(el.open).to.equal(true);
      expect(column.scrollTop).to.equal(0);
      expect(width).to.equal(3);
      expect(computed.outlineStyle).to.equal('solid');
      expect(renderedOffset).to.equal(-Math.max(width, width + offset));
      expect(optionBounds.left - outerExtent).to.be.at.least(columnBounds.left);
      expect(optionBounds.right + outerExtent).to.be.at.most(columnBounds.left + column.clientWidth);
      expect(optionBounds.top - outerExtent).to.be.at.least(columnBounds.top);
    });
  }
});

describe('lr-time-input locale pattern reuse', () => {
  it('derives the locale segment pattern once instead of per segment, option and grid candidate', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input min="09:00" max="17:00" value="10:00"></lr-time-input>`);
    const original = Intl.DateTimeFormat.prototype.formatToParts;
    let calls = 0;
    Intl.DateTimeFormat.prototype.formatToParts = function (...args: Parameters<typeof original>) {
      calls++;
      return original.apply(this, args);
    };
    try {
      key(segment(el, 'hour'), 'ArrowUp');
      await el.updateComplete;
      el.value = '12:30';
      await el.updateComplete;
    } finally {
      Intl.DateTimeFormat.prototype.formatToParts = original;
    }
    expect(el.value).to.equal('12:30');
    expect(calls, 'Intl formatToParts calls across two renders').to.be.at.most(2);
  });
});

describe('lr-time-input closed picker content', () => {
  it('renders the picker columns only while the popup is open or settling', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:05"></lr-time-input>`);
    const count = () => el.shadowRoot!.querySelectorAll('[role="option"]').length;
    expect(count(), 'a closed picker renders no options').to.equal(0);
    await el.show();
    expect(count(), 'hours plus minutes').to.equal(84);
    await el.hide();
    expect(count(), 'the settled close drops them again').to.equal(0);
  });
});

describe('lr-time-input selected-option reveal', () => {
  it('scrolls only the column to the selected option when the picker opens, never an ancestor scroller', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="position: relative; block-size: 240px; overflow: auto; --lr-positioning-strategy: absolute">
        <div style="block-size: 600px"></div>
        <lr-time-input hour-format="24" value="18:30"></lr-time-input>
        <div style="block-size: 900px"></div>
      </div>
    `);
    const el = wrapper.querySelector('lr-time-input') as LyraTimeInput;
    await el.updateComplete;
    el.scrollIntoView({ block: 'start' });
    const before = wrapper.scrollTop;
    await el.show();
    await el.updateComplete;
    const selected = el.shadowRoot!.querySelector<HTMLElement>('[data-column="hour"][aria-selected="true"]')!;
    const column = selected.closest<HTMLElement>('[part="column"]')!;
    const columnRect = column.getBoundingClientRect();
    const optionRect = selected.getBoundingClientRect();
    expect(wrapper.scrollTop, 'the page-level scroller stays put').to.equal(before);
    expect(column.scrollTop, 'the hour column scrolled to 18').to.be.greaterThan(0);
    expect(optionRect.top >= columnRect.top - 1 && optionRect.bottom <= columnRect.bottom + 1, 'the selected hour is inside the column viewport').to.equal(true);
  });
});

describe('lr-time-input clearable', () => {
  it('accepts `clearable` as a synced non-reflected alias of canonical `with-clear`', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input clearable value="09:30"></lr-time-input>`);
    expect([el.withClear, el.clearable, el.hasAttribute('with-clear')]).to.deep.equal([true, true, true]);
    const clear = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]');
    expect(clear !== null, 'the clear action renders').to.equal(true);
    clear!.click();
    await el.updateComplete;
    expect(el.value).to.equal('');
    el.clearable = false;
    el.value = '09:30';
    await el.updateComplete;
    expect([el.withClear, el.clearable, el.hasAttribute('with-clear')]).to.deep.equal([false, false, false]);
    expect(el.shadowRoot!.querySelector('[part="clear-button"]') === null, 'neither spelling set').to.equal(true);

    const fresh = await fixture<LyraTimeInput>(html`<lr-time-input value="09:30"></lr-time-input>`);
    fresh.clearable = true;
    await fresh.updateComplete;
    expect([fresh.withClear, fresh.clearable, fresh.hasAttribute('with-clear'), fresh.hasAttribute('clearable')]).to.deep.equal([
      true, true, true, false,
    ]);
    fresh.withClear = false;
    await fresh.updateComplete;
    expect([fresh.withClear, fresh.clearable, fresh.hasAttribute('with-clear'), fresh.hasAttribute('clearable')]).to.deep.equal([
      false, false, false, false,
    ]);
  });
});

describe('lr-time-input action and placeholder colors', () => {
  it('paints the clear/expand actions from --lr-time-input-action-color and empty segments from the placeholder token', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input with-clear hour-format="24" style="--lr-time-input-action-color: rgb(255, 0, 0)"></lr-time-input>
    `);
    key(segment(el, 'hour'), '9');
    await el.updateComplete;
    const color = (selector: string) => getComputedStyle(el.shadowRoot!.querySelector(selector)!).color;
    expect([color('[part="clear-button"]'), color('[part="expand-button"]')]).to.deep.equal([
      'rgb(255, 0, 0)',
      'rgb(255, 0, 0)',
    ]);
    expect(color('[data-segment="minute"]'), 'unset, the placeholder keeps following the action token').to.equal(
      'rgb(255, 0, 0)',
    );
    el.style.setProperty('--lr-time-input-placeholder-color', 'rgb(0, 0, 255)');
    await waitUntil(() => color('[data-segment="minute"]') === 'rgb(0, 0, 255)');
    expect(color('[part="expand-button"]')).to.equal('rgb(255, 0, 0)');
  });
});

describe('lr-time-input non-modal close focus preservation', () => {
  it('keeps unrelated focus and unfocused body intact on programmatic and disable closes', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-time-input hour-format="24" value="10:15"></lr-time-input>
        <input id="time-unrelated" type="text" />
      </div>
    `);
    const el = wrapper.querySelector<LyraTimeInput>('lr-time-input')!;
    const outside = wrapper.querySelector<HTMLInputElement>('#time-unrelated')!;

    await el.show();
    await el.updateComplete;
    outside.focus();
    el.open = false;
    await el.updateComplete;
    expect(document.activeElement === outside).to.equal(true);

    await el.show();
    await el.updateComplete;
    outside.focus();
    await el.hide();
    expect(document.activeElement === outside).to.equal(true);

    await el.show();
    await el.updateComplete;
    outside.focus();
    el.disabled = true;
    await el.updateComplete;
    expect(document.activeElement === outside).to.equal(true);

    el.disabled = false;
    await el.updateComplete;
    (document.activeElement as HTMLElement | null)?.blur?.();
    await el.show();
    await el.updateComplete;
    el.open = false;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });
});
