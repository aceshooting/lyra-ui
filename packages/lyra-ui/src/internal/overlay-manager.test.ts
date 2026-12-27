import { expect, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusAfterPointer } from '../../test/wtr-focus.js';
import { resolveAccessibleTrigger } from './accessible-trigger.js';
import { deepActiveElementIn as deepActiveElement } from './active-element.js';
import {
  activateOverlay,
  authoredOverlayInert,
  suspendLyraModalsFor,
  type OverlayHandle,
} from './overlay-manager.js';
import { activateNonmodalOverlay } from './nonmodal-overlay-manager.js';
import { createOverlay, LateAutofocusProbe } from '../../test/overlay-manager-fixtures.js';

it('includes only owned auxiliary roots in modal inerting and deduplicated Tab order', async () => {
  const overlay = createOverlay(document, 'auxiliary');
  const auxiliary = document.createElement('div');
  auxiliary.innerHTML = '<button>Helper action</button><button disabled>Disabled</button><span inert><button>Inert</button></span>';
  const action = auxiliary.querySelector('button')!;
  const sibling = document.createElement('button');
  sibling.textContent = 'Unrelated pane';
  overlay.host.prepend(auxiliary, sibling);
  let roots = [auxiliary, auxiliary, overlay.panel];
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    modalRoot: () => overlay.panel,
    auxiliaryRoots: () => roots,
    onEscape: () => undefined,
  });
  try {
    expect(auxiliary.inert).to.equal(false);
    expect(sibling.inert).to.equal(true);
    handle.focusInitial();
    expect(deepActiveElement(document) === overlay.first).to.equal(true);
    await sendKeys({ press: 'Tab' });
    expect(deepActiveElement(document) === overlay.last).to.equal(true);
    await sendKeys({ press: 'Tab' });
    expect(deepActiveElement(document) === action).to.equal(true);
    handle.focusInitial();
    expect(deepActiveElement(document) === action, 'an owned helper keeps focus').to.equal(true);
    await sendKeys({ press: 'Tab' });
    expect(deepActiveElement(document) === overlay.first).to.equal(true);
    await sendKeys({ press: 'Shift+Tab' });
    expect(deepActiveElement(document) === action).to.equal(true);
    auxiliary.hidden = true;
    handle.focusInitial();
    expect(deepActiveElement(document) === overlay.first, 'hidden helper content is excluded').to.equal(true);
    roots = [overlay.panel];
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tab);
    expect(tab.defaultPrevented, 'a contained duplicate root preserves ordinary interior Tab').to.equal(false);
    roots = [auxiliary];
    auxiliary.hidden = false;
    overlay.first.remove();
    overlay.last.remove();
    handle.focusInitial();
    expect(deepActiveElement(document) === overlay.panel, 'auxiliary actions never replace primary initial focus').to.equal(true);
  } finally {
    handle.deactivate({ restoreFocus: false });
  }
  expect(sibling.inert).to.equal(false);
});

it('recognizes focus held by an auxiliary root when handing off to a nontrapping overlay', async () => {
  const bottom = createOverlay(document, 'auxiliary-bottom');
  const top = createOverlay(document, 'auxiliary-top');
  const auxiliary = document.createElement('button');
  auxiliary.textContent = 'Helper action';
  top.host.append(auxiliary);
  const bottomHandle = activateOverlay({
    host: bottom.host, panel: () => bottom.panel, modal: false, trapFocus: false,
    onEscape: () => undefined,
  });
  const topHandle = activateOverlay({
    host: top.host, panel: () => top.panel, modal: false, trapFocus: false,
    auxiliaryRoots: () => [auxiliary], onEscape: () => undefined,
  });
  try {
    await focusAfterPointer(auxiliary, top.host);
    topHandle.deactivate({ restoreFocus: false });
    expect(deepActiveElement(document) === bottom.first).to.equal(true);
  } finally {
    topHandle.deactivate({ restoreFocus: false });
    bottomHandle.deactivate({ restoreFocus: false });
  }
});

afterEach(() => {
  document.querySelectorAll('[data-overlay], [data-overlay-background]').forEach((el) => el.remove());
});

it('reads focus safely in a realm without a global document', async () => {
  const moduleUrl = new URL('./active-element.ts', import.meta.url).href;
  const source = `
    const hasDocument = typeof document !== 'undefined';
    import(${JSON.stringify(moduleUrl)}).then(({ deepActiveElementIn }) => {
      try {
        postMessage({ hasDocument, returnedNull: deepActiveElementIn(globalThis.document) === null });
      } catch (error) {
        postMessage({
          hasDocument,
          errorName: error instanceof Error ? error.name : typeof error,
        });
      }
    }).catch((error) => {
      postMessage({
        hasDocument,
        importError: error instanceof Error ? error.message : String(error),
      });
    });
  `;
  const workerUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  const worker = new Worker(workerUrl);
  try {
    const result = await new Promise<{
      hasDocument: boolean;
      returnedNull?: boolean;
      errorName?: string;
      importError?: string;
    }>((resolve, reject) => {
      worker.addEventListener('message', (event) => resolve(event.data), { once: true });
      worker.addEventListener('error', () => reject(new Error('The document-less focus probe failed to run')), {
        once: true,
      });
    });
    expect(result.hasDocument).to.be.false;
    expect(result.importError).to.equal(undefined);
    expect(result.errorName).to.equal(undefined);
    expect(result.returnedNull).to.be.true;
  } finally {
    worker.terminate();
    URL.revokeObjectURL(workerUrl);
  }
});

