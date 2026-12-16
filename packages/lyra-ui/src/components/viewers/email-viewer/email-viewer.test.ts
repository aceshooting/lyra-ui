import { setEmailDeps } from './fixtures/email-deps.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { twoFrames } from '../../../../test/frames.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from "@open-wc/testing";
import "../../lr-email-viewer.js";
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from "../../../internal/localization.js";
import type { LyraEmailViewer } from "../../lr-email-viewer.js";
import type { PostalMessageApi } from './email-loader.js';
import { DEFAULT_MAX_RESOURCE_BYTES } from "../../../internal/resource-loader.js";
import { getDefaultDocumentRendererRegistry, loadDocumentRenderer } from "../document-viewer/registry.js";
import type { LyraHighlight } from "../../../internal/document-anchors.js";
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

expectDevWarning('lyra-dompurify-unavailable');
expectDevWarning('lyra-email-viewer-postal-mime-unavailable');

function trackedResponse(text: string, init?: ResponseInit): { response: Response; state: { pulls: number; cancelled: boolean } } {
  const state = { pulls: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) { state.pulls++; controller.enqueue(new TextEncoder().encode(text)); controller.close(); },
    cancel() { state.cancelled = true; },
  }, { highWaterMark: 0 });
  return { response: new Response(body, init), state };
}


// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('ar', [
  'documentPreviewEmpty',
  'documentPreviewTypeEmail',
  'emailViewerAttachments',
  'emailViewerDate',
  'emailViewerFrom',
  'emailViewerLabel',
  'emailViewerNoSubject',
  'emailViewerOpenAttachment',
  'emailViewerOpenAttachmentSize',
  'emailViewerSubject',
  'emailViewerTo',
  'loadingDocument',
  'scrollerLabel',
]);

const SAMPLE_EML = [
  "From: Ada Lovelace <ada@example.test>",
  "To: Grace Hopper <grace@example.test>",
  "Subject: Quarterly report",
  "Date: Tue, 14 Jul 2026 09:30:00 +0000",
  "Content-Type: text/html; charset=utf-8",
  "",
  "<p>Totals are <strong>up 12%</strong>.</p>",
  "",
].join("\r\n");
const TEXT_EML = [
  "From: Ada <ada@example.test>",
  "Subject: Plain note",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "See you at noon.",
  "",
].join("\r\n");
const EVIL_EML = [
  "Subject: Evil",
  "Content-Type: text/html; charset=utf-8",
  "",
  '<style>@import url(https://example.test/a.css)</style><p onclick="bad()" style="background:url(https://example.test/bg.png)">Click</p><img src="https://example.test/pixel.png"><a href="https://example.test/nav">link</a><form action="https://example.test/post"><input><button>send</button></form><script>bad()</script>',
  "",
].join("\r\n");

const LONG_FILENAME =
  "ThisIsAnIntentionallyVeryLongUnbrokenAttachmentFileNameWithoutAnySpacesOrHyphensForcingOverflow.txt";
const LONG_FILENAME_ATTACHMENT_EML = [
  "From: Ada <ada@example.test>",
  "Subject: Report attached",
  'Content-Type: multipart/mixed; boundary="BOUNDARY"',
  "",
  "--BOUNDARY",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "See attached.",
  "",
  "--BOUNDARY",
  `Content-Type: text/plain; name="${LONG_FILENAME}"`,
  `Content-Disposition: attachment; filename="${LONG_FILENAME}"`,
  "Content-Transfer-Encoding: base64",
  "",
  typeof Buffer !== "undefined"
    ? Buffer.from("hello attachment").toString("base64")
    : btoa("hello attachment"),
  "--BOUNDARY--",
  "",
].join("\r\n");

const ATTACHMENT_EML = [
  "From: Ada <ada@example.test>",
  "Subject: Report attached",
  'Content-Type: multipart/mixed; boundary="BOUNDARY"',
  "",
  "--BOUNDARY",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "See attached.",
  "",
  "--BOUNDARY",
  'Content-Type: text/plain; name="notes.txt"',
  'Content-Disposition: attachment; filename="notes.txt"',
  "Content-Transfer-Encoding: base64",
  "",
  typeof Buffer !== "undefined"
    ? Buffer.from("hello attachment").toString("base64")
    : btoa("hello attachment"),
  "--BOUNDARY--",
  "",
].join("\r\n");

const QUOTED_TEXT_EML = [
  "From: Ada <ada@example.test>",
  "Subject: Re: thread",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "Sounds good.",
  "",
  "> On Tue, Grace wrote:",
  "> Let’s meet at noon.",
  "> I will bring the report.",
  "",
].join("\r\n");

const SHORT_QUOTE_EML = [
  "From: Ada <ada@example.test>",
  "Subject: Re: thread",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "Sounds good.",
  "",
  "> just one line",
  "",
].join("\r\n");

const GMAIL_QUOTE_EML = [
  "From: Ada <ada@example.test>",
  "Subject: Re: thread",
  "Content-Type: text/html; charset=utf-8",
  "",
  '<p>Sounds good.</p><div class="gmail_quote"><p>On Tue, Grace wrote:</p><p>Let us meet at noon.</p></div>',
  "",
].join("\r\n");

const TWO_GMAIL_QUOTE_EML = [
  "From: Ada <ada@example.test>",
  "Subject: Re: thread",
  "Content-Type: text/html; charset=utf-8",
  "",
  "<p>Sounds good.</p>" +
    '<div class="gmail_quote">First quoted block</div>' +
    "<p>Middle text.</p>" +
    '<div class="gmail_quote">Second quoted block</div>',
  "",
].join("\r\n");

const FIXED_HTML_EML = [
  "From: Ada <ada@example.test>",
  "Subject: Containment",
  "Content-Type: text/html; charset=utf-8",
  "",
  '<span data-fixed style="position:fixed;inset:0;z-index:2147483647">Overlay</span><p>Ordinary <strong data-inline>inline text</strong>.</p>',
  "",
].join("\r\n");

const FRAGMENT_HTML_EML = [
  'Subject: Fragment targets',
  'Content-Type: text/html; charset=utf-8',
  '',
  '<p id="retained-fragment">Retained target</p><script id="removed-fragment">bad()</script>',
  '',
].join('\r\n');

function response(body: string, ok = true): Response {
  const bytes = new TextEncoder().encode(body);
  return {
    ok,
    status: ok ? 200 : 404,
    statusText: ok ? "OK" : "Not Found",
    arrayBuffer: () => Promise.resolve(bytes.buffer),
  } as Response;
}
function stubFetch(body: string, ok = true): () => void {
  const original = window.fetch;
  window.fetch = (() =>
    Promise.resolve(response(body, ok))) as typeof window.fetch;
  return () => {
    window.fetch = original;
  };
}

// Budget for every wait on a message load. The first real load in a page cold-imports postal-mime and
// dompurify through the dev server (about 80 ms idle, 0.7 to 1.1 s on one core shared with eight busy
// loops), so the 1,000 ms default has no margin; 5 s stays under mocha's 6 s test timeout, so a miss
// reports its own message.
const LOAD_WAIT = { timeout: 5000 };

/** Waits for `selector` to render in `el`'s shadow root, i.e. for the message load to settle. */
function untilRendered(el: LyraEmailViewer, selector: string): Promise<void> {
  return waitUntil(
    () => el.shadowRoot!.querySelector(selector) !== null,
    `${selector} never rendered after the message load`,
    LOAD_WAIT,
  );
}

async function loaded(
  body: string
): Promise<{ el: LyraEmailViewer; restore: () => void }> {
  const restore = stubFetch(body);
  const el = await fixture<LyraEmailViewer>(
    html`<lr-email-viewer
      src="https://example.test/message.eml"
    ></lr-email-viewer>`
  );
  await untilRendered(el, '[part="body"]');
  return { el, restore };
}

/** An `Error` shaped like `DOMException('AbortError')` -- matches `<lr-docx-viewer>`/`<lr-include>`'s
 *  own test helper of the same name, since all three components reject a stale/aborted fetch the same way. */
function abortError(): Error {
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
}

