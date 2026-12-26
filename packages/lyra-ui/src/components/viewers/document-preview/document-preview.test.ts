import { twoFrames } from '../../../../test/frames.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import "../../lr-document-preview.js";
import type { LyraDocumentPreview } from "../../lr-document-preview.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { setForcedColors, setReducedMotion } from "../../../../test/wtr-media.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";
import { recordInlineStyleWrites } from "../../../../test/inline-style-writes.js";
import { IMAGE_DATA_URI, stubFetch, textResponse } from '../../../../test/document-preview-fixtures.js';

function cssColorAlpha(color: string): number {
  const slash = color.match(/\/\s*([\d.]+)(%)?\s*\)$/);
  if (slash) {
    const value = Number(slash[1]);
    return slash[2] === '%' ? value / 100 : value;
  }
  const rgba = color.match(/^rgba?\((.*)\)$/);
  if (!rgba) return 1;
  const values = rgba[1]!.split(',');
  if (values.length !== 4) return 1;
  const alpha = values[3]!.trim();
  return alpha.endsWith('%') ? Number(alpha.slice(0, -1)) / 100 : Number(alpha);
}

describe("defaults", () => {
  it('defaults to status="idle" (reflected) with every optional prop unset', async () => {
    const el = (await fixture(
      html`<lr-document-preview></lr-document-preview>`
    )) as LyraDocumentPreview;
    expect(el.status).to.equal("idle");
    expect(el.getAttribute("status")).to.equal("idle");
    expect(el.src).to.equal("");
    expect(el.mimeType).to.equal("");
    expect(el.filename).to.equal("");
    expect(el.progress).to.be.undefined;
    expect(el.errorText).to.be.undefined;
  });

  it("hides the header entirely when filename is unset", async () => {
    const el = (await fixture(
      html`<lr-document-preview></lr-document-preview>`
    )) as LyraDocumentPreview;
    const header = el.shadowRoot!.querySelector(
      '[part="header"]'
    ) as HTMLElement;
    expect(header.hidden).to.be.true;
  });

  it("shows the header and filename text when filename is set", async () => {
    const el = (await fixture(
      html`<lr-document-preview filename="report.txt"></lr-document-preview>`
    )) as LyraDocumentPreview;
    const header = el.shadowRoot!.querySelector(
      '[part="header"]'
    ) as HTMLElement;
    expect(header.hidden).to.be.false;
    expect(
      el.shadowRoot!.querySelector('[part="filename"]')!.textContent
    ).to.equal("report.txt");
  });

  it("reflects status changes onto the host attribute", async () => {
    const el = (await fixture(
      html`<lr-document-preview></lr-document-preview>`
    )) as LyraDocumentPreview;
    el.status = "ready";
    await el.updateComplete;
    expect(el.getAttribute("status")).to.equal("ready");
  });
});

it("validates maxHeight before assigning the base custom property", async () => {
  const el = await fixture<LyraDocumentPreview>(
    html`<lr-document-preview></lr-document-preview>`
  );
  el.maxHeight = "10rem;position:fixed";
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal("");
  expect(
    base.style.getPropertyValue("--lr-document-preview-max-height")
  ).to.equal("");
  el.maxHeight = "calc(10rem + 2px)";
  await el.updateComplete;
  expect(
    base.style.getPropertyValue("--lr-document-preview-max-height")
  ).to.equal("calc(10rem + 2px)");
});

