import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../lr-document-compare.js';
import '../lr-document-viewer.js';
import '../lr-pdf-viewer.js';
import '../lr-docx-viewer.js';
import type { LyraDocxViewer } from '../lr-docx-viewer.js';
import type { LyraPdfViewer } from '../lr-pdf-viewer.js';
import { setDocxTextRuntimeLoaderForTest } from './docx-viewer/docx-lazy-bridge.js';
import { setPdfLazyBridgeLoadersForTest } from './pdf-viewer/pdf-lazy-bridges.js';
import { defineLazyChildren } from '../../internal/lazy-children.js';
import { sinkTexts } from '../../../test/announcements.js';
import { captureConsoleWarnings } from '../../../test/expected-dev-warnings.js';

type Host = HTMLElement & { requestUpdate(): void; updateComplete: Promise<boolean> };
const offline = (): Promise<never> => Promise.reject(new Error('chunk unavailable'));
const notice = (host: HTMLElement, part = 'error'): string | undefined =>
  host.shadowRoot!.querySelector(`[part="${part}"]`)?.textContent ?? undefined;

describe('a part of a viewer that cannot be loaded', () => {
  afterEach(() => {
    setDocxTextRuntimeLoaderForTest();
    setPdfLazyBridgeLoadersForTest();
  });

  for (const [owner, child, load, template] of [
    ['document-compare', 'document-preview', () => import('../lr-document-preview.js'),
      html`<lr-document-compare view="side-by-side" .oldVersion=${{ id: 'a', name: 'a.txt' }} .newVersion=${{ id: 'b', name: 'b.txt' }}></lr-document-compare>`],
    ['document-viewer', 'dialog', () => import('../lr-dialog.js'),
      html`<lr-document-viewer open name="a.bin" src="https://example.test/a.bin"></lr-document-viewer>`],
  ] as const) {
    it(`${owner} shows and announces it, and loads it with a later update`, async () => {
      defineLazyChildren(owner, { [child]: offline });
      let host!: Host;
      await captureConsoleWarnings(async () => {
        host = await fixture<Host>(template);
        await waitUntil(() => notice(host) === 'This component could not be loaded.', 'the notice');
        await waitUntil(() => sinkTexts('assertive').includes('This component could not be loaded.'), 'the announcement');
      });
      defineLazyChildren(owner, { [child]: load });
      host.requestUpdate();
      await waitUntil(() => notice(host) === undefined, 'the part arrives');
      expect(customElements.get(`lr-${child}`) !== undefined).to.equal(true);
    });
  }

  it('docx-viewer and pdf-viewer say that search could not be loaded, and search again on the next call', async () => {
    setDocxTextRuntimeLoaderForTest(offline);
    setPdfLazyBridgeLoadersForTest({ search: offline });
    const wrapper = await fixture<HTMLElement>(html`<div><lr-docx-viewer></lr-docx-viewer><lr-pdf-viewer></lr-pdf-viewer></div>`);
    const docx = wrapper.querySelector<LyraDocxViewer>('lr-docx-viewer')!;
    const pdf = wrapper.querySelector<LyraPdfViewer>('lr-pdf-viewer')!;
    for (const host of [docx, pdf]) {
      const before = sinkTexts('assertive').length;
      await host.search('needle');
      await host.updateComplete;
      expect(notice(host), host.localName).to.equal('This component could not be loaded.');
      await waitUntil(() => sinkTexts('assertive').length === before + 1, `${host.localName} announces`);
      await host.search('needle');
      await waitUntil(() => sinkTexts('assertive').length === before + 2, `${host.localName} announces a repeated failure`);
    }
    setDocxTextRuntimeLoaderForTest();
    setPdfLazyBridgeLoadersForTest();
    for (const host of [docx, pdf]) {
      await host.search('needle');
      await host.updateComplete;
      expect(notice(host), host.localName).to.equal(undefined);
    }
  });

  it('pdf-viewer names the form tools that could not be loaded', async () => {
    setPdfLazyBridgeLoadersForTest({ forms: offline });
    const pdf = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await waitUntil(() => notice(pdf, 'annotation-error') !== undefined, 'the notice');
    expect(notice(pdf, 'annotation-error')).to.equal('Annotation and form tools could not be loaded.');
  });
});
