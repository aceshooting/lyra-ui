import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-video.js';
import type { LyraVideo } from '../../lr-video.js';

// Kept in its own file: the WebVTT parser chunk is a page-wide module, so any earlier thumbnail
// load in the same page would hide whether a retired request still fetched it.
it('does not load the thumbnail parser for a body that finishes after its source was retired', async () => {
  const parserRequests = () => performance.getEntriesByType('resource')
    .filter(entry => new URL(entry.name).pathname.includes('/video-thumbnails.'));
  const originalFetch = window.fetch;
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const staleBody = new ReadableStream<Uint8Array>({ start(streamController) { controller = streamController; } });
  let staleSignal: AbortSignal | null | undefined;
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('stale.vtt')) {
      staleSignal = init?.signal;
      return new Response(staleBody);
    }
    return new Response('WEBVTT\n\n00:00.000 --> 00:10.000\nfresh.jpg\n');
  }) as typeof fetch;
  try {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    // The automatic load has no public completion event. Observe its real promise so an
    // unexpected async import must settle before inspecting the resource timing buffer.
    const internal = el as unknown as { loadThumbnails(): Promise<void>; thumbnailCues: unknown[] };
    const load = internal.loadThumbnails.bind(el);
    let staleLoad: Promise<void> | undefined;
    internal.loadThumbnails = () => {
      const current = load();
      if (el.thumbnails.endsWith('stale.vtt')) staleLoad = current;
      return current;
    };
    el.thumbnails = 'https://example.test/stale.vtt';
    await waitUntil(() => staleBody.locked && staleLoad !== undefined, 'the stale body was never read');
    el.thumbnails = '';
    await waitUntil(() => staleSignal?.aborted === true, 'the stale request was never retired');
    controller.enqueue(new TextEncoder().encode('WEBVTT\n\n00:00.000 --> 00:10.000\nstale.jpg\n'));
    controller.close();
    await staleLoad;
    expect(internal.thumbnailCues.length).to.equal(0);
    expect(parserRequests().length, 'a retired body must not load the parser chunk').to.equal(0);

    // Positive control: a current source does load the parser, so the resource timing entry must appear.
    el.thumbnails = 'https://example.test/fresh.vtt';
    await waitUntil(() => internal.thumbnailCues.length === 1, 'the current source did not load');
    await waitUntil(() => parserRequests().length > 0, 'the resource timing buffer did not record the parser chunk');
  } finally {
    window.fetch = originalFetch;
  }
});
