import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-date-input.js';
import '../../lr-button.js';
import type { LyraDateInput } from '../../lr-date-input.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import '../../../translations/fr/forms.js';
import '../../../translations/fr/shared.js';
import '../../../translations/fa/forms.js';
import '../../../translations/fa/shared.js';

interface WindowWithDate extends Window {
  Date: DateConstructor;
}

describe("blur/focus bubbling", () => {
  it("re-dispatches a bubbling, composed blur event when the native input blurs", async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    input.focus();
    const eventPromise = oneEvent(el, "blur");
    input.blur();
    const ev = await eventPromise;
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it("re-dispatches a bubbling, composed focus event when the native input focuses", async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    const eventPromise = oneEvent(el, "focus");
    input.focus();
    const ev = await eventPromise;
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it("paints hover feedback on the calendar expand button", async () => {
    const el = await fixture<LyraDateInput>(html`
      <lr-date-input style="--lr-date-input-action-hover-bg: rgb(4, 5, 6)"></lr-date-input>
    `);
    const expand = el.shadowRoot!.querySelector<HTMLElement>('[part="expand-button"]')!;
    try {
      await hoverUntilMatched(expand, "the calendar expand button must receive hover");
      await waitUntil(() => getComputedStyle(expand).backgroundColor === "rgb(4, 5, 6)");
    } finally {
      await resetMouse();
    }
  });
});

describe("start/end adornment slots", () => {
  const part = (el: LyraDateInput, name: string) =>
    el.shadowRoot!.querySelector(`[part="${name}"]`) as HTMLElement;

  it("renders a slotted glyph inside the input row, before the text field, with no consumer padding", async () => {
    const el = (await fixture(html`
      <lr-date-input size="s" label="Departure">
        <svg slot="start" width="12" height="12" aria-hidden="true">
          <circle cx="6" cy="6" r="5"></circle>
        </svg>
      </lr-date-input>
    `)) as LyraDateInput;
    await el.updateComplete;
    const start = part(el, "start");
    expect(start.hasAttribute("hidden")).to.be.false;
    const startRect = start.getBoundingClientRect();
    const rowRect = part(el, "input-wrapper").getBoundingClientRect();
    const inputRect = part(el, "input").getBoundingClientRect();
    expect(startRect.width).to.be.greaterThan(0);
    expect(startRect.left).to.be.at.least(rowRect.left);
    expect(startRect.right).to.be.at.most(inputRect.left + 1);
  });

  it("places the end adornment before the calendar toggle", async () => {
    const el = (await fixture(html`
      <lr-date-input label="Departure"><kbd slot="end">D</kbd></lr-date-input>
    `)) as LyraDateInput;
    await el.updateComplete;
    const end = part(el, "end");
    expect(end.hasAttribute("hidden")).to.be.false;
    expect(
      end.compareDocumentPosition(part(el, "expand-button")) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).to.be.greaterThan(0);
    expect(end.getBoundingClientRect().right).to.be.at.most(
      part(el, "expand-button").getBoundingClientRect().left + 1
    );
  });

  it("hides both wrappers when nothing is slotted", async () => {
    const el = (await fixture(
      html`<lr-date-input label="Departure"></lr-date-input>`
    )) as LyraDateInput;
    await el.updateComplete;
    expect(part(el, "start").hasAttribute("hidden")).to.be.true;
    expect(part(el, "end").hasAttribute("hidden")).to.be.true;
    expect(getComputedStyle(part(el, "start")).display).to.equal("none");
    expect(getComputedStyle(part(el, "end")).display).to.equal("none");
  });

  it("reveals the wrapper when an adornment is slotted in after first render", async () => {
    const el = (await fixture(
      html`<lr-date-input label="Departure"></lr-date-input>`
    )) as LyraDateInput;
    const glyph = document.createElement("span");
    glyph.slot = "end";
    glyph.textContent = "UTC";
    el.append(glyph);
    await waitUntil(() => !part(el, "end").hasAttribute("hidden"));
    expect(part(el, "end").hasAttribute("hidden")).to.be.false;
  });

  it('places the start adornment on the inline-start under dir="rtl"', async () => {
    const root = await fixture(html`
      <div dir="rtl">
        <lr-date-input label="Departure"
          ><span slot="start">⌕</span></lr-date-input
        >
      </div>
    `);
    const el = root.querySelector("lr-date-input") as LyraDateInput;
    await el.updateComplete;
    expect(part(el, "start").getBoundingClientRect().left).to.be.greaterThan(
      part(el, "input").getBoundingClientRect().left
    );
  });

  it("is accessible with adornments slotted", async () => {
    const el = (await fixture(html`
      <lr-date-input label="Departure" with-clear value="2026-07-15">
        <span slot="start" aria-hidden="true">⌕</span>
        <kbd slot="end">D</kbd>
      </lr-date-input>
    `)) as LyraDateInput;
    await el.updateComplete;
    expect(part(el, "clear-button") != null).to.equal(true);
    await expect(el).to.be.accessible();
  });
});

describe("control min-height knob and exact-height hatch", () => {
  const wrapper = (el: LyraDateInput): HTMLElement =>
    el.shadowRoot!.querySelector('[part="input-wrapper"]') as HTMLElement;

  it("does NOT declare the --lr-date-input-control-height sentinel (guards the lr-select trap)", async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    await el.updateComplete;
    expect(
      getComputedStyle(el)
        .getPropertyValue("--lr-date-input-control-height")
        .trim()
    ).to.equal("");
  });

  it("wires --lr-date-input-control-min-height per tier (rendered min-block-size)", async () => {
    const expected: Record<string, string> = {
      "2xs": "20px",
      xs: "24px",
      s: "32px",
      m: "36px",
      l: "40px",
      xl: "56px",
    };
    for (const [size, px] of Object.entries(expected)) {
      const el = (await fixture(
        html`<lr-date-input size=${size}></lr-date-input>`
      )) as LyraDateInput;
      await el.updateComplete;
      expect(
        getComputedStyle(wrapper(el)).minBlockSize,
        `size=${size}`
      ).to.equal(px);
    }
  });

  it("accepts the Web Awesome size spellings, rendering small/medium/large as s/m/l", async () => {
    const pairs: ReadonlyArray<readonly [string, string]> = [
      ["small", "s"],
      ["medium", "m"],
      ["large", "l"],
    ];
    for (const [alias, step] of pairs) {
      const aliasEl = (await fixture(
        html`<lr-date-input size=${alias}></lr-date-input>`
      )) as LyraDateInput;
      const stepEl = (await fixture(
        html`<lr-date-input size=${step}></lr-date-input>`
      )) as LyraDateInput;
      await aliasEl.updateComplete;
      await stepEl.updateComplete;
      expect(
        getComputedStyle(wrapper(aliasEl)).minBlockSize,
        `min-block-size for ${alias}`
      ).to.equal(getComputedStyle(wrapper(stepEl)).minBlockSize);
      expect(
        getComputedStyle(wrapper(aliasEl)).paddingBlockStart,
        `padding for ${alias}`
      ).to.equal(getComputedStyle(wrapper(stepEl)).paddingBlockStart);
      expect(
        wrapper(aliasEl).getBoundingClientRect().height,
        `laid-out height for ${alias}`
      ).to.equal(wrapper(stepEl).getBoundingClientRect().height);
    }
  });

  it("rounds the input row to a pill without a ::part() rule", async () => {
    const plain = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    const pill = (await fixture(
      html`<lr-date-input pill></lr-date-input>`
    )) as LyraDateInput;
    await plain.updateComplete;
    await pill.updateComplete;
    expect(pill.pill).to.be.true;
    expect(pill.getAttribute("pill")).to.equal("");
    expect(
      Number.parseFloat(getComputedStyle(wrapper(pill)).borderStartStartRadius)
    ).to.be.greaterThan(
      Number.parseFloat(getComputedStyle(wrapper(plain)).borderStartStartRadius)
    );
  });

  it('returns to the shared row height when the exact-height override is removed', async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    await el.updateComplete;
    const w = wrapper(el);
    const natural = getComputedStyle(w).blockSize;
    expect(Number.parseFloat(natural)).to.equal(
      Number.parseFloat(getComputedStyle(w).minBlockSize)
    );
    el.style.setProperty("--lr-date-input-control-height", "30px");
    await el.updateComplete;
    expect(getComputedStyle(w).blockSize).to.equal("30px");
    el.style.removeProperty("--lr-date-input-control-height");
    await el.updateComplete;
    expect(getComputedStyle(w).blockSize).to.equal(natural);
  });

  it("keeps the calendar toggle a >=24x24 target even when the height hatch crushes the row", async () => {
    // The exact-height cap does not crush the WCAG 2.2 SC 2.5.8 target: the expand button carries
    // its own un-gated --lr-icon-button-size floor, so it keeps 24x24 while overflowing a short row.
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15" with-clear></lr-date-input>`
    )) as LyraDateInput;
    el.style.setProperty("--lr-date-input-control-height", "16px");
    await el.updateComplete;
    const expandBtn = el.shadowRoot!.querySelector(
      '[part="expand-button"]'
    ) as HTMLElement;
    expect(expandBtn.getBoundingClientRect().height).to.be.greaterThan(24);
    expect(expandBtn.getBoundingClientRect().width).to.be.greaterThan(24);
    const clearBtn = el.shadowRoot!.querySelector(
      '[part="clear-button"]'
    ) as HTMLElement;
    expect(clearBtn.getBoundingClientRect().height).to.be.greaterThan(24);
    expect(clearBtn.getBoundingClientRect().width).to.be.greaterThan(24);
  });

  it("lets a consumer raise --lr-date-input-control-min-height past the row content", async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    await el.updateComplete;
    const w = wrapper(el);
    const natural = Number.parseFloat(getComputedStyle(w).blockSize);
    el.style.setProperty(
      "--lr-date-input-control-min-height",
      `${natural + 20}px`
    );
    await el.updateComplete;
    expect(Number.parseFloat(getComputedStyle(w).blockSize)).to.equal(
      natural + 20
    );
  });

  it("stays accessible with a pinned exact control height", async () => {
    const el = (await fixture(
      html`<lr-date-input
        value="2026-07-15"
        style="--lr-date-input-control-height: 44px;"
      ></lr-date-input>`
    )) as LyraDateInput;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

//    no-ops, parse fallbacks, and range-text edge cases. ---------------------
describe("locale day/month/year order fallback", () => {
  it("falls back to the runtime default locale order when locale resolution is empty", async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    Object.defineProperty(el, "effectiveLocale", {
      get: () => "",
      configurable: true,
    });
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    input.value = "03/04/2026";
    input.dispatchEvent(new Event("change"));
    expect(el.value).to.match(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("falls back to month/day/year field order when Intl.DateTimeFormat rejects the locale outright", async () => {
    // "not_a_locale" is malformed enough that `new Intl.DateTimeFormat(...)` itself throws a
    // RangeError -- localeDateOrder()'s own try/catch must fall back to its hardcoded default
    // rather than letting that propagate out of a keystroke handler. It can also never have a
    // registered catalog, so this intentionally exercises the dev-mode locale-fallback warning
    // path too -- swallow it rather than letting it reach strict-console lanes.
    const originalWarn = console.warn;
    console.warn = () => {};
    let el: LyraDateInput;
    try {
      el = (await fixture(
        html`<lr-date-input locale="not_a_locale"></lr-date-input>`
      )) as LyraDateInput;
    } finally {
      console.warn = originalWarn;
    }
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    input.value = "07/15/2026"; // month/day/year fallback order -> July 15, 2026
    input.dispatchEvent(new Event("change"));
    expect(el.value).to.equal("2026-07-15");
  });

  it("falls back to month/day/year field order when Intl reports fewer than three date fields", async () => {
    const original = Intl.DateTimeFormat.prototype.formatToParts;
    Intl.DateTimeFormat.prototype.formatToParts = function (
      ...args: Parameters<typeof original>
    ) {
      return original.apply(this, args).filter((p) => p.type !== "year");
    };
    try {
      const el = (await fixture(
        html`<lr-date-input></lr-date-input>`
      )) as LyraDateInput;
      const input = el.shadowRoot!.querySelector(
        '[part="input"]'
      ) as HTMLInputElement;
      input.value = "07/15/2026"; // month/day/year under the forced fallback -> July 15, 2026
      input.dispatchEvent(new Event("change"));
      expect(el.value).to.equal("2026-07-15");
    } finally {
      Intl.DateTimeFormat.prototype.formatToParts = original;
    }
  });

  it("expands a 2-digit year in an ambiguous locale-ordered date to the 2000s", async () => {
    const el = (await fixture(
      html`<lr-date-input locale="en-GB"></lr-date-input>`
    )) as LyraDateInput;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    input.value = "15/07/26"; // en-GB day/month/year -> 15 July, year 26 -> 2026
    input.dispatchEvent(new Event("change"));
    expect(el.value).to.equal("2026-07-15");
  });
});

describe("focus indicator per appearance", () => {
  for (const appearance of [
    "outlined",
    "filled",
    "filled-outlined",
    "accent",
    "plain",
  ] as const) {
    it(`retints the ${appearance} input row's border while focus is inside it (WCAG 2.4.7)`, async () => {
      const el = (await fixture(html`
        <lr-date-input data-lr-theme-scope
          appearance=${appearance}
          style="--lr-transition-fast: 0s; --lr-date-input-focus-border-color: rgb(1, 2, 3);"
        ></lr-date-input>
      `)) as LyraDateInput;
      await el.updateComplete;
      const wrapper = el.shadowRoot!.querySelector<HTMLElement>(
        '[part="input-wrapper"]'
      )!;
      const field = el.shadowRoot!.querySelector<HTMLInputElement>(
        '[part="input"]'
      )!;
      const resting = getComputedStyle(wrapper).borderTopColor;
      field.focus();
      await el.updateComplete;
      const focused = getComputedStyle(wrapper).borderTopColor;
      expect(focused, `${appearance} focus-within border`).to.equal(
        "rgb(1, 2, 3)"
      );
      expect(focused, `${appearance} focus vs resting border`).to.not.equal(
        resting
      );
      field.blur();
    });
  }
});

describe("appearance renders the full shared vocabulary", () => {
  it("renders accent distinctly from the outlined default", async () => {
    const outlined = (await fixture(
      html`<lr-date-input appearance="outlined"></lr-date-input>`
    )) as LyraDateInput;
    const accent = (await fixture(
      html`<lr-date-input appearance="accent"></lr-date-input>`
    )) as LyraDateInput;
    await outlined.updateComplete;
    await accent.updateComplete;
    expect(accent.appearance).to.equal("accent");
    expect(accent.getAttribute("appearance")).to.equal("accent");
    const outlinedWrapper = outlined.shadowRoot!.querySelector<HTMLElement>(
      '[part="input-wrapper"]'
    )!;
    const accentWrapper = accent.shadowRoot!.querySelector<HTMLElement>(
      '[part="input-wrapper"]'
    )!;
    expect(
      getComputedStyle(accentWrapper).backgroundColor,
      "accent vs outlined background"
    ).to.not.equal(getComputedStyle(outlinedWrapper).backgroundColor);
  });

  it("renders plain distinctly from the outlined default", async () => {
    const outlined = (await fixture(
      html`<lr-date-input appearance="outlined"></lr-date-input>`
    )) as LyraDateInput;
    const plain = (await fixture(
      html`<lr-date-input appearance="plain"></lr-date-input>`
    )) as LyraDateInput;
    await outlined.updateComplete;
    await plain.updateComplete;
    expect(plain.appearance).to.equal("plain");
    expect(plain.getAttribute("appearance")).to.equal("plain");
    const outlinedWrapper = outlined.shadowRoot!.querySelector<HTMLElement>(
      '[part="input-wrapper"]'
    )!;
    const plainWrapper = plain.shadowRoot!.querySelector<HTMLElement>(
      '[part="input-wrapper"]'
    )!;
    expect(
      getComputedStyle(plainWrapper).borderTopColor,
      "plain vs outlined border"
    ).to.not.equal(getComputedStyle(outlinedWrapper).borderTopColor);
  });

  it("clamps a genuinely unknown attribute set at first parse to the default", async () => {
    const el = (await fixture(
      html`<lr-date-input appearance="bogus"></lr-date-input>`
    )) as LyraDateInput;
    await el.updateComplete;
    expect(el.appearance).to.equal("outlined");
    expect(el.getAttribute("appearance")).to.equal("outlined");
  });

  it("clamps a genuinely unknown attribute written later, repairing the raw attribute", async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    el.setAttribute("appearance", "bogus");
    await el.updateComplete;
    expect(el.appearance).to.equal("outlined");
    expect(el.getAttribute("appearance")).to.equal("outlined");
  });

  it("keeps every documented value unchanged", async () => {
    for (const appearance of [
      "outlined",
      "filled",
      "filled-outlined",
      "accent",
      "plain",
    ] as const) {
      const el = (await fixture(
        html`<lr-date-input></lr-date-input>`
      )) as LyraDateInput;
      el.setAttribute("appearance", appearance);
      await el.updateComplete;
      expect(el.appearance).to.equal(appearance);
      expect(el.getAttribute("appearance")).to.equal(appearance);
    }
  });
});

describe("reviewed date-input parity surface", () => {
  it("exposes and reflects reviewed wrapper and delegated defaults", async () => {
    const el = (await fixture(
      html`<lr-date-input></lr-date-input>`
    )) as LyraDateInput;
    expect(el.appearance).to.equal("outlined");
    expect(el.assumeInteractionOn).to.deep.equal(["input"]);
    expect(el.disabledDates).to.equal("");
    expect(el.distance).to.equal(0);
    expect(el.maxRange).to.equal(0);
    expect(el.minRange).to.equal(0);
    expect(el.pageBy).to.equal("months");
    expect(el.placement).to.equal("bottom-start");
    expect(el.today).to.equal("");
    expect(el.validators).to.deep.equal([]);
    el.appearance = "filled";
    el.distance = 7;
    el.maxRange = 9;
    el.minRange = 2;
    el.pageBy = "single";
    el.today = "2026-07-04";
    el.withHint = true;
    el.withLabel = true;
    el.withWeekNumbers = true;
    await el.updateComplete;
    expect(el.getAttribute("appearance")).to.equal("filled");
    expect(el.getAttribute("distance")).to.equal("7");
    expect(el.getAttribute("max-range")).to.equal("9");
    expect(el.getAttribute("min-range")).to.equal("2");
    expect(el.getAttribute("page-by")).to.equal("single");
    expect(el.getAttribute("today")).to.equal("2026-07-04");
    expect(el.hasAttribute("with-week-numbers")).to.be.true;
  });

  it("round-trips Date IDLs and keeps an incomplete range out of FormData", async () => {
    const form = (await fixture(html`
      <form><lr-date-input name="period" mode="range"></lr-date-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-date-input") as LyraDateInput;
    el.valueAsRange = {
      from: new Date(2026, 6, 10),
      to: new Date(2026, 6, 15),
    };
    expect(el.value).to.equal("2026-07-10/2026-07-15");
    expect(new FormData(form).get("period")).to.equal("2026-07-10/2026-07-15");
    el.value = "2026-07-10";
    expect(new FormData(form).get("period")).to.equal("");
    el.mode = "single";
    el.valueAsDate = new Date(2026, 6, 20);
    expect(el.value).to.equal("2026-07-20");
    expect(el.valueAsDate?.getDate()).to.equal(20);
  });

  it("accepts branded Date values from another realm for values, ranges, and disabled dates", async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const frameWindow = frame.contentWindow as WindowWithDate | null;
    if (!frameWindow) throw new Error('The iframe window was unavailable.');
    const ForeignDate = frameWindow.Date;
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;

    const single = new ForeignDate(2026, 6, 12);
    expect(single instanceof Date).to.equal(false);
    el.valueAsDate = single;
    expect(el.value).to.equal("2026-07-12");

    el.mode = "range";
    el.valueAsRange = {
      from: new ForeignDate(2026, 6, 20),
      to: new ForeignDate(2026, 6, 10),
    };
    expect(el.value).to.equal("2026-07-10/2026-07-20");

    el.mode = "single";
    el.value = "2026-07-15";
    el.disabledDates = [new ForeignDate(2026, 6, 16)];
    el.show();
    await el.updateComplete;
    const picker = el.shadowRoot!.querySelector(
      "lr-date-picker"
    ) as LyraDatePicker;
    await picker.updateComplete;
    const disabledDay = picker.shadowRoot!.querySelector(
      '[data-date="2026-07-16"]'
    ) as HTMLButtonElement;
    expect(disabledDay.disabled).to.equal(true);
  });

  it("rejects structural Date lookalikes for values, ranges, and disabled dates", async () => {
    const forged = {
      getTime: () => new Date(2026, 6, 16).getTime(),
      getFullYear: () => 2026,
      getMonth: () => 6,
      getDate: () => 16,
      [Symbol.toStringTag]: "Date",
    } as unknown as Date;
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;

    el.valueAsDate = forged;
    expect(el.value).to.equal("");

    el.mode = "range";
    el.valueAsRange = { from: forged, to: new Date(2026, 6, 20) };
    expect(el.value).to.equal("");

    el.mode = "single";
    el.value = "2026-07-15";
    el.disabledDates = [forged];
    el.show();
    await el.updateComplete;
    const picker = el.shadowRoot!.querySelector(
      "lr-date-picker"
    ) as LyraDatePicker;
    await picker.updateComplete;
    const ordinaryDay = picker.shadowRoot!.querySelector(
      '[data-date="2026-07-16"]'
    ) as HTMLButtonElement;
    expect(ordinaryDay.disabled).to.equal(false);
  });

  it("makes clear() inert while blank, disabled, or readonly and emits the reviewed trio otherwise", async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    const events: Event[] = [];
    for (const name of ["lr-clear", "input", "change"])
      el.addEventListener(name, (event) => events.push(event));
    el.disabled = true;
    el.clear();
    expect(el.value).to.equal("2026-07-15");
    el.disabled = false;
    el.readonly = true;
    el.clear();
    expect(el.value).to.equal("2026-07-15");
    el.readonly = false;
    el.clear();
    expect(el.value).to.equal("");
    expect(events.map((event) => event.type)).to.deep.equal([
      "input",
      "change",
      "lr-clear",
    ]);
    expect(events[2] instanceof CustomEvent).to.be.true;
    expect(events[0] instanceof InputEvent).to.be.true;
    expect((events[0] as InputEvent).inputType).to.equal(
      "deleteContentBackward"
    );
    expect(events[1] instanceof CustomEvent, "change is a native Event").to.be.false;
    for (const event of events) {
      expect(event.target === el, event.type).to.be.true;
      expect(event.bubbles, event.type).to.be.true;
      expect(event.composed, event.type).to.be.true;
      expect(event.cancelable, event.type).to.be.false;
    }
    events.length = 0;
    el.clear();
    expect(events).to.deep.equal([]);
  });

  it("honors cancelable show/hide vetoes and emits after events only after a settled transition", async () => {
    const el = (await fixture(html`
      <lr-date-input
        style="--show-duration: 1ms; --hide-duration: 1ms"
      ></lr-date-input>
    `)) as LyraDateInput;
    let showRequest: Event | undefined;
    const vetoShow = (event: Event): void => {
      showRequest = event;
      event.preventDefault();
    };
    el.addEventListener("lr-show", vetoShow);
    await el.show();
    expect(showRequest?.cancelable).to.be.true;
    expect(el.open).to.be.false;
    el.removeEventListener("lr-show", vetoShow);

    const afterShow = oneEvent(el, "lr-after-show");
    await el.show();
    const shown = await afterShow;
    expect(shown.cancelable).to.be.false;
    expect(el.open).to.be.true;

    let hideRequest: Event | undefined;
    const vetoHide = (event: Event): void => {
      hideRequest = event;
      event.preventDefault();
    };
    el.addEventListener("lr-hide", vetoHide);
    await el.hide();
    expect(hideRequest?.cancelable).to.be.true;
    expect(el.open).to.be.true;
    el.removeEventListener("lr-hide", vetoHide);
    const afterHide = oneEvent(el, "lr-after-hide");
    await el.hide();
    const hidden = await afterHide;
    expect(hidden.cancelable).to.be.false;
    expect(el.open).to.be.false;
  });

  it("closes an open calendar with Escape and restores focus to the native date field", async () => {
    const el = (await fixture(html`
      <lr-date-input
        style="--show-duration: 1ms; --hide-duration: 1ms"
      ></lr-date-input>
    `)) as LyraDateInput;
    const input = el.input!;
    input.focus();

    await el.show();
    expect(el.open).to.be.true;

    const afterHide = oneEvent(el, "lr-after-hide");
    const escape = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    el.ownerDocument.dispatchEvent(escape);
    await afterHide;

    expect(escape.defaultPrevented).to.be.true;
    expect(el.open).to.be.false;
    expect(el.shadowRoot!.activeElement === input).to.equal(true);
  });

  it("repositions an open popup when placement or distance changes", async () => {
    const el = (await fixture(
      html`<lr-date-input open></lr-date-input>`
    )) as LyraDateInput;
    await el.updateComplete;
    const state = el as unknown as { cleanupFn?: () => void };
    const initialCleanup = state.cleanupFn;
    expect(initialCleanup).to.be.a("function");

    el.placement = "top-end";
    await el.updateComplete;
    const placementCleanup = state.cleanupFn;
    expect(placementCleanup).to.be.a("function").and.not.equal(initialCleanup);

    el.distance = 8;
    await el.updateComplete;
    expect(state.cleanupFn).to.be.a("function").and.not.equal(placementCleanup);
  });

  it("keeps blur/change/focus/input/clear non-cancelable", async () => {
    const el = (await fixture(
      html`<lr-date-input value="2026-07-15"></lr-date-input>`
    )) as LyraDateInput;
    const seen = new Map<string, Event>();
    // `lr-invalid` is deliberately absent: it aliases the native `invalid` event, which IS a real
    // veto point (cancelling it suppresses the browser's own validation UI), so it is emitted
    // cancelable — see the test below.
    const notifications = ["blur", "change", "focus", "input", "lr-clear"];
    for (const name of notifications) {
      el.addEventListener(name, (event) => seen.set(name, event));
    }
    el.focus();
    el.blur();
    el.clear();
    el.required = true;
    el.checkValidity();
    await el.updateComplete;
    for (const name of notifications) {
      expect(seen.get(name), `${name} fired`).to.exist;
      expect(seen.get(name)?.cancelable, name).to.be.false;
    }
  });

  it("emits lr-invalid cancelable and forwards its cancellation to the native invalid event", async () => {
    const el = (await fixture(
      html`<lr-date-input required></lr-date-input>`
    )) as LyraDateInput;
    await el.updateComplete;

    const seen: CustomEvent[] = [];
    el.addEventListener("lr-invalid", (event) =>
      seen.push(event as CustomEvent)
    );
    const natives: Event[] = [];
    el.addEventListener("invalid", (event) => natives.push(event));

    expect(el.reportValidity(), "a required-and-empty date input is invalid").to
      .be.false;
    expect(seen.length, "lr-invalid fired").to.equal(1);
    expect(seen[0]?.cancelable, "lr-invalid is cancelable").to.be.true;
    expect(natives.length, "the native invalid event fired too").to.equal(1);
    expect(natives[0]?.defaultPrevented, "nothing cancelled it").to.be.false;

    // Cancelling the alias must cancel the platform event it aliases — that is the whole point of
    // making it cancelable: an app rendering its own error banner suppresses the native bubble.
    const veto = (event: Event): void => event.preventDefault();
    el.addEventListener("lr-invalid", veto);
    el.reportValidity();
    el.removeEventListener("lr-invalid", veto);
    expect(natives.length, "a second invalid event fired").to.equal(2);
    expect(
      natives[1]?.defaultPrevented,
      "preventDefault() on the alias reached the native event"
    ).to.be.true;
  });

  it("relays typed input/change and focus/blur once with native constructors and payload", async () => {
    const wrapper = await fixture(html`
      <div>
        <button id="related">Related</button><lr-date-input></lr-date-input>
      </div>
    `);
    const el = wrapper.querySelector("lr-date-input") as LyraDateInput;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      '[part="input"]'
    ) as HTMLInputElement;
    const related = wrapper.querySelector("#related") as HTMLButtonElement;
    const valueEvents: Event[] = [];
    const focusEvents: FocusEvent[] = [];
    for (const name of ["input", "change"])
      el.addEventListener(name, (event) => valueEvents.push(event));
    for (const name of ["focus", "blur"]) {
      el.addEventListener(name, (event) =>
        focusEvents.push(event as FocusEvent)
      );
    }

    input.value = "2026-07-20";
    input.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        composed: true,
        data: "0",
        inputType: "insertText",
      })
    );
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    input.dispatchEvent(new FocusEvent("focus", { relatedTarget: related }));
    input.dispatchEvent(new FocusEvent("blur", { relatedTarget: related }));

    expect(el.value).to.equal("2026-07-20");
    expect(valueEvents.map((event) => event.type)).to.deep.equal([
      "input",
      "change",
    ]);
    expect(valueEvents[0] instanceof InputEvent).to.be.true;
    expect((valueEvents[0] as InputEvent).data).to.equal("0");
    expect((valueEvents[0] as InputEvent).inputType).to.equal("insertText");
    expect(valueEvents[1] instanceof CustomEvent).to.be.false;
    expect(focusEvents.map((event) => event.type)).to.deep.equal([
      "focus",
      "blur",
    ]);
    expect(focusEvents.every((event) => event instanceof FocusEvent)).to.be
      .true;
    expect(focusEvents.every((event) => event.relatedTarget === related)).to.be
      .true;
    for (const event of [...valueEvents, ...focusEvents]) {
      expect(event.target === el, event.type).to.be.true;
      expect(event.bubbles, event.type).to.be.true;
      expect(event.composed, event.type).to.be.true;
      expect(event.cancelable, event.type).to.be.false;
    }
  });

  it("relays the nested picker native input/change pair exactly once", async () => {
    const el = (await fixture(html`
      <lr-date-input value="2026-07-15" open></lr-date-input>
    `)) as LyraDateInput;
    await el.updateComplete;
    const picker = el.shadowRoot!.querySelector(
      "lr-date-picker"
    ) as LyraDatePicker;
    await picker.updateComplete;
    const seen: Event[] = [];
    for (const name of ["input", "change"])
      el.addEventListener(name, (event) => seen.push(event));

    (
      picker.shadowRoot!.querySelector(
        '[data-date="2026-07-20"]'
      ) as HTMLButtonElement
    ).click();

    expect(seen.map((event) => event.type)).to.deep.equal(["input", "change"]);
    expect(seen[0] instanceof InputEvent).to.be.true;
    expect(seen[1] instanceof CustomEvent).to.be.false;
    expect(seen.every((event) => event.target === el)).to.be.true;
  });

  it("forwards reviewed date constraints, callbacks, slots, and dynamic day slots", async () => {
    const el = (await fixture(html`
      <lr-date-input value="2026-07-15" with-clear with-week-numbers>
        <span slot="clear-icon">Clear it</span>
        <span slot="expand-icon">Open it</span>
        <span slot="previous-icon">Prev</span>
        <span slot="next-icon">Next</span>
        <span slot="footer">Footer</span>
        <span slot="day-2026-07-15">Payday</span>
      </lr-date-input>
    `)) as LyraDateInput;
    el.disabledDates = ["2026-07-16"];
    el.disabledDaysOfWeek = "sun";
    el.isDateDisabled = (date) => date.getDate() === 17;
    el.dayContent = (date) => (date.getDate() === 18 ? "Custom 18" : undefined);
    el.show();
    await el.updateComplete;
    const picker = el.shadowRoot!.querySelector(
      "lr-date-picker"
    ) as LyraDatePicker;
    await picker.updateComplete;
    expect(picker.disabledDates).to.equal(el.disabledDates);
    expect(picker.disabledDaysOfWeek).to.equal("sun");
    expect(picker.isDateDisabled).to.equal(el.isDateDisabled);
    expect(picker.withWeekNumbers).to.be.true;
    expect(
      picker
        .shadowRoot!.querySelector('[data-date="2026-07-16"]')!
        .getAttribute("part")
    ).to.include("day-disabled");
    const daySlot = picker.shadowRoot!.querySelector(
      '[data-date="2026-07-15"] slot[name="day-2026-07-15"]'
    ) as HTMLSlotElement;
    const forwardingSlot = daySlot.assignedElements()[0] as HTMLSlotElement;
    expect(forwardingSlot.assignedElements()[0]?.textContent).to.include(
      "Payday"
    );
    expect(
      picker.shadowRoot!.querySelector('[data-date="2026-07-18"]')!.textContent
    ).to.include("Custom 18");
  });

  it("forwards day content added or removed while the calendar is open", async () => {
    const el = (await fixture(html`<lr-date-input value="2026-07-15"></lr-date-input>`)) as LyraDateInput;
    await el.show();
    const picker = el.shadowRoot!.querySelector("lr-date-picker") as LyraDatePicker;
    await picker.updateComplete;
    const shown = (): string => {
      const daySlot = picker.shadowRoot!.querySelector<HTMLSlotElement>(
        '[data-date="2026-07-20"] slot[name="day-2026-07-20"]'
      );
      const forwarding = daySlot?.assignedElements()[0] as HTMLSlotElement | undefined;
      return forwarding?.assignedElements().map((node) => node.textContent).join("") ?? "";
    };
    const badge = Object.assign(document.createElement("span"), { slot: "day-2026-07-20", textContent: "Due" });
    el.append(badge);
    await el.updateComplete;
    await picker.updateComplete;
    expect(shown(), "late day content appears in the open calendar").to.equal("Due");
    badge.remove();
    await el.updateComplete;
    await picker.updateComplete;
    expect(shown()).to.equal("");
  });

  it("publishes reviewed states and parts and supports SSR label/hint hints", async () => {
    const el = (await fixture(html`
      <lr-date-input mode="range" open with-label with-hint></lr-date-input>
    `)) as LyraDateInput;
    await el.updateComplete;
    for (const part of [
      "date-input",
      "base",
      "form-control",
      "form-control-input",
      "form-control-label",
      "label",
      "input-wrapper",
      "input",
      "range-separator",
      "segment",
      "segment-literal",
      "start",
      "end",
      "expand-button",
      "expand-icon",
      "popup",
      "date-picker",
      "hint",
    ]) {
      expect(el.shadowRoot!.querySelector(`[part~="${part}"]`), part).to.exist;
    }
    expect(el.internals.states.has("blank")).to.be.true;
    expect(el.internals.states.has("open")).to.be.true;
    expect(el.internals.states.has("range")).to.be.true;
    expect(el.internals.states.has("disabled")).to.be.false;
    expect(
      (
        el.shadowRoot!.querySelector(
          '[part~="form-control-label"]'
        ) as HTMLElement
      ).hidden
    ).to.be.false;
    expect(
      (el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement).hidden
    ).to.be.false;
  });

  it("exposes validationTarget/resetValidity and is accessible while open and populated", async () => {
    const el = (await fixture(html`
      <lr-date-input
        label="Reporting period"
        hint="Pick a start and end date"
        mode="range"
        value="2026-07-10/2026-07-15"
        open
        with-week-numbers
      ></lr-date-input>
    `)) as LyraDateInput;
    await el.updateComplete;
    expect(el.validationTarget?.localName).to.equal("input");
    el.setCustomValidity("No longer available");
    expect(el.validity.customError).to.be.true;
    el.resetValidity();
    expect(el.validity.customError).to.be.false;
    await expect(el).shadowDom.to.be.accessible();
  });
});
