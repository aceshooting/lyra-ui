import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-popover.js';
import '../../lr-button.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { LyraPopover } from './popover.class.js';
import {
  __setAnchoredOverlayRuntimeLoaderForTesting,
  type AnchoredOverlayRuntime,
} from '../../../internal/anchored-overlay-runtime.js';

function positionedRuntime(onPlace?: () => void): AnchoredOverlayRuntime {
  return {
    place: (_anchor, popupElement, options = {}) => {
      onPlace?.();
      popupElement.style.position = options.strategy ?? 'fixed';
      queueMicrotask(() => options.onPlaced?.({ placement: options.placement ?? 'bottom-start' }));
      return () => undefined;
    },
  } as AnchoredOverlayRuntime;
}

function trigger(el: LyraPopover): HTMLButtonElement {
  return el.querySelector('[slot="trigger"]') as HTMLButtonElement;
}

function popup(el: LyraPopover): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
}

async function basic(): Promise<LyraPopover> {
  return fixture(html`
    <lr-popover style="--show-duration: 0ms; --hide-duration: 0ms">
      <button slot="trigger">Open</button>
      <p>Details</p>
    </lr-popover>
  `) as Promise<LyraPopover>;
}

it('preserves external focus chosen while explicit popup autofocus is waiting for placement', async () => {
  const el = await fixture<LyraPopover>(html`<lr-popover>
    <button slot="trigger">Open</button><button autofocus>Popup action</button>
  </lr-popover>`);
  const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
  const shown = el.show();
  outside.focus();
  await shown;
  await waitUntil(() => !popup(el).hasAttribute('data-hidden'), 'popup is placed');
  await el.updateComplete;
  expect(document.activeElement === outside).to.equal(true);
});

it('keeps a populated Lyra button popover accessible with one semantic trigger owner', async () => {
  const el = await fixture<LyraPopover>(html`
    <lr-popover style="--show-duration:0ms;--hide-duration:0ms">
      <lr-button slot="trigger">Open details</lr-button>
      <button>Detail action</button>
    </lr-popover>
  `);
  const wrapper = el.querySelector('lr-button')!;
  await wrapper.updateComplete;
  await expect(el).to.be.accessible();
  await el.show();
  await expect(el).to.be.accessible();
  const control = wrapper.shadowRoot!.querySelector('button')!;
  expect(control.getAttribute('aria-expanded')).to.equal('true');
  expect(control.getAttribute('aria-haspopup')).to.equal('dialog');
  expect(wrapper.hasAttribute('aria-expanded')).to.equal(false);
  expect(wrapper.hasAttribute('aria-haspopup')).to.equal(false);
  expect(wrapper.hasAttribute('aria-controls')).to.equal(false);
  await el.hide({ focusTrigger: false });
  expect(control.getAttribute('aria-expanded')).to.equal('false');
});

for (const tabIndex of [-1, 0]) {
  it(`owns the native control and restores focus for a roving Lyra trigger at tabindex ${tabIndex}`, async () => {
    const el = await fixture<LyraPopover>(html`
      <lr-popover style="--show-duration:0ms;--hide-duration:0ms">
        <lr-button slot="trigger" tabindex=${tabIndex}>Open details</lr-button>
        <button>Detail action</button>
      </lr-popover>
    `);
    const wrapper = el.querySelector('lr-button')!;
    await wrapper.updateComplete;
    const control = wrapper.shadowRoot!.querySelector('button')!;
    expect(control.getAttribute('aria-expanded')).to.equal('false');
    expect(control.getAttribute('aria-haspopup')).to.equal('dialog');
    expect(wrapper.hasAttribute('aria-expanded')).to.equal(false);
    await el.show();
    expect(control.getAttribute('aria-expanded')).to.equal('true');
    if (Reflect.has(control, 'ariaControlsElements')) {
      expect(control.ariaControlsElements?.includes(el)).to.equal(true);
    } else expect(control.getAttribute('aria-controls')).to.equal(el.id);
    await expect(el).to.be.accessible();
    await focusByKeyboard(el.querySelector('button')!);
    await el.hide();
    expect(wrapper.shadowRoot!.activeElement === control).to.equal(true);
    expect(control.getAttribute('aria-expanded')).to.equal('false');
  });
}

