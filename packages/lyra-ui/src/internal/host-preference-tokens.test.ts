import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { css } from 'lit';
import { LyraElement } from './lyra-element.js';
import { tag } from './prefix.js';
import { isHostPreferenceSheet } from './host-preference-tokens.js';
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

function hasPrefChunkLoaded(): boolean {
  return performance
    .getEntriesByType('resource')
    .some((entry) => entry.name.includes('host-preference-tokens.generated'));
}

describe('conditional host preference-arm adoption', () => {
  it('stays unloaded in normal mode and honors explicit data-lr-motion and data-lr-contrast scopes', async () => {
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

    expect(hasPrefChunkLoaded(), 'normal mode must not download host preference arms').to.equal(false);
    expect(plain.shadowRoot!.adoptedStyleSheets.some(isHostPreferenceSheet)).to.equal(false);
    expect(read(explicit, '--lr-duration-fast')).to.equal('0.001ms');
    expect(read(explicit, '--lr-color-border')).to.equal('currentColor');
  });

  it('loads and adopts preference arms onto already-mounted elements on dynamic matchMedia transition', async () => {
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
});
