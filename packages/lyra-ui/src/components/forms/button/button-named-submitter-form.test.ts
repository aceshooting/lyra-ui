import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-button.js';
import type { LyraButton } from './button.class.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

describe("lr-button: pill", () => {
  it("rounds the base to the pill radius token", async () => {
    const el = (await fixture(
      html`<lr-button pill>Save</lr-button>`
    )) as LyraButton;
    expect(el.pill).to.be.true;
    expect(el.getAttribute("pill")).to.equal("");
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    // Rendered result, not stylesheet text: --lr-radius-pill resolves to 999px by default.
    expect(getComputedStyle(base).borderRadius).to.equal("999px");
  });

  it("rounds a pill link button’s anchor the same way", async () => {
    const el = (await fixture(
      html`<lr-button pill href="https://example.com">Go</lr-button>`
    )) as LyraButton;
    const base = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLElement;
    expect(getComputedStyle(base).borderRadius).to.equal("999px");
  });

  it("leaves the corner radius on --lr-button-radius when pill is unset (regression)", async () => {
    const el = (await fixture(html`<lr-button>Save</lr-button>`)) as LyraButton;
    expect(el.pill).to.be.false;
    expect(el.hasAttribute("pill")).to.be.false;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    // --lr-radius (0.5rem) at the default 16px root font size.
    expect(getComputedStyle(base).borderRadius).to.equal("8px");
  });

  it("drops back to the default radius when pill is turned off again", async () => {
    const el = (await fixture(
      html`<lr-button pill>Save</lr-button>`
    )) as LyraButton;
    el.pill = false;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(getComputedStyle(base).borderRadius).to.equal("8px");
  });

  it('keeps appearance="link" at zero radius even while pill is set', async () => {
    const el = (await fixture(
      html`<lr-button pill appearance="link">Retry</lr-button>`
    )) as LyraButton;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(getComputedStyle(base).borderRadius).to.equal("0px");
  });

  it("is accessible as a pill button", async () => {
    const el = await fixture(
      html`<lr-button pill variant="brand">Save</lr-button>`
    );
    await expect(el).to.be.accessible();
  });
});