for (const markup of [
  '<span role="img" tabindex="0" aria-label="Details">Details</span>',
  '<h2 tabindex="0">Details</h2>',
  '<section role="region" tabindex="0" aria-label="Details">Details</section>',
  '<input type="text" aria-label="Details">',
]) {
  it(`does not add expansion state to an incompatible trigger: ${markup}`, async () => {
    const el = await fixture<LyraPopover>(`<lr-popover>${markup}<p>Details</p></lr-popover>`);
    const control = el.firstElementChild!;
    control.setAttribute('slot', 'trigger');
    await el.updateComplete;
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(control.hasAttribute('aria-expanded')).to.equal(false);
    expect(control.hasAttribute('aria-haspopup')).to.equal(false);
    await expect(el).to.be.accessible();
  });
}

it('moves semantic ownership when a Lyra button changes its native control', async () => {
  const el = await fixture<LyraPopover>(html`
    <lr-popover><lr-button slot="trigger">Open details</lr-button><p>Details</p></lr-popover>
  `);
  const wrapper = el.querySelector('lr-button')!;
  await wrapper.updateComplete;
  const original = wrapper.shadowRoot!.querySelector('button')!;
  wrapper.href = '#details';
  await wrapper.updateComplete;
  const link = wrapper.shadowRoot!.querySelector('a')!;
  await waitUntil(() => link.getAttribute('aria-expanded') === 'false');
  expect(original.hasAttribute('aria-expanded')).to.equal(false);
  expect(wrapper.hasAttribute('aria-expanded')).to.equal(false);
  expect(link.getAttribute('aria-haspopup')).to.equal('dialog');
  await expect(el).to.be.accessible();
  el.remove();
  expect(link.hasAttribute('aria-expanded')).to.equal(false);
  expect(link.hasAttribute('aria-haspopup')).to.equal(false);
  expect(link.getAttribute('aria-controls') ?? '').to.equal('');
  if ('ariaControlsElements' in link) expect(link.ariaControlsElements?.length ?? 0).to.equal(0);
});

it('updates eligibility when an input trigger changes between button and text', async () => {
  const el = await fixture<LyraPopover>(html`
    <lr-popover><input slot="trigger" type="button" value="Details" aria-controls="authored-target"><p>Details</p></lr-popover>
  `);
  const control = el.querySelector('input')!;
  expect(control.getAttribute('aria-expanded')).to.equal('false');
  control.type = 'text';
  await waitUntil(() => !control.hasAttribute('aria-expanded'));
  expect(control.hasAttribute('aria-haspopup')).to.equal(false);
  expect(control.getAttribute('aria-controls')).to.equal('authored-target');
  control.type = 'button';
  await waitUntil(() => control.getAttribute('aria-expanded') === 'false');
  expect(control.getAttribute('aria-haspopup')).to.equal('dialog');
});

it('restores authored semantic target baselines after replacement and disconnect', async () => {
  const el = await fixture<LyraPopover>(html`
    <lr-popover>
      <span slot="trigger"><button aria-expanded="true" aria-haspopup="menu">Open</button></span>
      <p>Details</p>
    </lr-popover>
  `);
  const wrapper = el.querySelector('span')!;
  const original = wrapper.querySelector('button')!;
  expect(original.getAttribute('aria-expanded')).to.equal('false');
  expect(wrapper.hasAttribute('aria-expanded')).to.equal(false);
  const replacement = document.createElement('button');
  replacement.textContent = 'Replacement';
  replacement.setAttribute('aria-haspopup', 'listbox');
  original.replaceWith(replacement);
  await waitUntil(() => replacement.getAttribute('aria-haspopup') === 'dialog');
  expect(original.getAttribute('aria-expanded')).to.equal('true');
  expect(original.getAttribute('aria-haspopup')).to.equal('menu');
  el.remove();
  expect(replacement.getAttribute('aria-haspopup')).to.equal('listbox');
  expect(replacement.hasAttribute('aria-expanded')).to.equal(false);
  expect(replacement.hasAttribute('aria-controls')).to.equal(false);
});

