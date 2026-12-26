import { setEmailDeps } from './fixtures/email-deps.js';

import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { expect, fixture, html, oneEvent } from "@open-wc/testing";
import "../../lr-email-viewer.js";
import type { LyraEmailViewer } from "../../lr-email-viewer.js";
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { SAMPLE_EML, stubFetch, untilRendered } from '../../../../test/email-viewer-fixtures.js';

expectDevWarning('lyra-dompurify-unavailable');
expectDevWarning('lyra-email-viewer-postal-mime-unavailable');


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
const EVIL_EML = [
  "Subject: Evil",
  "Content-Type: text/html; charset=utf-8",
  "",
  '<style>@import url(https://example.test/a.css)</style><p onclick="bad()" style="background:url(https://example.test/bg.png)">Click</p><img src="https://example.test/pixel.png"><a href="https://example.test/nav">link</a><form action="https://example.test/post"><input><button>send</button></form><script>bad()</script>',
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

describe("lr-email-viewer", () => {
  afterEach(() => setEmailDeps(undefined));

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
        body.querySelectorAll('style,form,input,button').length
      ).to.equal(0);
      expect(body.querySelectorAll('a[href]').length).to.equal(0);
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
  });});