describe("lr-button: with-caret", () => {
  it("renders no caret part by default (regression)", async () => {
    const el = (await fixture(html`<lr-button>Menu</lr-button>`)) as LyraButton;
    expect(el.withCaret).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="caret"]').length).to.equal(
      0
    );
  });

  it("renders a decorative caret glyph when with-caret is set", async () => {
    const el = (await fixture(
      html`<lr-button with-caret>Menu</lr-button>`
    )) as LyraButton;
    expect(el.withCaret).to.be.true;
    expect(el.getAttribute("with-caret")).to.equal("");
    const caret = el.shadowRoot!.querySelector('[part="caret"]') as HTMLElement;
    // The glyph carries no accessible name: the label already names the trigger.
    expect(caret.getAttribute("aria-hidden")).to.equal("true");
    expect(
      el.shadowRoot!.querySelectorAll('[part="caret"] svg').length
    ).to.equal(1);
  });

  it("reflects the Shoelace caret property in both directions", async () => {
    const el = (await fixture(html`<lr-button>Menu</lr-button>`)) as LyraButton;

    el.caret = true;
    await el.updateComplete;
    expect(el.hasAttribute("caret")).to.be.true;
    expect(el.withCaret).to.be.true;

    el.caret = false;
    await el.updateComplete;
    expect(el.hasAttribute("caret")).to.be.false;
    expect(el.withCaret).to.be.false;

    el.setAttribute("caret", "");
    await el.updateComplete;
    expect(el.caret).to.be.true;
    expect(el.withCaret).to.be.true;
  });

  it("points the caret down by rotating the wrapping part’s glyph", async () => {
    const el = (await fixture(
      html`<lr-button with-caret>Menu</lr-button>`
    )) as LyraButton;
    const glyph = el.shadowRoot!.querySelector(
      '[part="caret"] svg'
    ) as unknown as HTMLElement;
    // rotate(90deg) on the shared right-pointing chevron == matrix(0, 1, -1, 0, 0, 0).
    expect(getComputedStyle(glyph).transform).to.equal(
      "matrix(0, 1, -1, 0, 0, 0)"
    );
  });

  it("renders the caret in anchor mode too", async () => {
    const el = (await fixture(
      html`<lr-button with-caret href="https://example.com">Menu</lr-button>`
    )) as LyraButton;
    expect(
      el.shadowRoot!.querySelectorAll('a[part~="base"] [part="caret"]').length
    ).to.equal(1);
  });

  it("hides the caret behind the loading spinner, like the label and adornments", async () => {
    const el = (await fixture(
      html`<lr-button with-caret .loading=${true}>Menu</lr-button>`
    )) as LyraButton;
    const caret = el.shadowRoot!.querySelector('[part="caret"]') as HTMLElement;
    expect(getComputedStyle(caret).opacity).to.equal("0");
  });

  it("removes the caret again when with-caret is turned off", async () => {
    const el = (await fixture(
      html`<lr-button with-caret>Menu</lr-button>`
    )) as LyraButton;
    el.withCaret = false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="caret"]').length).to.equal(
      0
    );
    expect(el.hasAttribute("with-caret")).to.be.false;
  });

  it("keeps the caret at the inline end under RTL, with the glyph un-mirrored, pinned with symmetric slack when stretched", async () => {
    const el = (await fixture(
      html`<lr-button dir="rtl" with-caret style="inline-size: 220px;">القائمة</lr-button>`
    )) as LyraButton;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const caret = el.shadowRoot!.querySelector('[part="caret"]') as HTMLElement;
    const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
    const baseRect = base.getBoundingClientRect();
    const caretRect = caret.getBoundingClientRect();
    const labelRect = label.getBoundingClientRect();
    // Inline-end under RTL is physically to the left of the label.
    expect(caretRect.left).to.be.lessThan(labelRect.left);
    // A downward caret is direction-neutral: it must not flip with the writing direction.
    const glyph = el.shadowRoot!.querySelector(
      '[part="caret"] svg'
    ) as unknown as HTMLElement;
    expect(getComputedStyle(glyph).transform).to.equal(
      "matrix(0, 1, -1, 0, 0, 0)"
    );
    // The with-caret grow keeps the label growing so the caret stays pinned to the trailing
    // (physical-left, under RTL) content edge with no leftover dead gap: the slack outside the
    // label on its own physical edge and the slack outside the caret on its own physical edge
    // must both equal the same declared inline padding -- symmetric, not just correctly ordered.
    const paddingInline = parseFloat(getComputedStyle(base).paddingInlineStart);
    const labelOuterSlack = baseRect.right - labelRect.right;
    const caretOuterSlack = caretRect.left - baseRect.left;
    expect(
      Math.abs(labelOuterSlack - paddingInline),
      `label's outer slack ${labelOuterSlack} should equal the declared inline padding ${paddingInline}`
    ).to.be.lessThan(1.5);
    expect(
      Math.abs(caretOuterSlack - paddingInline),
      `caret's outer slack ${caretOuterSlack} should equal the declared inline padding ${paddingInline}`
    ).to.be.lessThan(1.5);
    expect(
      Math.abs(labelOuterSlack - caretOuterSlack),
      'the two pinned edges must carry the same slack, not an asymmetric leftover gap'
    ).to.be.lessThan(1.5);
  });

  it("is accessible as a caret-bearing dropdown trigger", async () => {
    const el = await fixture(
      html`<lr-button with-caret aria-haspopup="menu" aria-expanded="false"
        >Actions</lr-button
      >`
    );
    await expect(el).to.be.accessible();
  });
});