it('keeps authored semantic hosts as owners while generic unresolved triggers receive no state', async () => {
  const el = await fixture<LyraPopover>(html`
    <lr-popover><span slot="trigger" role="button" tabindex="0">Open</span><p>Details</p></lr-popover>
  `);
  const wrapper = el.querySelector('span')!;
  expect(wrapper.getAttribute('aria-expanded')).to.equal('false');
  expect(wrapper.getAttribute('aria-haspopup')).to.equal('dialog');
  await expect(el).to.be.accessible();
  wrapper.removeAttribute('role');
  await waitUntil(() => !wrapper.hasAttribute('aria-expanded'));
  expect(wrapper.hasAttribute('aria-haspopup')).to.equal(false);
  expect(wrapper.hasAttribute('aria-controls')).to.equal(false);
  wrapper.setAttribute('role', 'button');
  await waitUntil(() => wrapper.getAttribute('aria-expanded') === 'false');
});

it('waits for a late custom trigger upgrade before assigning widget state', async () => {
  const name = `test-popover-upgrade-${Date.now()}`;
  const el = await fixture<LyraPopover>(`<lr-popover><${name} slot="trigger"></${name}><p>Details</p></lr-popover>`);
  const wrapper = el.querySelector<HTMLElement>('[slot="trigger"]')!;
  expect(wrapper.hasAttribute('aria-expanded')).to.equal(false);
  customElements.define(name, class extends HTMLElement {
    constructor() {
      super();
      const button = document.createElement('button');
      button.textContent = 'Open';
      this.attachShadow({ mode: 'open' }).append(button);
    }
  });
  await waitUntil(() => wrapper.shadowRoot?.querySelector('button')?.getAttribute('aria-expanded') === 'false');
  expect(wrapper.hasAttribute('aria-expanded')).to.equal(false);
  await expect(el).to.be.accessible();
});

it('tracks a late external custom trigger upgrade and releases its semantic owner on disconnect', async () => {
  const name = `test-popover-external-upgrade-${Date.now()}`;
  const fixtureRoot = await fixture<HTMLElement>(`<div><${name} id="late-external-trigger"></${name}><lr-popover for="late-external-trigger"><p>Details</p></lr-popover></div>`);
  const el = fixtureRoot.querySelector<LyraPopover>('lr-popover')!;
  const wrapper = fixtureRoot.querySelector<HTMLElement>('[id="late-external-trigger"]')!;
  expect(wrapper.hasAttribute('aria-expanded')).to.equal(false);
  customElements.define(name, class extends HTMLElement {
    constructor() {
      super();
      const button = document.createElement('button');
      button.textContent = 'Open external details';
      button.setAttribute('aria-haspopup', 'listbox');
      this.attachShadow({ mode: 'open' }).append(button);
    }
  });
  await waitUntil(() => wrapper.shadowRoot?.querySelector('button')?.getAttribute('aria-haspopup') === 'dialog');
  const control = wrapper.shadowRoot!.querySelector('button')!;
  expect(control.getAttribute('aria-expanded')).to.equal('false');
  expect(wrapper.hasAttribute('aria-expanded')).to.equal(false);
  await expect(el).to.be.accessible();
  el.remove();
  expect(control.hasAttribute('aria-expanded')).to.equal(false);
  expect(control.getAttribute('aria-haspopup')).to.equal('listbox');
  expect(control.getAttribute('aria-controls') ?? '').to.equal('');
  if ('ariaControlsElements' in control) expect(control.ariaControlsElements?.length ?? 0).to.equal(0);
});

