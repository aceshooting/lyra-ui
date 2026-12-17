import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { LyraRating } from '../../lr-rating.js';

const baseOf = (el: LyraRating) => el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
const starsOf = (el: LyraRating) =>
  el.shadowRoot!.querySelectorAll<HTMLElement>('[part="star"]');

it("emits one native change Event before lr-change for a keyboard commit", async () => {
  const wrapper = await fixture<HTMLElement>(
    html`<div><lr-rating value="2"></lr-rating></div>`
  );
  const el = wrapper.querySelector("lr-rating") as LyraRating;
  const events: Event[] = [];
  wrapper.addEventListener("change", (event) => events.push(event));
  wrapper.addEventListener("lr-change", (event) => events.push(event));

  baseOf(el).dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    })
  );

  expect(events.map((event) => event.type)).to.deep.equal([
    "change",
    "lr-change",
  ]);
  const native = events[0]!;
  expect(native.constructor === Event).to.be.true;
  expect(native.target === el).to.be.true;
  expect(native.bubbles && native.composed).to.be.true;
  expect(native.cancelable).to.be.false;
  expect("detail" in native).to.be.false;
  expect((events[1] as CustomEvent<{ value: number }>).detail).to.deep.equal({
    value: 3,
  });
});

it("emits the same native change contract for a pointer commit", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div><lr-rating value="0" precision="0.5" max="5"></lr-rating></div>
  `);
  const el = wrapper.querySelector("lr-rating") as LyraRating;
  const events: Event[] = [];
  wrapper.addEventListener("change", (event) => events.push(event));
  wrapper.addEventListener("lr-change", (event) => events.push(event));
  const thirdStar = starsOf(el)[2]!;
  pinStar(thirdStar);

  thirdStar.dispatchEvent(
    new MouseEvent("click", { clientX: 110, clientY: 20, bubbles: true })
  );

  expect(el.value).to.equal(2.5);
  expect(events.map((event) => event.type)).to.deep.equal([
    "change",
    "lr-change",
  ]);
  expect(events[0]!.constructor === Event && events[0]!.target === el).to.be
    .true;
});

it("exposes one native host focus/blur pair and fires no prefixed alias", async () => {
  const wrapper = await fixture<HTMLElement>(
    html`<div><lr-rating value="2"></lr-rating></div>`
  );
  const el = wrapper.querySelector("lr-rating") as LyraRating;
  const directNativeEvents: FocusEvent[] = [];
  const bubbledNativeEvents: FocusEvent[] = [];
  const aliases: string[] = [];
  el.addEventListener("focus", (event) => directNativeEvents.push(event));
  el.addEventListener("blur", (event) => directNativeEvents.push(event));
  wrapper.addEventListener("focus", (event) =>
    bubbledNativeEvents.push(event as FocusEvent)
  );
  wrapper.addEventListener("blur", (event) =>
    bubbledNativeEvents.push(event as FocusEvent)
  );
  wrapper.addEventListener("lr-focus", () => aliases.push("lr-focus"));
  wrapper.addEventListener("lr-blur", () => aliases.push("lr-blur"));

  el.focus();
  el.blur();

  expect(directNativeEvents.map((event) => event.type)).to.deep.equal([
    "focus",
    "blur",
  ]);
  expect(directNativeEvents.every((event) => event instanceof FocusEvent)).to.be
    .true;
  expect(
    directNativeEvents.every((event) => event.target === el && !event.bubbles)
  ).to.be.true;
  expect(bubbledNativeEvents).to.deep.equal([]);
  expect(aliases, "lr-focus/lr-blur compatibility aliases must not fire").to.deep.equal([]);
});

it("reverses horizontal value movement under RTL", async () => {
  const el = (
    await fixture(html`<div dir="rtl"><lr-rating value="2"></lr-rating></div>`)
  ).querySelector("lr-rating") as LyraRating;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  base.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowLeft",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(el.value).to.equal(3);
  base.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(el.value).to.equal(2);
});

it("does not emit lr-change when the clamped value is unchanged", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating value="5" max="5"></lr-rating>`
  );
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  let changeCount = 0;
  let nativeChangeCount = 0;
  el.addEventListener("lr-change", () => {
    changeCount++;
  });
  el.addEventListener("change", () => {
    nativeChangeCount++;
  });
  base.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    })
  );
  base.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(el.value).to.equal(5);
  expect(changeCount).to.equal(0);
  expect(nativeChangeCount).to.equal(0);

  el.value = 0;
  changeCount = 0;
  nativeChangeCount = 0;
  base.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Home",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(changeCount).to.equal(0);
  expect(nativeChangeCount).to.equal(0);
});

