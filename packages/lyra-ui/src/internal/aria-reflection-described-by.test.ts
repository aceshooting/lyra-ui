import { expect, fixture, html } from '@open-wc/testing';
import { highestReachableWindow } from './a11y.js';
import {
  registerDescriptionBaselineUpdater,
  syncAriaDescribedByElements,
  updateDescriptionBaseline,
} from './aria-reflection.js';

type Reflected = HTMLElement & {
  ariaDescribedByElements?: Element[] | null;
};

// Kept in its own file, separate from the aria-controls regression coverage in
// aria-reflection.test.ts: exercising both ariaControlsElements and ariaDescribedByElements
// element-reference reflection against the same page has been observed to make this headless
// browser's accessibility tree bookkeeping pathologically slow, unrelated to this library's own
// logic. One relationship kind per file keeps the suite fast and deterministic.
describe('aria-reflection: stale idref retargeting (aria-describedby)', () => {
  it('clears ariaDescribedByElements when a resolving id is replaced by one that no longer resolves', async function () {
    if (!('ariaDescribedByElements' in HTMLElement.prototype)) this.skip();
    const root = await fixture<HTMLElement>(html`
      <div><button></button><span id="desc-one"></span></div>
    `);
    const target = root.querySelector<Reflected>('button')!;

    const firstResolved = syncAriaDescribedByElements(root, target, 'desc-one');
    const secondResolved = syncAriaDescribedByElements(root, target, 'desc-missing');

    expect(firstResolved).to.equal(true);
    expect(secondResolved).to.equal(false);
    expect(target.ariaDescribedByElements === null).to.equal(true);
  });

  it('keeps ariaDescribedByElements cleared across a further unresolved idref update', async function () {
    if (!('ariaDescribedByElements' in HTMLElement.prototype)) this.skip();
    const root = await fixture<HTMLElement>(html`
      <div><button></button><span id="desc-two"></span></div>
    `);
    const target = root.querySelector<Reflected>('button')!;

    syncAriaDescribedByElements(root, target, 'desc-two');
    syncAriaDescribedByElements(root, target, 'gone-once');
    syncAriaDescribedByElements(root, target, 'gone-twice');
    expect(target.ariaDescribedByElements === null).to.equal(true);
  });

  it('forwards deduplicated host ariaDescribedByElements when the host attribute is empty', async function () {
    if (!('ariaDescribedByElements' in HTMLElement.prototype)) this.skip();
    const root = await fixture<HTMLElement>(html`
      <div>
        <div id="host"></div>
        <span id="hint-a">First hint</span>
        <span id="hint-b">Second hint</span>
      </div>
    `);
    const host = root.querySelector<Reflected>('#host')!;
    const control = document.createElement('button') as Reflected;
    host.attachShadow({ mode: 'open' }).append(control);
    const hintA = root.querySelector<HTMLElement>('#hint-a')!;
    const hintB = root.querySelector<HTMLElement>('#hint-b')!;

    host.ariaDescribedByElements = [hintA, hintB, hintA];
    expect(host.getAttribute('aria-describedby')).to.equal('');

    const resolved = syncAriaDescribedByElements(host, control, host.getAttribute('aria-describedby'));
    expect(resolved).to.equal(true);
    expect((control.ariaDescribedByElements ?? []).map((element) => element.id)).to.deep.equal([
      'hint-a',
      'hint-b',
    ]);

    host.ariaDescribedByElements = [];
    const cleared = syncAriaDescribedByElements(host, control, host.getAttribute('aria-describedby'));
    expect(cleared).to.equal(false);
    expect(control.ariaDescribedByElements === null).to.equal(true);
  });
});