it('keeps disabled custom hosts free of widget state and restores control ownership when enabled', async () => {
  const el = await fixture<LyraPopover>(html`
    <lr-popover><lr-button slot="trigger" disabled>Open</lr-button><p>Details</p></lr-popover>
  `);
  const wrapper = el.querySelector('lr-button')!;
  await wrapper.updateComplete;
  expect(wrapper.hasAttribute('aria-expanded')).to.equal(false);
  await expect(el).to.be.accessible();
  wrapper.disabled = false;
  await wrapper.updateComplete;
  const control = wrapper.shadowRoot!.querySelector('button')!;
  await waitUntil(() => control.getAttribute('aria-expanded') === 'false');
  expect(wrapper.hasAttribute('aria-expanded')).to.equal(false);
  wrapper.disabled = true;
  await wrapper.updateComplete;
  await waitUntil(() => !control.hasAttribute('aria-expanded'));
  expect(wrapper.hasAttribute('aria-expanded')).to.equal(false);
});

it('keeps popover rendering and lifecycle available behind a throwing internals accessor', async () => {
  const prototype = LyraPopover.prototype as unknown as object;
  const original = Object.getOwnPropertyDescriptor(prototype, 'attachInternals');
  let accessorReads = 0;
  Object.defineProperty(prototype, 'attachInternals', {
    configurable: true,
    get(): never {
      accessorReads += 1;
      throw new Error('partial DOM attachInternals accessor');
    },
  });
  let el!: LyraPopover;
  try {
    el = new LyraPopover();
  } finally {
    if (original) Object.defineProperty(prototype, 'attachInternals', original);
    else delete (prototype as { attachInternals?: unknown }).attachInternals;
  }

  expect(accessorReads).to.equal(0);
  el.style.setProperty('--show-duration', '0ms');
  el.style.setProperty('--hide-duration', '0ms');
  const button = document.createElement('button');
  button.slot = 'trigger';
  button.textContent = 'Open';
  const content = document.createElement('p');
  content.textContent = 'Details';
  el.append(button, content);
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(popup(el).hasAttribute('data-hidden')).to.equal(true);

    await el.show();
    expect(el.open).to.equal(true);
    expect(el.hasAttribute('open')).to.equal(true);
    expect(popup(el).hasAttribute('data-hidden')).to.equal(false);
    const internals = (el as unknown as { popoverInternals: ElementInternals }).popoverInternals;
    expect(internals.states.has('open')).to.equal(true);

    await el.hide({ focusTrigger: false });
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    expect(internals.states.has('open')).to.equal(false);
  } finally {
    el.remove();
  }
});

// This file is the colocated `popover.class.ts` test once it exists (scripts/check-source-policy.mjs's
// `colocatedTestSource()` prefers an exact `popover.test.ts` over scanning the whole directory), so it
// carries the class's own keydown-wiring and this.localize() coverage directly rather than relying on
// overlay.test.ts's equivalent cases.

