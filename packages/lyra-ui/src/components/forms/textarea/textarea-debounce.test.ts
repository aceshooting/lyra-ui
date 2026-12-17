import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-textarea.js';
import type { LyraTextarea } from '../../lr-textarea.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';

describe("lr-textarea with-count", () => {
  const countOf = (el: LyraTextarea) =>
    el.shadowRoot!.querySelector('[part="count"]') as HTMLElement;

  it("renders no count element by default", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea value="abc" aria-label="Notes"></lr-textarea>`
    );
    expect(el.withCount).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="count"]').length).to.equal(
      0
    );
  });

  it("counts characters, and switches to a remaining-characters readout under maxlength", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea
        with-count
        value="abcd"
        aria-label="Notes"
      ></lr-textarea>`
    );
    expect(el.getAttribute("with-count")).to.equal("");
    el.strings = {
      textareaCharacterCount: {
        one: "{count} caractère",
        other: "{count} caractères",
      },
      textareaCharactersRemaining: {
        one: "{count} restant",
        other: "{count} restants",
      },
    };
    await el.updateComplete;
    expect(countOf(el).textContent!.trim()).to.equal("4 caractères");

    el.maxlength = 10;
    await el.updateComplete;
    expect(countOf(el).textContent!.trim()).to.equal("6 restants");

    el.value = "abcdefghi";
    await el.updateComplete;
    expect(countOf(el).textContent!.trim()).to.equal("1 restant");
  });

  it("never reports a negative remaining count for a script-assigned over-length value", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea
        with-count
        maxlength="3"
        aria-label="Notes"
      ></lr-textarea>`
    );
    el.strings = { textareaCharactersRemaining: "{count} left" };
    el.value = "abcdef";
    await el.updateComplete;
    expect(countOf(el).textContent!.trim()).to.equal("0 left");
  });

  it("ignores an unparseable maxlength attribute rather than rendering NaN", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea
        with-count
        value="ab"
        maxlength="oops"
        aria-label="Notes"
      ></lr-textarea>`
    );
    el.strings = { textareaCharacterCount: "{count} chars" };
    await el.updateComplete;
    expect(countOf(el).textContent!.trim()).to.equal("2 chars");
  });

  it("keeps both shadow count copies out of the accessibility tree and pre-mounts a polite sink", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea with-count value="ab" aria-label="Notes"></lr-textarea>`
    );
    expect(countOf(el).getAttribute("aria-hidden")).to.equal("true");
    const mirror = el.shadowRoot!.querySelector(
      ".count-announcement"
    ) as HTMLElement;
    expect(mirror.getAttribute("aria-hidden")).to.equal("true");
    expect(
      el.shadowRoot!.querySelector('[aria-live], [role="status"]') === null
    ).to.be.true;
    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
    )!;
    expect(Boolean(sink), "the sink is mounted before typing starts").to.be
      .true;
    expect(sink.childElementCount).to.equal(0);
  });

  it("is accessible with the count rendered", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea
        with-count
        maxlength="20"
        value="ab"
        label="Notes"
      ></lr-textarea>`
    );
    expect(el.shadowRoot!.querySelectorAll('[part="count"]').length).to.equal(
      1
    );
    await expect(el).to.be.accessible();
  });
});

describe('lr-textarea resize="horizontal"', () => {
  it("forwards the horizontal resize mode to the native textarea", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    el.resize = "horizontal";
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(textarea.style.resize).to.equal("horizontal");
    expect(getComputedStyle(textarea).resize).to.equal("horizontal");
  });
});

