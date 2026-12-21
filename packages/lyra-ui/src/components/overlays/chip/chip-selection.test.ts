import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-chip.js';
import type { LyraChip } from '../../lr-chip.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { ChipLabelForwardWrapper } from '../../../../test/chip-fixtures.js';
customElements.define('chip-label-forward-wrapper', ChipLabelForwardWrapper);

describe('selected', () => {
  it('never opts into toggle mode, including across a same-task true-to-false update', async () => {
    const el = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const restingBackground = getComputedStyle(base).backgroundColor;
    const restingBorder = getComputedStyle(base).borderTopColor;

    el.selected = true;
    await el.updateComplete;
    expect(el.toggleable).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="toggle-button"]').length).to.equal(0);
    expect(getComputedStyle(base).backgroundColor).to.equal(restingBackground);
    expect(getComputedStyle(base).borderTopColor).to.equal(restingBorder);

    el.selected = false;
    await el.updateComplete;

    expect(el.toggleable).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="toggle-button"]').length).to.equal(0);
  });

  it('is not interactive by default (no role/tabindex on [part=base])', async () => {
    const el = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('role')).to.be.null;
    expect(base.hasAttribute('tabindex')).to.be.false;
  });

  it('becomes keyboard-activatable and toggles on click when mode and state are set independently', async () => {
    const el = (await fixture(html`<lr-chip toggleable selected value="v1">Tag</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    expect(button.localName).to.equal('button');
    expect(button.getAttribute('aria-pressed')).to.equal('true');

    setTimeout(() => button.click());
    const ev = await oneEvent(el, 'lr-chip-toggle-request');
    expect(ev.detail).to.deep.equal({ value: 'v1', selected: false });
    expect(el.selected).to.be.false;
    await el.updateComplete;
    expect(button.getAttribute('aria-pressed')).to.equal('false');
  });

  it('uses native button activation for keyboard and synthetic click paths', async () => {
    const el = (await fixture(html`<lr-chip toggleable selected>Tag</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    setTimeout(() => button.click());
    await oneEvent(el, 'lr-chip-toggle-request');
    expect(el.selected).to.be.false;
  });

  it('does not make [part=base] interactive when combined with removable', async () => {
    const el = (await fixture(html`<lr-chip selected removable>Tag</lr-chip>`)) as LyraChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('role')).to.be.null;
    expect(base.hasAttribute('tabindex')).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="toggle-button"]').length).to.equal(0);
    await expect(el).to.be.accessible(); // no nested-interactive violation
  });

  it('is accessible when selected and interactive', async () => {
    const el = (await fixture(html`<lr-chip toggleable selected>Tag</lr-chip>`)) as LyraChip;
    await expect(el).to.be.accessible();
  });

  it('uses a real button outside an inert label slot so interactive slotted descendants cannot nest or double-toggle', async () => {
    const el = (await fixture(html`
      <lr-chip toggleable><a href="#destination">Nested link</a></lr-chip>
    `)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
    expect(button?.localName).to.equal('button');
    expect(button.contains(label)).to.be.false;
    expect(label.hasAttribute('inert')).to.be.true;
    expect(label.getAttribute('aria-hidden')).to.equal('true');

    let changes = 0;
    el.addEventListener('lr-chip-toggle-request', () => changes++);
    (el.querySelector('a') as HTMLAnchorElement).click();
    expect(changes).to.equal(0);
    button.click();
    expect(changes).to.equal(1);
    await expect(el).to.be.accessible();
  });

  it('emits the proposed selection before mutation and honors preventDefault', async () => {
    const el = (await fixture(html`<lr-chip toggleable>Tag</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    let selectedDuringEvent = true;
    el.addEventListener('lr-chip-toggle-request', (event) => {
      selectedDuringEvent = el.selected;
      event.preventDefault();
    });
    button.click();
    expect(selectedDuringEvent).to.be.false;
    expect(el.selected).to.be.false;
  });

  it('renders variant="primary" with the brand palette, like lr-badge and lr-alert', async () => {
    const paint = (el: LyraChip): string =>
      getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!).backgroundColor;
    const brand = (await fixture(html`<lr-chip variant="brand">Tag</lr-chip>`)) as LyraChip;
    const primary = (await fixture(html`<lr-chip variant="primary">Tag</lr-chip>`)) as LyraChip;
    expect(primary.variant).to.equal('primary');
    expect(primary.getAttribute('variant')).to.equal('primary');
    expect(paint(primary)).to.equal(paint(brand));
  });

  it('retints the hovered remove fill through --lr-chip-remove-hover-bg, like lr-tag', async () => {
    const el = (await fixture(
      html`<lr-chip data-lr-theme-scope removable style="--lr-transition-fast: 0s; --lr-chip-remove-hover-bg: rgb(1, 2, 3);">Tag</lr-chip>`,
    )) as LyraChip;
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    try {
      await hoverUntilMatched(button, 'the remove button never received the pointer hover state');
      await waitUntil(
        () => getComputedStyle(button).backgroundColor === 'rgb(1, 2, 3)',
        `hover background stayed ${getComputedStyle(button).backgroundColor}`,
      );
    } finally {
      await resetMouse();
    }
  });

  it('emits lr-chip-change after the toggle commits, and not for a vetoed request', async () => {
    const el = (await fixture(html`<lr-chip toggleable value="a">Tag</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    const seen: unknown[] = [];
    el.addEventListener('lr-chip-change', (event) => {
      seen.push({ detail: (event as CustomEvent).detail, selected: el.selected, cancelable: event.cancelable });
    });
    button.click();
    expect(seen).to.deep.equal([{ detail: { value: 'a', selected: true }, selected: true, cancelable: false }]);

    el.addEventListener('lr-chip-toggle-request', (event) => event.preventDefault(), { once: true });
    button.click();
    expect(seen.length).to.equal(1);
  });

  it('keeps action naming live and forwards host focus/blur/click to the primary control', async () => {
    const el = (await fixture(html`<lr-chip toggleable><span>Original</span></lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    expect(button.getAttribute('aria-label')).to.equal('Original');
    (el.querySelector('span') as HTMLSpanElement).firstChild!.textContent = 'Updated';
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await el.updateComplete;
    expect(button.getAttribute('aria-label')).to.equal('Updated');

    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toggle-button');
    el.blur();
    expect((el.shadowRoot!.activeElement) === (null)).to.equal(true);
    el.click();
    expect(el.selected).to.be.true;
  });

  it('transfers owned focus to the equivalent control when removable mode changes', async () => {
    const el = (await fixture(html`<lr-chip removable toggleable>Tag</lr-chip>`)) as LyraChip;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.focus();

    el.removable = false;
    await el.updateComplete;
    await Promise.resolve();
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!;
    expect(el.shadowRoot!.activeElement === toggle).to.equal(true);

    el.removable = true;
    await el.updateComplete;
    await Promise.resolve();
    const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    expect(el.shadowRoot!.activeElement === remove).to.equal(true);
  });

  it('moves focus outside when a direct mode or disabled write leaves no usable chip control', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div>
        <lr-chip toggleable>Tag</lr-chip>
        <button id="after-chip-mode">After</button>
      </div>
    `);
    const el = host.querySelector('lr-chip') as LyraChip;
    const after = host.querySelector<HTMLButtonElement>('#after-chip-mode')!;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!.focus();

    el.toggleable = false;
    await el.updateComplete;
    await Promise.resolve();
    expect(el.ownerDocument.activeElement === after).to.equal(true);

    el.toggleable = true;
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!.focus();
    el.disabled = true;
    await el.updateComplete;
    await Promise.resolve();
    expect(el.ownerDocument.activeElement === after).to.equal(true);
  });

  it('does not steal newer external focus during a chip mode replacement', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div>
        <button id="chip-explicit-focus">Explicit</button>
        <lr-chip removable toggleable>Tag</lr-chip>
      </div>
    `);
    const el = host.querySelector('lr-chip') as LyraChip;
    const explicit = host.querySelector<HTMLButtonElement>('#chip-explicit-focus')!;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!.focus();
    el.removable = false;
    explicit.focus();

    await el.updateComplete;
    await Promise.resolve();
    expect(el.ownerDocument.activeElement === explicit).to.equal(true);
  });

  it('tracks action names through a forwarding slot and preserves explicit-empty host labels', async () => {
    const wrapper = (await fixture(html`
      <chip-label-forward-wrapper><span data-label>Alpha</span></chip-label-forward-wrapper>
    `)) as ChipLabelForwardWrapper;
    const el = wrapper.shadowRoot!.querySelector('lr-chip') as LyraChip;
    await el.updateComplete;
    const label = wrapper.querySelector<HTMLElement>('[data-label]')!;
    const remove = el.shadowRoot!.querySelector<HTMLElement>('[part="remove-button"]')!;
    expect(remove.getAttribute('aria-label')).to.equal('Remove Alpha');

    label.textContent = 'Beta';
    await Promise.resolve();
    await el.updateComplete;
    expect(remove.getAttribute('aria-label')).to.equal('Remove Beta');

    label.setAttribute('aria-label', 'Gamma');
    await Promise.resolve();
    await el.updateComplete;
    expect(remove.getAttribute('aria-label')).to.equal('Remove Gamma');

    el.setAttribute('aria-label', '');
    await Promise.resolve();
    await el.updateComplete;
    expect(el.getAttribute('role')).to.equal('group');
    expect(remove.getAttribute('aria-label')).to.equal('Remove Gamma');

    el.removeAttribute('aria-label');
    el.removable = false;
    el.toggleable = true;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle-button"]')!;
    expect(toggle.getAttribute('aria-label')).to.equal('Gamma');

    const replacement = wrapper.ownerDocument.createElement('span');
    replacement.textContent = 'Delta';
    const reassigned = oneEvent(el.querySelector('slot')!, 'slotchange');
    label.replaceWith(replacement);
    await reassigned;
    await el.updateComplete;
    expect(toggle.getAttribute('aria-label')).to.equal('Delta');
  });

  it('keeps visibility-overridden descendant text after a forwarded-label mutation', async () => {
    const wrapper = (await fixture(html`
      <chip-label-forward-wrapper><span data-label>Alpha</span></chip-label-forward-wrapper>
    `)) as ChipLabelForwardWrapper;
    const el = wrapper.shadowRoot!.querySelector('lr-chip') as LyraChip;
    await el.updateComplete;
    const label = wrapper.querySelector<HTMLElement>('[data-label]')!;
    const remove = el.shadowRoot!.querySelector<HTMLElement>('[part="remove-button"]')!;

    label.textContent = 'Excluded parent text ';
    const visibleChild = wrapper.ownerDocument.createElement('span');
    visibleChild.style.visibility = 'visible';
    visibleChild.textContent = 'Visible child';
    label.append(visibleChild);
    label.style.visibility = 'hidden';
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await el.updateComplete;

    expect(remove.getAttribute('aria-label')).to.equal('Remove Visible child');
  });

  it('constructs its live-label observer in the adopted owner realm', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameWindow = frame.contentWindow!;
    const frameDocument = frame.contentDocument!;
    const descriptor = Object.getOwnPropertyDescriptor(frameWindow, 'MutationObserver');
    const NativeMutationObserver = frameWindow.MutationObserver;
    let constructions = 0;
    class TrackingMutationObserver extends NativeMutationObserver {
      constructor(callback: MutationCallback) {
        super(callback);
        constructions += 1;
      }
    }
    Object.defineProperty(frameWindow, 'MutationObserver', {
      configurable: true,
      value: TrackingMutationObserver,
    });
    const el = (await fixture(html`<lr-chip removable>Alpha</lr-chip>`)) as LyraChip;
    el.remove();
    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      expect(constructions, 'base and label observers use the adopted window').to.be.greaterThan(1);
    } finally {
      el.remove();
      if (descriptor) Object.defineProperty(frameWindow, 'MutationObserver', descriptor);
      else Reflect.deleteProperty(frameWindow, 'MutationObserver');
      frame.remove();
    }
  });

  it('arms accessible-text observation only while an action needs a derived name', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
    const NativeMutationObserver = window.MutationObserver;
    let labelObservations = 0;
    class TrackingMutationObserver extends NativeMutationObserver {
      override observe(target: Node, options?: MutationObserverInit): void {
        if ((target as Element).localName === 'lr-chip' && options?.characterData) labelObservations += 1;
        super.observe(target, options);
      }
    }
    Object.defineProperty(window, 'MutationObserver', { configurable: true, value: TrackingMutationObserver });
    try {
      const el = (await fixture(html`<lr-chip>Passive label</lr-chip>`)) as LyraChip;
      expect(labelObservations).to.equal(0);
      el.removable = true;
      await el.updateComplete;
      expect(labelObservations).to.be.greaterThan(0);
    } finally {
      if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
    }
  });

  it('refreshes a cached action name after the label changes while disconnected', async () => {
    const el = (await fixture(html`<lr-chip toggleable>Alpha</lr-chip>`)) as LyraChip;
    el.remove();
    el.textContent = 'Beta';
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(
        el.shadowRoot?.querySelector('[part="toggle-button"]')?.getAttribute('aria-label'),
      ).to.equal('Beta');
    } finally {
      el.remove();
    }
  });

  it('refreshes start-slot presence after a start adornment is added while disconnected', async () => {
    const el = (await fixture(html`<lr-chip toggleable>Alpha</lr-chip>`)) as LyraChip;
    el.remove();
    const icon = document.createElement('span');
    icon.slot = 'start';
    icon.textContent = '●';
    el.append(icon);
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('[part="start"]')?.hasAttribute('hidden')).to.be.false;
    } finally {
      el.remove();
    }
  });

  it('stays clickable after toggling off -- a second click flips selected back to true', async () => {
    // Regression test: [part=base]'s interactive semantics used to be gated on the *current*
    // live value of `selected`, so the very first click (which flips selected to false) stripped
    // role/tabindex/handlers on the next render and the chip could never be clicked again.
    const el = (await fixture(html`<lr-chip toggleable selected value="v1">Tag</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;

    setTimeout(() => button.click());
    const off = await oneEvent(el, 'lr-chip-toggle-request');
    expect(off.detail).to.deep.equal({ value: 'v1', selected: false });
    expect(el.selected).to.be.false;
    await el.updateComplete;

    // Still focusable/clickable even though the live value is now false.
    expect(button.localName).to.equal('button');

    setTimeout(() => button.click());
    const on = await oneEvent(el, 'lr-chip-toggle-request');
    expect(on.detail).to.deep.equal({ value: 'v1', selected: true });
    expect(el.selected).to.be.true;
    await el.updateComplete;
    expect(button.getAttribute('aria-pressed')).to.equal('true');
  });

  it('supports opting into toggle mode while starting unselected via the toggleable property', async () => {
    // A category-filter chip typically starts inactive (selected=false) but must still be
    // clickable from the outset -- `selected` alone can't signal that (its own default is also
    // false), so `toggleable` is the explicit opt-in for this starting state.
    const el = (await fixture(html`<lr-chip toggleable value="v1">Tag</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    expect(button.localName).to.equal('button');
    expect(el.selected).to.be.false;

    setTimeout(() => button.click());
    const ev = await oneEvent(el, 'lr-chip-toggle-request');
    expect(ev.detail).to.deep.equal({ value: 'v1', selected: true });
    expect(el.selected).to.be.true;
  });

  it('is accessible once toggled off (still interactive, now unselected)', async () => {
    const el = (await fixture(html`<lr-chip toggleable selected>Tag</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    setTimeout(() => button.click());
    await oneEvent(el, 'lr-chip-toggle-request');
    await el.updateComplete;
    expect(button.localName).to.equal('button');
    await expect(el).to.be.accessible();
  });
});

describe('pressed-border override', () => {
  it('pressed border-color falls back to --lr-chip-accent by default', async () => {
    const el = (await fixture(html`<lr-chip toggleable selected>Tag</lr-chip>`)) as LyraChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const style = getComputedStyle(base);
    expect(style.borderColor).to.equal(style.color);
  });

  it('uses --lr-chip-pressed-border-color when set, independent of --lr-chip-accent (label color)', async () => {
    const el = (await fixture(
      html`<lr-chip toggleable selected style="--lr-chip-pressed-border-color: rgb(1, 2, 3);">Tag</lr-chip>`,
    )) as LyraChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const style = getComputedStyle(base);
    expect(style.borderColor).to.equal('rgb(1, 2, 3)');
    expect(style.color).to.not.equal('rgb(1, 2, 3)');
  });

  it('does not affect the resting (unpressed) border of a non-selected chip', async () => {
    const el = (await fixture(
      html`<lr-chip style="--lr-chip-pressed-border-color: rgb(1, 2, 3);">Tag</lr-chip>`,
    )) as LyraChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).borderColor).to.not.equal('rgb(1, 2, 3)');
  });
});

describe('pressed-background override', () => {
  it('pressed background falls back to --lr-chip-bg by default', async () => {
    const el = (await fixture(html`<lr-chip toggleable selected>Tag</lr-chip>`)) as LyraChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const restingBg = getComputedStyle(base).backgroundColor;
    el.selected = false;
    await el.updateComplete;
    expect(getComputedStyle(base).backgroundColor).to.equal(restingBg);
  });

  it('uses --lr-chip-pressed-bg when set, independent of the resting background', async () => {
    const el = (await fixture(
      html`<lr-chip toggleable selected style="--lr-chip-pressed-bg: rgb(4, 5, 6);">Tag</lr-chip>`,
    )) as LyraChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).backgroundColor).to.equal('rgb(4, 5, 6)');
  });

  it('hovered and pressed colors of a selected chip come from --lr-chip-pressed-bg, independent of --lr-chip-bg', async () => {
    const a = (await fixture(html`
      <lr-chip data-lr-theme-scope
        toggleable
        selected
        style="--lr-transition-fast: 0s; --lr-chip-bg: rgb(10, 20, 30); --lr-chip-pressed-bg: rgb(200, 100, 50);"
        >Tag</lr-chip
      >
    `)) as LyraChip;
    const b = (await fixture(html`
      <lr-chip data-lr-theme-scope
        toggleable
        selected
        style="--lr-transition-fast: 0s; --lr-chip-bg: rgb(90, 90, 90); --lr-chip-pressed-bg: rgb(200, 100, 50);"
        >Tag</lr-chip
      >
    `)) as LyraChip;
    const aToggle = a.shadowRoot!.querySelector<HTMLElement>('[part="toggle-button"]')!;
    const aBase = a.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const bToggle = b.shadowRoot!.querySelector<HTMLElement>('[part="toggle-button"]')!;
    const bBase = b.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const aResting = getComputedStyle(aBase).backgroundColor;
    const bResting = getComputedStyle(bBase).backgroundColor;
    try {
      await hoverUntilMatched(aToggle, 'chip A never took the pointer hover state');
      await waitUntil(
        () => getComputedStyle(aBase).backgroundColor !== aResting,
        'chip A background never moved under the pointer',
      );
      const aHover = getComputedStyle(aBase).backgroundColor;

      await hoverUntilMatched(bToggle, 'chip B never took the pointer hover state');
      await waitUntil(
        () => getComputedStyle(bBase).backgroundColor !== bResting,
        'chip B background never moved under the pointer',
      );
      expect(aHover).to.equal(getComputedStyle(bBase).backgroundColor);

      await hoverUntilMatched(aToggle, 'chip A never took the pointer hover state for press');
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(aBase).backgroundColor !== aHover,
        'chip A background never moved to a pressed color',
      );
      const aActive = getComputedStyle(aBase).backgroundColor;
      await resetMouse();

      await hoverUntilMatched(bToggle, 'chip B never took the pointer hover state for press');
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(bBase).backgroundColor === aActive,
        'chip B background never reached the same pressed color',
      );
      expect(aActive).to.equal(getComputedStyle(bBase).backgroundColor);
    } finally {
      await resetMouse();
    }
  });

  it('does not leak --lr-chip-pressed-bg into an unselected chip hover color', async () => {
    const a = (await fixture(html`
      <lr-chip data-lr-theme-scope
        toggleable
        style="--lr-transition-fast: 0s; --lr-chip-bg: rgb(50, 60, 70); --lr-chip-pressed-bg: rgb(200, 100, 50);"
        >Tag</lr-chip
      >
    `)) as LyraChip;
    const b = (await fixture(html`
      <lr-chip data-lr-theme-scope
        toggleable
        style="--lr-transition-fast: 0s; --lr-chip-bg: rgb(50, 60, 70); --lr-chip-pressed-bg: rgb(9, 9, 9);"
        >Tag</lr-chip
      >
    `)) as LyraChip;
    const aToggle = a.shadowRoot!.querySelector<HTMLElement>('[part="toggle-button"]')!;
    const aBase = a.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const bToggle = b.shadowRoot!.querySelector<HTMLElement>('[part="toggle-button"]')!;
    const bBase = b.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const aResting = getComputedStyle(aBase).backgroundColor;
    const bResting = getComputedStyle(bBase).backgroundColor;
    try {
      await hoverUntilMatched(aToggle, 'chip A never took the pointer hover state');
      await waitUntil(
        () => getComputedStyle(aBase).backgroundColor !== aResting,
        'chip A background never moved under the pointer',
      );
      const aHover = getComputedStyle(aBase).backgroundColor;

      await hoverUntilMatched(bToggle, 'chip B never took the pointer hover state');
      await waitUntil(
        () => getComputedStyle(bBase).backgroundColor !== bResting,
        'chip B background never moved under the pointer',
      );
      expect(aHover).to.equal(getComputedStyle(bBase).backgroundColor);
    } finally {
      await resetMouse();
    }
  });
});

