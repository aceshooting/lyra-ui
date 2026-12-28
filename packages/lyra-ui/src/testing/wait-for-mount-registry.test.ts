import { expect, fixture, html } from '@open-wc/testing';
import { waitForLyraElement, waitForToast } from './wait-for-mount.js';
import { supportsScopedRegistries } from '../utilities/scoped-registry.js';
import '../components/lr-toast-item.js';

describe('waitForLyraElement registries', () => {
  it('skips a tag its registry refuses to watch and still finds an upgraded match', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const watched: string[] = [];
    Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: {
      get: (name: string) => customElements.get(name),
      whenDefined: (name: string) => { watched.push(name); throw new SyntaxError('invalid name'); },
    } });
    shadow.append(document.createElement('refused-probe'));
    const found = waitForLyraElement('refused-probe, lr-toast-item', { root: shadow, timeoutMs: 2_000 });
    const item = document.createElement('lr-toast-item');
    shadow.append(item);
    expect(await found === item).to.equal(true);
    expect([...new Set(watched)]).to.deep.equal(['refused-probe']);
  });

  it('finds an element that kept the registry of the page inside a scoped root', async () => {
    if (!supportsScopedRegistries()) return;
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const shadow = host.attachShadow({ mode: 'open', customElementRegistry: new CustomElementRegistry() } as ShadowRootInit);
    const item = document.createElement('lr-toast-item');
    const late = document.createElement('late-page-probe');
    shadow.append(item, late);
    expect(await waitForLyraElement('lr-toast-item', { root: shadow }) === item).to.equal(true);
    const pending = waitForLyraElement('late-page-probe', { root: shadow });
    customElements.define('late-page-probe', class extends HTMLElement {});
    expect(await pending === late).to.equal(true);
  });

  it('falls back to this page for a root whose document has no window', async () => {
    const inert = document.implementation.createHTMLDocument('');
    const found = waitForLyraElement('lr-toast-item', { root: inert.body, timeoutMs: 2_000 });
    const item = document.createElement('lr-toast-item');
    inert.body.append(item);
    expect(await found === item).to.equal(true);
    expect(await waitForToast(undefined, { root: inert.body }) === item).to.equal(true);
  });

  it('matches a toast by its trimmed text', async () => {
    const root = await fixture<HTMLElement>(html`<div><lr-toast-item> Saved </lr-toast-item><lr-toast-item>Sent</lr-toast-item></div>`);
    expect((await waitForToast('Saved', { root })).textContent).to.equal(' Saved ');
    expect((await waitForToast('Sent', { root })).textContent).to.equal('Sent');
  });
});
