import { beginChangedStartDrag, PRESETS, stubTimeRangePointerGeometry, timeRangeFixture } from '../../../../test/contracts/time-range.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-time-range.js';
import type { LyraTimeRange, TimeRangePreset } from '../../lr-time-range.js';

it("owns a frozen sequence of the caller's preset entries and renders them as assigned", async () => {
  const source = [{ label: "Initial", start: 1, end: 2 }];
  const el = (await fixture(
    html`<lr-time-range .presets=${source}></lr-time-range>`
  )) as LyraTimeRange;
  source[0]!.label = "Forged";
  source.push({ label: "Injected", start: 3, end: 4 });
  el.requestUpdate();
  await el.updateComplete;
  expect(el.presets.length).to.equal(1);
  expect(el.presets[0] === source[0]).to.equal(true);
  expect(Object.isFrozen(el.presets)).to.equal(true);
  const buttons = el.shadowRoot!.querySelectorAll('[part="preset-button"]');
  expect([buttons.length, buttons[0]!.textContent!.trim()]).to.deep.equal([1, "Initial"]);
});

it("reports the caller's own preset object, id included, as appliedPreset", async () => {
  const source: TimeRangePreset[] = [
    { label: 'Tagged', start: 1, end: 2, id: 'tagged-preset' },
    { label: 'Untagged', start: 3, end: 4 },
  ];
  const el = (await fixture(
    html`<lr-time-range .presets=${source}></lr-time-range>`
  )) as LyraTimeRange;
  el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="preset-button"]')[0]!.click();
  expect(el.appliedPreset === source[0]).to.equal(true);
  expect(el.presets[1] === source[1]).to.equal(true);
});

it('drops malformed preset rows while keeping the well-formed ones, in their original relative order', async () => {
  const malformed: unknown[] = [
    { label: "Good one", start: 0, end: 10 },
    null,
    "not an object",
    { label: 42, start: 0, end: 10 },
    { label: "Missing end", start: 0 },
    { label: "Another good one", start: 20, end: 30 },
  ];
  const el = (await fixture(
    html`<lr-time-range
      .presets=${malformed as TimeRangePreset[]}
    ></lr-time-range>`
  )) as LyraTimeRange;
  expect(el.presets).to.deep.equal([
    { label: "Good one", start: 0, end: 10 },
    { label: "Another good one", start: 20, end: 30 },
  ]);
  expect(
    el.shadowRoot!.querySelectorAll('[part="preset-button"]')
  ).to.have.lengthOf(2);
});

it('invalidates only the one preset row whose property getter throws, keeping later rows reachable', async () => {
  const hostile = {
    label: "Hostile",
    start: 0,
    get end(): number {
      throw new Error("boom");
    },
  };
  const el = (await fixture(
    html`<lr-time-range
      .presets=${[hostile, { label: "Safe", start: 5, end: 15 }]}
    ></lr-time-range>`
  )) as LyraTimeRange;
  expect(el.presets).to.deep.equal([{ label: "Safe", start: 5, end: 15 }]);
});

it('clicking a preset exposes its identity before the synchronous input and change events', async () => {
  const el = await timeRangeFixture();
  el.presets = PRESETS;
  await el.updateComplete;
  const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
    '[part="preset-button"]'
  );

  let changeDetail: { start: number; end: number } | undefined;
  const identities: Array<TimeRangePreset | undefined> = [];
  for (const type of ['input', 'lr-input', 'change'] as const) {
    el.addEventListener(type, () => identities.push(el.appliedPreset));
  }
  el.addEventListener(
    "lr-change",
    (e) => {
      identities.push(el.appliedPreset);
      changeDetail = (e as CustomEvent).detail;
    }
  );
  buttons[1]!.click(); // 'Last 30 days' -> { start: 0, end: 30 }
  await el.updateComplete;

  expect(el.start).to.equal(0);
  expect(el.end).to.equal(30);
  expect(changeDetail).to.deep.equal({ value: { start: 0, end: 30 }, start: 0, end: 30 });
  expect(identities).to.deep.equal([
    el.presets[1],
    el.presets[1],
    el.presets[1],
    el.presets[1],
  ]);
  expect(el.appliedPreset, 'identity remains readable after the event pair').to.equal(
    el.presets[1],
  );
});

