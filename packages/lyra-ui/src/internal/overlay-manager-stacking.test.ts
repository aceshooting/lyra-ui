import { expect } from '@open-wc/testing';
import { pageOverflow } from '../../test/scroll-lock-state.js';
import { resolveAccessibleTrigger } from './accessible-trigger.js';
import { acquireAnnouncementSink } from './announcer.js';
import { deepActiveElementIn as deepActiveElement } from './active-element.js';
import { collectFocusableElements } from './focus-navigation.js';
import { activateOverlay } from './overlay-manager.js';
import { collectAutofocusElements } from './overlay-stack.js';
import { activateNonmodalOverlay } from './nonmodal-overlay-manager.js';
import { tag } from './prefix.js';
import { createOverlay, waitForCondition, LateAutofocusProbe } from '../../test/overlay-manager-fixtures.js';

afterEach(() => {
  document.querySelectorAll('[data-overlay], [data-overlay-background]').forEach((el) => el.remove());
});

it('keeps the legacy initial-focus path unchanged when no focus hook is supplied', () => {
  const overlay = createOverlay(document, 'legacy-initial-focus');
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
    modal: false,
  });

  handle.focusInitial();

  expect(deepActiveElement(document)?.textContent).to.equal('legacy-initial-focus first');
  handle.deactivate({ restoreFocus: false });
});

it('runs the initial-focus hook once and honors both its allow and veto decisions', () => {
  const outside = document.createElement('button');
  outside.dataset['overlayBackground'] = '';
  outside.id = 'initial-focus-hook-outside';
  document.body.append(outside);

  const allowed = createOverlay(document, 'allowed-initial-focus');
  let allowCalls = 0;
  outside.focus();
  const allowedHandle = activateOverlay({
    host: allowed.host,
    panel: () => allowed.panel,
    onEscape: () => undefined,
    modal: false,
    beforeInitialFocus: () => {
      allowCalls++;
      return true;
    },
  });
  allowedHandle.focusInitial();
  allowedHandle.focusInitial();
  expect(allowCalls).to.equal(1);
  expect(deepActiveElement(document)?.textContent).to.equal('allowed-initial-focus first');
  allowedHandle.deactivate({ restoreFocus: false });

  const vetoed = createOverlay(document, 'vetoed-initial-focus');
  let vetoCalls = 0;
  outside.focus();
  const vetoedHandle = activateOverlay({
    host: vetoed.host,
    panel: () => vetoed.panel,
    onEscape: () => undefined,
    modal: false,
    beforeInitialFocus: () => {
      vetoCalls++;
      return false;
    },
  });
  vetoedHandle.focusInitial();
  vetoedHandle.focusInitial();
  expect(vetoCalls).to.equal(1);
  expect((deepActiveElement(document) as HTMLElement | null)?.id).to.equal('initial-focus-hook-outside');
  vetoedHandle.deactivate({ restoreFocus: false });
  outside.remove();
});

it('defers the one-shot initial-focus hook until a hidden panel renders', async () => {
  const outside = document.createElement('button');
  outside.dataset['overlayBackground'] = '';
  document.body.append(outside);
  outside.focus();
  const ancestor = document.createElement('div');
  ancestor.dataset['overlayBackground'] = '';
  ancestor.style.display = 'none';
  const overlay = createOverlay(document, 'deferred-initial-focus');
  ancestor.append(overlay.host);
  document.body.append(ancestor);
  let hookCalls = 0;
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
    modal: false,
    suspendWhenUnrendered: true,
    beforeInitialFocus: () => {
      hookCalls++;
      return true;
    },
  });

  handle.focusInitial();
  expect(hookCalls).to.equal(0);
  ancestor.style.display = '';
  await waitForCondition(
    () => hookCalls === 1 && deepActiveElement(document)?.textContent === 'deferred-initial-focus first',
    'the rendered panel to run its initial-focus hook',
  );

  handle.deactivate({ restoreFocus: false });
  ancestor.remove();
  outside.remove();
});

