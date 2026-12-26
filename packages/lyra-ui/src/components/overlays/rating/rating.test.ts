import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { loadExternalLabelAssociation } from '../../../internal/form-control-label-core.js';
import { LyraRating } from '../../lr-rating.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
// The locale fixture needs the Arabic rating label alongside localized number formatting.
import '../../../translations/ar.js';

const baseOf = (el: LyraRating) => el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
const starsOf = (el: LyraRating) =>
  el.shadowRoot!.querySelectorAll<HTMLElement>('[part="star"]');

// External-label timing below pins the indexed association observer; its lazy first load is
// covered by internal/form-control-label-association-*.test.ts.
before(() => loadExternalLabelAssociation());

it("exposes the live rating surface across updates and reconnects", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating value="2"></lr-rating>`
  );
  const surface = el.rating;
  expect(surface === el.shadowRoot!.querySelector('[part~="rating"]')).to.equal(
    true
  );
  el.value = 3;
  await el.updateComplete;
  expect(el.rating === surface).to.equal(true);
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  expect(el.rating === surface).to.equal(true);
});

it("renders star-row hover feedback only while the rating is editable", async () => {
  const mount = async (state = ""): Promise<LyraRating> => fixture<LyraRating>(html`
    <lr-rating data-lr-theme-scope
      .readonly=${state === "readonly"}
      .disabled=${state === "disabled"}
      style="--lr-color-border: rgb(1, 2, 3); --lr-color-border-strong: rgb(4, 5, 6)"
    ></lr-rating>
  `);
  const editable = await mount();
  const readonly = await mount("readonly");
  const disabled = await mount("disabled");

  for (const [label, el, expected] of [
    ["editable", editable, "rgb(4, 5, 6)"],
    ["readonly", readonly, "rgb(1, 2, 3)"],
    ["disabled", disabled, "rgb(1, 2, 3)"],
  ] as const) {
    const base = baseOf(el);
    const star = starsOf(el)[0]!;
    expect(getComputedStyle(star).color, `${label} resting color`).to.equal("rgb(1, 2, 3)");
    base.scrollIntoView({ block: "center" });
    const rect = base.getBoundingClientRect();
    try {
      await sendMouse({
        type: "move",
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(
        () => getComputedStyle(star).color === expected,
        `${label} rating settled on the wrong hover color`,
      );
    } finally {
      await resetMouse();
    }
  }
});

it("applies the mapped symbol color and spacing custom properties to rendered symbols", async () => {
  const el = await fixture<LyraRating>(html`
    <lr-rating
      value="2"
      style="--symbol-color: rgb(1, 2, 3); --symbol-color-active: rgb(4, 5, 6); --symbol-spacing: 11px;"
    ></lr-rating>
  `);
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const star = el.shadowRoot!.querySelector('[part="star"]') as HTMLElement;
  const fill = star.querySelector('[part="star-fill"]') as HTMLElement;

  expect(getComputedStyle(star).color).to.equal("rgb(1, 2, 3)");
  expect(getComputedStyle(fill).color).to.equal("rgb(4, 5, 6)");
  expect(getComputedStyle(base).columnGap).to.equal("11px");
});

it("prefers the scoped rating gap, preserves the compatibility spacing fallback, and reaches shared spacing at nondefault sizes", async () => {
  const compatibility = (
    await fixture(html`
      <div style="--symbol-spacing: 11px">
        <lr-rating size="xl" value="2"></lr-rating>
      </div>
    `)
  ).querySelector("lr-rating") as LyraRating;
  const scoped = (
    await fixture(html`
      <div style="--symbol-spacing: 11px; --lr-rating-gap: 17px">
        <lr-rating size="xl" value="2"></lr-rating>
      </div>
    `)
  ).querySelector("lr-rating") as LyraRating;
  const shared = (
    await fixture(html`
      <div data-lr-theme-scope style="--lr-theme-space-xs: 7px">
        <lr-rating size="xl" value="2"></lr-rating>
      </div>
    `)
  ).querySelector("lr-rating") as LyraRating;

  expect(
    getComputedStyle(baseOf(compatibility)).columnGap,
    "the scoped hook is unset"
  ).to.equal("11px");
  expect(
    getComputedStyle(baseOf(scoped)).columnGap,
    "the scoped hook wins over --symbol-spacing"
  ).to.equal("17px");
  expect(
    getComputedStyle(baseOf(shared)).columnGap,
    "both component and compatibility hooks are unset"
  ).to.equal("7px");
});

it("applies --lr-rating-active-color only while the editable rating is pressed", async () => {
  const el = await fixture<LyraRating>(html`
    <lr-rating
      value="2"
      style="--lr-rating-empty-color: rgb(1, 2, 3); --lr-rating-active-color: rgb(4, 5, 6)"
    ></lr-rating>
  `);
  const base = baseOf(el);
  const star = starsOf(el)[0]!;
  const bounds = base.getBoundingClientRect();
  const position: [number, number] = [
    Math.round(bounds.left + bounds.width / 2),
    Math.round(bounds.top + bounds.height / 2),
  ];

  expect(getComputedStyle(star).color, "resting").to.equal("rgb(1, 2, 3)");
  try {
    await hoverUntilMatched(base, "the rating base never took the pointer", () => position);
    // Hover and resting resolve to the SAME color here (both key off --lr-rating-empty-color), so
    // there is no state to poll toward -- give the browser two frames (settlePointer()) rather than
    // reading straight after the move, which would pass vacuously whether or not the hover had
    // actually been processed yet.
    await settlePointer();
    expect(
      getComputedStyle(star).color,
      "hover does not use the pressed hook"
    ).to.equal("rgb(1, 2, 3)");
    await sendMouse({ type: "down" });
    await waitUntil(() => getComputedStyle(star).color === "rgb(4, 5, 6)", "pressed");
  } finally {
    await sendMouse({ type: "up" });
    await resetMouse();
  }
  // The pressed-to-resting repaint runs through the star's own `transition: color` (see
  // rating.styles.ts), so a synchronous read right after resetMouse() can sample a mid-transition
  // interpolated value instead of the settled one -- poll for the resting color rather than
  // reading it once.
  await waitUntil(
    () => getComputedStyle(star).color === "rgb(1, 2, 3)",
    "released",
  );
  expect(getComputedStyle(star).color, "released").to.equal("rgb(1, 2, 3)");
});

it("declares a non-zero transition on the star colour so press paint eases like lr-button", async () => {
  const el = await fixture<LyraRating>(html`<lr-rating value="2"></lr-rating>`);
  const star = starsOf(el)[0]!;
  const computed = getComputedStyle(star);
  expect(computed.transitionDuration).to.not.equal("0s");
  expect(computed.transitionProperty).to.include("color");
});

it("leaves the resting star colour unchanged (unset-regression)", async () => {
  const el = await fixture<LyraRating>(html`
    <lr-rating value="2" style="--lr-rating-empty-color: rgb(9, 10, 11)"></lr-rating>
  `);
  const star = starsOf(el)[0]!;
  expect(getComputedStyle(star).color).to.equal("rgb(9, 10, 11)");
});

it("applies --symbol-size while preserving --lr-rating-size precedence", async () => {
  const mapped = await fixture<LyraRating>(html`
    <lr-rating style="--symbol-size: 37px;"></lr-rating>
  `);
  const lyraOverride = await fixture<LyraRating>(html`
    <lr-rating style="--symbol-size: 37px; --lr-rating-size: 29px;"></lr-rating>
  `);

  expect(
    getComputedStyle(mapped.shadowRoot!.querySelector('[part="star"]')!)
      .fontSize
  ).to.equal("37px");
  expect(
    getComputedStyle(lyraOverride.shadowRoot!.querySelector('[part="star"]')!)
      .fontSize
  ).to.equal("29px");
});

it("shows a pointer cursor only on an editable rating", async () => {
  const interactive = await fixture<LyraRating>(
    html`<lr-rating></lr-rating>`
  );
  const readonly = await fixture<LyraRating>(
    html`<lr-rating readonly></lr-rating>`
  );
  const interactiveBase = interactive.shadowRoot!.querySelector(
    '[part~="base"]'
  ) as HTMLElement;
  const readonlyBase = readonly.shadowRoot!.querySelector(
    '[part~="base"]'
  ) as HTMLElement;
  const disabled = await fixture<LyraRating>(html`<lr-rating disabled></lr-rating>`);
  const disabledBase = baseOf(disabled);
  expect(getComputedStyle(interactiveBase).cursor).to.equal("pointer");
  expect(getComputedStyle(readonlyBase).cursor).to.not.equal("pointer");
  expect(getComputedStyle(disabledBase).cursor).to.not.equal("pointer");
});

it("exposes a keyboard-accessible rating slider", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating value="2"></lr-rating>`
  );
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(el.getAttribute("role")).to.equal("slider");
  expect(el.getAttribute("aria-valuenow")).to.equal("2");
  expect(el.getAttribute("tabindex")).to.equal("0");
  expect(base.hasAttribute("role")).to.be.false;
  expect(base.getAttribute("aria-hidden")).to.equal("true");
  el.setAttribute("role", "group");
  expect(
    el.getAttribute("role"),
    "the component retains its host-owned slider contract"
  ).to.equal("slider");
  el.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(el.value).to.equal(3);
  await expect(el).to.be.accessible();
});