it('reports the caller-supplied id of the preset that produced the value', async () => {
  const el = (await fixture(
    html`<lr-time-range min="0" max="100" start="20" end="80"></lr-time-range>`,
  )) as LyraTimeRange;
  el.presets = [
    { label: 'Last 7 days', start: 0, end: 7, id: 'last-7-days' },
    { label: 'Last 30 days', start: 0, end: 30, id: 'last-30-days' },
  ];
  await el.updateComplete;
  const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="preset-button"]');

  buttons[1]!.click();
  await el.updateComplete;

  expect(el.appliedPreset?.id).to.equal('last-30-days');
});

it('preserves preset identity when the exposed preset snapshot is reassigned unchanged', async () => {
  const el = (await fixture(
    html`<lr-time-range min="0" max="100" start="20" end="80"></lr-time-range>`,
  )) as LyraTimeRange;
  el.presets = [{ label: 'Working window', start: 20, end: 80 }];
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="preset-button"]')!.click();
  await el.updateComplete;
  const currentPresets = el.presets;
  const selected = el.appliedPreset;

  el.presets = currentPresets;
  await el.updateComplete;

  expect(el.presets, 'reassigning the owned snapshot is a no-op').to.equal(currentPresets);
  expect(el.appliedPreset).to.equal(selected);
  expect(el.appliedPreset).to.equal(currentPresets[0]);
  expect(
    el.shadowRoot!.querySelector('[part="preset-button"]')!.getAttribute('aria-pressed'),
  ).to.equal('true');
});

it('retains the applied caller preset on same-array rebind until an admitted row changes', async () => {
  const entry = { label: 'Working window', start: 20, end: 80 };
  const source = [entry];
  const el = await fixture<LyraTimeRange>(html`<lr-time-range .presets=${source}></lr-time-range>`);
  const button = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="preset-button"]')!;
  button().click();
  await el.updateComplete;
  const snapshot = el.presets;

  el.presets = source;
  await el.updateComplete;
  expect(el.presets === snapshot).to.equal(true);
  expect(el.appliedPreset === entry).to.equal(true);
  expect(button().getAttribute('aria-pressed')).to.equal('true');
  expect([el.start, el.end]).to.deep.equal([20, 80]);

  entry.label = 'Updated window';
  el.presets = source;
  await el.updateComplete;
  expect(el.appliedPreset).to.equal(undefined);
  expect(button().getAttribute('aria-pressed')).to.equal('false');
  expect(button().textContent?.trim()).to.equal('Updated window');

  button().click();
  await el.updateComplete;
  el.presets = [...source];
  await el.updateComplete;
  expect(el.appliedPreset).to.equal(undefined);
  expect([el.start, el.end]).to.deep.equal([20, 80]);
});

it('clears preset identity when presets is replaced by an equal-value collection', async () => {
  const el = (await fixture(
    html`<lr-time-range min="0" max="100" start="20" end="80"></lr-time-range>`,
  )) as LyraTimeRange;
  el.presets = [{ label: 'Working window', start: 20, end: 80 }];
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="preset-button"]')!.click();
  await el.updateComplete;
  const previousPresets = el.presets;

  el.presets = [{ label: 'Working window', start: 20, end: 80 }];
  await el.updateComplete;

  expect(el.presets).to.not.equal(previousPresets);
  expect(el.appliedPreset, 'a replaced collection has no selected object identity').to.equal(
    undefined,
  );
  expect(
    el.shadowRoot!.querySelector('[part="preset-button"]')!.getAttribute('aria-pressed'),
  ).to.equal('false');
});

it('does not infer preset identity from equal values and marks only the clicked identity active', async () => {
  const el = (await fixture(
    html`<lr-time-range min="0" max="100" start="0" end="30"></lr-time-range>`
  )) as LyraTimeRange;
  el.presets = PRESETS;
  await el.updateComplete;
  const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
    '[part="preset-button"]'
  );

  expect(buttons[0]!.getAttribute("aria-pressed")).to.equal("false");
  expect(buttons[0]!.hasAttribute("data-active")).to.be.false;
  expect(buttons[1]!.getAttribute('aria-pressed')).to.equal('false');
  expect(buttons[1]!.hasAttribute('data-active')).to.be.false;
  expect(buttons[2]!.getAttribute("aria-pressed")).to.equal("false");
  expect(buttons[2]!.hasAttribute("data-active")).to.be.false;
  expect(el.appliedPreset).to.equal(undefined);

  const events: string[] = [];
  el.addEventListener('lr-input', () => events.push('input'));
  el.addEventListener('lr-change', () => events.push('change'));
  buttons[1]!.click();
  await el.updateComplete;
  expect(events, 'selecting an equal-value preset remains event-silent').to.deep.equal([]);
  expect(el.appliedPreset).to.equal(el.presets[1]);
  expect(buttons[1]!.getAttribute('aria-pressed')).to.equal('true');
  expect(buttons[1]!.hasAttribute('data-active')).to.be.true;

  // Clicking a different preset moves the "active" affordance accordingly.
  buttons[2]!.click();
  await el.updateComplete;
  expect(buttons[0]!.getAttribute("aria-pressed")).to.equal("false");
  expect(buttons[1]!.getAttribute("aria-pressed")).to.equal("false");
  expect(buttons[2]!.getAttribute("aria-pressed")).to.equal("true");
  expect(buttons[2]!.hasAttribute("data-active")).to.be.true;
});