it('returns an inert handle when an overlay host has no owner document', () => {
  const host = { ownerDocument: undefined } as unknown as HTMLElement;
  let panelReads = 0;
  let dismissals = 0;

  const handle = activateOverlay({
    host,
    panel: () => {
      panelReads++;
      return null;
    },
    onEscape: () => dismissals++,
    onBackdrop: () => dismissals++,
  });

  handle.focusInitial();
  expect(handle.focusAutofocus()).to.be.false;
  handle.updateRestoreFocusTo(null);
  handle.suspend();
  handle.resume();
  expect(handle.isTopmost()).to.be.false;
  expect(handle.isActive()).to.be.false;
  expect(handle.dismissBackdrop()).to.be.false;
  handle.deactivate();
  expect(panelReads).to.equal(0);
  expect(dismissals).to.equal(0);
});

it('uses the lean nonmodal adapter when neither focus trapping nor modal resources are requested', () => {
  const background = document.createElement('button');
  background.dataset['overlayBackground'] = '';
  document.body.append(background);
  const overlay = createOverlay(document, 'lean-nonmodal');
  let escapes = 0;
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    modal: false,
    trapFocus: false,
    onEscape: () => escapes++,
  });

  try {
    expect(handle.isActive()).to.equal(true);
    expect(handle.isTopmost()).to.equal(true);
    expect(background.inert).to.equal(false);
    document.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      key: 'Escape',
    }));
    expect(escapes).to.equal(1);
  } finally {
    handle.deactivate({ restoreFocus: false });
    background.remove();
  }
});

it('routes Escape only to the topmost overlay across different overlay owners', () => {
  const bottom = createOverlay(document, 'dialog');
  const top = createOverlay(document, 'responsive-panel');
  const dismissed: string[] = [];
  const bottomHandle = activateOverlay({
    host: bottom.host,
    panel: () => bottom.panel,
    onEscape: () => dismissed.push('dialog'),
  });
  const topHandle = activateOverlay({
    host: top.host,
    panel: () => top.panel,
    onEscape: () => dismissed.push('responsive-panel'),
  });

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(dismissed).to.deep.equal(['responsive-panel']);

  topHandle.deactivate();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(dismissed).to.deep.equal(['responsive-panel', 'dialog']);
  bottomHandle.deactivate();
});

it('shares ordering, Escape, inerting, and focus return across modal and nonmodal adapters', () => {
  const background = document.createElement('button');
  background.dataset['overlayBackground'] = '';
  document.body.append(background);
  background.focus();
  const modal = createOverlay(document, 'mixed-modal');
  const popup = createOverlay(document, 'mixed-nonmodal');
  const dismissed: string[] = [];
  const modalHandle = activateOverlay({
    host: modal.host,
    panel: () => modal.panel,
    onEscape: () => dismissed.push('modal'),
  });
  const popupHandle = activateNonmodalOverlay({
    host: popup.host,
    panel: () => popup.panel,
    onEscape: () => dismissed.push('nonmodal'),
    restoreFocusTo: modal.first,
  });

  expect(background.inert).to.be.true;
  expect(modal.host.inert).to.be.false;
  expect(popup.host.inert).to.be.false;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(dismissed.join(',')).to.equal('nonmodal');

  popupHandle.deactivate();
  expect((deepActiveElement(document) as HTMLElement | null)?.textContent).to.equal('mixed-modal first');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(dismissed.join(',')).to.equal('nonmodal,modal');

  modalHandle.deactivate();
  expect(background.inert).to.be.false;
});

it('moves a suspended nonmodal entry between document stacks without disturbing a modal owner', () => {
  const modal = createOverlay(document, 'adoption-modal');
  const popup = createOverlay(document, 'adoption-nonmodal');
  const dismissed: string[] = [];
  const modalHandle = activateOverlay({
    host: modal.host,
    panel: () => modal.panel,
    onEscape: () => dismissed.push('modal'),
  });
  const popupHandle = activateNonmodalOverlay({
    host: popup.host,
    panel: () => popup.panel,
    onEscape: () => dismissed.push('nonmodal'),
  });
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;

  try {
    popupHandle.suspend();
    frameDocument.body.append(frameDocument.adoptNode(popup.host));
    popupHandle.resume();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    frameDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(dismissed.join(',')).to.equal('modal,nonmodal');
  } finally {
    popupHandle.deactivate({ restoreFocus: false });
    modalHandle.deactivate({ restoreFocus: false });
    frame.remove();
  }
});

it('scopes a third-party modal above the Lyra stack until its release handle is called', () => {
  const overlay = createOverlay(document, 'lyra-below-external');
  const external = document.createElement('section');
  external.dataset['overlayBackground'] = '';
  external.dataset['externalModal'] = '';
  document.body.append(external);
  const dismissed: string[] = [];
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => dismissed.push('lyra'),
  });

  expect(external.inert).to.be.true;
  const release = suspendLyraModalsFor(external);

  expect(external.inert).to.be.false;
  expect(overlay.host.inert).to.be.true;
  expect(handle.isTopmost()).to.be.false;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(dismissed).to.deep.equal([]);

  release();
  release();
  expect(overlay.host.inert).to.be.false;
  expect(external.inert).to.be.true;
  expect(handle.isTopmost()).to.be.true;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(dismissed).to.deep.equal(['lyra']);

  handle.deactivate({ restoreFocus: false });
  expect(external.inert).to.be.false;
  external.remove();
});