describe('aria-pressed', () => {
  it('is omitted entirely when the chip is not in toggle mode', async () => {
    const el = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
    expect(el.shadowRoot!.querySelectorAll('[part="toggle-button"]').length).to.equal(0);
  });

  it('is explicitly "false" (not omitted) for a toggleable-but-unpressed chip', async () => {
    const el = (await fixture(html`<lr-chip toggleable>Tag</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLElement;
    expect(button.getAttribute('aria-pressed')).to.equal('false');
  });

  it('is "true" once pressed', async () => {
    const el = (await fixture(html`<lr-chip toggleable selected>Tag</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLElement;
    expect(button.getAttribute('aria-pressed')).to.equal('true');
  });
});

describe('retired lr-chip-select alias', () => {
  it('fires only lr-chip-toggle-request with the proposed detail', async () => {
    const el = (await fixture(html`<lr-chip toggleable value="v1">Tag</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    const order: string[] = [];
    const details: unknown[] = [];
    for (const name of ['lr-chip-toggle-request', 'lr-chip-select'] as const) {
      el.addEventListener(name, (event) => {
        order.push(name);
        details.push((event as CustomEvent).detail);
        expect(event.cancelable, name).to.be.true;
      });
    }
    button.click();
    expect(order).to.deep.equal(['lr-chip-toggle-request']);
    expect(details[0]).to.deep.equal({ value: 'v1', selected: true });
    expect(details).to.have.length(1);
    expect(el.selected).to.be.true;
  });

  it('ignores the retired listener while toggling twice', async () => {
    const el = (await fixture(html`<lr-chip toggleable value="v1">Tag</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    el.addEventListener('lr-chip-select', (event) => event.preventDefault());
    button.click();
    button.click();
    await el.updateComplete;
    expect(el.selected).to.be.false;
    expect(button.getAttribute('aria-pressed')).to.equal('false');
  });

  it('vetoes through the canonical event without a retired notification', async () => {
    const el = (await fixture(html`<lr-chip toggleable selected value="v1">Tag</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    el.addEventListener('lr-chip-toggle-request', (event) => event.preventDefault());
    let aliasDetail: unknown;
    el.addEventListener('lr-chip-select', (event) => {
      aliasDetail = (event as CustomEvent).detail;
    });
    button.click();
    expect(aliasDetail).to.equal(undefined);
    expect(el.selected).to.be.true;
  });
});
