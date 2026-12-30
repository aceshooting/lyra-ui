import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { bindAccessibleTextObserver, releaseAccessibleTextReferences } from './accessibility-visibility.js';
import { hostDescriptionReferences, hostLabelReferences, syncAriaControlsElements, syncAriaDescribedByElements } from './aria-reflection.js';
import { formatByteSize } from './bytes.js';
import { resolveCssLength } from './css-length.js';
import { resolveCssTokenLength } from './css-token-length.js';
import { isComposedFocusAvailable, isComposedSubtreeAvailable } from './focus-navigation.js';
import { collectComposedFocusTargets } from './focus-traversal.js';
import { hasIconOnlyDefaultContent } from './icon-only-content.js';
import { resolveListMove } from './list-navigation.js';
import { getLyraLocaleDirection, registerLyraLocale } from './localization-runtime.js';
import { LyraElement } from './lyra-element.js';
import { observeLyraHostAttribute } from './host-attribute-observer.js';
import { observeReducedMotion } from './motion-observer.js';
import { RelativeBreakpointUnitObserver } from './relative-breakpoint-unit-observer.js';
import { suspendLyraModalsFor } from './overlay-manager.js';
import { acquireOverlayRoutingSuspension } from './overlay-stack.js';
import { PngSnapshotController } from './png-snapshot.js';
import { resolveTimeRangeKeyboardTarget } from './range-keyboard-shortcut.js';
import { animateRegistered } from './registered-animation.js';
import { richTextLinkSchemes } from '../components/forms/rich-text-editor/rich-text-sanitize.js';
import { isRtl } from './rtl.js';
import { BoundedResourceCache } from './safe-resource-cache.js';
import { safeFetchUrl } from './safe-url.js';
import { SlottedOverlayController } from './slotted-overlay-controller.js';
import { observeTextSelection } from './text-selection-observer.js';
import { watchThemeChanges } from './theme-watcher.js';
import { restoreLyraLocaleAfterEach } from '../../test/active-locale.js';

/** Replaces one property for the duration of `run`, then puts the original descriptor back. */
async function without<T>(owner: object, key: string, value: unknown, run: () => T | Promise<T>): Promise<T> {
  const original = Object.getOwnPropertyDescriptor(owner, key);
  Object.defineProperty(owner, key, { configurable: true, writable: true, value });
  try { return await run(); } finally {
    if (original) Object.defineProperty(owner, key, original);
    else Reflect.deleteProperty(owner, key);
  }
}

class PlainProbe extends LyraElement {
  override render() { return html`<slot></slot>`; }
}
class OverlayProbe extends LyraElement {
  readonly overlay = new SlottedOverlayController(this, () => this.shadowRoot?.querySelector('slot'));
  override render() { return html`<slot></slot>`; }
}
class UnitProbe extends LyraElement {
  changes = 0;
  readonly units = new RelativeBreakpointUnitObserver(this, () => { this.changes += 1; });
  override render() { return html`<slot></slot>`; }
}
customElements.define('lr-missing-features-probe', PlainProbe);
customElements.define('lr-missing-features-overlay', OverlayProbe);
customElements.define('lr-missing-features-units', UnitProbe);