it('nests independent external-modal suspension handles without an unbalanced release', () => {
  const overlay = createOverlay(document, 'lyra-below-two-externals');
  const first = document.createElement('section');
  const second = document.createElement('section');
  first.dataset['overlayBackground'] = '';
  second.dataset['overlayBackground'] = '';
  document.body.append(first, second);
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });

  const releaseFirst = suspendLyraModalsFor(first);
  const releaseSecond = suspendLyraModalsFor(second);
  expect(first.inert).to.be.false;
  expect(second.inert).to.be.false;
  expect(overlay.host.inert).to.be.true;

  releaseFirst();
  expect(first.inert).to.be.true;
  expect(second.inert).to.be.false;
  expect(handle.isTopmost()).to.be.false;

  releaseSecond();
  expect(first.inert).to.be.true;
  expect(second.inert).to.be.true;
  expect(overlay.host.inert).to.be.false;
  expect(handle.isTopmost()).to.be.true;

  handle.deactivate({ restoreFocus: false });
  first.remove();
  second.remove();
});

it('preserves Lyra stack order and focus-return targets across an external modal', () => {
  const trigger = document.createElement('button');
  trigger.dataset['overlayBackground'] = '';
  document.body.append(trigger);
  trigger.focus();
  const bottom = createOverlay(document, 'bottom-before-external');
  const bottomHandle = activateOverlay({
    host: bottom.host,
    panel: () => bottom.panel,
    onEscape: () => undefined,
  });
  bottomHandle.focusInitial();
  bottom.last.focus();
  const top = createOverlay(document, 'top-before-external');
  const topHandle = activateOverlay({ host: top.host, panel: () => top.panel, onEscape: () => undefined });
  topHandle.focusInitial();

  const external = document.createElement('section');
  external.dataset['overlayBackground'] = '';
  document.body.append(external);
  const release = suspendLyraModalsFor(external);
  release();

  expect(topHandle.isTopmost()).to.be.true;
  topHandle.deactivate();
  expect(deepActiveElement(document) === bottom.last).to.equal(true);
  bottomHandle.deactivate();
  expect(deepActiveElement(document) === trigger).to.equal(true);
  external.remove();
});

it('automatically releases an external-modal suspension when its owner disconnects', async () => {
  const overlay = createOverlay(document, 'lyra-after-external-disconnect');
  const external = document.createElement('section');
  external.dataset['overlayBackground'] = '';
  document.body.append(external);
  const dismissed: string[] = [];
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => dismissed.push('lyra'),
  });
  const release = suspendLyraModalsFor(external);

  external.remove();
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  expect(handle.isTopmost()).to.be.true;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(dismissed).to.deep.equal(['lyra']);
  expect(() => release()).to.not.throw();

  handle.deactivate({ restoreFocus: false });
});

it('yields Tab without trapping focus while an external modal suspension is active', () => {
  const overlay = createOverlay(document, 'lyra-yields-tab');
  const external = document.createElement('section');
  external.dataset['overlayBackground'] = '';
  document.body.append(external);
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  handle.focusInitial();
  const before = (deepActiveElement(document) as HTMLElement | null)?.textContent;
  const release = suspendLyraModalsFor(external);

  const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(event);

  expect(event.defaultPrevented).to.be.false;
  expect((deepActiveElement(document) as HTMLElement | null)?.textContent).to.equal(before);
  release();
  handle.deactivate({ restoreFocus: false });
  external.remove();
});

it('automatically releases an external-modal suspension when its owner is adopted into another document', async () => {
  const overlay = createOverlay(document, 'lyra-after-external-adoption');
  const external = document.createElement('section');
  external.dataset['overlayBackground'] = '';
  document.body.append(external);
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  const release = suspendLyraModalsFor(external);
  const iframe = document.createElement('iframe');
  document.body.append(iframe);

  iframe.contentDocument!.body.append(external);
  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  expect(handle.isTopmost()).to.be.true;
  expect(overlay.host.inert).to.be.false;
  expect(() => release()).to.not.throw();

  handle.deactivate({ restoreFocus: false });
  iframe.remove();
});

it('keeps external-modal suspension document-scoped', () => {
  const main = createOverlay(document, 'main-document-overlay');
  const mainHandle = activateOverlay({ host: main.host, panel: () => main.panel, onEscape: () => undefined });

  const otherDocument = document.implementation.createHTMLDocument('other');
  const other = createOverlay(otherDocument, 'other-document-overlay');
  const external = otherDocument.createElement('section');
  otherDocument.body.append(external);
  const otherHandle = activateOverlay({ host: other.host, panel: () => other.panel, onEscape: () => undefined });
  const release = suspendLyraModalsFor(external);

  expect(mainHandle.isTopmost()).to.be.true;
  expect(main.host.inert).to.be.false;
  expect(otherHandle.isTopmost()).to.be.false;
  expect(other.host.inert).to.be.true;

  release();
  expect(otherHandle.isTopmost()).to.be.true;
  otherHandle.deactivate({ restoreFocus: false });
  mainHandle.deactivate({ restoreFocus: false });
});

