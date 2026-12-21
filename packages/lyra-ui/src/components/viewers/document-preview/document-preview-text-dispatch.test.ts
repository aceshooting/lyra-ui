import { twoFrames } from '../../../../test/frames.js';

import { fixture, expect, html, oneEvent, aTimeout, waitUntil } from "@open-wc/testing";
import "../../lr-document-preview.js";
import type { LyraDocumentPreview } from "../../lr-document-preview.js";
import { stubFetch, textResponse } from '../../../../test/document-preview-fixtures.js';

describe("text/* and application/json dispatch", () => {
  it("fetches src as text and renders it in a scrollable <pre>", async () => {
    const unstub = stubFetch(() =>
      Promise.resolve(textResponse("line one\nline two"))
    );
    try {
      const el = (await fixture(html`
        <lr-document-preview
          src="https://example.test/a.txt"
          mime-type="text/plain"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="body"] pre')?.textContent === 'line one\nline two');
      const pre = el.shadowRoot!.querySelector(
        '[part="body"] pre'
      ) as HTMLElement;
      expect(pre != null).to.equal(true);
      expect(pre.textContent).to.equal("line one\nline two");
    } finally {
      unstub();
    }
  });

  it("treats application/json the same as a text/* prefix", async () => {
    const unstub = stubFetch(() => Promise.resolve(textResponse('{"a":1}')));
    try {
      const el = (await fixture(html`
        <lr-document-preview
          src="https://example.test/a.json"
          mime-type="application/json"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="body"] pre')?.textContent === '{"a":1}');
      expect(
        el.shadowRoot!.querySelector('[part="body"] pre')!.textContent
      ).to.equal('{"a":1}');
    } finally {
      unstub();
    }
  });

  it("shows the indeterminate spinner while the fetch is in flight", async () => {
    let resolveFetch: (r: Response) => void = () => {};
    const unstub = stubFetch(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );
    try {
      const el = (await fixture(html`
        <lr-document-preview
          src="https://example.test/a.txt"
          mime-type="text/plain"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      const spinner = el.shadowRoot!.querySelector(
        '[part="spinner"]'
      ) as HTMLElement;
      expect(spinner != null).to.equal(true);
      expect(spinner.getAttribute("role")).to.equal(null);
      expect(spinner.querySelector(".sr-only")!.textContent).to.equal(
        "Loading document…"
      );
      resolveFetch(textResponse("done"));
      await waitUntil(() => el.shadowRoot!.querySelector('[part="body"] pre')?.textContent === 'done');
      expect(
        el.shadowRoot!.querySelector('[part="body"] pre')!.textContent
      ).to.equal("done");
    } finally {
      unstub();
    }
  });

  it('renders [part="error"] and fires lr-render-error on a non-ok response', async () => {
    // The element mounts first (with fetch still un-stubbed/inert), then the
    // listener is registered *before* the src assignment that synchronously
    // triggers willUpdate -> fetchText() -- registering oneEvent only after
    // an already-connected-with-src fixture resolves would race the fetch's
    // own microtask chain (a stubbed fetch() can resolve in under a tick).
    const el = (await fixture(
      html`<lr-document-preview mime-type="text/plain"></lr-document-preview>`
    )) as LyraDocumentPreview;
    const unstub = stubFetch(() =>
      Promise.resolve(textResponse("", false, 404))
    );
    try {
      const eventPromise = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/missing.txt";
      const ev = await eventPromise;
      expect(ev.detail.error).to.exist;
      await el.updateComplete;
      const error = el.shadowRoot!.querySelector(
        '[part="error"]'
      ) as HTMLElement;
      expect(error != null).to.equal(true);
      expect(error.getAttribute("role")).to.equal(null);
      expect(error.textContent).to.equal("Failed to load document.");
      // A fetch failure is this component's own rendering concern, not the
      // host-owned status prop -- it stays whatever the host set it to.
      expect(el.status).to.equal("idle");
    } finally {
      unstub();
    }
  });

  it("refetches when src changes", async () => {
    const urls: string[] = [];
    const unstub = stubFetch((url) => {
      urls.push(url);
      return Promise.resolve(textResponse(`content for ${url}`));
    });
    try {
      const el = (await fixture(html`
        <lr-document-preview
          src="https://example.test/a.txt"
          mime-type="text/plain"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="body"] pre')?.textContent === 'content for https://example.test/a.txt');
      el.src = "https://example.test/b.txt";
      await waitUntil(() => el.shadowRoot!.querySelector('[part="body"] pre')?.textContent === 'content for https://example.test/b.txt');
      expect(
        el.shadowRoot!.querySelector('[part="body"] pre')!.textContent
      ).to.equal("content for https://example.test/b.txt");
      expect(urls).to.deep.equal([
        "https://example.test/a.txt",
        "https://example.test/b.txt",
      ]);
    } finally {
      unstub();
    }
  });

  it("aborts the stale in-flight fetch when src changes", async () => {
    let firstSignal: AbortSignal | undefined;
    const unstub = stubFetch((url, init) => {
      if (url.endsWith("/a.txt")) {
        firstSignal = init?.signal ?? undefined;
        return new Promise(() => {
          /* superseded request intentionally stays pending */
        });
      }
      return Promise.resolve(textResponse("fresh content"));
    });
    try {
      const el = (await fixture(html`
        <lr-document-preview
          src="https://example.test/a.txt"
          mime-type="text/plain"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      expect(firstSignal).to.exist;
      expect(firstSignal!.aborted).to.be.false;

      el.src = "https://example.test/b.txt";
      await el.updateComplete;
      expect(firstSignal!.aborted).to.be.true;
      await waitUntil(() => el.shadowRoot!.querySelector('pre')?.textContent === 'fresh content');
      expect(el.shadowRoot!.querySelector("pre")?.textContent).to.equal(
        "fresh content"
      );
    } finally {
      unstub();
    }
  });

  it("aborts the in-flight fetch on disconnect, via the shared LyraElement load-cancellation helper", async () => {
    let signal: AbortSignal | undefined;
    const unstub = stubFetch((_url, init) => {
      signal = init?.signal ?? undefined;
      return new Promise(() => {
        /* never resolves -- disconnect should abort it, not settle it */
      });
    });
    try {
      const el = (await fixture(html`
        <lr-document-preview
          src="https://example.test/a.txt"
          mime-type="text/plain"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      expect(signal).to.exist;
      expect(signal!.aborted).to.be.false;
      el.remove();
      expect(signal!.aborted).to.be.true;
    } finally {
      unstub();
    }
  });

  it("skips the fetch and renders an empty-state message when src is absent", async () => {
    const unstub = stubFetch(() =>
      Promise.reject(new Error("should not be called"))
    );
    try {
      const el = (await fixture(
        html`<lr-document-preview mime-type="text/plain"></lr-document-preview>`
      )) as LyraDocumentPreview;
      await twoFrames();
      expect(el.shadowRoot!.querySelector('[part="spinner"]') == null).to.be
        .true;
      expect(el.shadowRoot!.querySelector('[part="body"] pre') == null).to.be
        .true;
      const emptyNote = el.shadowRoot!.querySelector(
        '[part="body"] .empty-note'
      );
      expect(emptyNote != null).to.equal(true);
      expect(emptyNote!.textContent).to.equal("No document to display.");
    } finally {
      unstub();
    }
  });

  it("names the image type in the empty note for an image preview with no src", async () => {
    const el = (await fixture(
      html`<lr-document-preview mime-type="image/png"></lr-document-preview>`
    )) as LyraDocumentPreview;
    const emptyNote = el.shadowRoot!.querySelector('[part="body"] .empty-note');
    expect(emptyNote != null).to.equal(true);
    expect(emptyNote!.textContent).to.equal("No image to display.");
    expect(el.shadowRoot!.querySelector('[part="body"] img') == null).to.equal(true);
  });

  it("refetches once status leaves converting/error and a text src was already set but never fetched", async () => {
    let callCount = 0;
    const urls: string[] = [];
    const unstub = stubFetch((url) => {
      callCount++;
      urls.push(url);
      return Promise.resolve(textResponse("recovered content"));
    });
    try {
      const el = (await fixture(html`
        <lr-document-preview
          src="https://example.test/a.txt"
          mime-type="text/plain"
          status="converting"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      await twoFrames();
      expect(callCount).to.equal(0);

      el.status = "ready";
      await twoFrames();
      await el.updateComplete;

      expect(callCount).to.equal(1);
      expect(urls).to.deep.equal(["https://example.test/a.txt"]);
      expect(
        el.shadowRoot!.querySelector('[part="body"] pre')!.textContent
      ).to.equal("recovered content");
    } finally {
      unstub();
    }
  });

  it("never fetches a URL whose normalized scheme is unsafe", async () => {
    let called = false;
    const unstub = stubFetch(() => {
      called = true;
      return Promise.resolve(textResponse("should not load"));
    });
    try {
      const el = (await fixture(html`
        <lr-document-preview
          .src=${"java\tscript:alert(1)"}
          mime-type="text/plain"
          filename="payload.txt"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      await twoFrames();
      await el.updateComplete;
      expect(called).to.be.false;
      expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.be
        .true;
    } finally {
      unstub();
    }
  });

  it("emits exactly one render error when a text source URL is rejected", async () => {
    const el = (await fixture(html`
      <lr-document-preview mime-type="text/plain"></lr-document-preview>
    `)) as LyraDocumentPreview;
    let count = 0;
    el.addEventListener("lr-render-error", () => {
      count++;
    });
    const eventPromise = oneEvent(el, "lr-render-error");
    el.src = "javascript:alert(1)";
    await eventPromise;
    await el.updateComplete;
    await aTimeout(0);
    expect(count).to.equal(1);
  });

  it("refetches the same text source after a disconnect/reconnect", async () => {
    let fetchCount = 0;
    const unstub = stubFetch(() => {
      fetchCount++;
      return Promise.resolve(textResponse(`load ${fetchCount}`));
    });
    try {
      const el = (await fixture(html`
        <lr-document-preview
          src="https://example.test/a.txt"
          mime-type="text/plain"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      await twoFrames();
      const parent = el.parentElement!;
      el.remove();
      await aTimeout(0); // a genuine disconnect (a same-task move keeps the fetched text)
      parent.append(el);
      await twoFrames();
      expect(fetchCount).to.equal(2);
      expect(el.shadowRoot!.querySelector("pre")!.textContent).to.equal(
        "load 2"
      );
    } finally {
      unstub();
    }
  });

  it("keeps data:text URLs available for safe inline text previews", async () => {
    const urls: string[] = [];
    const unstub = stubFetch((url) => {
      urls.push(url);
      return Promise.resolve(textResponse("inline data"));
    });
    try {
      const el = (await fixture(html`
        <lr-document-preview
          src="data:text/plain,inline%20data"
          mime-type="text/plain"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      await twoFrames();
      await el.updateComplete;
      expect(urls).to.deep.equal(["data:text/plain,inline%20data"]);
      expect(el.shadowRoot!.querySelector("pre")?.textContent).to.equal(
        "inline data"
      );
    } finally {
      unstub();
    }
  });

  it('does not fetch while status="converting", even with a text src already set', async () => {
    let called = false;
    const unstub = stubFetch(() => {
      called = true;
      return Promise.resolve(textResponse("x"));
    });
    try {
      await fixture(html`
        <lr-document-preview
          src="https://example.test/a.txt"
          mime-type="text/plain"
          status="converting"
        ></lr-document-preview>
      `);
      await twoFrames();
      expect(called).to.be.false;
    } finally {
      unstub();
    }
  });
});

describe("DOM moves", () => {
  it("keeps a fetched text preview across a same-task move, and refetches after a genuine reconnect", async () => {
    let fetches = 0;
    const restore = stubFetch(async () => {
      fetches++;
      return textResponse("hello world");
    });
    const host = document.createElement("div");
    document.body.append(host);
    try {
      const el = (await fixture(
        html`<lr-document-preview mime-type="text/plain" src="https://example.test/a.txt"></lr-document-preview>`
      )) as LyraDocumentPreview;
      await waitUntil(() => el.shadowRoot!.textContent!.includes("hello world"));
      host.append(el); // a move: disconnect and reconnect within one task
      await twoFrames();
      expect(fetches).to.equal(1);
      expect(el.shadowRoot!.textContent).to.include("hello world");
      el.remove();
      await aTimeout(0); // a genuine disconnect
      host.append(el);
      await waitUntil(() => fetches === 2);
    } finally {
      host.remove();
      restore();
    }
  });
});
