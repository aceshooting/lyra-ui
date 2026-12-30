import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { css, type CSSResult } from 'lit';
import { LyraElement } from './lyra-element.js';
import '../components/lr-select.js';
import '../components/lr-option.js';
import type { LyraOption } from '../components/forms/combobox/option.class.js';
import { lyraTokenLayerPending } from './document-tokens.js';
import { tag } from './prefix.js';
import {
  disconnectHostPreferenceTokens,
  ensureHostPreferenceTokens,
  isHostPreferenceSheet,
} from './host-preference-tokens.js';
import {
  enterForcedColors,
  setContrast,
  setForcedColors,
  setReducedMotion,
} from '../../test/wtr-media.js';

class HostPrefProbe extends LyraElement {
  static override styles = [LyraElement.styles, css`:host { display: block; }`];
  override render() {
    return html`<span part="label">Probe</span>`;
  }
}
customElements.define(tag('host-pref-probe'), HostPrefProbe);

const read = (el: Element, prop: string) => getComputedStyle(el).getPropertyValue(prop).trim();

describe('conditional host preference-arm adoption', () => {
  it('adopts nothing in normal mode and honors explicit data-lr-motion and data-lr-contrast scopes', async () => {
    await setReducedMotion('no-preference');
    await setForcedColors('none').catch(() => undefined);
    await setContrast('no-preference').catch(() => undefined);

    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-host-pref-probe id="plain"></lr-host-pref-probe>
        <div data-lr-motion="reduce" data-lr-contrast="more">
          <lr-host-pref-probe id="explicit"></lr-host-pref-probe>
        </div>
      </div>
    `);
    const plain = wrapper.querySelector<HostPrefProbe>('#plain')!;
    const explicit = wrapper.querySelector<HostPrefProbe>('#explicit')!;
    await Promise.all([plain.updateComplete, explicit.updateComplete]);

    expect(plain.shadowRoot!.adoptedStyleSheets.some(isHostPreferenceSheet)).to.equal(false);
    expect(read(explicit, '--lr-duration-fast')).to.equal('0.001ms');
    expect(read(explicit, '--lr-color-border')).to.equal('currentColor');
  });

  it('asks for the media state once per document, not on every update', () => {
    let queries = 0;
    const list = { matches: false, addEventListener() {} };
    const doc = { defaultView: { CSSStyleSheet, matchMedia: () => { queries += 1; return list; } } } as unknown as Document;
    const root = document.createElement('div').attachShadow({ mode: 'open' });
    for (let index = 0; index < 3; index += 1) {
      ensureHostPreferenceTokens(root, doc);
    }
    expect(queries).to.equal(1);
    disconnectHostPreferenceTokens(root);
  });

  it('defers preference tracking for hidden text-only picker options until they become independent', async () => {
    await setReducedMotion('no-preference');
    const host = await fixture<HTMLDivElement>(html`
      <div>
        <lr-select label="Choices">
          <lr-option value="a">Alpha</lr-option>
          <lr-option value="b">Beta</lr-option>
        </lr-select>
        <div id="outside"></div>
      </div>
    `);
    const select = host.querySelector('lr-select')!;
    const [hiddenOption, movedOption] = [...select.querySelectorAll<LyraOption>('lr-option')];
    const outside = host.querySelector<HTMLDivElement>('#outside')!;
    await Promise.all([select.updateComplete, hiddenOption!.updateComplete, movedOption!.updateComplete]);
    expect(select.shadowRoot!.adoptedStyleSheets.some(isHostPreferenceSheet), 'preference state starts inactive').to.equal(false);

    try {
      await setReducedMotion('reduce');
      await waitUntil(() => select.shadowRoot!.adoptedStyleSheets.some(isHostPreferenceSheet));
      expect(
        hiddenOption!.shadowRoot!.adoptedStyleSheets.some(isHostPreferenceSheet),
        'hidden text-only picker options are not tracked in the document preference set',
      ).to.equal(false);

      // Moving the option outside the picker makes it independent and adopts preference tokens immediately.
      outside.append(movedOption!);
      await movedOption!.updateComplete;
      expect(
        movedOption!.shadowRoot!.adoptedStyleSheets.some(isHostPreferenceSheet),
        'an option moved out of its picker adopts the active preference sheet immediately',
      ).to.equal(true);
      expect(read(movedOption!, '--lr-duration-fast')).to.equal('0.001ms');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('adopts preference arms onto already-mounted elements on dynamic matchMedia transition', async () => {
    const override = document.createElement('style');
    override.textContent = ':root { --lr-duration-fast: 400ms; --lr-transition-fast: 400ms ease; }';
    document.head.append(override);
    const probe = await fixture<HostPrefProbe>(html`<lr-host-pref-probe></lr-host-pref-probe>`);
    try {
      expect(read(probe, '--lr-duration-fast')).to.equal('400ms');

      await setReducedMotion('reduce');
      await waitUntil(
        () => read(probe, '--lr-duration-fast') === '0.001ms',
        'dynamic prefers-reduced-motion transition did not adopt host preference sheet',
      );
      expect(probe.shadowRoot!.adoptedStyleSheets.some(isHostPreferenceSheet)).to.equal(true);
      expect(read(probe, '--lr-transition-fast').replace(/\s+/g, ' ')).to.equal('0.001ms linear');
      // Application elements still see the unlayered :root override.
      expect(read(document.documentElement, '--lr-duration-fast')).to.equal('400ms');
    } finally {
      await setReducedMotion('no-preference');
      override.remove();
    }
  });

  it('gives a new root all its sheets in one assignment', async () => {
    const native = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'adoptedStyleSheets')
      ?? Object.getOwnPropertyDescriptor(DocumentFragment.prototype, 'adoptedStyleSheets')!;
    const own = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'adoptedStyleSheets');
    const assigned: CSSStyleSheet[][] = [];
    const mount = async (): Promise<HostPrefProbe> => {
      assigned.length = 0;
      const probe = document.createElement(tag('host-pref-probe')) as HostPrefProbe;
      document.body.append(probe);
      await probe.updateComplete;
      probe.remove();
      return probe;
    };
    Object.defineProperty(ShadowRoot.prototype, 'adoptedStyleSheets', {
      configurable: true,
      get(this: ShadowRoot) { return native.get!.call(this) as unknown; },
      set(this: ShadowRoot, sheets: CSSStyleSheet[]) { assigned.push([...sheets]); native.set!.call(this, sheets); },
    });
    try {
      await setReducedMotion('reduce');
      const probe = await mount();
      expect(assigned.length).to.equal(1);
      expect(assigned[0]!.map(isHostPreferenceSheet)).to.deep.equal(
        [false, true, ...HostPrefProbe.elementStyles.slice(1).map(() => false)]);
      expect([...probe.shadowRoot!.adoptedStyleSheets]).to.deep.equal(assigned[0]);
      // An application that replaced the sheets gets the layer back on the next connect.
      probe.shadowRoot!.adoptedStyleSheets = assigned[0]!.filter((sheet) => !isHostPreferenceSheet(sheet));
      document.body.append(probe);
      expect(probe.shadowRoot!.adoptedStyleSheets.some(isHostPreferenceSheet)).to.equal(true);
      probe.remove();
    } finally {
      if (own) Object.defineProperty(ShadowRoot.prototype, 'adoptedStyleSheets', own);
      else delete (ShadowRoot.prototype as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
      await setReducedMotion('no-preference');
    }
  });

  it('defeats unlayered overrides under prefers-contrast: more when supported', async function () {
    const override = document.createElement('style');
    override.textContent = ':root { --lr-color-border-subtle: rgb(1, 2, 3); }';
    document.head.append(override);
    const probe = await fixture<HostPrefProbe>(html`<lr-host-pref-probe></lr-host-pref-probe>`);
    try {
      try {
        await setContrast('more');
      } catch {
        this.skip();
      }
      if (!matchMedia('(prefers-contrast: more)').matches) this.skip();
      await waitUntil(() => read(probe, '--lr-color-border-subtle') === 'currentColor');
      expect(read(probe, '--lr-color-border-subtle')).to.equal('currentColor');
    } finally {
      await setContrast('no-preference').catch(() => undefined);
      override.remove();
    }
  });

  it('defeats unlayered overrides under forced-colors: active and re-adopts cleanly across iframe adoption', async function () {
    const override = document.createElement('style');
    override.textContent = ':root { --lr-color-surface: #fafafa; --lr-color-text: #333333; }';
    document.head.append(override);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const probe = await fixture<HostPrefProbe>(html`<lr-host-pref-probe></lr-host-pref-probe>`);
    try {
      if (!(await enterForcedColors())) this.skip();
      await waitUntil(() => read(probe, '--lr-color-surface') === 'Canvas');
      expect(read(probe, '--lr-color-text')).to.equal('CanvasText');

      const frameDoc = frame.contentDocument!;
      const frameWin = frame.contentWindow! as Window & typeof globalThis;
      const frameOverride = frameDoc.createElement('style');
      frameOverride.textContent = ':root { --lr-color-surface: #fafafa; --lr-color-text: #333333; }';
      frameDoc.head.append(frameOverride);

      frameDoc.body.append(frameDoc.adoptNode(probe));
      await probe.updateComplete;
      await waitUntil(
        () => frameWin.getComputedStyle(probe).getPropertyValue('--lr-color-surface').trim() === 'Canvas',
        'iframe-adopted host did not apply forced-colors preference sheet',
      );
      const prefSheets = probe.shadowRoot!.adoptedStyleSheets.filter(isHostPreferenceSheet);
      expect(prefSheets.length, 'exactly one preference sheet after iframe adoption').to.equal(1);
      expect(prefSheets[0] instanceof frameWin.CSSStyleSheet).to.equal(true);
      expect(frameWin.getComputedStyle(probe).getPropertyValue('--lr-color-text').trim()).to.equal('CanvasText');
    } finally {
      probe.remove();
      frame.remove();
      await setForcedColors('none').catch(() => undefined);
      override.remove();
    }
  });

  it('mounts 1,200 elements in O(1) per root under active preference mode without re-scanning existing roots', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    let firstRoot: ShadowRoot | null = null;
    let instrumented = false;
    try {
      await setReducedMotion('reduce');
      const first = document.createElement(tag('host-pref-probe')) as HostPrefProbe;
      container.append(first);
      await waitUntil(
        () => first.shadowRoot!.adoptedStyleSheets.some(isHostPreferenceSheet),
        'initial element did not adopt host preference sheet',
      );
      expect(read(first, '--lr-duration-fast')).to.equal('0.001ms');

      // Instrument `adoptedStyleSheets` on the already-mounted root: re-scanning `state.roots`
      // on each mount would read `firstRoot.adoptedStyleSheets` ~2N times, whereas O(1) per-root
      // adoption never touches previously mounted roots.
      firstRoot = first.shadowRoot!;
      const descriptor = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'adoptedStyleSheets');
      expect(typeof descriptor?.get, 'ShadowRoot.prototype.adoptedStyleSheets getter exists').to.equal('function');
      let existingRootReads = 0;
      if (descriptor?.get && descriptor.configurable) {
        Object.defineProperty(firstRoot, 'adoptedStyleSheets', {
          configurable: true,
          get() {
            existingRootReads += 1;
            return descriptor.get!.call(this);
          },
          set(value: CSSStyleSheet[]) {
            descriptor.set?.call(this, value);
          },
        });
        instrumented = true;
      }

      const count = 1200;
      const fragment = document.createDocumentFragment();
      const probes: HostPrefProbe[] = [];
      for (let i = 0; i < count; i += 1) {
        const probe = document.createElement(tag('host-pref-probe')) as HostPrefProbe;
        probes.push(probe);
        fragment.append(probe);
      }
      container.append(fragment);
      await probes[count - 1]!.updateComplete;

      if (instrumented) {
        delete (firstRoot as unknown as { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets;
        instrumented = false;
      }

      expect(
        existingRootReads,
        'mounting additional elements must not re-scan already-mounted shadow roots',
      ).to.equal(0);

      const sharedSheet = firstRoot.adoptedStyleSheets.find(isHostPreferenceSheet);
      expect(sharedSheet).to.be.instanceOf(CSSStyleSheet);
      expect(
        probes.every((probe) => probe.shadowRoot!.adoptedStyleSheets.includes(sharedSheet!)),
        'every mounted root shares the document host preference sheet',
      ).to.equal(true);
      expect(read(probes[count - 1]!, '--lr-duration-fast')).to.equal('0.001ms');
    } finally {
      if (instrumented && firstRoot) {
        delete (firstRoot as unknown as { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets;
      }
      container.remove();
      await setReducedMotion('no-preference');
    }
  });

  it('handles non-standard window shims, torn-down document media listeners, and untracked fresh-document adoption', async () => {
    const rootHost = document.createElement('div');
    const root = rootHost.attachShadow({ mode: 'open' });

    // Non-standard Window shim with custom matchMedia and listener teardown after defaultView clears.
    let changeHandler: ((event: MediaQueryListEvent) => void) | undefined;
    let removed = false;
    const fakeMql = {
      matches: false,
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
        changeHandler = listener;
      },
      removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
        if (listener === changeHandler) removed = true;
      },
    };
    const shimDoc = {
      defaultView: {
        CSSStyleSheet,
        matchMedia: () => fakeMql,
      },
    } as unknown as Document;

    ensureHostPreferenceTokens(root, shimDoc);
    expect(typeof changeHandler).to.equal('function');
    (shimDoc as unknown as { defaultView: Window | null }).defaultView = null;
    changeHandler!({ matches: true } as MediaQueryListEvent);
    expect(removed, 'media change listener detaches once the document loses its browsing context').to.equal(true);
    disconnectHostPreferenceTokens(root);

    // Non-standard Window shim without matchMedia falls through safely without throwing.
    const bareDoc = {
      defaultView: { CSSStyleSheet },
    } as unknown as Document;
    ensureHostPreferenceTokens(root, bareDoc);
    expect(root.adoptedStyleSheets.length).to.equal(0);
    disconnectHostPreferenceTokens(root);

    // Untracked adoption (track = false) into a fresh iframe inserts the newly created document sheet directly onto the shadow root.
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      await setReducedMotion('reduce');
      await waitUntil(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
      const frameDoc = frame.contentDocument!;
      const detachedHost = frameDoc.createElement('div');
      const detachedRoot = detachedHost.attachShadow({ mode: 'open' });
      ensureHostPreferenceTokens(detachedRoot, frameDoc, false);
      expect(detachedRoot.adoptedStyleSheets.some(isHostPreferenceSheet)).to.equal(true);
    } finally {
      frame.remove();
      await setReducedMotion('no-preference');
    }
  });

  it('gives the first paint its preference values in one update', async () => {
    const probe = document.createElement(tag('host-pref-probe')) as HostPrefProbe;
    await lyraTokenLayerPending();
    try {
      await setReducedMotion('reduce');
      await waitUntil(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
      document.body.append(probe);
      expect(probe.shadowRoot!.adoptedStyleSheets.some(isHostPreferenceSheet)).to.equal(true);
      await Promise.resolve();
      await Promise.resolve();
      expect(probe.shadowRoot!.querySelector('[part="label"]')?.textContent).to.equal('Probe');
      expect(read(probe, '--lr-duration-fast')).to.equal('0.001ms');
    } finally {
      probe.remove();
      await setReducedMotion('no-preference');
    }
  });

  it('restores preference tokens on first paint when a controller replaces adoptedStyleSheets during connect', async () => {
    await setReducedMotion('reduce');
    const probe = document.createElement(tag('host-pref-probe')) as HostPrefProbe;
    probe.addController({
      hostConnected() {
        const styles = (probe.constructor as typeof HostPrefProbe).elementStyles;
        probe.shadowRoot!.adoptedStyleSheets = styles.map((style) => (style as CSSResult).styleSheet ?? (style as CSSStyleSheet));
      },
    });
    try {
      document.body.append(probe);
      expect(probe.shadowRoot!.adoptedStyleSheets.some(isHostPreferenceSheet)).to.equal(true);
      expect(read(probe, '--lr-duration-fast')).to.equal('0.001ms');
    } finally {
      probe.remove();
      await setReducedMotion('no-preference');
    }
  });
});