describe('aria-reflection: description baseline updater coordination', () => {
  const UPDATER_KEY = Symbol.for('@aceshooting/lyra-ui.aria-description-baseline-updater.v1');

  it('uses the shared realm host for defaultView-less documents and falls back locally when registration fails', () => {
    const sharedHost = highestReachableWindow(window) as Window & Record<symbol, unknown>;
    const previousDescriptor = Object.getOwnPropertyDescriptor(sharedHost, UPDATER_KEY);
    const previousUpdater = sharedHost[UPDATER_KEY] as
      | ((target: HTMLElement, update: () => void) => void)
      | undefined;

    const detachedDoc = document.implementation.createHTMLDocument('detached-updater');
    const detachedTarget = detachedDoc.createElement('button');
    detachedDoc.body.append(detachedTarget);

    let active = true;
    const calls: string[] = [];
    const trackingUpdater = (target: HTMLElement, update: () => void): void => {
      if (active) calls.push(target.localName);
      update();
    };

    try {
      // Shared realm registration is found even when target.ownerDocument.defaultView is null
      // and no module-local fallback has been registered.
      sharedHost[UPDATER_KEY] = trackingUpdater;
      let ran = false;
      updateDescriptionBaseline(detachedTarget, () => { ran = true; });
      expect(ran).to.equal(true);
      expect(calls).to.deep.equal(['button']);

      // When the shared realm host rejects writes/reads, registration does not throw and uses the local fallback.
      Object.defineProperty(sharedHost, UPDATER_KEY, {
        configurable: true,
        get() {
          throw new TypeError('shared host read blocked');
        },
        set() {
          throw new TypeError('shared host write blocked');
        },
      });
      const fallbackCalls: string[] = [];
      let fallbackActive = true;
      const localUpdater = (target: HTMLElement, update: () => void): void => {
        if (fallbackActive) fallbackCalls.push(target.localName);
        update();
      };
      expect(() => registerDescriptionBaselineUpdater(localUpdater)).to.not.throw();
      let fallbackRan = false;
      updateDescriptionBaseline(detachedTarget, () => { fallbackRan = true; });
      expect(fallbackRan).to.equal(true);
      expect(fallbackCalls).to.deep.equal(['button']);
      fallbackActive = false;
    } finally {
      active = false;
      if (previousDescriptor) {
        Object.defineProperty(sharedHost, UPDATER_KEY, previousDescriptor);
      } else {
        Reflect.deleteProperty(sharedHost, UPDATER_KEY);
      }
      if (previousUpdater) registerDescriptionBaselineUpdater(previousUpdater);
    }
  });

  it('finds the updater on the top window from a child frame for a defaultView-less document', async () => {
    const sharedHost = highestReachableWindow(window) as Window & Record<symbol, unknown>;
    const previousDescriptor = Object.getOwnPropertyDescriptor(sharedHost, UPDATER_KEY);
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const view = iframe.contentWindow! as Window & Record<string, unknown>;
    const calls: string[] = [];
    const ready = new Promise<void>((resolve, reject) => {
      view['reflectionReady'] = resolve;
      view['reflectionFailed'] = () => reject(new Error('could not load aria-reflection in the child frame'));
    });
    try {
      sharedHost[UPDATER_KEY] = (target: HTMLElement, update: () => void): void => {
        calls.push(target.localName);
        update();
      };
      const script = iframe.contentDocument!.createElement('script');
      script.type = 'module';
      script.textContent = `
        import(${JSON.stringify(new URL('./aria-reflection.ts', import.meta.url).href)}).then((reflection) => {
          const inert = document.implementation.createHTMLDocument('detached-updater');
          const target = inert.createElement('button');
          inert.body.append(target);
          reflection.updateDescriptionBaseline(target, () => { window.updateRan = true; });
          window.reflectionReady();
        }, window.reflectionFailed);
      `;
      iframe.contentDocument!.head.append(script);
      await ready;
      expect(Object.hasOwn(view, UPDATER_KEY), 'the child frame has no updater of its own').to.equal(false);
      expect(view['updateRan']).to.equal(true);
      expect(calls).to.deep.equal(['button']);
    } finally {
      iframe.remove();
      if (previousDescriptor) Object.defineProperty(sharedHost, UPDATER_KEY, previousDescriptor);
      else Reflect.deleteProperty(sharedHost, UPDATER_KEY);
    }
  });
});