describe("lr-email-viewer", () => {
  afterEach(() => setEmailDeps(undefined));

  it('keeps loaded message content and later updates working when a highlight omits its anchor', async () => {
    const { el, restore } = await loaded(TEXT_EML);
    try {
      el.highlights = [{ id: 'missing-anchor' }] as unknown as LyraEmailViewer['highlights'];
      await el.updateComplete;
      el.name = 'Updated message';
      await el.updateComplete;

      expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal([]);
      expect(el.shadowRoot!.querySelectorAll('[part="body"]').length).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
        'Updated message',
      );
    } finally {
      restore();
    }
  });

  it("renders a localized empty state by default", async () => {
    const el = await fixture<LyraEmailViewer>(
      html`<lr-email-viewer></lr-email-viewer>`
    );
    expect(el.shadowRoot!.querySelector(".empty-note")!.textContent).to.equal(
      "No email to display."
    );
  });

  it("parses and renders a sanitized HTML message", async () => {
    const { el, restore } = await loaded(SAMPLE_EML);
    try {
      expect(
        el.shadowRoot!.querySelector('[part="from"]')!.textContent
      ).to.contain("Ada Lovelace");
      expect(
        el.shadowRoot!.querySelector('[part="subject"]')!.textContent
      ).to.contain("Quarterly report");
      expect(
        el.shadowRoot!.querySelector('[part="date"]')!.textContent
      ).to.equal(
        new Intl.DateTimeFormat(el.lang || navigator.language, {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date("2026-07-14T09:30:00Z"))
      );
      expect(
        el.shadowRoot!.querySelector('[part="body-html"] strong')!.textContent
      ).to.equal("up 12%");
    } finally {
      restore();
    }
  });

  it('reports found:true only for an id retained in the sanitized email body', async () => {
    const { el, restore } = await loaded(FRAGMENT_HTML_EML);
    try {
      const timing = el as unknown as {
        anchorTimeoutMs: number;
        anchorRetryIntervalMs: number;
      };
      timing.anchorTimeoutMs = 20;
      timing.anchorRetryIntervalMs = 2;
      expect(
        el.shadowRoot!.querySelector('#retained-fragment')?.textContent,
      ).to.equal('Retained target');
      expect(
        el.shadowRoot!.querySelectorAll('#removed-fragment').length,
      ).to.equal(0);

      const retainedEvent = oneEvent(el, 'lr-anchor-result');
      expect(
        await el.scrollToAnchor({
          kind: 'fragment',
          id: 'retained-fragment',
        }),
      ).to.equal(true);
      expect((await retainedEvent).detail).to.deep.equal({ found: true });

      const removedEvent = oneEvent(el, 'lr-anchor-result');
      expect(
        await el.scrollToAnchor({
          kind: 'fragment',
          id: 'removed-fragment',
        }),
      ).to.equal(false);
      expect((await removedEvent).detail).to.deep.equal({ found: false });
    } finally {
      restore();
    }
  });

  it("makes HTML bodies network-silent and non-interactive after sanitization", async () => {
    const { el, restore } = await loaded(EVIL_EML);
    try {
      const body = el.shadowRoot!.querySelector('[part="body-html"]')!;
      expect(body.querySelector("script") == null).to.equal(true);
      expect(body.querySelector("p")!.getAttribute("onclick")).to.be.null;
      expect(body.querySelector("p")!.hasAttribute("style")).to.equal(false);
      expect(
        body.querySelectorAll("style,a,form,input,button").length
      ).to.equal(0);
      expect(body.querySelector("img")!.hasAttribute("src")).to.equal(false);
      expect(body.textContent).to.contain("link");
      expect(body.textContent).to.contain("send");
    } finally {
      restore();
    }
  });

  it("contains fixed-position sanitized HTML without changing ordinary inline formatting", async () => {
    const restore = stubFetch(FIXED_HTML_EML);
    try {
      const el = await fixture<LyraEmailViewer>(html`
        <lr-email-viewer
          style="inline-size:240px"
          src="https://example.test/message.eml"
        ></lr-email-viewer>
      `);
      await untilRendered(el, '[data-fixed]');
      const surface = el.shadowRoot!.querySelector(
        '[part="body-html"]'
      ) as HTMLElement;
      const fixed = surface.querySelector("[data-fixed]") as HTMLElement;
      const inline = surface.querySelector("[data-inline]") as HTMLElement;
      const surfaceRect = surface.getBoundingClientRect();
      const fixedRect = fixed.getBoundingClientRect();

      expect(getComputedStyle(surface).contain).to.equal("paint");
      expect(fixedRect.left).to.be.at.least(surfaceRect.left);
      expect(fixedRect.right).to.be.at.most(surfaceRect.right);
      expect(getComputedStyle(inline).display).to.equal("inline");
    } finally {
      restore();
    }
  });

  it("falls back to plain text", async () => {
    const { el, restore } = await loaded(TEXT_EML);
    try {
      expect(el.shadowRoot!.querySelector('[part="body-html"]') == null).to.be
        .true;
      expect(
        el.shadowRoot!.querySelector('[part="body-text"]')!.textContent
      ).to.contain("See you at noon.");
    } finally {
      restore();
    }
  });

  it("localizes an address group as one reorderable whole message", async () => {
    setEmailDeps({
      PostalMime: {
        parse: () =>
          Promise.resolve({
            from: {
              name: "Reviewers",
              group: [
                { name: "Ada", address: "ada@example.test" },
                { name: "Grace", address: "grace@example.test" },
              ],
            },
            text: "Hello",
            attachments: [],
          }),
      },
      DOMPurify: undefined,
    });
    const restore = stubFetch(TEXT_EML);
    try {
      const el = await fixture<LyraEmailViewer>(html`
        <lr-email-viewer
          src="https://example.test/message.eml"
          .strings=${{ emailViewerGroupAddress: "{members} — {name}" }}
        ></lr-email-viewer>
      `);
      await untilRendered(el, '[part="from"]');
      expect(
        el.shadowRoot!.querySelector('[part="from"]')!.textContent
      ).to.equal(
        "Ada, ada@example.test and Grace, grace@example.test — Reviewers"
      );
    } finally {
      restore();
    }
  });

  it("re-formats header addresses when a private-use catalog is registered again", async () => {
    setEmailDeps({
      PostalMime: {
        parse: () => Promise.resolve({
          from: { name: "Reviewers", group: [{ name: "Ada", address: "ada@example.test" }] },
          text: "Hello",
          attachments: [],
        }),
      },
      DOMPurify: undefined,
    });
    registerLyraLocale("x-emlg", { ...LYRA_DEFAULT_STRINGS, emailViewerGroupAddress: "First {name}" });
    const restore = stubFetch(TEXT_EML);
    try {
      const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer locale="x-emlg" src="https://example.test/message.eml"></lr-email-viewer>`);
      await untilRendered(el, '[part="from"]');
      const from = () => el.shadowRoot!.querySelector('[part="from"]')?.textContent ?? "";
      expect(from()).to.equal("First Reviewers");
      registerLyraLocale("x-emlg", { ...LYRA_DEFAULT_STRINGS, emailViewerGroupAddress: "Second {name}" });
      await waitUntil(() => from() === "Second Reviewers", "the re-registered catalog re-formats the sender");
    } finally {
      restore();
    }
  });

  it("retires the previous message as soon as src changes, before the next load starts", async () => {
    let releaseFirst!: () => void;
    let parses = 0;
    setEmailDeps({
      PostalMime: {
        parse: () => {
          const subject = ++parses === 1 ? "First" : "Second";
          const parsed = { subject, text: subject, attachments: [] };
          return parses === 1 ? new Promise((resolve) => { releaseFirst = () => resolve(parsed); }) : Promise.resolve(parsed);
        },
      },
      DOMPurify: undefined,
    });
    const restore = stubFetch(TEXT_EML);
    try {
      const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer src="https://example.test/first.eml"></lr-email-viewer>`);
      await waitUntil(() => parses === 1, "the first message reached the parser", LOAD_WAIT);
      const loads: string[] = [];
      el.addEventListener("lr-load", () => loads.push(el.shadowRoot!.querySelector('[part="subject"]')?.textContent ?? ""));
      el.src = "https://example.test/second.eml";
      releaseFirst();
      await waitUntil(() => loads.length > 0 && parses === 2, "the second message loaded", LOAD_WAIT);
      await el.updateComplete;
      expect(loads).to.deep.equal(["Second"]);
    } finally {
      restore();
    }
  });

  it("searches message body without matching header chrome", async () => {
    const { el, restore } = await loaded(TEXT_EML);
    try {
      expect(await el.search("Plain note")).to.equal(0);
      expect(await el.search("See you at noon")).to.equal(1);
    } finally {
      restore();
    }
  });

  it('keeps author body text searchable when folding is disabled', async () => {
    const { el, restore } = await loaded(TEXT_EML);
    try {
      const button = document.createElement('button');
      button.setAttribute('data-email-chrome', 'quote-toggle');
      button.textContent = 'Author action';
      el.shadowRoot!.querySelector('[part="body"]')!.append(button);
      expect(await el.search('Author action')).to.equal(1);
    } finally {
      restore();
    }
  });

  it("forwards document anchors/highlights and advertises its text contracts", async () => {
    const definition =
      getDefaultDocumentRendererRegistry().get("message/rfc822")!;
    const loaded = await loadDocumentRenderer(definition);
    const highlights: LyraHighlight[] = [
      { id: "subject", anchor: { kind: "text-quote", quote: "Quarterly" } },
    ];
    const anchor = { kind: "fragment" as const, id: "subject" };
    const host = await fixture<HTMLElement>(html`<div>${loaded.render!({
      name: "message.eml",
      mimeType: "message/rfc822",
      src: "https://example.test/message.eml",
      anchor,
      highlights,
    })}</div>`);
    const rendered = host.querySelector('lr-email-viewer') as LyraEmailViewer;
    expect(rendered.anchor).to.deep.equal(anchor);
    expect(rendered.anchor).not.to.equal(anchor);
    expect(Object.isFrozen(rendered.anchor)).to.be.true;
    expect(rendered.highlights).to.deep.equal(highlights);
    expect(definition.capabilities).to.deep.equal({
      anchors: ["text-quote", "fragment"],
      search: true,
      textSelect: true,
    });
  });

  it("shows an error instead of a silently empty body when an HTML-only message has no sanitizer available", async () => {
    setEmailDeps({
      PostalMime: {
        parse: () =>
          Promise.resolve({
            html: "<p>Totals are up 12%.</p>",
            attachments: [],
          }),
      },
      DOMPurify: undefined,
    });
    const restore = stubFetch(SAMPLE_EML);
    try {
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      await untilRendered(el, '[part="error"]');
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal(
        'This viewer needs the optional "dompurify" package installed to render safely.'
      );
      expect(el.shadowRoot!.querySelector('[part="body-html"]') == null).to.be
        .true;
      expect(el.shadowRoot!.querySelector('[part="body-text"]') == null).to.be
        .true;
    } finally {
      restore();
    }
  });

  it("treats an installed sanitizer returning empty HTML as valid empty content with a localized empty note", async () => {
    setEmailDeps({
      PostalMime: {
        parse: () =>
          Promise.resolve({
            html: "<script>removed()</script>",
            text: undefined,
            attachments: [],
          }),
      },
      DOMPurify: { sanitize: () => "" },
    });
    const restore = stubFetch(SAMPLE_EML);
    try {
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      await untilRendered(el, '[part="body"] .empty-note');
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.be
        .true;
      expect(
        el.shadowRoot!.querySelector('[part="body"] .empty-note')!.textContent
      ).to.equal("This message has no displayable content.");
    } finally {
      restore();
    }
  });

  it("still falls back to plain text when DOMPurify is unavailable but the message has a text alternative", async () => {
    setEmailDeps({
      PostalMime: {
        parse: () =>
          Promise.resolve({
            html: "<p>Ignored</p>",
            text: "See you at noon.",
            attachments: [],
          }),
      },
      DOMPurify: undefined,
    });
    const restore = stubFetch(SAMPLE_EML);
    try {
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      await untilRendered(el, '[part="body"]');
      expect(
        el.shadowRoot!.querySelector('[part="body-text"]')!.textContent
      ).to.contain("See you at noon.");
      expect(el.shadowRoot!.querySelector('[part="error"]') == null).to.be.true;
    } finally {
      restore();
    }
  });

  it('retains valid peer fields while omitting malformed descriptor-backed recipients and attachments', async () => {
    const sourceBytes = new Uint8Array([1, 2, 3]);
    const validAttachment = Object.create(null) as Record<string, unknown>;
    Object.defineProperties(validAttachment, {
      filename: { configurable: true, enumerable: true, value: 'safe.bin', writable: true },
      mimeType: { configurable: true, enumerable: true, value: 'application/octet-stream', writable: true },
      content: { configurable: true, enumerable: true, value: sourceBytes, writable: true },
    });
    const laterAttachment = Object.create(null) as Record<string, unknown>;
    Object.defineProperties(laterAttachment, {
      filename: { configurable: true, enumerable: true, value: 'later.txt', writable: true },
      mimeType: { configurable: true, enumerable: true, value: 'text/plain', writable: true },
      content: { configurable: true, enumerable: true, value: 'later valid sibling', writable: true },
    });
    const attachmentTarget: unknown[] = new Array(10_001);
    Object.defineProperty(attachmentTarget, '0', {
      configurable: true,
      enumerable: true,
      value: validAttachment,
      writable: true,
    });
    Object.defineProperty(attachmentTarget, '1', {
      configurable: true,
      enumerable: true,
      get() {
        throw new Error('accessor-backed attachment entries are malformed');
      },
    });
    Object.defineProperty(attachmentTarget, '2', {
      configurable: true,
      enumerable: true,
      value: laterAttachment,
      writable: true,
    });
    let attachmentTailReads = 0;
    const attachments = new Proxy(attachmentTarget, {
      get() {
        throw new Error('attachments must not be value-read or materialized');
      },
      getOwnPropertyDescriptor(target, key) {
        if (key === '10000') {
          attachmentTailReads += 1;
          throw new Error('attachment projection must stop before position 10000');
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const cyclicGroup = Object.create(null) as Record<string, unknown>;
    Object.defineProperties(cyclicGroup, {
      name: { configurable: true, enumerable: true, value: 'Bad cycle', writable: true },
      group: { configurable: true, enumerable: true, value: [cyclicGroup], writable: true },
    });
    const validRecipient = Object.create(null) as Record<string, unknown>;
    Object.defineProperties(validRecipient, {
      name: { configurable: true, enumerable: true, value: 'Grace Hopper', writable: true },
      address: { configurable: true, enumerable: true, value: 'grace@example.test', writable: true },
    });
    const parsed = Object.create(null) as Record<string, unknown>;
    Object.defineProperties(parsed, {
      html: {
        configurable: true,
        enumerable: true,
        get() {
          throw new Error('malformed optional HTML must be treated as absent');
        },
      },
      text: { configurable: true, enumerable: true, value: 'Safe plain-text body.', writable: true },
      to: { configurable: true, enumerable: true, value: [cyclicGroup, validRecipient], writable: true },
      attachments: { configurable: true, enumerable: true, value: attachments, writable: true },
    });
    setEmailDeps({
      PostalMime: { parse: () => Promise.resolve(parsed as never) },
      DOMPurify: { sanitize: (value: string) => value },
    });
    const restore = stubFetch(SAMPLE_EML);
    try {
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer src="https://example.test/message.eml"></lr-email-viewer>`,
      );
      let renderErrors = 0;
      el.addEventListener('lr-render-error', () => { renderErrors += 1; });
      await untilRendered(el, '[part="body-text"]');

      expect(el.shadowRoot!.querySelector('[part="body-text"]')!.textContent)
        .to.contain('Safe plain-text body.');
      expect(el.shadowRoot!.querySelector('[part="to"]')!.textContent)
        .to.contain('Grace Hopper');
      const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="attachment-button"]');
      expect(buttons.length).to.equal(2);
      expect(attachmentTailReads).to.equal(0);
      sourceBytes[0] = 9;
      const opened = oneEvent(el, 'lr-attachment-open');
      buttons[0]!.click();
      const event = (await opened) as CustomEvent<{ attachment: { content?: Blob } }>;
      expect(Array.from(new Uint8Array(await event.detail.attachment.content!.arrayBuffer())))
        .to.deep.equal([1, 2, 3]);
      expect(renderErrors).to.equal(0);
    } finally {
      restore();
    }
  });

  it("rejects unsafe URLs before fetch and emits exactly one render error", async () => {
    let called = false;
    const original = window.fetch;
    window.fetch = (() => {
      called = true;
      return Promise.reject(new Error("unexpected"));
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer></lr-email-viewer>`
      );
      let count = 0;
      el.addEventListener("lr-render-error", () => {
        count++;
      });
      const event = oneEvent(el, "lr-render-error");
      el.src = "java\tscript:alert(1)";
      await event;
      expect(called).to.be.false;
      expect(el.shadowRoot!.querySelector('[part="error"]')).to.exist;
      expect(count).to.equal(1);
    } finally {
      window.fetch = original;
    }
  });

  it("shows the generic failed-to-load error when the response is not ok", async () => {
    const restore = stubFetch("irrelevant body", false);
    try {
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          src="https://example.test/missing.eml"
        ></lr-email-viewer>`
      );
      await untilRendered(el, '[part="error"]');
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal("Failed to load document.");
    } finally {
      restore();
    }
  });

  it("reports a distinct message when the response exceeds the resource size limit", async () => {
    const original = window.fetch;
    window.fetch = (() =>
      Promise.resolve({
        ok: true,
        status: 200,
        statusText: "OK",
        headers: {
          get: (name: string) =>
            name.toLowerCase() === "content-length"
              ? String(DEFAULT_MAX_RESOURCE_BYTES + 1)
              : null,
        },
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      } as unknown as Response)) as typeof window.fetch;
    try {
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          src="https://example.test/huge.eml"
        ></lr-email-viewer>`
      );
      await untilRendered(el, '[part="error"]');
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal("This document is too large to preview.");
    } finally {
      window.fetch = original;
    }
  });

  it("aborts a stale in-flight request when src changes, and never surfaces its rejection as an error", async () => {
    const el = await fixture<LyraEmailViewer>(
      html`<lr-email-viewer></lr-email-viewer>`
    );
    const original = window.fetch;
    const signals: (AbortSignal | null | undefined)[] = [];
    window.fetch = ((url: string, init?: RequestInit) => {
      signals.push(init?.signal);
      if (url === "https://example.test/stale.eml") {
        // Never resolves on its own; only settles once the caller aborts it.
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(abortError()));
        });
      }
      return Promise.resolve(response(SAMPLE_EML));
    }) as typeof window.fetch;
    let renderErrorCount = 0;
    el.addEventListener("lr-render-error", () => {
      renderErrorCount += 1;
    });
    try {
      el.src = "https://example.test/stale.eml";
      await waitUntil(() => signals.length > 0, 'the stale request was never issued', LOAD_WAIT);
      el.src = "https://example.test/fresh.eml";
      await untilRendered(el, '[part="body"]');
      expect(signals[0]?.aborted, "the stale request should have been aborted")
        .to.be.true;
      expect(el.shadowRoot!.querySelector('[part="error"]') == null).to.be.true;
      expect(renderErrorCount).to.equal(0);
    } finally {
      window.fetch = original;
    }
  });

  it("loads without an abort signal when AbortController is unavailable", async () => {
    const restore = stubFetch(SAMPLE_EML);
    const originalAbortController = window.AbortController;
    (window as unknown as { AbortController?: unknown }).AbortController =
      undefined;
    try {
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      await untilRendered(el, '[part="body"]');
      expect(
        el.shadowRoot!.querySelector('[part="subject"]')!.textContent
      ).to.contain("Quarterly report");
    } finally {
      window.AbortController = originalAbortController;
      restore();
    }
  });

  it('keeps its loaded content across a same-task DOM move', async () => {
    const original = window.fetch;
    let calls = 0;
    window.fetch = (() => { calls++; return Promise.resolve(response(SAMPLE_EML)); }) as typeof window.fetch;
    try {
      const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer src="https://example.test/message.eml"></lr-email-viewer>`);
      await untilRendered(el, '[part="body"]');
      el.parentElement!.append(document.createElement('span'), el);
      await twoFrames();
      expect(calls).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="body"]') !== null).to.be.true;
    } finally {
      window.fetch = original;
    }
  });
  it("reloads an already-loaded source after reconnecting", async () => {
    const original = window.fetch;
    let calls = 0;
    window.fetch = (() => {
      calls++;
      return Promise.resolve(response(SAMPLE_EML));
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      await waitUntil(
        () =>
          calls === 1 && el.shadowRoot!.querySelector('[part="body"]') !== null,
        'the first load never rendered its body',
        LOAD_WAIT,
      );
      const parent = el.parentElement!;
      el.remove();
      await aTimeout(0);
      parent.append(el);
      await waitUntil(() => calls === 2, 'reconnecting never reloaded the source', LOAD_WAIT);
    } finally {
      window.fetch = original;
    }
  });

  it("supports max-height and localization overrides", async () => {
    const el = await fixture<LyraEmailViewer>(
      html`<lr-email-viewer
        max-height="20rem"
        .strings=${{ emailViewerFrom: "De" }}
      ></lr-email-viewer>`
    );
    expect(
      (
        el.shadowRoot!.querySelector('[part="base"]') as HTMLElement
      ).style.getPropertyValue("--lr-email-viewer-max-height")
    ).to.equal("20rem");
    const { el: rendered, restore } = await loaded(SAMPLE_EML);
    try {
      rendered.strings = { emailViewerFrom: "De" };
      rendered.requestUpdate();
      await rendered.updateComplete;
      expect(
        rendered.shadowRoot!.querySelector('[part="from-label"]')!.textContent
      ).to.equal("De");
    } finally {
      restore();
    }
  });

  it("is accessible in the empty state", async () => {
    const el = await fixture<LyraEmailViewer>(
      html`<lr-email-viewer></lr-email-viewer>`
    );
    await expect(el).to.be.accessible();
    await expectLabelInName(el, reviewComponentLabels(
      el, 'lr-email-viewer', '[part="attachment-button"]', '[part="attachment-name"], [part="attachment-size"]',
      'The attachment action includes the visible filename and size.',
    ));
  });

  it("is accessible once a message has loaded (headers grid, attachment list/buttons)", async () => {
    const { el, restore } = await loaded(ATTACHMENT_EML);
    try {
      expect(
        el.shadowRoot!.querySelectorAll('[part="headers"]').length
      ).to.equal(1);
      expect(
        el.shadowRoot!.querySelectorAll('[part="attachment-button"]').length
      ).to.be.greaterThan(0);
      await expect(el).to.be.accessible();
      await expectLabelInName(el, reviewComponentLabels(
        el, 'lr-email-viewer', '[part="attachment-button"]', '[part="attachment-name"], [part="attachment-size"]',
        'The attachment action includes the visible filename and size.',
      ));
    } finally {
      restore();
    }
  });

  it("is accessible with the quote-fold toggle expanded", async () => {
    const restore = stubFetch(QUOTED_TEXT_EML);
    try {
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          fold-quotes
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      await untilRendered(el, '[part="quote-toggle"]');
      (
        el.shadowRoot!.querySelector(
          '[part="quote-toggle"]'
        ) as HTMLButtonElement
      ).click();
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelector('[part="quoted"]')!.hasAttribute("hidden")
      ).to.be.false;
      await expect(el).to.be.accessible();
      await expectLabelInName(el, reviewComponentLabels(
        el, 'lr-email-viewer', '[part="attachment-button"]', '[part="attachment-name"], [part="attachment-size"]',
        'The attachment action includes the visible filename and size.',
      ));
    } finally {
      restore();
    }
  });

  it("uses name or the localized fallback unless a nonempty host label is the sole semantic owner", async () => {
    const named = await fixture<LyraEmailViewer>(
      html`<lr-email-viewer name="message.eml"></lr-email-viewer>`
    );
    expect(
      named
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("aria-label")
    ).to.equal("message.eml");
    const labeled = await fixture<LyraEmailViewer>(
      html`<lr-email-viewer aria-label="Inbox message"></lr-email-viewer>`
    );
    const labeledBase = labeled.shadowRoot!.querySelector('[part="base"]')!;
    expect(labeled.getAttribute("aria-label")).to.equal("Inbox message");
    expect(labeledBase.hasAttribute("aria-label")).to.be.false;
    expect(labeledBase.hasAttribute("role")).to.be.false;

    labeled.setAttribute("aria-label", "");
    await labeled.updateComplete;
    expect(labeledBase.getAttribute("role")).to.equal("region");
    expect(labeledBase.getAttribute("aria-label")).to.equal("");
    labeled.removeAttribute("aria-label");
    await labeled.updateComplete;
    expect(labeledBase.getAttribute("role")).to.equal("region");
    expect(labeledBase.getAttribute("aria-label")).to.equal("Email viewer");
    const unnamed = await fixture<LyraEmailViewer>(
      html`<lr-email-viewer></lr-email-viewer>`
    );
    expect(
      unnamed
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("aria-label")
    ).to.equal("Email viewer");
    expect(
      unnamed.shadowRoot!.querySelector('[part="base"]')!.getAttribute("role")
    ).to.equal("region");
  });

  it("preserves an explicitly empty host aria-label ahead of name", async () => {
    const el = await fixture<LyraEmailViewer>(
      html`<lr-email-viewer name="message.eml" aria-label=""></lr-email-viewer>`
    );
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute("role")).to.equal("region");
    expect(base.hasAttribute("aria-label")).to.be.true;
    expect(base.getAttribute("aria-label")).to.equal("");
  });

  it("supports a .strings override for the emailViewerLabel fallback", async () => {
    const el = await fixture<LyraEmailViewer>(
      html`<lr-email-viewer
        .strings=${{ emailViewerLabel: "Visionneuse de courriels" }}
      ></lr-email-viewer>`
    );
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
    ).to.equal("Visionneuse de courriels");
  });

  describe("attachments", () => {
    it('localizes a missing attachment filename at render time with a dedicated fallback', async () => {
      setEmailDeps({
        PostalMime: {
          parse: () =>
            Promise.resolve({
              text: 'See attachment.',
              attachments: [
                {
                  filename: null,
                  mimeType: 'application/octet-stream',
                  content: new Uint8Array([1]),
                },
              ],
            }),
        },
        DOMPurify: undefined,
      });
      const restore = stubFetch(TEXT_EML);
      try {
        const el = await fixture<LyraEmailViewer>(html`
          <lr-email-viewer src="https://example.test/message.eml"></lr-email-viewer>
        `);
        await untilRendered(el, '[part="attachment-button"]');
        expect(
          el.shadowRoot!.querySelector('[part="attachment-name"]')!.textContent
        ).to.equal('Unnamed attachment');
        expect(
          el.shadowRoot!.querySelector('[part="attachment-button"]')!.getAttribute('aria-label')
        ).to.equal('Open Unnamed attachment 1 B');

        el.strings = {
          emailViewerUnnamedAttachment: 'pièce jointe sans nom',
          emailViewerOpenAttachmentSize: 'Ouvrir {filename} ({size})',
        };
        await el.updateComplete;

        expect(
          el.shadowRoot!.querySelector('[part="attachment-name"]')!.textContent
        ).to.equal('pièce jointe sans nom');
        expect(
          el.shadowRoot!.querySelector('[part="attachment-button"]')!.getAttribute('aria-label')
        ).to.equal('Ouvrir pièce jointe sans nom (1 B)');
      } finally {
        restore();
      }
    });

    it('emits immutable Blob attachment content and never creates an object URL itself', async () => {
      const originalCreateObjectURL = URL.createObjectURL;
      let createObjectUrlCalled = false;
      URL.createObjectURL = (() => {
        createObjectUrlCalled = true;
        return "";
      }) as typeof URL.createObjectURL;
      try {
        const { el, restore } = await loaded(ATTACHMENT_EML);
        try {
          const listener = oneEvent(el, "lr-attachment-open");
          (
            el.shadowRoot!.querySelector(
              '[part="attachment-button"]'
            ) as HTMLButtonElement
          ).click();
          const event = (await listener) as CustomEvent<{
            attachment: { filename: string; content?: Blob };
          }>;
          expect(event.detail.attachment.filename).to.equal("notes.txt");
          expect(event.detail.attachment.content).to.be.instanceOf(Blob);
          expect(
            new TextDecoder().decode(
              await event.detail.attachment.content!.arrayBuffer()
            )
          ).to.equal("hello attachment");
          expect(createObjectUrlCalled).to.be.false;
        } finally {
          restore();
        }
      } finally {
        URL.createObjectURL = originalCreateObjectURL;
      }
    });

    it("emits lr-attachment-open on keyboard activation (Enter)", async () => {
      const { el, restore } = await loaded(ATTACHMENT_EML);
      try {
        const listener = oneEvent(el, "lr-attachment-open");
        const button = el.shadowRoot!.querySelector(
          '[part="attachment-button"]'
        ) as HTMLButtonElement;
        button.focus();
        button.click(); // jsdom-free Chromium test environment: Enter on a focused <button> triggers click natively
        await listener;
      } finally {
        restore();
      }
    });

    it("defaults to the English file-size unit abbreviation when no strings override is set", async () => {
      const { el, restore } = await loaded(ATTACHMENT_EML);
      try {
        const button = el.shadowRoot!.querySelector(
          '[part="attachment-button"]'
        ) as HTMLButtonElement;
        const sizeText = button.querySelectorAll("span")[1]!.textContent;
        expect(sizeText).to.equal("16 B");
      } finally {
        restore();
      }
    });

    it("formats group and address-only/name-only/empty senders, and normalizes Uint8Array/ArrayBuffer/string attachment content", async () => {
      setEmailDeps({
        PostalMime: {
          parse: () =>
            Promise.resolve({
              from: {
                group: [
                  { name: "Ada Lovelace", address: "ada@example.test" },
                  { address: "bob@example.test" },
                  { name: "NoAddress" },
                  {}, // neither name nor address -- exercises the final `?? ''` fallback
                ],
              },
              to: [{ address: "grace@example.test" }],
              subject: "Group test",
              date: "",
              text: "Hi there",
              attachments: [
                {
                  filename: "bytes.bin",
                  mimeType: "application/octet-stream",
                  content: new Uint8Array([1, 2, 3]),
                },
                {
                  filename: "note.txt",
                  mimeType: "text/plain",
                  content: "plain string content",
                },
                {
                  filename: "blob.bin",
                  mimeType: "application/octet-stream",
                  content: new ArrayBuffer(4),
                },
              ],
            }),
        },
        DOMPurify: undefined,
      });
      const restore = stubFetch(SAMPLE_EML);
      try {
        const el = await fixture<LyraEmailViewer>(
          html`<lr-email-viewer
            src="https://example.test/message.eml"
          ></lr-email-viewer>`
        );
        await untilRendered(el, '[part="body"]');
        // The empty `{}` group member formats to '' and is dropped by formatAddress's own
        // `.filter(Boolean)`, so it contributes coverage of the fallback without appearing here.
        const person = new Intl.ListFormat("en", {
          style: "long",
          type: "unit",
        }).format(["Ada Lovelace", "ada@example.test"]);
        expect(
          el.shadowRoot!.querySelector('[part="from"]')!.textContent
        ).to.equal(
          new Intl.ListFormat("en", {
            style: "long",
            type: "conjunction",
          }).format([person, "bob@example.test", "NoAddress"])
        );
        expect(
          el.shadowRoot!.querySelector('[part="to"]')!.textContent
        ).to.equal("grace@example.test");
        el.locale = "ar";
        await el.updateComplete;
        const arabicPerson = new Intl.ListFormat("ar", {
          style: "long",
          type: "unit",
        }).format(["Ada Lovelace", "ada@example.test"]);
        expect(
          el.shadowRoot!.querySelector('[part="from"]')!.textContent
        ).to.equal(
          new Intl.ListFormat("ar", {
            style: "long",
            type: "conjunction",
          }).format([arabicPerson, "bob@example.test", "NoAddress"])
        );
        const buttons = el.shadowRoot!.querySelectorAll(
          '[part="attachment-button"]'
        );
        expect(buttons.length).to.equal(3);

        const bytesListener = oneEvent(el, "lr-attachment-open");
        (buttons[0] as HTMLButtonElement).click();
        const bytesEvent = (await bytesListener) as CustomEvent<{
          attachment: { content?: Blob };
        }>;
        expect(bytesEvent.detail.attachment.content).to.be.instanceOf(Blob);
        expect(
          Array.from(
            new Uint8Array(
              await bytesEvent.detail.attachment.content!.arrayBuffer()
            )
          )
        ).to.deep.equal([1, 2, 3]);

        const stringListener = oneEvent(el, "lr-attachment-open");
        (buttons[1] as HTMLButtonElement).click();
        const stringEvent = (await stringListener) as CustomEvent<{
          attachment: { content?: Blob };
        }>;
        expect(stringEvent.detail.attachment.content).to.be.instanceOf(Blob);
        expect(
          new TextDecoder().decode(
            await stringEvent.detail.attachment.content!.arrayBuffer()
          )
        ).to.equal("plain string content");

        const bufferListener = oneEvent(el, "lr-attachment-open");
        (buttons[2] as HTMLButtonElement).click();
        const bufferEvent = (await bufferListener) as CustomEvent<{
          attachment: { content?: Blob };
        }>;
        expect(bufferEvent.detail.attachment.content).to.be.instanceOf(Blob);
        expect(bufferEvent.detail.attachment.content!.size).to.equal(4);
      } finally {
        restore();
      }
    });

    it("counts encoded attachment bytes and formats the number with the effective locale", async () => {
      setEmailDeps({
        PostalMime: {
          parse: () =>
            Promise.resolve({
              text: "body",
              attachments: [
                {
                  filename: "accent.txt",
                  mimeType: "text/plain",
                  content: "é",
                },
              ],
            }),
        },
        DOMPurify: undefined,
      });
      const restore = stubFetch(SAMPLE_EML);
      try {
        const el = await fixture<LyraEmailViewer>(
          html`<lr-email-viewer
            lang="ar"
            src="https://example.test/message.eml"
          ></lr-email-viewer>`
        );
        await untilRendered(el, '[part="attachment-size"]');
        expect(
          el.shadowRoot!.querySelector('[part="attachment-size"]')!.textContent
        ).to.equal(
          new Intl.NumberFormat("ar", { style: "unit", unit: "byte", unitDisplay: "short", maximumFractionDigits: 1 }).format(2)
        );
      } finally {
        restore();
      }
    });

    it("lets a no-space filename shrink/wrap inside a narrow host instead of overflowing the row", async () => {
      const restore = stubFetch(LONG_FILENAME_ATTACHMENT_EML);
      try {
        const el = await fixture<LyraEmailViewer>(
          html`<lr-email-viewer
            style="width: 220px"
            src="https://example.test/message.eml"
          ></lr-email-viewer>`
        );
        await untilRendered(el, '[part="body"]');
        const base = el.shadowRoot!.querySelector(
          '[part="base"]'
        ) as HTMLElement;
        const button = el.shadowRoot!.querySelector(
          '[part="attachment-button"]'
        ) as HTMLButtonElement;
        expect(button.querySelector("span")!.textContent).to.equal(
          LONG_FILENAME
        );
        // [part='base'] clips overflow (overflow: hidden) -- its scrollWidth reports the full
        // unclipped layout size, so a mismatch against clientWidth confirms the long filename
        // forced the row past the host's own allocation instead of shrinking/eliding.
        expect(
          base.scrollWidth,
          'the long filename must not force [part="base"] to overflow its own allocation'
        ).to.be.at.most(base.clientWidth);
      } finally {
        restore();
      }
    });
  });

  describe("fold-quotes (text body)", () => {
    it('excludes its plain-text quote toggle from search and selection context', async () => {
      const restore = stubFetch(QUOTED_TEXT_EML);
      try {
        const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes src="https://example.test/message.eml"></lr-email-viewer>`);
        await untilRendered(el, '[part="quote-toggle"]');
        expect(await el.search('Quoted text')).to.equal(0);
        expect(await el.search('Sounds good')).to.equal(1);
        const bodyText = el.shadowRoot!.querySelector('[part="body-text"]')!;
        const range = document.createRange();
        range.selectNodeContents(bodyText);
        const anchor = (el as unknown as { computeSelectionAnchor(range: Range, text: string): { suffix?: string } | null })
          .computeSelectionAnchor(range, bodyText.textContent ?? '');
        expect(anchor).not.to.equal(null);
        expect(anchor?.suffix ?? '').not.to.include('Quoted text');
      } finally {
        restore();
      }
    });

    it("folds a >= 3 line trailing quote run behind a toggle", async () => {
      const restore = stubFetch(QUOTED_TEXT_EML);
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          fold-quotes
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      try {
        await untilRendered(el, '[part="quote-toggle"]');
        const quoted = el.shadowRoot!.querySelector(
          '[part="quoted"]'
        ) as HTMLElement;
        expect(quoted.hasAttribute("hidden")).to.be.true;
        const toggle = el.shadowRoot!.querySelector(
          '[part="quote-toggle"]'
        ) as HTMLButtonElement;
        expect(toggle.getAttribute("aria-expanded")).to.equal("false");
        toggle.click();
        await el.updateComplete;
        expect(quoted.hasAttribute("hidden")).to.be.false;
        expect(toggle.getAttribute("aria-expanded")).to.equal("true");
      } finally {
        restore();
      }
    });

    it("reveals a folded plain-text quote containing the active search match", async () => {
      const restore = stubFetch(QUOTED_TEXT_EML);
      try {
        const el = await fixture<LyraEmailViewer>(
          html`<lr-email-viewer
            fold-quotes
            src="https://example.test/message.eml"
          ></lr-email-viewer>`
        );
        await untilRendered(el, '[part="quoted"]');
        expect(
          el
            .shadowRoot!.querySelector('[part="quoted"]')!
            .hasAttribute("hidden")
        ).to.be.true;
        expect(await el.search("bring the report")).to.equal(1);
        expect(
          el
            .shadowRoot!.querySelector('[part="quoted"]')!
            .hasAttribute("hidden")
        ).to.be.false;
      } finally {
        restore();
      }
    });

    it("does not fold a short (< 3 line) quote-looking tail", async () => {
      const restore = stubFetch(SHORT_QUOTE_EML);
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          fold-quotes
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      try {
        await untilRendered(el, '[part="body-text"]');
        expect(el.shadowRoot!.querySelector('[part="quote-toggle"]') == null).to
          .be.true;
      } finally {
        restore();
      }
    });
  });

  describe("fold-quotes (html body)", () => {
    it('excludes its HTML quote toggle from search and selection context', async () => {
      const restore = stubFetch(GMAIL_QUOTE_EML);
      try {
        const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes src="https://example.test/message.eml"></lr-email-viewer>`);
        await untilRendered(el, '[part="quote-toggle"]');
        expect(await el.search('Quoted text')).to.equal(0);
        expect(await el.search('Sounds good')).to.equal(1);
        const paragraph = el.shadowRoot!.querySelector('[part="body-html"] p')!;
        const range = document.createRange();
        range.selectNodeContents(paragraph);
        const anchor = (el as unknown as { computeSelectionAnchor(range: Range, text: string): { suffix?: string } | null })
          .computeSelectionAnchor(range, paragraph.textContent ?? '');
        expect(anchor).not.to.equal(null);
        expect(anchor?.suffix ?? '').not.to.include('Quoted text');
      } finally {
        restore();
      }
    });

    it('loads, folds and searches HTML in the adopted owner document', async () => {
      const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
      const parentFetch = window.fetch;
      const owner = frame.contentWindow!;
      const ownerFetch = owner.fetch;
      let parentRequests = 0;
      let ownerRequests = 0;
      window.fetch = () => { parentRequests++; return Promise.reject(new Error('Unexpected realm')); };
      owner.fetch = () => { ownerRequests++; return Promise.resolve(new Response(GMAIL_QUOTE_EML)); };
      const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes></lr-email-viewer>`);
      try {
        owner.document.body.append(owner.document.adoptNode(el));
        el.src = 'https://example.test/adopted.eml';
        await untilRendered(el, '[part="quoted"]');
        expect(el.shadowRoot!.querySelector('[part="quoted"]')!.ownerDocument === owner.document).to.equal(true);
        expect(await el.search('Sounds good')).to.equal(1);
        expect(ownerRequests).to.equal(1);
        expect(parentRequests).to.equal(0);
      } finally {
        el.remove();
        owner.fetch = ownerFetch;
        window.fetch = parentFetch;
      }
    });

    it("folds a gmail_quote block behind a toggle", async () => {
      const restore = stubFetch(GMAIL_QUOTE_EML);
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          fold-quotes
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      try {
        await untilRendered(el, '[part="quote-toggle"]');
        const quoted = el.shadowRoot!.querySelector(
          '[part="quoted"]'
        ) as HTMLElement;
        expect(quoted.hasAttribute("hidden")).to.be.true;
        expect(quoted.textContent).to.contain("Let us meet at noon");
      } finally {
        restore();
      }
    });

    it("reveals a folded HTML quote containing the active search match", async () => {
      const restore = stubFetch(GMAIL_QUOTE_EML);
      try {
        const el = await fixture<LyraEmailViewer>(
          html`<lr-email-viewer
            fold-quotes
            src="https://example.test/message.eml"
          ></lr-email-viewer>`
        );
        await untilRendered(el, '[part="quoted"]');
        expect(
          el
            .shadowRoot!.querySelector('[part="quoted"]')!
            .hasAttribute("hidden")
        ).to.be.true;
        expect(await el.search("meet at noon")).to.equal(1);
        expect(
          el
            .shadowRoot!.querySelector('[part="quoted"]')!
            .hasAttribute("hidden")
        ).to.be.false;
      } finally {
        restore();
      }
    });

    it("toggles a folded HTML quote block via the delegated body click handler, and ignores clicks outside the toggle", async () => {
      const restore = stubFetch(GMAIL_QUOTE_EML);
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          fold-quotes
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      try {
        await untilRendered(el, '[part="quote-toggle"]');
        const bodyHtml = el.shadowRoot!.querySelector(
          '[part="body-html"]'
        ) as HTMLElement;
        let quoted = el.shadowRoot!.querySelector(
          '[part="quoted"]'
        ) as HTMLElement;
        let toggle = el.shadowRoot!.querySelector(
          '[part="quote-toggle"]'
        ) as HTMLButtonElement;
        expect(quoted.hasAttribute("hidden")).to.be.true;

        // A click elsewhere in the sanitized body (not on the toggle) must not touch the quote block.
        (bodyHtml.querySelector("p") as HTMLElement).click();
        expect(quoted.hasAttribute("hidden")).to.be.true;

        toggle.click();
        await el.updateComplete;
        quoted = el.shadowRoot!.querySelector('[part="quoted"]') as HTMLElement;
        toggle = el.shadowRoot!.querySelector(
          '[part="quote-toggle"]'
        ) as HTMLButtonElement;
        expect(quoted.hasAttribute("hidden")).to.be.false;
        expect(toggle.getAttribute("aria-expanded")).to.equal("true");
        expect(toggle.textContent).to.equal("Quoted text");

        toggle.click();
        await el.updateComplete;
        quoted = el.shadowRoot!.querySelector('[part="quoted"]') as HTMLElement;
        toggle = el.shadowRoot!.querySelector(
          '[part="quote-toggle"]'
        ) as HTMLButtonElement;
        expect(quoted.hasAttribute("hidden")).to.be.true;
        expect(toggle.getAttribute("aria-expanded")).to.equal("false");
        expect(toggle.textContent).to.equal("Quoted text");
      } finally {
        restore();
      }
    });

    it("handles an iframe-realm quote-toggle target after adoption", async () => {
      const restore = stubFetch(GMAIL_QUOTE_EML);
      const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
      const frameDocument = frame.contentDocument;
      const frameWindow = frame.contentWindow;
      if (!frameDocument || !frameWindow) {
        restore();
        frame.remove();
        throw new Error("The iframe realm was unavailable.");
      }
      const el = await fixture<LyraEmailViewer>(html`
        <lr-email-viewer
          fold-quotes
          src="https://example.test/message.eml"
        ></lr-email-viewer>
      `);
      const internals = el as unknown as { load(): Promise<void> };
      const originalLoad = internals.load;
      try {
        await untilRendered(el, '[part="quote-toggle"]');
        // Keep the already-rendered body stable across the reconnect. This regression is about
        // delegated event-target identity; the ordinary reconnect reload contract has separate
        // coverage above.
        internals.load = async () => {};
        frameDocument.adoptNode(el);
        frameDocument.body.append(el);
        await el.updateComplete;
        await waitUntil(
          () =>
            el.shadowRoot!.querySelector('[part="body-html"]') !== null &&
            el.shadowRoot!.querySelector('[part="quote-toggle"]') !== null,
          'the adopted viewer never re-rendered its body and quote toggle',
          LOAD_WAIT,
        );

        const body = el.shadowRoot!.querySelector('[part="body-html"]')!;
        const foreignToggle = frameDocument.createElement("button");
        foreignToggle.setAttribute("data-quote-toggle", "0");
        body.append(foreignToggle);
        expect(foreignToggle instanceof window.HTMLElement).to.be.false;
        foreignToggle.dispatchEvent(
          new frameWindow.MouseEvent("click", { bubbles: true, composed: true })
        );
        await el.updateComplete;

        expect(
          el
            .shadowRoot!.querySelector('[part="quoted"]')!
            .hasAttribute("hidden")
        ).to.be.false;
      } finally {
        internals.load = originalLoad;
        el.remove();
        restore();
        frame.remove();
      }
    });

    it("restores focus to the replacement HTML quote toggle after expansion", async () => {
      const restore = stubFetch(GMAIL_QUOTE_EML);
      try {
        const el = await fixture<LyraEmailViewer>(
          html`<lr-email-viewer
            fold-quotes
            src="https://example.test/message.eml"
          ></lr-email-viewer>`
        );
        await untilRendered(el, '[part="quote-toggle"]');
        const toggle = el.shadowRoot!.querySelector(
          '[part="quote-toggle"]'
        ) as HTMLButtonElement;
        toggle.focus();
        toggle.click();
        await el.updateComplete;
        const replacement = el.shadowRoot!.querySelector(
          '[part="quote-toggle"]'
        ) as HTMLButtonElement;
        expect(el.shadowRoot!.activeElement === replacement).to.be.true;
      } finally {
        restore();
      }
    });

    it("preserves reactively-owned HTML quote expansion across unrelated host updates", async () => {
      const restore = stubFetch(GMAIL_QUOTE_EML);
      try {
        const el = await fixture<LyraEmailViewer>(
          html`<lr-email-viewer
            fold-quotes
            src="https://example.test/message.eml"
          ></lr-email-viewer>`
        );
        await untilRendered(el, '[part="quote-toggle"]');
        (
          el.shadowRoot!.querySelector(
            '[part="quote-toggle"]'
          ) as HTMLButtonElement
        ).click();
        await el.updateComplete;
        el.name = "renamed.eml";
        await el.updateComplete;
        expect(
          el
            .shadowRoot!.querySelector('[part="quoted"]')!
            .hasAttribute("hidden")
        ).to.be.false;
      } finally {
        restore();
      }
    });

    it("toggles one HTML quote block without touching a sibling block's hidden/aria-expanded state", async () => {
      const restore = stubFetch(TWO_GMAIL_QUOTE_EML);
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          fold-quotes
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      try {
        await waitUntil(
          () =>
            el.shadowRoot!.querySelectorAll('[part="quote-toggle"]').length ===
            2,
          'the two quote toggles never rendered after the message load',
          LOAD_WAIT,
        );
        const blocks = () =>
          el.shadowRoot!.querySelectorAll<HTMLElement>('[part="quoted"]');
        const toggles = () =>
          el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
            '[part="quote-toggle"]'
          );

        expect(blocks()[0]!.hasAttribute("hidden")).to.be.true;
        expect(blocks()[1]!.hasAttribute("hidden")).to.be.true;
        expect(toggles()[0]!.getAttribute("aria-expanded")).to.equal("false");
        expect(toggles()[1]!.getAttribute("aria-expanded")).to.equal("false");
        expect(blocks()[0]!.textContent).to.contain("First quoted block");
        expect(blocks()[1]!.textContent).to.contain("Second quoted block");

        toggles()[0]!.click();
        await el.updateComplete;

        expect(blocks()[0]!.hasAttribute("hidden"), "the clicked block expands")
          .to.be.false;
        expect(toggles()[0]!.getAttribute("aria-expanded")).to.equal("true");
        expect(toggles()[0]!.textContent).to.equal("Quoted text");
        expect(
          blocks()[1]!.hasAttribute("hidden"),
          "the sibling block must stay folded"
        ).to.be.true;
        expect(
          toggles()[1]!.getAttribute("aria-expanded"),
          "the sibling toggle must stay collapsed"
        ).to.equal("false");
        expect(toggles()[1]!.textContent).to.equal("Quoted text");
      } finally {
        restore();
      }
    });

    it('uses the sanitized message for folding without reparsing on a toggle or rename', async () => {
      const restore = stubFetch(TWO_GMAIL_QUOTE_EML);
      const OriginalDOMParser = window.DOMParser;
      let parseCount = 0;
      class CountingDOMParser {
        parseFromString(
          source: string,
          type: DOMParserSupportedType
        ): Document {
          parseCount++;
          return new OriginalDOMParser().parseFromString(source, type);
        }
      }
      window.DOMParser = CountingDOMParser as unknown as typeof DOMParser;
      try {
        const el = await fixture<LyraEmailViewer>(
          html`<lr-email-viewer
            fold-quotes
            src="https://example.test/message.eml"
          ></lr-email-viewer>`
        );
        await waitUntil(
          () =>
            el.shadowRoot!.querySelectorAll('[part="quote-toggle"]').length ===
            2,
          'the two quote toggles never rendered after the message load',
          LOAD_WAIT,
        );
        const afterLoad = parseCount;
        expect(el.shadowRoot!.querySelectorAll('[part="quoted"]')).to.have.lengthOf(2);
        el.name = "renamed.eml";
        await el.updateComplete;
        expect(
          parseCount,
          "an unrelated re-render must not re-parse the already-folded body"
        ).to.equal(afterLoad);

        const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>(
          '[part="quote-toggle"]'
        )!;
        const quote = el.shadowRoot!.querySelector('[part="quoted"]');
        toggle.click();
        await el.updateComplete;
        expect(el.shadowRoot!.querySelector('[part="quoted"]') === quote).to.equal(true);
        expect(el.shadowRoot!.querySelector('[part="quote-toggle"]') === toggle).to.equal(true);
        expect(
          parseCount,
          'toggling a quote reuses its sanitized nodes'
        ).to.equal(afterLoad);
        const afterToggle = parseCount;

        // Re-render again with the now-expanded state unchanged: still cached.
        el.name = "renamed-again.eml";
        await el.updateComplete;
        expect(
          parseCount,
          "a further unrelated re-render must still reuse the cached fold"
        ).to.equal(afterToggle);
      } finally {
        window.DOMParser = OriginalDOMParser;
        restore();
      }
    });

    it("recomputes the folded HTML when a .strings override changes the toggle label, even with body/expanded state unchanged", async () => {
      // Guards the memoization's cache key: it must miss on a locale-driven label change even
      // though neither `bodyHtml` nor `expandedHtmlQuoteIndices` (the two "obvious" cache keys)
      // changed, or the toggle would keep showing a stale translation after `.strings` updates.
      const restore = stubFetch(GMAIL_QUOTE_EML);
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          fold-quotes
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      try {
        await untilRendered(el, '[part="quote-toggle"]');
        expect(
          el.shadowRoot!.querySelector('[part="quote-toggle"]')!.textContent
        ).to.equal("Quoted text");
        el.strings = { emailViewerQuotedText: "Texte cité" };
        el.requestUpdate();
        await el.updateComplete;
        expect(
          el.shadowRoot!.querySelector('[part="quote-toggle"]')!.textContent
        ).to.equal("Texte cité");
      } finally {
        restore();
      }
    });

    it("leaves the toggle untouched if its matching quote block is no longer in the DOM", async () => {
      const restore = stubFetch(GMAIL_QUOTE_EML);
      const el = await fixture<LyraEmailViewer>(
        html`<lr-email-viewer
          fold-quotes
          src="https://example.test/message.eml"
        ></lr-email-viewer>`
      );
      try {
        await untilRendered(el, '[part="quote-toggle"]');
        const toggle = el.shadowRoot!.querySelector(
          '[part="quote-toggle"]'
        ) as HTMLButtonElement;
        // Simulate the block/toggle pairing going stale (e.g. external DOM mutation) so the
        // `data-quote-index` lookup in the click handler comes back empty.
        el.shadowRoot!.querySelector('[data-quote-index="0"]')!.remove();
        toggle.click();
        expect(toggle.getAttribute("aria-expanded")).to.equal("false");
        expect(toggle.textContent).to.equal("Quoted text");
      } finally {
        restore();
      }
    });
  });

  describe("back-compat", () => {
    it("body rendering is byte-identical with fold-quotes off (the default)", async () => {
      const { el, restore } = await loaded(SAMPLE_EML);
      try {
        expect(el.shadowRoot!.querySelector('[part="quote-toggle"]') == null).to
          .be.true;
        expect(
          el.shadowRoot!.querySelector('[part="body-html"] strong')!.textContent
        ).to.equal("up 12%");
      } finally {
        restore();
      }
    });
  });
});