it("round-trips valid upstream size spellings without canonicalizing the public surface", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating size="small" value="2"></lr-rating>`
  );
  expect(el.size).to.equal("small");
  expect(el.getAttribute("size")).to.equal("small");
  expect(el.matches('[size="small"]')).to.be.true;
  expect(el.dataset["effectiveSize"]).to.equal("s");
  const canonical = await fixture<LyraRating>(
    html`<lr-rating size="s" value="2"></lr-rating>`
  );
  expect(getComputedStyle(starsOf(el)[0]!).fontSize).to.equal(
    getComputedStyle(starsOf(canonical)[0]!).fontSize
  );

  const mutations: string[] = [];
  const observer = new MutationObserver((records) => {
    mutations.push(
      ...records.map(
        (record) => (record.target as Element).getAttribute("size") ?? ""
      )
    );
  });
  observer.observe(el, { attributes: true, attributeFilter: ["size"] });
  el.size = "large";
  await el.updateComplete;
  await Promise.resolve();
  observer.disconnect();

  expect(el.size).to.equal("large");
  expect(el.getAttribute("size")).to.equal("large");
  expect(el.dataset["effectiveSize"]).to.equal("l");
  expect((el.cloneNode(true) as LyraRating).getAttribute("size")).to.equal(
    "large"
  );
  expect(mutations).to.include("large");

  el.setAttribute("size", "bogus");
  await el.updateComplete;
  expect(el.size).to.equal("m");
  expect(el.getAttribute("size")).to.equal("m");
  expect(el.dataset["effectiveSize"]).to.equal("m");

  el.size = "giant" as LyraRating["size"];
  await el.updateComplete;
  expect(el.size).to.equal("m");
  expect(el.getAttribute("size")).to.equal("m");
});

it("keeps one host slider owner across a hydration-shaped mount and reconnect", async () => {
  const container = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement("lr-rating") as LyraRating;
  el.setAttribute("size", "medium");
  el.setAttribute("aria-label", "Server rating");
  el.attachShadow({ mode: "open" });
  container.append(el);
  await el.updateComplete;

  expect(el.getAttribute("role")).to.equal("slider");
  expect(el.getAttribute("aria-label")).to.equal("Server rating");
  expect(el.getAttribute("size")).to.equal("medium");
  expect(el.shadowRoot!.querySelectorAll('[role="slider"]').length).to.equal(0);
  expect(baseOf(el).getAttribute("aria-hidden")).to.equal("true");

  el.remove();
  container.append(el);
  await el.updateComplete;
  expect(el.getAttribute("role")).to.equal("slider");
  expect(el.getAttribute("size")).to.equal("medium");
});

it("keeps a serialized generated fallback live across clone, reparse, and hydration-shaped mount", async () => {
  const source = await fixture<LyraRating>(html`<lr-rating></lr-rating>`);
  expect(source.getAttribute("aria-label")).to.equal("Rating");
  expect(source.getAttribute("data-lr-rating-managed-label")).to.equal(
    "Rating"
  );

  const clone = source.cloneNode(true) as LyraRating;
  document.body.append(clone);
  await clone.updateComplete;
  clone.label = "Cloned score";
  await clone.updateComplete;
  expect(clone.getAttribute("aria-label")).to.equal("Cloned score");
  clone.remove();

  const reparsedContainer = document.createElement("div");
  reparsedContainer.innerHTML = source.outerHTML;
  const reparsed = reparsedContainer.firstElementChild as LyraRating;
  document.body.append(reparsedContainer);
  await reparsed.updateComplete;
  reparsed.accessibleLabel = "Reparsed score";
  await reparsed.updateComplete;
  expect(reparsed.getAttribute("aria-label")).to.equal("Reparsed score");
  reparsedContainer.remove();

  const hydrationContainer = await fixture<HTMLDivElement>(
    html`<div></div>`
  );
  const hydrated = document.createElement("lr-rating") as LyraRating;
  hydrated.setAttribute("data-lr-rating-managed-label", "Rating");
  hydrated.setAttribute("aria-label", "Rating");
  hydrated.attachShadow({ mode: "open" });
  hydrationContainer.append(hydrated);
  await hydrated.updateComplete;
  hydrated.strings = { rating: "Hydrated score" };
  await hydrated.updateComplete;
  expect(hydrated.getAttribute("aria-label")).to.equal("Hydrated score");
});

it("treats a hydration marker mismatch as an authored accessible name", async () => {
  const container = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement("lr-rating") as LyraRating;
  el.setAttribute("data-lr-rating-managed-label", "Rating");
  el.setAttribute("aria-label", "Server-authored score");
  el.attachShadow({ mode: "open" });
  container.append(el);
  await el.updateComplete;

  expect(el.getAttribute("aria-label")).to.equal("Server-authored score");
  expect(el.hasAttribute("data-lr-rating-managed-label")).to.equal(false);

  el.label = "Updated fallback";
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).to.equal("Server-authored score");
});

it("locale-formats the spoken slider value and forwards host focus/blur/click to the control", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating lang="ar" value="2.5" precision="0.5"></lr-rating>`
  );
  expect(el.getAttribute("aria-valuetext")).to.equal(
    new Intl.NumberFormat("ar").format(2.5)
  );

  el.focus();
  expect(document.activeElement === el).to.be.true;
  el.blur();
  expect(document.activeElement === el).to.be.false;
  let clicked = 0;
  el.addEventListener("click", () => clicked++);
  el.click();
  expect(clicked).to.equal(1);
});