it('rebases an upper overlay return target when a lower overlay disappears', () => {
  const trigger = document.createElement('button');
  trigger.dataset['overlayBackground'] = '';
  document.body.append(trigger);
  trigger.focus();
  const bottom = createOverlay(document, 'bottom');
  const bottomHandle = activateOverlay({ host: bottom.host, panel: () => bottom.panel, onEscape: () => undefined });
  bottomHandle.focusInitial();
  const top = createOverlay(document, 'top');
  const topHandle = activateOverlay({ host: top.host, panel: () => top.panel, onEscape: () => undefined });
  topHandle.focusInitial();

  bottomHandle.deactivate({ restoreFocus: false });
  bottom.host.remove();
  topHandle.deactivate();

  expect(document.activeElement?.getAttribute('data-overlay-background')).to.equal('');
});

it('rebases a live return resolver through a nested overlay and evaluates it after final cleanup', () => {
  const tagName = 'test-overlay-rebased-live-trigger';
  if (!customElements.get(tagName)) {
    customElements.define(
      tagName,
      class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' }).innerHTML = '<button id="rebased-live-inner">Open</button>';
        }
      },
    );
  }
  const trigger = document.createElement(tagName);
  trigger.dataset['overlayBackground'] = '';
  document.body.append(trigger);
  const inner = trigger.shadowRoot!.querySelector<HTMLButtonElement>('button')!;
  inner.focus();
  let resolverCalls = 0;
  const bottom = createOverlay(document, 'rebased-live-bottom');
  const bottomHandle = activateOverlay({
    host: bottom.host,
    panel: () => bottom.panel,
    onEscape: () => undefined,
    restoreFocusTo: () => {
      resolverCalls++;
      return resolveAccessibleTrigger(trigger);
    },
  });
  bottomHandle.focusInitial();
  const top = createOverlay(document, 'rebased-live-top');
  const topHandle = activateOverlay({ host: top.host, panel: () => top.panel, onEscape: () => undefined });
  topHandle.focusInitial();

  bottomHandle.deactivate({ restoreFocus: false });
  bottom.host.remove();
  expect(trigger.inert).to.equal(true);
  expect(resolverCalls).to.equal(0);

  topHandle.deactivate();

  expect(resolverCalls).to.equal(1);
  expect((deepActiveElement(document) as HTMLElement | null)?.id).to.equal('rebased-live-inner');
});

it('resolves a live return target in the overlay current document after adoption', () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const overlay = createOverlay(document, 'adopted-live-return');
  let liveTarget: HTMLElement | null = null;
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
    restoreFocusTo: () => liveTarget,
  });
  handle.focusInitial();

  try {
    handle.suspend();
    iframe.contentDocument!.body.append(overlay.host);
    liveTarget = iframe.contentDocument!.createElement('button');
    liveTarget.id = 'adopted-live-return-target';
    iframe.contentDocument!.body.append(liveTarget);
    handle.resume();
    handle.focusInitial();

    handle.deactivate();

    expect((deepActiveElement(iframe.contentDocument!) as HTMLElement | null)?.id).to.equal(
      'adopted-live-return-target',
    );
  } finally {
    handle.deactivate({ restoreFocus: false });
    iframe.remove();
  }
});

it('suspends and resumes across synchronous reparenting without losing its focus-return record', async () => {
  const trigger = document.createElement('button');
  trigger.dataset['overlayBackground'] = '';
  document.body.append(trigger);
  trigger.focus();
  const overlay = createOverlay(document, 'dialog');
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  handle.focusInitial();

  handle.suspend();
  const container = document.createElement('div');
  document.body.append(container);
  container.append(overlay.host);
  handle.resume();
  await Promise.resolve();
  handle.deactivate();

  expect(document.activeElement?.getAttribute('data-overlay-background')).to.equal('');
  container.remove();
});

it('preserves the existing stack order when a lower overlay is suspended and resumed in the same document', () => {
  const bottom = createOverlay(document, 'bottom');
  const top = createOverlay(document, 'top');
  const dismissed: string[] = [];
  const bottomHandle = activateOverlay({
    host: bottom.host,
    panel: () => bottom.panel,
    onEscape: () => dismissed.push('bottom'),
  });
  const topHandle = activateOverlay({
    host: top.host,
    panel: () => top.panel,
    onEscape: () => dismissed.push('top'),
  });

  bottomHandle.suspend();
  const container = document.createElement('div');
  document.body.append(container);
  container.append(bottom.host);
  bottomHandle.resume();

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(dismissed).to.deep.equal(['top']);
  expect(Number(top.host.style.getPropertyValue('--lr-overlay-stack-index'))).to.be.greaterThan(
    Number(bottom.host.style.getPropertyValue('--lr-overlay-stack-index')),
  );

  topHandle.deactivate({ restoreFocus: false });
  bottomHandle.deactivate({ restoreFocus: false });
  container.remove();
});

