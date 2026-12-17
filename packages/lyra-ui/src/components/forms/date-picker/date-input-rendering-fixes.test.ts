import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-date-input.js';
import '../../lr-button.js';
import type { LyraDateInput } from '../../lr-date-input.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import '../../../translations/fr/forms.js';
import '../../../translations/fr/shared.js';
import '../../../translations/fa/forms.js';
import '../../../translations/fa/shared.js';

describe('coverage-gap fixes', () => {
  it('clears the touched/data-invalid state on form.reset()', async () => {
    const form = (await fixture(html`
      <form><lr-date-input name="d" required value="2026-07-15"></lr-date-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-date-input") as LyraDateInput;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    el.value = "";
    input.dispatchEvent(new FocusEvent("blur"));
    await el.updateComplete;
    expect(el.hasAttribute("data-invalid"), "blank required field is invalid and touched").to.be.true;

    form.reset();
    await el.updateComplete;
    expect(el.value).to.equal("2026-07-15");
    expect(
      el.hasAttribute("data-invalid"),
      "reset clears the touched flag along with restoring the default value"
    ).to.be.false;
  });

  it('preserves a setCustomValidity() message across form.reset()', async () => {
    const form = (await fixture(html`
      <form><lr-date-input name="d" value="2026-07-15"></lr-date-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-date-input") as LyraDateInput;
    el.setCustomValidity("No longer available");
    expect(el.validity.customError).to.be.true;

    el.value = "2026-08-01";
    form.reset();
    await el.updateComplete;
    expect(el.value).to.equal("2026-07-15");
    expect(
      el.validity.customError,
      "a custom validity error survives a native reset"
    ).to.be.true;
    expect(el.validationMessage).to.equal("No longer available");
  });

  it('recovers from a malformed runtime locale instead of throwing while normalizing typed digits', async () => {
    // A malformed locale can never have a registered catalog, and the nested lr-date-picker's
    // own calendar strings resolve on a later update than this outer fixture() await -- so this
    // intentionally exercises the dev-mode locale-fallback warning path for the whole test body,
    // swallowing it rather than letting it reach strict-console lanes.
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      const el = (await fixture(
        html`<lr-date-input locale="!!not-a-locale!!"></lr-date-input>`
      )) as LyraDateInput;
      const input = el.shadowRoot!.querySelector(
        '[part="input"]'
      ) as HTMLInputElement;
      input.value = "2026-07-15";
      setTimeout(() => input.dispatchEvent(new Event("change")));
      await oneEvent(el, "change");
      expect(el.value).to.equal("2026-07-15");
    } finally {
      console.warn = originalWarn;
    }
  });

  it('recovers when the locale-digit number formatter itself throws while normalizing typed text', async () => {
    // The previous test proves a malformed `locale` attribute never reaches the formatter (it
    // gets sanitized to a valid tag first). This one forces the formatter construction itself to
    // throw, which is the only way to actually reach `normalizeLocalizedDateText()`'s own catch
    // -- the same technique the sibling `Intl.DateTimeFormat` stubs below already use.
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    const original = Object.getOwnPropertyDescriptor(
      Intl.NumberFormat.prototype,
      "format"
    )!;
    try {
      Object.defineProperty(Intl.NumberFormat.prototype, "format", {
        configurable: true,
        get() {
          return () => {
            throw new Error("boom");
          };
        },
      });
      input.value = "2026-07-15";
      setTimeout(() => input.dispatchEvent(new Event("change")));
      await oneEvent(el, "change");
      expect(
        el.value,
        "ASCII digits still parse when locale-digit normalization itself throws"
      ).to.equal("2026-07-15");
    } finally {
      Object.defineProperty(Intl.NumberFormat.prototype, "format", original);
    }
  });

  it('commits a single-endpoint valueAsRange assignment as a plain (non-range-separator) ISO value', async () => {
    const el = (await fixture(
      html`<lr-date-input mode="range"></lr-date-input>`
    )) as LyraDateInput;
    el.valueAsRange = { from: new Date(2026, 6, 20), to: null };
    expect(el.value).to.equal("2026-07-20");
  });

  it('reports a null valueAsDate while in range mode', async () => {
    const el = (await fixture(
      html`<lr-date-input mode="range" value="2026-07-10/2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    expect(el.valueAsDate).to.equal(null);
  });

  it('disables a date solely through a numeric disabled-days-of-week token', async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    const weekday = new Date(2026, 6, 15).getDay();
    el.disabledDaysOfWeek = String(weekday);
    await el.updateComplete;
    expect(
      el.validity.customError,
      "the numeric weekday token disables the committed date"
    ).to.be.true;
  });

  it('raises customError from isDateDisabled alone, with no disabledDates/disabledDaysOfWeek configured', async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    el.isDateDisabled = (date) => date.getDate() === 15;
    await el.updateComplete;
    expect(el.validity.customError).to.be.true;
  });

  it('falls back to a manual dash-joined display when Intl formatRange itself throws', async () => {
    const el = (await fixture(
      html`<lr-date-input mode="range" value="2026-07-10/2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    const original = Intl.DateTimeFormat.prototype.formatRange;
    try {
      Intl.DateTimeFormat.prototype.formatRange = () => {
        throw new Error("boom");
      };
      el.value = "2026-07-10/2026-07-16";
      await el.updateComplete;
      expect(input.value).to.include("–");
    } finally {
      Intl.DateTimeFormat.prototype.formatRange = original;
    }
  });

  it('falls back to a dash range separator when Intl formatRangeToParts throws while parsing typed range text', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-date-input mode="range" lang="en-US" name="period"></lr-date-input></form>`);
    const el = form.querySelector<LyraDateInput>('lr-date-input')!;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    const original = Intl.DateTimeFormat.prototype.formatRangeToParts;
    let calls = 0;
    try {
      Intl.DateTimeFormat.prototype.formatRangeToParts = () => {
        calls++;
        throw new Error("boom");
      };
      input.value = 'July 10, 2026 – July 15, 2026';
      let changes = 0;
      el.addEventListener('change', () => { changes++; });
      input.dispatchEvent(new Event('change'));
      await el.updateComplete;
      expect(el.value).to.equal('2026-07-10/2026-07-15');
      expect(new FormData(form).get('period')).to.equal(el.value);
      expect(changes).to.equal(1);
      expect(calls, 'the typed text reaches the formatter fallback').to.be.greaterThan(0);
    } finally {
      Intl.DateTimeFormat.prototype.formatRangeToParts = original;
    }
  });

  it('falls back to a dash range separator when Intl formatRangeToParts reports no literal text between the two dates', async () => {
    // A distinct gap from the throw-based fallback above: here `formatRangeToParts()` succeeds,
    // but its parts contain nothing between the last `startRange` part and the first `endRange`
    // part, so the computed separator is the empty string and the `|| '–'` fallback (not the
    // catch block) is what has to supply the dash.
    const form = await fixture<HTMLFormElement>(html`<form><lr-date-input mode="range" lang="en-US" name="period"></lr-date-input></form>`);
    const el = form.querySelector<LyraDateInput>('lr-date-input')!;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    const original = Intl.DateTimeFormat.prototype.formatRangeToParts;
    let calls = 0;
    try {
      Intl.DateTimeFormat.prototype.formatRangeToParts = () => {
        calls++;
        return [
          { type: 'day', value: '10', source: 'startRange' },
          { type: 'day', value: '15', source: 'endRange' },
        ] as Intl.DateTimeRangeFormatPart[];
      };
      input.value = 'July 15, 2026–July 10, 2026';
      let changes = 0;
      el.addEventListener('change', () => { changes++; });
      input.dispatchEvent(new Event('change'));
      await el.updateComplete;
      expect(el.value).to.equal('2026-07-10/2026-07-15');
      expect(new FormData(form).get('period')).to.equal(el.value);
      expect(changes).to.equal(1);
      expect(calls, 'the typed text reaches the formatter fallback').to.be.greaterThan(0);
    } finally {
      Intl.DateTimeFormat.prototype.formatRangeToParts = original;
    }
  });

  it('re-commits the identical displayed range text as-is without reparsing it', async () => {
    const el = (await fixture(
      html`<lr-date-input mode="range" value="2026-07-10/2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    const displayed = input.value;
    // Re-type the exact same displayed text (a no-op edit) and commit it via
    // blur/change rather than Enter, so it goes through onInputChange -> applyTypedText
    // -> parseRangeText's own-text fast path instead of the enterCommittedText guard.
    input.value = displayed;
    input.dispatchEvent(new Event("change"));
    await el.updateComplete;
    expect(el.value).to.equal("2026-07-10/2026-07-15");
  });

  it('swallows a focus event that races the control becoming disabled', async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    el.disabled = true;
    await el.updateComplete;
    let focusEvents = 0;
    el.addEventListener("focus", () => {
      focusEvents++;
    });
    input.dispatchEvent(
      new FocusEvent("focus", { bubbles: true, composed: true })
    );
    expect(
      focusEvents,
      "a disabled control must not relay a raced focus event"
    ).to.equal(0);
  });

  it('closes the popup when the expand button is clicked again while already open', async () => {
    const el = (await fixture(
      html`<lr-date-input style="--show-duration: 1ms; --hide-duration: 1ms"></lr-date-input>`
    )) as LyraDateInput;
    const expandButton = el.shadowRoot!.querySelector(
      '[part="expand-button"]'
    ) as HTMLButtonElement;
    expandButton.click();
    await el.updateComplete;
    expect(el.open).to.be.true;

    const afterHide = oneEvent(el, "lr-after-hide");
    expandButton.click();
    await afterHide;
    expect(el.open).to.be.false;
  });

  it('supersedes an in-flight show() transition when hide() is called before it settles', async () => {
    const el = (await fixture(
      html`<lr-date-input style="--show-duration: 1ms; --hide-duration: 1ms"></lr-date-input>`
    )) as LyraDateInput;
    const afterHide = oneEvent(el, "lr-after-hide");
    const showPromise = el.show();
    const hidePromise = el.hide();
    await Promise.all([showPromise, hidePromise]);
    await afterHide;
    expect(el.open, "the later hide() call wins over the superseded show()").to.be.false;
  });

  it('drops the pending lr-after-show emission when hide() supersedes it while the open transition is still animating', async () => {
    // The previous test supersedes show() before its settleTransition() even reaches its own
    // animation-await phase (the stale-token check right after `updateComplete` already catches
    // it). This one lets the show transition actually start animating first, so the *later*
    // stale-token check -- taken only after `Promise.all(animations...)` settles -- is the one
    // that has to catch it instead.
    const el = (await fixture(
      html`<lr-date-input style="--show-duration: 150ms; --hide-duration: 50ms"></lr-date-input>`
    )) as LyraDateInput;
    const popup = el.shadowRoot!.querySelector('[part="popup"]') as HTMLElement;
    let afterShowFired = false;
    el.addEventListener('lr-after-show', () => {
      afterShowFired = true;
    });

    const afterHide = oneEvent(el, 'lr-after-hide');
    const showPromise = el.show();
    await waitUntil(
      () => popup.getAnimations({ subtree: true }).length > 0,
      'the show transition must start animating',
      { timeout: 1000 }
    );
    const hidePromise = el.hide();
    await Promise.all([showPromise, hidePromise]);
    await afterHide;
    expect(
      afterShowFired,
      'a later hide() must supersede the show transition even once its animation has already begun'
    ).to.be.false;
  });

  it('does not double-bind the visibilitychange listener when connectedCallback re-fires while still connected', async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-14" disable-past></lr-date-input>`
    )) as LyraDateInput;
    const priv = el as unknown as {
      connectedCallback(): void;
      validityRevision: number;
    };
    const before = priv.validityRevision;
    priv.connectedCallback();
    el.ownerDocument.dispatchEvent(new Event("visibilitychange"));
    await el.updateComplete;
    expect(
      priv.validityRevision,
      "a redundant connect must not create a second listener that double-fires"
    ).to.equal(before + 1);
  });

  it('ignores a non-array assumeInteractionOn from an untyped JS caller instead of throwing', async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    await el.updateComplete;
    const priv = el as unknown as {
      interactionListeners: Map<string, EventListener>;
    };
    expect(priv.interactionListeners.has("input")).to.be.true;
    el.assumeInteractionOn = null as unknown as string[];
    await el.updateComplete;
    expect(priv.interactionListeners.size).to.equal(0);
  });

  it('ignores a non-array validators value from an untyped JS caller instead of throwing', async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    el.validators = null as unknown as LyraDateInput["validators"];
    await el.updateComplete;
    expect(el.checkValidity()).to.be.true;
  });

  it('skips wiring an observedAttributes MutationObserver while disconnected', async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    el.remove();
    const original = MutationObserver.prototype.observe;
    const registrations: MutationObserverInit[] = [];
    MutationObserver.prototype.observe = function (target, options) {
      if (target === el && options) registrations.push(options);
      original.call(this, target, options);
    };
    try {
      el.validators = [{
        checkValidity: () => ({ isValid: true, invalidKeys: [], message: '' }),
        observedAttributes: ['data-flag'],
      }];
      await el.updateComplete;
      expect(registrations.filter(options => options.attributeFilter?.includes('data-flag')).length).to.equal(0);
    } finally {
      MutationObserver.prototype.observe = original;
    }
  });

  it('tolerates a non-array invalidKeys and a non-string message from an untyped checkValidity() result', async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    el.validators = [
      {
        checkValidity: () => ({
          isValid: false,
          invalidKeys: undefined as unknown as Exclude<
            keyof ValidityState,
            "valid"
          >[],
          message: undefined as unknown as string,
        }),
        message: "Fallback static message",
      },
    ];
    expect(el.checkValidity()).to.be.false;
    expect(
      el.internals.validity.customError,
      "no mapped invalidKeys synthesizes customError"
    ).to.be.true;
    expect(el.internals.validationMessage).to.equal("Fallback static message");
  });

  it('ignores a stale observedAttributes MutationObserver callback whose tracked binding changed underneath it', async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    const Original = window.MutationObserver;
    let deliver: (() => void) | undefined;
    class CapturedObserver extends Original {
      constructor(private readonly callback: MutationCallback) { super(callback); }
      override observe(target: Node, options: MutationObserverInit): void {
        if (target === el && options.attributeFilter?.includes('data-flag')) {
          deliver = () => this.callback([], this);
        }
        super.observe(target, options);
      }
    }
    window.MutationObserver = CapturedObserver;
    try {
      el.validators = [{
        checkValidity: () => ({ isValid: true, invalidKeys: [], message: '' }),
        observedAttributes: ['data-flag'],
      }];
      await el.updateComplete;
      expect(typeof deliver).to.equal('function');
      let checks = 0;
      el.validators = [() => { checks++; return true; }];
      await el.updateComplete;
      const before = checks;
      deliver!();
      expect(checks).to.equal(before);
    } finally {
      window.MutationObserver = Original;
    }
  });

  it('bindVisibilityListener no-ops when invoked while disconnected', async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    el.remove();
    const priv = el as unknown as {
      connectedCallback(): void;
      visibilityListenerDocument?: Document;
    };
    priv.connectedCallback();
    expect(
      priv.visibilityListenerDocument == null,
      "no visibility listener bound while disconnected"
    ).to.be.true;
  });

  it('bindDocumentPointer no-ops when invoked while disconnected', async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    el.remove();
    const priv = el as unknown as {
      popupController: { bindPointer(): void; pointer: { document?: Document } };
    };
    priv.popupController.bindPointer();
    expect(
      priv.popupController.pointer.document == null,
      "no pointer listener bound while disconnected"
    ).to.be.true;
  });

  it('reconnectOpenPopup no-ops when invoked while disconnected or already closed', async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    const priv = el as unknown as {
      reconnectOpenPopup(): void;
      cleanupFn?: () => void;
    };
    // Closed, but still connected: the `!this.open` half of the guard.
    priv.reconnectOpenPopup();
    expect(priv.cleanupFn, "no reposition while closed").to.equal(undefined);

    el.remove();
    (el as unknown as { open: boolean }).open = true;
    priv.reconnectOpenPopup();
    expect(priv.cleanupFn, "no reposition while disconnected").to.equal(
      undefined
    );
  });

  it("reconnectOpenPopup no-ops when the popup/anchor parts have not rendered yet", async () => {
    // Connected and open both pass, but this calls straight through to `reconnectOpenPopup()`
    // before Lit's own microtask-scheduled first update has populated the shadow root, so
    // `renderRoot.querySelector('[part=\"popup\"]')`/`'[part=\"input-wrapper\"]'` both still
    // resolve to null. Under real usage this can never happen (the only caller,
    // `connectedCallback()`, gates on `hasUpdated` first), so it is exercised the same
    // direct-invocation way as the guard above.
    const el = document.createElement('lr-date-input') as LyraDateInput;
    const priv = el as unknown as {
      reconnectOpenPopup(): void;
      cleanupFn?: () => void;
    };
    document.body.appendChild(el);
    (el as unknown as { open: boolean }).open = true;
    priv.reconnectOpenPopup();
    expect(
      priv.cleanupFn,
      "no reposition when the popup/anchor parts do not exist in the render root yet"
    ).to.equal(undefined);
    el.remove();
  });
});

