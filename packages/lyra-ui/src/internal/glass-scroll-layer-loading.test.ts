import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LyraElement } from './lyra-element.js';
import { GlassScrollLayer } from './glass-scroll-layer.js';

class LoadingGlassFixture extends LyraElement {
  readonly material = new GlassScrollLayer(this, '.surface');
  override render() {
    return html`<div class="surface" style="block-size: 100px; overflow: auto"><span class="glass-scroll-layer"></span></div>`;
  }
}
customElements.define('test-loading-glass-layer', LoadingGlassFixture);

// In a file of its own: the code that follows style scopes loads once per page.
it('measures every surface that turns to glass while the code that follows style scopes loads', async () => {
  const add = window.addEventListener;
  const followed: string[] = [];
  let hosts: LoadingGlassFixture[] = [];
  window.addEventListener = function (this: Window, ...args: Parameters<Window['addEventListener']>) {
    if (args[0] === 'lr-style-change' && followed.push(args[0]) === 3) {
      // All three wait now. One leaves; the others change without an event and without an attribute of a scope.
      hosts[0]!.remove();
      for (const host of hosts.slice(1)) host.style.removeProperty('--_lr-surface-enabled');
    }
    return add.apply(this, args);
  } as Window['addEventListener'];
  try {
    const root = await fixture<HTMLElement>(html`<div></div>`);
    hosts = Array.from({ length: 3 }, () => document.createElement('test-loading-glass-layer') as LoadingGlassFixture);
    for (const host of hosts) host.style.setProperty('--_lr-surface-enabled', '0');
    root.append(...hosts);
    await Promise.all(hosts.map((host) => host.updateComplete));
    const widths = (): string[] => hosts.map((host) =>
      host.shadowRoot!.querySelector<HTMLElement>('.glass-scroll-layer')!.style.getPropertyValue('--_lr-glass-viewport-width'));
    await waitUntil(() => widths().slice(1).every((width) => parseFloat(width) > 0), 'both connected surfaces are measured');
    expect([followed.length, widths()[0]]).to.deep.equal([3, '']);
  } finally {
    window.addEventListener = add;
  }
});
