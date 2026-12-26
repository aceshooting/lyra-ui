import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { deepActiveElementIn as deepActiveElement } from '../../../internal/active-element.js';
import '../../lr-dialog.js';
import '../../lr-drawer.js';
import type { LyraDialog } from '../../lr-dialog.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

async function click(target: HTMLElement): Promise<void> {
  const rect = target.getBoundingClientRect();
  await sendMouse({ type: 'click', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
}

describe('native modal interoperability', () => {
  for (const tag of ['lr-dialog', 'lr-drawer'] as const) {
    for (const shadow of [false, true]) {
      it(`${tag} outside a native modal ${shadow ? 'in a shadow root' : 'in the document'} accepts pointer, focus and Escape`, async () => {
        const wrapper = await fixture<HTMLElement>(html`<div></div>`);
        const nativeHost = document.createElement('div');
        wrapper.append(nativeHost);
        const scope = shadow ? nativeHost.attachShadow({ mode: 'open' }) : nativeHost;
        const native = document.createElement('dialog');
        const opener = document.createElement('button');
        opener.textContent = 'Open details';
        native.append(opener);
        scope.append(native);
        const overlay = document.createElement(tag) as LyraDialog;
        overlay.label = 'Details';
        overlay.style.cssText = '--show-duration: 0ms; --hide-duration: 0ms;';
        const action = document.createElement('button');
        action.textContent = 'Apply';
        overlay.append(action);
        wrapper.append(overlay);
        let clicks = 0;
        action.addEventListener('click', () => clicks++);
        opener.addEventListener('click', () => { void overlay.show(); });
        try {
          native.showModal();
          await click(opener);
          await waitUntil(() => overlay.open);
          await overlay.updateComplete;
          await click(action);
          expect(clicks, 'the visible overlay action receives the native pointer').to.equal(1);
          expect(deepActiveElement(document) === action, 'the overlay action receives focus').to.equal(true);
          expect(overlay.parentNode === wrapper, 'declarative host retains its parent').to.equal(true);
          await expect(overlay).to.be.accessible();
          await sendKeys({ press: 'Escape' });
          await waitUntil(() => !overlay.open, 'Escape closes the Lyra overlay');
          expect(native.open, 'Escape leaves the native parent open').to.equal(true);
          await waitUntil(() => deepActiveElement(document) === opener, 'focus returns to the native opener');
        } finally {
          overlay.remove();
          native.close();
        }
      });
    }
  }

  it('honors a close-request veto while a native modal remains underneath', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><dialog><button>Open</button></dialog><lr-dialog label="Details">Content</lr-dialog></div>
    `);
    const native = wrapper.querySelector('dialog')!;
    const overlay = wrapper.querySelector('lr-dialog') as LyraDialog;
    const veto = (event: Event) => event.preventDefault();
    try {
      native.showModal();
      await overlay.show();
      overlay.addEventListener('lr-close-request', veto);
      await sendKeys({ press: 'Escape' });
      expect(overlay.open).to.equal(true);
      expect(native.open).to.equal(true);
      overlay.removeEventListener('lr-close-request', veto);
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !overlay.open);
      expect(native.open).to.equal(true);
    } finally {
      overlay.removeEventListener('lr-close-request', veto);
      overlay.remove();
      native.close();
    }
  });

  it('routes the carrier native requestClose through a vetoable public close and preserves focus', async function () {
    const wrapper = await fixture<HTMLElement>(html`
      <div><dialog><button>Open details</button></dialog>
        <lr-dialog label="Details" style="--show-duration:0ms;--hide-duration:0ms"><button>Apply</button></lr-dialog>
      </div>
    `);
    const native = wrapper.querySelector('dialog')!;
    const opener = native.querySelector('button')!;
    const overlay = wrapper.querySelector('lr-dialog') as LyraDialog;
    const action = overlay.querySelector('button')!;
    const events: string[] = [];
    const veto = (event: Event): void => event.preventDefault();
    try {
      native.showModal();
      await click(opener);
      await overlay.show();
      const carrier = overlay.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]')!;
      if (typeof carrier.requestClose !== 'function') this.skip();
      expect(carrier.matches(':modal')).to.equal(true);
      await click(action);
      overlay.addEventListener('lr-close-request', (event) => events.push(`close-request:${(event as CustomEvent<{ reason: string }>).detail.reason}`));
      overlay.addEventListener('lr-hide', () => events.push('hide'));
      overlay.addEventListener('lr-close', () => events.push('close'));
      overlay.addEventListener('lr-after-hide', () => events.push('after-hide'));
      overlay.addEventListener('lr-close-request', veto);

      const firstCancel = oneEvent(carrier, 'cancel');
      carrier.requestClose();
      await firstCancel;
      expect(events).to.deep.equal(['close-request:escape']);
      expect(overlay.open).to.equal(true);
      expect(carrier.matches(':modal'), 'a veto keeps the native carrier modal').to.equal(true);
      expect(native.matches(':modal'), 'the author modal remains open underneath').to.equal(true);
      expect(deepActiveElement(document) === action, 'focus remains in the vetoed overlay').to.equal(true);

      overlay.removeEventListener('lr-close-request', veto);
      const afterHide = oneEvent(overlay, 'lr-after-hide');
      const secondCancel = oneEvent(carrier, 'cancel');
      carrier.requestClose();
      await secondCancel;
      await afterHide;
      expect(events).to.deep.equal(['close-request:escape', 'close-request:escape', 'hide', 'close', 'after-hide']);
      expect(overlay.open).to.equal(false);
      expect(carrier.matches(':modal')).to.equal(false);
      expect(native.matches(':modal')).to.equal(true);
      await waitUntil(() => deepActiveElement(document) === opener, 'focus returns to the author modal opener');
    } finally {
      overlay.removeEventListener('lr-close-request', veto);
      overlay.remove();
      if (native.open) native.close();
    }
  });

  it('reconciles a directly closed native carrier or restores it after a public close-request veto', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><dialog><button>Open details</button></dialog>
        <lr-dialog label="Details" style="--show-duration:0ms;--hide-duration:0ms"><button>Apply</button></lr-dialog>
      </div>
    `);
    const native = wrapper.querySelector('dialog')!;
    const opener = native.querySelector('button')!;
    const overlay = wrapper.querySelector('lr-dialog') as LyraDialog;
    const action = overlay.querySelector('button')!;
    const hideReasons: string[] = [];
    const reasons: string[] = [];
    const veto = (event: Event): void => event.preventDefault();
    try {
      native.showModal();
      await click(opener);
      await overlay.show();
      const carrier = overlay.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]')!;
      expect(carrier.matches(':modal')).to.equal(true);
      await click(action);
      overlay.addEventListener('lr-hide', (event) => hideReasons.push((event as CustomEvent<{ reason: string }>).detail.reason));
      overlay.addEventListener('lr-close', (event) => reasons.push((event as CustomEvent<{ reason: string }>).detail.reason));
      overlay.addEventListener('lr-close-request', veto);

      const vetoedRequest = oneEvent(overlay, 'lr-close-request');
      carrier.close();
      await vetoedRequest;
      await waitUntil(() => carrier.matches(':modal'), 'close-request veto re-enters the native top layer');
      expect(overlay.open).to.equal(true);
      expect(native.matches(':modal')).to.equal(true);
      expect(hideReasons).to.deep.equal([]);
      expect(reasons).to.deep.equal([]);
      await click(action);
      expect(deepActiveElement(document) === action, 'restored carrier accepts focus').to.equal(true);

      overlay.removeEventListener('lr-close-request', veto);
      const afterHide = oneEvent(overlay, 'lr-after-hide');
      carrier.close();
      await afterHide;
      expect(overlay.open).to.equal(false);
      expect(carrier.matches(':modal')).to.equal(false);
      expect(native.matches(':modal')).to.equal(true);
      expect(hideReasons).to.deep.equal(['api']);
      expect(reasons).to.deep.equal(['api']);
      await waitUntil(() => deepActiveElement(document) === opener, 'focus returns to the author modal opener');
    } finally {
      overlay.removeEventListener('lr-close-request', veto);
      overlay.remove();
      if (native.open) native.close();
    }
  });

  it('retains modal focus when the author closes the native dialog underneath', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><dialog><button>Open details</button></dialog>
        <lr-dialog label="Details" style="--show-duration:0ms;--hide-duration:0ms"><button>Apply</button></lr-dialog>
      </div>
    `);
    const native = wrapper.querySelector('dialog')!;
    const overlay = wrapper.querySelector('lr-dialog') as LyraDialog;
    const action = overlay.querySelector('button')!;
    let clicks = 0;
    action.addEventListener('click', () => clicks++);
    try {
      native.showModal();
      await click(native.querySelector('button')!);
      await overlay.show();
      const carrier = overlay.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]')!;
      await click(action);
      expect(deepActiveElement(document) === action).to.equal(true);
      const closed = oneEvent(native, 'close');
      native.close();
      await closed;
      expect(overlay.open).to.equal(true);
      expect(carrier.matches(':modal')).to.equal(true);
      expect(deepActiveElement(document) === action, 'the Lyra modal keeps focus').to.equal(true);
      await click(action);
      expect(clicks).to.equal(2);
    } finally {
      overlay.remove();
      if (native.open) native.close();
    }
  });

  it('keeps Escape on the carrier when initial focus is vetoed above a native modal', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><dialog><button>Native opener</button></dialog><lr-dialog label="Details"><button autofocus style="visibility:visible">Apply</button></lr-dialog></div>
    `);
    const native = wrapper.querySelector('dialog')!;
    const overlay = wrapper.querySelector('lr-dialog') as LyraDialog;
    const veto = (event: Event) => event.preventDefault();
    let initialFocusEvents = 0;
    overlay.addEventListener('lr-initial-focus', (event) => {
      initialFocusEvents++;
      veto(event);
    });
    try {
      native.showModal();
      await click(native.querySelector('button')!);
      await overlay.show();
      expect(initialFocusEvents).to.equal(1);
      expect(deepActiveElement(document) === overlay.querySelector('button'), 'native autofocus respects the veto').to.equal(false);
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !overlay.open);
      expect(native.open).to.equal(true);
    } finally {
      overlay.remove();
      native.close();
    }
  });

  it('lets a later native modal own pointer and Escape above an existing Lyra dialog', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><lr-dialog label="Details"><button>Lyra action</button></lr-dialog><dialog><button>Native action</button></dialog></div>
    `);
    const native = wrapper.querySelector('dialog')!;
    const overlay = wrapper.querySelector('lr-dialog') as LyraDialog;
    const action = native.querySelector('button')!;
    let clicks = 0;
    action.addEventListener('click', () => clicks++);
    try {
      await overlay.show();
      native.showModal();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await click(action);
      expect(clicks).to.equal(1);
      expect(deepActiveElement(document) === action).to.equal(true);
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !native.open);
      expect(overlay.open).to.equal(true);
    } finally {
      native.close();
      overlay.remove();
    }
  });

  it('keeps the ordinary path interactive when the Lyra host is inside the native modal', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><dialog><lr-dialog label="Details"><button>Apply</button></lr-dialog></dialog></div>
    `);
    const native = wrapper.querySelector('dialog')!;
    const overlay = wrapper.querySelector('lr-dialog') as LyraDialog;
    const action = overlay.querySelector('button')!;
    let clicks = 0;
    action.addEventListener('click', () => clicks++);
    try {
      native.showModal();
      await overlay.show();
      expect(overlay.matches(':popover-open')).to.equal(true);
      await click(action);
      expect(clicks).to.equal(1);
      expect(deepActiveElement(document) === action).to.equal(true);
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !overlay.open);
      expect(native.open).to.equal(true);
    } finally {
      overlay.remove();
      native.close();
    }
  });

  it('keeps the native carrier interactive through an interrupted exit and reconnect', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><dialog><button>Native opener</button></dialog>
        <lr-dialog label="Details" style="--hide-duration: 120ms"><button>Apply</button></lr-dialog>
      </div>
    `);
    const native = wrapper.querySelector('dialog')!;
    const overlay = wrapper.querySelector('lr-dialog') as LyraDialog;
    const action = overlay.querySelector('button')!;
    let clicks = 0;
    action.addEventListener('click', () => clicks++);
    try {
      native.showModal();
      await overlay.show();
      const closing = overlay.hide();
      await overlay.updateComplete;
      const reopening = overlay.show();
      await Promise.all([closing, reopening]);
      expect(overlay.open).to.equal(true);
      await click(action);
      expect(clicks).to.equal(1);
      overlay.remove();
      wrapper.append(overlay);
      await overlay.updateComplete;
      await click(action);
      expect(clicks).to.equal(2);
      await overlay.hide();
      expect(overlay.shadowRoot!.querySelectorAll('dialog:modal').length).to.equal(0);
      expect(native.open).to.equal(true);
    } finally {
      overlay.remove();
      native.close();
    }
  });

  it('preserves an authored inert attribute on a later native modal', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><lr-dialog label="Details">Content</lr-dialog><dialog inert>Unavailable</dialog></div>
    `);
    const native = wrapper.querySelector('dialog')!;
    const overlay = wrapper.querySelector('lr-dialog') as LyraDialog;
    try {
      await overlay.show();
      native.showModal();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(native.inert).to.equal(true);
      native.close();
      await overlay.hide();
      expect(native.inert).to.equal(true);
    } finally {
      native.close();
      overlay.remove();
    }
  });

  it('preserves authored inertness on a Lyra host promoted above a native modal', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><dialog>Native context</dialog><lr-dialog inert label="Unavailable"><button>Apply</button></lr-dialog></div>
    `);
    const native = wrapper.querySelector('dialog')!;
    const overlay = wrapper.querySelector('lr-dialog') as LyraDialog;
    let clicks = 0;
    overlay.querySelector('button')!.addEventListener('click', () => clicks++);
    try {
      native.showModal();
      await overlay.show();
      await click(overlay.querySelector('button')!);
      expect(clicks, 'an authored inert host does not become interactive').to.equal(0);
      expect(overlay.inert).to.equal(true);
      await overlay.hide();
      overlay.inert = false;
      await overlay.show();
      await click(overlay.querySelector('button')!);
      expect(clicks, 'removing authored inertness before reopening restores interaction').to.equal(1);
    } finally {
      overlay.remove();
      native.close();
    }
  });

  it('cleans up a rejected native promotion so a later open can take focus', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><dialog><button>Native opener</button></dialog>
        <lr-dialog label="Details" style="--show-duration: 0ms; --hide-duration: 0ms"><button>Apply</button></lr-dialog>
      </div>
    `);
    const native = wrapper.querySelector('dialog')!;
    const overlay = wrapper.querySelector('lr-dialog') as LyraDialog;
    const action = overlay.querySelector('button')!;
    const authoredChildren = overlay.childElementCount;
    const originalShowModal = HTMLDialogElement.prototype.showModal;
    const originalConsoleError = console.error;
    const injectedError = 'Native promotion rejected';
    const runnerWarning = 'An error was thrown in a Promise outside a test. Did you forget to await a function or assertion?';
    const injectedDetail = `InvalidStateError: ${injectedError}`;
    const expectedRejections: string[] = [];
    const expectedConsoleErrors: string[] = [];
    const suppressInjectedRejection = (event: PromiseRejectionEvent): void => {
      if ((event.reason as Error | undefined)?.message !== injectedError) return;
      expectedRejections.push(injectedError);
      event.preventDefault();
    };
    let rejectedPromotions = 0;
    let clicks = 0;
    action.addEventListener('click', () => clicks++);
    try {
      native.showModal();
      // Lit re-reports a failed update when the next one is queued. Keep the injected platform
      // error from becoming unrelated strict-console noise while forwarding every other error.
      window.addEventListener('unhandledrejection', suppressInjectedRejection);
      console.error = (...args: unknown[]) => {
        const message = args.map(String).join(' ');
        if (message === runnerWarning || message === injectedDetail) {
          expectedConsoleErrors.push(message);
          return;
        }
        originalConsoleError(...args);
      };
      HTMLDialogElement.prototype.showModal = function () {
        if (this.hasAttribute('data-native-modal-carrier')) {
          rejectedPromotions++;
          throw new DOMException(injectedError, 'InvalidStateError');
        }
        return originalShowModal.call(this);
      };
      let rejected = false;
      try {
        await overlay.show();
      } catch (error) {
        rejected = error instanceof DOMException && error.name === 'InvalidStateError' &&
          error.message === injectedError;
      } finally {
        HTMLDialogElement.prototype.showModal = originalShowModal;
      }
      expect(rejectedPromotions).to.equal(1);
      expect(rejected, 'the platform rejection reaches the caller').to.equal(true);
      expect(overlay.childElementCount, 'no helper mount remains in the authored host').to.equal(authoredChildren);
      expect(overlay.hasAttribute('data-native-modal-active')).to.equal(false);
      const carrier = overlay.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]')!;
      expect(carrier.inert, 'temporary inertness is released').to.equal(false);
      expect(native.matches(':modal')).to.equal(true);

      await overlay.hide();
      await overlay.show();
      await click(action);
      expect(clicks, 'the later native carrier accepts pointer input').to.equal(1);
      expect(deepActiveElement(document) === action, 'focus reaches the retried dialog action').to.equal(true);
      await waitUntil(() => expectedConsoleErrors.length >= expectedRejections.length * 2, 'injected runner errors were reported');
      expect(expectedConsoleErrors, 'each generic runner warning belongs to the injected error')
        .to.deep.equal(expectedRejections.flatMap(() => [runnerWarning, injectedDetail]));
    } finally {
      HTMLDialogElement.prototype.showModal = originalShowModal;
      console.error = originalConsoleError;
      window.removeEventListener('unhandledrejection', suppressInjectedRejection);
      overlay.remove();
      if (native.open) native.close();
    }
  });

  for (const tag of ['lr-dialog', 'lr-drawer'] as const) {
    it(`re-prepares native modality when an open ${tag} reconnects across a native dialog boundary`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div></div>`);
      const native = document.createElement('dialog');
      wrapper.append(native);
      const overlay = document.createElement(tag) as LyraDialog;
      overlay.label = 'Details';
      overlay.style.cssText = '--show-duration: 0ms; --hide-duration: 0ms;';
      const action = document.createElement('button');
      action.textContent = 'Apply';
      overlay.append(action);
      native.append(overlay);
      let clicks = 0;
      action.addEventListener('click', () => clicks++);
      try {
        native.showModal();
        await overlay.show();
        expect(overlay.shadowRoot!.querySelector('dialog[data-native-modal-carrier]') === null).to.equal(true);
        expect(overlay.matches(':popover-open')).to.equal(true);

        // Moving outside the open native modal switches to the native modal carrier.
        wrapper.append(overlay);
        await waitUntil(
          () => overlay.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]')?.matches(':modal') === true,
          'reconnecting outside a native modal promotes the native carrier',
        );
        await waitUntil(() => deepActiveElement(document) === action, 'focus lands inside the promoted carrier');
        await click(action);
        expect(clicks).to.equal(1);

        // Moving back inside the open native modal returns to the ordinary popover path.
        native.append(overlay);
        await waitUntil(
          () => overlay.shadowRoot!.querySelector('dialog[data-native-modal-carrier]') === null && overlay.matches(':popover-open'),
          'reconnecting inside the native modal returns to the ordinary popover path',
        );
        await waitUntil(() => deepActiveElement(document) === action, 'focus lands inside the ordinary panel');
        await click(action);
        expect(clicks).to.equal(2);
      } finally {
        overlay.remove();
        if (native.open) native.close();
      }
    });
  }

});