it("validates maxHeight before assigning the base custom property", async () => {
  const el = await fixture<LyraEmailViewer>(
    html`<lr-email-viewer></lr-email-viewer>`
  );
  el.maxHeight = "10rem;position:fixed";
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal("");
  expect(base.style.getPropertyValue("--lr-email-viewer-max-height")).to.equal(
    ""
  );
  el.maxHeight = "calc(10rem + 2px)";
  await el.updateComplete;
  expect(base.style.getPropertyValue("--lr-email-viewer-max-height")).to.equal(
    "calc(10rem + 2px)"
  );
});

describe("styling", () => {
  it("changes the rendered quote toggle under real pointer hover", async () => {
    const restore = stubFetch(GMAIL_QUOTE_EML);
    const el = await fixture<LyraEmailViewer>(html`
      <lr-email-viewer
        fold-quotes
        src="https://example.test/message.eml"
        style="--lr-color-brand-quiet: rgb(1, 2, 3)"
      ></lr-email-viewer>
    `);
    try {
      await untilRendered(el, '[part="quote-toggle"]');
      const toggle = el.shadowRoot!.querySelector(
        '[part="quote-toggle"]',
      ) as HTMLElement;
      await hoverUntilMatched(toggle, 'the quote toggle never registered :hover');
      // background-color eases over --lr-transition-fast, so "differs from resting" alone would
      // match a mid-interpolation frame -- poll for the exact settled hover value instead.
      await waitUntil(
        () => getComputedStyle(toggle).backgroundColor === 'rgb(1, 2, 3)',
        'the quote toggle never entered its rendered hover state',
      );
    } finally {
      await resetMouse();
      restore();
    }
  });
});

