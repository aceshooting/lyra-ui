import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-dialog.js';
import '../../lr-drawer.js';
import type { DialogCloseReason, LyraDialog } from '../../lr-dialog.js';
import type { LyraDrawer } from '../../lr-drawer.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

const MOTIONLESS = '--lr-duration-base: 0ms; --lr-duration-fast: 0ms; --show-duration: 0ms; --hide-duration: 0ms';

function panelName(dialog: LyraDialog): string {
  const panel = dialog.shadowRoot!.querySelector('[part~="panel"]')!;
  return panel.getAttribute('aria-label') ?? dialog.shadowRoot!.getElementById(panel.getAttribute('aria-labelledby') ?? '')?.textContent?.trim() ?? '';
}

it('safely removes the dialog label and restores later text', async () => {
  const dialog = await fixture<LyraDialog>(html`<lr-dialog open label="Original" style=${MOTIONLESS}></lr-dialog>`);
  try {
    dialog.removeAttribute('label');
    await dialog.updateComplete;
    expect(dialog.label).to.equal('');
    expect(panelName(dialog)).to.equal('');
    dialog.label = '';
    await dialog.updateComplete;
    expect(panelName(dialog)).to.equal('');
    dialog.label = 'Restored';
    await dialog.updateComplete;
    expect(panelName(dialog)).to.equal('Restored');
  } finally {
    await dialog.hide();
  }
});

for (const tag of ['lr-dialog', 'lr-drawer']) {
  it(`tracks sibling text referenced by the ${tag} heading`, async () => {
    const dialog = await fixture<LyraDialog>(`<${tag} label="Fallback" style="--lr-duration-base: 0ms">
      <h2 aria-labelledby="referenced-title"></h2><span id="referenced-title">Initial</span>
    </${tag}>`);
    try {
      await dialog.show();
      await waitUntil(() => panelName(dialog) === 'Initial');
      dialog.querySelector('span')!.textContent = 'Updated';
      await waitUntil(() => panelName(dialog) === 'Updated');
      dialog.querySelector('span')!.id = 'retired-title';
      await waitUntil(() => panelName(dialog) === 'Fallback');
      dialog.querySelector('span')!.id = 'referenced-title';
      await waitUntil(() => panelName(dialog) === 'Updated');
    } finally { await dialog.hide(); }
  });

  for (const native of [false, true]) {
    it(`forwards the ${tag} description to its ${native ? 'native' : 'ordinary'} dialog owner`, async () => {
      const predecessor = await fixture<HTMLDialogElement>(html`<dialog>Outer dialog</dialog>`);
      if (native) predecessor.showModal();
      const dialog = await fixture<LyraDialog>(`<${tag} label="Details" aria-describedby="dialog-description" style="--lr-duration-base: 0ms">
        <p id="dialog-description">Action consequences</p>
      </${tag}>`);
      try {
        await dialog.show();
        const owner = dialog.shadowRoot!.querySelector<HTMLElement>('[role="dialog"]')!;
        expect(owner.localName).to.equal(native ? 'dialog' : 'div');
        expect(owner.ariaDescribedByElements?.map(element => element.textContent)).to.deep.equal(['Action consequences']);
      } finally { await dialog.hide(); predecessor.close(); }
    });
  }

  for (const attribute of ['aria-label', 'aria-labelledby', 'aria-hidden', 'hidden', 'inert', 'style', 'class']) {
    it(`updates ${tag} naming when its direct heading ${attribute} changes`, async () => {
      const dialog = await fixture<LyraDialog>(`<${tag} label="Fallback" style="--lr-duration-base: 0ms">
        <style>.excluded-heading { display: none; }</style>
        <h2>Original heading</h2><span id="other-heading">Referenced heading</span>
      </${tag}>`);
      try {
        await dialog.show();
        await waitUntil(() => panelName(dialog) === 'Original heading', 'the direct heading provides the initial name');
        const heading = dialog.querySelector('h2')!;
        const value = attribute === 'aria-label' ? 'Authored heading' : attribute === 'aria-labelledby' ? 'other-heading'
          : attribute === 'style' ? 'display: none' : attribute === 'class' ? 'excluded-heading' : 'true';
        heading.setAttribute(attribute, value);
        const expected = attribute === 'aria-label' ? 'Authored heading' : attribute === 'aria-labelledby' ? 'Referenced heading' : 'Fallback';
        await waitUntil(() => panelName(dialog) === expected, 'the heading attribute changes the open panel name');
        heading.removeAttribute(attribute);
        await waitUntil(() => panelName(dialog) === 'Original heading', 'removing the heading attribute restores the name');
        expect(dialog.open).to.be.true;
      } finally {
        await dialog.close('api');
      }
    });
  }
}