describe('shared helpers in unusual pages and engines', () => {
  restoreLyraLocaleAfterEach();

  describe('values that mean nothing', () => {
    it('resolves a relative length on an element that has no computed style', () => {
      expect(resolveCssLength('2em', { host: document.createElement('div') })).to.equal(32);
    });

    it('answers no length for expressions the engine rejects or cannot resolve', async () => {
      const host = await fixture<HTMLElement>(html`<div></div>`);
      for (const value of ['calc(1px +)', 'calc(var(--not-defined-anywhere) * 1)', 'min(1s, 2s)']) {
        expect(resolveCssTokenLength(value, { host }), value).to.equal(undefined);
      }
      expect(resolveCssTokenLength('calc(1px + 2px)', { host })).to.equal(3);
      expect(host.childElementCount, 'no probe is left behind').to.equal(0);
    });

    it('keeps a range where it is for a key that asks for no movement', () => {
      const range = { current: 5, lo: 0, hi: 10, reachableMin: 0, reachableMax: 10, step: 1 };
      expect([0, Number.NaN, Number.POSITIVE_INFINITY].map((action) => resolveTimeRangeKeyboardTarget({ ...range, action })))
        .to.deep.equal([undefined, undefined, undefined]);
    });

    it('moves nowhere in a list whose items are all unavailable', () => {
      for (const key of ['ArrowDown', 'ArrowUp']) {
        expect(resolveListMove({ key } as KeyboardEvent, {
          count: 3, current: -1, orientation: 'vertical', wrap: false, clamp: true, backwardFromMissing: 'first', isAvailable: () => false,
        } as never), key).to.equal(null);
      }
    });

    it('allows no link scheme for an unreadable list of schemes', () => {
      expect(richTextLinkSchemes(7 as never).size).to.equal(0);
      expect(richTextLinkSchemes(null).has('https:')).to.equal(true);
    });

    it('writes every byte size with digits in languages that inflect the unit', () => {
      for (const locale of ['ar', 'ru', 'pl', 'cs', 'he', 'fr', 'de', 'lt', 'sl', 'ga', 'cy', 'ja', 'sw', 'ro']) {
        for (const unitDisplay of ['short', 'long', 'narrow'] as const) {
          for (const value of [0, 1, 2, 3, 11, 1500, 2_000_000]) {
            const text = formatByteSize(value, locale, { display: unitDisplay } as never);
            expect([/\p{Nd}/u.test(text), /\p{L}/u.test(text)], `${locale} ${unitDisplay} ${value}: ${text}`).to.deep.equal([true, true]);
          }
        }
      }
    });

    it('trusts an application scheme only when the engine reports the same origin', () => {
      const location = { protocol: 'app:', host: 'shell', origin: 'app://shell' };
      const engine = (origin: string) => class { protocol = 'app:'; host = 'shell'; username = ''; password = ''; origin = origin; } as unknown as typeof URL;
      expect(['null', 'app://shell', 'app://other'].map((origin) => safeFetchUrl('app://shell/a.png', engine(origin), location)))
        .to.deep.equal(['app://shell/a.png', 'app://shell/a.png', null]);
    });
  });

  describe('missing or broken engine features', () => {
    it('clears loads in progress without a way to abort them', async () => {
      await without(globalThis, 'AbortController', undefined, async () => {
        const cache = new BoundedResourceCache<string>(2);
        let finish!: (value: string) => void;
        const lease = cache.acquire('a', () => new Promise<string>((resolve) => { finish = resolve; }));
        const other = cache.acquire('b', () => Promise.resolve('other'));
        await Promise.resolve();
        other.release();
        lease.release();
        expect(() => { cache.invalidate('a'); cache.clear(); }).to.not.throw();
        expect(cache.size).to.equal(0);
        finish?.('late');
        await Promise.allSettled([lease.promise, other.promise]);
      });
    });

    it('shows the content without an animation when the engine refuses every animation', async () => {
      const target = await fixture<HTMLElement>(html`<div></div>`);
      const asked: number[] = [];
      Object.defineProperty(target, 'animate', { configurable: true, value: (frames: unknown[]) => { asked.push(frames.length); throw new TypeError('no'); } });
      const spec = { keyframes: [{ opacity: 0 }, { opacity: 1 }], durationProperties: ['--d'], easingProperties: ['--e'] };
      expect(animateRegistered(target, target, 'missing.show', 'ltr', spec) === undefined).to.equal(true);
      expect(animateRegistered(target, target, 'missing.show', 'rtl', { ...spec, rtlKeyframes: [{ opacity: 0 }] }) === undefined).to.equal(true);
      expect(asked).to.deep.equal([2, 2, 1, 1]);
    });

    it('reads the direction from attributes when computed styles are unreadable', async () => {
      const host = await fixture<HTMLElement>(html`<div dir="rtl"><p></p></div>`);
      await without(window, 'getComputedStyle', () => { throw new Error('discarded'); }, () => {
        expect(isRtl(host.querySelector('p')!)).to.equal(true);
      });
    });

    it('treats a language as left to right when the engine has no text direction data', async () => {
      const Native = Intl.Locale;
      class Bare { constructor(tag: string) { void new Native(tag); } }
      registerLyraLocale('xx-Bare' as never, { close: 'x' } as never);
      await without(Intl, 'Locale', Bare, () => {
        expect(getLyraLocaleDirection('zz')).to.equal('ltr');
      });
    });

    it('names a description only where the engine reports one', async () => {
      const root = await fixture<HTMLElement>(html`<div><p id="t">T</p><section aria-describedby="" aria-labelledby="" aria-controls=""></section><button aria-controls="t"></button></div>`);
      const host = root.querySelector('section')!, control = root.querySelector('button')!;
      for (const key of ['ariaDescribedByElements', 'ariaLabelledByElements', 'ariaControlsElements']) {
        Object.defineProperty(host, key, { configurable: true, value: null });
      }
      expect(hostDescriptionReferences(host)).to.have.length(0);
      expect(hostLabelReferences(host)).to.have.length(0);
      syncAriaControlsElements(host, control, '');
      expect(control.getAttribute('aria-controls') ?? '').to.equal('');
      expect(syncAriaDescribedByElements(host, undefined, 't')).to.equal(false);
      expect(syncAriaDescribedByElements(host, control, 't')).to.equal(true);
    });

    it('still finds focusable content when the visibility check is missing', async () => {
      const root = await fixture<HTMLElement>(html`<div><button id="a">A</button><button id="b">B</button></div>`);
      const first = root.querySelector<HTMLElement>('#a')!;
      Object.defineProperty(first, 'checkVisibility', { configurable: true, value: undefined });
      expect(isComposedFocusAvailable(first)).to.equal(true);
      expect(collectComposedFocusTargets(root).elements.map((element) => element.id)).to.deep.equal(['a', 'b']);
    });

    it('follows label targets the engine reports, and ignores odd or failing reports', async () => {
      const { prototype } = Element;
      const cases: [string, () => unknown, boolean][] = [
        ['a real target', () => [document.querySelector('#reported')], true],
        ['holes and text', () => [null, document.createTextNode('x')], false],
        ['nothing', () => null, false],
        ['a failure', () => { throw new Error('closed'); }, false],
      ];
      const native = Object.getOwnPropertyDescriptor(prototype, 'ariaLabelledByElements');
      const outer = await fixture<HTMLElement>(html`<div><b id="reported">T</b><div><u aria-labelledby="">y</u></div></div>`);
      const host = outer.querySelector('div')!, target = outer.querySelector('b')!;
      try {
        for (const [name, get, seen] of cases) {
          Object.defineProperty(prototype, 'ariaLabelledByElements', { configurable: true, get });
          const observed: Node[] = [];
          const observer = { observe: (node: Node) => { observed.push(node); }, disconnect() {} } as unknown as MutationObserver;
          const references = { releases: [] as (() => void)[], changed: () => {} };
          expect(() => bindAccessibleTextObserver(observer, host, [], undefined, references), name).to.not.throw();
          expect(observed.includes(target), name).to.equal(seen);
          releaseAccessibleTextReferences(references);
        }
        Reflect.deleteProperty(prototype, 'ariaLabelledByElements');
        const observer = { observe() {}, disconnect() {} } as unknown as MutationObserver;
        expect(() => bindAccessibleTextObserver(observer, host)).to.not.throw();
      } finally {
        if (native) Object.defineProperty(prototype, 'ariaLabelledByElements', native);
        else Reflect.deleteProperty(prototype, 'ariaLabelledByElements');
      }
    });
  });

  describe('elements outside the usual tree', () => {
    it('answers for hosts without a browser tree', () => {
      expect(hasIconOnlyDefaultContent({} as Element)).to.equal(false);
      const icon = document.createElement('i');
      expect(hasIconOnlyDefaultContent({ children: [icon] } as unknown as Element)).to.equal(true);
    });

    it('offers contents of a box-less wrapper only while its surroundings render', async () => {
      const root = await fixture<HTMLElement>(html`<div>
        <span id="open" style="display: contents"><span style="display: contents"><i style="display: contents"></i></span></span>
        <details><summary>More</summary><span id="closed" style="display: contents"></span></details>
        <section style="display: contents" inert><span id="inert" style="display: contents"></span></section>
        <lr-missing-features-probe id="host"></lr-missing-features-probe></div>`);
      const available = (selector: string, options = {}): boolean => isComposedSubtreeAvailable(root.querySelector(selector)!, options);
      expect(available('#open i')).to.equal(true);
      expect(available('#open i', { maxDepth: 1 }), 'too deep').to.equal(false);
      expect(available('#open i', { maxNodes: 2 }), 'too much work').to.equal(false);
      expect(available('#closed')).to.equal(false);
      expect(available('#inert')).to.equal(false);
      const unslotted = document.createElement('b');
      unslotted.style.display = 'contents';
      unslotted.slot = 'nowhere';
      root.querySelector('#host')!.append(unslotted);
      await nextFrame();
      expect(isComposedSubtreeAvailable(unslotted)).to.equal(false);
    });

    it('does not take an overlay as open that sits outside the slot', async () => {
      const host = await fixture<OverlayProbe>(html`<lr-missing-features-overlay><slot id="light"><i></i></slot></lr-missing-features-overlay>`);
      const open = (): HTMLElement => {
        const overlay = document.createElement('lr-export-button');
        Object.defineProperty(overlay, 'open', { configurable: true, value: true });
        return overlay;
      };
      const settle = async (): Promise<boolean> => { await Promise.resolve(); await host.updateComplete; return host.overlay.open; };
      const show = (overlay: HTMLElement): void => { overlay.dispatchEvent(new Event('lr-show', { bubbles: true, composed: true })); };
      const elsewhere = open();
      elsewhere.slot = 'nowhere';
      host.append(elsewhere);
      show(elsewhere);
      expect(await settle(), 'not assigned').to.equal(false);
      const inner = document.createElement('div');
      inner.attachShadow({ mode: 'open' }).innerHTML = '<p></p>';
      const unslotted = open();
      inner.append(unslotted);
      host.append(inner);
      show(unslotted);
      expect(await settle(), 'child of a component without a slot for it').to.equal(false);
      host.dispatchEvent(new Event('lr-show'));
      expect(await settle(), 'the host itself').to.equal(false);
      const assigned = open();
      host.append(assigned);
      show(assigned);
      await waitUntil(() => host.overlay.open, 'assigned');
    });

    it('watches relative widths in the window the component moves to', async () => {
      const host = await fixture<UnitProbe>(html`<lr-missing-features-units></lr-missing-features-units>`);
      const frame = document.createElement('iframe');
      host.after(frame);
      host.units.configure('50vw', '2em', '3rem');
      window.dispatchEvent(new Event('resize'));
      expect(host.changes).to.equal(1);
      const inner = frame.contentDocument!;
      const mount = inner.createElement('div');
      inner.body.append(mount);
      mount.append(host);
      await nextFrame();
      const before = host.changes;
      window.dispatchEvent(new Event('resize'));
      expect(host.changes, 'the old window').to.equal(before);
      frame.contentWindow!.dispatchEvent(new Event('resize'));
      expect(host.changes, 'the new window').to.equal(before + 1);
      host.remove();
      frame.remove();
    });
  });

  describe('calls that come twice', () => {
    it('accepts a second release of every kind', async () => {
      const dialog = await fixture<HTMLElement>(html`<div></div>`);
      const stops: [string, () => void][] = [
        ['modal suspension', suspendLyraModalsFor(dialog)],
        ['overlay routing', acquireOverlayRoutingSuspension(document)],
        ['theme', watchThemeChanges(dialog, () => {}) as unknown as () => void],
        ['motion', observeReducedMotion(dialog, () => {})],
        ['selection', observeTextSelection(dialog, dialog, () => {})],
      ];
      for (const [name, stop] of stops) expect(() => { stop(); stop(); }, name).to.not.throw();
    });

    it('reports the failure of one attribute listener after telling the others', async () => {
      const host = await fixture<PlainProbe>(html`<lr-missing-features-probe></lr-missing-features-probe>`);
      let told = 0;
      const stops = [
        observeLyraHostAttribute(host, 'aria-label', () => { throw new Error('listener failed'); }),
        observeLyraHostAttribute(host, 'aria-label', () => { told += 1; }),
      ];
      const failure = (() => { try { host.attributeChangedCallback('aria-label', null, 'Name'); return ''; } catch (error) { return (error as Error).message; } })();
      expect(failure).to.equal('listener failed');
      expect(told).to.equal(1);
      for (const stop of stops) { stop?.(); stop?.(); }
      expect(() => { host.attributeChangedCallback('aria-label', 'Name', 'Other'); }).to.not.throw();
      expect(told, 'no longer listening').to.equal(1);
    });

    it('cancels a picture whose chart left while it was prepared', async () => {
      const host = await fixture<HTMLElement>(html`<div></div>`);
      const capture = new PngSnapshotController();
      let ready!: (value: object) => void;
      let drawn = 0;
      const request = { allocation: () => ({ width: 4, height: 4 }), draw: (_renderer: object, _canvas: HTMLCanvasElement, encode: () => string) => { drawn += 1; return encode(); } };
      const failed = capture.capture(host, {}, { ...request, ready: () => new Promise<object>((resolve) => { ready = resolve; }) })
        .then(() => 'picture', (error: Error) => error.name);
      host.remove();
      ready({});
      expect([await failed, drawn]).to.deep.equal(['InvalidStateError', 0]);
      const shown = await fixture<HTMLElement>(html`<div></div>`);
      const colour = await capture.capture(shown, { background: 7 } as never, { ready: () => Promise.resolve({}) } as never)
        .then(() => 'picture', (error: Error) => error.message);
      expect(colour).to.contain('background');
      expect(await capture.capture(shown, {}, { ...request, ready: () => Promise.resolve({}) })).to.match(/^data:image\/png/u);
    });

    it('waits for the end of a pointer selection before it reports the text', async () => {
      const host = await fixture<HTMLElement>(html`<p>Some selected words</p>`);
      const texts: string[] = [];
      const stop = observeTextSelection(host, host, (_range, text) => { texts.push(text); });
      const select = (end: number): void => { getSelection()!.setBaseAndExtent(host.firstChild!, 0, host.firstChild!, end); };
      try {
        select(4);
        document.dispatchEvent(new Event('selectionchange'));
        host.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, button: 0, pointerId: 1 }));
        await nextFrame();
        await nextFrame();
        expect(texts, 'while the button is down').to.deep.equal([]);
        select(13);
        host.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, isPrimary: true, button: 0, pointerId: 1 }));
        await waitUntil(() => texts.length > 0, 'reported');
        expect(texts.at(-1)).to.equal('Some selected');
      } finally {
        stop();
        getSelection()!.removeAllRanges();
        await aTimeout(0);
      }
    });
  });
});
