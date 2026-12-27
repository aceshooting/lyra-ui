import { openedUrls } from '../../../../test/viewer-link-opens.js';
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
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { SAMPLE_EML, TEXT_EML, ATTACHMENT_EML, QUOTED_TEXT_EML, response, stubFetch, LOAD_WAIT, untilRendered } from '../../../../test/email-viewer-fixtures.js';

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
  });});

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

it('routes captured external links through cancelable lr-link-activate by default and keeps them passive when links="off"', async () => {
  const htmlEml = [
    'From: Alice <alice@example.test>',
    'To: Bob <bob@example.test>',
    'Subject: Links',
    'Content-Type: text/html; charset=utf-8',
    '',
    '<p><a href="https://example.org/mail">Open link</a></p>',
  ].join('\r\n');
  const { el, restore } = await loaded(htmlEml);
  try {
    expect(el.links).to.equal('event');
    await waitUntil(() => el.shadowRoot!.querySelector('[part="body-html"] a') !== null);
    const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="body-html"] a')!;
    expect(link.hasAttribute('href')).to.equal(false);
    const activated: string[] = [];
    el.addEventListener('lr-link-activate', (event) => { activated.push(event.detail.href); });
    link.click();
    expect(activated).to.deep.equal(['https://example.org/mail']);
    // A source assigned by a listener retires the link at once, before the next update.
    expect(openedUrls(el, link)).to.deep.equal(['https://example.org/mail']);
    expect(openedUrls(el, link, () => { el.src = 'https://example.test/next.eml'; })).to.deep.equal([]);

    const passive = await fixture<LyraEmailViewer>(html`<lr-email-viewer links="off" src="https://example.test/message-off.eml"></lr-email-viewer>`);
    await waitUntil(() => passive.shadowRoot!.querySelector('[part="body-html"]') !== null);
    expect(passive.shadowRoot!.querySelectorAll('[part="body-html"] a').length).to.equal(0);
  } finally {
    restore();
  }
});

it('paints forced-colors border and hover outline cues on attachment and quote-toggle buttons', async () => {
  if (!(await enterForcedColors())) return;
  const { el, restore } = await loaded(ATTACHMENT_EML);
  try {
    const probe = await fixture<HTMLDivElement>(html`<div>
      <span id="borderProbe" style="forced-color-adjust: none; border: 1px solid ButtonBorder"></span>
      <span id="hlProbe" style="forced-color-adjust: none; outline: 1px solid Highlight"></span>
    </div>`);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="attachment-button"]')!;
    expect(getComputedStyle(button).borderTopStyle).to.equal('solid');
    expect(getComputedStyle(button).borderTopColor).to.equal(
      getComputedStyle(probe.querySelector('#borderProbe')!).borderTopColor,
    );
    const rect = button.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
    expect(getComputedStyle(button).outlineStyle).to.equal('solid');
    expect(getComputedStyle(button).outlineColor).to.equal(
      getComputedStyle(probe.querySelector('#hlProbe')!).outlineColor,
    );
  } finally {
    await resetMouse();
    restore();
    await setForcedColors('none');
  }
});