describe("lr-textarea scrollPosition()", () => {
  it("reads back the native scroll offsets and writes each axis independently", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea
        rows="2"
        value="a
b
c
d
e
f
g
h
i
j"
        aria-label="Notes"
      ></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(el.scrollPosition()).to.deep.equal({ top: 0, left: 0 });
    el.scrollPosition({ top: 12 });
    expect(textarea.scrollTop).to.equal(12);
    expect(el.scrollPosition()!.top).to.equal(12);
    el.scrollPosition({ left: 0 });
    expect(el.scrollPosition()!.left).to.equal(0);
    expect(el.scrollPosition({ top: 4 })).to.equal(undefined);
    expect(textarea.scrollTop).to.equal(4);
  });
});

describe("lr-textarea with-count live announcement", () => {
  it("appends the count to the light-DOM polite sink once typing pauses", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea with-count aria-label="Notes"></lr-textarea>`
    );
    el.strings = { textareaCharacterCount: "{count} chars" };
    await el.updateComplete;
    const mirror = el.shadowRoot!.querySelector(
      ".count-announcement"
    ) as HTMLElement;
    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
    )!;
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    // Shortened through the test seam.
    (el as unknown as { countAnnounceDelay: number }).countAnnounceDelay = 40;
    textarea.value = "abc";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    // Still silent immediately after the keystroke -- announcing per character would talk over
    // the character just typed.
    expect(mirror.textContent!.trim()).to.equal("");
    expect(sink.childElementCount).to.equal(0);
    await waitUntil(() => sink.childElementCount === 1, "the count was never announced");
    await el.updateComplete;
    expect(mirror.textContent!.trim()).to.equal("3 chars");
    expect(
      Array.from(sink.children, (child) => child.textContent)
    ).to.deep.equal(["3 chars"]);
  });

  it("keeps a debounced count silent while the textarea host is hidden", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea hidden with-count aria-label="Notes"></lr-textarea>`
    );
    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
    )!;
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;

    (el as unknown as { countAnnounceDelay: number }).countAnnounceDelay = 40;
    textarea.value = "abc";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    // wait-reason: asserting no count announcement fires after a fast-path edit (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 160));

    expect(sink.childElementCount).to.equal(0);
  });

  it("releases on disconnect and reconnects without replaying the last count", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea with-count aria-label="Notes"></lr-textarea>`
    );
    const selector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`;
    expect(document.querySelector(selector) !== null).to.be.true;

    el.remove();
    expect(document.querySelector(selector) === null).to.be.true;

    document.body.append(el);
    const sink = document.querySelector<HTMLElement>(selector)!;
    expect(Boolean(sink)).to.be.true;
    expect(sink.childElementCount).to.equal(0);
    el.remove();
  });

  it("rebinds resize observation, animation frames, and count timers to an adopted realm", async () => {
    const frame = document.createElement("iframe");
    const loaded = oneEvent(frame, "load");
    frame.srcdoc = "<!doctype html><html><body></body></html>";
    document.body.append(frame);
    await loaded;

    const frameWindow = frame.contentWindow!;
    const frameDocument = frame.contentDocument!;
    const frameResizeObserverDescriptor = Object.getOwnPropertyDescriptor(
      frameWindow,
      'ResizeObserver',
    );
    const originalFrameRequestAnimationFrame =
      frameWindow.requestAnimationFrame;
    const originalFrameCancelAnimationFrame = frameWindow.cancelAnimationFrame;
    const originalFrameSetTimeout = frameWindow.setTimeout;
    const originalFrameClearTimeout = frameWindow.clearTimeout;
    const originalParentRequestAnimationFrame = window.requestAnimationFrame;
    const originalParentSetTimeout = window.setTimeout;
    let resizeCallback: ResizeObserverCallback | undefined;
    let frameObserverConstructions = 0;
    let frameAnimationFrames = 0;
    let frameAnimationCancels = 0;
    let frameCountTimers = 0;
    let frameTimerClears = 0;
    let parentAnimationFrames = 0;
    let parentCountTimers = 0;

    class TrackingResizeObserver implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        frameObserverConstructions += 1;
        resizeCallback = callback;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }

    Object.defineProperty(frameWindow, 'ResizeObserver', {
      configurable: true,
      writable: true,
      value: TrackingResizeObserver,
    });
    frameWindow.requestAnimationFrame = (() => {
      frameAnimationFrames += 1;
      return 71;
    }) as typeof frameWindow.requestAnimationFrame;
    frameWindow.cancelAnimationFrame = ((handle: number) => {
      if (handle === 71) frameAnimationCancels += 1;
    }) as typeof frameWindow.cancelAnimationFrame;
    frameWindow.setTimeout = ((_handler: TimerHandler, timeout?: number) => {
      if (timeout === 1000) frameCountTimers += 1;
      return 72;
    }) as typeof frameWindow.setTimeout;
    frameWindow.clearTimeout = ((handle?: number) => {
      if (handle === 72) frameTimerClears += 1;
    }) as typeof frameWindow.clearTimeout;
    window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      parentAnimationFrames += 1;
      return originalParentRequestAnimationFrame(callback);
    }) as typeof window.requestAnimationFrame;
    window.setTimeout = ((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      if (timeout === 1000) parentCountTimers += 1;
      return originalParentSetTimeout(handler, timeout, ...args);
    }) as typeof window.setTimeout;

    let el: LyraTextarea | undefined;
    try {
      // Render in the defining realm before adoption so Lit's constructed styles are installed.
      el = await fixture<LyraTextarea>(html`
        <lr-textarea resize="auto" with-count aria-label="Notes"></lr-textarea>
      `);
      el.remove();
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      expect(frameObserverConstructions).to.equal(1);

      const textarea = el.input!;
      textarea.value = "abc";
      textarea.dispatchEvent(
        new frameWindow.InputEvent("input", { bubbles: true })
      );
      expect(frameCountTimers).to.equal(1);
      expect(parentCountTimers).to.equal(0);

      resizeCallback?.(
        [{ contentRect: { width: 999 } } as ResizeObserverEntry],
        {} as ResizeObserver
      );
      expect(frameAnimationFrames).to.equal(1);
      expect(parentAnimationFrames).to.equal(0);

      el.remove();
      expect(frameTimerClears).to.equal(1);
      expect(frameAnimationCancels).to.equal(1);
    } finally {
      el?.remove();
      if (frameResizeObserverDescriptor) {
        Object.defineProperty(frameWindow, 'ResizeObserver', frameResizeObserverDescriptor);
      } else {
        Reflect.deleteProperty(frameWindow, 'ResizeObserver');
      }
      frameWindow.requestAnimationFrame = originalFrameRequestAnimationFrame;
      frameWindow.cancelAnimationFrame = originalFrameCancelAnimationFrame;
      frameWindow.setTimeout = originalFrameSetTimeout;
      frameWindow.clearTimeout = originalFrameClearTimeout;
      window.requestAnimationFrame = originalParentRequestAnimationFrame;
      window.setTimeout = originalParentSetTimeout;
      frame.remove();
    }
  });
});

