import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-button.js';
import type { LyraButton } from './button.class.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { contrastRatio, resolvedColorToken, toRgba } from '../../../../test/color-contrast.js';

describe("--lr-button-hover-color / --lr-button-hover-border-color", () => {
  const appearances = [
    "filled",
    "accent",
    "outlined",
    "filled-outlined",
    "plain",
    "quiet",
  ] as const;

  for (const appearance of appearances) {
    it(`preserves appearance="${appearance}"'s default hover foreground and border treatment`, async () => {
      const el = (await fixture(
        html`<lr-button data-lr-theme-scope
          appearance=${appearance}
          style="--lr-transition-fast: 0s"
          >Save</lr-button
        >`
      )) as LyraButton;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const restingColor = getComputedStyle(base).color;
      const restingBorderColor = getComputedStyle(base).borderColor;
      try {
        await hoverUntilMatched(
          base,
          `${appearance} button never received the pointer hover state`
        );
        if (appearance === 'quiet') {
          await waitUntil(() => getComputedStyle(base).color !== restingColor, 'quiet hover foreground never rendered');
          expect(getComputedStyle(base).color, 'quiet hover foreground preserves contrast').to.not.equal(restingColor);
        } else {
          expect(getComputedStyle(base).color, `${appearance} hover color`).to.equal(restingColor);
        }
        expect(
          getComputedStyle(base).borderColor,
          `${appearance} hover border color`
        ).to.equal(restingBorderColor);
      } finally {
        await resetMouse();
      }
    });
  }

  it('keeps the Shoelace-compatible outline boolean\'s resting text/border colour on hover when unset (regression)', async () => {
    const el = (await fixture(
      html`<lr-button data-lr-theme-scope outline style="--lr-transition-fast: 0s">Save</lr-button>`
    )) as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const restingColor = getComputedStyle(base).color;
    const restingBorderColor = getComputedStyle(base).borderColor;
    try {
      await hoverUntilMatched(base, "outline button never received the pointer hover state");
      expect(getComputedStyle(base).color).to.equal(restingColor);
      expect(getComputedStyle(base).borderColor).to.equal(restingBorderColor);
    } finally {
      await resetMouse();
    }
  });

  it("overrides hover text and border colour through the new hooks", async () => {
    const el = (await fixture(
      html`<lr-button data-lr-theme-scope
        appearance="quiet"
        style="--lr-transition-fast: 0s; --lr-button-hover-color: rgb(1, 2, 3); --lr-button-hover-border-color: rgb(4, 5, 6);"
        >Save</lr-button
      >`
    )) as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    try {
      await hoverUntilMatched(base, "quiet button never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(base).color === "rgb(1, 2, 3)",
        "hover color override never rendered"
      );
      expect(getComputedStyle(base).color).to.equal("rgb(1, 2, 3)");
      expect(getComputedStyle(base).borderColor).to.equal("rgb(4, 5, 6)");
    } finally {
      await resetMouse();
    }
  });

  it("inherits the hover hooks from an ancestor", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div data-lr-theme-scope
        style="--lr-transition-fast: 0s; --lr-button-hover-color: rgb(7, 8, 9); --lr-button-hover-border-color: rgb(10, 11, 12);"
      >
        <lr-button appearance="outlined">Save</lr-button>
      </div>
    `);
    const el = wrapper.querySelector("lr-button") as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    try {
      await hoverUntilMatched(base, "outlined button never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(base).color === "rgb(7, 8, 9)",
        "inherited hover color override never rendered"
      );
      expect(getComputedStyle(base).borderColor).to.equal("rgb(10, 11, 12)");
    } finally {
      await resetMouse();
    }
  });

  it('leaves appearance="link"\'s hover colour driven by its own colour-mix, ignoring --lr-button-hover-color', async () => {
    const el = (await fixture(
      html`<lr-button data-lr-theme-scope
        appearance="link"
        style="--lr-transition-fast: 0s"
        >Save</lr-button
      >`
    )) as LyraButton;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const restingColor = getComputedStyle(base).color;
    try {
      await hoverUntilMatched(base, "link button never received the pointer hover state");
      await waitUntil(
        () => getComputedStyle(base).color !== restingColor,
        "link hover colour-mix never rendered"
      );
      const withoutOverride = getComputedStyle(base).color;
      await resetMouse();

      el.style.setProperty("--lr-button-hover-color", "rgb(13, 14, 15)");
      await el.updateComplete;
      await hoverUntilMatched(base, "link button never received the pointer hover state (2)");
      await waitUntil(
        () => getComputedStyle(base).color !== restingColor,
        "link hover colour-mix never rendered (2)"
      );
      expect(getComputedStyle(base).color).to.equal(withoutOverride);
      expect(getComputedStyle(base).color).to.not.equal("rgb(13, 14, 15)");
    } finally {
      await resetMouse();
    }
  });
});

describe('quiet button pointer contrast', () => {
  for (const mode of ['light', 'dark'] as const) {
    for (const variant of ['neutral', 'brand', 'success', 'warning', 'danger'] as const) {
      it(`keeps ${mode} ${variant} quiet hover and press text at 4.5:1 while preserving rest`, async () => {
        const el = await fixture<LyraButton>(html`<lr-button data-lr-theme-scope appearance="quiet" variant=${variant} data-lr-theme=${mode} style="--lr-transition-fast: 0s">Save</lr-button>`);
        await el.updateComplete;
        const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
        const resting = getComputedStyle(base).color;
        const restingBorder = getComputedStyle(base).borderColor;
        const surface = resolvedColorToken(el.shadowRoot!, '--lr-color-surface');
        expect(toRgba(resting), 'quiet keeps its muted resting foreground').to.deep.equal(toRgba(resolvedColorToken(el.shadowRoot!, '--lr-color-text-quiet')));
        expect(toRgba(getComputedStyle(base).backgroundColor)[3], 'quiet remains transparent at rest').to.equal(0);
        expect(contrastRatio(resting, surface), `${mode} resting contrast`).to.be.at.least(4.5);
        try {
          await hoverUntilMatched(base, `${mode} ${variant} quiet button never received hover`);
          await waitUntil(() => toRgba(getComputedStyle(base).backgroundColor)[3] === 255, 'quiet hover fill never rendered');
          const hover = { color: getComputedStyle(base).color, background: getComputedStyle(base).backgroundColor };
          expect(contrastRatio(hover.color, hover.background), `${mode} ${variant} hover contrast`).to.be.at.least(4.5);
          expect(hover.color, 'hover foreground moves away from muted rest').to.not.equal(resting);
          expect(getComputedStyle(base).borderColor, 'hover border remains unchanged').to.equal(restingBorder);
          await sendMouse({ type: 'down' });
          await waitUntil(() => base.matches(':active') && getComputedStyle(base).backgroundColor !== hover.background, 'quiet press fill never rendered');
          const pressed = getComputedStyle(base);
          expect(contrastRatio(pressed.color, pressed.backgroundColor), `${mode} ${variant} pressed contrast`).to.be.at.least(4.5);
          expect(pressed.color, 'press foreground moves beyond hover').to.not.equal(hover.color);
          expect(pressed.borderColor, 'press border remains unchanged').to.equal(restingBorder);
        } finally {
          await resetMouse();
        }
        await waitUntil(() => !base.matches(':hover, :active'), 'quiet pointer state did not clear');
        expect(getComputedStyle(base).color, 'resting foreground returns unchanged').to.equal(resting);
        expect(toRgba(getComputedStyle(base).backgroundColor)[3], 'resting fill returns transparent').to.equal(0);
      });
    }

    it(`preserves ${mode} inherited quiet appearance and public hover overrides in both pointer states`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div style="--lr-button-quiet-color: rgb(80, 100, 120); --lr-button-quiet-border: rgb(70, 80, 90);"><lr-button data-lr-theme-scope appearance="quiet" data-lr-theme=${mode} style="--lr-transition-fast: 0s">Save</lr-button></div>`);
      const el = wrapper.querySelector<LyraButton>('lr-button')!;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      expect(getComputedStyle(base).color, 'inherited appearance foreground reaches rest').to.equal('rgb(80, 100, 120)');
      expect(getComputedStyle(base).borderColor).to.equal('rgb(70, 80, 90)');
      try {
        await hoverUntilMatched(base, 'retuned quiet button never received hover');
        await waitUntil(() => getComputedStyle(base).color !== 'rgb(80, 100, 120)', 'retuned quiet pointer foreground never rendered');
        const defaultPointer = getComputedStyle(base).color;
        wrapper.style.setProperty('--lr-button-quiet-color', 'rgb(100, 120, 140)');
        await waitUntil(() => getComputedStyle(base).color !== defaultPointer, 'quiet appearance override did not retune the pointer foreground');
        wrapper.style.setProperty('--lr-button-hover-color', 'rgb(10, 20, 30)');
        wrapper.style.setProperty('--lr-button-hover-border-color', 'rgb(40, 50, 60)');
        await waitUntil(() => getComputedStyle(base).color === 'rgb(10, 20, 30)', 'inherited public hover foreground never rendered');
        expect(getComputedStyle(base).borderColor).to.equal('rgb(40, 50, 60)');
        const hoverFill = getComputedStyle(base).backgroundColor;
        await sendMouse({ type: 'down' });
        await waitUntil(() => base.matches(':active') && getComputedStyle(base).backgroundColor !== hoverFill, 'retuned quiet press never rendered');
        expect(getComputedStyle(base).color, 'public hover foreground also owns press').to.equal('rgb(10, 20, 30)');
        expect(getComputedStyle(base).borderColor).to.equal('rgb(40, 50, 60)');
        el.style.setProperty('--lr-button-hover-color', 'rgb(1, 2, 3)');
        await waitUntil(() => getComputedStyle(base).color === 'rgb(1, 2, 3)', 'local public pointer foreground did not win');
      } finally {
        await resetMouse();
      }
      expect(getComputedStyle(base).color, 'quiet appearance override retains resting precedence').to.equal('rgb(100, 120, 140)');
      expect(getComputedStyle(base).borderColor).to.equal('rgb(70, 80, 90)');
    });
  }
});