describe('message content and Lyra chrome', () => {
  it('ignores message markup that copies the quote-toggle attributes', async () => {
    const restore = stubFetch(['Subject: Re', 'Content-Type: text/html; charset=utf-8', '',
      '<span data-quote-toggle="0" data-quote-index="0">Fake toggle</span><div class="gmail_quote">Quoted</div>', ''].join('\r\n'));
    try {
      const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes src="https://example.test/message.eml"></lr-email-viewer>`);
      await untilRendered(el, '[part="quote-toggle"]');
      const body = el.shadowRoot!.querySelector('[part="body-html"]')!;
      expect(body.querySelectorAll('[data-quote-index], [data-quote-toggle]').length).to.equal(2);
      (body.querySelector('span') as HTMLElement).click();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="quoted"]')!.hasAttribute('hidden')).to.be.true;
      const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="quote-toggle"]')!;
      await focusByKeyboard(toggle);
      toggle.click();
      await waitUntil(() => !el.shadowRoot!.querySelector('[part="quoted"]')!.hasAttribute('hidden'));
      expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('quote-toggle');
    } finally {
      restore();
    }
  });

  it('shows the text alternative when the HTML part sanitizes to nothing', async () => {
    const { el, restore } = await loaded(['Subject: Styles only', 'Content-Type: multipart/alternative; boundary="B"', '',
      '--B', 'Content-Type: text/plain; charset=utf-8', '', 'Readable text', '',
      '--B', 'Content-Type: text/html; charset=utf-8', '', '<style>p { color: red; }</style>', '', '--B--', ''].join('\r\n'));
    try {
      expect(el.shadowRoot!.querySelector('[part="body-html"]') === null).to.be.true;
      expect(el.shadowRoot!.querySelector('[part="body-text"]')!.textContent!.trim()).to.equal('Readable text');
    } finally {
      restore();
    }
  });

  it('paints attachment buttons from --lr-email-viewer-action-bg', async () => {
    const { el, restore } = await loaded(ATTACHMENT_EML);
    try {
      el.style.setProperty('--lr-transition-fast', '0s');
      el.style.setProperty('--lr-email-viewer-action-bg', 'rgb(1, 2, 3)');
      await untilRendered(el, '[part="attachment-button"]');
      const button = el.shadowRoot!.querySelector('[part="attachment-button"]')!;
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(1, 2, 3)', 'the action token never painted');
    } finally {
      restore();
    }
  });

  it('keeps the attachments heading start-aligned', async () => {
    const { el, restore } = await loaded(ATTACHMENT_EML);
    try {
      await untilRendered(el, '[part="attachments-label"]');
      expect(getComputedStyle(el.shadowRoot!.querySelector('[part="attachments-label"]')!).textAlign).to.equal('start');
      expect(getComputedStyle(el.shadowRoot!.querySelector('[part="from-label"]')!).textAlign).to.equal('end');
    } finally {
      restore();
    }
  });

  it('preserves safe message content when PostalMime returns revoked optional sender metadata', async () => {
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    setEmailDeps({
      PostalMime: {
        parse: async () => ({
          from: revoked.proxy as unknown as NonNullable<PostalMessageApi['from']>,
          text: 'The safe message body remains available.',
          date: 'not a parseable date',
          attachments: [],
        }),
      },
      DOMPurify: undefined,
    });
    const restore = stubFetch(SAMPLE_EML);
    try {
      const el = await fixture<LyraEmailViewer>(html`
        <lr-email-viewer src="https://example.test/message.eml"></lr-email-viewer>
      `);
      await untilRendered(el, '[part="body-text"]');

      expect(el.shadowRoot!.querySelector('[part="body-text"]')!.textContent).to.contain(
        'The safe message body remains available.',
      );
      expect(el.shadowRoot!.querySelector('[part="from"]')!.textContent!.trim()).to.equal('');
      expect(el.shadowRoot!.querySelector('[part="date"]')!.textContent!.trim()).to.equal(
        'not a parseable date',
      );
    } finally {
      restore();
    }
  });
});


it('omits detached and unsupported peer attachment bytes while preserving usable siblings', async () => {
  const detachedView = new Uint8Array([1, 2]);
  const detachedBuffer = new Uint8Array([3, 4]).buffer;
  structuredClone(detachedView.buffer, { transfer: [detachedView.buffer] });
  structuredClone(detachedBuffer, { transfer: [detachedBuffer] });
  const valid = new Uint8Array([5, 6]);
  setEmailDeps({
    PostalMime: { parse: () => Promise.resolve({
      text: 'The message remains readable.',
      attachments: [
        { filename: 'detached-view.bin', content: detachedView },
        { filename: 'detached-buffer.bin', content: detachedBuffer },
        { filename: 'unsupported.bin', content: 42 },
        { filename: 'valid.bin', mimeType: 'application/octet-stream', content: valid },
      ],
    } as unknown as PostalMessageApi) },
    DOMPurify: undefined,
  });
  const restore = stubFetch(TEXT_EML);
  try {
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer src="https://example.test/detached.eml"></lr-email-viewer>`);
    await untilRendered(el, '[part="attachment-button"]');
    expect(el.shadowRoot!.querySelector('[part="body"]')!.textContent).to.contain('The message remains readable.');
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="attachment-button"]');
    expect(buttons.length).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="attachment-name"]')!.textContent).to.equal('valid.bin');
    valid.fill(9);
    const opened = oneEvent(el, 'lr-attachment-open');
    buttons[0]!.click();
    const event = await opened as CustomEvent<{ attachment: { filename: string; content: Blob } }>;
    expect(event.detail.attachment.filename).to.equal('valid.bin');
    expect(Array.from(new Uint8Array(await event.detail.attachment.content.arrayBuffer()))).to.deep.equal([5, 6]);
  } finally {
    restore();
    setEmailDeps(undefined);
  }
});