for (const tag of ['lr-dialog', 'lr-drawer']) {
  it(`keeps nested and slot-empty headings outside ${tag} direct discovery`, async () => {
    const dialog = await fixture<LyraDialog>(`<${tag} label="Fallback" style="--lr-duration-base: 0ms">
      <h2 slot="">Unmanaged</h2><div><h2>Nested</h2></div>
    </${tag}>`);
    try {
      await dialog.show();
      for (const heading of dialog.querySelectorAll('h2')) heading.setAttribute('aria-label', 'Still unmanaged');
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await dialog.updateComplete;
      expect(panelName(dialog)).to.equal('Fallback');
      dialog.setAttribute('aria-label', 'Host authority');
      await dialog.updateComplete;
      expect(panelName(dialog)).to.equal('Host authority');
    } finally {
      await dialog.close('api');
    }
  });
}

it('keeps the with-label title in a hydrating first render and while its label content stays', async () => {
  const container = await fixture<HTMLDivElement & { setHTMLUnsafe(value: string): void }>(html`<div></div>`);
  container.setHTMLUnsafe('<lr-dialog with-label><template shadowrootmode="open"></template><span slot="label">Title</span>Body</lr-dialog>');
  const dialog = container.firstElementChild as LyraDialog;
  await dialog.updateComplete;
  const hydrating = dialog.shadowRoot!.querySelector('[part~="heading"]') !== null;
  await waitUntil(() => dialog.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="label"]')?.assignedNodes().length === 1,
    'the browser-resolved title keeps the label slot');
  expect(hydrating, 'the hydrating render reproduces the server title').to.equal(true);
});

it('ignores a whitespace-only host or heading aria-label when naming the panel', async () => {
  const host = await fixture<LyraDialog>(html`<lr-dialog label="Visible title" aria-label="   " style=${MOTIONLESS}>Body</lr-dialog>`);
  const heading = await fixture<LyraDialog>(`<lr-dialog style="${MOTIONLESS}"><h2 aria-label=" ">Heading text</h2>Body</lr-dialog>`);
  try {
    await heading.show();
    await waitUntil(() => panelName(heading) === 'Heading text', 'a blank heading aria-label falls through to its text');
    await heading.hide();
    await host.show();
    const panel = host.shadowRoot!.querySelector('[part~="panel"]')!;
    expect([panel.hasAttribute('aria-label'), panelName(host)]).to.deep.equal([false, 'Visible title']);
  } finally {
    await host.hide();
    await heading.hide();
  }
});

class DialogForwarder extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = '<lr-dialog style="' + MOTIONLESS + '">' +
      '<slot name="title" slot="label"></slot><slot name="tools" slot="header-actions"></slot>' +
      '<slot name="actions" slot="footer"><button id="fallback-action">Done</button></slot>Body</lr-dialog>';
  }
}
customElements.define('dialog-slot-forwarder', DialogForwarder);