describe('lr-button: appearance="filled-outlined"', () => {
  it("combines the filled fill with the outlined border color", async () => {
    const filledEl = (await fixture(
      html`<lr-button appearance="filled" variant="brand">Save</lr-button>`
    )) as LyraButton;
    const outlinedEl = (await fixture(
      html`<lr-button appearance="outlined" variant="brand">Save</lr-button>`
    )) as LyraButton;
    const bothEl = (await fixture(
      html`<lr-button appearance="filled-outlined" variant="brand"
        >Save</lr-button
      >`
    )) as LyraButton;
    expect(bothEl.appearance).to.equal("filled-outlined");
    expect(bothEl.getAttribute("appearance")).to.equal("filled-outlined");

    const filled = getComputedStyle(
      filledEl.shadowRoot!.querySelector('[part~="base"]')!
    );
    const outlined = getComputedStyle(
      outlinedEl.shadowRoot!.querySelector('[part~="base"]')!
    );
    const both = getComputedStyle(
      bothEl.shadowRoot!.querySelector('[part~="base"]')!
    );

    expect(both.backgroundColor).to.equal(filled.backgroundColor);
    expect(both.color).to.equal(filled.color);
    expect(both.borderTopColor).to.equal(outlined.borderTopColor);
    // The whole point of the tier: a border that reads distinctly against its own fill.
    expect(both.borderTopColor).to.not.equal(filled.borderTopColor);
  });

  it("is accessible", async () => {
    const el = await fixture(
      html`<lr-button appearance="filled-outlined" variant="brand"
        >Save</lr-button
      >`
    );
    await expect(el).to.be.accessible();
  });
});

