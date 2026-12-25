import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { wav } from '../../../test/wav-fixture.js';
import '../lr-audio-waveform.js';
import '../lr-image-viewer.js';
import '../lr-video.js';

// A resource loads in several asynchronous steps. The source can change, or the component can leave
// the page, during each of them. These tests do that after every number of microtasks and after a few
// tasks, and require that only the last source is shown and that no error is raised.

type Host = HTMLElement & { updateComplete: Promise<unknown> } & Record<string, unknown>;

/** An uncompressed RGB TIFF whose pages have the given widths. */
function tiff(...widths: number[]): Uint8Array {
  const pageBytes = 2 + 8 * 12 + 4 + 6, at = (page: number) => 8 + widths.slice(0, page).reduce((sum, width) => sum + pageBytes + width * 3 + (width % 2), 0);
  const view = new DataView(new ArrayBuffer(at(widths.length)));
  view.setUint16(0, 0x4949); view.setUint16(2, 42, true); view.setUint32(4, 8, true);
  widths.forEach((width, page) => {
    const start = at(page), extra = start + 2 + 8 * 12 + 4;
    view.setUint16(start, 8, true);
    ([[256, 4, 1, width], [257, 4, 1, 1], [258, 3, 3, extra], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, extra + 6], [277, 3, 1, 3], [279, 4, 1, width * 3]] as const)
      .forEach(([tag, type, count, value], index) => {
        const entry = start + 2 + index * 12;
        view.setUint16(entry, tag, true); view.setUint16(entry + 2, type, true); view.setUint32(entry + 4, count, true);
        if (type === 3 && count === 1) view.setUint16(entry + 8, value, true); else view.setUint32(entry + 8, value, true);
      });
    view.setUint32(start + 2 + 8 * 12, page + 1 < widths.length ? at(page + 1) : 0, true);
    for (let sample = 0; sample < 3; sample++) view.setUint16(extra + sample * 2, 8, true);
  });
  return new Uint8Array(view.buffer);
}

const vtt = (width: number): string => `WEBVTT\n\n00:00.000 --> 00:30.000\nthumbs.jpg#xywh=0,0,${width},90\n`;
/** Answers by URL; anything else fails like an unreachable server. */
const files: Record<string, () => Uint8Array | string> = {
  'old.tif': () => tiff(1, 2), 'new.tif': () => tiff(3), 'old.vtt': () => vtt(100), 'new.vtt': () => vtt(200), 'broken.tif': () => 'II*\0broken', 'missing.vtt': () => { throw new Error('missing'); },
};
const url = (name: string): string => `https://media.example/${name}`;
const image = (el: Host): HTMLImageElement | null => el.shadowRoot!.querySelector('[part="image"]');

interface LoadCase {
  readonly name: string;
  readonly markup: string;
  readonly property: string;
  readonly old: () => unknown;
  readonly next: () => unknown;
  /** Runs once the first source is shown, before the change, if the step under test follows a load. */
  readonly begin?: (el: Host) => Promise<void>;
  readonly shown: (el: Host) => boolean;
}
const shownThumbnail = (el: Host): boolean => {
  const media = el.shadowRoot!.querySelector('video')!, timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
  Object.defineProperty(media, 'duration', { configurable: true, value: 30 });
  media.dispatchEvent(new Event('loadedmetadata'));
  const box = timeline.getBoundingClientRect();
  timeline.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: box.left + box.width / 2 }));
  const frame = el.shadowRoot!.querySelector<HTMLElement>('[part="thumbnail"]')?.firstElementChild as HTMLElement | undefined;
  return !!frame && /200/.test(frame.getAttribute('style') ?? '');
};
const cases: LoadCase[] = [
  { name: 'a TIFF image', markup: '<lr-image-viewer alt="Scan"></lr-image-viewer>', property: 'src', old: () => url('old.tif'), next: () => url('new.tif'), shown: el => image(el)?.naturalWidth === 3 },
  { name: 'a broken TIFF image', markup: '<lr-image-viewer alt="Scan"></lr-image-viewer>', property: 'src', old: () => url('broken.tif'), next: () => url('new.tif'), shown: el => image(el)?.naturalWidth === 3 },
  { name: 'another page of a TIFF image', markup: '<lr-image-viewer alt="Scan"></lr-image-viewer>', property: 'src', old: () => url('old.tif'), next: () => url('new.tif'),
    begin: async el => {
      await waitUntil(() => image(el)?.naturalWidth === 1 && el.shadowRoot!.querySelector('[part="next-page"]'), 'the first page');
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-page"]')!.click();
    }, shown: el => image(el)?.naturalWidth === 3 },
  { name: 'an audio clip', markup: '<lr-audio-waveform style="inline-size:200px"></lr-audio-waveform>', property: 'data', old: () => wav(0.5), next: () => wav(1), shown: el => Math.abs(Number(el['duration']) - 1) < 0.1 },
  { name: 'video thumbnails', markup: '<lr-video style="inline-size:400px"></lr-video>', property: 'thumbnails', old: () => url('old.vtt'), next: () => url('new.vtt'), shown: shownThumbnail },
  { name: 'missing video thumbnails', markup: '<lr-video style="inline-size:400px"></lr-video>', property: 'thumbnails', old: () => url('missing.vtt'), next: () => url('new.vtt'), shown: shownThumbnail },
];

