import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { fixture, expect, oneEvent, html, waitUntil, aTimeout } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-select.js';
import '../../lr-option.js';
import type { LyraSelect } from '../../lr-select.js';
import type { LyraOption } from '../../lr-option.js';
import { RESET_OPTION_SELECTED_FROM_OWNER, SET_OPTION_SELECTED_FROM_OWNER } from '../../../internal/option-selection.js';
import { registerLyraLocale } from '../../../internal/localization.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting, type AnchoredOverlayRuntime } from '../../../internal/anchored-overlay-runtime.js';
import { basic, requiredItem, trigger, rows, clearButton } from '../../../../test/select-fixtures.js';

it('keeps a cold-open listbox hidden and defers after-show until placement succeeds', async () => {
  let resolveRuntime!: (runtime: AnchoredOverlayRuntime) => void;
  const pendingRuntime = new Promise<AnchoredOverlayRuntime>((resolve) => {
    resolveRuntime = resolve;
  });
  __setAnchoredOverlayRuntimeLoaderForTesting(() => pendingRuntime);
  try {
    const el = await fixture<LyraSelect>(basic());
    el.style.setProperty('--show-duration', '0ms');
    let afterShow = false;
    el.addEventListener('lr-after-show', () => {
      afterShow = true;
    });

    const shown = el.show();
    await el.updateComplete;
    // wait-reason: asserting a vetoed transition never applies; there is no event to await
    await aTimeout(50);
    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    expect(getComputedStyle(listbox).visibility).to.equal('hidden');
    expect(afterShow).to.equal(false);

    resolveRuntime({
      place: (_anchor, _popup, options = {}) => {
        queueMicrotask(() => options.onPlaced?.({ placement: options.placement ?? 'bottom-start' }));
        return () => undefined;
      },
      trackRect: () => () => undefined,
    } as AnchoredOverlayRuntime);
    await shown;

    expect(getComputedStyle(listbox).visibility).to.equal('visible');
    expect(afterShow).to.equal(true);
  } finally {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
});

it("collects an option constructed by a same-origin foreign custom-element realm", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameWindow = frame.contentWindow;
  const frameDocument = frame.contentDocument;
  if (!frameWindow || !frameDocument) {
    frame.remove();
    throw new Error("The iframe realm was unavailable.");
  }

  class ForeignOption extends frameWindow.HTMLElement {
    value = "foreign";
    label = "Foreign option";
    selected = true;
    defaultSelected = false;
    disabled = false;

    [SET_OPTION_SELECTED_FROM_OWNER](selected: boolean): void {
      this.selected = selected;
    }

    [RESET_OPTION_SELECTED_FROM_OWNER](selected: boolean): void {
      this.selected = selected;
    }
  }

  frameWindow.customElements.define("lr-option", ForeignOption);
  const foreign = frameDocument.createElement("lr-option");
  const el = await fixture<LyraSelect>(html`<lr-select></lr-select>`);
  try {
    const LocalOption = customElements.get("lr-option")!;
    expect(
      foreign instanceof LocalOption,
      "the fixture must not satisfy the ambient class guard"
    ).to.equal(false);
    el.append(document.adoptNode(foreign));
    await aTimeout(0);
    await el.updateComplete;

    expect(el.value).to.equal("foreign");
  } finally {
    frame.remove();
  }
});

it("re-binds positioning after a disconnect+reconnect while open, ending up closed rather than half-open with no listeners", async () => {
  const el = (await fixture(
    html`<lr-select open><lr-option value="x"></lr-option></lr-select>`
  )) as LyraSelect;
  await el.updateComplete;
  const parent = el.parentElement!;
  let teardownHide: CustomEvent | undefined;
  el.addEventListener(
    "lr-hide",
    (event) => (teardownHide = event as CustomEvent)
  );
  el.remove();
  await el.updateComplete;
  expect(teardownHide !== undefined).to.be.true;
  expect(
    teardownHide!.cancelable,
    "a disconnected control cannot honour a hide veto"
  ).to.be.false;
  parent.appendChild(el);
  await el.updateComplete;
  // `disconnectedCallback()` resets `open` to `false` — asserting that directly
  // (not an incidental side effect like a leftover inline `position` style,
  // which is set once at first open and never cleared either way) is what
  // actually distinguishes the fix from the pre-fix bug.
  expect(el.open).to.be.false;
});