it("selects the pointer segment within a star using fractional precision", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating value="0" precision="0.5" max="5"></lr-rating>`
  );
  const thirdStar =
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="star"]')[2]!;
  thirdStar.getBoundingClientRect = () =>
    ({
      left: 100,
      right: 140,
      top: 0,
      bottom: 40,
      width: 40,
      height: 40,
      x: 100,
      y: 0,
      toJSON() {},
    } as DOMRect);

  thirdStar.dispatchEvent(
    new MouseEvent("click", { clientX: 110, clientY: 20, bubbles: true })
  );

  expect(el.value).to.equal(2.5);
});

it("keeps a zero-max rating keyboard-safe and inert", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating max="0" value="0"></lr-rating>`
  );
  const base = baseOf(el);
  const changes: string[] = [];
  el.addEventListener("change", () => changes.push("change"));
  el.addEventListener("lr-change", () => changes.push("lr-change"));

  base.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    })
  );
  base.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "End",
      bubbles: true,
      cancelable: true,
    })
  );

  expect(el.value).to.equal(0);
  expect(changes).to.deep.equal([]);
});

/** Pins one star's box so pointer math is geometry-independent: 40px wide, starting at x=100. */
function pinStar(star: HTMLElement): void {
  star.getBoundingClientRect = () =>
    ({
      left: 100,
      right: 140,
      top: 0,
      bottom: 40,
      width: 40,
      height: 40,
      x: 100,
      y: 0,
      toJSON() {},
    } as DOMRect);
}

function pointer(type: string, target: HTMLElement, clientX: number): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      clientX,
      clientY: 20,
      bubbles: type !== "pointerenter" && type !== "pointerleave",
      composed: true,
      pointerId: 1,
    })
  );
}

it('discards a keyboard rating if the request handler disables the control', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating value="2" label="Score"></lr-rating>`);
  const outcomes: string[] = [];
  el.addEventListener('lr-change-request', () => {
    outcomes.push('request');
    el.disabled = true;
  }, { once: true });
  for (const name of ['lr-input', 'lr-change', 'lr-activate'] as const) {
    el.addEventListener(name, () => outcomes.push(name));
  }

  await focusByKeyboard(el);
  await sendKeys({ press: 'ArrowRight' });
  expect(el.disabled).to.equal(true);
  expect(el.value).to.equal(2);
  expect(outcomes).to.deep.equal(['request']);

  el.disabled = false;
  await el.updateComplete;
  await focusByKeyboard(el);
  await sendKeys({ press: 'ArrowRight' });
  expect(el.value).to.equal(3);
  expect(outcomes).to.deep.equal(['request', 'lr-input', 'lr-change', 'lr-activate']);
});

it("emits lr-hover start/move/end and previews the hovered value without committing it", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating max="5" value="1"></lr-rating>`
  );
  const phases: string[] = [];
  const values: number[] = [];
  el.addEventListener("lr-hover", (event) => {
    phases.push(
      (event as CustomEvent<{ phase: string; value: number }>).detail.phase
    );
    values.push(
      (event as CustomEvent<{ phase: string; value: number }>).detail.value
    );
  });

  const stars = starsOf(el);
  pinStar(stars[3]!);
  pointer("pointerenter", baseOf(el), 120);
  pointer("pointermove", stars[3]!, 120);
  await el.updateComplete;

  expect(
    values[values.length - 1],
    "half-way into star 4 rounds up to 4"
  ).to.equal(4);
  expect(el.value, "hovering never commits").to.equal(1);
  const fills = Array.from(starsOf(el)).map(
    (star) =>
      (star.querySelector('[part="star-fill"]') as HTMLElement).style.inlineSize
  );
  expect(fills).to.deep.equal(["100%", "100%", "100%", "100%", "0%"]);

  pointer("pointerleave", baseOf(el), 120);
  await el.updateComplete;
  expect(phases[0]).to.equal("start");
  expect(phases[phases.length - 1]).to.equal("end");
  expect(phases).to.include("move");
  const restored = Array.from(starsOf(el)).map(
    (star) =>
      (star.querySelector('[part="star-fill"]') as HTMLElement).style.inlineSize
  );
  expect(restored, "the preview reverts to the committed value").to.deep.equal([
    "100%",
    "0%",
    "0%",
    "0%",
    "0%",
  ]);
});