describe("lr-textarea unset-regression for the 8.0 opt-ins", () => {
  it("renders the committed DOM and field styling when size/appearance/with-count are left alone", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea value="abc" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(el.shadowRoot!.querySelectorAll('[part="count"]').length).to.equal(
      0
    );
    expect(el.shadowRoot!.querySelectorAll("[aria-live]").length).to.equal(0);
    expect(
      getComputedStyle(
        el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement
      ).display
    ).to.equal("none");
    const cs = getComputedStyle(textarea);
    expect(cs.paddingTop).to.equal("12px");
    expect(cs.fontSize).to.equal("14px");
    expect(cs.borderTopWidth).to.equal("1px");
    expect(textarea.style.resize).to.equal("vertical");
  });
});

describe("lr-textarea debounce", () => {
  for (const replacement of ['normalized', 'initial']) {
    it(`reports the native edit alone when a controlled listener writes "${replacement}"`, async () => {
      const el = await fixture<LyraTextarea>(html`
        <lr-textarea debounce="40" value="initial" aria-label="Controlled"></lr-textarea>
      `);
      const native = el.shadowRoot!.querySelector('textarea')!;
      const edit: string[] = [];
      const settled: string[] = [];
      el.addEventListener('input', () => { el.value = replacement; }, { once: true });
      el.addEventListener('lr-input', (event) => edit.push(event.detail.value));
      el.addEventListener('lr-input-settled', (event) => settled.push(event.detail.value));

      native.value = 'edited';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      expect(edit).to.deep.equal(['edited']);
      expect(el.value).to.equal(replacement);
      expect(native.value).to.equal(replacement);
      // wait-reason: a cancelled settle must stay silent past the debounce window
      await new Promise<void>((resolve) => setTimeout(resolve, 100));
      expect(settled).to.deep.equal([]);
    });
  }

  it("debounces exactly one lr-input-settled 150ms after the last keystroke, while input/lr-input still fire per keystroke", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    const rawInputs: string[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );
    el.addEventListener("lr-input", () => rawInputs.push(el.value));

    for (const next of ["a", "ab", "abc"]) {
      textarea.value = next;
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      await el.updateComplete;
    }
    expect(rawInputs).to.deep.equal(["a", "ab", "abc"]);
    expect(settled).to.have.length(0);

    await waitUntil(() => settled.length === 1, 'the debounced settle fires once');
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: "abc" });
    expect(settled[0]!.cancelable).to.be.false;
  });

  it("flushes a pending debounce immediately on blur, with no dropped keystroke and no later stray settle", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );

    textarea.focus();
    textarea.value = "zz";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    expect(settled).to.have.length(0);

    el.blur();
    await el.updateComplete;
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: "zz" });

    // wait-reason: asserting no stray settle follows the blur flush (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(settled).to.have.length(1);
  });

  it("flushes a pending debounce immediately on Enter and on the native change event", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );

    textarea.value = "aa";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    textarea.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await el.updateComplete;
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: "aa" });

    textarea.value = "bb";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
    await el.updateComplete;
    expect(settled).to.have.length(2);
    expect(settled[1]!.detail).to.deep.equal({ value: "bb" });
  });

  it("does not cancel a pending debounce when a programmatic write re-binds the identical value (controlled-input pattern)", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );

    textarea.value = "typed";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;

    // The idiomatic controlled-input pattern: a framework template re-writes the value it was
    // just handed back on the very next microtask (e.g. a Lit `.value=${state}` binding fed from
    // this same textarea's own `lr-input` handler). That echo must not cancel the in-flight
    // debounce.
    await Promise.resolve();
    el.value = "typed";
    await el.updateComplete;

    expect(settled, "a same-value rebind must not cancel the pending settle").to.have.length(0);
    await waitUntil(() => settled.length === 1, 'the same-value rebind settle fires');
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: "typed" });
  });

  it("treats a null/undefined programmatic write as equal to an already-empty pending value (normalization)", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );

    textarea.value = "";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;

    el.value = null;
    await el.updateComplete;

    expect(settled, "a null write matching an already-empty pending value must not cancel").to.have.length(0);
    await waitUntil(() => settled.length === 1, 'the empty-value settle fires');
    expect(settled).to.have.length(1);
    expect(settled[0]!.detail).to.deep.equal({ value: "" });
  });

  it("cancels a pending debounce on a programmatic value write that actually changes the value, with no stray settle", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );

    textarea.value = "typed";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;

    el.value = "x";
    await el.updateComplete;

    // wait-reason: asserting the cancelled debounce never settles (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(settled).to.have.length(0);
    expect(el.value).to.equal("x");
  });

  it("cancels a pending debounce on disconnect", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea debounce="150" aria-label="Notes"></lr-textarea>`
    );
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const settled: CustomEvent[] = [];
    el.addEventListener("lr-input-settled", (event) =>
      settled.push(event as CustomEvent)
    );

    textarea.value = "typed";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    el.remove();

    // wait-reason: asserting a disconnected textarea never settles (negative assertion)
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(settled).to.have.length(0);
  });

  it("never fires lr-input-settled with debounce unset or 0 -- byte-identical to today (unset-regression)", async () => {
    for (const markup of [
      html`<lr-textarea aria-label="Notes"></lr-textarea>`,
      html`<lr-textarea debounce="0" aria-label="Notes"></lr-textarea>`,
    ]) {
      const el = await fixture<LyraTextarea>(markup);
      const textarea = el.shadowRoot!.querySelector(
        "textarea"
      ) as HTMLTextAreaElement;
      const settled: CustomEvent[] = [];
      const rawInputs: string[] = [];
      el.addEventListener("lr-input-settled", (event) =>
        settled.push(event as CustomEvent)
      );
      el.addEventListener("lr-input", () => rawInputs.push(el.value));

      textarea.value = "abc";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      await el.updateComplete;
      expect(rawInputs).to.deep.equal(["abc"]);

      // wait-reason: asserting no settle fires with debounce unset or 0 (negative assertion)
      await new Promise((resolve) => setTimeout(resolve, 250));
      expect(settled).to.have.length(0);
    }
  });
});

describe("lr-textarea — the shared size ladder and pill", () => {
  const field = (el: LyraTextarea) =>
    el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;

  it("renders the Web Awesome size spellings at the same geometry as the canonical steps", async () => {
    for (const [alias, step] of [
      ["small", "s"],
      ["medium", "m"],
      ["large", "l"],
    ] as const) {
      const aliasEl = await fixture<LyraTextarea>(
        html`<lr-textarea size=${alias} aria-label="Notes"></lr-textarea>`
      );
      const stepEl = await fixture<LyraTextarea>(
        html`<lr-textarea size=${step} aria-label="Notes"></lr-textarea>`
      );
      expect(
        getComputedStyle(field(aliasEl)).fontSize,
        `size=${alias} font-size`
      ).to.equal(getComputedStyle(field(stepEl)).fontSize);
      expect(
        getComputedStyle(field(aliasEl)).paddingTop,
        `size=${alias} padding`
      ).to.equal(getComputedStyle(field(stepEl)).paddingTop);
    }
  });

  it("rounds the field to a pill, and leaves the corner radius alone when pill is unset", async () => {
    const plain = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    expect(plain.pill).to.equal(false);
    expect(getComputedStyle(field(plain)).borderTopLeftRadius).to.equal("8px");

    const pilled = await fixture<LyraTextarea>(
      html`<lr-textarea pill aria-label="Notes"></lr-textarea>`
    );
    expect(pilled.pill).to.equal(true);
    expect(pilled.getAttribute("pill")).to.equal("");
    expect(getComputedStyle(field(pilled)).borderTopLeftRadius).to.equal(
      "999px"
    );
  });
});

describe("lr-textarea mapped Textarea parity surface", () => {
  it("forwards autofocus/title and exposes defaultValue reset semantics", async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-textarea
          name="notes"
          value="seed"
          autofocus
          title="Notes editor"
        ></lr-textarea>
      </form>
    `);
    const el = form.querySelector("lr-textarea") as LyraTextarea;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(native.autofocus).to.be.true;
    expect(native.title).to.equal("Notes editor");
    expect(el.defaultValue).to.equal("seed");
    el.value = "edited";
    form.reset();
    expect(el.value).to.equal("seed");
  });

  it("accepts default-value as an attribute alias for the supported defaultValue reset IDL", async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-textarea name="notes" default-value="seed"></lr-textarea></form>
    `);
    const el = form.querySelector("lr-textarea") as LyraTextarea;
    expect(el.defaultValue).to.equal("seed");
    expect(el.value).to.equal("seed");

    el.value = "edited";
    form.reset();
    expect(el.value).to.equal("seed");

    el.removeAttribute("default-value");
    await el.updateComplete;
    expect(el.defaultValue).to.equal("");
  });

  it("accepts filled/help-text and with-label/with-hint SSR aliases", async () => {
    const el = (await fixture(html`
      <lr-textarea
        filled
        help-text="Alias hint"
        with-label
        with-hint
      ></lr-textarea>
    `)) as LyraTextarea & {
      filled: boolean;
      helpText: string;
      withLabel: boolean;
      withHint: boolean;
    };
    expect(el.filled).to.be.true;
    expect(
      (el.shadowRoot!.querySelector('[part~="label"]') as HTMLElement).hidden
    ).to.be.false;
    expect(
      (el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement).hidden
    ).to.be.false;
    expect(
      el.shadowRoot!.querySelector('[part~="hint"]')?.textContent
    ).to.contain("Alias hint");
  });

  it("accepts help-text slot and exports form-control-input/adjuster part aliases", async () => {
    const el = await fixture<LyraTextarea>(html`
      <lr-textarea><span slot="help-text">Slotted help</span></lr-textarea>
    `);
    expect(el.shadowRoot!.querySelector('[part~="form-control-input"]')).to
      .exist;
    expect(el.shadowRoot!.querySelector('[part~="textarea-adjuster"]')).to
      .exist;
    expect(el.shadowRoot!.querySelector('[part~="form-control-help-text"]')).to
      .exist;
    const help = el.shadowRoot!.querySelector(
      'slot[name="help-text"]'
    ) as HTMLSlotElement;
    expect(help.assignedElements()[0]?.textContent).to.equal("Slotted help");
  });

  it("keeps a boolean autocorrect read while accepting both upstream write vocabularies", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea & {
      inputmode: string;
      enterkeyhint: string;
    };
    el.autocorrect = false;
    el.inputmode = "text";
    el.enterkeyhint = "done";
    await el.updateComplete;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(el.autocorrect).to.equal(false);
    expect(native.getAttribute("autocorrect")).to.equal("off");
    expect(el.inputMode).to.equal("text");
    expect(el.enterKeyHint).to.equal("done");

    el.setAttribute("autocorrect", "on");
    await el.updateComplete;
    expect(el.autocorrect).to.equal(true);
    expect(native.getAttribute("autocorrect")).to.equal("on");

    const shoelaceWrite = el as unknown as { autocorrect: boolean | string };
    shoelaceWrite.autocorrect = "off";
    await el.updateComplete;
    expect(el.autocorrect).to.equal(false);
    expect(native.getAttribute("autocorrect")).to.equal("off");
    shoelaceWrite.autocorrect = "sentences";
    await el.updateComplete;
    expect(el.autocorrect).to.equal(true);
    expect(native.getAttribute("autocorrect")).to.equal("on");

    el.removeAttribute("autocorrect");
    await el.updateComplete;
    expect(
      el.autocorrect,
      "attribute removal restores the true default"
    ).to.equal(true);
    expect(
      native.hasAttribute("autocorrect"),
      "the native control resumes its browser default"
    ).to.equal(false);
  });

  it("reflects the blank custom state across live value changes", async () => {
    const el = await fixture<LyraTextarea>(html`<lr-textarea></lr-textarea>`);
    expect(el.matches(":state(blank)")).to.be.true;
    el.value = "note";
    await el.updateComplete;
    expect(el.matches(":state(blank)")).to.be.false;
  });
});

describe('unsized host in a stretched grid row', () => {
  for (const width of [320, 400]) {
    it(`stays content-sized beside siblings at ${width}px while an explicit host size fills`, async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div style=${`inline-size: ${width}px`}>
          <div style="display: grid">
            <div class="row">
              <div style="block-size: 40px"></div>
              <lr-textarea class="subject" label="Notes"></lr-textarea>
              <div style="block-size: 40px"></div>
            </div>
          </div>
          <lr-textarea class="reference" label="Notes"></lr-textarea>
          <div class="bounded" style="block-size: 480px">
            <lr-textarea class="filled" style="block-size: 100%" label="Notes"></lr-textarea>
          </div>
        </div>
      `);
      const subject = wrapper.querySelector<LyraTextarea>('.subject')!;
      const reference = wrapper.querySelector<LyraTextarea>('.reference')!;
      const filled = wrapper.querySelector<LyraTextarea>('.filled')!;
      await Promise.all([subject, reference, filled].map((el) => el.updateComplete));
      expect(subject.getBoundingClientRect().width, 'same-width reference').to.be.closeTo(
        reference.getBoundingClientRect().width, 1,
      );
      expect(subject.getBoundingClientRect().height, 'unsized host ignores sibling height').to.be.closeTo(
        reference.getBoundingClientRect().height, 1,
      );
      expect(filled.getBoundingClientRect().height, 'explicitly sized host fills').to.be.closeTo(480, 1);
    });
  }
});

