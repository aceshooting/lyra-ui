import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { fakeDocument, installFakeLoader, listShadowRoot, waitFor } from '../../../../test/pdf-viewer-fixtures.js';

it('refreshes strings, annotations, fields and page selection before the page list upgrades', async () => {
  const define = customElements.define;
  let register: (() => void) | undefined;
  customElements.define = function (name, ctor, options) {
    if (name === 'lr-virtual-list') register = () => define.call(this, name, ctor, options);
    else define.call(this, name, ctor, options);
  };
  try {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    installFakeLoader(el, fakeDocument(3));
    el.data = new ArrayBuffer(8);
    await waitFor(el, 'lr-virtual-list');
    expect(customElements.get('lr-virtual-list') === undefined, 'precondition').to.equal(true);
    const changes: Array<() => void> = [
      () => { el.strings = { pdfViewerPageFailed: 'Seite {page} fehlt' }; },
      () => { el.annotations = [{ id: 'a', kind: 'rect', page: 1, rect: [10, 10, 50, 50] }]; },
      () => { el.forms = true; },
      () => { el.links = 'off'; },
      () => { el.page = 3; },
    ];
    for (const change of changes) {
      change();
      await el.updateComplete;
    }
    expect(el.page).to.equal(3);
    register!();
    await waitUntil(() => listShadowRoot(el)?.querySelector('[part="page"]') != null, 'the pages arrive with the list');
  } finally {
    customElements.define = define;
  }
});
