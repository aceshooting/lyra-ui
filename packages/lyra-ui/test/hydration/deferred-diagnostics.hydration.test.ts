import { html, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import { inNewPage } from '../new-page.js';

for (const registered of [false, true]) {
  const outcome = registered ? 'waits for the parent to release' : 'reports an unregistered parent blocking';
  it(`diagnoseLyraHydration ${outcome} a deferred close button`, async () => {
    const served = await ssrStaticDocument(html`<lr-callout closable>Notice</lr-callout>`);
    const callout = served.querySelector('lr-callout')!;
    const button = callout.shadowRoot!.querySelector('lr-icon-button')!;
    const markup = served.body.getHTML({ shadowRoots: [callout.shadowRoot!, button.shadowRoot!] });

    const result = await inNewPage<unknown>(`
      await load('hydration.js');
      await load('components/lr-icon-button.js');
      if (${registered}) await load('components/lr-callout.js');
      const { diagnoseLyraHydration } = await load('ssr.js');
      const page = Document.parseHTMLUnsafe(${JSON.stringify(markup)});
      const outer = document.adoptNode(page.querySelector('lr-callout'));
      document.body.append(outer);
      const child = outer.shadowRoot.querySelector('lr-icon-button');
      const deferred = child.hasAttribute('defer-hydration') && child.hasUpdated === false;
      const diagnostics = await Promise.race([
        diagnoseLyraHydration(outer),
        new Promise(resolve => setTimeout(() => resolve([]), 1000)),
      ]);
      return [deferred, diagnostics.map(d => d.status), diagnostics[1]?.error?.name, child.hasUpdated];
    `, { built: true });
    expect(result).to.deep.equal(registered
      ? [true, ['ready', 'ready'], undefined, true]
      : [true, ['unregistered', 'update-failed'], 'InvalidStateError', false]);
  });
}