it('suspends inerting, focus trapping, stack ownership, and scroll lock while its host has no layout box', async () => {
  const trigger = document.createElement('button');
  trigger.dataset['overlayBackground'] = '';
  trigger.dataset['returnTarget'] = 'rendered-lifecycle';
  document.body.append(trigger);
  trigger.focus();
  const background = document.createElement('main');
  background.dataset['overlayBackground'] = '';
  document.body.append(background);
  const overlay = createOverlay(document, 'rendered-lifecycle');
  let dismissals = 0;
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => dismissals++,
    lockScroll: true,
    suspendWhenUnrendered: true,
  });
  handle.focusInitial();

  expect(background.inert).to.be.true;
  expect(pageOverflow()).to.equal('hidden');
  expect(handle.isTopmost()).to.be.true;

  overlay.host.style.display = 'none';
  await waitForCondition(
    () => !background.inert && pageOverflow() !== 'hidden',
    'the hidden overlay to release modal resources',
  );
  expect(handle.isActive()).to.be.true;
  expect(handle.isTopmost()).to.be.false;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(dismissals).to.equal(0);

  overlay.host.style.display = '';
  await waitForCondition(
    () => background.inert && pageOverflow() === 'hidden' && handle.isTopmost(),
    'the visible overlay to reclaim modal resources',
  );
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(dismissals).to.equal(1);

  handle.deactivate();
  expect(document.activeElement?.getAttribute('data-return-target')).to.equal('rendered-lifecycle');
});

it('does not claim modal resources when activated under a hidden ancestor, then resumes in place', async () => {
  const background = document.createElement('main');
  background.dataset['overlayBackground'] = '';
  document.body.append(background);
  const ancestor = document.createElement('div');
  ancestor.dataset['overlayBackground'] = '';
  ancestor.style.display = 'none';
  const overlay = createOverlay(document, 'hidden-before-open');
  ancestor.append(overlay.host);
  document.body.append(ancestor);
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
    lockScroll: true,
    suspendWhenUnrendered: true,
  });

  expect(handle.isActive()).to.be.true;
  expect(handle.isTopmost()).to.be.false;
  expect(background.inert).to.be.false;
  expect(pageOverflow()).to.equal('');

  ancestor.style.display = '';
  await waitForCondition(
    () => handle.isTopmost() && background.inert && pageOverflow() === 'hidden',
    'the ancestor-hidden overlay to become active',
  );

  handle.deactivate({ restoreFocus: false });
  ancestor.remove();
});

it('restores original stack order when a hidden top overlay becomes rendered again', async () => {
  const bottom = createOverlay(document, 'rendered-bottom');
  const top = createOverlay(document, 'rendered-top');
  const dismissals: string[] = [];
  const bottomHandle = activateOverlay({
    host: bottom.host,
    panel: () => bottom.panel,
    onEscape: () => dismissals.push('bottom'),
    lockScroll: true,
    suspendWhenUnrendered: true,
  });
  const topHandle = activateOverlay({
    host: top.host,
    panel: () => top.panel,
    onEscape: () => dismissals.push('top'),
    lockScroll: true,
    suspendWhenUnrendered: true,
  });

  bottom.host.hidden = true;
  await waitForCondition(() => topHandle.isTopmost() && !bottomHandle.isTopmost(), 'the top overlay to retain ownership');
  bottom.host.hidden = false;
  await waitForCondition(
    () => bottom.host.getClientRects().length > 0,
    'the lower overlay to render again',
  );
  expect(topHandle.isTopmost()).to.be.true;
  expect(Number(top.host.style.getPropertyValue('--lr-overlay-stack-index'))).to.be.greaterThan(
    Number(bottom.host.style.getPropertyValue('--lr-overlay-stack-index')),
  );

  top.host.hidden = true;
  await waitForCondition(() => bottomHandle.isTopmost() && !topHandle.isTopmost(), 'the lower overlay to take ownership');
  expect(pageOverflow()).to.equal('hidden');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(dismissals).to.deep.equal(['bottom']);

  top.host.hidden = false;
  await waitForCondition(() => topHandle.isTopmost(), 'the original top overlay to reclaim ownership');
  expect(Number(top.host.style.getPropertyValue('--lr-overlay-stack-index'))).to.be.greaterThan(
    Number(bottom.host.style.getPropertyValue('--lr-overlay-stack-index')),
  );
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(dismissals).to.deep.equal(['bottom', 'top']);

  topHandle.deactivate({ restoreFocus: false });
  bottomHandle.deactivate({ restoreFocus: false });
});