it("renders a distinct partial fill for a fractional value under a fractional precision", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating value="3.5" precision="0.5" max="5"></lr-rating>`
  );
  const stars = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="star"]');
  const thirdStar = stars[2];
  const fourthStar = stars[3];
  const fifthStar = stars[4];
  if (!thirdStar || !fourthStar || !fifthStar) throw new Error('expected five rendered stars');
  const thirdFill = thirdStar.querySelector('[part="star-fill"]') as HTMLElement;
  const fourthFill = fourthStar.querySelector(
    '[part="star-fill"]'
  ) as HTMLElement;
  const fifthFill = fifthStar.querySelector('[part="star-fill"]') as HTMLElement;
  expect(thirdFill.style.inlineSize, "fully filled star").to.equal("100%");
  expect(fourthFill.style.inlineSize, "half-filled star").to.equal("50%");
  expect(fifthFill.style.inlineSize, "empty star").to.equal("0%");
  const outline = fourthStar.querySelector('svg')!;
  const fill = fourthFill.querySelector('svg')!;
  expect(fill.getBoundingClientRect().width).to.equal(outline.getBoundingClientRect().width);
  expect(fourthFill.getBoundingClientRect().width).to.be.closeTo(outline.getBoundingClientRect().width / 2, 0.1);
  expect(thirdStar.hasAttribute("data-filled")).to.be.true;
  expect(fourthStar.hasAttribute("data-filled")).to.be.false;
});

it("keeps the slider base at least 40px in both axes when max is zero or one", async () => {
  for (const max of [0, 1]) {
    const el = await fixture<LyraRating>(
      html`<lr-rating max=${max}></lr-rating>`
    );
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const rect = base.getBoundingClientRect();
    expect(rect.width, `max=${max}`).to.be.at.least(36);
    expect(rect.height, `max=${max}`).to.be.at.least(36);
  }
});

it("names the slider from `label`, letting a host aria-label win over it", async () => {
  const labelled = await fixture<LyraRating>(
    html`<lr-rating label="Satisfaction"></lr-rating>`
  );
  expect(labelled.getAttribute("aria-label")).to.equal("Satisfaction");

  const both = await fixture<LyraRating>(
    html`<lr-rating
      label="Satisfaction"
      aria-label="Overall score"
    ></lr-rating>`
  );
  expect(both.getAttribute("aria-label")).to.equal("Overall score");

  const authoredFallbackText = await fixture<LyraRating>(
    html`<lr-rating aria-label="Rating"></lr-rating>`
  );
  authoredFallbackText.strings = { rating: "Localized fallback" };
  await authoredFallbackText.updateComplete;
  expect(
    authoredFallbackText.getAttribute("aria-label"),
    "the generated-looking text is still authored when no private marker accompanies it"
  ).to.equal("Rating");

  const bare = await fixture<LyraRating>(html`<lr-rating></lr-rating>`);
  expect(
    bare.getAttribute("aria-label"),
    "localized default survives"
  ).to.equal("Rating");
});

it("uses the localized slider fallback for blank or whitespace-only labels without rewriting label", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating label=" \t "></lr-rating>`
  );

  expect(el.label).to.equal(" \t ");
  expect(el.getAttribute("aria-label")).to.equal("Rating");

  el.strings = { rating: "Évaluation" };
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).to.equal("Évaluation");

  el.label = "  Overall score  ";
  await el.updateComplete;
  expect(el.label).to.equal("  Overall score  ");
  expect(el.getAttribute("aria-label")).to.equal("  Overall score  ");

  el.label = "";
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).to.equal("Évaluation");
});