// root, and a CSS part cannot set a JS property.
describe('range presets forwarding', () => {
  const PRESETS = [
    { label: 'Last 7 days', start: '2026-08-13', end: '2026-08-19' },
    { label: 'This month', start: '2026-08-01', end: '2026-08-31' },
  ];

  async function openedInput(): Promise<LyraDateInput> {
    const el = (await fixture(
      html`<lr-date-input mode="range"></lr-date-input>`,
    )) as LyraDateInput;
    el.presets = PRESETS;
    el.open = true;
    await el.updateComplete;
    return el;
  }

  const picker = (el: LyraDateInput): HTMLElement =>
    el.shadowRoot!.querySelector<HTMLElement>('[part~="date-picker"]')!;

  it('forwards presets to the internal date picker', async () => {
    const el = await openedInput();
    const inner = picker(el) as HTMLElement & { presets?: readonly { label: string }[] };
    await (inner as unknown as { updateComplete: Promise<unknown> }).updateComplete;

    expect(inner.presets?.length, 'the inner picker received the list').to.equal(2);
    expect(inner.presets?.[0]?.label).to.equal('Last 7 days');
  });

  it('renders the preset row through the forwarded property', async () => {
    const el = await openedInput();
    const inner = picker(el);
    await (inner as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    const buttons = inner.shadowRoot!.querySelectorAll('[part~="preset-button"]');

    expect(buttons.length, 'the row renders inside the popover').to.equal(2);
  });

  it('forwards only descriptor-safe preset projections while preserving the selected source identity', async () => {
    const target = {
      label: 'Safe range',
      start: '2026-08-13',
      end: '2026-08-19',
    };
    const source = new Proxy(target, {
      get(): never {
        throw new Error('the nested picker must not read the preset source');
      },
      getOwnPropertyDescriptor(value, key): PropertyDescriptor | undefined {
        return Reflect.getOwnPropertyDescriptor(value, key);
      },
    });
    const unsafe = Object.defineProperty({}, 'label', {
      enumerable: true,
      get(): never {
        throw new Error('unsafe preset accessor');
      },
    });
    const el = (await fixture(
      html`<lr-date-input mode="range" open></lr-date-input>`,
    )) as LyraDateInput;

    el.presets = [unsafe, source] as unknown as typeof PRESETS;
    await el.updateComplete;
    const inner = picker(el) as LyraDatePicker;
    await inner.updateComplete;
    const buttons = Array.from(
      inner.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="preset-button"]'),
    );
    expect(buttons.map((button) => button.textContent?.trim())).to.deep.equal([
      'Safe range',
    ]);

    buttons[0]!.click();
    await inner.updateComplete;
    expect(inner.appliedPreset).to.equal(source);
  });

  it('keeps the forwarded picker renderable for malformed runtime collections', async () => {
    const el = (await fixture(
      html`<lr-date-input mode="range" open></lr-date-input>`,
    )) as LyraDateInput;

    el.presets = null as unknown as typeof PRESETS;
    await el.updateComplete;
    let inner = picker(el) as LyraDatePicker;
    await inner.updateComplete;
    expect(inner.shadowRoot!.querySelectorAll('[part~="preset-button"]')).to.have.lengthOf(0);

    el.presets = [null, PRESETS[0]] as unknown as typeof PRESETS;
    await el.updateComplete;
    inner = picker(el) as LyraDatePicker;
    await inner.updateComplete;
    expect(inner.shadowRoot!.querySelectorAll('[part~="preset-button"]')).to.have.lengthOf(1);
  });

  it('exposes the presets and preset-button parts through exportparts', async () => {
    const el = await openedInput();
    const exported = picker(el).getAttribute('exportparts') ?? '';

    expect(exported, 'presets must be reachable from outside').to.contain('presets');
    expect(exported, 'preset-button must be reachable from outside').to.contain('preset-button');
  });

  it('forwards the nested picker parts under the date-picker__ prefix', async () => {
    const el = await openedInput();
    await waitUntil(() => picker(el).shadowRoot?.querySelector('[part~="day"]') != null, 'the open picker renders days');
    const day = picker(el).shadowRoot!.querySelector('[part~="day"]');
    const style = document.createElement('style');
    style.textContent = 'lr-date-input::part(date-picker__day) { outline-color: rgb(1, 2, 3); }';
    document.head.append(style);
    try {
      expect(getComputedStyle(day!).outlineColor).to.equal('rgb(1, 2, 3)');
    } finally {
      style.remove();
    }
  });
});

