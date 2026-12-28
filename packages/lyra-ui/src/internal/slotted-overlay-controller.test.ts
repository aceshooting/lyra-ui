import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { html as litHtml } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from './lyra-element.js';
import { defineElement, tag } from './prefix.js';
import { SlottedOverlayController } from './slotted-overlay-controller.js';
import '../components/lr-color-picker.js';
import '../components/lr-date-input.js';
import '../components/lr-select.js';
import '../components/lr-option.js';
import '../components/lr-dropdown.js';
import '../components/lr-dropdown-item.js';

class SlottedOverlayProbe extends LyraElement {
  @property({ type: Boolean }) renderSlot = true;

  readonly overlay = new SlottedOverlayController(this, () =>
    this.renderRoot.querySelector('slot:not([name])')
  );

  override render() {
    return this.renderSlot
      ? litHtml`<slot></slot><slot name="other"></slot>`
      : litHtml`<slot name="other"></slot>`;
  }
}
defineElement('slotted-overlay-probe', SlottedOverlayProbe);

interface OpenableSurface extends HTMLElement {
  show(): void | Promise<void>;
  hide(): void | Promise<void>;
}

for (const [name, markup] of [
  ['lr-color-picker', html`<lr-color-picker></lr-color-picker>`],
  ['lr-date-input', html`<lr-date-input></lr-date-input>`],
  ['lr-select', html`<lr-select><lr-option value="a">Alpha</lr-option></lr-select>`],
] as const) {
  it(`keeps its slot revealed while a slotted ${name} panel is open`, async () => {
    const host = await fixture<SlottedOverlayProbe>(
      html`<lr-slotted-overlay-probe>${markup}</lr-slotted-overlay-probe>`,
    );
    const surface = host.firstElementChild as OpenableSurface;
    await (surface as unknown as LyraElement).updateComplete;
    expect(host.overlay.open).to.equal(false);
    await surface.show();
    await waitUntil(() => host.overlay.open, `an open ${name} is tracked`);
    await surface.hide();
    await waitUntil(() => !host.overlay.open, `a closed ${name} is released`);
  });
}

it('drops a settled read queued by a previous mount', async () => {
  const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe></lr-slotted-overlay-probe>`);
  const overlay = document.createElement('lr-export-button');
  Object.defineProperty(overlay, 'open', { configurable: true, value: true });
  host.append(overlay);
  const parent = host.parentNode!;
  try {
    overlay.dispatchEvent(new Event('lr-show', { bubbles: true, composed: true }));
    document.body.append(overlay);
    host.remove();
    parent.append(host);
    await Promise.resolve();
    await host.updateComplete;
    expect(host.overlay.open).to.equal(false);
  } finally {
    overlay.remove();
  }
});

it('reconciles an already-open anchored overlay inside an open shadow root of a slotted child', async () => {
  const wrapper = document.createElement('div');
  const shadow = wrapper.attachShadow({ mode: 'open' });
  const inner = document.createElement('div');
  const overlay = document.createElement('lr-export-button');
  Object.defineProperty(overlay, 'open', { configurable: true, value: true });
  inner.append(overlay);
  shadow.append(inner);

  const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe></lr-slotted-overlay-probe>`);
  const parent = host.parentNode!;
  host.append(wrapper);
  // Disconnect and reconnect host so #reconcile() runs against the slotted shadow subtree.
  host.remove();
  parent.append(host);
  await host.updateComplete;
  expect(host.overlay.open).to.equal(true);
});

it('finds an open overlay beside a shadow-root form whose controls shadow its sibling members', async () => {
  const wrapper = document.createElement('div');
  const form = document.createElement('form');
  form.innerHTML = '<input name="previousElementSibling"><input name="previousElementSibling">';
  const overlay = openOverlayElement();
  wrapper.attachShadow({ mode: 'open' }).append(overlay, form);
  const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe></lr-slotted-overlay-probe>`);
  host.append(wrapper);
  await waitUntil(() => host.overlay.open, 'the overlay before the form is tracked');
  overlay.remove();
  await waitUntil(() => !host.overlay.open);
});

it('tracks newly slotted open overlays and releases moved or removed open overlays via slotchange', async () => {
  const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe></lr-slotted-overlay-probe>`);
  const overlay = document.createElement(tag('export-button'));
  Object.defineProperty(overlay, 'open', { configurable: true, value: true });
  try {
    // Appending an already-open overlay fires slotchange and reconciles it without a lifecycle event.
    host.append(overlay);
    await waitUntil(() => host.overlay.open, 'newly slotted open overlay is tracked via slotchange');

    // Moving the open overlay to another slot releases open state even though it stays connected and open.
    overlay.slot = 'other';
    await waitUntil(() => !host.overlay.open, 'open overlay moved to another slot is released');

    // Returning it to the tracked slot tracks it again.
    overlay.removeAttribute('slot');
    await waitUntil(() => host.overlay.open, 'open overlay returned to tracked slot is tracked again');

    // Moving the open overlay out to document.body releases open state immediately via slotchange.
    document.body.append(overlay);
    await waitUntil(() => !host.overlay.open, 'open overlay moved to document.body does not stick open');

    // Removing an open overlay from the DOM releases open state.
    host.append(overlay);
    await waitUntil(() => host.overlay.open);
    overlay.remove();
    await waitUntil(() => !host.overlay.open, 'removed open overlay does not stick open');
  } finally {
    overlay.remove();
  }
});

