import { setEmailDeps } from './fixtures/email-deps.js';

import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { expect, fixture, html, waitUntil } from "@open-wc/testing";
import "../../lr-email-viewer.js";
import type { LyraEmailViewer } from "../../lr-email-viewer.js";
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { SAMPLE_EML, QUOTED_TEXT_EML, TEXT_EML, stubFetch, LOAD_WAIT, untilRendered } from '../../../../test/email-viewer-fixtures.js';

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
  });});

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

describe('a search right after a new message', () => {
  it('keeps the query for the new message when only the former one has it in a folded quote', async () => {
    let restore = stubFetch(QUOTED_TEXT_EML);
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes src="https://example.test/message.eml"></lr-email-viewer>`);
    try {
      await untilRendered(el, '[part="quote-toggle"]');
      restore();
      restore = stubFetch(TEXT_EML);
      el.src = 'https://example.test/next.eml';
      expect(await el.search('noon')).to.equal(0);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="body"]')?.textContent?.includes('See you at noon') === true, 'the new message', LOAD_WAIT);
      await el.updateComplete;
      expect(await el.searchNext()).to.equal(true);
    } finally {
      restore();
    }
  });
});