it("ends an interrupted hover on pointercancel and on disconnect", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating max="5" value="0"></lr-rating>`
  );
  const phases: string[] = [];
  el.addEventListener("lr-hover", (event) => {
    phases.push((event as CustomEvent<{ phase: string }>).detail.phase);
  });
  const stars = starsOf(el);
  pinStar(stars[2]!);
  pointer("pointerenter", baseOf(el), 120);
  pointer("pointermove", stars[2]!, 120);
  await el.updateComplete;
  pointer("pointercancel", stars[2]!, 120);
  await el.updateComplete;
  expect(phases[phases.length - 1], "pointercancel ends the hover").to.equal(
    "end"
  );
  expect(
    (starsOf(el)[0]!.querySelector('[part="star-fill"]') as HTMLElement).style
      .inlineSize
  ).to.equal("0%");

  pointer("pointerenter", baseOf(el), 120);
  pointer("pointermove", stars[2]!, 120);
  await el.updateComplete;
  const parent = el.parentElement!;
  parent.removeChild(el);
  parent.appendChild(el);
  await el.updateComplete;
  expect(
    (starsOf(el)[0]!.querySelector('[part="star-fill"]') as HTMLElement).style
      .inlineSize,
    "reconnect must not resume a stale hover preview"
  ).to.equal("0%");
});

it('does not commit when the pointer clicks between rating symbols', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating value="2" label="Score"></lr-rating>`);
  const outcomes: string[] = [];
  for (const name of ['lr-change-request', 'lr-activate'] as const) {
    el.addEventListener(name, () => outcomes.push(name));
  }
  baseOf(el).click();
  expect(el.value).to.equal(2);
  expect(outcomes).to.deep.equal([]);

  await focusByKeyboard(el);
  await sendKeys({ press: 'ArrowRight' });
  expect(el.value).to.equal(3);
  expect(outcomes).to.deep.equal(['lr-change-request', 'lr-activate']);
});

it("recovers a hover after a missed enter without inventing gap updates or duplicate ends", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating max="5" value="1"></lr-rating>`
  );
  const phases: string[] = [];
  const values: number[] = [];
  el.addEventListener("lr-hover", (event) => {
    const detail = (event as CustomEvent<{ phase: string; value: number }>)
      .detail;
    phases.push(detail.phase);
    values.push(detail.value);
  });
  const star = starsOf(el)[2]!;
  pinStar(star);

  // The control's 40px hit area can receive a move outside an actual symbol.
  pointer("pointermove", baseOf(el), 120);
  await el.updateComplete;
  expect(phases).to.deep.equal([]);

  // A re-render or neighbouring gesture can make the first observed event a move, not enter.
  pointer("pointermove", star, 120);
  await el.updateComplete;
  expect(phases).to.deep.equal(["start"]);
  expect(values).to.deep.equal([3]);

  pointer("pointerleave", baseOf(el), 120);
  pointer("pointerleave", baseOf(el), 120);
  await el.updateComplete;
  expect(phases).to.deep.equal(["start", "end"]);
  expect(values).to.deep.equal([3, 3]);
});

it("stays silent and unpreviewed while readonly or disabled", async () => {
  for (const markup of [
    html`<lr-rating max="5" value="1" readonly></lr-rating>`,
    html`<lr-rating max="5" value="1" disabled></lr-rating>`,
  ]) {
    const el = await fixture<LyraRating>(markup);
    let hovers = 0;
    el.addEventListener("lr-hover", () => {
      hovers += 1;
    });
    const stars = starsOf(el);
    pinStar(stars[3]!);
    pointer("pointerenter", baseOf(el), 120);
    pointer("pointermove", stars[3]!, 120);
    await el.updateComplete;
    expect(hovers, "a non-settable rating emits no hover").to.equal(0);
    expect(
      (starsOf(el)[1]!.querySelector('[part="star-fill"]') as HTMLElement).style
        .inlineSize
    ).to.equal("0%");
  }
});

it("mirrors the hovered segment under RTL", async () => {
  const el = (
    await fixture(
      html`<div dir="rtl"><lr-rating max="5" value="0"></lr-rating></div>`
    )
  ).querySelector("lr-rating") as LyraRating;
  const values: number[] = [];
  el.addEventListener("lr-hover", (event) => {
    values.push((event as CustomEvent<{ value: number }>).detail.value);
  });
  const stars = starsOf(el);
  pinStar(stars[3]!);
  pointer("pointerenter", baseOf(el), 110);
  pointer("pointermove", stars[3]!, 110);
  await el.updateComplete;
  // 25% from the physical left edge is 75% along star 4 in logical order under RTL.
  expect(values[values.length - 1]).to.equal(4);
});

it("clamps a hover preview left behind when max shrinks below it", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating max="5" value="0"></lr-rating>`
  );
  const stars = starsOf(el);
  pinStar(stars[4]!);
  pointer("pointerenter", baseOf(el), 120);
  pointer("pointermove", stars[4]!, 120);
  await el.updateComplete;
  el.max = 2;
  await el.updateComplete;
  expect(starsOf(el).length).to.equal(2);
  const fills = Array.from(starsOf(el)).map(
    (star) =>
      (star.querySelector('[part="star-fill"]') as HTMLElement).style.inlineSize
  );
  expect(fills).to.deep.equal(["100%", "100%"]);
});