it('verifies composed slot membership in the lifecycle microtask and when the slot unmounts', async () => {
  const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe></lr-slotted-overlay-probe>`);
  const overlay = document.createElement(tag('export-button'));
  Object.defineProperty(overlay, 'open', { configurable: true, value: true });
  try {
    host.append(overlay);
    await waitUntil(() => host.overlay.open);
    // Unrendering the tracked slot unbinds it and clears open state on hostUpdated.
    host.renderSlot = false;
    await host.updateComplete;
    expect(host.overlay.open).to.equal(false);

    // Remounting the slot re-binds slotchange and reconciles the still-open slotted overlay.
    host.renderSlot = true;
    await host.updateComplete;
    expect(host.overlay.open).to.equal(true);

    // Same-tick move out of the slot between lr-show dispatch and the settled microtask must not stick open.
    overlay.remove();
    await waitUntil(() => !host.overlay.open);
    host.append(overlay);
    await waitUntil(() => host.overlay.open);
    overlay.slot = 'other';
    await waitUntil(() => !host.overlay.open);
    overlay.removeAttribute('slot');
    await waitUntil(() => host.overlay.open);
    overlay.remove();
    await waitUntil(() => !host.overlay.open);

    const moved = document.createElement(tag('export-button'));
    Object.defineProperty(moved, 'open', { configurable: true, value: true });
    host.append(moved);
    moved.dispatchEvent(new Event('lr-show', { bubbles: true, composed: true }));
    // Move before the microtask runs, WITHOUT disconnecting host.
    document.body.append(moved);
    await Promise.resolve();
    await host.updateComplete;
    expect(host.overlay.open, 'same-tick move to body must not stick open').to.equal(false);
    moved.remove();
  } finally {
    overlay.remove();
  }
});

for (const name of ['locale-picker', 'model-select', 'voice-picker'] as const) {
  it(`tracks ${name} overlays via lifecycle events and slot reconciliation`, async () => {
    const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe></lr-slotted-overlay-probe>`);
    const picker = document.createElement(tag(name));
    let isOpen = false;
    Object.defineProperty(picker, 'open', { configurable: true, get: () => isOpen });
    host.append(picker);
    await host.updateComplete;
    expect(host.overlay.open).to.equal(false);

    isOpen = true;
    picker.dispatchEvent(new Event('lr-show', { bubbles: true, composed: true }));
    await waitUntil(() => host.overlay.open, `${name} lr-show tracks open state`);

    isOpen = false;
    picker.dispatchEvent(new Event('lr-hide', { bubbles: true, composed: true }));
    await waitUntil(() => !host.overlay.open, `${name} lr-hide releases open state`);

    // Reconcile also recognizes already-open elements on slotchange.
    picker.remove();
    isOpen = true;
    host.append(picker);
    await waitUntil(() => host.overlay.open, `${name} is recognized during slot reconciliation`);
  });
}