describe('resize="auto" under a constraining parent', () => {
  const tenLines = Array.from({ length: 10 }, (_, index) => `line ${index}`).join('\n');
  const expectReachable = (el: LyraTextarea) => {
    const ta = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
    const hostRect = el.getBoundingClientRect();
    const fieldRect = ta.getBoundingClientRect();
    expect(hostRect.height, 'host obeys the parent').to.be.at.most(121);
    expect(fieldRect.top, 'field starts inside host').to.be.at.least(hostRect.top);
    expect(fieldRect.bottom, 'field ends inside host').to.be.at.most(hostRect.bottom + 1);
    expect(ta.clientHeight, 'field has a usable viewport').to.be.greaterThan(0);
    expect(ta.scrollHeight, 'content overflows the shrunk field').to.be.greaterThan(ta.clientHeight);
    expect(getComputedStyle(ta).overflowY, 'user can scroll').to.equal('auto');
    ta.scrollTop = ta.scrollHeight;
    expect(ta.scrollTop, 'scrolls').to.be.greaterThan(0);
    expect(ta.scrollTop + ta.clientHeight, 'last line is reachable').to.be.closeTo(ta.scrollHeight, 1);
  };

  for (const cap of ['none', '500px']) {
    it(`stays user-scrollable in an initially small parent with cap ${cap}`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div style="block-size: 120px; inline-size: 320px">
          <lr-textarea
            resize="auto"
            label="Notes"
            hint="More text below"
            style=${`block-size: 100%; --lr-textarea-max-block-size: ${cap}`}
            .value=${tenLines}
          ></lr-textarea>
        </div>
      `);
      const el = wrapper.querySelector('lr-textarea') as LyraTextarea;
      await el.updateComplete;
      expectReachable(el);
    });

    it(`stays user-scrollable after its parent shrinks with cap ${cap}`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div style="block-size: 600px; inline-size: 320px">
          <lr-textarea
            resize="auto"
            label="Notes"
            hint="More text below"
            style=${`block-size: 100%; --lr-textarea-max-block-size: ${cap}`}
            .value=${tenLines}
          ></lr-textarea>
        </div>
      `);
      const el = wrapper.querySelector('lr-textarea') as LyraTextarea;
      await el.updateComplete;
      const ta = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
      const grownHeight = ta.getBoundingClientRect().height;
      expect(grownHeight, 'starts grown beyond the later allocation').to.be.greaterThan(120);
      wrapper.style.blockSize = '120px';
      await waitUntil(() => el.getBoundingClientRect().height <= 121, 'host shrinks with parent');
      expectReachable(el);
      wrapper.style.blockSize = '600px';
      await waitUntil(
        () => Math.abs(ta.getBoundingClientRect().height - grownHeight) <= 1,
        'field recovers its content height when the parent grows again',
      );
    });
  }
});
