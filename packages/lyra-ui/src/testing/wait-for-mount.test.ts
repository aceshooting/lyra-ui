import { expect } from '@open-wc/testing';
import { toast } from '../components/overlays/toast/toaster.js';
import { waitForLyraElement, waitForToast } from './wait-for-mount.js';

const TOAST_ITEM_TAG = 'lr-toast-item';

let probeCounter = 0;
/** A fresh, never-before-registered tag name so each test can `customElements.define()` it without
 *  colliding with another test's registration (a tag can only ever be defined once per registry). */
function nextProbeTag(): string {
  probeCounter += 1;
  return `wait-for-mount-probe-${probeCounter}`;
}

const mountedProbes: Element[] = [];
function mountProbe(tagName: string, text = ''): HTMLElement {
  const el = document.createElement(tagName);
  el.textContent = text;
  document.body.appendChild(el);
  mountedProbes.push(el);
  return el;
}

afterEach(() => {
  for (const el of mountedProbes.splice(0)) el.remove();
});

describe('waitForLyraElement', () => {
  it('rejects with the exception match() throws while waiting, without waiting for the deadline', async () => {
    const boom = new Error('match failed');
    const match = (): boolean => { throw boom; };
    const outcome = (pending: Promise<unknown>): Promise<unknown> => Promise.race([
      pending.then(() => 'resolved', (error: unknown) => (error === boom ? 'match error' : 'other error')),
      new Promise((resolve) => setTimeout(() => resolve('still waiting'), 500)),
    ]);

    const connected = nextProbeTag();
    customElements.define(connected, class extends HTMLElement {});
    const onMutation = outcome(waitForLyraElement(connected, { match, timeoutMs: Infinity }));
    mountProbe(connected);
    expect(await onMutation).to.equal('match error');

    const undefinedYet = nextProbeTag();
    mountProbe(undefinedYet);
    const onUpgrade = outcome(waitForLyraElement(undefinedYet, { match, timeoutMs: Infinity }));
    customElements.define(undefinedYet, class extends HTMLElement {});
    expect(await onUpgrade).to.equal('match error');
  });

  it('resolves immediately when a connected, already-upgraded match already exists', async () => {
    const tagName = nextProbeTag();
    customElements.define(tagName, class extends HTMLElement {});
    mountProbe(tagName, 'already here');

    const found = await waitForLyraElement(tagName);

    expect(found.textContent).to.equal('already here');
  });

  it('resolves once a connected-but-undefined element finishes upgrading, via customElements.whenDefined()', async () => {
    const tagName = nextProbeTag();
    mountProbe(tagName, 'pending upgrade');

    const pending = waitForLyraElement(tagName);
    // Give the initial synchronous scan a turn to (not) resolve before the tag is ever defined --
    // proves this isn't resolving on connection alone.
    await new Promise((resolve) => setTimeout(resolve, 0));
    customElements.define(tagName, class extends HTMLElement {});

    const found = await pending;
    expect(found.textContent).to.equal('pending upgrade');
  });

  it('resolves once a matching element is connected later, ignoring a same-tag element that fails match()', async () => {
    const tagName = nextProbeTag();
    customElements.define(tagName, class extends HTMLElement {});
    mountProbe(tagName, 'wrong one');

    const pending = waitForLyraElement<HTMLElement>(tagName, {
      match: (el) => el.textContent === 'right one',
    });
    setTimeout(() => mountProbe(tagName, 'right one'), 10);

    const found = await pending;
    expect(found.textContent).to.equal('right one');
  });

  it('rejects with a descriptive, bounded-timeout error when nothing ever matches the selector', async () => {
    const tagName = nextProbeTag();
    let error: unknown;
    try {
      await waitForLyraElement(tagName, { timeoutMs: 50 });
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(Error);
    const message = (error as Error).message;
    expect(message).to.contain('50ms');
    expect(message).to.contain(tagName);
    expect(message).to.contain('no element ever matched');
  });

  it('rejects with a descriptive error naming match() when candidates exist but none pass it', async () => {
    const tagName = nextProbeTag();
    customElements.define(tagName, class extends HTMLElement {});
    mountProbe(tagName, 'never matches');

    let error: unknown;
    try {
      await waitForLyraElement<HTMLElement>(tagName, {
        timeoutMs: 50,
        match: () => false,
      });
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(Error);
    const message = (error as Error).message;
    expect(message).to.contain('found 1 element');
    expect(message).to.contain('match()');
  });
  it('names the missing upgrade when candidates exist, no match() is given and the tag is never defined', async () => {
    const tagName = nextProbeTag();
    mountProbe(tagName, 'never upgraded');

    let error: unknown;
    try {
      await waitForLyraElement(tagName, { timeoutMs: 50 });
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(Error);
    const message = (error as Error).message;
    expect(message).to.contain('found 1 element');
    expect(message).to.contain('finished upgrading');
    expect(message).to.not.contain('match()');
  });

  it('settles once when a pending tag upgrades after another matching element already resolved the wait', async () => {
    const pendingTag = nextProbeTag();
    const readyTag = nextProbeTag();
    customElements.define(readyTag, class extends HTMLElement {});
    mountProbe(pendingTag, 'pending');

    const waiting = waitForLyraElement<HTMLElement>(`${pendingTag}, ${readyTag}`);
    await new Promise((resolve) => setTimeout(resolve, 0));
    mountProbe(readyTag, 'ready');
    const found = await waiting;
    expect(found.localName).to.equal(readyTag);

    customElements.define(pendingTag, class extends HTMLElement {});
    await customElements.whenDefined(pendingTag);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(found.textContent, 'the late upgrade changed nothing').to.equal('ready');
  });

  it('ignores built-in tags without leaking whenDefined rejections and validates timeoutMs', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (event: PromiseRejectionEvent): void => {
      event.preventDefault();
      unhandled.push(event.reason);
    };
    window.addEventListener('unhandledrejection', onUnhandled);
    try {
      const box = document.createElement('div');
      box.className = 'wait-for-mount-builtin-probe';
      document.body.appendChild(box);
      mountedProbes.push(box);

      let timedOut: unknown;
      try {
        await waitForLyraElement('.wait-for-mount-builtin-probe', { timeoutMs: 25 });
      } catch (caught) {
        timedOut = caught;
      }
      expect(timedOut).to.be.instanceOf(Error);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(unhandled.length).to.equal(0);

      for (const invalid of [-1, Number.NaN, Number.NEGATIVE_INFINITY]) {
        let rangeError: unknown;
        try {
          await waitForLyraElement(nextProbeTag(), { timeoutMs: invalid });
        } catch (caught) {
          rangeError = caught;
        }
        expect(rangeError).to.be.instanceOf(RangeError);
      }
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
    }
  });

  it('uses scoped registries, deduplicates whenDefined watches across mutations, and stays settled after timeout', async () => {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    document.body.appendChild(host);
    mountedProbes.push(host);

    const tagName = nextProbeTag();
    const child = document.createElement(tagName);
    shadow.appendChild(child);

    let whenDefinedCalls = 0;
    let resolveDefined!: (ctor: CustomElementConstructor) => void;
    const registry = {
      get(): CustomElementConstructor | undefined {
        return undefined;
      },
      whenDefined(): Promise<CustomElementConstructor> {
        whenDefinedCalls += 1;
        return new Promise<CustomElementConstructor>((resolve) => {
          resolveDefined = resolve;
        });
      },
    } as unknown as CustomElementRegistry;
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });

    let matchCallsAfterTimeout = 0;
    let timedOut = false;
    try {
      const pending = waitForLyraElement(tagName, {
        root: shadow,
        timeoutMs: 30,
        match: () => {
          if (timedOut) matchCallsAfterTimeout += 1;
          return true;
        },
      });
      child.setAttribute('data-step', '1');
      child.setAttribute('data-step', '2');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(whenDefinedCalls).to.equal(1);

      let error: unknown;
      try {
        await pending;
      } catch (caught) {
        error = caught;
      }
      timedOut = true;
      expect(error).to.be.instanceOf(Error);

      resolveDefined(HTMLElement);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(matchCallsAfterTimeout).to.equal(0);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('observes and upgrades through the realm that owns the root', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    mountedProbes.push(frame);
    const view = frame.contentWindow as Window & typeof globalThis;
    const frameDocument = frame.contentDocument!;
    const NativeObserver = view.MutationObserver;
    let observers = 0;
    view.MutationObserver = class extends NativeObserver {
      constructor(callback: MutationCallback) {
        super(callback);
        observers += 1;
      }
    };
    const tagName = nextProbeTag();
    const pending = waitForLyraElement(tagName, { root: frameDocument });
    const el = frameDocument.createElement(tagName);
    el.textContent = 'in the frame';
    frameDocument.body.append(el);
    await new Promise((resolve) => setTimeout(resolve, 0));
    view.customElements.define(tagName, class extends view.HTMLElement {});
    const found = await pending;
    expect(found.textContent).to.equal('in the frame');
    expect(observers, 'observer built in the frame realm').to.equal(1);
    expect(customElements.get(tagName), 'defined only in the frame').to.equal(undefined);
  });

  it('supports an infinite timeout without scheduling a deadline', async () => {
    const tagName = nextProbeTag();
    mountProbe(tagName, 'eventual');
    const pending = waitForLyraElement(tagName, { timeoutMs: Infinity });
    await new Promise((resolve) => setTimeout(resolve, 20));
    customElements.define(tagName, class extends HTMLElement {});
    const found = await pending;
    expect(found.textContent).to.equal('eventual');
  });
});

describe('waitForToast', () => {
  it('resolves a fire-and-forget toast() call made before its lazy import settles', async () => {
    toast('Saved via wait-for-mount');

    // toast() registers lr-toast/lr-toast-item through a dynamic import() -- guaranteed to still
    // be pending immediately after the call returns (dynamic import never settles synchronously),
    // so nothing has mounted yet.
    expect(document.querySelectorAll(TOAST_ITEM_TAG).length).to.equal(0);

    const item = await waitForToast('Saved via wait-for-mount');

    expect(item.textContent?.trim()).to.equal('Saved via wait-for-mount');
    expect(item.isConnected).to.be.true;
    item.remove();
  });

  it('matches by predicate across multiple concurrent toasts', async () => {
    toast('First toast');
    toast('Second toast');

    const item = await waitForToast((el) => (el.textContent ?? '').includes('Second'));

    expect(item.textContent?.trim()).to.equal('Second toast');
    document.querySelectorAll(TOAST_ITEM_TAG).forEach((el) => el.remove());
  });

  it('rejects with a descriptive, bounded-timeout error when no toast ever matches', async () => {
    let error: unknown;
    try {
      await waitForToast('text nobody ever toasts', { timeoutMs: 50 });
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(Error);
    const message = (error as Error).message;
    expect(message).to.contain('50ms');
    expect(message).to.contain(TOAST_ITEM_TAG);
  });
});