describe("image/* dispatch", () => {
  it('keeps the image preview and later updates working when a highlight omits its anchor', async () => {
    const el = await fixture<LyraDocumentPreview>(html`
      <lr-document-preview
        src="https://example.test/photo.png"
        mime-type="image/png"
        filename="photo.png"
      ></lr-document-preview>
    `);

    el.highlights = [{ id: 'missing-anchor' }] as unknown as LyraDocumentPreview['highlights'];
    await el.updateComplete;
    el.filename = 'updated.png';
    await el.updateComplete;

    expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part="body"] img').length).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="body"] img')!.getAttribute('alt')).to.equal(
      'updated.png',
    );
  });

  it("renders a contained <img> with src and a sensible alt", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        src="https://example.test/photo.png"
        mime-type="image/png"
        filename="photo.png"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const img = el.shadowRoot!.querySelector(
      '[part="body"] img'
    ) as HTMLImageElement;
    expect(img != null).to.equal(true);
    expect(img.getAttribute("src")).to.equal("https://example.test/photo.png");
    expect(img.getAttribute("alt")).to.equal("photo.png");
  });

  it("never calls fetch for an image", async () => {
    let called = false;
    const unstub = stubFetch(() => {
      called = true;
      return Promise.resolve(textResponse("x"));
    });
    try {
      await fixture(html`
        <lr-document-preview
          src="https://example.test/photo.png"
          mime-type="image/png"
        ></lr-document-preview>
      `);
      await twoFrames();
      expect(called).to.be.false;
    } finally {
      unstub();
    }
  });

  it("never assigns an unsafe normalized URL to an image src", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        .src=${"java\tscript:alert(1)"}
        mime-type="image/png"
        filename="payload.png"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    expect(el.shadowRoot!.querySelector('[part="body"] img') === null).to.be
      .true;
    expect(el.shadowRoot!.querySelector('[part="download-link"]') === null).to
      .be.true;
    expect(
      el.shadowRoot!.querySelector(".fallback-text")?.textContent
    ).to.contain("payload.png");
  });

  it("keeps data:image URLs available for inline image previews", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        .src=${IMAGE_DATA_URI}
        mime-type="image/png"
        filename="pixel.png"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    expect(el.shadowRoot!.querySelector("img")?.getAttribute("src")).to.equal(
      IMAGE_DATA_URI
    );
  });

  it("lets an explicit alt override the filename-derived image description", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        src="https://example.test/chart.png"
        mime-type="image/png"
        filename="chart.png"
        alt="Revenue increased throughout the quarter"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    expect(el.shadowRoot!.querySelector("img")?.getAttribute("alt")).to.equal(
      "Revenue increased throughout the quarter"
    );
  });

  it("preserves an explicit empty alt for a decorative image preview", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        src="https://example.test/decoration.png"
        mime-type="image/png"
        filename="decoration.png"
        alt=""
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    expect(el.shadowRoot!.querySelector("img")?.getAttribute("alt")).to.equal(
      ""
    );
  });
});