it('keeps rendered suspension across a synchronous disconnect/reconnect until the host is visible', async () => {
  const overlay = createOverlay(document, 'rendered-reconnect');
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
    lockScroll: true,
    suspendWhenUnrendered: true,
  });
  overlay.host.style.display = 'none';
  await waitForCondition(() => !handle.isTopmost(), 'the overlay to suspend before reparenting');

  handle.suspend();
  const destination = document.createElement('div');
  destination.dataset['overlayBackground'] = '';
  document.body.append(destination);
  destination.append(overlay.host);
  handle.resume();
  await Promise.resolve();

  expect(handle.isActive()).to.be.true;
  expect(handle.isTopmost()).to.be.false;
  expect(pageOverflow()).to.equal('');

  overlay.host.style.display = '';
  await waitForCondition(() => handle.isTopmost(), 'the reconnected overlay to resume once visible');
  expect(pageOverflow()).to.equal('hidden');

  handle.deactivate({ restoreFocus: false });
  destination.remove();
});

it('does not rebase a lower overlay return target when an upper overlay closes', () => {
  const bottom = createOverlay(document, 'bottom');
  const top = createOverlay(document, 'top');
  const bottomHandle = activateOverlay({
    host: bottom.host,
    panel: () => bottom.panel,
    onEscape: () => undefined,
    restoreFocusTo: top.first,
  });
  const topHandle = activateOverlay({
    host: top.host,
    panel: () => top.panel,
    onEscape: () => undefined,
    restoreFocusTo: bottom.first,
  });

  topHandle.deactivate({ restoreFocus: false });
  bottomHandle.deactivate();

  expect(document.activeElement?.textContent).to.equal('top first');
});

it('moves focus into a surviving lower overlay when the top closes without restoring its opener', () => {
  const bottom = createOverlay(document, 'bottom');
  const bottomHandle = activateOverlay({ host: bottom.host, panel: () => bottom.panel, onEscape: () => undefined });
  bottomHandle.focusInitial();
  const top = createOverlay(document, 'top');
  const topHandle = activateOverlay({ host: top.host, panel: () => top.panel, onEscape: () => undefined });
  topHandle.focusInitial();

  topHandle.deactivate({ restoreFocus: false });

  expect(deepActiveElement(document)?.textContent).to.equal('bottom first');
  bottomHandle.deactivate({ restoreFocus: false });
});

it('leaves outside focus alone when a nonmodal top closes without restoring focus above another nonmodal overlay', () => {
  const outside = document.createElement('input');
  outside.dataset['overlayBackground'] = '';
  outside.setAttribute('aria-label', 'outside field');
  document.body.append(outside);
  const bottom = createOverlay(document, 'pinned-nonmodal');
  const bottomHandle = activateNonmodalOverlay({
    host: bottom.host,
    panel: () => bottom.panel,
    onEscape: () => undefined,
  });
  outside.focus();
  const top = createOverlay(document, 'hovered-nonmodal');
  const topHandle = activateNonmodalOverlay({
    host: top.host,
    panel: () => top.panel,
    onEscape: () => undefined,
  });

  try {
    expect(topHandle.isTopmost()).to.equal(true);
    topHandle.deactivate({ restoreFocus: false });

    expect(deepActiveElement(document)?.getAttribute('aria-label')).to.equal('outside field');
    expect(bottomHandle.isActive()).to.equal(true);
    expect(bottomHandle.isTopmost()).to.equal(true);
  } finally {
    topHandle.deactivate({ restoreFocus: false });
    bottomHandle.deactivate({ restoreFocus: false });
  }
});