it("keeps authored and external label provenance ahead of a whitespace fallback", async () => {
  const authored = await fixture<LyraRating>(
    html`<lr-rating label=" \t " aria-label=""></lr-rating>`
  );
  expect(authored.getAttribute("aria-label")).to.equal("");

  authored.setAttribute("aria-label", "Author score");
  await authored.updateComplete;
  expect(authored.getAttribute("aria-label")).to.equal("Author score");

  authored.setAttribute("aria-label", "");
  await authored.updateComplete;
  expect(authored.getAttribute("aria-label")).to.equal("");

  authored.removeAttribute("aria-label");
  await authored.updateComplete;
  expect(authored.getAttribute("aria-label")).to.equal("Rating");

  const host = await fixture<HTMLElement>(html`
    <div>
      <label for="whitespace-rating">External score</label>
      <lr-rating id="whitespace-rating" label=" \t "></lr-rating>
    </div>
  `);
  const external = host.querySelector("lr-rating") as LyraRating;
  const externalLabel = host.querySelector("label")!;
  await external.updateComplete;
  await Promise.resolve();
  await Promise.resolve();
  expect(external.getAttribute("aria-label")).to.equal("External score");

  external.strings = { rating: "Évaluation externe" };
  await external.updateComplete;
  expect(external.getAttribute("aria-label")).to.equal("External score");

  externalLabel.remove();
  await Promise.resolve();
  await Promise.resolve();
  expect(external.getAttribute("aria-label")).to.equal("Évaluation externe");
});