describe("lr-rating activation event", () => {
  const press = (el: LyraRating, key: string): void => {
    el.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
    );
  };

  it("fires lr-activate without lr-change when End re-commits an already-maximum rating", async () => {
    const el = await fixture<LyraRating>(
      html`<lr-rating value="5" max="5"></lr-rating>`
    );
    const activated: number[] = [];
    let changeCount = 0;
    el.addEventListener("lr-change", () => changeCount++);
    el.addEventListener("lr-activate", (e) =>
      activated.push((e as CustomEvent<{ value: number }>).detail.value)
    );
    press(el, "End");
    await el.updateComplete;
    expect(activated).to.deep.equal([5]);
    expect(el.value).to.equal(5);
    expect(changeCount, "re-committing the same rating is not a change").to.equal(0);
  });

  it("moves by ten precision steps on PageUp and PageDown and clamps at the bounds", async () => {
    const el = await fixture<LyraRating>(
      html`<lr-rating value="12" max="30"></lr-rating>`
    );
    press(el, "PageUp");
    await el.updateComplete;
    expect(el.value).to.equal(22);
    press(el, "PageUp");
    press(el, "PageUp");
    await el.updateComplete;
    expect(el.value, "PageUp clamps at max").to.equal(30);
    press(el, "PageDown");
    await el.updateComplete;
    expect(el.value).to.equal(20);
    press(el, "PageDown");
    press(el, "PageDown");
    press(el, "PageDown");
    await el.updateComplete;
    expect(el.value, "PageDown clamps at zero").to.equal(0);
  });

  it("fires lr-activate without lr-change when Home re-commits an already-zero rating", async () => {
    const el = await fixture<LyraRating>(html`<lr-rating value="0"></lr-rating>`);
    const activated: number[] = [];
    let changeCount = 0;
    el.addEventListener("lr-change", () => changeCount++);
    el.addEventListener("lr-activate", (e) =>
      activated.push((e as CustomEvent<{ value: number }>).detail.value)
    );
    press(el, "Home");
    press(el, "ArrowDown");
    await el.updateComplete;
    expect(activated).to.deep.equal([0, 0]);
    expect(changeCount, "an arrow key at the lower bound changes nothing").to.equal(0);
  });

  it("emits change and lr-change before lr-activate when the commit moves the value, and bubbles composed and uncancelable", async () => {
    const el = await fixture<LyraRating>(
      html`<lr-rating value="2" max="5"></lr-rating>`
    );
    const order: string[] = [];
    const flags: Array<Record<string, boolean>> = [];
    el.addEventListener("change", () => order.push("change"));
    el.addEventListener("lr-change", () => order.push("lr-change"));
    const documentListener = (e: Event): void => {
      order.push("lr-activate");
      flags.push({
        bubbles: e.bubbles,
        cancelable: e.cancelable,
        composed: e.composed,
      });
    };
    document.addEventListener("lr-activate", documentListener);
    try {
      press(el, "ArrowUp");
      await el.updateComplete;
    } finally {
      document.removeEventListener("lr-activate", documentListener);
    }
    expect(el.value).to.equal(3);
    expect(order).to.deep.equal(["change", "lr-change", "lr-activate"]);
    expect(flags).to.deep.equal([
      { bubbles: true, cancelable: false, composed: true },
    ]);
  });

  it("stays silent for a readonly or disabled rating and for a programmatic value assignment", async () => {
    const el = await fixture<LyraRating>(
      html`<lr-rating value="2" max="5" readonly></lr-rating>`
    );
    let activateCount = 0;
    el.addEventListener("lr-activate", () => activateCount++);
    press(el, "ArrowUp");
    await el.updateComplete;
    expect(activateCount, "a readonly rating commits nothing").to.equal(0);

    el.readonly = false;
    el.disabled = true;
    await el.updateComplete;
    press(el, "ArrowUp");
    await el.updateComplete;
    expect(activateCount, "a disabled rating commits nothing").to.equal(0);

    el.disabled = false;
    el.value = 4;
    await el.updateComplete;
    expect(el.value, "the assignment still lands").to.equal(4);
    expect(
      activateCount,
      "a host writing `value` is not a user activation"
    ).to.equal(0);
  });
});