it('still hands focus to a lower nonmodal overlay when focus was inside the nonmodal top that closed', () => {
  const outside = document.createElement('input');
  outside.dataset['overlayBackground'] = '';
  document.body.append(outside);
  const bottom = createOverlay(document, 'pinned-nonmodal');
  const bottomHandle = activateNonmodalOverlay({
    host: bottom.host,
    panel: () => bottom.panel,
    onEscape: () => undefined,
  });
  outside.focus();
  const top = createOverlay(document, 'focused-nonmodal');
  const topHandle = activateNonmodalOverlay({
    host: top.host,
    panel: () => top.panel,
    onEscape: () => undefined,
  });

  try {
    top.last.focus();
    expect(deepActiveElement(document)?.textContent).to.equal('focused-nonmodal last');
    topHandle.deactivate({ restoreFocus: false });

    expect(deepActiveElement(document)?.textContent).to.equal('pinned-nonmodal first');
  } finally {
    topHandle.deactivate({ restoreFocus: false });
    bottomHandle.deactivate({ restoreFocus: false });
  }
});

it('keeps pulling focus into a surviving focus-trapping overlay after a detached nonmodal top dropped it', () => {
  const bottom = createOverlay(document, 'trapping-modal');
  const bottomHandle = activateOverlay({
    host: bottom.host,
    panel: () => bottom.panel,
    onEscape: () => undefined,
  });
  bottomHandle.focusInitial();
  const top = createOverlay(document, 'detached-nonmodal');
  const topHandle = activateNonmodalOverlay({
    host: top.host,
    panel: () => top.panel,
    onEscape: () => undefined,
  });

  try {
    top.first.focus();
    expect(deepActiveElement(document)?.textContent).to.equal('detached-nonmodal first');
    top.host.remove();
    expect(deepActiveElement(document)?.localName).to.equal('body');
    topHandle.deactivate({ restoreFocus: false });

    expect(deepActiveElement(document)?.textContent).to.equal('trapping-modal first');
  } finally {
    topHandle.deactivate({ restoreFocus: false });
    bottomHandle.deactivate({ restoreFocus: false });
  }
});

it('keeps shared announcement sinks and toast regions exposed while a library modal inerts the page', async () => {
  const background = document.createElement('main');
  background.dataset['overlayBackground'] = '';
  const backgroundSource = document.createElement('button');
  backgroundSource.textContent = 'Background source';
  background.append(backgroundSource);
  const toastRegion = document.createElement(tag('toast'));
  toastRegion.dataset['overlayBackground'] = '';
  document.body.append(background, toastRegion);
  const earlySink = acquireAnnouncementSink('polite', { document });
  const overlay = createOverlay(document, 'helper-regions');
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
  });
  const inside = acquireAnnouncementSink('polite', { document, source: overlay.first });
  const outside = acquireAnnouncementSink('polite', { document, source: backgroundSource });
  const lateSink = acquireAnnouncementSink('assertive', { document });
  try {
    // The manager's MutationObserver recomputes inertness for the late sink in a microtask.
    await new Promise<void>((resolve) => setTimeout(resolve));
    expect(background.inert, 'unrelated page content is inert').to.equal(true);
    expect(earlySink.element.inert, 'a sink mounted before the modal opened stays exposed').to.equal(false);
    expect(lateSink.element.inert, 'a sink mounted while the modal is open stays exposed').to.equal(false);
    expect(toastRegion.inert, 'a toast region stays exposed').to.equal(false);

    inside.announce('Copied inside the modal');
    outside.announce('Background update');
    const texts = Array.from(earlySink.element.children, (child) => child.textContent)
      .filter((text) => text === 'Copied inside the modal' || text === 'Background update');
    expect(texts, 'only the modal content reaches the exposed sink').to.deep.equal(['Copied inside the modal']);
  } finally {
    inside.release();
    outside.release();
    lateSink.release();
    handle.deactivate({ restoreFocus: false });
    earlySink.release();
  }
  expect(background.inert).to.equal(false);
  expect(toastRegion.inert).to.equal(false);
});

it('makes modal background paths inert and restores pre-existing inert state', () => {
  const preInert = document.createElement('aside');
  preInert.dataset['overlayBackground'] = '';
  preInert.inert = true;
  const background = document.createElement('main');
  background.dataset['overlayBackground'] = '';
  document.body.append(preInert, background);
  const overlay = createOverlay(document, 'dialog');

  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  expect(background.inert).to.be.true;
  expect(preInert.inert).to.be.true;
  expect(overlay.host.inert).to.be.false;

  handle.deactivate({ restoreFocus: false });
  expect(background.inert).to.be.false;
  expect(preInert.inert).to.be.true;
});