describe("lr-button — mapped Shoelace and Web Awesome surface", () => {
  it("keeps Lyra defaults while accepting Shoelace variant spellings", async () => {
    const defaultEl = (await fixture(
      html`<lr-button variant="default">Default</lr-button>`
    )) as LyraButton;
    const primaryEl = (await fixture(
      html`<lr-button variant="primary">Primary</lr-button>`
    )) as LyraButton;
    const textEl = (await fixture(
      html`<lr-button variant="text">Text</lr-button>`
    )) as LyraButton;

    expect(defaultEl.variant).to.equal("neutral");
    expect(defaultEl.appearance).to.equal("accent");
    expect(primaryEl.variant).to.equal("brand");
    expect(textEl.variant).to.equal("neutral");
    expect(textEl.appearance).to.equal("plain");
  });

  it("maps caret, outline, and circle without replacing their Lyra counterparts", async () => {
    const caret = (await fixture(
      html`<lr-button caret>Menu</lr-button>`
    )) as LyraButton;
    expect(caret.caret).to.be.true;
    expect(caret.withCaret).to.be.true;
    expect(
      caret.shadowRoot!.querySelectorAll('[part="caret"]').length
    ).to.equal(1);

    const outlined = (await fixture(
      html`<lr-button outline>Outlined</lr-button>`
    )) as LyraButton;
    const outlinedBase = outlined.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    expect(outlined.outline).to.be.true;
    expect(getComputedStyle(outlinedBase).backgroundColor).to.equal(
      "rgba(0, 0, 0, 0)"
    );

    const circle = (await fixture(
      html`<lr-button circle aria-label="Settings"
        ><svg aria-hidden="true"></svg
      ></lr-button>`
    )) as LyraButton;
    const circleBase = circle.shadowRoot!.querySelector(
      '[part~="base"]'
    ) as HTMLElement;
    const box = circleBase.getBoundingClientRect();
    expect(circle.circle).to.be.true;
    expect(box.width).to.be.closeTo(box.height, 1);
    expect(
      Number.parseFloat(getComputedStyle(circleBase).borderRadius)
    ).to.be.at.least(box.height / 2);
  });

  it("projects prefix/suffix aliases through the same start/end wrappers and parts", async () => {
    const el = (await fixture(html`
      <lr-button>
        <span slot="prefix">Before</span>
        Save
        <span slot="suffix">After</span>
      </lr-button>
    `)) as LyraButton;
    await el.updateComplete;

    const start = el.shadowRoot!.querySelector(
      '[part~="start"]'
    ) as HTMLElement;
    const prefix = el.shadowRoot!.querySelector(
      '[part~="prefix"]'
    ) as HTMLElement;
    const end = el.shadowRoot!.querySelector('[part~="end"]') as HTMLElement;
    const suffix = el.shadowRoot!.querySelector(
      '[part~="suffix"]'
    ) as HTMLElement;
    expect(start.isSameNode(prefix)).to.be.true;
    expect(end.isSameNode(suffix)).to.be.true;
    expect(start.hidden).to.be.false;
    expect(end.hidden).to.be.false;
    expect(start.querySelector('slot[name="prefix"]')).to.exist;
    expect(end.querySelector('slot[name="suffix"]')).to.exist;
  });

  it("honors with-start/with-end as SSR presence hints without requiring assigned content", async () => {
    const el = (await fixture(
      html`<lr-button with-start with-end>Save</lr-button>`
    )) as LyraButton;
    expect(el.withStart).to.be.true;
    expect(el.withEnd).to.be.true;
    expect(
      (el.shadowRoot!.querySelector('[part~="start"]') as HTMLElement).hidden
    ).to.be.false;
    expect(
      (el.shadowRoot!.querySelector('[part~="end"]') as HTMLElement).hidden
    ).to.be.false;
  });

  it("keeps only canonical native submitter attributes", async () => {
    // Deliberately the non-canonical, hyphenated spelling Lit's own default attribute-name
    // conversion would produce for a camelCase property with no explicit `attribute:` override
    // -- exactly what the dev-mode unknown-attribute diagnostic is designed to flag, so it's
    // expected here, not silenced as an oversight.
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    let el: LyraButton;
    try {
      el = (await fixture(html`
        <lr-button
          form-action="/legacy"
          form-enctype="multipart/form-data"
          form-method="post"
          form-no-validate
          form-target="legacy-result"
          >Submit</lr-button
        >
      `)) as LyraButton;
    } finally {
      console.warn = originalWarn;
    }
    expect(el.formAction).to.be.undefined;
    expect(el.formEnctype).to.be.undefined;
    expect(el.formMethod).to.be.undefined;
    expect(el.formNoValidate).to.be.false;
    expect(el.formTarget).to.be.undefined;
    expect(warnings.length).to.be.greaterThan(0);
  });

  it("exposes synchronous required/custom validity and state restoration without changing submitter semantics", async () => {
    const el = (await fixture(
      html`<lr-button required>Submit</lr-button>`
    )) as LyraButton;
    el.strings = { fieldRequired: "Choose a submit action." };
    el.value = "";
    expect(el.required).to.be.true;
    expect(el.validity.valueMissing).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("Choose a submit action.");

    el.value = "publish";
    expect(el.checkValidity()).to.be.true;

    el.setCustomValidity("Approval is required");
    expect(el.customError).to.equal("Approval is required");
    expect(el.getAttribute("custom-error")).to.equal("Approval is required");
    expect(el.validity.customError).to.be.true;
    expect(el.reportValidity()).to.be.false;

    el.resetValidity();
    expect(el.customError).to.equal(null);
    expect(el.validity.valid).to.be.true;

    el.formStateRestoreCallback("restored", "restore");
    expect(el.value).to.equal("restored");
  });

  it("publishes disabled/loading/link/icon-button custom states as live rendered facts", async () => {
    const el = (await fixture(html`
      <lr-button href="https://example.com" aria-label="Settings"
        ><svg aria-hidden="true"></svg
      ></lr-button>
    `)) as LyraButton;
    const states = (el as unknown as { internals: ElementInternals }).internals
      .states;
    expect(states.has("link")).to.be.true;
    expect(states.has("icon-button")).to.be.true;
    expect(states.has("disabled")).to.be.false;
    expect(states.has("loading")).to.be.false;

    el.loading = true;
    await el.updateComplete;
    expect(states.has("loading")).to.be.true;
    expect(states.has("disabled")).to.be.true;

    el.loading = false;
    el.disabled = true;
    await el.updateComplete;
    expect(states.has("loading")).to.be.false;
    expect(states.has("disabled")).to.be.true;
  });

  it("strips opener and force-adds the guard whenever target is set, even against an unsafe author rel", async () => {
    const el = (await fixture(html`
      <lr-button href="https://example.com" target="_blank" rel="opener"
        >Open</lr-button
      >
    `)) as LyraButton;
    const anchor = el.shadowRoot!.querySelector(
      'a[part~="base"]'
    ) as HTMLAnchorElement;
    // The author value round-trips on the property (it is settable now) ...
    expect(el.rel).to.equal("opener");
    // ... but `opener` never reaches the rendered anchor, and the guard is force-added.
    const rendered = anchor.getAttribute("rel")!.split(" ");
    expect(rendered).to.not.include("opener");
    expect(rendered).to.include("noopener");
    expect(rendered).to.include("noreferrer");
  });

  it("preserves author rel tokens a migrating wa-/sl- consumer actually uses", async () => {
    // The whole point of making `rel` settable: these survive a wa-/sl- -> lr- rename instead of
    // being silently dropped. With no `target` there is no new browsing context, so no guard is
    // added and the author's tokens render verbatim.
    const el = (await fixture(html`
      <lr-button href="https://example.com" rel="nofollow me"
        >Profile</lr-button
      >
    `)) as LyraButton;
    const anchor = el.shadowRoot!.querySelector(
      'a[part~="base"]'
    ) as HTMLAnchorElement;
    expect(anchor.getAttribute("rel")).to.equal("nofollow me");
  });

  it("merges author tokens with the guard rather than replacing either", async () => {
    const el = (await fixture(html`
      <lr-button href="https://example.com" target="_blank" rel="nofollow"
        >Go</lr-button
      >
    `)) as LyraButton;
    const anchor = el.shadowRoot!.querySelector(
      'a[part~="base"]'
    ) as HTMLAnchorElement;
    const rendered = anchor.getAttribute("rel")!.split(" ");
    expect(rendered).to.include("nofollow");
    expect(rendered).to.include("noopener");
    expect(rendered).to.include("noreferrer");

    // Clearing target drops only the guard, leaving the author's own token intact.
    el.target = undefined;
    await el.updateComplete;
    expect(anchor.getAttribute("rel")).to.equal("nofollow");
  });
});