describe("generic-download fallback", () => {
  it("lets a composing shell suppress the duplicate download action through the public property", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        src="https://example.com/report.pdf"
        filename="report.pdf"
        mime-type="application/pdf"
        .suppressDownload=${true}
      ></lr-document-preview>
    `)) as LyraDocumentPreview;

    expect(el.suppressDownload).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="download-link"]') === null).to
      .be.true;

    el.suppressDownload = false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="download-link"]') !== null).to
      .be.true;
  });

  it("renders a file glyph, message, and download link for an unrecognized mime-type", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        src="https://example.test/report.pdf"
        mime-type="application/pdf"
        filename="report.pdf"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const link = el.shadowRoot!.querySelector(
      '[part="download-link"]'
    ) as HTMLAnchorElement;
    expect(link != null).to.equal(true);
    expect(link.getAttribute("href")).to.equal(
      "https://example.test/report.pdf"
    );
    expect(link.getAttribute("download")).to.equal("report.pdf");
    expect(
      el.shadowRoot!.querySelector(".fallback-text")!.textContent
    ).to.contain("report.pdf");
  });

  it("also falls back for an empty/unset mime-type", async () => {
    const el = (await fixture(
      html`<lr-document-preview
        src="https://example.test/x"
        filename="x"
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    expect(el.shadowRoot!.querySelector('[part="download-link"]')).to.exist;
  });

  it("omits the download link entirely when src is unset", async () => {
    const el = (await fixture(
      html`<lr-document-preview
        mime-type="application/pdf"
        filename="report.pdf"
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    expect(el.shadowRoot!.querySelector('[part="download-link"]') == null).to.be
      .true;
  });

  it("fails closed when the src attribute is removed at runtime", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        src="https://example.test/report.pdf"
        mime-type="application/pdf"
        filename="report.pdf"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    el.removeAttribute("src");
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="download-link"]') === null).to
      .be.true;
  });

  it("omits the download link for unsafe or active-document URL schemes", async () => {
    for (const src of [
      "javascript:alert(1)",
      "java\tscript:alert(1)",
      " \rJaVa\nScRiPt:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "data:image/svg+xml,<svg onload=alert(1)></svg>",
      "vbscript:msgbox(1)",
    ]) {
      const el = (await fixture(html`
        <lr-document-preview
          .src=${src}
          mime-type="application/pdf"
          filename="payload.pdf"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      expect(
        el.shadowRoot!.querySelector('[part="download-link"]') === null,
        src
      ).to.be.true;
      expect(
        el.shadowRoot!.querySelector(".fallback-text")?.textContent,
        src
      ).to.contain("payload.pdf");
    }
  });

  it("fires lr-download with { src, filename } when the link is activated", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        src="https://example.test/report.pdf"
        mime-type="application/pdf"
        filename="report.pdf"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const link = el.shadowRoot!.querySelector(
      '[part="download-link"]'
    ) as HTMLAnchorElement;
    // Prevent the actual navigation/download inside the test runner while
    // still exercising the real click -> handler -> emit path.
    link.addEventListener("click", (e) => e.preventDefault());
    setTimeout(() => link.click());
    const ev = await oneEvent(el, "lr-download");
    expect(ev.detail).to.deep.equal({
      src: "https://example.test/report.pdf",
      filename: "report.pdf",
    });
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it('paints independently inherited and direct hover/active download hooks after settled pointer input', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div data-lr-theme-scope
        style="--lr-transition-fast: 0s; --lr-document-preview-download-link-hover-bg: rgb(1, 2, 3); --lr-document-preview-download-link-active-bg: rgb(4, 5, 6)"
      >
        <lr-document-preview
          style="--lr-document-preview-download-link-hover-bg: rgb(7, 8, 9)"
          src="https://example.test/report.pdf"
          mime-type="application/pdf"
          filename="report.pdf"
        ></lr-document-preview>
      </div>
    `);
    const el = wrapper.querySelector('lr-document-preview') as LyraDocumentPreview;
    const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="download-link"]')!;
    link.addEventListener('click', (event) => event.preventDefault());

    try {
      await hoverUntilMatched(link, 'preview download link never registered :hover');
      await waitUntil(
        () => getComputedStyle(link).backgroundColor === 'rgb(7, 8, 9)',
        'the direct hover hook never painted',
      );

      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(link).backgroundColor === 'rgb(4, 5, 6)',
        'the inherited active hook never painted',
      );

      el.style.setProperty('--lr-document-preview-download-link-active-bg', 'rgb(10, 11, 12)');
      await waitUntil(
        () => getComputedStyle(link).backgroundColor === 'rgb(10, 11, 12)',
        'the direct active hook never superseded the inherited value',
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('keeps default download hover and active paint opaque when --lr-color-shadow is hostile in light and dark scopes', async () => {
    for (const themeClass of ['lr-light', 'lr-dark']) {
      const wrapper = await fixture<HTMLElement>(html`
        <div data-lr-theme-scope
          class=${themeClass}
          style="--lr-transition-fast: 0s; --lr-color-shadow: rgb(0 0 0 / 0)"
        >
          <lr-document-preview
            src="https://example.test/report.pdf"
            mime-type="application/pdf"
            filename="report.pdf"
          ></lr-document-preview>
        </div>
      `);
      const el = wrapper.querySelector('lr-document-preview') as LyraDocumentPreview;
      const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="download-link"]')!;
      link.addEventListener('click', (event) => event.preventDefault());
      try {
        await hoverUntilMatched(link, `${themeClass} preview download link never registered :hover`);
        await waitUntil(
          () => cssColorAlpha(getComputedStyle(link).backgroundColor) >= 0.999,
          `${themeClass} hover paint inherited translucent shadow alpha`,
        );
        await sendMouse({ type: 'down' });
        await waitUntil(
          () => cssColorAlpha(getComputedStyle(link).backgroundColor) >= 0.999,
          `${themeClass} active paint inherited translucent shadow alpha`,
        );
      } finally {
        await sendMouse({ type: 'up' });
        await resetMouse();
      }
    }
  });
});

describe("unsupported slot escape hatch", () => {
  it("renders slotted content instead of the download fallback for an unsupported mime-type", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        src="https://example.test/report.pdf"
        mime-type="application/pdf"
      >
        <div slot="unsupported" id="custom-viewer">Custom PDF viewer</div>
      </lr-document-preview>
    `)) as LyraDocumentPreview;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="download-link"]') == null).to.be
      .true;
    const slot = el.shadowRoot!.querySelector(
      'slot[name="unsupported"]'
    ) as HTMLSlotElement;
    const assigned = slot.assignedElements({ flatten: true });
    expect(assigned).to.have.lengthOf(1);
    expect(assigned[0]!.id).to.equal("custom-viewer");
  });

  it("falls back to the download link once the unsupported slot is emptied", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        src="https://example.test/report.pdf"
        mime-type="application/pdf"
      >
        <div slot="unsupported" id="custom-viewer">Custom PDF viewer</div>
      </lr-document-preview>
    `)) as LyraDocumentPreview;
    await el.updateComplete;
    el.querySelector("#custom-viewer")!.remove();
    // slotchange is async relative to the mutation.
    await twoFrames();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="download-link"]')).to.exist;
  });
});

describe('status="converting"', () => {
  it("shows the indeterminate spinner regardless of mime-type/src when no progress is given", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        status="converting"
        src="https://example.test/a.pdf"
        mime-type="application/pdf"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const spinner = el.shadowRoot!.querySelector(
      '[part="spinner"]'
    ) as HTMLElement;
    expect(spinner != null).to.equal(true);
    expect(spinner.getAttribute("role")).to.equal(null);
    expect(spinner.querySelector(".sr-only")!.textContent).to.equal(
      "Converting document…"
    );
    expect(el.shadowRoot!.querySelector('[part="download-link"]') == null).to.be
      .true;
  });

  it("renders determinate progress without inline style attribute writes (style-src CSP)", async () => {
    let el!: LyraDocumentPreview;
    const writes = await recordInlineStyleWrites(async () => {
      el = await fixture<LyraDocumentPreview>(html`<lr-document-preview status="converting" progress="42"></lr-document-preview>`);
      await el.updateComplete;
      el.progress = 64;
      await el.updateComplete;
    });
    expect(writes).to.deep.equal([]);
    const ring = el.shadowRoot!.querySelector<HTMLElement>(".ring.determinate")!;
    expect(ring.style.getPropertyValue("--lr-document-preview-progress")).to.equal("64");
  });

  it('shows a determinate role="progressbar" once progress is set', async () => {
    const el = (await fixture(html`
      <lr-document-preview
        status="converting"
        progress="42"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const spinner = el.shadowRoot!.querySelector(
      '[part="spinner"]'
    ) as HTMLElement;
    expect(spinner.getAttribute("role")).to.equal("progressbar");
    expect(spinner.getAttribute("aria-valuenow")).to.equal("42");
    expect(spinner.getAttribute("aria-valuemin")).to.equal("0");
    expect(spinner.getAttribute("aria-valuemax")).to.equal("100");
    expect(spinner.querySelector(".spinner-text")!.textContent).to.equal("42%");
  });

  it("keeps determinate progress self-describing and announces only a later indeterminate transition", async () => {
    const el = await fixture<LyraDocumentPreview>(html`
      <lr-document-preview status="ready"></lr-document-preview>
    `);
    const selector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`;

    el.status = "converting";
    el.progress = 42;
    await el.updateComplete;
    expect(document.querySelector(selector)?.childElementCount).to.equal(0);

    el.progress = undefined;
    await el.updateComplete;
    expect(document.querySelector(selector)?.textContent).to.equal(
      "Converting document…"
    );
    expect(document.querySelector(selector)?.childElementCount).to.equal(1);
  });

  it("keeps the determinate ring mask opaque when a consumer themes the shadow color translucent", async () => {
    // The regression this guards: the mask punching the hole out of the progress ring used
    // var(--lr-color-shadow) for its opaque stop, a documented consumer theming input. A mask
    // reads alpha only, so a translucent shadow theme -- entirely reasonable for a shadow color --
    // faded the entire ring rather than just cutting its centre out.
    const el = (await fixture(html`
      <lr-document-preview data-lr-theme-scope
        status="converting"
        progress="42"
        style="--lr-theme-color-shadow: rgb(0 0 0 / 0.25)"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const ring = el.shadowRoot!.querySelector(
      ".ring.determinate"
    ) as HTMLElement;
    const computed = getComputedStyle(ring);
    const mask =
      computed.getPropertyValue("mask-image") ||
      computed.getPropertyValue("-webkit-mask-image");
    expect(mask).to.contain("radial-gradient");
    // The transparent stop resolves to rgba(0, 0, 0, 0); a leaked 0.25 would be the themed
    // shadow alpha reaching the opaque stop.
    expect(mask).to.not.contain("0.25");
  });

  it("clamps an out-of-range progress value into [0, 100]", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        status="converting"
        progress="150"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const spinner = el.shadowRoot!.querySelector(
      '[part="spinner"]'
    ) as HTMLElement;
    expect(spinner.getAttribute("aria-valuenow")).to.equal("100");
  });

  it("clamps a negative progress value into [0, 100]", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        status="converting"
        progress="-20"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const spinner = el.shadowRoot!.querySelector(
      '[part="spinner"]'
    ) as HTMLElement;
    expect(spinner.getAttribute("aria-valuenow")).to.equal("0");
  });

  it("shows the indeterminate spinner (not a crash) when progress is set to an invalid value (NaN)", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        status="converting"
        progress="not-a-number"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    expect(Number.isNaN(el.progress)).to.be.true;
    const spinner = el.shadowRoot!.querySelector(
      '[part="spinner"]'
    ) as HTMLElement;
    expect(spinner.getAttribute("role")).to.equal(null);
  });
});