it('can keep a modal subtree interactive while inerting same-host application siblings', async () => {
  const page = document.createElement('section');
  page.dataset['overlay'] = 'same-host-page';
  const header = document.createElement('header');
  const main = document.createElement('main');
  const footer = document.createElement('footer');
  const drawer = document.createElement('aside');
  drawer.tabIndex = -1;
  header.inert = true;
  page.append(header, main, footer, drawer);
  const outside = document.createElement('div');
  outside.dataset['overlayBackground'] = '';
  document.body.append(page, outside);

  const pageHandle = activateOverlay({
    host: page,
    panel: () => drawer,
    modalRoot: () => drawer,
    onEscape: () => undefined,
  });

  expect(page.inert).to.equal(false);
  expect(drawer.inert).to.equal(false);
  expect(header.inert).to.equal(true);
  expect(main.inert).to.equal(true);
  expect(footer.inert).to.equal(true);
  expect(outside.inert).to.equal(true);

  const lateNavigation = document.createElement('nav');
  page.append(lateNavigation);
  await waitForCondition(() => lateNavigation.inert, 'late same-host background content to become inert');

  const nestedHost = document.createElement('section');
  const nestedPanel = document.createElement('div');
  nestedPanel.tabIndex = -1;
  nestedHost.append(nestedPanel);
  page.append(nestedHost);
  const nestedHandle = activateOverlay({
    host: nestedHost,
    panel: () => nestedPanel,
    modalRoot: () => nestedPanel,
    onEscape: () => undefined,
  });
  expect(nestedHost.inert).to.equal(false);
  expect(nestedPanel.inert).to.equal(false);
  expect(drawer.inert).to.equal(true);

  nestedHandle.deactivate({ restoreFocus: false });
  expect(nestedHost.inert).to.equal(true);
  expect(drawer.inert).to.equal(false);
  pageHandle.deactivate({ restoreFocus: false });
  expect(header.inert).to.equal(true);
  expect(main.inert).to.equal(false);
  expect(footer.inert).to.equal(false);
  expect(lateNavigation.inert).to.equal(false);
  expect(nestedHost.inert).to.equal(false);
  expect(outside.inert).to.equal(false);
});

it('tracks live application inert changes while keeping modal background inert', async () => {
  const background = document.createElement('main');
  background.dataset['overlayBackground'] = '';
  background.inert = true;
  document.body.append(background);
  const overlay = createOverlay(document, 'dialog');
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });

  background.inert = false;
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  expect(background.inert).to.be.true;

  handle.deactivate({ restoreFocus: false });
  expect(background.inert).to.be.false;
});

it('restores original inert state after a managed background is detached and reinserted', async () => {
  const background = document.createElement('main');
  background.dataset['overlayBackground'] = '';
  document.body.append(background);
  const overlay = createOverlay(document, 'dialog');
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  background.remove();
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  expect(background.inert).to.be.false;

  document.body.prepend(background);
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  expect(background.inert).to.be.true;

  handle.deactivate({ restoreFocus: false });
  expect(background.inert).to.be.false;
});

it('tracks live inert intent for a managed sibling inside a consumer shadow root', async () => {
  const app = document.createElement('div');
  const shadow = app.attachShadow({ mode: 'open' });
  const background = document.createElement('aside');
  const overlay = createOverlay(document, 'shadow-dialog');
  shadow.append(background, overlay.host);
  document.body.append(app);
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  expect(background.inert).to.be.true;

  background.inert = false;
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  expect(background.inert).to.be.true;

  handle.deactivate({ restoreFocus: false });
  expect(background.inert).to.be.false;
  app.remove();
});

it('inerts a shadow-root sibling added while its modal overlay is open', async () => {
  const app = document.createElement('div');
  const shadow = app.attachShadow({ mode: 'open' });
  const overlay = createOverlay(document, 'shadow-dialog');
  shadow.append(overlay.host);
  document.body.append(app);
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });

  const added = document.createElement('aside');
  shadow.prepend(added);
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  expect(added.inert).to.be.true;

  handle.deactivate({ restoreFocus: false });
  expect(added.inert).to.be.false;
  app.remove();
});