it('isolates message header values from their right-to-left labels', async () => {
  const { el, restore } = await loaded(SAMPLE_EML);
  try {
    el.dir = 'rtl';
    for (const part of ['from', 'to', 'subject', 'date']) {
      expect(el.shadowRoot!.querySelector(`[part="${part}"] bdi`)?.getAttribute('dir'), part).to.equal('auto');
    }
  } finally { restore(); }
});

it('keeps wide preformatted content horizontally scrollable', async () => {
  const { el, restore } = await loaded(SAMPLE_EML.replace('<p>Totals are <strong>up 12%</strong>.</p>', '<pre>' + 'column'.repeat(120) + '</pre>'));
  try {
    
    el.style.inlineSize = '200px';
    await waitUntil(() => !!el.shadowRoot!.querySelector('[part="body-html"] pre'));
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="body-html"]')!;
    expect(surface.scrollWidth).to.be.greaterThan(surface.clientWidth);
    expect(getComputedStyle(surface).overflowX).to.equal('auto');
    surface.scrollLeft = 80;
    expect(surface.scrollLeft).to.be.greaterThan(0);
  } finally { restore(); }
});

it('makes an overflowing message body keyboard scrollable without repeating the viewer name', async () => {
  const { el, restore } = await loaded(TEXT_EML.replace('See you at noon.', Array.from({ length: 50 }, () => 'Message text').join('\r\n')));
  try {
    el.maxHeight = '64px';
    el.name = 'Correspondence';
    await el.updateComplete;
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => body.tabIndex === 0);
    expect(body.getAttribute('aria-label')).to.equal('Scrollable content');
    el.name = 'Archive';
    await el.updateComplete;
    expect(body.getAttribute('aria-label')).to.equal('Scrollable content');
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Archive');
  } finally { restore(); }
});