it('keeps an external modal path in a shadow root interactive while inerting its sibling', () => {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  const background = document.createElement('aside');
  const external = document.createElement('section');
  shadow.append(background, external);
  document.body.append(host);
  const release = suspendLyraModalsFor(external);

  try {
    expect(external.inert).to.equal(false);
    expect(background.inert).to.equal(true);
  } finally {
    release();
    expect(background.inert).to.equal(false);
    host.remove();
  }
});

it('does not suspend Lyra overlays for a disconnected external modal root', () => {
  const overlay = createOverlay(document, 'disconnected-external-modal');
  let dismissals = 0;
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => dismissals++,
  });
  const release = suspendLyraModalsFor(document.createElement('section'));

  try {
    expect(handle.isTopmost()).to.equal(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(dismissals).to.equal(1);
  } finally {
    release();
    handle.deactivate({ restoreFocus: false });
  }
});

it('updates a return target without changing stack order or moving focus', () => {
  const initialReturn = document.createElement('button');
  initialReturn.dataset['overlayBackground'] = '';
  initialReturn.dataset['returnTarget'] = 'initial';
  const nextReturn = document.createElement('button');
  nextReturn.dataset['overlayBackground'] = '';
  nextReturn.dataset['returnTarget'] = 'next';
  document.body.append(initialReturn, nextReturn);
  initialReturn.focus();

  const bottom = createOverlay(document, 'bottom-update');
  const top = createOverlay(document, 'top-update');
  const dismissed: string[] = [];
  const bottomHandle = activateOverlay({
    host: bottom.host,
    panel: () => bottom.panel,
    onEscape: () => dismissed.push('bottom'),
    restoreFocusTo: initialReturn,
  });
  const topHandle = activateOverlay({
    host: top.host,
    panel: () => top.panel,
    onEscape: () => dismissed.push('top'),
  });
  top.first.focus();

  bottomHandle.updateRestoreFocusTo(nextReturn);

  expect((deepActiveElement(document) as HTMLElement | null)?.textContent).to.equal('top-update first');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(dismissed).to.deep.equal(['top']);

  topHandle.deactivate({ restoreFocus: false });
  bottomHandle.deactivate();
  expect((document.activeElement as HTMLElement | null)?.dataset['returnTarget']).to.equal('next');
});

it('evaluates a live return target after modal inert cleanup reveals its real focus target', () => {
  const tagName = 'test-overlay-live-restore-trigger';
  if (!customElements.get(tagName)) {
    customElements.define(
      tagName,
      class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' }).innerHTML = '<button id="live-inner-trigger">Open</button>';
        }
      },
    );
  }
  const page = document.createElement('section');
  page.dataset['overlay'] = 'live-restore-page';
  const header = document.createElement('header');
  const original = document.createElement('button');
  original.id = 'original-live-trigger';
  header.append(original);
  const drawer = document.createElement('aside');
  drawer.tabIndex = -1;
  page.append(header, drawer);
  document.body.append(page);
  original.focus();
  const handle = activateOverlay({
    host: page,
    panel: () => drawer,
    modalRoot: () => drawer,
    onEscape: () => undefined,
  });
  const replacement = document.createElement(tagName);
  replacement.id = 'replacement-live-trigger';
  original.replaceWith(replacement);

  expect(header.inert).to.equal(true);
  expect(resolveAccessibleTrigger(replacement).id).to.equal('replacement-live-trigger');
  let resolverCalls = 0;
  let inertWhenResolved: boolean | undefined;
  handle.updateRestoreFocusTo(() => {
    resolverCalls++;
    inertWhenResolved = header.inert;
    return resolveAccessibleTrigger(replacement);
  });

  handle.deactivate();

  expect(resolverCalls).to.equal(1);
  expect(inertWhenResolved).to.equal(false);
  expect(header.inert).to.equal(false);
  expect((deepActiveElement(document) as HTMLElement | null)?.id).to.equal('live-inner-trigger');
});

it('fails closed for detached, throwing, fake, and foreign live return targets', () => {
  const bottom = createOverlay(document, 'invalid-live-return-bottom');
  const bottomHandle = activateOverlay({
    host: bottom.host,
    panel: () => bottom.panel,
    onEscape: () => undefined,
  });
  const detached = document.createElement('button');
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const foreign = iframe.contentDocument!.createElement('button');
  foreign.id = 'foreign-live-return';
  iframe.contentDocument!.body.append(foreign);
  const resolvers = [
    () => detached,
    () => {
      throw new Error('consumer restore resolver failed');
    },
    () => ({ nodeType: 1, localName: 'button' } as unknown as HTMLElement),
    () => foreign,
  ];

  try {
    for (let index = 0; index < resolvers.length; index++) {
      const top = createOverlay(document, `invalid-live-return-top-${index}`);
      const topHandle = activateOverlay({
        host: top.host,
        panel: () => top.panel,
        onEscape: () => undefined,
        restoreFocusTo: resolvers[index],
      });
      topHandle.focusInitial();

      expect(() => topHandle.deactivate()).to.not.throw();
      expect((deepActiveElement(document) as HTMLElement | null)?.textContent).to.equal(
        'invalid-live-return-bottom first',
      );
    }
    expect((iframe.contentDocument!.activeElement as HTMLElement | null)?.id).to.not.equal('foreign-live-return');
  } finally {
    bottomHandle.deactivate({ restoreFocus: false });
    iframe.remove();
  }
});

