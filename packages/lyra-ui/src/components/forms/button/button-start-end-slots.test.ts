import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-button.js';
import type { LyraButton } from './button.class.js';

describe('lr-button: start, end', () => {
  describe("sizing custom properties", () => {
    // The geometry each tier renders, hardcoded in px (root font-size is 16px) rather than
    // re-derived from the same tokens the stylesheet uses, so a token edit cannot make this test
    // agree with itself. Since 8.0.0 every value comes from the one shared form-control ladder
    // (internal/sizes.styles.ts): the min-heights are unchanged tier for tier, while padding and
    // font-size moved onto the ladder's own steps.
    const tiers = [
      {
        size: "2xs",
        padInline: "2px",
        padBlock: "0px",
        fontSize: "10px",
        minHeight: "20px",
      },
      {
        size: "xs",
        padInline: "4px",
        padBlock: "0px",
        fontSize: "12px",
        minHeight: "24px",
      },
      {
        size: "s",
        padInline: "8px",
        padBlock: "2px",
        fontSize: "13px",
        minHeight: "32px",
      },
      {
        size: "m",
        padInline: "12px",
        padBlock: "4px",
        fontSize: "14px",
        minHeight: "36px",
      },
      {
        size: "l",
        padInline: "16px",
        padBlock: "8px",
        fontSize: "18px",
        minHeight: "40px",
      },
      {
        size: "xl",
        padInline: "16px",
        padBlock: "8px",
        fontSize: "20px",
        minHeight: "56px",
      },
    ];

    const base = (el: LyraButton) =>
      el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

    it("renders the ladder's padding/font-size/min-height at all six tiers when the properties are untouched", async () => {
      for (const tier of tiers) {
        const el = (await fixture(
          html`<lr-button size=${tier.size}>Go</lr-button>`
        )) as LyraButton;
        const cs = getComputedStyle(base(el));
        expect(cs.paddingLeft, `size=${tier.size} padding-inline`).to.equal(
          tier.padInline
        );
        expect(cs.paddingRight, `size=${tier.size} padding-inline`).to.equal(
          tier.padInline
        );
        const lineBox = document.createElement('span');
        lineBox.style.cssText = 'position: absolute; block-size: 1lh; font: inherit; visibility: hidden';
        base(el).append(lineBox);
        const availablePadding = Math.max(
          0,
          (parseFloat(cs.minHeight) - parseFloat(getComputedStyle(lineBox).blockSize)
            - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth)) / 2
        );
        lineBox.remove();
        const expectedPadding = Math.min(parseFloat(tier.padBlock), availablePadding);
        expect(parseFloat(cs.paddingTop), `size=${tier.size} padding-block`).to.be.closeTo(
          expectedPadding, 0.05
        );
        expect(parseFloat(cs.paddingBottom), `size=${tier.size} padding-block`).to.be.closeTo(
          expectedPadding, 0.05
        );
        expect(cs.fontSize, `size=${tier.size} font-size`).to.equal(
          tier.fontSize
        );
        expect(cs.minHeight, `size=${tier.size} min-block-size`).to.equal(
          tier.minHeight
        );
      }
    });

    it('lets a consumer pin a size="s" button to a compact toolbar tier with no ::part(base) rule', async () => {
      const el = (await fixture(
        html`<lr-button size="s">Go</lr-button>`
      )) as LyraButton;
      el.style.setProperty("--lr-button-padding-block", "1px");
      el.style.setProperty("--lr-button-padding-inline", "6px");
      el.style.setProperty("--lr-button-font-size", "11px");
      await el.updateComplete;
      const cs = getComputedStyle(base(el));
      expect(cs.paddingTop).to.equal("1px");
      expect(cs.paddingBottom).to.equal("1px");
      expect(cs.paddingLeft).to.equal("6px");
      expect(cs.paddingRight).to.equal("6px");
      expect(cs.fontSize).to.equal("11px");
    });

    it('keeps appearance="link" winning over the geometry knobs (zero padding, inherited font)', async () => {
      const wrapper = (await fixture(html`
        <div style="font-size: 21px;">
          <lr-button appearance="link" size="xl">Retry</lr-button>
        </div>
      `)) as HTMLElement;
      const el = wrapper.querySelector("lr-button") as LyraButton;
      el.style.setProperty("--lr-button-padding-block", "20px");
      el.style.setProperty("--lr-button-padding-inline", "20px");
      el.style.setProperty("--lr-button-font-size", "40px");
      await el.updateComplete;
      const cs = getComputedStyle(base(el));
      expect(cs.paddingTop).to.equal("0px");
      expect(cs.paddingBottom).to.equal("0px");
      expect(cs.paddingLeft).to.equal("0px");
      expect(cs.paddingRight).to.equal("0px");
      expect(cs.fontSize).to.equal("21px");
    });

    it("pins every tier to an exact height via --lr-button-height", async () => {
      for (const tier of tiers) {
        const el = (await fixture(
          html`<lr-button size=${tier.size}>Go</lr-button>`
        )) as LyraButton;
        el.style.setProperty("--lr-button-height", "44px");
        await el.updateComplete;
        const cs = getComputedStyle(base(el));
        expect(cs.blockSize, `size=${tier.size} block-size`).to.equal("44px");
        expect(cs.minHeight, `size=${tier.size} min-block-size`).to.equal(
          "44px"
        );
      }
    });

    it("exposes --lr-button-gap and --lr-button-radius, defaulting to the shared token defaults", async () => {
      const el = (await fixture(html`<lr-button>Go</lr-button>`)) as LyraButton;
      const cs = getComputedStyle(base(el));
      expect(cs.gap).to.equal("2px");
      expect(cs.borderRadius).to.equal("8px");
    });

    it("retunes the icon/label gap and corner radius with no ::part(base) rule", async () => {
      const el = (await fixture(html`<lr-button>Go</lr-button>`)) as LyraButton;
      el.style.setProperty("--lr-button-gap", "12px");
      el.style.setProperty("--lr-button-radius", "3px");
      await el.updateComplete;
      const cs = getComputedStyle(base(el));
      expect(cs.gap).to.equal("12px");
      expect(cs.borderRadius).to.equal("3px");
    });

    it('keeps appearance="link" winning over --lr-button-radius (zero radius)', async () => {
      const el = (await fixture(
        html`<lr-button appearance="link">Retry</lr-button>`
      )) as LyraButton;
      el.style.setProperty("--lr-button-radius", "20px");
      await el.updateComplete;
      expect(getComputedStyle(base(el)).borderRadius).to.equal("0px");
    });

    it("keeps the gap constant across tiers while the radius follows the shared ladder", async () => {
      const mEl = (await fixture(
        html`<lr-button>Go</lr-button>`
      )) as LyraButton;
      const xsEl = (await fixture(
        html`<lr-button size="xs">Go</lr-button>`
      )) as LyraButton;
      expect(getComputedStyle(base(mEl)).gap).to.equal("2px");
      expect(getComputedStyle(base(xsEl)).gap).to.equal("2px");
      // The radius does vary: an 8px corner on a 24px-tall button reads as a lozenge.
      expect(getComputedStyle(base(mEl)).borderTopLeftRadius).to.equal("8px");
      expect(getComputedStyle(base(xsEl)).borderTopLeftRadius).to.equal("4px");
    });

    it("uses the min-height fallback until --lr-button-height is explicitly pinned", async () => {
      const el = (await fixture(
        html`<lr-button style="--lr-button-min-height: 61px">Go</lr-button>`
      )) as LyraButton;
      const control = base(el);

      expect(getComputedStyle(control).minBlockSize).to.equal("61px");
      expect(getComputedStyle(control).blockSize).to.equal("61px");
      el.style.setProperty("--lr-button-height", "44px");
      await el.updateComplete;
      expect(getComputedStyle(control).minBlockSize).to.equal("44px");
      expect(getComputedStyle(control).blockSize).to.equal("44px");
      el.style.removeProperty("--lr-button-height");
      await el.updateComplete;
      expect(getComputedStyle(control).minBlockSize).to.equal("61px");
      expect(getComputedStyle(control).blockSize).to.equal("61px");
    });

    it('leaves appearance="link" unaffected by a pinned --lr-button-height', async () => {
      const el = (await fixture(
        html`<lr-button appearance="link">Retry</lr-button>`
      )) as LyraButton;
      el.style.setProperty("--lr-button-height", "44px");
      await el.updateComplete;
      const cs = getComputedStyle(base(el));
      expect(cs.minHeight).to.equal("0px");
      expect(cs.blockSize).to.not.equal("44px");
    });
  });

  describe("start/end adornment wrappers collapse when unslotted", () => {
    it("collapses both adornment wrappers (display:none) when nothing is slotted into start/end", async () => {
      const el = (await fixture(
        html`<lr-button>Label</lr-button>`
      )) as LyraButton;
      const startWrapper = el.shadowRoot!.querySelector(
        '[part~="start"]'
      ) as HTMLElement;
      const endWrapper = el.shadowRoot!.querySelector(
        '[part~="end"]'
      ) as HTMLElement;
      // Assert the *rendered* result, not the stylesheet text: a silently-inert :empty rule
      // (a <slot> is an element child, so :empty never matched) is invisible to CSS-text asserts.
      expect(getComputedStyle(startWrapper).display).to.equal("none");
      expect(getComputedStyle(endWrapper).display).to.equal("none");
    });

    it("keeps the start wrapper visible when content is slotted into start", async () => {
      const el = (await fixture(
        html`<lr-button><span slot="start">*</span>Label</lr-button>`
      )) as LyraButton;
      const startWrapper = el.shadowRoot!.querySelector(
        '[part~="start"]'
      ) as HTMLElement;
      const endWrapper = el.shadowRoot!.querySelector(
        '[part~="end"]'
      ) as HTMLElement;
      expect(getComputedStyle(startWrapper).display).to.not.equal("none");
      // The unused end wrapper still collapses.
      expect(getComputedStyle(endWrapper).display).to.equal("none");
    });
  });

  describe("start/end adornment flex-basis", () => {
    it("does not let a small start-slot icon squeeze the label into ellipsizing", async () => {
      // The label's natural (unconstrained) width is a font-metric-dependent measurement --
      // different engines/environments substitute a different fallback font for the same
      // text, so a hardcoded container width tuned against one environment's metrics can sit
      // right at (or past) the edge of what a wider fallback font needs, flaking cross-
      // environment. Measure it live instead, same self-referential pattern as the switch/card
      // overflow-wrap regression tests, and size the container with real headroom above it.
      const reference = (await fixture(
        html`<lr-button>New workspace</lr-button>`
      )) as LyraButton;
      await reference.updateComplete;
      const naturalLabelWidth = reference.shadowRoot!
        .querySelector('[part="label"]')!
        .getBoundingClientRect().width;

      const el = (await fixture(html`
        <lr-button style="inline-size: ${Math.ceil(naturalLabelWidth) + 60}px;">
          <svg slot="start" width="16" height="16" viewBox="0 0 16 16"><circle r="8" cx="8" cy="8"/></svg>
          New workspace
        </lr-button>
      `)) as LyraButton;
      await el.updateComplete;

      const startBox = el.shadowRoot!
        .querySelector('[part~="start"]')!
        .getBoundingClientRect();
      const labelPart = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;

      expect(
        startBox.width,
        'the start wrapper is sized to its 16px icon, not a 40%-of-row basis'
      ).to.be.lessThan(30);
      expect(
        labelPart.scrollWidth,
        'the label is not clipped below its own content width'
      ).to.be.at.most(labelPart.clientWidth + 1);
    });

    it("still caps an oversized start-slot adornment at 40% of the control", async () => {
      const el = (await fixture(html`
        <lr-button style="inline-size: 200px;">
          <span slot="start" style="display: inline-block; inline-size: 300px;">wide</span>
          Label
        </lr-button>
      `)) as LyraButton;
      await el.updateComplete;

      const startBox = el.shadowRoot!
        .querySelector('[part~="start"]')!
        .getBoundingClientRect();
      const baseBox = el.shadowRoot!
        .querySelector('[part~="base"]')!
        .getBoundingClientRect();

      expect(
        startBox.width,
        'a genuinely oversized adornment is still capped at 40% of the control'
      ).to.be.at.most(baseBox.width * 0.4 + 1);
    });
  });

  describe("lr-button: label layout centers a stretched icon+label pair (decision 26)", () => {
    it("gives a stretched outlined button with a start icon and one-word label equal leading/trailing slack and an icon-to-text gap equal to --lr-button-gap", async () => {
      const el = (await fixture(html`
        <lr-button appearance="outlined" style="inline-size: 160px;">
          <svg slot="start" width="16" height="16" viewBox="0 0 16 16"><circle r="8" cx="8" cy="8"/></svg>
          <span>Save</span>
        </lr-button>
      `)) as LyraButton;
      await el.updateComplete;

      const base = el.shadowRoot!.querySelector('[part~="base"]')!.getBoundingClientRect();
      const icon = el.shadowRoot!.querySelector('[part~="start"]')!.getBoundingClientRect();
      // The actual rendered text run, not the (possibly grown, invisibly wider) `[part="label"]`
      // wrapper box -- measuring the wrapper alone cannot see text floating away from its start.
      const label = el.querySelector("span")!.getBoundingClientRect();
      const gap = parseFloat(
        getComputedStyle(el.shadowRoot!.querySelector('[part~="base"]')!).columnGap
      );

      const leadingSlack = icon.left - base.left;
      const trailingSlack = base.right - label.right;
      const iconToLabelGap = label.left - icon.right;

      expect(
        Math.abs(leadingSlack - trailingSlack),
        `leading slack ${leadingSlack} and trailing slack ${trailingSlack} must match -- a grown label used to leave all the slack on the trailing side`
      ).to.be.lessThan(1.5);
      expect(
        Math.abs(iconToLabelGap - gap),
        `icon-to-label gap ${iconToLabelGap} must equal the declared --lr-button-gap (${gap}), not a wider gap opened by a grown label`
      ).to.be.lessThan(1.5);
    });

    it("does not regress a plain non-stretched button's rendered size versus the pre-16.0.0 always-grow label (unset-regression)", async () => {
      const defaultEl = (await fixture(html`<lr-button>Save</lr-button>`)) as LyraButton;
      await defaultEl.updateComplete;
      const restoredEl = (await fixture(
        html`<lr-button style="--lr-button-label-grow: 1;">Save</lr-button>`
      )) as LyraButton;
      await restoredEl.updateComplete;

      const defaultBase = defaultEl.shadowRoot!.querySelector('[part~="base"]')!.getBoundingClientRect();
      const restoredBase = restoredEl.shadowRoot!.querySelector('[part~="base"]')!.getBoundingClientRect();

      // A non-stretched (content-sized) host has no free space for flex-grow to claim either way,
      // so the new flex-grow: 0 default must render identically to the old flex-grow: 1 behavior.
      expect(Math.round(defaultBase.width)).to.equal(Math.round(restoredBase.width));
      expect(Math.round(defaultBase.height)).to.equal(Math.round(restoredBase.height));
    });
  });

  describe('appearance="outlined" fill', () => {
    it("stays transparent when --lr-button-outlined-fill is unset", async () => {
      const el = (await fixture(
        html`<lr-button appearance="outlined">Save</lr-button>`
      )) as LyraButton;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      expect(getComputedStyle(base).backgroundColor).to.equal(
        "rgba(0, 0, 0, 0)"
      );
    });

    it("tints an outlined button through --lr-button-outlined-fill with no ::part() rule", async () => {
      const el = (await fixture(
        html`<lr-button appearance="outlined">Save</lr-button>`
      )) as LyraButton;
      el.style.setProperty("--lr-button-outlined-fill", "rgb(12, 34, 56)");
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      expect(getComputedStyle(base).backgroundColor).to.equal(
        "rgb(12, 34, 56)"
      );
    });

    it("is accessible with a tinted outlined fill and a pinned height", async () => {
      const el = (await fixture(html`
        <lr-button
          appearance="outlined"
          size="s"
          style="--lr-button-outlined-fill: #f1f5f9; --lr-button-height: 28px; --lr-button-padding-inline: 6px;"
          >Save</lr-button
        >
      `)) as LyraButton;
      await el.updateComplete;
      await expect(el).to.be.accessible();
    });
  });

  describe("--lr-button-shadow", () => {
    it("applies a box-shadow through the token", async () => {
      const el = (await fixture(
        html`<lr-button>Save</lr-button>`
      )) as LyraButton;
      el.style.setProperty(
        "--lr-button-shadow",
        "0 4px 8px rgba(0, 0, 0, 0.3)"
      );
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      const probe = document.createElement("span");
      probe.style.boxShadow = "0 4px 8px rgba(0, 0, 0, 0.3)";
      document.body.appendChild(probe);
      const expected = getComputedStyle(probe).boxShadow;
      document.body.removeChild(probe);
      expect(getComputedStyle(base).boxShadow).to.equal(expected);
    });

    it("renders no box-shadow when the token is unset (regression)", async () => {
      const el = (await fixture(
        html`<lr-button>Save</lr-button>`
      )) as LyraButton;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      expect(getComputedStyle(base).boxShadow).to.equal("none");
    });

    it('keeps appearance="link" chromeless even while --lr-button-shadow is set', async () => {
      const el = (await fixture(
        html`<lr-button appearance="link">Save</lr-button>`
      )) as LyraButton;
      el.style.setProperty(
        "--lr-button-shadow",
        "0 4px 8px rgba(0, 0, 0, 0.3)"
      );
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      expect(getComputedStyle(base).boxShadow).to.equal("none");
    });
  });

  describe("anchor mode (href/target/download)", () => {
    it("renders a real <a> when href is set", async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com">Go</lr-button>`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector(
        'a[part~="base"]'
      ) as HTMLAnchorElement;
      expect(anchor != null).to.equal(true);
      expect(anchor.getAttribute("href")).to.equal("https://example.com");
      expect(el.shadowRoot!.querySelector('button[part~="base"]') == null).to.be
        .true;
    });

    it("still renders the label/start/end/spinner content inside the anchor", async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com"
          ><span slot="start">*</span>Go</lr-button
        >`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector(
        'a[part~="base"]'
      ) as HTMLAnchorElement;
      expect(anchor.querySelector('[part="label"]')).to.exist;
      expect(anchor.querySelector('[part~="start"]')).to.exist;
      expect(anchor.querySelector('[part~="end"]')).to.exist;
    });

    it('derives rel="noopener noreferrer" when target is set on a link button', async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com" target="_blank"
          >Go</lr-button
        >`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector("a") as HTMLAnchorElement;
      expect(anchor.getAttribute("target")).to.equal("_blank");
      expect(anchor.getAttribute("rel")).to.equal("noopener noreferrer");
    });

    it("omits rel entirely when neither target nor an author rel is set", async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com">Go</lr-button>`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector("a") as HTMLAnchorElement;
      expect(anchor.hasAttribute("rel")).to.be.false;
    });

    it("forwards download to the anchor", async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com/file.zip" download="file.zip"
          >Go</lr-button
        >`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector("a") as HTMLAnchorElement;
      expect(anchor.getAttribute("download")).to.equal("file.zip");
    });

    it("preserves an empty download attribute and applies the downloadable URL policy", async () => {
      const downloadable = (await fixture(html`
        <lr-button href="https://example.com/file.zip" download
          >Download</lr-button
        >
      `)) as LyraButton;
      const anchor = downloadable.shadowRoot!.querySelector(
        "a"
      ) as HTMLAnchorElement;
      expect(anchor.hasAttribute("download")).to.be.true;
      expect(anchor.getAttribute("download")).to.equal("");

      const mail = (await fixture(html`
        <lr-button href="mailto:hello@example.com" download>Email</lr-button>
      `)) as LyraButton;
      expect(mail.shadowRoot!.querySelector("a") === null).to.be.true;
      expect(mail.shadowRoot!.querySelector("button")).to.exist;

      mail.download = undefined;
      await mail.updateComplete;
      expect(
        mail.shadowRoot!.querySelector("a")!.getAttribute("href")
      ).to.equal("mailto:hello@example.com");
      expect(mail.shadowRoot!.querySelector("a")!.hasAttribute("download")).to
        .be.false;
    });

    it('stops downloading when the download attribute is removed', async () => {
      const mail = (await fixture(html`
        <lr-button href="mailto:hello@example.com" download>Email</lr-button>
      `)) as LyraButton;
      expect(mail.shadowRoot!.querySelector('a') === null).to.be.true;
      mail.removeAttribute('download');
      await mail.updateComplete;
      const anchor = mail.shadowRoot!.querySelector('a')!;
      expect(anchor.getAttribute('href')).to.equal('mailto:hello@example.com');
      expect(anchor.hasAttribute('download')).to.be.false;
    });

    it("allows a mailto: href (anchor-safe link scheme)", async () => {
      const el = (await fixture(
        html`<lr-button href="mailto:hello@example.com">Email</lr-button>`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector(
        'a[part~="base"]'
      ) as HTMLAnchorElement;
      expect(anchor != null).to.equal(true);
      expect(anchor.getAttribute("href")).to.equal("mailto:hello@example.com");
    });

    // `download` flips the anchor from a navigation sink to a resource sink, and the two have
    // different allowlists: a mail handoff is a legitimate destination but names no retrievable
    // bytes, so it cannot be a download target. Same href, opposite verdict, decided by `download`.
    it("rejects a mailto: href when download is set, falling back to the native button", async () => {
      const el = (await fixture(
        html`<lr-button href="mailto:hello@example.com" download="contact"
          >Email</lr-button
        >`
      )) as LyraButton;
      // Assert on the root's tag name rather than node existence: a failing `to.not.exist` on a
      // DOM node hangs the whole file while chai tries to serialize it as `actual`.
      expect(
        el.shadowRoot!.querySelector('[part~="base"]')!.localName
      ).to.equal("button");
    });

    it("renders tel: and sms: hrefs as contact-handoff anchors", async () => {
      for (const href of ["tel:+40700000100", "sms:+40700000100?body=Hello"]) {
        const el = (await fixture(
          html`<lr-button href=${href}>Contact</lr-button>`
        )) as LyraButton;
        const base = el.shadowRoot!.querySelector('[part~="base"]')!;
        expect(base.localName, href).to.equal("a");
        expect(base.getAttribute("href"), href).to.equal(href);
      }
    });

    it("keeps the target rel guard on a tel: anchor and drops a tel: href under download", async () => {
      const el = (await fixture(
        html`<lr-button href="tel:+40700000100" target="_blank" rel="opener">Call</lr-button>`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector("a")!;
      const rel = anchor.getAttribute("rel")!.split(/\s+/);
      expect(rel).to.include.members(["noopener", "noreferrer"]);
      expect(rel).to.not.include("opener");
      el.download = "card";
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part~="base"]')!.localName).to.equal("button");
    });

    it("ignores an unsafe href scheme, falling back to the native button", async () => {
      const el = (await fixture(
        html`<lr-button href="javascript:alert(1)">Go</lr-button>`
      )) as LyraButton;
      expect(el.shadowRoot!.querySelector('a[part~="base"]') == null).to.be
        .true;
      expect(el.shadowRoot!.querySelector('button[part~="base"]')).to.exist;
    });

    it("forwards a host aria-label onto the internal anchor as a literal string", async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com" aria-label="Open the site"
          >Go</lr-button
        >`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector(
        'a[part~="base"]'
      ) as HTMLAnchorElement;
      expect(anchor.getAttribute("aria-label")).to.equal("Open the site");
    });

    it("forwards host click()/focus()/blur() to the internal anchor", async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com">Go</lr-button>`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector(
        'a[part~="base"]'
      ) as HTMLAnchorElement;
      let clicked = 0;
      // Prevent the default navigation that host click() would otherwise trigger.
      anchor.addEventListener("click", (e) => {
        e.preventDefault();
        clicked++;
      });
      el.click();
      expect(clicked).to.equal(1);
      el.focus();
      // Compare booleans, never DOM nodes, as chai's actual/expected (a failed node comparison
      // hangs the whole file until the per-file watchdog).
      expect(
        el.shadowRoot!.activeElement === anchor,
        "focus() should focus the anchor"
      ).to.be.true;
      el.blur();
      expect(
        el.shadowRoot!.activeElement === anchor,
        "blur() should unfocus the anchor"
      ).to.be.false;
    });

    it("is accessible as a link button", async () => {
      const el = await fixture(
        html`<lr-button href="https://example.com">Go</lr-button>`
      );
      await expect(el).to.be.accessible();
    });

    // An <a> carries the UA stylesheet's link underline and a native <button> does not, so without
    // a reset on the shared base every non-link appearance rendered an underlined label only in
    // anchor mode.
    describe("text decoration matches button mode", () => {
      const baseDecoration = (el: LyraButton) =>
        getComputedStyle(
          el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement
        ).textDecorationLine;

      it("renders no underline for any non-link appearance, in either mode", async () => {
        for (const appearance of [
          "accent",
          "filled",
          "filled-outlined",
          "outlined",
          "plain",
          "quiet",
        ]) {
          const link = (await fixture(
            html`<lr-button appearance=${appearance} href="https://example.com"
              >Go</lr-button
            >`
          )) as LyraButton;
          const native = (await fixture(
            html`<lr-button appearance=${appearance}>Go</lr-button>`
          )) as LyraButton;
          expect(baseDecoration(link), `${appearance} anchor`).to.equal("none");
          expect(baseDecoration(native), `${appearance} button`).to.equal(
            "none"
          );
        }
      });

      it("renders no underline for the boolean outline alias in anchor mode", async () => {
        const el = (await fixture(
          html`<lr-button outline href="https://example.com">Go</lr-button>`
        )) as LyraButton;
        expect(baseDecoration(el)).to.equal("none");
      });

      it('keeps appearance="link" underlined in both modes', async () => {
        const link = (await fixture(
          html`<lr-button appearance="link" href="https://example.com"
            >Go</lr-button
          >`
        )) as LyraButton;
        const native = (await fixture(
          html`<lr-button appearance="link">Go</lr-button>`
        )) as LyraButton;
        expect(baseDecoration(link)).to.equal("underline");
        expect(baseDecoration(native)).to.equal("underline");
      });

      it("renders no underline on the disabled, href-less anchor", async () => {
        const el = (await fixture(
          html`<lr-button disabled appearance="accent" href="https://example.com"
            >Go</lr-button
          >`
        )) as LyraButton;
        expect(baseDecoration(el)).to.equal("none");
      });

      it("lets a consumer ::part(base) text-decoration win over the reset", async () => {
        const wrapper = await fixture(html`
          <div>
            <style>
              .decorated::part(base) {
                text-decoration: line-through;
              }
            </style>
            <lr-button class="decorated" href="https://example.com"
              >Go</lr-button
            >
          </div>
        `);
        const el = wrapper.querySelector("lr-button") as LyraButton;
        await el.updateComplete;
        expect(baseDecoration(el)).to.equal("line-through");
      });
    });

    // `aria-pressed` is not in `role="link"`'s supported set -- only a button can be a toggle --
    // so forwarding a host `aria-pressed` onto the anchor fails axe's `aria-allowed-attr`.
    it('never forwards aria-pressed onto the anchor, while aria-current (global) still reaches it', async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com" aria-pressed="true" aria-current="page">Go</lr-button>`
      )) as LyraButton;
      const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
      expect(anchor.hasAttribute('aria-pressed'), 'role="link" does not support aria-pressed').to.equal(false);
      expect(anchor.getAttribute('aria-current')).to.equal('page');
      await expect(el).to.be.accessible();
    });

    it('still forwards aria-pressed once the same button loses its href and renders a <button>', async () => {
      const el = (await fixture(
        html`<lr-button href="https://example.com" aria-pressed="true">Go</lr-button>`
      )) as LyraButton;
      expect(el.shadowRoot!.querySelector('a[part~="base"]')!.hasAttribute('aria-pressed')).to.equal(false);
      el.removeAttribute('href');
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('button[part~="base"]') as HTMLButtonElement;
      expect(button.getAttribute('aria-pressed')).to.equal('true');
    });

    describe("a disabled link button omits href and cannot navigate", () => {
      it("renders an <a> with NO href attribute when disabled", async () => {
        const el = (await fixture(
          html`<lr-button disabled href="https://example.com">Go</lr-button>`
        )) as LyraButton;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        expect(anchor != null).to.equal(true);
        expect(
          anchor.hasAttribute("href"),
          "a disabled link button must not carry href"
        ).to.be.false;
        expect(anchor.getAttribute("aria-disabled")).to.equal("true");
      });

      // Dropping href also drops the anchor's implicit role, and aria-label/aria-haspopup/
      // aria-expanded/aria-current are prohibited on the generic element that leaves behind
      // (axe aria-prohibited-attr). The explicit role is what keeps them legal.
      it('replaces the dropped implicit role with an explicit role="link" while disabled', async () => {
        const el = (await fixture(
          html`<lr-button disabled href="https://example.com" aria-label="Go to the report">Go</lr-button>`
        )) as LyraButton;
        const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
        expect(anchor.getAttribute('role')).to.equal('link');
        expect(anchor.getAttribute('aria-label')).to.equal('Go to the report');
        await expect(el).to.be.accessible();
      });

      it('carries no explicit role while enabled, leaving the native link role in place', async () => {
        const el = (await fixture(
          html`<lr-button href="https://example.com" aria-label="Go to the report">Go</lr-button>`
        )) as LyraButton;
        const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
        expect(anchor.hasAttribute('role')).to.equal(false);
        expect(anchor.getAttribute('href')).to.equal('https://example.com');
      });

      it("does not navigate on click while disabled (an anchor with no href is not activatable)", async () => {
        const el = (await fixture(
          html`<lr-button disabled href="https://example.com">Go</lr-button>`
        )) as LyraButton;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        let navigations = 0;
        // A default-prevented, href-less anchor fires no navigation; count any that slip through.
        anchor.addEventListener("click", (e) => {
          if (!e.defaultPrevented && anchor.hasAttribute("href")) navigations++;
          e.preventDefault();
        });
        anchor.click();
        expect(navigations).to.equal(0);
        expect(anchor.hasAttribute("href")).to.be.false;
      });

      it("restores href once re-enabled", async () => {
        const el = (await fixture(
          html`<lr-button disabled href="https://example.com">Go</lr-button>`
        )) as LyraButton;
        el.disabled = false;
        await el.updateComplete;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        expect(anchor.getAttribute("href")).to.equal("https://example.com");
        expect(anchor.getAttribute("aria-disabled")).to.equal("false");
      });

      it("dims the disabled anchor and shows not-allowed, exactly like the native button path", async () => {
        // An <a> can never match :disabled, so the [part~='base']:disabled rule that dims the
        // <button> render path is unreachable here -- without a companion rule keyed off the
        // attribute the anchor DOES carry, a disabled link button looks fully clickable and
        // silently does nothing.
        const el = (await fixture(
          html`<lr-button disabled href="https://example.com">Go</lr-button>`
        )) as LyraButton;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        const anchorStyle = getComputedStyle(anchor);
        expect(
          Number(anchorStyle.opacity) < 1,
          "disabled link must be dimmed"
        ).to.equal(true);
        expect(anchorStyle.cursor).to.equal("not-allowed");

        const native = (await fixture(
          html`<lr-button disabled>Go</lr-button>`
        )) as LyraButton;
        const button = native.shadowRoot!.querySelector(
          'button[part~="base"]'
        ) as HTMLButtonElement;
        const buttonStyle = getComputedStyle(button);
        expect(anchorStyle.opacity).to.equal(buttonStyle.opacity);
        expect(anchorStyle.cursor).to.equal(buttonStyle.cursor);
      });

      it("leaves an enabled link at full opacity with a pointer cursor", async () => {
        const el = (await fixture(
          html`<lr-button href="https://example.com">Go</lr-button>`
        )) as LyraButton;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        const style = getComputedStyle(anchor);
        expect(Number(style.opacity)).to.equal(1);
        expect(style.cursor).to.equal("pointer");
      });

      it("dims a link disabled purely by an ancestor fieldset", async () => {
        const form = (await fixture(html`
          <form>
            <fieldset>
              <lr-button href="https://example.com">Go</lr-button>
            </fieldset>
          </form>
        `)) as HTMLFormElement;
        const el = form.querySelector("lr-button") as LyraButton;
        const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
        fieldset.disabled = true;
        await el.updateComplete;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        const style = getComputedStyle(anchor);
        expect(
          Number(style.opacity) < 1,
          "fieldset-disabled link must be dimmed"
        ).to.equal(true);
        expect(style.cursor).to.equal("not-allowed");
      });

      it("omits href when disabled by an ancestor fieldset", async () => {
        const form = (await fixture(html`
          <form>
            <fieldset>
              <lr-button href="https://example.com">Go</lr-button>
            </fieldset>
          </form>
        `)) as HTMLFormElement;
        const el = form.querySelector("lr-button") as LyraButton;
        const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
        fieldset.disabled = true;
        await el.updateComplete;
        const anchor = el.shadowRoot!.querySelector(
          'a[part~="base"]'
        ) as HTMLAnchorElement;
        expect(anchor.hasAttribute("href")).to.be.false;
        expect(anchor.getAttribute("aria-disabled")).to.equal("true");
      });
    });

    describe("unset-regression: href unset renders the native button unchanged", () => {
      it("still renders a native <button> and honors variant/appearance/size when href is unset", async () => {
        const el = (await fixture(
          html`<lr-button variant="brand" appearance="outlined" size="l"
            >Go</lr-button
          >`
        )) as LyraButton;
        expect(el.shadowRoot!.querySelector('button[part~="base"]')).to.exist;
        expect(el.shadowRoot!.querySelector('a[part~="base"]') == null).to.be
          .true;
      });

      it("exposes href/target/download as undefined by default", async () => {
        const el = (await fixture(
          html`<lr-button>Go</lr-button>`
        )) as LyraButton;
        expect(el.href).to.be.undefined;
        expect(el.target).to.be.undefined;
        expect(el.download).to.be.undefined;
      });

      it('type="submit" still submits the ancestor form when href is unset', async () => {
        const form = (await fixture(html`
          <form>
            <lr-button type="submit">Save</lr-button>
          </form>
        `)) as HTMLFormElement;
        const el = form.querySelector("lr-button") as LyraButton;
        let submitted = false;
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          submitted = true;
        });
        (
          el.shadowRoot!.querySelector(
            'button[part~="base"]'
          ) as HTMLButtonElement
        ).click();
        expect(submitted).to.be.true;
      });
    });
  });
});
