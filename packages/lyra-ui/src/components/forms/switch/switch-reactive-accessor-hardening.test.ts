import {
  describeBooleanToggleValidityContracts,
  recordCheckedWrites,
  supportsCustomStates,
  supportsStateSelector,
} from '../../../../test/contracts/boolean-toggle-validity.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-switch.js';
import type { LyraSwitch } from '../../lr-switch.js';

describe('validationMessage localization', () => {
  it('defaults to the built-in English validationMessage for a required, unchecked control', async () => {
    const el = (await fixture(html`<lr-switch required>Agree</lr-switch>`)) as LyraSwitch;
    expect(el.validationMessage).to.equal('Please turn this on.');
  });

  it('localizes the validationMessage via this.localize() when .strings overrides switchRequired', async () => {
    const el = (await fixture(html`
      <lr-switch required .strings=${{ switchRequired: 'Veuillez activer ceci.' }}>Agree</lr-switch>
    `)) as LyraSwitch;
    expect(el.validationMessage).to.equal('Veuillez activer ceci.');

    el.checked = true;
    expect(el.validationMessage).to.equal('');
  });
});

describeBooleanToggleValidityContracts({
  tagName: 'lr-switch',
  geometryPart: 'track',
  customErrorMessage: 'Notifications are disabled for your plan',
  recheckAfterRefusedToggle: el => {
    el.resetValidity();
  },
});