it('pulls an escaped focus position back inside and wraps both Tab boundaries', () => {
  const outside = document.createElement('button');
  outside.dataset['overlayBackground'] = '';
  document.body.append(outside);
  const overlay = createOverlay(document, 'dialog');
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
    modal: false,
  });

  outside.focus();
  const escapedForward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(escapedForward);
  expect(escapedForward.defaultPrevented).to.be.true;
  expect(deepActiveElement(document) === overlay.first).to.equal(true);

  overlay.last.focus();
  const forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(forward);
  expect(forward.defaultPrevented).to.be.true;
  expect(deepActiveElement(document) === overlay.first).to.equal(true);

  overlay.first.focus();
  const backward = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
  document.dispatchEvent(backward);
  expect(backward.defaultPrevented).to.be.true;
  expect(deepActiveElement(document) === overlay.last).to.equal(true);
  handle.deactivate({ restoreFocus: false });
});

it('continues Tab from an in-panel focus position the tab-stop collector excludes', async () => {
  const overlay = createOverlay(document, 'interior');
  const summary = document.createElement('div');
  summary.tabIndex = -1;
  summary.textContent = 'Fix two errors';
  const middle = document.createElement('input');
  middle.id = 'interior-middle';
  const trailer = document.createElement('h2');
  trailer.tabIndex = -1;
  trailer.textContent = 'Trailing heading';
  overlay.panel.insertBefore(summary, overlay.last);
  overlay.panel.insertBefore(middle, overlay.last);
  overlay.panel.append(trailer);
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  const active = () => {
    const element = deepActiveElement(document) as HTMLElement | null;
    return element?.id || element?.textContent || null;
  };
  try {
    summary.focus();
    await sendKeys({ press: 'Tab' });
    expect(active(), 'Tab continues after the focused error summary').to.equal('interior-middle');
    summary.focus();
    await sendKeys({ press: 'Shift+Tab' });
    expect(active(), 'Shift+Tab continues before it').to.equal('interior first');
    trailer.focus();
    await sendKeys({ press: 'Tab' });
    expect(active(), 'past the last stop, Tab wraps to the first').to.equal('interior first');
    trailer.focus();
    await sendKeys({ press: 'Shift+Tab' });
    expect(active(), 'Shift+Tab from the trailing heading reaches the last stop').to.equal('interior last');
  } finally {
    handle.deactivate({ restoreFocus: false });
  }
});

it('keeps an aria-disabled control at the panel edge in the trapped Tab order', async () => {
  const overlay = createOverlay(document, 'discoverable');
  const discoverable = document.createElement('button');
  discoverable.setAttribute('aria-disabled', 'true');
  discoverable.textContent = 'Discoverable';
  overlay.panel.append(discoverable);
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  const active = () => (deepActiveElement(document) as HTMLElement | null)?.textContent ?? null;
  try {
    overlay.last.focus();
    await sendKeys({ press: 'Tab' });
    expect(active(), 'native Tab reaches the discoverable disabled control').to.equal('Discoverable');
    await sendKeys({ press: 'Tab' });
    expect(active(), 'and wraps from it').to.equal('discoverable first');
    await sendKeys({ press: 'Shift+Tab' });
    expect(active(), 'Shift+Tab wraps back onto it').to.equal('Discoverable');
  } finally {
    handle.deactivate({ restoreFocus: false });
  }
});

it('keeps content skipped by content-visibility:auto in the trapped Tab order', async function () {
  if (!CSS.supports('content-visibility', 'auto')) this.skip();
  const overlay = createOverlay(document, 'deferred');
  const spacer = document.createElement('div');
  spacer.style.blockSize = '4000px';
  const deferred = document.createElement('div');
  deferred.style.contentVisibility = 'auto';
  deferred.style.containIntrinsicSize = 'auto 40px';
  const offscreen = document.createElement('button');
  offscreen.textContent = 'Below the fold';
  deferred.append(offscreen);
  overlay.panel.append(spacer, deferred);
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  try {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    overlay.last.focus();
    await sendKeys({ press: 'Tab' });
    expect((deepActiveElement(document) as HTMLElement | null)?.textContent).to.equal('Below the fold');
  } finally {
    handle.deactivate({ restoreFocus: false });
  }
});

it('keeps wrapping Tab in a trapping modal while a nontrapping popup is open above it', () => {
  const modal = createOverlay(document, 'trap-below');
  const popup = createOverlay(document, 'popup-above');
  const modalHandle = activateOverlay({ host: modal.host, panel: () => modal.panel, onEscape: () => undefined });
  let popupTabs = 0;
  const popupHandle = activateOverlay({
    host: popup.host,
    panel: () => popup.panel,
    modal: false,
    trapFocus: false,
    onTab: () => {
      popupTabs += 1;
    },
    onEscape: () => undefined,
  });
  const tab = (shiftKey = false): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    return event;
  };
  try {
    modal.last.focus();
    expect(tab().defaultPrevented, 'the modal still wraps forward').to.equal(true);
    expect((deepActiveElement(document) as HTMLElement | null)?.textContent).to.equal('trap-below first');
    expect(popupTabs, 'the popup still sees its own Tab lifecycle').to.equal(1);
    modal.first.focus();
    expect(tab(true).defaultPrevented, 'and backward').to.equal(true);
    expect((deepActiveElement(document) as HTMLElement | null)?.textContent).to.equal('trap-below last');

    popup.last.focus();
    expect(tab().defaultPrevented, 'focus inside the popup, outside the modal panel, is left alone').to.equal(false);
    expect((deepActiveElement(document) as HTMLElement | null)?.textContent).to.equal('popup-above last');
  } finally {
    popupHandle.deactivate({ restoreFocus: false });
    modalHandle.deactivate({ restoreFocus: false });
  }
});