it("closes the listbox on a pointerdown outside the element", async () => {
  const el = (await fixture(basic())) as LyraSelect;
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.be.true;

  document.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true })
  );
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("shares activation-ordered visual stacking and topmost dismissal with sibling selects", async () => {
  const root = (await fixture(html`
    <div>
      <lr-select id="later-in-dom"
        ><lr-option value="b">Banana</lr-option></lr-select
      >
      <lr-select id="earlier-in-dom"
        ><lr-option value="a">Apple</lr-option></lr-select
      >
      <button id="outside" type="button">Outside</button>
    </div>
  `)) as HTMLElement;
  const first = root.querySelector("#earlier-in-dom") as LyraSelect;
  const second = root.querySelector("#later-in-dom") as LyraSelect;
  const outside = root.querySelector("#outside") as HTMLButtonElement;
  outside.addEventListener("pointerdown", (event) => event.stopPropagation());

  first.open = true;
  await first.updateComplete;
  second.open = true;
  await second.updateComplete;
  await aTimeout(0);

  const firstHandle = (
    first as unknown as {
      overlayHandle?: { isActive(): boolean; isTopmost(): boolean };
    }
  ).overlayHandle;
  const secondHandle = (
    second as unknown as {
      overlayHandle?: { isActive(): boolean; isTopmost(): boolean };
    }
  ).overlayHandle;
  expect(firstHandle?.isActive()).to.be.true;
  expect(firstHandle?.isTopmost()).to.be.false;
  expect(secondHandle?.isTopmost()).to.be.true;
  const firstStack = Number.parseInt(
    first.style.getPropertyValue("--lr-overlay-stack-index"),
    10
  );
  const secondStack = Number.parseInt(
    second.style.getPropertyValue("--lr-overlay-stack-index"),
    10
  );
  expect(Number.isFinite(firstStack)).to.be.true;
  expect(
    secondStack,
    "activation order wins over the reverse DOM order"
  ).to.be.greaterThan(firstStack);
  const secondListbox =
    second.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
  expect(Number.parseInt(getComputedStyle(secondListbox).zIndex, 10)).to.equal(
    secondStack
  );

  trigger(first).dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      composed: true,
      cancelable: true,
    })
  );
  await first.updateComplete;
  await second.updateComplete;
  expect(second.open, "one Escape closes only the topmost select").to.be.false;
  expect(first.open, "the older select remains open").to.be.true;

  second.open = true;
  await second.updateComplete;
  outside.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, composed: true })
  );
  await first.updateComplete;
  await second.updateComplete;
  expect(
    second.open,
    "capture-phase ownership survives stopped target bubbling"
  ).to.be.false;
  expect(first.open, "one outside pointer still closes only the topmost select")
    .to.be.true;

  first.open = false;
  await first.updateComplete;
});

it("fires lr-show/lr-hide when `open` is set directly, bypassing click/keyboard", async () => {
  const el = (await fixture(basic())) as LyraSelect;
  await el.updateComplete;

  setTimeout(() => {
    el.open = true;
  });
  await oneEvent(el, "lr-show");
  await el.updateComplete;
  expect(el.open).to.be.true;

  setTimeout(() => {
    el.open = false;
  });
  await oneEvent(el, "lr-hide");
  expect(el.open).to.be.false;
});

