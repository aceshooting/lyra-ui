import { expect, fixture, html } from '@open-wc/testing';
import { getLyraLocale, setLyraLocale, getRegisteredLyraLocales, subscribeLyraLocaleRegistry } from '../localization.js';
import { LyraElement } from './lyra-element.js';

class CopyLocaleProbe extends LyraElement {
  protected static override readonly defaultStrings = { close: 'Close' };
  protected override render() { return html`<span>${this.localize('close')}</span>`; }
}
customElements.define('x-copy-locale-probe', CopyLocaleProbe);

it('delivers registrations and selections from another runtime copy to mounted hosts', async () => {
  const other: typeof import('./localization-runtime.js') = await import(
    new URL('./localization-runtime.ts?locale-registry-copy', import.meta.url).href
  );
  const previous = getLyraLocale();
  const locale = 'fr-x-registry-copy';
  const probe = await fixture<CopyLocaleProbe>(html`<x-copy-locale-probe></x-copy-locale-probe>`);
  let registrations = 0;
  const unsubscribe = subscribeLyraLocaleRegistry(() => { registrations++; });
  try {
    other.registerLyraLocale(locale, { close: 'Fermer' });
    expect(registrations).to.equal(1);
    expect(getRegisteredLyraLocales()).to.include(locale);
    other.setLyraLocale(locale);
    await probe.updateComplete;
    expect(getLyraLocale()).to.equal(locale);
    expect(probe.shadowRoot!.textContent?.trim()).to.equal('Fermer');
    other.registerLyraLocale(locale, { close: 'Fermer ici' });
    await probe.updateComplete;
    expect(probe.shadowRoot!.textContent?.trim()).to.equal('Fermer ici');
    setLyraLocale('');
    expect(other.getLyraLocale()).to.equal('');
  } finally {
    unsubscribe();
    setLyraLocale(previous);
  }
});