describe('status="error"', () => {
  it("renders errorText as ordinary visible text, regardless of mime-type", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        status="error"
        error-text="Conversion failed: unsupported source encoding."
        mime-type="text/plain"
        src="https://example.test/a.txt"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(error != null).to.equal(true);
    expect(error.getAttribute("role")).to.equal(null);
    expect(error.textContent).to.equal(
      "Conversion failed: unsupported source encoding."
    );
    expect(el.shadowRoot!.querySelector("pre") == null).to.equal(true);
  });

  // 9.0.0 renamed `errorMessage`/`error-message` -> `errorText`/`error-text`, the spelling every
  // other component carrying caller-supplied failure copy already uses.
  it("exposes the failure copy only as errorText; the removed error-message spelling is inert", async () => {
    const originalWarn = console.warn;
    console.warn = () => {};
    let el: LyraDocumentPreview;
    try {
      el = (await fixture(html`
        <lr-document-preview
          status="error"
          error-message="Legacy failure"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
    } finally {
      console.warn = originalWarn;
    }
    expect("errorMessage" in el).to.equal(false);
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(error.textContent).to.equal("Something went wrong.");

    el.errorText = "Current failure";
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="error"]')?.textContent
    ).to.equal("Current failure");
  });

  it("suppresses a mounted error, then announces a later identical transition in light DOM", async () => {
    const el = await fixture<LyraDocumentPreview>(html`
      <lr-document-preview
        status="error"
        error-text="Conversion failed."
      ></lr-document-preview>
    `);
    const selector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`;
    const sink = document.querySelector(selector);
    expect(sink?.childElementCount).to.equal(0);

    el.status = "ready";
    await el.updateComplete;
    el.status = "error";
    await el.updateComplete;

    expect(document.querySelector(selector)?.textContent).to.equal(
      "Conversion failed."
    );
    expect(
      el.shadowRoot!.querySelectorAll(
        '[role="alert"], [role="status"], [aria-live]'
      ).length
    ).to.equal(0);
  });
});

describe("max-height", () => {
  it('sets the --lr-document-preview-max-height custom property on [part="base"] when given', async () => {
    const el = (await fixture(
      html`<lr-document-preview max-height="12rem"></lr-document-preview>`
    )) as LyraDocumentPreview;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(
      base.style.getPropertyValue("--lr-document-preview-max-height").trim()
    ).to.equal("12rem");
  });
});

describe("motion", () => {
  it("spins from an inherited public duration, lets the host win, and stops under reduced motion", async () => {
    await setReducedMotion('no-preference');
    try {
      const wrapper = await fixture<HTMLElement>(html`
        <div style="--lr-document-preview-spin-duration: 3s linear">
          <lr-document-preview status="converting"></lr-document-preview>
        </div>
      `);
      const el = wrapper.querySelector(
        "lr-document-preview"
      ) as LyraDocumentPreview;
      const ring = el.shadowRoot!.querySelector(".ring") as HTMLElement;
      let computed = getComputedStyle(ring);
      expect(computed.animationName).to.equal("lr-document-preview-spin");
      expect(computed.animationDuration).to.equal("3s");
      expect(computed.animationTimingFunction).to.equal("linear");

      el.style.setProperty("--lr-document-preview-spin-duration", "2s ease-in");
      computed = getComputedStyle(ring);
      expect(computed.animationDuration).to.equal("2s");
      expect(computed.animationTimingFunction).to.equal("ease-in");

      await setReducedMotion('reduce');
      expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(getComputedStyle(ring).animationName).to.equal("none");
    } finally {
      await setReducedMotion('no-preference');
    }
  });
});

describe("default spin timing", () => {
  it("turns at the constant ambient speed of the shared viewer loading ring", async () => {
    await setReducedMotion('no-preference');
    try {
      const el = await fixture<LyraDocumentPreview>(
        html`<lr-document-preview status="converting"></lr-document-preview>`
      );
      const ring = el.shadowRoot!.querySelector(".ring") as HTMLElement;
      const computed = getComputedStyle(ring);
      const ambient = getComputedStyle(el).getPropertyValue("--lr-duration-ambient").trim();
      expect(computed.animationName).to.equal("lr-document-preview-spin");
      expect(computed.animationTimingFunction).to.equal("linear");
      expect(computed.animationDuration).to.equal(ambient);
    } finally {
      await setReducedMotion('no-preference');
    }
  });
});

describe("accessibility", () => {
  it("is accessible in the default (idle, empty) state", async () => {
    const el = await fixture(html`<lr-document-preview></lr-document-preview>`);
    await expect(el).to.be.accessible();
  });

  it("is accessible with a populated text preview", async () => {
    const unstub = stubFetch(() =>
      Promise.resolve(textResponse("hello world"))
    );
    try {
      const el = (await fixture(html`
        <lr-document-preview
          src="https://example.test/a.txt"
          mime-type="text/plain"
          filename="a.txt"
        ></lr-document-preview>
      `)) as LyraDocumentPreview;
      await twoFrames();
      await el.updateComplete;
      await expect(el).to.be.accessible();
    } finally {
      unstub();
    }
  });

  it("is accessible in the converting state with progress", async () => {
    const el = await fixture(html`
      <lr-document-preview
        status="converting"
        progress="55"
        filename="deck.pptx"
      ></lr-document-preview>
    `);
    await expect(el).to.be.accessible();
  });

  it("is accessible in the error state", async () => {
    const el = await fixture(html`
      <lr-document-preview
        status="error"
        error-text="Conversion failed."
        filename="deck.pptx"
      ></lr-document-preview>
    `);
    await expect(el).to.be.accessible();
  });

  it("is accessible in the generic download fallback state", async () => {
    const el = await fixture(html`
      <lr-document-preview
        src="https://example.test/report.pdf"
        mime-type="application/pdf"
        filename="report.pdf"
      ></lr-document-preview>
    `);
    await expect(el).to.be.accessible();
  });
});

describe("zoomable (image format)", () => {
  it("does not wrap in lr-pan-zoom by default", async () => {
    const el = (await fixture(
      html`<lr-document-preview
        mime-type="image/png"
        src="https://example.test/photo.png"
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll("lr-pan-zoom").length).to.equal(0);
  });

  it("wraps the image in lr-pan-zoom when zoomable is set", async () => {
    const el = (await fixture(
      html`<lr-document-preview
        zoomable
        mime-type="image/png"
        src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    await el.updateComplete;
    const frame = el.shadowRoot!.querySelector("lr-pan-zoom");
    expect(frame !== null).to.equal(true);
    expect(frame!.querySelector("img") != null).to.equal(true);
  });

  it("does not expose the internal pan-zoom event", async () => {
    const el = (await fixture(
      html`<lr-document-preview
        zoomable
        mime-type="image/png"
        src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    const frame = el.shadowRoot!.querySelector("lr-pan-zoom")!;
    let leaked = 0;
    el.addEventListener("lr-zoom-change", () => leaked++);
    frame.dispatchEvent(
      new CustomEvent("lr-zoom-change", {
        detail: { zoom: 2 },
        bubbles: true,
        composed: true,
      })
    );
    expect(leaked).to.equal(0);
  });
});

describe("back-compat (image format)", () => {
  it("image rendering is unchanged with zoomable off and highlights empty", async () => {
    const el = (await fixture(
      html`<lr-document-preview
        mime-type="image/png"
        src="https://example.test/photo.png"
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("img") != null).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll("lr-pan-zoom").length).to.equal(0);
  });

  it("text and generic format dispatch are untouched", async () => {
    const el = (await fixture(
      html`<lr-document-preview
        mime-type="text/plain"
        src="https://example.test/notes.txt"
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll("lr-pan-zoom").length).to.equal(0);
  });

  it('normalizes invalid and removed status attributes back to idle', async () => {
    const el = await fixture<LyraDocumentPreview>(html`<lr-document-preview status="ready"></lr-document-preview>`);
    el.removeAttribute('status');
    await el.updateComplete;
    expect(el.status).to.equal('idle');
    el.setAttribute('status', 'bogus');
    await el.updateComplete;
    expect(el.status).to.equal('idle');
    expect(el.getAttribute('status')).to.equal('idle');
  });

  it('keeps indeterminate and determinate progress rings visible under forced-colors: active', async () => {
    await setForcedColors('active');
    try {
      const indeterminate = await fixture<LyraDocumentPreview>(
        html`<lr-document-preview status="converting"></lr-document-preview>`,
      );
      const ring = indeterminate.shadowRoot!.querySelector<HTMLElement>('.ring')!;
      const ringStyle = getComputedStyle(ring);
      expect(ringStyle.borderTopColor).to.not.equal(ringStyle.borderBottomColor);

      const determinate = await fixture<LyraDocumentPreview>(
        html`<lr-document-preview status="converting" progress="42"></lr-document-preview>`,
      );
      const detRing = determinate.shadowRoot!.querySelector<HTMLElement>('.ring.determinate')!;
      const detStyle = getComputedStyle(detRing);
      expect(detStyle.backgroundImage).to.include('conic-gradient');
    } finally {
      await setForcedColors('none');
    }
  });
});