it("closes the listbox when the trigger blurs (e.g. tabbing away)", async () => {
  const el = (await fixture(basic())) as LyraSelect;
  el.open = true;
  await el.updateComplete;

  trigger(el).dispatchEvent(new FocusEvent("blur"));
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("lets a real Tab leave the trigger and blur-close without restoring focus into the select", async () => {
  const root = (await fixture(html`
    <div>
      <lr-select><lr-option value="a">Apple</lr-option></lr-select>
      <button id="after" type="button">After</button>
    </div>
  `)) as HTMLElement;
  const el = root.querySelector("lr-select") as LyraSelect;
  const after = root.querySelector("#after") as HTMLButtonElement;
  el.open = true;
  await el.updateComplete;
  el.focus();
  await waitUntil(
    () => el.shadowRoot!.activeElement === trigger(el),
    "the trigger never received focus"
  );

  await sendKeys({ press: "Tab" });
  await el.updateComplete;
  await aTimeout(0);

  expect(el.open, "native focus traversal blur-closes the listbox").to.be.false;
  expect(
    document.activeElement?.id,
    "overlay teardown must not pull focus back to its trigger"
  ).to.equal(after.id);
  expect(el.shadowRoot!.activeElement === null).to.be.true;
});

it("forwards public focus and blur to the trigger", async () => {
  const el = (await fixture(basic())) as LyraSelect;

  el.focus();
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "trigger"
  );
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it("relays exactly one native trigger focus/blur pair, and never lr-focus/lr-blur", async () => {
  const el = (await fixture(basic())) as LyraSelect;
  const btn = trigger(el);
  const nativeEvents: FocusEvent[] = [];
  const aliases: string[] = [];
  el.addEventListener("focus", (event) =>
    nativeEvents.push(event as FocusEvent)
  );
  el.addEventListener("blur", (event) =>
    nativeEvents.push(event as FocusEvent)
  );
  el.addEventListener("lr-focus", () => aliases.push("lr-focus"));
  el.addEventListener("lr-blur", () => aliases.push("lr-blur"));

  btn.focus();
  btn.blur();

  assertNativeFocusBlurPair(el, nativeEvents, aliases);
});

it("skips a disabled option during click selection and keyboard navigation", async () => {
  const el = (await fixture(html`
    <lr-select>
      <lr-option value="a">Apple</lr-option>
      <lr-option value="b" disabled>Banana</lr-option>
      <lr-option value="c">Cherry</lr-option>
    </lr-select>
  `)) as LyraSelect;
  const btn = trigger(el);
  el.open = true;
  await el.updateComplete;

  // ArrowDown twice from -1 should land on Cherry (index 1 of the 2
  // navigable options), skipping disabled Banana entirely.
  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  btn.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;

  setTimeout(() =>
    btn.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    )
  );
  await oneEvent(el, "change");
  expect(el.value).to.equal("c");
});

it("seeds a newly-selected option that is slotted in after the initial collection pass", async () => {
  const el = (await fixture(html`
    <lr-select>
      <lr-option value="a">Apple</lr-option>
    </lr-select>
  `)) as LyraSelect;
  await el.updateComplete;

  const defaultSlot = el.shadowRoot!.querySelector(
    "slot:not([name])"
  ) as HTMLSlotElement;
  const slotchangePromise = oneEvent(defaultSlot, "slotchange");
  const opt = document.createElement("lr-option");
  opt.setAttribute("value", "b");
  opt.textContent = "Banana";
  opt.toggleAttribute("selected", true);
  el.append(opt);
  await slotchangePromise;
  await el.updateComplete;

  expect(el.value).to.equal("b");
});

it("renders the required marker from the shared themeable rule", async () => {
  const el = (await fixture(html`
    <lr-select required label="Fruit"
      ><lr-option value="a">Apple</lr-option></lr-select
    >
  `)) as LyraSelect;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector(
    '[part~="form-control-label"]'
  ) as HTMLElement;
  expect(getComputedStyle(label, "::after").content).to.contain("*");

  el.style.setProperty("--lr-form-control-required-content", "''");
  await el.updateComplete;
  expect(getComputedStyle(label, "::after").content).to.not.contain("*");
});

it("skips inert options when moving the active descendant", async () => {
  const el = (await fixture(html`
    <lr-select label="Fruit">
      <lr-option value="a">Apple</lr-option>
      <lr-option value="b" inert>Banana</lr-option>
      <lr-option value="c">Cherry</lr-option>
    </lr-select>
  `)) as LyraSelect;
  el.open = true;
  await el.updateComplete;
  const inertRow = requiredItem(rows(el), 1, 'inert option row');
  expect(inertRow.getAttribute("aria-disabled")).to.equal("true");
  let changes = 0;
  el.addEventListener("change", () => {
    changes += 1;
  });
  inertRow.click();
  await el.updateComplete;
  expect(
    el.value,
    "pointer activation cannot commit an unavailable option"
  ).to.equal("");
  expect(el.open, "a refused pointer activation does not dismiss the listbox")
    .to.be.true;
  expect(changes).to.equal(0);
  const trigger = el.shadowRoot!.querySelector(
    '[part~="trigger"]'
  ) as HTMLElement;
  const press = (key: string): void => {
    trigger.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
    );
  };
  // From the pristine -1 index the first ArrowDown lands on Apple; the second must skip the inert
  // Banana entirely rather than making it the active descendant.
  press("ArrowDown");
  await el.updateComplete;
  press("ArrowDown");
  await el.updateComplete;
  press("Enter");
  await el.updateComplete;
  expect(el.value, "the inert option is never a navigation stop").to.equal("c");
});

it("contains the internal lr-option-change notification instead of leaking it past the host", async () => {
  const el = (await fixture(html`
    <lr-select><lr-option value="a">Apple</lr-option></lr-select>
  `)) as LyraSelect;
  el.open = true;
  await el.updateComplete;
  const option = el.querySelector("lr-option") as LyraOption;

  let atOption = 0;
  let pastHost = 0;
  let pastDocument = 0;
  option.addEventListener("lr-option-change", () => atOption++);
  el.addEventListener("lr-option-change", () => pastHost++);
  const onDocument = (): void => {
    pastDocument++;
  };
  document.addEventListener("lr-option-change", onDocument);

  try {
    // A real option-data mutation, not a synthetic dispatch: `updated()` on
    // `<lr-option>` emits `lr-option-change` for a `group` change, so this
    // proves the event genuinely fires before asserting where it stops.
    option.group = "Fruit";
    await option.updateComplete;
    await aTimeout(0);
    await el.updateComplete;
  } finally {
    document.removeEventListener("lr-option-change", onDocument);
  }

  expect(atOption, "the option still emits its own notification").to.equal(1);
  expect(
    pastHost,
    "lr-option-change is <lr-select> implementation detail and must not reach a host listener"
  ).to.equal(0);
  expect(pastDocument, "and must not reach the document either").to.equal(0);
  // Containment must not disable the refresh the notification exists to drive.
  const groupLabels = Array.from(
    el.shadowRoot!.querySelectorAll('[part="group-label"]')
  ).map((node) => node.textContent?.trim() ?? "");
  expect(
    groupLabels,
    "the contained notification still refreshes the rendered rows"
  ).to.deep.equal(["Fruit"]);
});

// A committed value whose matching <lr-option> just hasn't arrived yet (an async catalog fetch
// still in flight) is not the same state as a genuinely stale value: `loading` renders the
// localized loading placeholder in its place instead of badging it "not in catalog" -- see
// `loading`'s own doc on select.class.ts, and the "unknown committed value presentation" block
// above for the unset (default) behavior this must leave untouched.
describe('loading presentation for a pending value', () => {
  it('defaults to false and leaves the unknown-value badge behavior unchanged when unset', async () => {
    const el = (await fixture(html`
      <lr-select value="ghost">
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect;
    await el.updateComplete;

    expect(el.loading, 'loading defaults to false').to.be.false;
    const displayInput = el.shadowRoot!.querySelector('[part="display-input"]')!;
    expect(displayInput.hasAttribute('data-unknown-value')).to.be.true;
    expect(displayInput.textContent).to.contain('ghost');
    const badge = displayInput.querySelector('[part="unknown-value"]');
    expect(badge?.textContent).to.equal('not in catalog');
  });

  it('shows the localized loading placeholder instead of the unknown-value badge while loading', async () => {
    const el = (await fixture(html`
      <lr-select value="ghost" loading>
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect;
    await el.updateComplete;

    expect(el.value, 'the raw value is still reachable').to.equal('ghost');
    const displayInput = el.shadowRoot!.querySelector('[part="display-input"]')!;
    expect(displayInput.textContent, 'the raw value is not leaked while loading').to.not.contain(
      'ghost'
    );
    expect(displayInput.textContent).to.contain('Loading');
    expect(
      displayInput.hasAttribute('data-unknown-value'),
      'a pending value is not flagged as unknown'
    ).to.be.false;
    expect(displayInput.querySelector('[part="unknown-value"]') === null).to.be.true;
  });

  it('flags only the unresolved tag as pending in multiple mode, leaving a resolved tag alone', async () => {
    const el = (await fixture(html`
      <lr-select multiple loading>
        <lr-option value="a">Apple</lr-option>
      </lr-select>
    `)) as LyraSelect;
    el.value = ['a', 'ghost'];
    await el.updateComplete;

    const tags = el.shadowRoot!.querySelectorAll('[part~="tag"]');
    expect(tags).to.have.length(2);
    const resolvedTag = requiredItem(tags, 0, 'resolved tag');
    const pendingTag = requiredItem(tags, 1, 'pending tag');
    expect(resolvedTag.textContent, 'a resolved value still shows its real label').to.contain(
      'Apple'
    );
    expect(resolvedTag.hasAttribute('data-unknown-value')).to.be.false;
    expect(pendingTag.textContent).to.not.contain('ghost');
    expect(pendingTag.textContent).to.contain('Loading');
    expect(
      pendingTag.hasAttribute('data-unknown-value'),
      'the pending tag is not flagged as unknown'
    ).to.be.false;
    expect(pendingTag.querySelector('[part="unknown-value"]') === null).to.be.true;
  });

  it('leaves value untouched by loading and renders the real label once the matching option mounts', async () => {
    const el = (await fixture(
      html`<lr-select value="a" loading></lr-select>`
    )) as LyraSelect;
    await el.updateComplete;
    expect(el.value).to.equal('a');
    let displayInput = el.shadowRoot!.querySelector('[part="display-input"]')!;
    expect(displayInput.textContent).to.contain('Loading');

    const defaultSlot = el.shadowRoot!.querySelector(
      'slot:not([name])'
    ) as HTMLSlotElement;
    const slotchangePromise = oneEvent(defaultSlot, 'slotchange');
    const option = document.createElement('lr-option') as LyraOption;
    option.setAttribute('value', 'a');
    option.textContent = 'Apple';
    el.append(option);
    await slotchangePromise;
    await el.updateComplete;

    expect(el.value, 'no re-assignment of value was needed').to.equal('a');
    displayInput = el.shadowRoot!.querySelector('[part="display-input"]')!;
    expect(displayInput.textContent, 'the real label renders once the option mounts').to.contain(
      'Apple'
    );

    el.loading = false;
    await el.updateComplete;
    expect(el.value).to.equal('a');
    displayInput = el.shadowRoot!.querySelector('[part="display-input"]')!;
    expect(displayInput.textContent).to.contain('Apple');
  });

  // The other half of the same state: a create form whose catalog is still being fetched, or an
  // edit form whose saved selection is legitimately empty. `labelFor()` is never reached there, so
  // the trigger used to fall back to the consumer's own `placeholder` and a consumer had to
  // re-localize a string `<lr-select>` already owns.
  describe('empty selection', () => {
    const displayText = (el: LyraSelect): string =>
      el.shadowRoot!.querySelector('[part="display-input"]')!.textContent!.trim();

    it('renders the localized loading text in place of the placeholder', async () => {
      const el = (await fixture(html`
        <lr-select loading placeholder="Pick a fruit" label="Fruit"></lr-select>
      `)) as LyraSelect;
      await el.updateComplete;

      expect(el.value, 'the selection really is empty').to.equal('');
      expect(displayText(el)).to.equal('Loading…');
      expect(displayText(el), 'the consumer placeholder is not shown').to.not.contain(
        'Pick a fruit'
      );
    });

    it('renders the very same localized string the committed-value path renders', async () => {
      const empty = (await fixture(html`
        <lr-select loading placeholder="Pick a fruit" label="Fruit"></lr-select>
      `)) as LyraSelect;
      const committed = (await fixture(html`
        <lr-select loading value="ghost" placeholder="Pick a fruit" label="Fruit"></lr-select>
      `)) as LyraSelect;
      empty.strings = { loading: 'MARKER-LOADING' };
      committed.strings = { loading: 'MARKER-LOADING' };
      await Promise.all([empty.updateComplete, committed.updateComplete]);

      expect(displayText(empty), 'the override reaches this branch too').to.equal(
        'MARKER-LOADING'
      );
      expect(
        displayText(empty),
        'one string covers both halves of the loading state'
      ).to.equal(displayText(committed));
    });

    it('routes that text through registerLyraLocale rather than a literal fallback', async () => {
      // A literal second-arg fallback on `localize()` outranks every registered catalog forever,
      // so a `.strings` override alone cannot prove this branch is translatable.
      registerLyraLocale('qaa-QA', { loading: 'Chargement…' });
      const el = (await fixture(html`
        <lr-select
          loading
          locale="qaa-QA"
          placeholder="Pick a fruit"
          label="Fruit"
        ></lr-select>
      `)) as LyraSelect;
      await el.updateComplete;

      expect(displayText(el)).to.equal('Chargement…');
    });

    it('unset-regression: loading false renders the consumer placeholder exactly as before', async () => {
      const el = (await fixture(html`
        <lr-select placeholder="Pick a fruit" label="Fruit"></lr-select>
      `)) as LyraSelect;
      await el.updateComplete;

      expect(el.loading).to.be.false;
      expect(displayText(el)).to.equal('Pick a fruit');
      const displayInput = el.shadowRoot!.querySelector('[part="display-input"]')!;
      expect(displayInput.hasAttribute('data-placeholder')).to.be.true;

      // And it comes back the moment loading clears, without a value ever being written.
      el.loading = true;
      await el.updateComplete;
      expect(displayText(el)).to.equal('Loading…');
      el.loading = false;
      await el.updateComplete;
      expect(el.value, 'loading never touches value').to.equal('');
      expect(displayText(el)).to.equal('Pick a fruit');
    });

    it('leaves a committed unresolved value on its own established loading path', async () => {
      const el = (await fixture(html`
        <lr-select loading value="ghost" placeholder="Pick a fruit" label="Fruit">
          <lr-option value="a">Apple</lr-option>
        </lr-select>
      `)) as LyraSelect;
      await el.updateComplete;

      expect(el.value).to.equal('ghost');
      expect(displayText(el)).to.equal('Loading…');
      const displayInput = el.shadowRoot!.querySelector('[part="display-input"]')!;
      expect(
        displayInput.hasAttribute('data-unknown-value'),
        'a pending value is still not flagged as unknown'
      ).to.be.false;
      expect(
        displayInput.hasAttribute('data-placeholder'),
        'a committed value is still not a placeholder rendering'
      ).to.be.false;
    });

    it('keeps the trigger name as the field name, with a host aria-label still winning', async () => {
      const named = (await fixture(html`
        <lr-select loading placeholder="Pick a fruit"></lr-select>
      `)) as LyraSelect;
      await named.updateComplete;
      const namedTrigger = named.shadowRoot!.querySelector('[part="trigger"]')!;
      expect(
        namedTrigger.getAttribute('aria-label'),
        'the loading text is the value; the placeholder still names the field'
      ).to.equal('Pick a fruit');
      expect(displayText(named)).to.equal('Loading…');
      await expect(named).to.be.accessible();

      const hosted = (await fixture(html`
        <lr-select loading aria-label="Sort order" placeholder="Pick a fruit"></lr-select>
      `)) as LyraSelect;
      await hosted.updateComplete;
      expect(
        hosted.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-label'),
        'a host aria-label still wins over every computed internal name'
      ).to.equal('Sort order');
      expect(displayText(hosted)).to.equal('Loading…');
      await expect(hosted).to.be.accessible();
    });

    it('falls back to the localized Select name when nothing else names the field', async () => {
      const el = (await fixture(html`<lr-select loading></lr-select>`)) as LyraSelect;
      await el.updateComplete;

      expect(
        el.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-label')
      ).to.equal('Select');
      expect(displayText(el)).to.equal('Loading…');
    });
  });
});

// lr-option documents start/end (and the prefix/suffix aliases)
// adornment slots and matching CSS parts, but lr-select's listbox is built from its own
// [part='option'] rows rather than by exposing the option elements, so none of them rendered at
// all -- mirrors lr-combobox's identical popup-adornment contract (cloneSlot/adornmentsFor,
// renderInertPresentation).

for (const path of ['initial markup', 'reposition'] as const) {
  it(`retires a failed positioning operation during ${path} and permits retry`, async () => {
    const runtime = await import('../../../internal/positioner.js');
    let failing = path === 'initial markup';
    let attempts = 0;
    let afterShows = 0;
    const closes: string[] = [];
    __setAnchoredOverlayRuntimeLoaderForTesting(async () => ({
      place: (...args) => {
        attempts++;
        if (failing) throw new Error('Placement failed');
        return runtime.placeAnchoredSurface(...args);
      },
      trackRect: runtime.trackRect,
    }));
    try {
      const el = await fixture<LyraSelect>(html`
        <lr-select ?open=${failing} @lr-after-show=${() => afterShows++}
          @lr-hide=${(event: Event) => { closes.push(`hide:${event.cancelable}`); event.preventDefault(); }}
          @lr-after-hide=${() => closes.push('after-hide')}>
          <lr-option value="a">A</lr-option>
        </lr-select>`);
      if (path === 'reposition') {
        await el.show();
        failing = true;
        el.placement = 'top-end';
      }
      await waitUntil(() => attempts >= (path === 'reposition' ? 2 : 1) && !el.open);
      await el.updateComplete;
      const popup = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
      expect(trigger(el).getAttribute('aria-expanded')).to.equal('false');
      expect(popup.hidden).to.equal(true);
      expect(popup.hasAttribute('data-positioned')).to.equal(false);
      expect(rows(el).length).to.equal(0);
      const successes = path === 'reposition' ? 1 : 0;
      expect(afterShows).to.equal(successes);
      await waitUntil(() => closes.length === 2, 'the forced close is reported');
      expect(closes).to.deep.equal(['hide:false', 'after-hide']);
      failing = false;
      await el.show();
      expect(el.open).to.equal(true);
      expect(afterShows).to.equal(successes + 1);
    } finally { __setAnchoredOverlayRuntimeLoaderForTesting(undefined); }
  });
}

it('returns keyboard focus to the trigger after Clear unless a listener moved it', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><lr-select clearable value="a">
    <lr-option value="a">Apple</lr-option></lr-select><button>Next field</button></div>`);
  const el = wrapper.querySelector('lr-select')!;
  const next = wrapper.querySelector('button')!;
  await focusByKeyboard(clearButton(el)!);
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(el.value).to.equal('');
  expect(el.shadowRoot!.activeElement === trigger(el)).to.equal(true);
  el.value = 'a';
  await el.updateComplete;
  el.addEventListener('lr-clear', () => next.focus(), { once: true });
  await focusByKeyboard(clearButton(el)!);
  await sendKeys({ press: 'Space' });
  await el.updateComplete;
  expect(document.activeElement === next).to.equal(true);
});

it('leaves browser-modified navigation keys available while closed and open', async () => {
  const el = await fixture<LyraSelect>(basic());
  const control = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
  for (const open of [false, true]) {
    if (open) await el.show();
    const previous = control.getAttribute('aria-activedescendant');
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      const event = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true, ...modifier });
      control.dispatchEvent(event);
      await el.updateComplete;
      expect(event.defaultPrevented).to.equal(false);
      expect(el.open).to.equal(open);
      expect(control.getAttribute('aria-activedescendant')).to.equal(previous);
    }
  }
  await el.hide();
});

it('keeps a replacement positioning operation after the superseded one fails', async () => {
  const runtime = await import('../../../internal/positioner.js');
  let rejectOld: ((reason: Error) => void) | undefined;
  __setAnchoredOverlayRuntimeLoaderForTesting(() =>
    new Promise((_resolve, reject) => { rejectOld = reject; }));
  const el = await fixture<LyraSelect>(basic());
  try {
    let afterShows = 0;
    el.addEventListener('lr-after-show', () => afterShows++);
    const showing = el.show();
    await waitUntil(() => rejectOld !== undefined);
    __setAnchoredOverlayRuntimeLoaderForTesting(async () => ({
      place: runtime.placeAnchoredSurface, trackRect: runtime.trackRect,
    }));
    el.placement = 'top-end';
    await showing;
    rejectOld!(new Error('Superseded positioner unavailable'));
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    expect(el.open).to.equal(true);
    expect(trigger(el).getAttribute('aria-expanded')).to.equal('true');
    expect(afterShows).to.equal(1);
  } finally {
    rejectOld?.(new Error('Test ended'));
    el.remove();
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
});

it('derives the accent select pressed fallback from its configured hover fill', async () => {
  const el = await fixture<HTMLElement>(html`<lr-select appearance="accent" style="--lr-transition-interactive:none; --lr-select-trigger-hover-bg:rgb(8, 24, 40)"><lr-option value="a">A</lr-option></lr-select>`);
  const control = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
  const pressed = resolvedInShadow(el,
    'background-color:color-mix(in oklab,var(--lr-select-trigger-hover-bg),var(--lr-color-mix-partner) var(--lr-color-mix-active))',
    'background-color',
  );
  try {
    await hoverUntilMatched(control, 'the accent trigger receives the pointer');
    await sendMouse({ type: 'down' });
    await waitUntil(() => control.matches(':active'));
    expect(getComputedStyle(control).backgroundColor).to.equal(pressed);
  } finally {
    await resetMouse();
  }
});

it('treats unmatched empty string value as blank and failing required validation', async () => {
  const el = await fixture<LyraSelect>(html`
    <lr-select required value="">
      <lr-option value="a">Apple</lr-option>
    </lr-select>
  `);
  await el.updateComplete;
  expect(el.matches(':state(blank)')).to.equal(true);
  expect(el.checkValidity()).to.equal(false);
  expect(el.validity.valueMissing).to.equal(true);
});
