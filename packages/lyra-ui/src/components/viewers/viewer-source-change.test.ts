import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../test/expected-dev-warnings.js';
import type { LyraElement } from '../../internal/lyra-element.js';
import '../lr-archive-viewer.js';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-diagram-viewer.js';
import '../lr-ebook-viewer.js';
import '../lr-email-viewer.js';
import '../lr-geojson-viewer.js';
import '../lr-notebook-viewer.js';
import '../lr-spreadsheet-viewer.js';
import '../lr-xml-viewer.js';

// The file is no book, whether or not the optional reader is there.
expectDevWarning('lyra-ebook-viewer-epubjs-unavailable');

type SourceViewer = LyraElement & { src: string; code: string; scheduleUpdate(): unknown };

const table = 'name,count\nA,1\n';
const viewers: ReadonlyArray<readonly [tag: string, source: string, input?: 'code']> = [
  ['archive-viewer', 'not an archive'],
  ['csv-viewer', table],
  ['dataset-viewer', table],
  ['spreadsheet-viewer', table],
  ['diagram-viewer', 'flowchart TD\nA[Alpha] --> B[Beta]', 'code'],
  ['ebook-viewer', 'not an archive'],
  ['email-viewer', 'From: a@example.test\nTo: b@example.test\nSubject: Hi\n\nBody'],
  ['geojson-viewer', '{"type":"Point","coordinates":[1,2]}'],
  ['notebook-viewer', '{"nbformat":4,"nbformat_minor":5,"metadata":{},"cells":[]}'],
  ['xml-viewer', '<a><b/></a>'],
];

describe('a source replaced while the former one loads', () => {
  const realFetch = window.fetch;
  afterEach(() => { window.fetch = realFetch; });

  for (const [name, source, input = 'src'] of viewers) {
    it(`reports nothing for the former source of lr-${name}`, async () => {
      const requests: Array<() => void> = [];
      window.fetch = (() => new Promise<Response>((resolve) => { requests.push(() => resolve(new Response(source))); })) as typeof fetch;
      const wrapper = await fixture<HTMLElement>(html`<div></div>`);
      const load = async (replace: boolean): Promise<string[]> => {
        const events: string[] = [];
        const el = document.createElement(`lr-${name}`) as SourceViewer;
        if (name === 'geojson-viewer') Object.assign(el, { forceMissingMaplibreForTesting: true });
        for (const type of ['lr-load', 'lr-render-error']) el.addEventListener(type, () => events.push(type));
        el[input] = input === 'code' ? source : 'https://example.test/first';
        requests.length = 0;
        wrapper.replaceChildren(el);
        if (input === 'src') await waitUntil(() => requests.length > 0);
        else await el.updateComplete;
        if (!replace) {
          for (const respond of requests) respond();
          await waitUntil(() => events.length > 0, 'the source loads', { timeout: 10_000 });
          return events;
        }
        // The former load ends completely between the assignment and the update that follows it.
        let update!: () => void;
        const held = new Promise<void>((resolve) => { update = resolve; });
        const proto = Object.getPrototypeOf(el) as SourceViewer;
        el.scheduleUpdate = () => held.then(() => proto.scheduleUpdate.call(el));
        el[input] = '';
        for (const respond of requests) respond();
        await aTimeout(60);
        update();
        await el.updateComplete;
        await aTimeout(20);
        return events;
      };
      expect((await load(false)).length).to.be.greaterThan(0);
      expect(await load(true)).to.deep.equal([]);
    });
  }
});