it('captures and restores focus in stack order, including direct deactivation', () => {
  const trigger = document.createElement('button');
  trigger.dataset['overlayBackground'] = '';
  document.body.append(trigger);
  trigger.focus();

  const bottom = createOverlay(document, 'bottom');
  const bottomHandle = activateOverlay({ host: bottom.host, panel: () => bottom.panel, onEscape: () => undefined });
  bottomHandle.focusInitial();
  expect(deepActiveElement(document) === bottom.first).to.equal(true);

  bottom.last.focus();
  const top = createOverlay(document, 'top');
  const topHandle = activateOverlay({ host: top.host, panel: () => top.panel, onEscape: () => undefined });
  topHandle.focusInitial();
  topHandle.deactivate();
  expect(deepActiveElement(document) === bottom.last).to.equal(true);

  bottomHandle.deactivate();
  expect(document.activeElement === trigger).to.equal(true);
});

it('preserves focus already inside a newly-modal panel and supports a preferred initial target', () => {
  const overlay = createOverlay(document, 'responsive-panel');
  overlay.last.focus();
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    preferredInitialFocus: () => overlay.first,
    onEscape: () => undefined,
  });

  handle.focusInitial();
  expect(deepActiveElement(document) === overlay.last).to.equal(true);

  const outside = document.createElement('button');
  document.body.append(outside);
  outside.inert = false;
  // Programmatic focus outside a modal is blocked by inert, so temporarily
  // suspend and resume to model an inline-to-modal transition from outside.
  handle.suspend();
  outside.focus();
  handle.resume();
  handle.focusInitial();
  expect(deepActiveElement(document) === overlay.first).to.equal(true);

  handle.deactivate({ restoreFocus: false });
  outside.remove();
});

customElements.define('h3c-late-autofocus-probe', LateAutofocusProbe);

it('orders stacked bases, tolerates a malformed one and refuses autofocus without a panel', async () => {
  const high = createOverlay(document, 'high');
  const low = createOverlay(document, 'low');
  high.host.style.setProperty('--lr-overlay-stack-base', '2000');
  low.host.style.setProperty('--lr-overlay-stack-base', 'abc');
  let panel: HTMLElement | null = low.panel;
  const lower = activateOverlay({ host: high.host, panel: () => high.panel, onEscape: () => undefined });
  const upper = activateOverlay({ host: low.host, panel: () => panel, onEscape: () => undefined });
  try {
    await waitUntil(() => Number(low.host.style.getPropertyValue('--lr-overlay-stack-index')) > 2000);
    panel!.focus();
    await sendKeys({ press: 'Tab' });
    expect(deepActiveElement(document) === low.first).to.equal(true);
    panel = null;
    expect(upper.focusAutofocus()).to.equal(false);
    upper.deactivate({ restoreFocus: false });
    expect(upper.focusAutofocus()).to.equal(false);
  } finally {
    upper.deactivate({ restoreFocus: false });
    lower.deactivate({ restoreFocus: false });
    high.host.remove();
    low.host.remove();
  }
});

it('reuses its document-wide modal MutationObservers and ResizeObserver across rapid open/close toggles and releases them when idle', async () => {
  const overlay = createOverlay(document, 'churn-reuse');
  const NativeMutationObserver = window.MutationObserver;
  const NativeResizeObserver = window.ResizeObserver;
  let subtreeObserves = 0;
  let subtreeDisconnected = 0;
  let resizeConstructed = 0;
  class CountingMutationObserver extends NativeMutationObserver {
    private watchedSubtree = false;
    override observe(target: Node, options?: MutationObserverInit): void {
      if (options?.subtree) {
        this.watchedSubtree = true;
        subtreeObserves += 1;
      }
      super.observe(target, options);
    }
    override disconnect(): void {
      if (this.watchedSubtree) {
        this.watchedSubtree = false;
        subtreeDisconnected += 1;
      }
      super.disconnect();
    }
  }
  class CountingResizeObserver extends NativeResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      super(callback);
      resizeConstructed += 1;
    }
  }
  window.MutationObserver = CountingMutationObserver;
  window.ResizeObserver = CountingResizeObserver;
  try {
    let handle = activateOverlay({
      host: overlay.host,
      panel: () => overlay.panel,
      onEscape: () => undefined,
      suspendWhenUnrendered: true,
    });
    const initialSubtreeObserves = subtreeObserves;
    const initialResizes = resizeConstructed;
    for (let cycle = 0; cycle < 6; cycle += 1) {
      handle.deactivate({ restoreFocus: false });
      handle = activateOverlay({
        host: overlay.host,
        panel: () => overlay.panel,
        onEscape: () => undefined,
        suspendWhenUnrendered: true,
      });
    }
    expect(subtreeObserves, 'rapid modal churn attaches zero extra subtree MutationObservers').to.equal(initialSubtreeObserves);
    expect(resizeConstructed, 'rapid modal churn allocates zero extra ResizeObservers').to.equal(initialResizes);

    handle.deactivate({ restoreFocus: false });
    // wait-reason: wait for the idle macrotask timer to release the retained document observers
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(subtreeDisconnected).to.be.greaterThan(0);
  } finally {
    window.MutationObserver = NativeMutationObserver;
    window.ResizeObserver = NativeResizeObserver;
    overlay.host.remove();
  }
});

