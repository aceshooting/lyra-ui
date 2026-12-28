import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-json-viewer.js';
import '../components/lr-xml-viewer.js';

type Host = HTMLElement & { updateComplete: Promise<boolean>; legacyVirtual: { options: { registerElement: () => Promise<unknown> } } };
const rows = (host: Host): number => host.shadowRoot!.querySelectorAll('[part="row"], [part="node"]').length;
const COUNT = 1200;

// This page must not register lr-virtual-list, or nothing is left to fail.
for (const [name, mount, assign] of [
  ['json-viewer', () => fixture<Host>(html`<lr-json-viewer style="height:300px"></lr-json-viewer>`),
    (host: Host) => { (host as Host & { data: unknown }).data = Array.from({ length: COUNT }, (_, index) => index); }],
  ['xml-viewer', () => fixture<Host>(html`<lr-xml-viewer style="height:300px"></lr-xml-viewer>`),
    (host: Host) => { (host as Host & { xml: string }).xml = `<r>${'<i>a</i>'.repeat(COUNT)}</r>`; }],
] as const) {
  it(`lr-${name} renders every row when its virtual list cannot be loaded`, async () => {
    expect(customElements.get('lr-virtual-list') === undefined, 'precondition').to.equal(true);
    const host = await mount();
    let attempts = 0;
    Object.assign(host.legacyVirtual.options, { registerElement: () => { attempts += 1; return Promise.reject(new Error('chunk unavailable')); } });
    assign(host);
    await waitUntil(() => rows(host) >= COUNT, 'all rows render without the list', { timeout: 5000 });
    await host.updateComplete;
    expect(host.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);
    expect(attempts).to.equal(1);
    const parent = host.parentElement!;
    host.remove();
    parent.append(host);
    await waitUntil(() => attempts === 2 && rows(host) >= COUNT, 'a reconnect asks once more', { timeout: 5000 });
    await host.updateComplete;
    expect(attempts).to.equal(2);
  });
}