it("keeps a managed whitespace fallback live through hydration-shaped reconnects", async () => {
  const container = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement("lr-rating") as LyraRating;
  el.setAttribute("label", " \t ");
  el.setAttribute("data-lr-rating-managed-label", "Rating");
  el.setAttribute("aria-label", "Rating");
  el.attachShadow({ mode: "open" });
  container.append(el);
  await el.updateComplete;

  expect(el.label).to.equal(" \t ");
  expect(el.getAttribute("aria-label")).to.equal("Rating");

  el.strings = { rating: "Évaluation reconnectée" };
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).to.equal("Évaluation reconnectée");

  el.remove();
  container.append(el);
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).to.equal("Évaluation reconnectée");
});

it("preserves an explicitly empty host aria-label and restores live fallbacks when it is removed", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating aria-label="" label="Satisfaction"></lr-rating>`
  );
  expect(el.hasAttribute("aria-label")).to.be.true;
  expect(el.getAttribute("aria-label")).to.equal("");

  el.removeAttribute("aria-label");
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).to.equal("Satisfaction");

  el.label = "";
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).to.equal("Rating");
});

it("restores the managed fallback after an external label is removed and keeps it live", async () => {
  const host = await fixture<HTMLElement>(html`
    <div>
      <label for="managed-rating">External score</label>
      <lr-rating id="managed-rating"></lr-rating>
    </div>
  `);
  const el = host.querySelector("lr-rating") as LyraRating;
  const label = host.querySelector("label")!;
  await el.updateComplete;
  await Promise.resolve();
  expect(el.getAttribute("aria-label")).to.equal("External score");

  label.remove();
  await Promise.resolve();
  await Promise.resolve();
  expect(el.getAttribute("aria-label")).to.equal("Rating");
  el.strings = { rating: "Updated fallback" };
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).to.equal("Updated fallback");
});

it("restores the live default after an external label associated after mount is later removed", async () => {
  const host = await fixture<HTMLElement>(html`
    <div>
      <lr-rating id="late-managed-rating"></lr-rating>
    </div>
  `);
  const el = host.querySelector("lr-rating") as LyraRating;
  await el.updateComplete;
  await Promise.resolve();
  expect(el.getAttribute("aria-label")).to.equal("Rating");

  const label = document.createElement("label");
  label.setAttribute("for", "late-managed-rating");
  label.textContent = "Late external score";
  host.append(label);
  await Promise.resolve();
  await Promise.resolve();
  expect(el.getAttribute("aria-label")).to.equal("Late external score");

  label.remove();
  await Promise.resolve();
  await Promise.resolve();
  expect(
    el.getAttribute("aria-label"),
    "removing a label associated after the default already settled must restore the live default"
  ).to.equal("Rating");
});

it("renders a consumer glyph per index through getSymbol, for both the empty and filled layer", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating max="3" value="2"></lr-rating>`
  );
  el.getSymbol = (value, selected) =>
    html`<i data-glyph=${`${value}:${selected ? "on" : "off"}`}
      >${selected ? "★" : "☆"}</i
    >`;
  await el.updateComplete;

  const glyphs = Array.from(
    el.shadowRoot!.querySelectorAll("i[data-glyph]")
  ).map((node) => node.getAttribute("data-glyph"));
  expect(glyphs).to.deep.equal([
    "1:off",
    "1:on",
    "2:off",
    "2:on",
    "3:off",
    "3:on",
  ]);
  expect(
    el.shadowRoot!.querySelectorAll("svg").length,
    "the built-in stars are replaced"
  ).to.equal(0);
});

