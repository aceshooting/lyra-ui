import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../lr-document-compare.js';
import '../lr-document-viewer.js';
import '../lr-pdf-viewer.js';
import '../lr-docx-viewer.js';
import '../lr-openapi-viewer.js';
import type { LyraDocxViewer } from '../lr-docx-viewer.js';
import type { LyraOpenapiViewer } from '../lr-openapi-viewer.js';
import type { LyraPdfViewer } from '../lr-pdf-viewer.js';
import { setDocxTextRuntimeLoaderForTest } from './docx-viewer/docx-lazy-bridge.js';
import { setOpenapiLazyBridgeLoadersForTest } from './openapi-viewer/openapi-lazy-bridges.js';
import { setPdfLazyBridgeLoadersForTest } from './pdf-viewer/pdf-lazy-bridges.js';
import { defineLazyChildren } from '../../internal/lazy-children.js';
import { sinkElement, sinkTexts } from '../../../test/announcements.js';
import { captureConsoleWarnings } from '../../../test/expected-dev-warnings.js';
import { BUFFER, useLibrary } from '../../../test/docx-viewer-fixtures.js';
import { twoFrames } from '../../../test/frames.js';
import { fakeDocument, installFakeLoader } from '../../../test/pdf-viewer-fixtures.js';

type Host = HTMLElement & { requestUpdate(): void; updateComplete: Promise<boolean> };
const offline = (): Promise<never> => Promise.reject(new Error('chunk unavailable'));
const notice = (host: HTMLElement, part = 'error'): string | undefined =>
  host.shadowRoot!.querySelector(`[part="${part}"]`)?.textContent ?? undefined;

/** The announcements made since this call. Older ones leave the page after some seconds, so a count is no proof. */
function newAnnouncements(): () => number {
  const messages = (): Element[] => Array.from(sinkElement('assertive')?.children ?? []);
  const earlier = new Set(messages());
  return () => messages().filter((message) => !earlier.has(message)).length;
}

/** Waits for the announcements without a time limit of its own, then long enough for one too many to show up. */
async function announced(count: () => number, expected: number, name: string): Promise<void> {
  while (count() < expected) await nextFrame();
  // wait-reason: a component announces 100 ms after the failure, so a message too many comes within that time.
  await aTimeout(200);
  expect(count(), name).to.equal(expected);
}

/** Gives both viewers a document; an empty one has nothing to search. */
async function openDocuments(wrapper: HTMLElement): Promise<{ docx: LyraDocxViewer; pdf: LyraPdfViewer }> {
  const docx = wrapper.querySelector<LyraDocxViewer>('lr-docx-viewer')!;
  const pdf = wrapper.querySelector<LyraPdfViewer>('lr-pdf-viewer')!;
  useLibrary(docx, {
    mammoth: { convertToHtml: () => Promise.resolve({ value: '<p>needle</p>', messages: [] }) },
    DOMPurify: { sanitize: (value: string) => value },
  });
  installFakeLoader(pdf, fakeDocument(1));
  docx.data = BUFFER.slice(0);
  pdf.data = new ArrayBuffer(8);
  await waitUntil(() => docx.shadowRoot!.querySelector('[part="content"]'), 'the docx document');
  await waitUntil(() => pdf.shadowRoot!.querySelector('[part="toolbar"]'), 'the pdf document');
  await twoFrames();
  return { docx, pdf };
}

const spec = { openapi: '3.1.0', paths: { '/pets': { get: { tags: ['Pets'], responses: {} } } } };