for (const removeDirectChild of [true, false]) {
  const removed = removeDirectChild ? 'the slotted wrapper' : 'a wrapper nested inside the slotted wrapper';
  it(`releases an open nested lr-dropdown when ${removed} is removed`, async () => {
    const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe
      ><div><section><lr-dropdown
        ><button slot="trigger">Menu</button><lr-dropdown-item>One</lr-dropdown-item></lr-dropdown
      ></section></div></lr-slotted-overlay-probe>`);
    const wrapper = host.querySelector('div')!;
    const dropdown = host.querySelector('lr-dropdown') as unknown as OpenableSurface & LyraElement;
    await dropdown.updateComplete;
    await dropdown.show();
    await waitUntil(() => host.overlay.open, 'the open nested dropdown is tracked');
    try {
      (removeDirectChild ? wrapper : wrapper.querySelector('section')!).remove();
      await waitUntil(() => !host.overlay.open, `removing ${removed} releases open state`);
    } finally {
      await dropdown.hide();
    }
  });
}

it('keeps a tracked open overlay beyond the reconcile scan cap', async () => {
  const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe></lr-slotted-overlay-probe>`);
  const wrapper = document.createElement('div');
  for (let index = 0; index < 4_200; index++) wrapper.append(document.createElement('span'));
  const overlay = document.createElement(tag('export-button'));
  Object.defineProperty(overlay, 'open', { configurable: true, value: true });
  wrapper.append(overlay);
  host.append(wrapper);
  overlay.dispatchEvent(new Event('lr-show', { bubbles: true, composed: true }));
  await waitUntil(() => host.overlay.open, 'the lifecycle event tracks the overlay past the cap');
  // Another slotted node fires slotchange and reconciles; the bounded scan never reaches the overlay.
  host.append(document.createElement('p'));
  await new Promise((resolve) => setTimeout(resolve, 50));
  await host.updateComplete;
  expect(host.overlay.open, 'a still-assigned open overlay survives a capped reconcile').to.equal(true);
  overlay.remove();
  await waitUntil(() => !host.overlay.open);
});

function openOverlayElement(): HTMLElement {
  const overlay = document.createElement(tag('export-button'));
  Object.defineProperty(overlay, 'open', { configurable: true, value: true });
  return overlay;
}

it('does not bind its slot listener when a pending update flushes after disconnect', async () => {
  const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe></lr-slotted-overlay-probe>`);
  const parent = host.parentNode!;
  const slot = host.renderRoot.querySelector('slot:not([name])')!;
  const add = slot.addEventListener;
  const remove = slot.removeEventListener;
  let balance = 0;
  slot.addEventListener = function (this: Element, ...args: Parameters<typeof add>) {
    if (args[0] === 'slotchange') balance += 1;
    Reflect.apply(add, this, args);
  } as typeof add;
  slot.removeEventListener = function (this: Element, ...args: Parameters<typeof remove>) {
    if (args[0] === 'slotchange') balance -= 1;
    Reflect.apply(remove, this, args);
  } as typeof remove;
  host.requestUpdate();
  host.remove();
  expect(balance, 'disconnecting drops the listener bound by the fixture').to.equal(-1);
  await host.updateComplete;
  expect(balance, 'the detached update binds nothing').to.equal(-1);
  parent.append(host);
  await host.updateComplete;
  expect(balance, 'reconnecting binds it once').to.equal(0);
  const overlay = openOverlayElement();
  host.append(overlay);
  await waitUntil(() => host.overlay.open, 'the reconnected slot is observed');
  overlay.remove();
  await waitUntil(() => !host.overlay.open);
});

it('still notices a nested removal after its host leaves a frame that is then discarded', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe></lr-slotted-overlay-probe>`);
  const parent = host.parentNode!;
  const wrapper = document.createElement('div');
  const section = document.createElement('section');
  section.append(openOverlayElement());
  wrapper.append(section);
  host.append(wrapper);
  frame.contentDocument!.body.append(host);
  await waitUntil(() => host.overlay.open, 'tracked inside the frame');
  await host.updateComplete;
  parent.append(host);
  frame.remove();
  await host.updateComplete;
  await aTimeout(0);
  expect(host.overlay.open, 'still tracked in the main document').to.equal(true);
  section.remove();
  await waitUntil(() => !host.overlay.open, 'the nested removal releases open state');
});

it('keeps its observation across unrelated mutations while an overlay stays open', async () => {
  const host = await fixture<SlottedOverlayProbe>(html`<lr-slotted-overlay-probe></lr-slotted-overlay-probe>`);
  const wrapper = document.createElement('div');
  wrapper.append(openOverlayElement());
  host.append(wrapper);
  await waitUntil(() => host.overlay.open);
  await host.updateComplete;
  await aTimeout(0);
  // Re-observing an unchanged root has no visible result, so the calls are counted.
  const observe = MutationObserver.prototype.observe;
  let observed = 0;
  MutationObserver.prototype.observe = function (target, options) {
    if (target === document) observed += 1;
    observe.call(this, target, options);
  };
  try {
    for (let index = 0; index < 5; index += 1) {
      const noise = document.createElement('i');
      host.after(noise);
      await aTimeout(0);
      noise.remove();
      await aTimeout(0);
    }
  } finally {
    MutationObserver.prototype.observe = observe;
  }
  expect(observed).to.equal(0);
  expect(host.overlay.open).to.equal(true);
  wrapper.firstElementChild!.remove();
  await waitUntil(() => !host.overlay.open, 'the retained observation still reports a nested removal');
});