it('leaves navigation keys to the page while the read-only rating is focused', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating readonly value="3"></lr-rating>`);
  await focusByKeyboard(el);
  const keys = ['PageDown', 'ArrowDown', 'Home', 'End'];
  const received: string[] = [];
  const handled: string[] = [];
  el.addEventListener('keydown', (event) => {
    received.push(event.key);
    if (event.defaultPrevented) handled.push(event.key);
  });
  for (const key of keys) {
    await sendKeys({ press: key });
  }

  expect(received).to.deep.equal(keys);
  expect(handled).to.deep.equal([]);
  expect(el.value).to.equal(3);
});

it('leaves browser shortcuts and composing navigation keys uncanceled', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating value="2"></lr-rating>`);
  await focusByKeyboard(el);
  for (const modifier of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }, { keyCode: 229 }]) {
    const event = new KeyboardEvent('keydown', { key: 'End', cancelable: true, ...modifier });
    el.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
    expect(el.value).to.equal(2);
  }
});

it("queues a focus() requested before the first render and exposes no symbol row until then", async () => {
  const container = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement("lr-rating") as LyraRating;
  container.append(el);
  expect(el.rating === null).to.equal(true);
  el.focus();
  await el.updateComplete;
  await waitUntil(() => document.activeElement === el, "the queued focus reaches the rendered host");
  expect(el.rating?.getAttribute("part")).to.contain("rating");
});

it('selects the targeted symbol rather than the previous star at its inline-start edge in LTR and RTL', async () => {
  for (const dir of ['ltr', 'rtl'] as const) {
    for (const [precision, expected] of [[1, 3], [0.5, 2.5]] as const) {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div dir=${dir}>
          <lr-rating precision=${precision}></lr-rating>
        </div>
      `);
      const el = wrapper.querySelector<LyraRating>('lr-rating')!;
      const thirdStar = starsOf(el)[2]!;
      const rect = thirdStar.getBoundingClientRect();
      const inlineStartX = dir === 'rtl' ? rect.right : rect.left;

      const hoverValues: number[] = [];
      el.addEventListener('lr-hover', (event) => {
        hoverValues.push(event.detail.value);
      });
      thirdStar.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          composed: true,
          clientX: inlineStartX,
          clientY: rect.top + rect.height / 2,
        }),
      );
      expect(hoverValues.at(-1), `${dir} precision=${precision} hover`).to.equal(expected);

      thirdStar.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          composed: true,
          clientX: inlineStartX,
          clientY: rect.top + rect.height / 2,
        }),
      );
      await el.updateComplete;
      expect(el.value, `${dir} precision=${precision} click`).to.equal(expected);
    }
  }
});