describe('media components whose source changes while it loads', () => {
  const originalFetch = window.fetch;
  let errors: string[];
  const onError = (event: ErrorEvent | PromiseRejectionEvent): void => {
    const message = 'reason' in event ? String(event.reason) : event.message;
    if (!message.includes('ResizeObserver loop')) errors.push(message);
  };
  beforeEach(() => {
    errors = [];
    window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const address = String(input instanceof Request ? input.url : input), file = files[address.split('/').pop()!];
      if (!address.startsWith('https://media.example/')) return originalFetch(input, init);
      return new Response(file!() as BodyInit);
    }) as typeof fetch;
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onError);
  });
  afterEach(() => {
    window.fetch = originalFetch;
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onError);
  });

  for (const { name, markup, property, old, next, begin, shown } of cases) {
    for (const removed of [false, true]) {
      it(`shows the last source when ${name} is ${removed ? 'removed and used again' : 'replaced'} at any step`, async function () {
        this.timeout(20_000);
        // The modules a load needs are present from here on, so each attempt takes the same steps.
        const box = await fixture<HTMLElement>(html`<div></div>`);
        const attempt = async (wait: () => Promise<void>, step: string): Promise<string | undefined> => {
          const holder = document.createElement('div');
          holder.innerHTML = markup;
          const el = holder.firstElementChild as Host;
          el[property] = old();
          box.append(el);
          await el.updateComplete;
          await begin?.(el);
          await wait();
          if (removed) el.remove();
          el[property] = next();
          if (removed) { await Promise.resolve(); box.append(el); }
          await waitUntil(() => shown(el), step, { timeout: 4000 }).catch(() => { step += ' failed'; });
          el.remove();
          return step.endsWith(' failed') ? step : undefined;
        };
        const microtasks = (count: number) => async () => { for (let done = 0; done < count; done++) await Promise.resolve(); };
        const tasks = (count: number) => async () => {
          for (let done = 0; done < count; done++) await new Promise<void>(resolve => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); resolve(); }; port2.postMessage(0); });
        };
        const waits: [string, () => Promise<void>][] = [...Array.from({ length: 24 }, (_, count) => [`after ${count} microtasks`, microtasks(count)] as [string, () => Promise<void>]),
          ...[1, 2, 3, 4, 5, 6, 8, 10, 14, 20].map(count => [`after ${count} tasks`, tasks(count)] as [string, () => Promise<void>])];
        const failures = [await attempt(tasks(40), 'warm-up')];
        for (let first = 0; first < waits.length; first += 8) failures.push(...await Promise.all(waits.slice(first, first + 8).map(([step, wait]) => attempt(wait, step))));
        await nextFrame();
        expect(failures.filter(Boolean)).to.deep.equal([]);
        expect(errors).to.deep.equal([]);
      });
    }
  }
});