describe("lr-button: named submitter and form-submission overrides", () => {
  it("contributes its name/value pair to the submitted FormData", async () => {
    const form = (await fixture(html`
      <form>
        <input name="q" value="hello" />
        <lr-button type="submit" name="action" value="save">Save</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const captured: Record<string, string | null> = {};
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(form, event.submitter);
      captured['action'] = data.get("action") as string | null;
      captured['q'] = data.get("q") as string | null;
    });
    el.click();
    expect(captured['action']).to.equal("save");
    expect(captured['q']).to.equal("hello");
  });

  it("contributes an empty value for a named button with no value", async () => {
    const form = (await fixture(html`
      <form><lr-button type="submit" name="action">Save</lr-button></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const captured: Record<string, string | null> = { action: null };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      captured['action'] = new FormData(form, event.submitter).get("action") as
        | string
        | null;
    });
    el.click();
    expect(captured['action']).to.equal("");
  });

  it("leaves the submitted FormData and event.submitter untouched when nothing is named (regression)", async () => {
    const form = (await fixture(html`
      <form>
        <input name="q" value="hello" />
        <lr-button type="submit">Save</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const seen: { submitterIsNull: boolean; keys: string[] } = {
      submitterIsNull: false,
      keys: [],
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      seen.submitterIsNull = event.submitter === null;
      seen.keys = Array.from(new FormData(form, event.submitter).keys());
    });
    el.click();
    expect(seen.submitterIsNull).to.be.true;
    expect(seen.keys).to.deep.equal(["q"]);
  });

  it("leaves no transient submitter behind in the form", async () => {
    const form = (await fixture(html`
      <form>
        <lr-button type="submit" name="action" value="save">Save</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const elementCountBefore = form.elements.length;
    form.addEventListener("submit", (event) => event.preventDefault());
    el.click();
    expect(form.querySelectorAll("button").length).to.equal(0);
    expect(form.elements.length).to.equal(elementCountBefore);
  });

  it("runs constraint validation on the real submission, blocking an invalid form", async () => {
    const form = (await fixture(html`
      <form>
        <input name="q" required />
        <lr-button type="submit" name="action" value="save">Save</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    let submitted = false;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = true;
    });
    el.click();
    expect(submitted).to.be.false;
  });

  it("skips constraint validation when formnovalidate is set", async () => {
    const form = (await fixture(html`
      <form>
        <input name="q" required />
        <lr-button type="submit" name="action" value="save" formnovalidate
          >Save</lr-button
        >
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    expect(el.formNoValidate).to.be.true;
    let submitted = false;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = true;
    });
    el.click();
    expect(submitted).to.be.true;
  });

  it("applies formaction/formenctype/formmethod/formtarget to the element the browser submits with", async () => {
    const form = (await fixture(html`
      <form action="/default-endpoint" method="get">
        <lr-button
          type="submit"
          name="action"
          value="save"
          formaction="/custom-endpoint"
          formenctype="multipart/form-data"
          formmethod="post"
          formtarget="_blank"
          >Save</lr-button
        >
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    expect(el.formAction).to.equal("/custom-endpoint");
    expect(el.formEnctype).to.equal("multipart/form-data");
    expect(el.formMethod).to.equal("post");
    expect(el.formTarget).to.equal("_blank");

    const seen: Record<string, string> = {};
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const submitter = event.submitter as HTMLButtonElement;
      Object.assign(seen, {
        tag: submitter.localName,
        type: submitter.type,
        name: submitter.name,
        value: submitter.value,
        action: submitter.formAction,
        enctype: submitter.formEnctype,
        method: submitter.formMethod,
        target: submitter.formTarget,
      });
    });
    el.click();

    expect(seen['tag']).to.equal("button");
    expect(seen['type']).to.equal("submit");
    expect(seen['name']).to.equal("action");
    expect(seen['value']).to.equal("save");
    expect(seen['action']).to.include("/custom-endpoint");
    expect(seen['enctype']).to.equal("multipart/form-data");
    expect(seen['method']).to.equal("post");
    expect(seen['target']).to.equal("_blank");
  });

  for (const reset of ["removed", "null"] as const) {
    it(`submits as the form says after each form attribute is ${reset}`, async () => {
      const rows = [
        ["formaction", "formAction", "/other"],
        ["formenctype", "formEnctype", "text/plain"],
        ["formmethod", "formMethod", "get"],
        ["formtarget", "formTarget", "_blank"],
      ] as const;
      const seen: unknown[] = [];
      for (const [attribute, property, value] of rows) {
        const form = await fixture<HTMLFormElement>(html`
          <form action="/save" method="post"><lr-button type="submit" name="act" value="1">Save</lr-button></form>
        `);
        const el = form.querySelector("lr-button") as LyraButton;
        el.setAttribute(attribute, value);
        if (reset === "removed") el.removeAttribute(attribute);
        else (el as unknown as Record<string, unknown>)[property] = null;
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          seen.push([attribute, form.method, event.submitter!.getAttributeNames().filter((name) => name.startsWith("form"))]);
        });
        el.click();
      }
      expect(seen).to.deep.equal(rows.map(([attribute]) => [attribute, "post", []]));
    });
  }

  it("preserves present-empty native submitter overrides instead of inheriting the form values", async () => {
    const form = (await fixture(html`
      <form
        action="/inherited"
        method="post"
        enctype="multipart/form-data"
        target="inherited"
      >
        <lr-button
          type="submit"
          formaction=""
          formenctype=""
          formmethod=""
          formtarget=""
          >Submit</lr-button
        >
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const seen: Record<string, string | null> = {};
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const submitter = event.submitter as HTMLButtonElement;
      for (const name of [
        "formaction",
        "formenctype",
        "formmethod",
        "formtarget",
      ]) {
        seen[name] = submitter.getAttribute(name);
      }
    });

    el.click();

    expect(seen).to.deep.equal({
      formaction: "",
      formenctype: "",
      formmethod: "",
      formtarget: "",
    });
  });

  it("distinguishes absent submitter overrides from explicit empty property values", async () => {
    const form = (await fixture(html`
      <form><lr-button type="submit">Submit</lr-button></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const submitters: Array<EventTarget | null> = [];
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitters.push(event.submitter);
    });

    el.click();
    el.formTarget = "";
    el.click();

    expect(submitters[0]).to.equal(null);
    expect(
      (submitters[1] as HTMLButtonElement).getAttribute("formtarget")
    ).to.equal("");
  });

  it('closes an ancestor dialog with its value through formmethod="dialog"', async () => {
    const dialog = (await fixture(html`
      <dialog>
        <form>
          <lr-button
            type="submit"
            name="action"
            value="save"
            formmethod="dialog"
            >Save</lr-button
          >
        </form>
      </dialog>
    `)) as HTMLDialogElement;
    const el = dialog.querySelector("lr-button") as LyraButton;
    dialog.show();
    expect(dialog.open).to.be.true;
    el.click();
    expect(dialog.open).to.be.false;
    expect(dialog.returnValue).to.equal("save");
  });

  it("reflects name synchronously on assignment, with no await", async () => {
    const el = (await fixture(
      html`<lr-button type="submit">Save</lr-button>`
    )) as LyraButton;
    el.name = "action";
    expect(el.getAttribute("name")).to.equal("action");
    el.name = "";
    expect(el.hasAttribute("name")).to.be.false;
  });

  it("submits with a name assigned in the same tick as the click", async () => {
    const form = (await fixture(html`
      <form><lr-button type="submit">Save</lr-button></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const captured: Record<string, string | null> = { action: null };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      captured['action'] = new FormData(form, event.submitter).get("action") as
        | string
        | null;
    });
    // No `await el.updateComplete` between the two: a rename must reach the submission
    // synchronously, not on Lit's async update cycle.
    el.name = "action";
    el.value = "save";
    el.click();
    expect(captured['action']).to.equal("save");
  });

  it("exposes the submitter overrides as unset by default (regression)", async () => {
    const el = (await fixture(
      html`<lr-button type="submit">Save</lr-button>`
    )) as LyraButton;
    expect(el.name).to.equal("");
    expect(el.value).to.equal("");
    expect(el.formAction).to.be.undefined;
    expect(el.formEnctype).to.be.undefined;
    expect(el.formMethod).to.be.undefined;
    expect(el.formTarget).to.be.undefined;
    expect(el.formNoValidate).to.be.false;
  });

  it("never submits from a named button whose type is not submit", async () => {
    const form = (await fixture(html`
      <form><lr-button name="action" value="save">Save</lr-button></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    let submitted = false;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = true;
    });
    el.click();
    expect(submitted).to.be.false;
    expect(form.querySelectorAll("button").length).to.equal(0);
  });

  it('still resets from a named type="reset" button, with no transient submitter', async () => {
    const form = (await fixture(html`
      <form>
        <input name="q" />
        <lr-button type="reset" name="action" value="clear">Reset</lr-button>
      </form>
    `)) as HTMLFormElement;
    const input = form.querySelector("input") as HTMLInputElement;
    input.value = "changed";
    const el = form.querySelector("lr-button") as LyraButton;
    el.click();
    expect(input.value).to.equal("");
    expect(form.querySelectorAll("button").length).to.equal(0);
  });

  it("ignores the submitter surface entirely in anchor mode", async () => {
    const form = (await fixture(html`
      <form>
        <lr-button
          type="submit"
          name="action"
          value="save"
          href="https://example.com"
          >Go</lr-button
        >
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-button") as LyraButton;
    const anchor = el.shadowRoot!.querySelector(
      'a[part~="base"]'
    ) as HTMLAnchorElement;
    let submitted = false;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submitted = true;
    });
    anchor.addEventListener("click", (event) => event.preventDefault());
    el.click();
    expect(submitted).to.be.false;
    expect(form.querySelectorAll("button").length).to.equal(0);
  });
});

describe("lr-button — the shared styling vocabulary", () => {
  const base = (el: LyraButton) =>
    el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const height = (el: LyraButton) => base(el).getBoundingClientRect().height;

  it("defaults appearance to the loud accent tier, matching the upstream default", async () => {
    const el = (await fixture(html`<lr-button>Save</lr-button>`)) as LyraButton;
    expect(el.appearance).to.equal("accent");
    expect(el.getAttribute("appearance")).to.equal("accent");
  });

  // A migrating consumer keeps `size="small"` from wa-*/sl-* markup; it has to land on exactly the
  // same tier `size="s"` does, geometry included, or the rename is only half a migration.
  it("renders the Web Awesome size spellings at the same height as the canonical steps", async () => {
    for (const [alias, step] of [
      ["small", "s"],
      ["medium", "m"],
      ["large", "l"],
    ] as const) {
      const aliasEl = (await fixture(
        html`<lr-button size=${alias}>Go</lr-button>`
      )) as LyraButton;
      const stepEl = (await fixture(
        html`<lr-button size=${step}>Go</lr-button>`
      )) as LyraButton;
      expect(height(aliasEl), `size=${alias} height`).to.equal(height(stepEl));
      expect(
        getComputedStyle(base(aliasEl)).fontSize,
        `size=${alias} font-size`
      ).to.equal(getComputedStyle(base(stepEl)).fontSize);
      expect(
        getComputedStyle(base(aliasEl)).paddingLeft,
        `size=${alias} padding-inline`
      ).to.equal(getComputedStyle(base(stepEl)).paddingLeft);
    }
  });

  it("reads its control height from the shared form-control ladder at every tier", async () => {
    const expected: Record<string, number> = {
      "2xs": 20,
      xs: 24,
      s: 32,
      m: 36,
      l: 40,
      xl: 56,
    };
    for (const [size, px] of Object.entries(expected)) {
      const el = (await fixture(
        html`<lr-button size=${size}>Go</lr-button>`
      )) as LyraButton;
      expect(height(el), `size=${size}`).to.equal(px);
    }
  });

  // Before 8.0.0 both tiers resolved to the same loud token for the four chromatic variants, so
  // `accent` and `filled` painted identically and the distinction existed only in the docs.
  it('paints appearance="accent" differently from appearance="filled" for every variant', async () => {
    for (const variant of [
      "neutral",
      "brand",
      "success",
      "warning",
      "danger",
    ] as const) {
      const filledEl = (await fixture(
        html`<lr-button appearance="filled" variant=${variant}>Save</lr-button>`
      )) as LyraButton;
      const accentEl = (await fixture(
        html`<lr-button appearance="accent" variant=${variant}>Save</lr-button>`
      )) as LyraButton;
      const filled = getComputedStyle(base(filledEl));
      const accent = getComputedStyle(base(accentEl));
      expect(
        accent.backgroundColor,
        `variant=${variant} background`
      ).to.not.equal(filled.backgroundColor);
      expect(accent.color, `variant=${variant} foreground`).to.not.equal(
        filled.color
      );
      // ...and neither tier may fall back to "no fill at all" on the page surface.
      expect(
        filled.backgroundColor,
        `variant=${variant} filled must not be transparent`
      ).to.not.equal("rgba(0, 0, 0, 0)");
    }
  });

  // The grid's shape is identical in both modes -- only which ramp step each slot points at moves --
  // so the accent/filled split must survive the theme switch rather than being a light-mode accident.
  it("keeps accent and filled apart in dark mode too", async () => {
    for (const variant of ["neutral", "brand", "danger"] as const) {
      const wrapper = (await fixture(html`
        <div data-lr-theme="dark">
          <lr-button appearance="filled" variant=${variant}>Save</lr-button>
          <lr-button appearance="accent" variant=${variant}>Save</lr-button>
        </div>
      `)) as HTMLElement;
      const [filledEl, accentEl] = Array.from(
        wrapper.querySelectorAll("lr-button")
      ) as LyraButton[];
      const filled = getComputedStyle(base(filledEl!));
      const accent = getComputedStyle(base(accentEl!));
      expect(
        accent.backgroundColor,
        `dark variant=${variant} background`
      ).to.not.equal(filled.backgroundColor);
      expect(
        filled.backgroundColor,
        `dark variant=${variant} filled must not be transparent`
      ).to.not.equal("rgba(0, 0, 0, 0)");
    }
  });

  it("is accessible in its new default appearance, and as a pill textarea-adjacent control", async () => {
    await expect(
      await fixture(html`<lr-button>Save</lr-button>`)
    ).to.be.accessible();
    await expect(
      await fixture(
        html`<lr-button pill variant="danger" appearance="filled"
          >Delete</lr-button
        >`
      )
    ).to.be.accessible();
  });
});

describe("lr-button hover and press feedback", () => {
  // Every fixture below zeroes --lr-transition-fast: [part~='base'] transitions its background, so
  // reading getComputedStyle one frame after the pointer arrives would otherwise catch the
  // INTERPOLATED colour -- still the resting one at t=0 -- and report a working hover as broken.
  // The colour a fill has to differ FROM, resolved through the same token cascade the component
  // itself reads. Painted onto a throwaway node inside the button's own shadow root so the value
  // comes back as a normalised rgb()/color() string -- reading the custom property directly would
  // hand back the raw token text, which is not comparable to a computed background-color, and
  // hardcoding a hex would go stale the moment the generated palette moves.
  function surfaceColor(el: LyraButton): string {
    const probe = document.createElement("div");
    probe.style.background = "var(--lr-color-surface)";
    el.shadowRoot!.appendChild(probe);
    const painted = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return painted;
  }

  for (const appearance of ["quiet", "plain"] as const) {
    it(`paints a hovered appearance="${appearance}" button something other than the page surface`, async () => {
      const el = (await fixture(
        html`<lr-button data-lr-theme-scope
          appearance=${appearance}
          style="--lr-transition-fast: 0s"
          >Save</lr-button
        >`
      )) as LyraButton;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector(
        '[part~="base"]'
      ) as HTMLElement;
      const surface = surfaceColor(el);
      const resting = getComputedStyle(base).backgroundColor;
      try {
        await hoverUntilMatched(base, `${appearance} button never received the pointer hover state`);
        await waitUntil(
          () => getComputedStyle(base).backgroundColor !== resting,
          `${appearance} hover vs resting never rendered`,
        );
        const hovered = getComputedStyle(base).backgroundColor;
        // Both hover defaults used to resolve to --lr-color-surface itself, i.e. the page
        // background, so hovering changed nothing at all on a default page.
        expect(hovered, `${appearance} hover vs page surface`).to.not.equal(
          surface
        );
        expect(hovered, `${appearance} hover vs resting`).to.not.equal(resting);
      } finally {
        await resetMouse();
      }
    });
  }

  it("presses a quiet button to a background stronger than -- and different from -- its hover", async () => {
    const el = (await fixture(
      html`<lr-button data-lr-theme-scope appearance="quiet" style="--lr-transition-fast: 0s"
        >Save</lr-button
      >`
    )) as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const resting = getComputedStyle(base).backgroundColor;
    try {
      await hoverUntilMatched(base, "quiet button never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(base).backgroundColor !== resting,
        "quiet button hover never rendered",
      );
      const hovered = getComputedStyle(base).backgroundColor;
      await sendMouse({ type: "down" });
      await waitUntil(
        () => getComputedStyle(base).backgroundColor !== hovered,
        "quiet button pressed background never rendered",
      );
      const pressed = getComputedStyle(base).backgroundColor;
      expect(pressed, "pressed vs hovered").to.not.equal(hovered);
      expect(pressed, "pressed vs page surface").to.not.equal(surfaceColor(el));
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }
  });

  it("moves an accent button away from its own fill on hover, without the pre-8.0.0 filter", async () => {
    const el = (await fixture(
      html`<lr-button data-lr-theme-scope
        appearance="accent"
        variant="brand"
        style="--lr-transition-fast: 0s"
        >Save</lr-button
      >`
    )) as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const resting = getComputedStyle(base).backgroundColor;
    try {
      await hoverUntilMatched(base, "accent button never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(base).backgroundColor !== resting,
        "accent button hover never rendered",
      );
      const hovered = getComputedStyle(base);
      expect(hovered.backgroundColor, "accent hover vs resting").to.not.equal(
        resting
      );
      // A filter applies to the whole subtree, so the old brightness lift dimmed the label with
      // the box. A background mix leaves everything but the background alone.
      expect(hovered.filter).to.equal("none");
    } finally {
      await resetMouse();
    }
  });
});

describe("--lr-button-hover-bg / --lr-button-active-bg and their deprecated -background aliases", () => {
  for (const [name, style] of [
    ["canonical", "--lr-button-hover-bg: rgb(1, 2, 3); --lr-button-active-bg: rgb(4, 5, 6);"],
    ["deprecated", "--lr-button-hover-background: rgb(1, 2, 3); --lr-button-active-background: rgb(4, 5, 6);"],
    [
      "canonical over deprecated",
      "--lr-button-hover-bg: rgb(1, 2, 3); --lr-button-active-bg: rgb(4, 5, 6); --lr-button-hover-background: rgb(9, 9, 9); --lr-button-active-background: rgb(8, 8, 8);",
    ],
  ] as const) {
    it(`checks ${name} hover and press background reach`, async () => {
      const el = (await fixture(
        html`<lr-button data-lr-theme-scope style=${`--lr-transition-fast: 0s; ${style}`}>Save</lr-button>`
      )) as LyraButton;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      try {
        await hoverUntilMatched(base, `${name} button never received the pointer hover state`);
        await waitUntil(
          () => (getComputedStyle(base).backgroundColor === "rgb(1, 2, 3)") === !name.startsWith('deprecated'),
          `${name} hover background never rendered`
        );
        await sendMouse({ type: "down" });
        await waitUntil(() => base.matches(':active'), 'button is pressed');
        await waitUntil(
          () => (getComputedStyle(base).backgroundColor === "rgb(4, 5, 6)") === !name.startsWith('deprecated'),
          `${name} press background never rendered`
        );
        await sendMouse({ type: "up" });
      } finally {
        await resetMouse();
      }
    });
  }
});

describe('lr-button: form named-property shadowing', () => {
  it('submits and resets forms whose controls shadow requestSubmit, reset and append', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <form id="shadowed-btn-form">
        <input name="requestSubmit" value="initial" />
        <input name="reset" value="keep" />
        <input name="append" value="x" />
        <lr-button id="plain-submit" type="submit">Submit</lr-button>
        <lr-button id="plain-reset" type="reset">Reset</lr-button>
      </form>
      <lr-button id="external-named" form="shadowed-btn-form" type="submit" name="action" value="go">External</lr-button>
    </div>`);
    const form = wrapper.querySelector<HTMLFormElement>('#shadowed-btn-form')!;
    const input = form.querySelector<HTMLInputElement>('input[name="requestSubmit"]')!;
    const submitActions: Array<string | null> = [];
    let resets = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submitActions.push(new FormData(form, event.submitter).get('action') as string | null);
    });
    form.addEventListener('reset', () => { resets += 1; });

    wrapper.querySelector<LyraButton>('#plain-submit')!.click();
    wrapper.querySelector<LyraButton>('#external-named')!.click();
    expect(submitActions).to.deep.equal([null, 'go']);

    input.value = 'changed';
    wrapper.querySelector<LyraButton>('#plain-reset')!.click();
    expect(resets).to.equal(1);
    expect(input.value).to.equal('initial');
  });
});