describe("native form event contract", () => {
  /** Records the complete ordered native/prefixed pair a single activation produces. */
  const recordSequence = (
    el: LyraSwitch
  ): Array<{ type: string; event: Event }> => {
    const seen: Array<{ type: string; event: Event }> = [];
    for (const name of ["input", "lr-input", "change", "lr-change"]) {
      el.addEventListener(name, (event) =>
        seen.push({ type: event.type, event })
      );
    }
    return seen;
  };

  it("emits exactly one native event pair and one typed alias pair on a pointer click", async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const seen = recordSequence(el);

    base.click();
    expect(seen.map(({ type }) => type)).to.deep.equal([
      "input",
      "lr-input",
      "change",
      "lr-change",
    ]);
    const [nativeInput, aliasInput, nativeChange] = seen;
    if (!nativeInput || !aliasInput || !nativeChange) {
      throw new Error('The switch event sequence was incomplete.');
    }
    expect(nativeInput.event.constructor === Event).to.be.true;
    expect(nativeChange.event.constructor === Event).to.be.true;
    expect(nativeInput.event.target === el && nativeChange.event.target === el).to.be.true;
    expect(aliasInput.event instanceof CustomEvent).to.be.true;
    expect((aliasInput.event as CustomEvent).detail).to.deep.equal({
      checked: true,
      value: "on",
    });
    expect(el.checked).to.be.true;
  });

  it("emits input and change on Space while leaving Enter to the surrounding form", async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const seen = recordSequence(el);

    base.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: " ",
        bubbles: true,
        cancelable: true,
      })
    );
    expect(seen.map(({ type }) => type)).to.deep.equal([
      "input",
      "lr-input",
      "change",
      "lr-change",
    ]);

    const enter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    base.dispatchEvent(enter);
    expect(seen.map(({ type }) => type)).to.deep.equal([
      "input",
      "lr-input",
      "change",
      "lr-change",
    ]);
    expect(enter.defaultPrevented).to.be.false;
    expect(el.checked).to.be.true;
  });

  it("emits input and change from the programmatic host click() activation path", async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    const seen = recordSequence(el);

    el.click();
    expect(seen.map(({ type }) => type)).to.deep.equal([
      "input",
      "lr-input",
      "change",
      "lr-change",
    ]);
  });

  it("makes input and change bubbling, composed and non-cancelable", async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;

    const inputPromise = oneEvent(el, "input");
    el.click();
    const inputEvent = await inputPromise;
    expect(inputEvent.bubbles).to.be.true;
    expect(inputEvent.composed).to.be.true;
    expect(inputEvent.cancelable).to.be.false;

    const changePromise = oneEvent(el, "change");
    el.click();
    const changeEvent = await changePromise;
    expect(changeEvent.bubbles).to.be.true;
    expect(changeEvent.composed).to.be.true;
    expect(changeEvent.cancelable).to.be.false;
  });

  it("emits neither input nor change while disabled, nor for a programmatic .checked assignment", async () => {
    const el = (await fixture(
      html`<lr-switch disabled>Label</lr-switch>`
    )) as LyraSwitch;
    const seen = recordSequence(el);

    el.click();
    el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: " ",
        bubbles: true,
        cancelable: true,
      })
    );
    expect(seen).to.have.lengthOf(0);

    el.disabled = false;
    await el.updateComplete;
    el.checked = true;
    await el.updateComplete;
    expect(seen).to.have.lengthOf(0);
  });

  it("emits neither input nor change from form.reset() or session-state restoration", async () => {
    const form = (await fixture(html`
      <form><lr-switch name="notify" checked>Notify me</lr-switch></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-switch") as LyraSwitch;
    const seen = recordSequence(el);

    form.reset();
    el.formStateRestoreCallback("checked", "restore");
    expect(seen).to.have.lengthOf(0);
  });
});

describe("hint/error chrome", () => {
  it("renders no hint/error chrome when hint/errorText are unset (today's exact bare output)", async () => {
    const el = (await fixture(
      html`<lr-switch>Enable notifications</lr-switch>`
    )) as LyraSwitch;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(hint.hidden).to.be.true;
    expect(error.hidden).to.be.true;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(base.hasAttribute("aria-describedby")).to.be.false;
  });

  it("renders hint/errorText text and un-hides the matching parts", async () => {
    const el = (await fixture(
      html`<lr-switch hint="You can change this later" error-text="Required"
        >Enable notifications</lr-switch
      >`
    )) as LyraSwitch;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(hint.hidden).to.be.false;
    expect(hint.textContent).to.contain("You can change this later");
    expect(error.hidden).to.be.false;
    expect(error.textContent).to.contain("Required");
  });

  it("wires aria-describedby on the inner switch to the rendered error/hint ids", async () => {
    const el = (await fixture(
      html`<lr-switch hint="Hint text" error-text="Err text"
        >Enable notifications</lr-switch
      >`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(base.getAttribute("aria-describedby")).to.equal(
      "switch-error switch-hint"
    );
  });

  it("supports slotted hint/error content in place of the text props, without disturbing the default-slot label", async () => {
    const el = (await fixture(html`
      <lr-switch>
        Enable notifications
        <span slot="hint">Slotted hint</span>
        <span slot="error">Slotted error</span>
      </lr-switch>
    `)) as LyraSwitch;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
    expect(hint.hidden).to.be.false;
    expect(error.hidden).to.be.false;
    expect(label.hidden).to.be.false;
  });

  it("does not treat a slotted hint/error-only switch (no default-slot text) as having a label", async () => {
    const el = (await fixture(html`
      <lr-switch>
        <span slot="hint">Slotted hint</span>
      </lr-switch>
    `)) as LyraSwitch;
    const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
    expect(label.hidden).to.be.true;
  });
});

describe("size", () => {
  it("keeps the 2xs label-less switch role owner at the shared target floor while centering the compact track", async () => {
    const el = (await fixture(
      html`<lr-switch size="2xs" aria-label="Notifications"></lr-switch>`
    )) as LyraSwitch;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const track = el.shadowRoot!.querySelector(
      '[part~="track"]'
    ) as HTMLElement;
    const baseBounds = base.getBoundingClientRect();
    const trackBounds = track.getBoundingClientRect();

    expect(base.getAttribute("role")).to.equal("switch");
    expect(baseBounds.width).to.be.at.least(36);
    expect(baseBounds.height).to.be.at.least(36);
    expect(trackBounds.width).to.be.closeTo(18, 0.5);
    expect(trackBounds.height).to.be.closeTo(10, 0.5);
    expect(trackBounds.left + trackBounds.width / 2).to.be.closeTo(
      baseBounds.left + baseBounds.width / 2,
      0.5
    );
    expect(trackBounds.top + trackBounds.height / 2).to.be.closeTo(
      baseBounds.top + baseBounds.height / 2,
      0.5
    );
  });

  it("keeps the thumb inside the track and travelling its full width at every tier", async () => {
    let previous = 0;
    for (const size of ["2xs", "xs", "s", "m", "l", "xl"] as const) {
      const el = (await fixture(
        html`<lr-switch size=${size} checked>Label</lr-switch>`
      )) as LyraSwitch;
      await el.updateComplete;
      const track = (
        el.shadowRoot!.querySelector('[part~="track"]') as HTMLElement
      ).getBoundingClientRect();
      const thumb = (
        el.shadowRoot!.querySelector('[part="thumb"]') as HTMLElement
      ).getBoundingClientRect();
      expect(thumb.height, `${size} thumb fits`).to.be.lessThan(track.height);
      expect(thumb.right, `${size} thumb stays inside`).to.be.at.most(
        track.right + 0.5
      );
      expect(
        track.width,
        `${size} track grows with the tier`
      ).to.be.greaterThan(previous);
      previous = track.width;
    }
  });
});

describe("lr-switch validity custom states (disabled blur)", () => {
  it("does not turn a disabled blur into user interaction after re-enabling", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-switch required>Notifications</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

    el.disabled = true;
    base.dispatchEvent(new FocusEvent("blur"));
    el.disabled = false;
    await el.updateComplete;

    expect(
      el.matches(":state(user-invalid)"),
      "a disable-forced blur leaves the control pristine"
    ).to.be.false;
  });
});

describe('reactive-accessor hardening', () => {
  it('short-circuits re-entrant defaultChecked reflection instead of re-running the attribute toggle twice', async () => {
    const el = (await fixture(html`<lr-switch></lr-switch>`)) as LyraSwitch;
    let toggleCalls = 0;
    const original = el.toggleAttribute.bind(el);
    const replacement: typeof el.toggleAttribute = (name, force) => {
      if (name === 'checked') toggleCalls += 1;
      return original(name, force);
    };
    (el as unknown as { toggleAttribute: typeof el.toggleAttribute }).toggleAttribute = replacement;
    try {
      el.defaultChecked = true;
      await el.updateComplete;
      expect(toggleCalls, 'the reentrant attributeChangedCallback must not re-run the reflection body').to.equal(1);
      expect(el.hasAttribute('checked')).to.be.true;
      expect(el.defaultChecked).to.be.true;
    } finally {
      delete (el as unknown as Record<string, unknown>)['toggleAttribute'];
    }
  });

  it('restores the unset default when name is written as null (unset-regression)', async () => {
    const el = (await fixture(html`<lr-switch name="first"></lr-switch>`)) as LyraSwitch;
    el.name = null;
    await el.updateComplete;
    expect(el.name).to.equal('');
    expect(el.hasAttribute('name')).to.be.false;
  });

  it('restores the "on" default and removes the attribute when value is written as null (unset-regression)', async () => {
    const el = (await fixture(html`<lr-switch value="custom"></lr-switch>`)) as LyraSwitch;
    expect(el.hasAttribute('value')).to.be.true;
    el.value = null;
    await el.updateComplete;
    expect(el.value).to.equal('on');
    expect(el.hasAttribute('value')).to.be.false;

    // Writing null again while the attribute is already absent must not throw or misbehave.
    el.value = null;
    await el.updateComplete;
    expect(el.hasAttribute('value')).to.be.false;
  });

  it('mounts without a MutationObserver, leaving label detection intact but unobserved', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
    try {
      // @ts-expect-error deliberately removing the global for this assertion
      delete window.MutationObserver;
      const el = (await fixture(html`<lr-switch>Enable notifications</lr-switch>`)) as LyraSwitch;
      const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
      expect(label.hidden).to.be.false;
    } finally {
      if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
    }
  });

  it('walks through an intermediate light-DOM wrapper to arm the mutation observer on a nested forwarding slot', async () => {
    const NativeMutationObserver = window.MutationObserver;
    let assigned!: Text;
    let observedAssignedText = false;
    class TrackingMutationObserver extends NativeMutationObserver {
      override observe(target: Node, options?: MutationObserverInit): void {
        if (target === assigned && options?.characterData) observedAssignedText = true;
        super.observe(target, options);
      }
    }
    const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
    Object.defineProperty(window, 'MutationObserver', { configurable: true, value: TrackingMutationObserver });
    try {
      const wrapper = (await fixture(html`<div></div>`)) as HTMLDivElement;
      assigned = wrapper.ownerDocument.createTextNode('Nested forwarded label');
      wrapper.append(assigned);
      const root = wrapper.attachShadow({ mode: 'open' });
      root.innerHTML = `
        <lr-switch>
          <div class="label-wrapper"><slot></slot></div>
        </lr-switch>
      `;
      const el = root.querySelector('lr-switch') as LyraSwitch;
      await el.updateComplete;
      expect(
        observedAssignedText,
        "the observer must reach through the wrapper div to the forwarding slot's assigned text",
      ).to.be.true;
    } finally {
      if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
    }
  });

  it("samples a forwarding slot's own fallback content before first paint when nothing is assigned to it", () => {
    const wrapper = document.createElement('div');
    document.body.append(wrapper);
    try {
      const root = wrapper.attachShadow({ mode: 'open' });
      root.innerHTML = `<lr-switch><slot>Fallback switch label</slot></lr-switch>`;
      const el = root.querySelector('lr-switch') as unknown as { hasLabelSlot: boolean };
      expect(el.hasLabelSlot, 'the fallback slot content stands in for label text before hydration/first paint').to.be.true;
    } finally {
      wrapper.remove();
    }
  });

  it('ignores a slotchange bubbling from a forwarding slot outside the default label section', async () => {
    const NativeMutationObserver = window.MutationObserver;
    let disconnects = 0;
    let labelHost: LyraSwitch | undefined;
    class TrackingMutationObserver extends NativeMutationObserver {
      private watchesLabel = false;
      override observe(target: Node, options?: MutationObserverInit): void {
        if (target === labelHost && options?.characterData && options.subtree) this.watchesLabel = true;
        super.observe(target, options);
      }
      override disconnect(): void {
        if (this.watchesLabel) disconnects += 1;
        super.disconnect();
      }
    }
    const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
    Object.defineProperty(window, 'MutationObserver', { configurable: true, value: TrackingMutationObserver });
    try {
      const wrapper = (await fixture(html`<div></div>`)) as HTMLDivElement;
      const assigned = wrapper.ownerDocument.createTextNode('Hint text');
      wrapper.append(assigned);
      const root = wrapper.attachShadow({ mode: 'open' });
      root.innerHTML = `<lr-switch><span slot="hint"><slot></slot></span></lr-switch>`;
      const el = root.querySelector('lr-switch') as LyraSwitch;
      labelHost = el;
      await waitUntil(() => el.shadowRoot?.querySelector<HTMLElement>('[part~="hint"]')?.hidden === false);
      await new Promise((resolve) => setTimeout(resolve, 0));
      await el.updateComplete;
      disconnects = 0;
      assigned.data = 'Updated hint text';
      await new Promise((resolve) => setTimeout(resolve, 0));
      await el.updateComplete;
      expect(
        disconnects,
        'a slotchange from a non-default (hint) forwarding slot must not rebind label observer targets',
      ).to.equal(0);
      el.append(document.createTextNode('Visible label'));
      await waitUntil(() => disconnects > 0);
      expect(el.shadowRoot?.querySelector<HTMLElement>('[part="label"]')?.hidden).to.equal(false);
    } finally {
      if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
    }
  });

  it('tolerates a null hint/helpText value without throwing during render (defensive ?? guard)', async () => {
    const el = (await fixture(html`<lr-switch></lr-switch>`)) as LyraSwitch;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    (el as unknown as { hint: string | null }).hint = null;
    await el.updateComplete;
    expect(hint.hasAttribute('hidden')).to.be.true;

    (el as unknown as { helpText: string | null }).helpText = null;
    await el.updateComplete;
    expect(hint.hasAttribute('hidden')).to.be.true;
  });
});

describe('switch lr-change-request (arrow keys and listener write specifics)', () => {
  it('takes the same request and veto path for Space and the logical arrow keys on the focused switch', async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    el.focus();
    const focusedPart = (
      el.shadowRoot!.activeElement as HTMLElement | null
    )?.getAttribute('part');
    expect(focusedPart, 'the semantic switch owner holds focus').to.equal(
      'base switch wrapper'
    );

    const spy = recordCheckedWrites(el);
    const proposals: boolean[] = [];
    el.addEventListener('lr-change-request', (event) => {
      proposals.push((event as CustomEvent<{ checked: boolean }>).detail.checked);
      event.preventDefault();
    });
    try {
      for (const key of [' ', 'ArrowRight'] as const) {
        (el.shadowRoot!.activeElement as HTMLElement).dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
        );
      }
      await el.updateComplete;

      expect(proposals).to.deep.equal([true, true]);
      expect(spy.writes).to.deep.equal([]);
      expect(el.checked).to.be.false;
    } finally {
      spy.release();
    }
  });

  it('leaves the commit to a listener that resolves the request by writing checked itself', async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const changes: string[] = [];
    el.addEventListener('lr-change-request', () => {
      el.checked = false;
    });
    el.addEventListener('lr-change', (event) => changes.push(event.type));

    base.click();
    await el.updateComplete;

    expect(el.checked, "the listener's own write survives").to.be.false;
    expect(changes, 'no settled event announces a toggle that never happened').to.deep.equal([]);
  });

  it('behaves exactly as before when nothing listens for the request', async () => {
    const el = (await fixture(
      html`<lr-switch>Label</lr-switch>`
    )) as LyraSwitch;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const order: string[] = [];
    for (const name of ['input', 'change', 'lr-input', 'lr-change'] as const) {
      el.addEventListener(name, (event) => order.push(event.type));
    }

    base.click();
    await el.updateComplete;

    expect(el.checked).to.be.true;
    expect(base.getAttribute('aria-checked')).to.equal('true');
    expect(order).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
  });
});