// The start/end parts are inline-flex, so the part's own ellipsis never fired on slotted text.
describe("lr-date-input slotted adornment truncation", () => {
  const LONG = "Adornment text that is far too long.";

  for (const slot of ["start", "end"] as const) {
    it(`truncates a long slotted ${slot} text adornment with an ellipsis`, async () => {
      const el = (await fixture(html`
        <lr-date-input style="inline-size: 240px"
          ><span slot=${slot} id="adornment">${LONG}</span></lr-date-input
        >
      `)) as LyraDateInput;
      await el.updateComplete;
      const part = el.shadowRoot!.querySelector(`[part~="${slot}"]`) as HTMLElement;
      const adornment = el.querySelector("#adornment") as HTMLElement;
      const box = adornment.getBoundingClientRect();
      const partBox = part.getBoundingClientRect();
      expect(box.left, "start edge stays inside the part").to.be.at.least(partBox.left - 0.5);
      expect(box.right, "end edge stays inside the part").to.be.at.most(partBox.right + 0.5);
      expect(getComputedStyle(adornment).textOverflow).to.equal("ellipsis");
      expect(adornment.scrollWidth > adornment.clientWidth, "text overflows its box").to.equal(true);
    });
  }
});

describe("--lr-date-input-color and its deprecated --lr-date-input-text-color alias", () => {
  for (const [name, style] of [
    ["canonical", "--lr-date-input-color: rgb(1, 2, 3)"],
    ["deprecated", "--lr-date-input-text-color: rgb(1, 2, 3)"],
    ["canonical over deprecated", "--lr-date-input-color: rgb(1, 2, 3); --lr-date-input-text-color: rgb(9, 9, 9)"],
  ] as const) {
    it(`checks trigger color reach for ${name}`, async () => {
      const el = (await fixture(
        html`<lr-date-input style=${style}></lr-date-input>`
      )) as LyraDateInput;
      await el.updateComplete;
      const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="input-wrapper"]')!;
      expect(getComputedStyle(wrapper).color === "rgb(1, 2, 3)").to.equal(!name.startsWith('deprecated'));
    });
  }
});