it('renders forwarded title, actions and footer only for content the wrapper actually forwards', async () => {
  const wrapper = await fixture<DialogForwarder>(html`<dialog-slot-forwarder></dialog-slot-forwarder>`);
  const dialog = wrapper.shadowRoot!.querySelector<LyraDialog>('lr-dialog')!;
  const part = (name: string): HTMLElement | null => dialog.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`);
  try {
    await dialog.show();
    const empty = [part('heading') !== null, part('header-actions') !== null, part('footer')!.hidden];
    const title = document.createElement('span');
    title.slot = 'title';
    title.textContent = 'Forwarded title';
    const tool = document.createElement('button');
    tool.slot = 'tools';
    tool.textContent = 'Tool';
    wrapper.append(title, tool);
    await waitUntil(() => part('heading') !== null && part('header-actions') !== null, 'forwarded content renders its rows');
    expect(empty, 'empty forwarding slots render no title or actions; a forwarded fallback keeps the footer').to.deep.equal([false, false, false]);
  } finally {
    await dialog.hide();
  }
});

it('announces drawer removal once with non-cancelable unmount events and releases its overlay until reopened', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const drawer = document.createElement('lr-drawer') as LyraDrawer;
  drawer.label = 'Unmount';
  drawer.open = true;
  host.append(drawer);
  await drawer.updateComplete;
  let hides = 0;
  let closes = 0;
  const onHide = (event: Event): void => { hides++; event.preventDefault(); };
  const onClose = (): void => { closes++; };
  drawer.addEventListener('lr-hide', onHide);
  drawer.addEventListener('lr-close', onClose);
  drawer.remove();
  host.append(drawer);
  drawer.remove();
  await Promise.resolve();
  await Promise.resolve();
  const released = (drawer as unknown as { overlay?: unknown }).overlay === undefined;
  const closedAfterRemoval = Object.is(drawer.open, false);
  host.append(drawer);
  await drawer.show();
  const reactivated = (drawer as unknown as { overlay?: { isActive(): boolean } }).overlay?.isActive() === true;
  drawer.removeEventListener('lr-hide', onHide);
  drawer.removeEventListener('lr-close', onClose);
  await drawer.close('api');
  expect([hides, closes, released, closedAfterRemoval, reactivated]).to.deep.equal([1, 1, true, true, true]);
});

it('gives the body a tab stop only on an axis it can actually scroll', async () => {
  const tall = Array.from({ length: 80 }, (_, index) => `Line ${index + 1}`).join('<br>');
  const el = await fixture<LyraDialog>(`<lr-dialog label="Long" style="${MOTIONLESS}; --lr-dialog-max-height: 200px">${tall}</lr-dialog>`);
  try {
    await el.show();
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => body.tabIndex === 0, 'an overflowing scrollable body joins the Tab order');
    el.style.setProperty('--lr-dialog-body-overflow', 'hidden');
    // A style change alone resizes nothing; the next slot change re-measures the body.
    el.append(document.createTextNode(' '));
    await waitUntil(() => body.tabIndex === -1, 'a body that hands scrolling to its content keeps no stop');
  } finally {
    await el.hide();
  }
});

it('clears a per-call focus-return target with show({ returnFocusTo: null }) while open', async () => {
  const root = await fixture<HTMLElement>(`<div>
    <button id="opener">Opener</button><button id="target">Target</button>
    <lr-dialog label="Edit" style="${MOTIONLESS}"><button>Inside</button></lr-dialog>
  </div>`);
  const dialog = root.querySelector<LyraDialog>('lr-dialog')!;
  await focusByKeyboard(root.querySelector<HTMLButtonElement>('#opener')!, root);
  await dialog.show({ returnFocusTo: root.querySelector<HTMLButtonElement>('#target')! });
  await dialog.show({ returnFocusTo: null });
  await dialog.hide();
  await waitUntil(() => document.activeElement?.id === 'opener', 'focus returns to the opener, not the cleared target');
});

it('returns focus to what held it when an open contained drawer is promoted to modal', async () => {
  const root = await fixture<HTMLElement>(`<div>
    <button id="first">First</button><button id="second">Second</button>
    <div style="position: relative; block-size: 200px">
      <lr-drawer contained label="Panel" style="${MOTIONLESS}"><button>Inside</button></lr-drawer>
    </div>
  </div>`);
  const drawer = root.querySelector<LyraDrawer>('lr-drawer')!;
  drawer.returnFocusTo = () => null;
  await focusByKeyboard(root.querySelector<HTMLButtonElement>('#first')!, root);
  await drawer.show();
  await focusByKeyboard(root.querySelector<HTMLButtonElement>('#second')!, root);
  drawer.contained = false;
  await drawer.updateComplete;
  await drawer.hide();
  await waitUntil(() => document.activeElement?.id === 'second', 'focus returns to the element focused at promotion');
});

it('releases its overlay handle before settling close when an open dialog is removed', async () => {
  const root = await fixture<HTMLElement>(`<div>
    <button id="opener">Open</button>
    <lr-dialog label="Detached" style="${MOTIONLESS}"><button>Inside</button></lr-dialog>
  </div>`);
  const opener = root.querySelector<HTMLButtonElement>('#opener')!;
  const dialog = root.querySelector<LyraDialog>('lr-dialog')!;
  await focusByKeyboard(opener, root);
  await dialog.show();
  const internal = dialog as unknown as { overlay?: unknown; pendingScrollLockRelease?: unknown };
  const reasons: DialogCloseReason[] = [];
  let overlayClearedAtClose = false;
  dialog.addEventListener('lr-close', (event) => {
    reasons.push(event.detail.reason);
    overlayClearedAtClose = internal.overlay === undefined;
  });
  dialog.remove();
  await Promise.resolve();
  await Promise.resolve();
  await dialog.updateComplete;
  expect(dialog.open).to.equal(false);
  expect(reasons).to.deep.equal(['unmount']);
  expect(overlayClearedAtClose, 'overlay is deactivated before lr-close fires').to.equal(true);
  expect(internal.overlay === undefined).to.equal(true);
  expect(internal.pendingScrollLockRelease === undefined).to.equal(true);
  expect(document.activeElement === opener).to.equal(true);
});

it('rebinds declarative actions and fullscreen-narrow query across document adoption', async () => {
  const frame = await fixture<HTMLIFrameElement>(
    html`<iframe title="Narrow realm" style="width: 320px; height: 240px; border: 0"></iframe>`,
  );
  const frameDoc = frame.contentDocument!;
  const root = await fixture<HTMLDivElement>(html`<div>
    <button data-dialog="open adopted-dlg">Open in main</button>
    <lr-dialog id="adopted-dlg" fullscreen-narrow label="Adopted" style="${MOTIONLESS}">
      <button data-dialog="close">Close</button>
    </lr-dialog>
  </div>`);
  const mainOpen = root.querySelector<HTMLButtonElement>('button')!;
  const dialog = root.querySelector<LyraDialog>('lr-dialog')!;
  await dialog.updateComplete;

  // Exercise adoptedCallback directly while still connected to verify realm rebinding without
  // relying on disconnect/connect.
  let frameClickListeners = 0;
  const originalAdd = frameDoc.addEventListener;
  frameDoc.addEventListener = function add(
    this: Document,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ) {
    if (type === 'click') frameClickListeners += 1;
    if (listener) originalAdd.call(this, type, listener, options);
  };
  Object.defineProperty(dialog, 'ownerDocument', { value: frameDoc, configurable: true });
  try {
    dialog.adoptedCallback();
    expect(frameClickListeners).to.be.at.least(1);
    expect(dialog.hasAttribute('data-fullscreen')).to.equal(true);
    mainOpen.click();
    expect(dialog.open, 'released from the original document').to.equal(false);
  } finally {
    frameDoc.addEventListener = originalAdd;
    Reflect.deleteProperty(dialog, 'ownerDocument');
    dialog.adoptedCallback();
  }

  // End-to-end iframe adoption with declarative open and close-action dismissal.
  const frameOpen = frameDoc.createElement('button');
  frameOpen.setAttribute('data-dialog', 'open adopted-dlg');
  frameOpen.textContent = 'Open in frame';
  frameDoc.body.append(frameOpen, frameDoc.adoptNode(dialog));
  try {
    await dialog.updateComplete;
    expect(dialog.hasAttribute('data-fullscreen')).to.equal(true);
    const reasons: DialogCloseReason[] = [];
    dialog.addEventListener('lr-close', (event) => reasons.push(event.detail.reason));
    frameOpen.click();
    await waitUntil(() => dialog.open, 'declarative open works in the adopted document');
    const closeAction = dialog.querySelector<HTMLButtonElement>('[data-dialog="close"]')!;
    closeAction.click();
    await waitUntil(() => !dialog.open, 'declarative close works in the adopted document');
    const expected: DialogCloseReason = 'close-action';
    expect(reasons).to.deep.equal([expected]);
  } finally {
    dialog.remove();
  }
});

it('reads body overflow styles from ownerDocument.defaultView and tolerates a viewless document', async () => {
  const frame = await fixture<HTMLIFrameElement>(
    html`<iframe title="Scroll realm" style="width: 480px; height: 320px; border: 0"></iframe>`,
  );
  const frameDoc = frame.contentDocument!;
  const frameView = frameDoc.defaultView!;
  const tall = Array.from({ length: 80 }, (_, index) => `Line ${index + 1}`).join('<br>');
  const dialog = await fixture<LyraDialog>(
    `<lr-dialog label="Long" style="${MOTIONLESS}; --lr-dialog-max-height: 160px">${tall}</lr-dialog>`,
  );
  const originalAmbientGetComputedStyle = window.getComputedStyle;
  const originalFrameGetComputedStyle = frameView.getComputedStyle;
  let ambientBodyCalls = 0;
  let frameBodyCalls = 0;
  try {
    frameDoc.body.append(frameDoc.adoptNode(dialog));
    await dialog.show();
    const body = dialog.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => body.tabIndex === 0, 'the adopted overflowing body joins the Tab order');

    window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
      if (element === body) ambientBodyCalls += 1;
      return originalAmbientGetComputedStyle.call(window, element, pseudo);
    }) as typeof window.getComputedStyle;
    frameView.getComputedStyle = ((element: Element, pseudo?: string | null) => {
      if (element === body) frameBodyCalls += 1;
      return originalFrameGetComputedStyle.call(frameView, element, pseudo);
    }) as typeof frameView.getComputedStyle;

    dialog.adoptedCallback();
    expect(ambientBodyCalls, 'syncBodyTabIndex does not use ambient getComputedStyle').to.equal(0);
    expect(frameBodyCalls, 'syncBodyTabIndex uses ownerDocument.defaultView.getComputedStyle').to.be.at.least(1);

    const detachedDoc = document.implementation.createHTMLDocument('');
    Object.defineProperty(dialog, 'ownerDocument', { value: detachedDoc, configurable: true });
    try {
      expect(() => dialog.adoptedCallback()).not.to.throw();
      expect(body.tabIndex).to.equal(-1);
    } finally {
      Reflect.deleteProperty(dialog, 'ownerDocument');
      dialog.adoptedCallback();
    }
    await dialog.hide();
  } finally {
    window.getComputedStyle = originalAmbientGetComputedStyle;
    frameView.getComputedStyle = originalFrameGetComputedStyle;
    dialog.remove();
  }
});

it('renders no template indentation inside body or footer under an inherited preserving white-space', async () => {
  const dialog = await fixture<LyraDialog>(
    `<lr-dialog open label="Title" style="${MOTIONLESS}; white-space: pre-wrap">Body text<span slot="footer" style="display: contents">Footer text</span></lr-dialog>`,
  );
  try {
    await dialog.updateComplete;
    expect(
      renderedTemplateWhitespace(dialog.shadowRoot!, {
        allow: (text) => text.getRootNode() !== dialog.shadowRoot,
      }),
    ).to.deep.equal([]);
  } finally {
    await dialog.hide();
  }
});

it('clears body tabindex across closed heading mutations, reconnects, adoptions, and detached slotchanges, recovers removed explicit targets, guards duplicate overlays, and prefers scrollable body focus', async () => {
  // 1. headingObserver clears body.tabIndex when closed before updated() (L569).
  const scrollWrap = await fixture<HTMLDivElement>(html`<div>
    <lr-dialog label="Scroll" style="--lr-dialog-height: 120px; ${MOTIONLESS}">
      <p style="height: 400px">Long</p>
    </lr-dialog>
  </div>`);
  const scrollDialog = scrollWrap.querySelector<LyraDialog>('lr-dialog')!;
  await scrollDialog.show();
  const body = scrollDialog.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  await waitUntil(() => body.tabIndex === 0, 'overflowing body became focusable');
  let beforeUpdateTabIndex: number | undefined;
  scrollDialog.querySelector('p')!.setAttribute('role', 'note');
  queueMicrotask(() => { beforeUpdateTabIndex = body.tabIndex; });
  const closing1 = scrollDialog.close();
  await scrollDialog.updateComplete;
  await closing1;
  expect(beforeUpdateTabIndex).to.equal(-1);

  // 2. connectedCallback clears stale body.tabIndex synchronously on reconnect after close before updated() (L821).
  await scrollDialog.show();
  await waitUntil(() => body.tabIndex === 0, 'body focusable before reconnect');
  const closingReconnect = scrollDialog.close();
  scrollDialog.remove();
  scrollWrap.append(scrollDialog);
  expect(body.tabIndex).to.equal(-1);
  await closingReconnect;

  // 3. adoptedCallback clears body.tabIndex synchronously while closed before updated() (L937-939).
  await scrollDialog.show();
  await waitUntil(() => body.tabIndex === 0, 'body focusable before adopt');
  const closing2 = scrollDialog.close();
  scrollDialog.adoptedCallback();
  expect(body.tabIndex).to.equal(-1);
  await closing2;

  // 4. onDefaultSlotChange clears body.tabIndex synchronously while closed before updated() (L1029).
  await scrollDialog.show();
  await waitUntil(() => body.tabIndex === 0, 'body focusable before slotchange');
  const defaultSlot = scrollDialog.shadowRoot!.querySelector<HTMLSlotElement>('[part="body"] slot:not([name])')!;
  const closingSlot = scrollDialog.close();
  defaultSlot.dispatchEvent(new Event('slotchange'));
  expect(body.tabIndex).to.equal(-1);
  await closingSlot;

  // 5. deferPresentation aborts if dialog closes before updateComplete after reparent over native modal (L845).
  const reparentWrap = await fixture<HTMLDivElement>(html`<div>
    <div id="w1"><lr-dialog label="Moved" data-lr-motion="normal" style="--lr-dialog-panel-duration: 150ms; --lr-dialog-backdrop-duration: 150ms"><button type="button">Inside</button></lr-dialog></div>
    <div id="w2"></div>
    <dialog id="native-bg"><button type="button">BG</button></dialog>
  </div>`);
  const movedDialog = reparentWrap.querySelector<LyraDialog>('lr-dialog')!;
  const w2 = reparentWrap.querySelector<HTMLElement>('#w2')!;
  const nativeBg = reparentWrap.querySelector<HTMLDialogElement>('#native-bg')!;
  try {
    await movedDialog.show();
    nativeBg.showModal();
    w2.append(movedDialog);
    const closedReparent = movedDialog.close();
    await movedDialog.updateComplete;
    await Promise.resolve();
    expect(movedDialog.open).to.equal(false);
    expect(movedDialog.hasAttribute('data-native-modal-active')).to.equal(false);
    expect(movedDialog.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]')?.matches(':modal') ?? false).to.equal(false);
    await closedReparent;
  } finally {
    if (nativeBg.open) nativeBg.close();
    await movedDialog.close();
  }

  // 6. Non-modal drawer close recovers focus near a removed explicit returnFocusTo when opener is null (L715).
  const nonModalWrap = await fixture<HTMLDivElement>(html`<div>
    <button id="nm-neighbor" type="button">Neighbor</button>
    <button id="nm-target" type="button">Target</button>
    <lr-drawer contained label="Drawer" style=${MOTIONLESS}><button id="nm-inside" type="button">Inside</button></lr-drawer>
  </div>`);
  const nmNeighbor = nonModalWrap.querySelector<HTMLButtonElement>('#nm-neighbor')!;
  const nmTarget = nonModalWrap.querySelector<HTMLButtonElement>('#nm-target')!;
  const nmInside = nonModalWrap.querySelector<HTMLButtonElement>('#nm-inside')!;
  const nmDrawer = nonModalWrap.querySelector<LyraDrawer>('lr-drawer')!;
  nmTarget.focus();
  await nmDrawer.show();
  await nmDrawer.close();
  nmTarget.blur();
  await nmDrawer.show({ returnFocusTo: nmTarget });
  nmInside.focus();
  nmTarget.remove();
  await nmDrawer.close();
  expect(document.activeElement === nmNeighbor).to.equal(true);

  // 7. Modal dialog close recovers focus near a removed explicit returnFocusTo when opener is null (L1364).
  const modalWrap = await fixture<HTMLDivElement>(html`<div>
    <button id="m-neighbor" type="button">Neighbor</button>
    <button id="m-target" type="button">Target</button>
    <lr-dialog label="Modal" style=${MOTIONLESS}><button type="button">Inside</button></lr-dialog>
  </div>`);
  const mNeighbor = modalWrap.querySelector<HTMLButtonElement>('#m-neighbor')!;
  const mTarget = modalWrap.querySelector<HTMLButtonElement>('#m-target')!;
  const mDialog = modalWrap.querySelector<LyraDialog>('lr-dialog')!;
  mTarget.focus();
  await mDialog.show();
  await mDialog.close();
  mTarget.blur();
  await mDialog.show({ returnFocusTo: mTarget });
  mTarget.remove();
  await mDialog.close();
  expect(document.activeElement === mNeighbor).to.equal(true);
  mNeighbor.blur();
  await mDialog.show({ returnFocusTo: () => null });
  await mDialog.close();
  expect(mDialog.open).to.equal(false);

  // 8. activateOverlay() ignores duplicate activation so a lower drawer stays beneath an upper dialog (L1368).
  const stackWrap = await fixture<HTMLDivElement>(html`<div>
    <lr-drawer label="Lower" style=${MOTIONLESS}><button type="button">Drawer</button></lr-drawer>
    <lr-dialog label="Upper" style=${MOTIONLESS}><button type="button">Dialog</button></lr-dialog>
  </div>`);
  const dupDrawer = stackWrap.querySelector<LyraDrawer>('lr-drawer')!;
  const upperDialog = stackWrap.querySelector<LyraDialog>('lr-dialog')!;
  try {
    await dupDrawer.show();
    await upperDialog.show();
    dupDrawer.contained = true;
    dupDrawer.contained = false;
    await dupDrawer.updateComplete;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await upperDialog.updateComplete;
    await dupDrawer.updateComplete;
    expect(upperDialog.open).to.equal(false);
    expect(dupDrawer.open).to.equal(true);
  } finally {
    await upperDialog.close();
    await dupDrawer.close();
  }

  // 9. preferredInitialFocus selects overflowing [part="body"] when body.tabIndex >= 0 (L1384).
  const proseWrap = await fixture<HTMLDivElement>(html`<div>
    <button id="prose-outside" type="button">Outside</button>
    <lr-dialog label="Prose" style="--lr-dialog-height: 120px; ${MOTIONLESS}">
      <p style="height: 400px">Scrollable prose</p>
    </lr-dialog>
  </div>`);
  const proseOutside = proseWrap.querySelector<HTMLButtonElement>('#prose-outside')!;
  const proseDialog = proseWrap.querySelector<LyraDialog>('lr-dialog')!;
  try {
    await proseDialog.show();
    const proseBody = proseDialog.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => proseBody.tabIndex === 0, 'prose body focusable');
    const modal = (proseDialog as unknown as { modal: { activateExternal(): void; deactivateExternal(): void } }).modal;
    modal.activateExternal();
    proseOutside.focus();
    modal.deactivateExternal();
    await Promise.resolve();
    expect(proseDialog.shadowRoot!.activeElement === proseBody).to.equal(true);
  } finally {
    await proseDialog.close();
  }
});
