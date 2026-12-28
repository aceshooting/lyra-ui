import { fixture, expect, html, oneEvent, nextFrame } from '@open-wc/testing';
import '../../lr-confirm-bar.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import type { LyraConfirmBar } from '../../lr-confirm-bar.js';
import type { LyraButton } from '../../forms/button/button.class.js';

// One test intentionally exercises a late waitUntil() call and its documented no-op diagnostic.
expectDevWarning('lyra-confirm-bar-wait-until-after-dispatch');

describe('async pending decisions', () => {
  it('lr-approve-request/lr-deny-request are cancelable; preventDefault() sets pending instead of finalizing decision', async () => {
    const approveEl = (await fixture(html`<lr-confirm-bar .args=${{ x: 1 }}></lr-confirm-bar>`)) as LyraConfirmBar;
    approveEl.addEventListener('lr-approve-request', (e) => e.preventDefault());
    (approveEl.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await approveEl.updateComplete;
    expect(approveEl.decision).to.equal(null);
    expect(approveEl.pendingAction).to.equal('approve');
    expect(approveEl.hasAttribute('pending-action')).to.be.true;
    expect(approveEl.shadowRoot!.querySelector('[part="approve-button"]')).to.exist;
    expect(approveEl.shadowRoot!.querySelector('[part="deny-button"]')).to.exist;

    const denyEl = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    denyEl.addEventListener('lr-deny-request', (e) => e.preventDefault());
    (denyEl.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    await denyEl.updateComplete;
    expect(denyEl.decision).to.equal(null);
    expect(denyEl.pendingAction).to.equal('deny');
  });

  it('lr-approve-request/lr-deny-request report cancelable:true, and only a prevented listener stops the default finalization', async () => {
    const approveEl = (await fixture(html`<lr-confirm-bar .args=${{ x: 1 }}></lr-confirm-bar>`)) as LyraConfirmBar;
    const approvePromise = oneEvent(approveEl, 'lr-approve-request');
    (approveEl.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    const approveEvent = await approvePromise;
    expect(approveEvent.cancelable, 'lr-approve-request must be cancelable').to.equal(true);
    expect(approveEvent.defaultPrevented, 'not prevented here').to.equal(false);
    await approveEl.updateComplete;
    expect(approveEl.decision, 'not-prevented path finalizes normally').to.equal('approved');
    expect(approveEl.pendingAction).to.equal(null);

    const preventedEl = (await fixture(html`<lr-confirm-bar .args=${{ x: 1 }}></lr-confirm-bar>`)) as LyraConfirmBar;
    const preventedPromise = oneEvent(preventedEl, 'lr-approve-request');
    preventedEl.addEventListener('lr-approve-request', (e) => e.preventDefault(), { once: true });
    (preventedEl.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    const preventedEvent = await preventedPromise;
    expect(preventedEvent.cancelable, 'lr-approve-request must be cancelable').to.equal(true);
    expect(preventedEvent.defaultPrevented, 'prevented here').to.equal(true);
    await preventedEl.updateComplete;
    expect(preventedEl.decision, 'prevented path never finalizes').to.equal(null);
    expect(preventedEl.pendingAction).to.equal('approve');

    const denyEl = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const denyPromise = oneEvent(denyEl, 'lr-deny-request');
    (denyEl.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    const denyEvent = await denyPromise;
    expect(denyEvent.cancelable, 'lr-deny-request must be cancelable').to.equal(true);
    expect(denyEvent.defaultPrevented).to.equal(false);
    await denyEl.updateComplete;
    expect(denyEl.decision).to.equal('denied');

    const preventedDenyEl = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const preventedDenyPromise = oneEvent(preventedDenyEl, 'lr-deny-request');
    preventedDenyEl.addEventListener('lr-deny-request', (e) => e.preventDefault(), { once: true });
    (preventedDenyEl.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    const preventedDenyEvent = await preventedDenyPromise;
    expect(preventedDenyEvent.cancelable, 'lr-deny-request must be cancelable').to.equal(true);
    expect(preventedDenyEvent.defaultPrevented).to.equal(true);
    await preventedDenyEl.updateComplete;
    expect(preventedDenyEl.decision).to.equal(null);
    expect(preventedDenyEl.pendingAction).to.equal('deny');
  });

  it('shows loading on the pending button and disables the other one', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    el.addEventListener('lr-approve-request', (e) => e.preventDefault());
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    const deny = el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton;
    const approve = el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
    expect(approve.loading).to.be.true;
    expect(approve.disabled).to.be.false;
    expect(deny.loading).to.be.false;
    expect(deny.disabled).to.be.true;
  });

  it('finalizes normally when the host sets .decision after preventDefault()', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    el.addEventListener('lr-approve-request', (e) => e.preventDefault());
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('approve');

    el.decision = 'approved';
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="approve-button"]')) == null).to.be.true;
    expect((el.shadowRoot!.querySelector('[part="deny-button"]')) == null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="status"]')!.textContent!.trim()).to.equal('Approved');
  });

  it('bounces back to the undecided, both-buttons-enabled state when pending is reset to null', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    el.addEventListener('lr-deny-request', (e) => e.preventDefault());
    (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('deny');

    el.pendingAction = null;
    await el.updateComplete;
    const deny = el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton;
    const approve = el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
    expect(deny.loading).to.be.false;
    expect(deny.disabled).to.be.false;
    expect(approve.loading).to.be.false;
    expect(approve.disabled).to.be.false;
    expect(el.decision).to.equal(null);
  });

  it('defaults pending to null and leaves the synchronous decide() path unchanged when never touched', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    expect(el.pendingAction).to.equal(null);
    const approvePromise = oneEvent(el, 'lr-approve-request');
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await approvePromise;
    await el.updateComplete;
    expect(el.decision).to.equal('approved');
    expect(el.pendingAction).to.equal(null);
  });

  it('is accessible while a decision is pending (loading + disabled lr-button still expose a valid name/state)', async () => {
    const el = (await fixture(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`)) as LyraConfirmBar;
    el.addEventListener('lr-approve-request', (e) => e.preventDefault());
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    // Prove the pending state actually landed before checking accessibility -- otherwise this
    // would pass vacuously against the ordinary undecided render.
    expect(el.pendingAction).to.equal('approve');
    expect((el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).loading).to.be.true;
    await expect(el).to.be.accessible();
  });

  it('a listener that vetoes and clears pending itself synchronously wins over the built-in fallback', async () => {
    // Regression: decide() used to dispatch lr-approve-request/lr-deny-request synchronously, then unconditionally
    // overwrite `pending` with its own built-in value -- clobbering whatever a synchronous listener
    // had just set (e.g. a listener that resolves out of band and bounces pending straight back to
    // null instead of ever wanting the loading/disabled pending presentation).
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    el.addEventListener('lr-approve-request', (e) => {
      e.preventDefault();
      el.pendingAction = null;
    });
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal(null);
    expect(el.decision).to.equal(null);
    // Both controls stay enabled and interactive -- the built-in pending presentation never landed.
    const deny = el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton;
    const approve = el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
    expect(deny.disabled).to.be.false;
    expect(approve.disabled).to.be.false;
    expect(approve.loading).to.be.false;
  });

  it('a listener that vetoes and finalizes the decision itself synchronously wins over the built-in fallback', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    el.addEventListener('lr-deny-request', (e) => {
      e.preventDefault();
      el.decision = 'denied';
    });
    (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    await el.updateComplete;
    expect(el.decision).to.equal('denied');
    expect(el.pendingAction).to.equal(null);
    expect((el.shadowRoot!.querySelector('[part="deny-button"]')) == null).to.be.true;
    expect((el.shadowRoot!.querySelector('[part="approve-button"]')) == null).to.be.true;
  });

  it('hands focus to [part="status"] when entering the pending state, never dropping it to <body>', async () => {
    // `?loading` on the just-activated button makes lr-button's internal native <button> genuinely
    // `disabled`, and the browser blurs a focused element the moment it becomes disabled. Keyboard
    // activation (Tab, then Enter/Space) always leaves that button focused when `decide()` runs, so
    // without an explicit handoff the user is silently dropped to <body> for the whole duration of
    // the host's async work -- contradicting the component's own documented focus contract.
    for (const which of ['approve', 'deny'] as const) {
      const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
      el.addEventListener(which === 'approve' ? 'lr-approve-request' : 'lr-deny-request', (e) => e.preventDefault());
      const button = el.shadowRoot!.querySelector(`[part="${which}-button"]`) as LyraButton;
      button.focus();
      await el.updateComplete;
      button.click();
      await el.updateComplete;

      expect(el.pendingAction, `${which} entered the pending state`).to.equal(
        which,
      );
      const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
      expect(
        el.shadowRoot!.activeElement === status,
        `${which} moved focus to [part="status"], not <body>`,
      ).to.equal(true);
      expect(document.activeElement === el, `${which} kept focus inside the component`).to.equal(true);
    }
  });
});

describe('disabled', () => {
  it('defaults to false and reflects it as an attribute when set', async () => {
    const plain = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    expect(plain.disabled).to.be.false;
    expect(plain.hasAttribute('disabled')).to.be.false;

    const el = (await fixture(html`<lr-confirm-bar disabled></lr-confirm-bar>`)) as LyraConfirmBar;
    expect(el.disabled).to.be.true;
    expect(el.hasAttribute('disabled')).to.be.true;
  });

  it('forwards disabled to both the Deny and Approve lr-buttons', async () => {
    const el = (await fixture(html`<lr-confirm-bar disabled></lr-confirm-bar>`)) as LyraConfirmBar;
    const deny = el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton;
    const approve = el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
    expect(deny.disabled).to.be.true;
    expect(approve.disabled).to.be.true;
  });

  it('blocks the approve path: clicking Approve fires no lr-approve-request and leaves decision unset', async () => {
    const el = (await fixture(html`<lr-confirm-bar disabled></lr-confirm-bar>`)) as LyraConfirmBar;
    let fired = false;
    el.addEventListener('lr-approve-request', () => (fired = true));
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    expect(fired).to.be.false;
    expect(el.decision).to.equal(null);
  });

  it('blocks the deny path: clicking Deny fires no lr-deny-request and leaves decision unset', async () => {
    const el = (await fixture(html`<lr-confirm-bar disabled></lr-confirm-bar>`)) as LyraConfirmBar;
    let fired = false;
    el.addEventListener('lr-deny-request', () => (fired = true));
    (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    await el.updateComplete;
    expect(fired).to.be.false;
    expect(el.decision).to.equal(null);
  });

  it('is still accessible while disabled', async () => {
    const el = (await fixture(html`<lr-confirm-bar disabled tool-name="run_shell"></lr-confirm-bar>`)) as LyraConfirmBar;
    await expect(el).to.be.accessible();
  });
});

describe('waitUntil (deferred decisions)', () => {
  /** A promise whose settlement this test controls, so no timer or fake clock is involved. */
  function deferred(): {
    promise: Promise<void>;
    resolve: () => void;
    reject: (reason?: unknown) => void;
  } {
    let resolve!: () => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, reject, resolve };
  }

  for (const rejects of [false, true]) {
    it(`keeps a retried approval pending when the previous deferral ${rejects ? 'rejects' : 'resolves'}`, async () => {
      const el = await fixture<LyraConfirmBar>(html`<lr-confirm-bar></lr-confirm-bar>`);
      let settle!: () => void;
      const work = new Promise<void>((resolve, reject) => { settle = rejects ? () => reject(new Error('retired')) : resolve; });
      el.addEventListener('lr-approve-request', event => event.detail.waitUntil(work), { once: true });
      el.shadowRoot!.querySelector<LyraButton>('[part="approve-button"]')!.click();
      expect(el.pendingAction).to.equal('approve');
      el.pendingAction = null;
      await el.updateComplete;
      el.addEventListener('lr-approve-request', event => event.preventDefault(), { once: true });
      el.shadowRoot!.querySelector<LyraButton>('[part="approve-button"]')!.click();
      expect(el.pendingAction).to.equal('approve');
      settle();
      await Promise.allSettled([work]);
      await el.updateComplete;
      expect(el.pendingAction).to.equal('approve');
      expect(el.decision).to.equal(null);
    });
  }

  it('lr-approve-request\'s detail carries waitUntil; calling it holds the bar pending with no preventDefault()', async () => {
    const el = (await fixture(html`<lr-confirm-bar .args=${{ x: 1 }}></lr-confirm-bar>`)) as LyraConfirmBar;
    const work = deferred();
    let sawArgs: unknown;
    el.addEventListener('lr-approve-request', (event) => {
      const detail = (event as CustomEvent<{ args: unknown; waitUntil: (p: Promise<unknown>) => void }>).detail;
      sawArgs = detail.args;
      detail.waitUntil(work.promise);
    });
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;

    expect(sawArgs).to.deep.equal({ x: 1 });
    expect(el.pendingAction, 'waitUntil() alone enters the pending state').to.equal('approve');
    expect(el.decision, 'and does not finalize yet').to.equal(null);
    const approve = el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
    const deny = el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton;
    expect(approve.loading, 'the awaited action shows loading').to.equal(true);
    expect(deny.disabled, 'the other action is disabled meanwhile').to.equal(true);

    // Set up before the settlement it waits on. lr-decision-settled is also the answer to "when is
    // the decided state really finished?" -- awaiting one updateComplete after the promise is not,
    // because the promise chain and Lit's own update queue interleave.
    const settled = oneEvent(el, 'lr-decision-settled');
    work.resolve();
    await settled;
    expect(el.decision, 'resolution finalizes the decision').to.equal('approved');
    expect(el.pendingAction, 'and clears pending').to.equal(null);
    expect(
      el.shadowRoot!.querySelector('[part="status"]')!.textContent!.trim(),
    ).to.equal('Approved');
  });

  it('lr-deny-request\'s detail carries waitUntil too, and a rejection bounces the bar back to undecided', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const work = deferred();
    el.addEventListener('lr-deny-request', (event) => {
      (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil(work.promise);
    });
    (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('deny');

    work.reject(new Error('network down'));
    await work.promise.catch(() => undefined);
    await el.updateComplete;
    await el.updateComplete;
    expect(el.decision, 'a rejection never finalizes').to.equal(null);
    expect(el.pendingAction, 'a rejection restores the undecided state').to.equal(null);
    const deny = el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton;
    const approve = el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
    expect(deny.loading).to.equal(false);
    expect(deny.disabled).to.equal(false);
    expect(approve.disabled).to.equal(false);
  });

  it('waits for every waitUntil() a dispatch collected, not just the first', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const first = deferred();
    const second = deferred();
    el.addEventListener('lr-approve-request', (event) => {
      (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil(first.promise);
    });
    el.addEventListener('lr-approve-request', (event) => {
      (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil(second.promise);
    });
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('approve');

    first.resolve();
    await first.promise;
    await el.updateComplete;
    expect(el.decision, 'one of two settled is not settled').to.equal(null);
    expect(el.pendingAction).to.equal('approve');

    second.resolve();
    await second.promise;
    await el.updateComplete;
    expect(el.decision).to.equal('approved');
  });

  it('a listener that vetoes and writes pending itself still wins over waitUntil\'s bookkeeping', async () => {
    // The VetoWriteGuard contract, unchanged by waitUntil: emit() is synchronous, so a listener
    // that resolves the decision out of band owns it. Tracking the write (not the value) is what
    // makes `pending = null` -- value-identical to "untouched" -- detectable.
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const work = deferred();
    el.addEventListener('lr-approve-request', (event) => {
      event.preventDefault();
      (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil(work.promise);
      el.pendingAction = null;
    });
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    expect(el.pendingAction, 'the listener\'s own write survives').to.equal(null);
    expect(el.decision).to.equal(null);

    work.resolve();
    await work.promise;
    await el.updateComplete;
    expect(el.decision, 'and the settlement never clobbers it').to.equal(null);
    expect(el.pendingAction).to.equal(null);
  });

  it('absorbs a waitUntil promise whose rejection the listener\'s own resolution made irrelevant', async () => {
    // The listener wins outright, so the bar deliberately applies no bookkeeping to the promise it
    // was handed -- but it did accept it, and `Promise.resolve(p)` on a native promise hands back
    // that same object, so dropping it with nothing attached turns its rejection into an unhandled
    // rejection in the host page. Nothing in this test may attach its own handler to `work.promise`
    // for the same reason: doing so would mark it handled and hide the defect.
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const work = deferred();
    const unhandled: string[] = [];
    const onUnhandled = (event: PromiseRejectionEvent): void => {
      unhandled.push(String((event.reason as Error | undefined)?.message));
      event.preventDefault();
    };
    window.addEventListener('unhandledrejection', onUnhandled);
    try {
      el.addEventListener('lr-approve-request', (event) => {
        event.preventDefault();
        (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil(work.promise);
        el.decision = 'approved';
      });
      (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
      await el.updateComplete;
      expect(el.decision, 'the listener still owns the outcome').to.equal('approved');

      work.reject(new Error('dropped deferral'));
      // `unhandledrejection` is only reported once the microtask queue has drained, so a macrotask
      // turn is the earliest point at which its absence is evidence rather than timing.
      // wait-reason: asserting no unhandledrejection is reported (see above)
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(unhandled, 'the dropped promise is absorbed, not leaked').to.deep.equal([]);
      expect(el.decision).to.equal('approved');
      expect(el.pendingAction).to.equal(null);
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
    }
  });

  it('a host that finalizes the decision itself while the promise is in flight is not overwritten', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const work = deferred();
    el.addEventListener('lr-deny-request', (event) => {
      (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil(work.promise);
    });
    (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    await el.updateComplete;
    el.decision = 'approved';
    await el.updateComplete;

    work.reject(new Error('too late'));
    await work.promise.catch(() => undefined);
    await el.updateComplete;
    expect(el.decision, 'the host-set decision stands').to.equal('approved');
    expect(el.pendingAction).to.equal(null);
  });

  it('waitUntil() called after the dispatch is a no-op, not a retroactive pending state', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    let late: ((p: Promise<unknown>) => void) | undefined;
    el.addEventListener('lr-approve-request', (event) => {
      late = (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil;
    });
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    expect(el.decision, 'no waitUntil during dispatch: the synchronous path is unchanged').to.equal('approved');

    const work = deferred();
    late!(work.promise);
    await el.updateComplete;
    expect(el.decision).to.equal('approved');
    expect(el.pendingAction).to.equal(null);
  });

  it('hands focus to [part="status"] when waitUntil() enters the pending state', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const work = deferred();
    el.addEventListener('lr-approve-request', (event) => {
      (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil(work.promise);
    });
    const approve = el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
    approve.focus();
    await el.updateComplete;
    approve.click();
    await el.updateComplete;
    expect(
      el.shadowRoot!.activeElement?.getAttribute('part'),
      'the loading button becomes disabled, so focus must be handed over first',
    ).to.equal('status');
    work.resolve();
    await work.promise;
  });

  it('restores focus to the action\'s own control when a rejection bounces the bar back', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const work = deferred();
    el.addEventListener('lr-deny-request', (event) => {
      (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil(work.promise);
    });
    const deny = el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton;
    deny.focus();
    await el.updateComplete;
    deny.click();
    await el.updateComplete;

    work.reject(new Error('nope'));
    await work.promise.catch(() => undefined);
    await el.updateComplete;
    await el.updateComplete;
    expect(el.pendingAction).to.equal(null);
    expect(
      el.shadowRoot!.activeElement?.getAttribute('part'),
      'the retryable control gets focus back, not the status text',
    ).to.equal('deny-button');
  });

  it('is accessible while a waitUntil() decision is in flight', async () => {
    const el = (await fixture(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`)) as LyraConfirmBar;
    const work = deferred();
    el.addEventListener('lr-approve-request', (event) => {
      (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil(work.promise);
    });
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    expect(el.pendingAction, 'sanity: the pending state actually landed').to.equal('approve');
    await expect(el).to.be.accessible();
    work.resolve();
    await work.promise;
  });

  it('does not throw when the promise settles after the bar was removed from the document', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const work = deferred();
    el.addEventListener('lr-approve-request', (event) => {
      (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil(work.promise);
    });
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    el.remove();
    work.resolve();
    await work.promise;
    await el.updateComplete;
    expect(el.decision, 'the decision still settles for a re-attached bar').to.equal('approved');
  });
});

describe('lr-decision-settled', () => {
  it('fires after the status render, non-cancelable, with the decision in its detail', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const settledPromise = oneEvent(el, 'lr-decision-settled');
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    const settled = await settledPromise;
    expect(settled.detail).to.deep.equal({ decision: 'approved' });
    expect(settled.cancelable, 'a settled notification is never a veto point').to.equal(false);
    expect(settled.bubbles).to.equal(true);
    expect(settled.composed).to.equal(true);
    expect(
      el.shadowRoot!.querySelector('[part="status"]')!.textContent!.trim(),
      'the status has already rendered when the event fires',
    ).to.equal('Approved');
  });

  it('fires for a host-set decision too, so an unmounting host has one signal for every path', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const settledPromise = oneEvent(el, 'lr-decision-settled');
    el.decision = 'denied';
    const settled = await settledPromise;
    expect(settled.detail).to.deep.equal({ decision: 'denied' });
  });

  it('does not fire for a decision supplied in the initial markup', async () => {
    const el = (await fixture(html`<lr-confirm-bar decision="approved"></lr-confirm-bar>`)) as LyraConfirmBar;
    let fired = false;
    el.addEventListener('lr-decision-settled', () => {
      fired = true;
    });
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(fired, 'mounting an already-decided bar announces nothing and settles nothing').to.equal(false);
  });

  it('fires once a waitUntil() promise resolves, after the pending state has cleared', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    let resolveWork!: () => void;
    const work = new Promise<void>((resolve) => {
      resolveWork = resolve;
    });
    el.addEventListener('lr-approve-request', (event) => {
      (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil(work);
    });
    const settledPromise = oneEvent(el, 'lr-decision-settled');
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    resolveWork();
    const settled = await settledPromise;
    expect(settled.detail).to.deep.equal({ decision: 'approved' });
    expect(el.pendingAction).to.equal(null);
  });
});

describe('returnFocusTo', () => {
  async function barWithTrigger(): Promise<{
    back: HTMLButtonElement;
    el: LyraConfirmBar;
  }> {
    const wrapper = (await fixture(html`
      <div>
        <button type="button" id="back">Back</button>
        <lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>
      </div>
    `)) as HTMLElement;
    return {
      back: wrapper.querySelector('#back') as HTMLButtonElement,
      el: wrapper.querySelector('lr-confirm-bar') as LyraConfirmBar,
    };
  }

  it('defaults to null and is a property, never an attribute', async () => {
    const { back, el } = await barWithTrigger();
    // Compared as a boolean: the property's type admits an element, and chai serializing a live node
    // as `actual` hangs the whole file until the watchdog.
    expect(el.returnFocusTo === null, 'unset by default').to.equal(true);
    el.returnFocusTo = back;
    await el.updateComplete;
    expect(el.hasAttribute('returnfocusto'), 'an element reference is never reflected').to.equal(false);
    expect(el.hasAttribute('return-focus-to')).to.equal(false);
  });

  it('left unset, the decided bar still parks focus on [part="status"] exactly as before', async () => {
    const { el } = await barWithTrigger();
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    expect(el.shadowRoot!.activeElement!.getAttribute('part')).to.equal('status');
  });

  it('returns focus to the host-named element after Approve', async () => {
    const { back, el } = await barWithTrigger();
    el.returnFocusTo = back;
    const approve = el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
    approve.focus();
    await el.updateComplete;
    approve.click();
    expect(document.activeElement === back, 'focus went back to the host\'s named control').to.equal(true);
    expect(
      el.shadowRoot!.activeElement === null,
      'and not to the bar\'s own status part',
    ).to.equal(true);
  });

  it('returns focus to the host-named element after Deny', async () => {
    const { back, el } = await barWithTrigger();
    el.returnFocusTo = back;
    (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    expect(document.activeElement === back).to.equal(true);
  });

  it('accepts a thunk, resolved at the moment the decision lands', async () => {
    const { back, el } = await barWithTrigger();
    let resolved = 0;
    el.returnFocusTo = () => {
      resolved += 1;
      return back;
    };
    expect(resolved, 'the thunk is not called just by assigning it').to.equal(0);
    (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    expect(resolved).to.equal(1);
    expect(document.activeElement === back).to.equal(true);
  });

  it('returns focus when a pending decision is finalized externally', async () => {
    const { back, el } = await barWithTrigger();
    el.returnFocusTo = back;
    el.addEventListener('lr-approve-request', (event) => event.preventDefault(), { once: true });
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('approve');
    el.decision = 'approved';
    await el.updateComplete;
    expect(document.activeElement === back).to.equal(true);
  });

  it('leaves a replacement proposal undecided when focus returns after a deferred approval', async () => {
    const { back, el } = await barWithTrigger();
    let resolveWork!: () => void;
    const work = new Promise<void>((resolve) => { resolveWork = resolve; });
    let settlements = 0;
    el.addEventListener('lr-approve-request', (event) => { event.detail.waitUntil(work); });
    el.addEventListener('lr-decision-settled', () => { settlements += 1; });
    el.returnFocusTo = () => {
      el.toolName = 'replacement';
      return back;
    };
    el.shadowRoot!.querySelector<LyraButton>('[part="approve-button"]')!.click();
    await el.updateComplete;
    expect(el.pendingAction).to.equal('approve');
    resolveWork();
    await work;
    await nextFrame();
    await el.updateComplete;
    expect(el.toolName).to.equal('replacement');
    expect(el.pendingAction).to.equal(null);
    expect(el.decision).to.equal(null);
    expect(settlements).to.equal(0);
  });

  it('returns focus when a waitUntil() promise resolves', async () => {
    const { back, el } = await barWithTrigger();
    el.returnFocusTo = back;
    let resolveWork!: () => void;
    const work = new Promise<void>((resolve) => {
      resolveWork = resolve;
    });
    el.addEventListener('lr-deny-request', (event) => {
      (event as CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>).detail.waitUntil(work);
    });
    (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    await el.updateComplete;
    const settled = oneEvent(el, 'lr-decision-settled');
    resolveWork();
    await settled;
    expect(el.decision).to.equal('denied');
    expect(document.activeElement === back).to.equal(true);
  });

  it('skips an inert return target and falls back to [part="status"]', async () => {
    // An inert element refuses focus() silently, so a chain that does not check would strand the
    // user on <body> at exactly the moment a decision was announced.
    const { back, el } = await barWithTrigger();
    back.inert = true;
    el.returnFocusTo = back;
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    expect(document.activeElement === back, 'the inert target never takes focus').to.equal(false);
    expect(el.shadowRoot!.activeElement!.getAttribute('part')).to.equal('status');
  });

  it('skips a return target that no longer exists and falls back to [part="status"]', async () => {
    const { back, el } = await barWithTrigger();
    el.returnFocusTo = back;
    back.remove();
    (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    expect(el.shadowRoot!.activeElement!.getAttribute('part')).to.equal('status');
  });

  it('skips a thunk that returns null and falls back to [part="status"]', async () => {
    const { el } = await barWithTrigger();
    el.returnFocusTo = () => null;
    (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    expect(el.shadowRoot!.activeElement!.getAttribute('part')).to.equal('status');
  });

  it('invokes returnFocusTo only once for a synchronous click commit and still hands off on direct decision writes', async () => {
    const { back, el } = await barWithTrigger();
    const parent = el.parentElement!;
    back.inert = true;
    let calls = 0;
    el.returnFocusTo = () => {
      calls += 1;
      return back;
    };
    const approve = el.shadowRoot!.querySelector<LyraButton>('[part="approve-button"]')!;
    approve.focus();
    await el.updateComplete;
    approve.click();
    expect(calls).to.equal(1);
    await el.updateComplete;
    expect(calls, 'willUpdate skips duplicate focus handoff after synchronous click').to.equal(1);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('status');

    el.remove();
    parent.append(el);
    el.decision = null;
    await el.updateComplete;
    back.inert = false;
    calls = 0;
    const retryApprove = el.shadowRoot!.querySelector<LyraButton>('[part="approve-button"]')!;
    await retryApprove.updateComplete;
    retryApprove.focus();
    el.decision = 'approved';
    await el.updateComplete;
    expect(calls).to.equal(1);
    expect(document.activeElement === back).to.equal(true);
  });

  it('is accessible with a return target set, before and after the decision', async () => {
    const { back, el } = await barWithTrigger();
    el.returnFocusTo = back;
    await expect(el).to.be.accessible();
    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('returns focus under dir="rtl" exactly as it does under ltr', async () => {
    const wrapper = (await fixture(html`
      <div dir="rtl">
        <button type="button" id="back-rtl">Back</button>
        <lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-confirm-bar') as LyraConfirmBar;
    const back = wrapper.querySelector('#back-rtl') as HTMLButtonElement;
    el.returnFocusTo = back;
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    expect(document.activeElement === back).to.equal(true);
  });
});