it('handles stacked modals, sibling inert bursts, unrelated open attributes, and host-ancestor moves cleanly', async () => {
  const container = document.createElement('div');
  const feed = document.createElement('div');
  const details = document.createElement('details');
  const sibling = document.createElement('button');
  sibling.textContent = 'Background';
  const movedWrapper = document.createElement('div');
  container.append(feed, details, sibling, movedWrapper);
  document.body.append(container);

  const overlays = Array.from({ length: 10 }, (_, index) => {
    const host = document.createElement('div');
    const panel = document.createElement('div');
    panel.tabIndex = -1;
    const btn = document.createElement('button');
    btn.textContent = `Modal ${index}`;
    panel.append(btn);
    host.append(panel);
    (index === 9 ? movedWrapper : container).append(host);
    return { host, panel, btn };
  });
  const handles: OverlayHandle[] = [];
  try {
    for (const overlay of overlays) {
      handles.push(activateOverlay({
        host: overlay.host,
        panel: () => overlay.panel,
        onEscape: () => undefined,
      }));
    }
    expect(sibling.inert).to.equal(true);
    expect(overlays[9]!.host.inert).to.equal(false);

    // Author flips `inert` repeatedly in a single burst; final authored baseline must be preserved.
    sibling.inert = false;
    sibling.inert = true;
    sibling.inert = false;
    sibling.inert = true;
    await Promise.resolve();
    expect(sibling.inert).to.equal(true);

    // Toggling `open` on a non-dialog element and streaming childList churn inside an unrelated
    // subtree must not break background inerting.
    details.open = true;
    details.open = false;
    for (let i = 0; i < 60; i += 1) {
      const span = document.createElement('span');
      span.textContent = String(i);
      feed.append(span);
    }
    await Promise.resolve();
    expect(sibling.inert).to.equal(true);
    expect(overlays[9]!.host.inert).to.equal(false);

    // Reparenting the topmost modal's wrapper still re-computes allowed paths.
    const nextParent = document.createElement('div');
    const newcomer = document.createElement('button');
    newcomer.textContent = 'Newcomer';
    nextParent.append(newcomer, movedWrapper);
    document.body.append(nextParent);
    await Promise.resolve();
    await Promise.resolve();
    expect(newcomer.inert, 'sibling beside reparented modal wrapper becomes inert').to.equal(true);
    expect(overlays[9]!.host.inert).to.equal(false);

    for (let index = handles.length - 1; index >= 0; index -= 1) {
      handles[index]!.deactivate({ restoreFocus: false });
    }
    // Authored `inert = true` from the burst above is restored on final modal close.
    expect(sibling.inert).to.equal(true);
    expect(newcomer.inert).to.equal(false);
    nextParent.remove();
  } finally {
    for (const handle of handles) handle.deactivate({ restoreFocus: false });
    container.remove();
  }
});

it('reports authoredOverlayInert accurately across active modals, synchronous mutations, and idle states', async () => {
  const outside = document.createElement('button');
  const preInert = document.createElement('button');
  preInert.inert = true;
  document.body.append(outside, preInert);
  const overlay = createOverlay(document, 'authored-inert');
  let handle: OverlayHandle | undefined;
  try {
    expect(authoredOverlayInert(outside)).to.equal(false);
    expect(authoredOverlayInert(preInert)).to.equal(true);

    handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
    expect(outside.inert).to.equal(true);
    expect(authoredOverlayInert(outside), 'manager-leased inertness does not alter authored state').to.equal(false);
    expect(authoredOverlayInert(preInert)).to.equal(true);
    expect(authoredOverlayInert(overlay.first), 'unmanaged inner control reads its own inert state').to.equal(false);

    // Synchronous author inert write + DOM child addition flushed via authoredOverlayInert,
    // then immediate deactivation before the queued microtask inert update fires.
    outside.inert = true;
    const extra = document.createElement('div');
    document.body.append(extra);
    expect(authoredOverlayInert(outside)).to.equal(true);
    // Double inert flip before synchronous deactivation exercises multi-record absorption on close.
    preInert.inert = false;
    preInert.inert = true;
    handle.deactivate({ restoreFocus: false });
    await Promise.resolve();
    expect(outside.inert).to.equal(true);
    expect(preInert.inert).to.equal(true);
    expect(authoredOverlayInert(outside)).to.equal(true);
    extra.remove();
  } finally {
    handle?.deactivate({ restoreFocus: false });
    outside.remove();
    preInert.remove();
    overlay.host.remove();
  }
});