it('clears preset identity before a manual drag event and never re-infers it from values', async () => {
  const el = (await fixture(
    html`<lr-time-range min="0" max="100" start="20" end="80" step="1"></lr-time-range>`,
  )) as LyraTimeRange;
  el.presets = [{ label: 'Working window', start: 20, end: 80 }];
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="preset-button"]')!;
  button.click();
  await el.updateComplete;
  expect(el.appliedPreset).to.equal(el.presets[0]);

  let identityInsideInput: TimeRangePreset | undefined = el.appliedPreset;
  el.addEventListener('input', () => {
    identityInsideInput = el.appliedPreset;
  });
  beginChangedStartDrag(el, 104);

  expect(identityInsideInput, 'manual identity clears before the input notification').to.equal(
    undefined,
  );
  expect(el.appliedPreset).to.equal(undefined);

  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 104, clientX: 40 }));
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 104 }));
  await el.updateComplete;
  expect(el.start, 'the drag returned to the preset numeric range').to.equal(20);
  expect(el.end).to.equal(80);
  expect(el.appliedPreset, 'equal values do not recreate historical identity').to.equal(undefined);
  expect(button.getAttribute('aria-pressed')).to.equal('false');
});

it('clears identity after an actual controlled value change but preserves it for no-op writes', async () => {
  const el = (await fixture(
    html`<lr-time-range min="0" max="100" start="20" end="80"></lr-time-range>`,
  )) as LyraTimeRange;
  el.presets = [{ label: 'Working window', start: 20, end: 80 }];
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="preset-button"]')!;
  button.click();
  await el.updateComplete;

  el.start = 20;
  el.end = 80;
  await el.updateComplete;
  expect(el.appliedPreset, 'recommitting the current values is not a new range').to.equal(
    el.presets[0],
  );

  el.start = 25;
  await el.updateComplete;
  expect(el.appliedPreset).to.equal(undefined);
  expect(button.getAttribute('aria-pressed')).to.equal('false');

  el.start = 20;
  await el.updateComplete;
  expect(el.appliedPreset, 'returning to equal values does not infer a preset').to.equal(undefined);
});

it('projects a clicked clamped and reversed preset through normalization before exposing identity', async () => {
  const el = (await fixture(
    html`<lr-time-range min="10" max="90" start="10" end="90"></lr-time-range>`
  )) as LyraTimeRange;
  el.presets = [{ label: "Everything", start: 120, end: -5 }];
  await el.updateComplete;

  const button = el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part="preset-button"]'
  )!;
  expect(button.getAttribute('aria-pressed')).to.equal('false');
  expect(button.hasAttribute('data-active')).to.be.false;

  const events: string[] = [];
  el.addEventListener("lr-input", () => events.push("input"));
  el.addEventListener("lr-change", () => events.push("change"));
  button.click();
  await el.updateComplete;
  expect(el.start).to.equal(10);
  expect(el.end).to.equal(90);
  expect(el.appliedPreset).to.equal(el.presets[0]);
  expect(button.getAttribute('aria-pressed')).to.equal('true');
  expect(button.hasAttribute('data-active')).to.be.true;
  expect(
    events,
    "an already-active normalized preset is event-silent"
  ).to.deep.equal([]);
});

it("handles a preset that shifts the whole range past the previous end (clamp() cross-reference must not clip it)", async () => {
  const el = (await fixture(
    html`<lr-time-range min="0" max="100" start="0" end="10"></lr-time-range>`
  )) as LyraTimeRange;
  el.presets = [{ label: "Far future", start: 60, end: 90 }];
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part="preset-button"]'
  )!;
  button.click();
  await el.updateComplete;
  expect(el.start).to.equal(60);
  expect(el.end).to.equal(90);
});