it('scopes its stack and key listener to the overlay ownerDocument', () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const iframeDoc = iframe.contentDocument!;
  const overlay = createOverlay(iframeDoc, 'iframe-dialog');
  let dismissals = 0;
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => dismissals++,
  });

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(dismissals).to.equal(0);
  iframeDoc.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(dismissals).to.equal(1);

  handle.deactivate({ restoreFocus: false });
  iframe.remove();
});

it('ignores an Escape that a nested control already handled', () => {
  const overlay = createOverlay(document, 'dialog');
  let dismissals = 0;
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => dismissals++ });
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  event.preventDefault();
  document.dispatchEvent(event);
  expect(dismissals).to.equal(0);
  handle.deactivate({ restoreFocus: false });
});

it('assigns increasing stack levels and gates backdrop dismissal to the topmost overlay', () => {
  const bottom = createOverlay(document, 'bottom');
  const top = createOverlay(document, 'top');
  const dismissed: string[] = [];
  const bottomHandle = activateOverlay({
    host: bottom.host,
    panel: () => bottom.panel,
    onEscape: () => undefined,
    onBackdrop: () => dismissed.push('bottom'),
  });
  const topHandle = activateOverlay({
    host: top.host,
    panel: () => top.panel,
    onEscape: () => undefined,
    onBackdrop: () => dismissed.push('top'),
  });

  expect(Number(top.host.style.getPropertyValue('--lr-overlay-stack-index'))).to.be.greaterThan(
    Number(bottom.host.style.getPropertyValue('--lr-overlay-stack-index')),
  );
  expect(bottomHandle.dismissBackdrop()).to.be.false;
  expect(topHandle.dismissBackdrop()).to.be.true;
  expect(dismissed).to.deep.equal(['top']);
  topHandle.deactivate({ restoreFocus: false });
  bottomHandle.deactivate({ restoreFocus: false });
});

it('collects rendered focus targets through slots and nested shadow roots', () => {
  const hostName = `overlay-focus-probe-${Math.random().toString(36).slice(2)}`;
  customElements.define(
    hostName,
    class extends HTMLElement {
      constructor() {
        super();
        const shadow = this.attachShadow({ mode: 'open' });
        const input = document.createElement('input');
        shadow.append(input);
      }
    },
  );
  const wrapper = document.createElement('div');
  const probe = document.createElement(hostName);
  const hidden = document.createElement('button');
  hidden.hidden = true;
  wrapper.append(probe, hidden);
  document.body.append(wrapper);

  const focusable = collectFocusableElements(wrapper);
  expect(focusable.length).to.equal(1);
  expect(focusable[0]!.tagName).to.equal('INPUT');
  wrapper.remove();
});

it('accepts a ShadowRoot directly when collecting focus targets', () => {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  const input = document.createElement('input');
  shadow.append(input);
  document.body.append(host);

  const focusable = collectFocusableElements(shadow);
  expect(focusable.length === 1 && focusable[0] === input).to.equal(true);
  host.remove();
});

it('accepts a ShadowRoot directly when collecting autofocus targets', () => {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  const input = document.createElement('input');
  input.id = 'shadow-autofocus-target';
  input.setAttribute('autofocus', '');
  shadow.append(input);
  document.body.append(host);

  try {
    expect(collectAutofocusElements(shadow).map((element) => element.id)).to.deep.equal(['shadow-autofocus-target']);
  } finally {
    host.remove();
  }
});

it('hands autofocus from a non-focusable host to its focusable shadow descendant', () => {
  const overlay = createOverlay(document, 'shadow-autofocus-overlay');
  const autofocusHost = document.createElement('section');
  autofocusHost.setAttribute('autofocus', '');
  const shadow = autofocusHost.attachShadow({ mode: 'open' });
  const input = document.createElement('input');
  input.id = 'shadow-autofocus-descendant';
  shadow.append(input);
  overlay.panel.prepend(autofocusHost);
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    modal: false,
    onEscape: () => undefined,
  });

  try {
    expect(handle.focusAutofocus()).to.equal(true);
    expect(deepActiveElement(document)?.id).to.equal('shadow-autofocus-descendant');
  } finally {
    handle.deactivate({ restoreFocus: false });
  }
});

customElements.define('h3c-late-autofocus-probe', LateAutofocusProbe);