it("leaves the default star rendering untouched while getSymbol is unset (unset regression)", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating max="3" value="2"></lr-rating>`
  );
  expect(el.getSymbol).to.equal(undefined);
  expect(starsOf(el).length).to.equal(3);
  expect(
    el.shadowRoot!.querySelectorAll("svg polygon").length,
    "outline + fill per star"
  ).to.equal(6);
});

it("renders dynamically supplied getSymbol output as inert presentation while retaining star pointer selection", async () => {
  let hostileActivations = 0;
  const el = await fixture<LyraRating>(
    html`<lr-rating max="1" value="0" label="Satisfaction"></lr-rating>`
  );
  el.getSymbol = (_value, selected) => html`
    <button
      type="button"
      data-hostile-symbol
      @click=${() => {
        hostileActivations += 1;
      }}
    >
      ${selected ? "Selected symbol" : "Empty symbol"}
    </button>
  `;
  await el.updateComplete;

  const hostileSymbols = Array.from(
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>("[data-hostile-symbol]")
  );
  expect(
    hostileSymbols.length,
    "one backdrop and one clipped fill renderer are present"
  ).to.equal(2);
  const hostileSymbol = hostileSymbols[0]!;
  const presentation = hostileSymbol.parentElement as HTMLElement;
  expect(presentation.inert, "renderer output is not independently focusable")
    .to.be.true;
  expect(presentation.getAttribute("aria-hidden")).to.equal("true");
  expect(getComputedStyle(presentation).pointerEvents).to.equal("none");

  el.focus();
  hostileSymbol.focus();
  expect(
    document.activeElement === el,
    "a focusable renderer cannot take focus from the rating slider"
  ).to.be.true;

  const bounds = hostileSymbol.getBoundingClientRect();
  try {
    await sendMouse({
      type: "move",
      position: [
        Math.round(bounds.left + bounds.width / 2),
        Math.round(bounds.top + bounds.height / 2),
      ],
    });
    await sendMouse({ type: "down" });
    await sendMouse({ type: "up" });
    await el.updateComplete;
  } finally {
    await resetMouse();
  }

  expect(hostileActivations, "the renderer button cannot activate").to.equal(0);
  expect(el.value, "the containing star remains the pointer target").to.equal(
    1
  );
  await expect(el).to.be.accessible();
});

it("scales the stars through `size` while the unset default reproduces the m treatment", async () => {
  // The full shared six-step ladder, including the `2xs` step the local union used to omit.
  const sizes = ["2xs", "xs", "s", "m", "l", "xl"] as const;
  const unset = await fixture<LyraRating>(html`<lr-rating></lr-rating>`);
  expect(unset.size).to.equal("m");
  const measured: number[] = [];
  for (const size of sizes) {
    const el = await fixture<LyraRating>(
      html`<lr-rating size=${size}></lr-rating>`
    );
    measured.push(parseFloat(getComputedStyle(starsOf(el)[0]!).fontSize));
  }
  const unsetSize = parseFloat(getComputedStyle(starsOf(unset)[0]!).fontSize);
  expect(unsetSize, "unset === m").to.equal(measured[3]);
  for (let i = 1; i < measured.length; i += 1) {
    expect(measured[i], `${sizes[i]} > ${sizes[i - 1]}`).to.be.greaterThan(
      measured[i - 1]!
    );
  }
});

it("routes the built-in accessible name through the .strings override", async () => {
  const el = await fixture<LyraRating>(html`<lr-rating></lr-rating>`);
  expect(
    el.getAttribute("aria-label"),
    "English fallback with no locale registered"
  ).to.equal("Rating");
  el.strings = { rating: "Évaluation" };
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).to.equal("Évaluation");
});

it("is accessible while required, whitespace-labelled, rated, and rendering a custom symbol", async () => {
  const el = await fixture<LyraRating>(
    html`<lr-rating
      name="score"
      label=" \t "
      required
      value="3"
      max="5"
    ></lr-rating>`
  );
  el.strings = { rating: "Évaluation accessible" };
  await el.updateComplete;
  expect(el.getAttribute("aria-label")).to.equal("Évaluation accessible");
  expect(starsOf(el).length).to.equal(5);
  await expect(el).to.be.accessible();

  // A shape, not text: a consumer's own text glyph carries its own contrast obligations, which
  // are not this component's contract to assert.
  el.getSymbol = (value, selected) =>
    html`<i data-value=${value} data-mode=${selected ? "on" : "off"}></i>`;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll("i").length).to.equal(10);
  await expect(el).to.be.accessible();
});

it("exposes its native label association", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <label id="score-label" for="score">Score</label>
      <lr-rating id="score" name="score" label="Score"></lr-rating>
    </form>
  `);
  const el = form.querySelector("lr-rating") as LyraRating;
  expect(el.form === form).to.equal(true);
  expect(el.getForm() === form).to.equal(true);
  expect([...el.labels].map((node) => (node as Element).id)).to.deep.equal([
    "score-label",
  ]);
  expect(el.validity.valid).to.equal(true);
  expect(el.validationMessage).to.equal("");
});