describe('a part of a viewer that cannot be loaded', () => {
  afterEach(() => {
    setDocxTextRuntimeLoaderForTest();
    setPdfLazyBridgeLoadersForTest();
    setOpenapiLazyBridgeLoadersForTest();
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
    const opened = newAnnouncements();
    const { docx, pdf } = await openDocuments(wrapper);
    // Each viewer asks for its search code as it opens, and says so when that fails.
    await announced(opened, 2, 'both viewers announce while they open');
    for (const host of [docx, pdf]) {
      const first = newAnnouncements();
      await host.search('needle');
      await host.updateComplete;
      expect(notice(host), host.localName).to.equal('This component could not be loaded.');
      await announced(first, 1, `${host.localName} announces`);
      const second = newAnnouncements();
      await host.search('needle');
      await announced(second, 1, `${host.localName} announces a repeated failure`);
    }
    setDocxTextRuntimeLoaderForTest();
    setPdfLazyBridgeLoadersForTest();
    for (const host of [docx, pdf]) {
      await host.search('needle');
      await host.updateComplete;
      expect(notice(host), host.localName).to.equal(undefined);
    }
  });

  it('docx-viewer and pdf-viewer without a document settle a search in silence, and try again on the next call', async () => {
    let docxLoads = 0;
    let pdfLoads = 0;
    setDocxTextRuntimeLoaderForTest(() => { docxLoads++; return offline(); });
    setPdfLazyBridgeLoadersForTest({ search: () => { pdfLoads++; return offline(); } });
    const wrapper = await fixture<HTMLElement>(html`<div><lr-docx-viewer></lr-docx-viewer><lr-pdf-viewer></lr-pdf-viewer></div>`);
    const announced = newAnnouncements();
    for (const host of [wrapper.querySelector<LyraDocxViewer>('lr-docx-viewer')!, wrapper.querySelector<LyraPdfViewer>('lr-pdf-viewer')!]) {
      for (let call = 0; call < 2; call++) expect(await host.search('needle'), host.localName).to.equal(0);
      await twoFrames();
      expect(notice(host), host.localName).to.equal(undefined);
    }
    expect([docxLoads, pdfLoads]).to.deep.equal([2, 2]);
    expect(announced()).to.equal(0);
  });

  it('pdf-viewer names the form tools that could not be loaded', async () => {
    setPdfLazyBridgeLoadersForTest({ forms: offline });
    const pdf = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await waitUntil(() => notice(pdf, 'annotation-error') !== undefined, 'the notice');
    expect(notice(pdf, 'annotation-error')).to.equal('Annotation and form tools could not be loaded.');
  });

  it('drops the notice when the part was loaded for another viewer', async () => {
    setDocxTextRuntimeLoaderForTest(offline);
    setPdfLazyBridgeLoadersForTest({ search: offline });
    setOpenapiLazyBridgeLoadersForTest({ navigation: offline });
    const viewers = () => fixture<HTMLElement>(html`<div><lr-docx-viewer></lr-docx-viewer><lr-pdf-viewer></lr-pdf-viewer>
      <lr-openapi-viewer with-navigation .spec=${spec}></lr-openapi-viewer></div>`);
    const open = async (): Promise<HTMLElement> => {
      const wrapper = await viewers();
      await openDocuments(wrapper);
      return wrapper;
    };
    const use = async (wrapper: HTMLElement): Promise<Host[]> => {
      const docx = wrapper.querySelector<LyraDocxViewer>('lr-docx-viewer')!;
      const pdf = wrapper.querySelector<LyraPdfViewer>('lr-pdf-viewer')!;
      const openapi = wrapper.querySelector<LyraOpenapiViewer>('lr-openapi-viewer')!;
      await docx.search('needle');
      await pdf.search('needle');
      openapi.requestUpdate();
      for (const host of [docx, pdf, openapi]) await host.updateComplete;
      return [docx, pdf, openapi];
    };
    const first = await open();
    for (const host of await use(first)) {
      await waitUntil(() => notice(host) !== undefined, `${host.localName} shows the notice`);
    }
    setDocxTextRuntimeLoaderForTest();
    setPdfLazyBridgeLoadersForTest();
    setOpenapiLazyBridgeLoadersForTest();
    const second = await use(await open());
    await waitUntil(() => second[2]!.shadowRoot!.querySelector('[part~="navigation"]') !== null, 'the navigation');
    for (const host of await use(first)) expect(notice(host), host.localName).to.equal(undefined);
  });

  it('drops the notice when the part is no longer wanted', async () => {
    defineLazyChildren('document-preview', { 'pan-zoom': offline });
    setPdfLazyBridgeLoadersForTest({ annotations: offline });
    setOpenapiLazyBridgeLoadersForTest({ navigation: offline });
    const image = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
    await captureConsoleWarnings(async () => {
      const wrapper = await fixture<HTMLElement>(html`<div>
        <lr-document-preview zoomable name="a.gif" src=${image} mime-type="image/gif"></lr-document-preview>
        <lr-pdf-viewer annotate></lr-pdf-viewer>
        <lr-openapi-viewer with-navigation .spec=${spec}></lr-openapi-viewer></div>`);
      for (const [tag, option, part] of [
        ['lr-document-preview', 'zoomable', 'error'],
        ['lr-pdf-viewer', 'annotate', 'annotation-error'],
        ['lr-openapi-viewer', 'withNavigation', 'error'],
      ] as const) {
        const host = wrapper.querySelector<Host>(tag)!;
        await waitUntil(() => notice(host, part) !== undefined, `${tag} shows the notice`);
        (host as unknown as Record<string, boolean>)[option] = false;
        await waitUntil(() => notice(host, part) === undefined, `${tag} drops the notice`);
      }
    });
  });
});