it("emits exactly one lr-input event from a preset click, already holding the final values", async () => {
  const el = await timeRangeFixture();
  el.presets = [{ label: "Far future", start: 60, end: 90 }];
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part="preset-button"]'
  )!;

  const inputDetails: Array<{ start: number; end: number }> = [];
  el.addEventListener("lr-input", (e) =>
    inputDetails.push((e as CustomEvent).detail)
  );
  button.click();

  // Before the fix, applyPreset() routed both handles through setValue()
  // sequentially, so this fired twice: once with the *stale* pre-preset end
  // (80) while start had already moved but end hadn't yet, and only the
  // second carried the true final values -- a caller reacting to the first
  // lr-input would have observed an inconsistent, never-actually-rendered
  // intermediate state.
  expect(inputDetails.length).to.equal(1);
  expect(inputDetails[0]).to.deep.equal({ value: { start: 60, end: 90 }, start: 60, end: 90 });
});

it("lands exactly on preset values that are not aligned to a coarse step, and still shows data-active", async () => {
  const el = (await fixture(
    html`<lr-time-range
      min="0"
      max="100"
      start="20"
      end="80"
      step="10"
    ></lr-time-range>`
  )) as LyraTimeRange;
  el.presets = [{ label: "Odd preset", start: 3, end: 47 }];
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part="preset-button"]'
  )!;
  button.click();
  await el.updateComplete;

  // Before the fix, routing preset.start/preset.end through setValue()'s
  // clamp() snapped them to the nearest multiple of `step` from `min` (0 and
  // 50), silently overriding the caller's exact preset numbers and leaving
  // the button's aria-pressed/data-active match permanently false.
  expect(el.start).to.equal(3);
  expect(el.end).to.equal(47);
  expect(button.getAttribute("aria-pressed")).to.equal("true");
  expect(button.hasAttribute("data-active")).to.be.true;
});

it("still supports brush dragging via handle-start/handle-end while presets is set (both interaction modes coexist)", async () => {
  const el = await timeRangeFixture(1);
  el.presets = PRESETS;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const startHandle = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  stubTimeRangePointerGeometry(base, startHandle);

  let inputDetail: { start: number; end: number } | undefined;
  el.addEventListener(
    "lr-input",
    (e) => (inputDetail = (e as CustomEvent).detail)
  );
  startHandle.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      clientX: 40,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 1, clientX: 100 })
  );
  expect(inputDetail!.start).to.equal(50);

  let changeDetail: { start: number; end: number } | undefined;
  el.addEventListener(
    "lr-change",
    (e) => (changeDetail = (e as CustomEvent).detail)
  );
  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
  expect(changeDetail!.start).to.equal(50);

  // Keyboard interaction on the same handle also still works unmodified.
  const endHandle = el.shadowRoot!.querySelector(
    '[part="handle-end"]'
  ) as HTMLElement;
  endHandle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await el.updateComplete;
  expect(el.end).to.equal(79);
});

it("does not let a disabled preset button be clicked", async () => {
  const el = (await fixture(
    html`<lr-time-range
      min="0"
      max="100"
      start="20"
      end="80"
      disabled
    ></lr-time-range>`
  )) as LyraTimeRange;
  el.presets = PRESETS;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part="preset-button"]'
  )!;
  expect(button.disabled).to.be.true;
  button.click();
  await el.updateComplete;
  expect(el.start).to.equal(20);
  expect(el.end).to.equal(80);
});

it("stays silent when keyboard normalization or a repeated preset leaves the effective range unchanged", async () => {
  const el = (await fixture(html`
    <lr-time-range min="0" max="10" start="0" end="10" step="1"></lr-time-range>
  `)) as LyraTimeRange;
  el.presets = [{ label: "All", start: 0, end: 10 }];
  await el.updateComplete;
  const events: string[] = [];
  el.addEventListener("lr-input", () => events.push("input"));
  el.addEventListener("lr-change", () => events.push("change"));

  const start = el.shadowRoot!.querySelector(
    '[part="handle-start"]'
  ) as HTMLElement;
  start.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  start.dispatchEvent(
    new KeyboardEvent("keyup", { key: "ArrowLeft", bubbles: true })
  );
  (
    el.shadowRoot!.querySelector('[part="preset-button"]') as HTMLButtonElement
  ).click();

  expect(events).to.deep.equal([]);
});