describe('lr-button content-aware shared padding', () => {
  it('keeps the legacy large tier padding while honoring authored padding and larger text', async () => {
    const legacy = await fixture<LyraButton>(html`
      <lr-button size="l" style="--lr-theme-form-control-height-l: 3rem">Save</lr-button>
    `);
    const legacyBase = legacy.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(legacyBase.getBoundingClientRect().height).to.equal(48);
    expect(getComputedStyle(legacyBase).paddingBlock).to.equal('8px');

    const padded = await fixture<LyraButton>(html`
      <lr-button size="l" style="--lr-button-padding-block: 12px">Save</lr-button>
    `);
    const paddedBase = padded.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(getComputedStyle(paddedBase).paddingBlock).to.equal('12px');
    expect(paddedBase.getBoundingClientRect().height).to.be.greaterThan(40);

    const enlarged = await fixture<LyraButton>(html`
      <lr-button size="l" style="--lr-button-font-size: 2rem; line-height: 2">Save</lr-button>
    `);
    const enlargedBase = enlarged.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(getComputedStyle(enlargedBase).fontSize).to.equal('32px');
    expect(enlargedBase.getBoundingClientRect().height).to.be.at.least(64);
  });

  it('grows for wrapping localized labels without clipping the content to its tier', async () => {
    const el = await fixture<LyraButton>(html`
      <lr-button size="l" wrap style="inline-size: 100px" lang="de">Einstellungen dauerhaft speichern</lr-button>
    `);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(base.getBoundingClientRect().height).to.be.greaterThan(40);
    expect(base.scrollHeight).to.be.at.most(base.clientHeight);
    expect(getComputedStyle(base).overflowY).to.equal('visible');
  });
});