it('coexists with native modal dialogs, dialog open toggles, nested nonmodal popups, and observer constructor swaps', async () => {
  const nativeDialog = document.createElement('dialog');
  nativeDialog.textContent = 'Native modal';
  const sibling = document.createElement('button');
  sibling.textContent = 'Page button';
  const lowerBox = document.createElement('div');
  const lowerWrapper = document.createElement('div');
  const externalModal = document.createElement('div');
  lowerBox.append(lowerWrapper);
  document.body.append(nativeDialog, sibling, lowerBox, externalModal);

  const lower = createOverlay(document, 'buried-lower');
  lowerWrapper.append(lower.host);
  const upper = createOverlay(document, 'upper-modal');
  const nestedPopup = createOverlay(document, 'nested-popup');
  upper.panel.append(nestedPopup.host);

  let lowerHandle: OverlayHandle | undefined;
  let upperHandle: OverlayHandle | undefined;
  let popupHandle: OverlayHandle | undefined;
  let releaseExternal: (() => void) | undefined;
  const NativeMutationObserver = window.MutationObserver;
  class ReplacementMutationObserver extends NativeMutationObserver {}
  try {
    // Native modal dialog stays un-inerted during external modal suspension, and unrelated subtree
    // childList churn with an empty Lyra stack is ignored.
    nativeDialog.showModal();
    releaseExternal = suspendLyraModalsFor(externalModal);
    const note = document.createElement('span');
    lowerWrapper.append(note);
    await Promise.resolve();
    expect(sibling.inert).to.equal(true);
    expect(nativeDialog.inert).to.equal(false);
    releaseExternal();
    releaseExternal = undefined;

    // Opening a Lyra modal while a native modal dialog is open preserves the native dialog path.
    lowerHandle = activateOverlay({
      host: lower.host,
      panel: () => lower.panel,
      onEscape: () => undefined,
      suspendWhenUnrendered: true,
    });
    expect(lowerHandle.focusAutofocus()).to.equal(false);
    upperHandle = activateOverlay({
      host: upper.host,
      panel: () => upper.panel,
      onEscape: () => undefined,
    });
    // Nonmodal popup nested inside an already-allowed modal root keeps siblings interactive.
    popupHandle = activateOverlay({
      host: nestedPopup.host,
      panel: () => nestedPopup.panel,
      modal: false,
      trapFocus: false,
      onEscape: () => undefined,
    });
    expect(upper.first.inert).to.equal(false);
    expect(nativeDialog.inert).to.equal(false);

    // Closing the native dialog emits a `<dialog>` open-attribute mutation while Lyra modals are active.
    nativeDialog.close();
    await Promise.resolve();

    // Removing an ancestor wrapper of a buried lower modal from a container outside allowedParents.
    lowerWrapper.remove();
    await Promise.resolve();

    popupHandle.deactivate({ restoreFocus: false });
    upperHandle.deactivate({ restoreFocus: false });
    lowerHandle.deactivate({ restoreFocus: false });

    // Reopening before the idle timer fires after window.MutationObserver changed replaces the retained observer.
    window.MutationObserver = ReplacementMutationObserver;
    upperHandle = activateOverlay({ host: upper.host, panel: () => upper.panel, onEscape: () => undefined });
    expect(sibling.inert).to.equal(true);
    upperHandle.deactivate({ restoreFocus: false });
  } finally {
    window.MutationObserver = NativeMutationObserver;
    popupHandle?.deactivate({ restoreFocus: false });
    upperHandle?.deactivate({ restoreFocus: false });
    lowerHandle?.deactivate({ restoreFocus: false });
    releaseExternal?.();
    if (nativeDialog.open) nativeDialog.close();
    nativeDialog.remove();
    sibling.remove();
    lowerBox.remove();
    lower.host.remove();
    upper.host.remove();
    nestedPopup.host.remove();
    externalModal.remove();
  }
});

it('handles a document missing documentElement on modal start and detached or fragment-held external suspensions', () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameDoc = frame.contentDocument!;
  const root = frameDoc.documentElement;
  const host = frameDoc.createElement('div');
  const panel = frameDoc.createElement('div');
  host.append(panel);
  let handle: OverlayHandle | undefined;
  let r1: (() => void) | undefined;
  let r2: (() => void) | undefined;
  let r3: (() => void) | undefined;
  try {
    root.remove();
    // Starting modal state without documentElement skips root observation cleanly.
    handle = activateOverlay({ host, panel: () => panel, onEscape: () => undefined });
    frameDoc.append(root);
    const ext1 = frameDoc.createElement('div');
    const ext2 = frameDoc.createElement('div');
    const ext3 = frameDoc.createElement('div');
    frameDoc.body.append(ext1, ext2, ext3);
    r1 = suspendLyraModalsFor(ext1);
    r2 = suspendLyraModalsFor(ext2);
    r3 = suspendLyraModalsFor(ext3);
    // Detaching ext1 while frameDoc has no root observer exercises !parent in addAllowedPath.
    ext1.remove();
    r2();
    r2 = undefined;
    // Placing ext1 in a DocumentFragment exercises non-ShadowRoot parentPathElement fallback.
    const frag = frameDoc.createDocumentFragment();
    frag.append(ext1);
    r3();
    r3 = undefined;
    r1();
    r1 = undefined;
    expect(handle.isActive()).to.equal(true);
  } finally {
    r3?.();
    r2?.();
    r1?.();
    handle?.deactivate({ restoreFocus: false });
    if (!root.isConnected) frameDoc.append(root);
    frame.remove();
  }
});
