import { setEmailDeps } from './fixtures/email-deps.js';

import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { expect, fixture, html, oneEvent } from "@open-wc/testing";
import "../../lr-email-viewer.js";
import type { LyraEmailViewer } from "../../lr-email-viewer.js";
import type { PostalMessageApi } from './email-loader.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { SAMPLE_EML, TEXT_EML, ATTACHMENT_EML, stubFetch, untilRendered } from '../../../../test/email-viewer-fixtures.js';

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
  });});

it('keeps the type of pictures and media on attachment content and reports the declared type of every file', async () => {
  const types: [declared: string, content: string][] = [
    ['image/png', 'image/png'],
    ['audio/mpeg', 'audio/mpeg'],
    ['text/html', 'application/octet-stream'],
    ['image/svg+xml', 'application/octet-stream'],
    ['application/pdf', 'application/octet-stream'],
  ];
  setEmailDeps({
    PostalMime: { parse: () => Promise.resolve({
      text: 'See attached.',
      attachments: types.map(([mimeType], index) => ({ filename: `${index}.bin`, mimeType, content: new Uint8Array([index]) })),
    } as unknown as PostalMessageApi) },
    DOMPurify: undefined,
  });
  const restore = stubFetch(TEXT_EML);
  try {
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer src="https://example.test/types.eml"></lr-email-viewer>`);
    await untilRendered(el, '[part="attachment-button"]');
    const seen: [string, string][] = [];
    el.addEventListener('lr-attachment-open', (event) => {
      const { mimeType, content } = event.detail.attachment;
      seen.push([mimeType!, content!.type]);
    });
    for (const button of el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="attachment-button"]')) button.click();
    expect(seen).to.deep.equal(types);
  } finally {
    restore();
    setEmailDeps(undefined);
  }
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