it('dispatches a trigger keydown without throwing; generic popovers stay click-only', async () => {
  const el = await basic();
  expect(() =>
    trigger(el).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
    ),
  ).not.to.throw();
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it('reaches a .strings override for the localized popup aria-label fallback', async () => {
  const el = await basic();
  expect(popup(el).getAttribute('aria-label')).to.equal('Popover');

  el.strings = { popover: 'Localized fallback' };
  await el.updateComplete;
  expect(popup(el).getAttribute('aria-label')).to.equal('Localized fallback');
});

// `disabled` mirrors `<lr-tooltip>`'s own property of the same name (and, until this change,
// `<lr-dropdown>`'s own redeclared getter/setter pair) -- see tooltip.test.ts's matching cases.

it('disabled blocks pointer-triggered opening', async () => {
  const el = await basic();
  el.disabled = true;
  await el.updateComplete;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it('disabled blocks programmatic show() and a direct open=true assignment', async () => {
  const el = await basic();
  el.disabled = true;
  await el.updateComplete;

  await el.show();
  expect(el.open).to.equal(false);

  el.open = true;
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it('rolls back a virtual anchor when opening is vetoed', async () => {
  const el = await basic();
  const returnFocusTo = document.createElement('button');
  const seam = el as unknown as {
    virtualAnchor?: unknown;
    callReturnFocusTo?: HTMLElement;
  };
  el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });

  el.showAt({ x: 12, y: 24, width: 8, height: 6 }, { returnFocusTo });
  await el.updateComplete;

  expect(el.open).to.equal(false);
  expect(seam.virtualAnchor === undefined).to.equal(true);
  expect(seam.callReturnFocusTo === undefined).to.equal(true);
});

it('closes an already-rendered open popover immediately when disabled is set afterward', async () => {
  const el = await basic();
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.equal(true);

  el.disabled = true;
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it('closes a popover that starts both open and disabled before its very first update runs', async () => {
  const el = (await fixture(html`
    <lr-popover open disabled style="--show-duration: 0ms; --hide-duration: 0ms">
      <button slot="trigger">Open</button>
      <p>Details</p>
    </lr-popover>
  `)) as LyraPopover;
  await el.updateComplete;
  expect(el.open).to.equal(false);
  expect(el.hasAttribute('open')).to.equal(false);
});

it('normalizes disabled plus open initial markup to closed in either attribute order', async () => {
  const cases = [
    html`<lr-popover disabled open style="--show-duration: 0ms; --hide-duration: 0ms">
      <button slot="trigger">Open</button>
      <p>Details</p>
    </lr-popover>`,
    html`<lr-popover open disabled style="--show-duration: 0ms; --hide-duration: 0ms">
      <button slot="trigger">Open</button>
      <p>Details</p>
    </lr-popover>`,
  ];
  for (const [index, template] of cases.entries()) {
    const el = (await fixture(template)) as LyraPopover;
    await el.updateComplete;
    expect(el.open, `case ${index}`).to.equal(false);
    expect(el.hasAttribute('open'), `case ${index}`).to.equal(false);
  }
});

it('reflects disabled as an attribute, defaulting to false', async () => {
  const el = await basic();
  expect(el.disabled).to.equal(false);
  expect(el.hasAttribute('disabled')).to.equal(false);

  el.disabled = true;
  await el.updateComplete;
  expect(el.hasAttribute('disabled')).to.equal(true);

  el.disabled = false;
  await el.updateComplete;
  expect(el.hasAttribute('disabled')).to.equal(false);
});

// Unset-regression (AGENTS.md/testing.md): a generic popover's positioning strategy was always
// unconditionally 'fixed' before `disabled` existed, driven entirely by `canOpen`. Adding
// `disabled` (which now gates `canOpen`) must not change that when left unset.
it('defaults disabled to false, leaving open and positioning behavior unchanged', async () => {
  const el = await basic();
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.equal(true);
  await waitUntil(() => !popup(el).hasAttribute('data-hidden'));
  expect(popup(el).style.position).to.equal('fixed');
});

it('keeps first-open content hidden and defers after-show until the cached runtime positions it', async () => {
  let resolveRuntime!: (runtime: AnchoredOverlayRuntime) => void;
  const pendingRuntime = new Promise<AnchoredOverlayRuntime>((resolve) => {
    resolveRuntime = resolve;
  });
  __setAnchoredOverlayRuntimeLoaderForTesting(() => pendingRuntime);
  try {
    const el = await basic();
    let afterShow = false;
    el.addEventListener('lr-after-show', () => {
      afterShow = true;
    });
    const shown = el.show();
    await el.updateComplete;

    expect(popup(el).hasAttribute('data-hidden')).to.equal(true);
    expect(afterShow).to.equal(false);
    resolveRuntime(positionedRuntime());
    await shown;

    expect(popup(el).hasAttribute('data-hidden')).to.equal(false);
    expect(afterShow).to.equal(true);
  } finally {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
});

it('invalidates a deferred positioning generation when disconnected before the runtime loads', async () => {
  let resolveRuntime!: (runtime: AnchoredOverlayRuntime) => void;
  const pendingRuntime = new Promise<AnchoredOverlayRuntime>((resolve) => {
    resolveRuntime = resolve;
  });
  let placeCalls = 0;
  __setAnchoredOverlayRuntimeLoaderForTesting(() => pendingRuntime);
  try {
    const el = await basic();
    void el.show();
    await el.updateComplete;
    el.remove();
    resolveRuntime(positionedRuntime(() => placeCalls++));
    await Promise.resolve();
    await Promise.resolve();

    expect(placeCalls).to.equal(0);
  } finally {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
});

it('fails closed when the positioning runtime rejects', async () => {
  __setAnchoredOverlayRuntimeLoaderForTesting(() =>
    Promise.reject(new Error('positioning unavailable')),
  );
  try {
    const el = await basic();
    let afterShow = 0;
    el.addEventListener('lr-after-show', () => afterShow++);

    await el.show();
    await el.updateComplete;

    expect(el.open).to.equal(false);
    expect(afterShow).to.equal(0);
    expect(popup(el).hasAttribute('data-hidden')).to.equal(true);
  } finally {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  }
});

it('positions only the current owner document after adoption while the runtime is loading', async () => {
  let resolveRuntime!: (runtime: AnchoredOverlayRuntime) => void;
  const pendingRuntime = new Promise<AnchoredOverlayRuntime>((resolve) => {
    resolveRuntime = resolve;
  });
  const placedDocuments: Document[] = [];
  __setAnchoredOverlayRuntimeLoaderForTesting(() => pendingRuntime);
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const frameDocument = frame.contentDocument;
    if (!frameDocument) throw new Error('The iframe document was unavailable.');
    const el = await basic();
    void el.show();
    await el.updateComplete;
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;

    resolveRuntime({
      place: (_anchor, popupElement, options = {}) => {
        placedDocuments.push(popupElement.ownerDocument);
        queueMicrotask(() => options.onPlaced?.({ placement: options.placement ?? 'bottom-start' }));
        return () => undefined;
      },
    } as AnchoredOverlayRuntime);
    await waitUntil(() => placedDocuments.length === 1 && !popup(el).hasAttribute('data-hidden'));

    expect(placedDocuments).to.deep.equal([frameDocument]);
  } finally {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
    frame.remove();
  }
});


it('does not bind a trigger after removal before its first update', async () => {
  const parent = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-popover') as LyraPopover;
  el.innerHTML = '<button slot="trigger">Open</button><p>Content</p>';
  parent.append(el);
  el.remove();
  await el.updateComplete;
  await Promise.resolve();
  expect((el as any).triggerElement === undefined, 'detached initial collection must not bind trigger interactions').to.equal(true);
  parent.append(el);
  await el.updateComplete;
  await waitUntil(() => (el as any).triggerElement === el.querySelector('button'));
  el.querySelector('button')!.click();
  await waitUntil(() => el.open);
});

for (const timing of ['synchronous', 'deferred'] as const) {
  it(`keeps an open popover open and Escape-dismissable across a ${timing} reparent, without a second lr-show`, async () => {
    const root = await fixture<HTMLDivElement>(html`<div><section id="from"><lr-popover>
      <button slot="trigger">Open</button><button id="inside">Inside</button>
    </lr-popover></section><section id="to"></section></div>`);
    const el = root.querySelector<LyraPopover>('lr-popover')!;
    const events: string[] = [];
    for (const name of ['lr-show', 'lr-hide']) el.addEventListener(name, () => events.push(name));
    await el.show();
    if (timing === 'deferred') {
      el.remove();
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    root.querySelector('#to')!.append(el);
    await el.updateComplete;
    expect(el.open).to.equal(true);
    await waitUntil(() => el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!.checkVisibility(), 'the popup is shown again');
    await focusByKeyboard(el.querySelector<HTMLElement>('#inside')!);
    el.querySelector<HTMLElement>('#inside')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    await waitUntil(() => !el.open, 'Escape closes the reparented popover');
    expect(events).to.deep.equal(['lr-show', 'lr-hide']);
  });
}
