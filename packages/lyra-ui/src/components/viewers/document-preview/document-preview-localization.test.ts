import { fixture, expect, html, oneEvent } from "@open-wc/testing";
import "../../lr-document-preview.js";
import type { LyraDocumentPreview } from "../../lr-document-preview.js";
import { stubFetch } from '../../../../test/document-preview-fixtures.js';

describe("localization", () => {
  it('defaults the image alt to "Document preview" when filename is unset', async () => {
    const el = (await fixture(html`
      <lr-document-preview
        src="https://example.test/photo.png"
        mime-type="image/png"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const img = el.shadowRoot!.querySelector(
      '[part="body"] img'
    ) as HTMLImageElement;
    expect(img.getAttribute("alt")).to.equal("Document preview");
  });

  it("localizes the image alt fallback via .strings", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        src="https://example.test/photo.png"
        mime-type="image/png"
        .strings=${{ documentPreviewAlt: "Aperçu du document" }}
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const img = el.shadowRoot!.querySelector(
      '[part="body"] img'
    ) as HTMLImageElement;
    expect(img.getAttribute("alt")).to.equal("Aperçu du document");
  });

  it('defaults the loading spinner label to "Loading document…"', async () => {
    const unstub = stubFetch(
      () =>
        new Promise(() => {
          /* never resolves -- keep the spinner up for the assertion */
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
      expect(spinner.querySelector(".sr-only")!.textContent).to.equal(
        "Loading document…"
      );
    } finally {
      unstub();
    }
  });

  it("localizes the loading spinner label via .strings (loadingDocument)", async () => {
    const unstub = stubFetch(
      () =>
        new Promise(() => {
          /* never resolves */
        })
    );
    try {
      const el = (await fixture(html`
        <lr-document-preview
          src="https://example.test/a.txt"
          mime-type="text/plain"
          .strings=${{ loadingDocument: "Chargement du document…" }}
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      const spinner = el.shadowRoot!.querySelector(
        '[part="spinner"]'
      ) as HTMLElement;
      expect(spinner.querySelector(".sr-only")!.textContent).to.equal(
        "Chargement du document…"
      );
    } finally {
      unstub();
    }
  });

  it('defaults to "Document URL is not allowed." for an unsafe text src', async () => {
    const el = (await fixture(html`
      <lr-document-preview
        .src=${"java\tscript:alert(1)"}
        mime-type="text/plain"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(error.textContent).to.equal("Document URL is not allowed.");
    el.strings = { documentPreviewUrlNotAllowed: 'Blocked document address' };
    await el.updateComplete;
    expect(error.textContent).to.equal('Blocked document address');
  });

  it("localizes the unsafe-URL error via .strings (documentPreviewUrlNotAllowed)", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        .src=${"java\tscript:alert(1)"}
        mime-type="text/plain"
        .strings=${{
          documentPreviewUrlNotAllowed:
            "L'URL du document n'est pas autorisée.",
        }}
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(error.textContent).to.equal(
      "L'URL du document n'est pas autorisée."
    );
  });

  it('defaults to "Failed to load document." when the fetch rejects with a non-Error value', async () => {
    const el = (await fixture(
      html`<lr-document-preview mime-type="text/plain"></lr-document-preview>`
    )) as LyraDocumentPreview;
    const unstub = stubFetch(() => Promise.reject("boom"));
    try {
      const eventPromise = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/a.txt";
      await eventPromise;
      await el.updateComplete;
      const error = el.shadowRoot!.querySelector(
        '[part="error"]'
      ) as HTMLElement;
      expect(error.textContent).to.equal("Failed to load document.");
    } finally {
      unstub();
    }
  });

  it("localizes the non-Error fetch-failure message via .strings (documentPreviewFailedToLoad)", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        mime-type="text/plain"
        .strings=${{
          documentPreviewFailedToLoad: "Échec du chargement du document.",
        }}
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const unstub = stubFetch(() => Promise.reject("boom"));
    try {
      const eventPromise = oneEvent(el, "lr-render-error");
      el.src = "https://example.test/a.txt";
      await eventPromise;
      await el.updateComplete;
      const error = el.shadowRoot!.querySelector(
        '[part="error"]'
      ) as HTMLElement;
      expect(error.textContent).to.equal("Échec du chargement du document.");
    } finally {
      unstub();
    }
  });

  it('defaults status="error" with no error-text to "Something went wrong."', async () => {
    const el = (await fixture(
      html`<lr-document-preview status="error"></lr-document-preview>`
    )) as LyraDocumentPreview;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(error.textContent).to.equal("Something went wrong.");
  });

  it("treats an explicit empty error-text as empty and a removed one as the default again", async () => {
    const el = (await fixture(
      html`<lr-document-preview status="error" error-text=""></lr-document-preview>`
    )) as LyraDocumentPreview;
    const error = () => el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(error().textContent).to.equal("");
    el.removeAttribute("error-text");
    await el.updateComplete;
    expect(error().textContent).to.equal("Something went wrong.");
  });

  it("localizes the generic error fallback via .strings (documentPreviewGenericError)", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        status="error"
        .strings=${{
          documentPreviewGenericError: "Une erreur s'est produite.",
        }}
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(error.textContent).to.equal("Une erreur s'est produite.");
  });
});