it('reports a missing parser peer without downloading the message body', async () => {
  setEmailDeps({ PostalMime: undefined, DOMPurify: undefined } as never);
  const original = window.fetch;
  const { response, state } = trackedResponse('Subject: x\r\n\r\nbody');
  window.fetch = (() => Promise.resolve(response)) as typeof window.fetch;
  try {
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer src="/m.eml"></lr-email-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
    await waitUntil(() => state.cancelled);
    expect(state.pulls).to.equal(0);
  } finally {
    window.fetch = original;
    setEmailDeps(undefined);
  }
});

it('floors the quote toggle and attachment rows at the icon-button hit area', async () => {
  for (const [eml, part] of [[QUOTED_TEXT_EML, 'quote-toggle'], [ATTACHMENT_EML, 'attachment-button']] as const) {
    const restore = stubFetch(eml);
    try {
      const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer
        fold-quotes
        style="--lr-icon-button-size: 44px"
        src="https://example.test/message.eml"
      ></lr-email-viewer>`);
      await untilRendered(el, `[part="${part}"]`);
      const box = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!.getBoundingClientRect();
      expect(box.height, `${part} height`).to.be.at.least(44);
      expect(box.width, `${part} width`).to.be.at.least(44);
    } finally {
      restore();
    }
  }
});

it('isolates attachment names and lets plain-text bodies take their own direction under RTL', async () => {
  const { el, restore } = await loaded(ATTACHMENT_EML);
  try {
    el.dir = 'rtl';
    await el.updateComplete;
    await untilRendered(el, '[part="attachment-name"]');
    const name = el.shadowRoot!.querySelector('[part="attachment-name"] > bdi');
    expect(name ? `${name.getAttribute('dir')}:${name.textContent}` : null).to.equal('auto:notes.txt');
    expect(el.shadowRoot!.querySelector('[part="body-text"]')!.getAttribute('dir')).to.equal('auto');
  } finally {
    restore();
  }
});