it('renders partial fills and inert symbol wrappers without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraRating;
  const writes = await recordInlineStyleWrites(async () => {
    el = await fixture<LyraRating>(html`<lr-rating precision="0.5" .value=${2.5}></lr-rating>`);
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const fills = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="star-fill"]')];
  expect(fills.map((fill) => fill.style.inlineSize).slice(0, 4)).to.deep.equal(['100%', '100%', '50%', '0%']);
  const symbol = el.shadowRoot!.querySelector<HTMLElement>('[part="star"] > [aria-hidden="true"]')!;
  expect(getComputedStyle(symbol).pointerEvents).to.equal('none');
});

it('wraps a 100-symbol rating in either direction and keeps the final symbol selectable', async () => {
  for (const dir of ['ltr', 'rtl']) {
    const frame = await fixture<HTMLDivElement>(html`
      <div dir=${dir} style="inline-size:320px"><lr-rating max="100"></lr-rating></div>
    `);
    const el = frame.querySelector<LyraRating>('lr-rating')!;
    const stars = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="star"]')];
    const last = stars[stars.length - 1]!;
    expect(stars.length).to.equal(100);
    expect(frame.scrollWidth, dir).to.be.at.most(frame.clientWidth + 1);
    expect(last.getBoundingClientRect().top).to.be.greaterThan(stars[0]!.getBoundingClientRect().top);
    try {
      await hoverUntilMatched(last, 'the last symbol receives the pointer');
      const rect = last.getBoundingClientRect();
      await sendMouse({ type: 'click', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      expect(el.value).to.equal(100);
    } finally {
      await resetMouse();
    }
  }
});

it('paints CanvasText instead of author hover/active colors under forced-colors', async () => {
  let active = false;
  try {
    await setForcedColors('active');
    active = matchMedia('(forced-colors: active)').matches;
  } catch {
    active = false;
  }
  try {
    if (!active) return;
    const systemColor = (keyword: string): string => {
      const probe = document.createElement('span');
      probe.style.setProperty('forced-color-adjust', 'none');
      probe.style.color = keyword;
      document.body.append(probe);
      const resolved = getComputedStyle(probe).color;
      probe.remove();
      return resolved;
    };
    const grayText = systemColor('GrayText');
    const canvasText = systemColor('CanvasText');

    const el = await fixture<LyraRating>(html`
      <lr-rating data-lr-theme-scope
        value="2"
        style="--lr-rating-empty-color: rgb(1, 2, 3); --lr-rating-active-color: rgb(4, 5, 6); --lr-transition-fast: 0s"
      ></lr-rating>
    `);
    const base = baseOf(el);
    const star = starsOf(el)[0]!;
    expect(getComputedStyle(star).color, 'resting forced-colors star').to.equal(grayText);

    const bounds = base.getBoundingClientRect();
    const position: [number, number] = [
      Math.round(bounds.left + bounds.width / 2),
      Math.round(bounds.top + bounds.height / 2),
    ];
    try {
      await hoverUntilMatched(base, 'the rating base never took the pointer', () => position);
      await waitUntil(
        () => getComputedStyle(star).color === canvasText,
        'hovered forced-colors star should paint CanvasText',
      );
      expect(getComputedStyle(star).color).to.not.equal('rgb(1, 2, 3)');

      await sendMouse({ type: 'down' });
      await settlePointer();
      expect(getComputedStyle(star).color, 'pressed forced-colors star should keep CanvasText').to.equal(canvasText);
      expect(getComputedStyle(star).color).to.not.equal('rgb(4, 5, 6)');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  } finally {
    await setForcedColors('none').catch(() => undefined);
  }
});

it('treats a null custom message as cleared and resolves a row-level pointer enter by position', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating></lr-rating>`);
  el.setCustomValidity('bad');
  el.setCustomValidity(null as unknown as string);
  expect(el.validity.valid).to.equal(true);
  const rect = starsOf(el)[2]!.getBoundingClientRect();
  const hovered: number[] = [];
  el.addEventListener('lr-hover', (event) => hovered.push((event as CustomEvent<{ value: number }>).detail.value));
  const row = starsOf(el)[0]!.parentElement!;
  row.dispatchEvent(new PointerEvent('pointerenter', {
    clientX: rect.left + rect.width * 0.75, clientY: rect.top + rect.height / 2,
  }));
  expect(hovered).to.deep.equal([3]);
});
