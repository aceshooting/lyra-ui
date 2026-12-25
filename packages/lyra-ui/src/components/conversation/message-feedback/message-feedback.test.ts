import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import "../../lr-message-feedback.js";
import type { LyraMessageFeedback } from "../../lr-message-feedback.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import type { LyraChip } from "../../overlays/chip/chip.class.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { reasons } from '../../../../test/message-feedback-fixtures.js';

it('defaults to rating=null, no detail configuration, detailFor="down", and not pending', async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`
  )) as LyraMessageFeedback;
  expect(el.rating).to.equal(null);
  expect(el.detail).to.be.undefined;
  expect(el.detailFor).to.equal("down");
  expect(el.pending).to.be.false;
});

it("localizes thumb accessible names with the built-in English fallback and via .strings override", async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`
  )) as LyraMessageFeedback;
  const up = el.shadowRoot!.querySelector(
    '[part="up-button"]'
  ) as HTMLButtonElement;
  const down = el.shadowRoot!.querySelector(
    '[part="down-button"]'
  ) as HTMLButtonElement;
  expect(up.getAttribute("aria-label")).to.equal("Good response");
  expect(down.getAttribute("aria-label")).to.equal("Bad response");

  el.strings = {
    feedbackPositive: "Bonne réponse",
    feedbackNegative: "Mauvaise réponse",
  };
  await el.updateComplete;
  expect(up.getAttribute("aria-label")).to.equal("Bonne réponse");
  expect(down.getAttribute("aria-label")).to.equal("Mauvaise réponse");
});

it('projects only descriptor-safe feedback reason rows without invoking hostile accessors', async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`
  )) as LyraMessageFeedback;
  let hostileReads = 0;
  const hostile = {};
  Object.defineProperty(hostile, 'id', {
    get(): never {
      hostileReads += 1;
      throw new Error('reason id getter must not run');
    },
  });
  Object.defineProperty(el, 'detail', {
    configurable: true,
    value: {
      reasons: [hostile, { id: 'usable', label: 'Usable reason' }],
    },
  });

  const reasons = (
    el as unknown as {
      readonly detailReasons: readonly { readonly id: string; readonly label: string }[];
    }
  ).detailReasons;

  expect(hostileReads).to.equal(0);
  expect(reasons).to.deep.equal([{ id: 'usable', label: 'Usable reason' }]);
  expect(Object.isFrozen(reasons)).to.be.true;
  expect(Object.isFrozen(reasons[0]!)).to.be.true;
});

it('forwards exact native comment-textarea assistance and wrapping state only while it exists', async () => {
  const el = (await fixture(html`
    <lr-message-feedback
      spellcheck="false"
      autocapitalize="sentences"
      autocorrect="off"
      wrap="hard"
      .detail=${{ commentable: true }}
    ></lr-message-feedback>
  `)) as LyraMessageFeedback;
  const down = el.shadowRoot!.querySelector(
    '[part="down-button"]'
  ) as HTMLButtonElement;
  down.click();
  await el.updateComplete;
  const textarea = el.shadowRoot!.querySelector(
    '[part="comment"]'
  ) as HTMLTextAreaElement;

  expect(el.spellcheck).to.be.false;
  expect(el.autocapitalize).to.equal('sentences');
  expect(el.autocorrect).to.be.false;
  expect(el.wrap).to.equal('hard');
  expect(textarea.spellcheck).to.be.false;
  expect(textarea.getAttribute('autocapitalize')).to.equal('sentences');
  expect(textarea.getAttribute('autocorrect')).to.equal('off');
  expect(textarea.wrap).to.equal('hard');

  el.spellcheck = true;
  el.autocapitalize = '';
  el.autocorrect = 'false';
  el.wrap = 'off';
  await el.updateComplete;
  expect(textarea.spellcheck).to.be.true;
  expect(textarea.hasAttribute('autocapitalize')).to.be.false;
  expect(textarea.getAttribute('autocorrect')).to.equal('off');
  expect(textarea.wrap).to.equal('off');

  el.removeAttribute('spellcheck');
  el.removeAttribute('autocapitalize');
  el.removeAttribute('autocorrect');
  el.removeAttribute('wrap');
  await el.updateComplete;
  expect(el.spellcheck).to.be.true;
  expect(el.autocapitalize).to.equal('');
  expect(el.autocorrect).to.be.true;
  expect(el.wrap).to.equal('soft');
  expect(textarea.spellcheck).to.be.true;
  expect(textarea.hasAttribute('autocapitalize')).to.be.false;
  expect(textarea.hasAttribute('autocorrect')).to.be.false;
  expect(textarea.wrap).to.equal('soft');

  el.detail = { reasons };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="comment"]') === null).to.be.true;
});

it("respects a host-set disabled rating as a read-only display", async () => {
  const el = (await fixture(
    html`<lr-message-feedback rating="up" disabled></lr-message-feedback>`
  )) as LyraMessageFeedback;
  const up = el.shadowRoot!.querySelector(
    '[part="up-button"]'
  ) as HTMLButtonElement;
  expect(up.disabled).to.be.true;
  let fired = false;
  el.addEventListener("lr-feedback-change", () => (fired = true));
  up.click();
  expect(fired).to.be.false;
});

it("disables the comment textarea and submit button (not just the thumbs) once disabled is set while the panel is already open", async () => {
  const el = (await fixture(
    html`<lr-message-feedback
      .detail=${{ commentable: true }}
    ></lr-message-feedback>`
  )) as LyraMessageFeedback;
  const down = el.shadowRoot!.querySelector(
    '[part="down-button"]'
  ) as HTMLButtonElement;
  down.click(); // detailFor defaults to 'down' -- opens the panel
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
  ).to.be.true;

  // Host locks the whole control down mid-interaction, panel still open.
  el.disabled = true;
  await el.updateComplete;

  const textarea = el.shadowRoot!.querySelector(
    '[part="comment"]'
  ) as HTMLTextAreaElement;
  const submit = el.shadowRoot!.querySelector(
    '[part="submit-button"]'
  ) as HTMLButtonElement;
  expect(textarea.disabled).to.be.true;
  expect(submit.disabled).to.be.true;
});

it("keeps the collapsed detail panel out of focus and the accessibility tree with no visible chrome", async () => {
  const el = (await fixture(
    html`<lr-message-feedback
      .detail=${{ reasons, commentable: true }}
    ></lr-message-feedback>`
  )) as LyraMessageFeedback;
  const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
  expect(panel.inert).to.be.true;
  expect(panel.getAttribute("aria-hidden")).to.equal("true");
  expect(panel.getBoundingClientRect().height).to.equal(0);
  expect(getComputedStyle(panel).borderTopWidth).to.equal("0px");
});

it("contains a long unbroken localized submit label inside a 319px panel", async () => {
  const el = (await fixture(html`
    <lr-message-feedback
      style="inline-size:319px;--lr-transition-base:0ms;"
      .detail=${{ commentable: true }}
      .strings=${{ feedbackSubmit: "Persist".repeat(600) }}
    ></lr-message-feedback>
  `)) as LyraMessageFeedback;
  (
    el.shadowRoot!.querySelector('[part="down-button"]') as HTMLButtonElement
  ).click();
  await el.updateComplete;

  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
  const submit = el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part="submit-button"]'
  )!;
  const panelRect = panel.getBoundingClientRect();
  const submitRect = submit.getBoundingClientRect();
  expect(submitRect.left).to.be.at.least(panelRect.left);
  expect(submitRect.right).to.be.at.most(panelRect.right);
  expect(submitRect.width).to.be.at.most(panelRect.width);
});

it("host click activates the current thumb and is inert while disabled", async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`
  )) as LyraMessageFeedback;
  el.click();
  await el.updateComplete;
  expect(el.rating).to.equal("up");

  el.rating = "down";
  await el.updateComplete;
  el.click();
  await el.updateComplete;
  expect(el.rating).to.equal(null);

  el.disabled = true;
  await el.updateComplete;
  el.click();
  expect(el.rating).to.equal(null);
});

it("disables reason chips and ignores their events while the whole control is disabled", async () => {
  const el = (await fixture(
    html`<lr-message-feedback
      rating="down"
      .detail=${{ reasons }}
      disabled
    ></lr-message-feedback>`
  )) as LyraMessageFeedback;
  const chip = el.shadowRoot!.querySelector("lr-chip") as LyraChip;
  expect(chip.disabled).to.be.true;
  expect(
    chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!
      .disabled
  ).to.be.true;
  chip.dispatchEvent(
    new CustomEvent("lr-chip-toggle-request", { bubbles: true, composed: true })
  );
  await el.updateComplete;
  expect(chip.selected).to.be.false;
});

it("stops the internal lr-chip-toggle-request from leaking past the host", async () => {
  const el = (await fixture(
    html`<lr-message-feedback .detail=${{ reasons }}></lr-message-feedback>`
  )) as LyraMessageFeedback;
  const down = el.shadowRoot!.querySelector(
    '[part="down-button"]'
  ) as HTMLButtonElement;
  down.click();
  await el.updateComplete;

  const leaked: string[] = [];
  el.addEventListener("lr-chip-toggle-request", () => leaked.push("lr-chip-toggle-request"));
  const chip = el.shadowRoot!.querySelector(
    '[part="reasons"] lr-chip'
  ) as LyraChip;
  const toggle = chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!;
  toggle.click();
  await el.updateComplete;
  await chip.updateComplete;
  expect(leaked).to.deep.equal([]);
  expect(chip.selected, "a real activation still toggles the reason exactly once").to.be.true;
});

it("lets a consumer comment-part hover override win in rendered computed style", async () => {
  const wrapper = (await fixture(html`
    <div class="comment-hover-case">
      <style>
        .comment-hover-case lr-message-feedback::part(comment):hover {
          background-color: rgb(1, 2, 3);
        }
      </style>
      <lr-message-feedback data-lr-theme-scope
        style="--lr-transition-fast: 0s"
        .detail=${{ commentable: true }}
      ></lr-message-feedback>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector(
    "lr-message-feedback"
  ) as LyraMessageFeedback;
  (
    el.shadowRoot!.querySelector('[part="down-button"]') as HTMLButtonElement
  ).click();
  await el.updateComplete;
  const comment = el.shadowRoot!.querySelector(
    '[part="comment"]'
  ) as HTMLTextAreaElement;

  try {
    await hoverCentre(el, comment);
    await waitUntil(
      () => getComputedStyle(comment).backgroundColor === "rgb(1, 2, 3)"
    );
    expect(getComputedStyle(comment).backgroundColor).to.equal("rgb(1, 2, 3)");
  } finally {
    await resetMouse();
  }
});

describe("thumb-button hover specificity", () => {
  it("lets a consumer thumb-part hover override win in rendered computed style", async () => {
    const wrapper = (await fixture(html`
      <div class="thumb-hover-case">
        <style>
          .thumb-hover-case lr-message-feedback::part(up-button):hover {
            background-color: rgb(4, 5, 6);
          }
        </style>
        <lr-message-feedback data-lr-theme-scope
          style="--lr-transition-fast: 0s"
        ></lr-message-feedback>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector(
      "lr-message-feedback"
    ) as LyraMessageFeedback;
    const up = el.shadowRoot!.querySelector(
      '[part="up-button"]'
    ) as HTMLButtonElement;

    try {
      await hoverCentre(el, up);
      await waitUntil(
        () => getComputedStyle(up).backgroundColor === "rgb(4, 5, 6)"
      );
      expect(getComputedStyle(up).backgroundColor).to.equal("rgb(4, 5, 6)");
    } finally {
      await resetMouse();
    }
  });
});

it("never conveys rating by color alone -- aria-pressed is present for both thumbs regardless of state", async () => {
  const el = (await fixture(
    html`<lr-message-feedback rating="up"></lr-message-feedback>`
  )) as LyraMessageFeedback;
  const up = el.shadowRoot!.querySelector('[part="up-button"]')!;
  const down = el.shadowRoot!.querySelector('[part="down-button"]')!;
  expect(up.getAttribute("aria-pressed")).to.equal("true");
  expect(down.getAttribute("aria-pressed")).to.equal("false");
});

it("focus() delegates to the thumb matching the current rating", async () => {
  const el = (await fixture(
    html`<lr-message-feedback rating="down"></lr-message-feedback>`
  )) as LyraMessageFeedback;
  el.focus();
  expect(
    el.shadowRoot!.activeElement ===
      el.shadowRoot!.querySelector('[part="down-button"]')
  ).to.equal(true);
});

it("gives the up/down thumb buttons the shared minimum hit area", async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`
  )) as LyraMessageFeedback;
  const up = el.shadowRoot!.querySelector('[part="up-button"]') as HTMLElement;
  const down = el.shadowRoot!.querySelector(
    '[part="down-button"]'
  ) as HTMLElement;

  expect(getComputedStyle(up).minInlineSize).to.equal("36px");
  expect(getComputedStyle(up).minBlockSize).to.equal("36px");
  expect(getComputedStyle(down).minInlineSize).to.equal("36px");
  expect(getComputedStyle(down).minBlockSize).to.equal("36px");
});

it('inherits a 20px host font for both thumbs and their one-em glyphs', async () => {
  const el = (await fixture(
    html`<lr-message-feedback style="font-size: 20px"></lr-message-feedback>`,
  )) as LyraMessageFeedback;
  const buttons = [
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="up-button"]')!,
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!,
  ];

  for (const button of buttons) {
    expect(getComputedStyle(button).fontSize).to.equal('20px');
    expect(getComputedStyle(button.querySelector('svg')!).width).to.equal('20px');
    const rect = button.getBoundingClientRect();
    expect(rect.width).to.be.at.least(36);
    expect(rect.height).to.be.at.least(36);
  }
});

/** Resolve a declaration value (var()s, color-mix() and all) for `property` inside the component's
 *  shadow scope, returning the browser's computed value for `readProperty`. Rendering it rather than
 *  reading the stylesheet is the point: a broken var() chain or an unregistered token computes to
 *  something else entirely, and only the browser can tell us which. */
function resolveInShadow(
  el: HTMLElement,
  property: string,
  value: string,
  readProperty = property,
  scope?: Element
): string {
  const probe = document.createElement("span");
  // A state rule paints from the part's private custom properties, so carry the part's values over.
  if (scope) {
    const computedScope = getComputedStyle(scope);
    for (const name of value.match(/--_lr-[\w-]+/g) ?? []) {
      probe.style.setProperty(name, computedScope.getPropertyValue(name));
    }
  }
  probe.style.setProperty(property, value);
  el.shadowRoot!.appendChild(probe);
  const computed = getComputedStyle(probe).getPropertyValue(readProperty);
  probe.remove();
  return computed;
}

it("escalates the submit button from resting to hover to pressed with the shared colour-mix tokens", async () => {
  const el = (await fixture(
    html`<lr-message-feedback
      .detail=${{ reasons, commentable: true }}
    ></lr-message-feedback>`
  )) as LyraMessageFeedback;
  await el.updateComplete;
  // A rating chosen by the user opens the detail panel that holds the submit button.
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelectorAll('[part="submit-button"]').length
  ).to.equal(1);

  const resting = resolveInShadow(
    el,
    "background",
    "var(--lr-color-brand)",
    "background-color"
  );
  const submit = el.shadowRoot!.querySelector<HTMLElement>('[part="submit-button"]')!;
  // Read settled fills only, and through the same probe as the expected mixes so both serialize alike.
  submit.style.transition = "none";
  // The panel opens through block-size, padding and border transitions that carry the button about
  // 30px down. A pointer landed mid-transition (a loaded runner samples layout late) is left above the
  // settled button, which then reads its resting fill. Hover only the settled layout.
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
  await Promise.all(
    panel.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => undefined))
  );
  const fill = (): string =>
    resolveInShadow(el, "background", getComputedStyle(submit).backgroundColor, "background-color");
  const mix = (step: string): string =>
    resolveInShadow(
      el,
      "background",
      `color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-${step}))`,
      "background-color"
    );
  const hovered = mix("hover");
  const pressed = mix("active");
  // Each step actually moves. An :active fill identical to the :hover one is the same "no pressed
  // state" defect wearing a costume.
  expect(hovered).to.not.equal(resting);
  expect(pressed).to.not.equal(hovered);
  expect(fill()).to.equal(resting);

  try {
    // Real pointer states, read off the rendered button: hover is the shared 12% mix of the brand
    // fill and pressed the 22% one, so a stronger press, and both retintable at once.
    await hoverUntilMatched(submit, "the pointer never hovered the submit button");
    await waitUntil(() => fill() === hovered, "the hovered submit fill never rendered").catch(() => expect(fill(), "hovered fill").to.equal(hovered));
    // No filter in either state: brightness() applies to the subtree, so it would dim the label
    // along with the fill, and does nothing at all to a pure white or pure black brand colour.
    expect(getComputedStyle(submit).filter).to.equal("none");
    await sendMouse({ type: "down" });
    await waitUntil(() => fill() === pressed, "the pressed submit fill never rendered").catch(() => expect(fill(), "pressed fill").to.equal(pressed));
    expect(getComputedStyle(submit).filter).to.equal("none");
  } finally {
    await resetMouse();
  }
});

it("is accessible in every configuration", async () => {
  const plain = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`
  )) as LyraMessageFeedback;
  await expect(plain).to.be.accessible();

  const withPanel = (await fixture(
    html`<lr-message-feedback
      rating="down"
      .detail=${{ reasons, commentable: true }}
    ></lr-message-feedback>`
  )) as LyraMessageFeedback;
  await expect(withPanel).to.be.accessible();
});

it("is accessible with the detail panel genuinely open, not just present with unopened content", async () => {
  const el = (await fixture(
    html`<lr-message-feedback
      .detail=${{ reasons, commentable: true }}
    ></lr-message-feedback>`
  )) as LyraMessageFeedback;
  (
    el.shadowRoot!.querySelector('[part="down-button"]') as HTMLButtonElement
  ).click();
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
  ).to.be.true;
  await expect(el).to.be.accessible();
});

// `::part(up-button)[aria-pressed='true']` is invalid CSS -- Shadow Parts forbids an attribute
// selector after `::part()` -- so before these hatches the only way to retint a pressed thumb was
// to override the shared `--lr-color-success`/`--lr-color-danger`, which repainted every other
// surface reading them. The hatches are deliberately not declared on `:host`, so a value set on an
// ancestor reaches them; the override tests below set the property on a wrapper, not the element.
describe("pressed-state cssprops", () => {
  it("lets an ancestor retint the pressed thumbs-up without touching --lr-color-success", async () => {
    const host = (await fixture(html`
      <div
        style="--lr-message-feedback-up-active-color: rgb(1, 2, 3);
               --lr-message-feedback-up-active-bg: rgb(4, 5, 6);
               --lr-message-feedback-up-active-border-color: rgb(7, 8, 9);"
      >
        <lr-message-feedback rating="up"></lr-message-feedback>
      </div>
    `)) as HTMLElement;
    const el = host.querySelector("lr-message-feedback") as LyraMessageFeedback;
    await el.updateComplete;
    const up = el.shadowRoot!.querySelector(
      '[part="up-button"]'
    ) as HTMLElement;
    expect(up.getAttribute("aria-pressed")).to.equal("true");
    expect(getComputedStyle(up).color).to.equal("rgb(1, 2, 3)");
    expect(getComputedStyle(up).backgroundColor).to.equal("rgb(4, 5, 6)");
    expect(getComputedStyle(up).borderTopColor).to.equal("rgb(7, 8, 9)");
  });

  it("lets an ancestor retint the pressed thumbs-down independently", async () => {
    const host = (await fixture(html`
      <div style="--lr-message-feedback-down-active-bg: rgb(10, 11, 12);">
        <lr-message-feedback rating="down"></lr-message-feedback>
      </div>
    `)) as HTMLElement;
    const el = host.querySelector("lr-message-feedback") as LyraMessageFeedback;
    await el.updateComplete;
    const down = el.shadowRoot!.querySelector(
      '[part="down-button"]'
    ) as HTMLElement;
    expect(getComputedStyle(down).backgroundColor).to.equal("rgb(10, 11, 12)");
  });

  it("renders byte-identically to the shared tokens when the hatches are unset", async () => {
    const el = (await fixture(
      html`<lr-message-feedback rating="up"></lr-message-feedback>`
    )) as LyraMessageFeedback;
    await el.updateComplete;
    const up = el.shadowRoot!.querySelector(
      '[part="up-button"]'
    ) as HTMLElement;
    // Resolve the tokens inside the shadow root -- they are declared on :host, so a light-DOM
    // probe would see none of them.
    const probe = document.createElement("span");
    probe.style.cssText =
      "color: var(--lr-color-success); background: var(--lr-color-success-quiet);";
    el.shadowRoot!.appendChild(probe);
    const expected = getComputedStyle(probe);
    expect(getComputedStyle(up).color).to.equal(expected.color);
    expect(getComputedStyle(up).backgroundColor).to.equal(
      expected.backgroundColor
    );
    probe.remove();
  });
});

it("renders the comment field's placeholder in the live quiet-text token color", async () => {
  const el = (await fixture(html`
    <lr-message-feedback
      .detail=${{ commentable: true }}
      style="--lr-color-text-quiet: rgb(12, 34, 56)"
    ></lr-message-feedback>
  `)) as LyraMessageFeedback;
  await el.updateComplete;
  const textarea = el.shadowRoot!.querySelector(
    '[part="comment"]'
  ) as HTMLTextAreaElement;

  expect(getComputedStyle(textarea, "::placeholder").color).to.equal(
    "rgb(12, 34, 56)"
  );
});

it("blur() releases whichever vote button held focus", async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`
  )) as LyraMessageFeedback;
  await el.updateComplete;
  el.focus();
  expect(el.shadowRoot!.activeElement != null).to.equal(true);
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);

  el.rating = "down";
  await el.updateComplete;
  el.focus();
  expect(
    el.shadowRoot!.activeElement != null,
    "focus follows the current vote"
  ).to.equal(true);
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it("dims the panel submit button and comment field while pending, and stops both reacting to hover", async () => {
  const el = (await fixture(
    html`<lr-message-feedback
      .detail=${{ reasons, commentable: true }}
    ></lr-message-feedback>`
  )) as LyraMessageFeedback;
  const down = el.shadowRoot!.querySelector(
    '[part="down-button"]'
  ) as HTMLButtonElement;
  down.click();
  await el.updateComplete;
  // A host that holds `lr-feedback-submit-request` open while it persists asynchronously leaves the panel visible
  // and interactive-looking for as long as the write takes -- that is the state under test.
  el.pending = true;
  await el.updateComplete;

  const submit = el.shadowRoot!.querySelector(
    '[part="submit-button"]'
  ) as HTMLButtonElement;
  const comment = el.shadowRoot!.querySelector(
    '[part="comment"]'
  ) as HTMLTextAreaElement;
  expect(
    submit.disabled,
    "the submit button is disabled while pending"
  ).to.equal(true);
  expect(
    comment.disabled,
    "the comment field is disabled while pending"
  ).to.equal(true);

  // The thumb buttons are disabled by the same state and already carry the shared treatment, so
  // they are the reference value: whatever --lr-opacity-disabled resolves to in this theme.
  const dimmed = getComputedStyle(down).opacity;
  expect(dimmed).to.not.equal("1");
  expect(
    getComputedStyle(submit).opacity,
    "submit button is dimmed like the thumbs"
  ).to.equal(dimmed);
  expect(
    getComputedStyle(comment).opacity,
    "comment field is dimmed like the thumbs"
  ).to.equal(dimmed);
  expect(getComputedStyle(submit).cursor).to.equal("not-allowed");
  expect(getComputedStyle(comment).cursor).to.equal("not-allowed");
});

/** Parks a real pointer over `target`'s centre, first waiting for it to actually be the element
 *  hit-tested there -- the detail panel opens through a 0fr/1fr grid transition behind
 *  `overflow: hidden`, so its controls have a non-zero box for several frames before they are
 *  reachable by a pointer. */
async function hoverCentre(
  host: HTMLElement,
  target: HTMLElement
): Promise<void> {
  const centre = (): [number, number] => {
    const box = target.getBoundingClientRect();
    return [
      Math.round(box.left + box.width / 2),
      Math.round(box.top + box.height / 2),
    ];
  };
  await waitUntil(() => {
    const box = target.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return false;
    const hit = host.shadowRoot!.elementFromPoint(...centre());
    return hit === target || (hit != null && target.contains(hit));
  }, "the target became hit-testable");
  await hoverUntilMatched(target, "the target never registered :hover");
}

it("stops the submit button reacting to a real hover the moment it becomes disabled", async function () {
  // The hover wait below can run up to 15000ms under a loaded CI runner; mocha's own suite-wide
  // 6000ms default (see web-test-runner.config.js) would otherwise cut the test off first.
  this.timeout(20000);
  const el = (await fixture(
    html`<lr-message-feedback
      .detail=${{ reasons, commentable: true }}
    ></lr-message-feedback>`
  )) as LyraMessageFeedback;
  const down = el.shadowRoot!.querySelector(
    '[part="down-button"]'
  ) as HTMLButtonElement;
  down.click();
  await el.updateComplete;

  const submit = el.shadowRoot!.querySelector(
    '[part="submit-button"]'
  ) as HTMLButtonElement;
  // The fill transitions between states; without this the reads below could sample an in-flight
  // interpolation rather than the fill each state resolves to.
  submit.style.setProperty('transition', 'none');
  const resting = getComputedStyle(submit).backgroundColor;

  try {
    await hoverCentre(el, submit);
    // Polled, not asserted once: the synthesized mouse move's underlying CDP command completing
    // (what sendMouse()'s returned promise actually waits on) does not guarantee the browser has
    // gone on to process the resulting native pointer event and recompute :hover-driven styles,
    // especially under a loaded CI runner -- the same class of flake already hardened for
    // av-player.test.ts's, image-viewer.test.ts's, and media-card.test.ts's equivalent waits.
    await waitUntil(
      () => getComputedStyle(submit).backgroundColor !== resting,
      "the pointer really is over the enabled submit button",
      { timeout: 15000 }
    );

    // The pointer never moves; only `pending` flips. :hover keeps matching a disabled control, so
    // the rule's own :not(:disabled) gate is the only thing that can take the hover fill back off.
    el.pending = true;
    await el.updateComplete;
    expect(getComputedStyle(submit).backgroundColor).to.equal(resting);
  } finally {
    await resetMouse();
  }
});

it('ignores Escape while an input method is composing or a modifier is held', async () => {
  const el = (await fixture(
    html`<lr-message-feedback .detail=${{ reasons, commentable: true }}></lr-message-feedback>`
  )) as LyraMessageFeedback;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
  expect(panel.hasAttribute('data-open')).to.equal(true);
  for (const init of [{ isComposing: true }, { ctrlKey: true }]) {
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, ...init }));
    await el.updateComplete;
    expect(panel.hasAttribute('data-open')).to.equal(true);
  }
  panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
  await el.updateComplete;
  expect(panel.hasAttribute('data-open')).to.equal(false);
});

it('does not request persistence when a synchronous change listener disables the control', async () => {
  const el = (await fixture(html`<lr-message-feedback></lr-message-feedback>`)) as LyraMessageFeedback;
  let requests = 0;
  el.addEventListener('lr-feedback-submit-request', () => requests++);
  el.addEventListener('lr-feedback-change', () => { el.disabled = true; });
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="up-button"]')!.click();
  await el.updateComplete;
  expect(requests).to.equal(0);
});

it('applies the shared icon action border to its buttons', async () => {
  const el = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback  style="--lr-icon-button-size: 43px; --lr-icon-button-border: 3px dashed rgb(12, 34, 56)"></lr-message-feedback>
  `);
  for (const part of ['up-button','down-button']) {
    const button = el.shadowRoot!.querySelector(`[part="${part}"]`)!;
    const style = getComputedStyle(button);
    expect([style.minInlineSize, style.minBlockSize]).to.deep.equal(['43px', '43px']);
    expect([style.borderTopWidth, style.borderTopStyle, style.borderTopColor]).to.deep.equal(['3px', 'dashed', 'rgb(12, 34, 56)']);
  }
});

it('skips reasons without a visible label before resolving duplicate ids', async () => {
  const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback .detail=${{ reasons: [
    { id: 'missing', label: ' ' }, { id: 'retry', label: '' }, { id: 'retry', label: 'Try again' },
  ] }}></lr-message-feedback>`);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  await el.updateComplete;
  expect([...el.shadowRoot!.querySelectorAll('lr-chip')].map(chip => chip.textContent?.trim())).to.deep.equal(['Try again']);
});

it('leaves no space below the thumbs while the detail panel is collapsed', async () => {
  const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback .detail=${{ commentable: true }}></lr-message-feedback>`);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  const thumbs = el.shadowRoot!.querySelector('[part="thumbs"]')!;
  expect(base.getBoundingClientRect().height).to.equal(thumbs.getBoundingClientRect().height);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part="panel"]')!;
  expect(panel.getBoundingClientRect().top).to.be.greaterThan(thumbs.getBoundingClientRect().bottom);
});

for (const rating of ['up', 'down'] as const) {
  it(`mixes the selected ${rating} thumb's pointer states from its own fill`, async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback .rating=${rating}
      style="--lr-message-feedback-up-active-bg: rgb(80, 110, 160); --lr-message-feedback-down-active-bg: rgb(80, 110, 160)"
      ></lr-message-feedback>`);
    const button = el.shadowRoot!.querySelector<HTMLElement>(`[part="${rating}-button"]`)!;
    const swatch = button.appendChild(document.createElement('span'));
    const expected = (step: string) => {
      swatch.style.backgroundColor = `color-mix(in oklab, rgb(80, 110, 160), var(--lr-color-mix-partner) var(--lr-color-mix-${step}))`;
      return getComputedStyle(swatch).backgroundColor;
    };
    try {
      await hoverUntilMatched(button, 'selected thumb hover');
      await waitUntil(() => getComputedStyle(button).backgroundColor === expected('hover'));
      await sendMouse({ type: 'down', button: 'left' });
      await waitUntil(() => getComputedStyle(button).backgroundColor === expected('active'));
    } finally {
      await resetMouse();
    }
  });
}

it('applies --lr-icon-button-size as the minimum hit target on the panel submit button and preserves idle updateComplete identity', async () => {
  const el = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback
      style="--lr-icon-button-size: 44px"
      .detail=${{ commentable: true }}
    ></lr-message-feedback>
  `);
  expect(el.updateComplete === el.updateComplete).to.equal(true);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  await el.updateComplete;
  const submit = el.shadowRoot!.querySelector<HTMLElement>('[part="submit-button"]')!;
  const style = getComputedStyle(submit);
  expect(style.minBlockSize).to.equal('44px');
  expect(style.minInlineSize).to.equal('44px');
});

it('updates the comment textarea autocorrect attribute when toggling an explicit on attribute', async () => {
  const el = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback rating="down" .detail=${{ commentable: true }}></lr-message-feedback>
  `);
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment"]')!;
  expect(el.autocorrect).to.equal(true);
  expect(textarea.hasAttribute('autocorrect')).to.equal(false);

  el.setAttribute('autocorrect', 'on');
  await el.updateComplete;
  expect(el.autocorrect).to.equal(true);
  expect(textarea.getAttribute('autocorrect')).to.equal('on');

  el.removeAttribute('autocorrect');
  await el.updateComplete;
  expect(el.autocorrect).to.equal(true);
  expect(textarea.hasAttribute('autocorrect')).to.equal(false);

  el.autocorrect = 'off';
  await el.updateComplete;
  expect(el.autocorrect).to.equal(false);
  expect(textarea.getAttribute('autocorrect')).to.equal('off');

  el.autocorrect = true;
  await el.updateComplete;
  expect(el.autocorrect).to.equal(true);
  expect(textarea.hasAttribute('autocorrect')).to.equal(false);
});

it('keeps reason chip state authoritative without leaking lr-chip-change events', async () => {
  const el = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback .detail=${{ reasons }}></lr-message-feedback>
  `);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  await el.updateComplete;
  const chip = el.shadowRoot!.querySelector<LyraChip>('[part="reasons"] lr-chip')!;
  await chip.updateComplete;

  const leaked: string[] = [];
  el.addEventListener('lr-chip-toggle-request', () => leaked.push('lr-chip-toggle-request'));
  el.addEventListener('lr-chip-change', () => leaked.push('lr-chip-change'));

  chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!.click();
  await el.updateComplete;
  await chip.updateComplete;
  expect(leaked).to.deep.equal([]);
  expect(chip.selected).to.equal(true);

  chip.selected = false;
  await chip.updateComplete;
  el.requestUpdate();
  await el.updateComplete;
  await chip.updateComplete;
  expect(chip.selected).to.equal(true);

  chip.dispatchEvent(new CustomEvent('lr-chip-change', { bubbles: true, composed: true, detail: { selected: false } }));
  expect(leaked).to.deep.equal([]);
});

it('blur() releases focus from open detail panel controls and relays comment blur', async () => {
  const el = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback .detail=${{ reasons, commentable: true }}></lr-message-feedback>
  `);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  await el.updateComplete;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment"]')!;
  const chip = el.shadowRoot!.querySelector<LyraChip>('lr-chip')!;
  const submit = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;
  await chip.updateComplete;

  textarea.focus();
  expect(el.shadowRoot!.activeElement === textarea).to.equal(true);
  const blurred = oneEvent(el, 'blur');
  el.blur();
  const blurEvent = await blurred;
  expect(blurEvent.bubbles && blurEvent.composed).to.equal(true);
  expect(el.shadowRoot!.activeElement === null).to.equal(true);

  chip.focus();
  expect(el.shadowRoot!.activeElement === chip).to.equal(true);
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  expect(chip.shadowRoot!.activeElement === null).to.equal(true);

  submit.focus();
  expect(el.shadowRoot!.activeElement === submit).to.equal(true);
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it('normalizes and removes invalid reflected rating attributes', async () => {
  const el = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback rating="bogus"></lr-message-feedback>
  `);
  expect(el.rating).to.equal(null);
  expect(el.hasAttribute('rating')).to.equal(false);

  el.setAttribute('rating', 'up');
  await el.updateComplete;
  expect(el.rating).to.equal('up');
  expect(el.getAttribute('rating')).to.equal('up');

  el.setAttribute('rating', 'sideways');
  await el.updateComplete;
  expect(el.rating).to.equal(null);
  expect(el.hasAttribute('rating')).to.equal(false);
});

it('hydrates controlled reasonIds and comment when opening a rated message for editing', async () => {
  const el = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback
      rating="down"
      .reasonIds=${['wrong', 'missing-source']}
      comment="Missing citation"
      .detail=${{ reasons, commentable: true }}
    ></lr-message-feedback>
  `);

  expect(el.reasonIds).to.deep.equal(['wrong', 'missing-source']);
  expect(el.comment).to.equal('Missing citation');

  // Clicking the active thumb opens the edit panel prefilled with controlled state.
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  await el.updateComplete;

  const chips = Array.from(el.shadowRoot!.querySelectorAll<LyraChip>('[part="reasons"] lr-chip'));
  await Promise.all(chips.map((c) => c.updateComplete));
  expect(chips[0]!.selected).to.equal(true);
  expect(chips[1]!.selected).to.equal(false);

  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment"]')!;
  expect(textarea.value).to.equal('Missing citation');

  // External comment update while editing is reflected via live() binding.
  el.comment = 'Updated server note';
  await el.updateComplete;
  expect(textarea.value).to.equal('Updated server note');
});

it('supports withdrawable feedback in thumbs-only and detail-panel modes, including async cancelable confirmation', async () => {
  const plain = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback
      rating="down"
      .detail=${{ reasons, commentable: true }}
    ></lr-message-feedback>
  `);
  // Unset regression: when withdrawable is false, no withdraw button renders and no withdraw event fires.
  const plainEvents: string[] = [];
  plain.addEventListener('lr-feedback-withdraw-request', () => plainEvents.push('withdraw'));
  plain.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  await plain.updateComplete;
  expect(plain.shadowRoot!.querySelector('[part="withdraw-button"]') === null).to.equal(true);
  expect(plain.rating).to.equal('down');
  expect(plainEvents).to.deep.equal([]);

  // Thumbs-only withdrawable mode: clicking active thumb emits withdraw-request and clears rating.
  const thumbs = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback rating="up" withdrawable></lr-message-feedback>
  `);
  const withdrawReq = oneEvent(thumbs, 'lr-feedback-withdraw-request');
  thumbs.shadowRoot!.querySelector<HTMLButtonElement>('[part="up-button"]')!.click();
  const reqEv = await withdrawReq;
  expect(reqEv.cancelable).to.equal(true);
  expect(reqEv.detail.rating).to.equal('up');
  await thumbs.updateComplete;
  expect(thumbs.rating).to.equal(null);

  // Detail-panel withdrawable mode with async preventDefault + finalizePendingSubmit / revertPendingSubmit.
  const detailed = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback
      rating="down"
      withdrawable
      .reasonIds=${['wrong']}
      comment="Bad answer"
      .detail=${{ reasons, commentable: true }}
    ></lr-message-feedback>
  `);
  detailed.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  await detailed.updateComplete;
  const withdrawBtn = detailed.shadowRoot!.querySelector<HTMLButtonElement>('[part="withdraw-button"]')!;
  expect(withdrawBtn !== null).to.equal(true);

  let mode: 'revert' | 'finalize' = 'revert';
  let lastSubmissionId = '';
  const detailsSeen: Array<{ rating: string; hasSubmissionId: boolean }> = [];
  detailed.addEventListener('lr-feedback-withdraw-request', (event) => {
    event.preventDefault();
    lastSubmissionId = event.detail.submissionId;
    detailsSeen.push({
      rating: event.detail.rating,
      hasSubmissionId: typeof event.detail.submissionId === 'string' && event.detail.submissionId.length > 0,
    });
  });

  withdrawBtn.click();
  await detailed.updateComplete;
  expect(detailed.pending).to.equal(true);
  expect(detailed.hasAttribute('pending')).to.equal(true);
  expect(detailsSeen).to.deep.equal([{ rating: 'down', hasSubmissionId: true }]);

  if (mode === 'revert') {
    expect(detailed.revertPendingSubmit(lastSubmissionId)).to.equal(true);
    await detailed.updateComplete;
    expect(detailed.rating).to.equal('down');
    expect(detailed.pending).to.equal(false);
    expect(detailed.hasAttribute('pending')).to.equal(false);
    mode = 'finalize';
  }

  detailed.shadowRoot!.querySelector<HTMLButtonElement>('[part="withdraw-button"]')!.click();
  await detailed.updateComplete;
  expect(detailed.pending).to.equal(true);
  expect(detailed.finalizePendingSubmit(lastSubmissionId)).to.equal(true);
  await detailed.updateComplete;
  expect(detailed.rating).to.equal(null);
  expect(detailed.pending).to.equal(false);
  expect(detailed.shadowRoot!.querySelector('[part="panel"]')?.hasAttribute('data-open')).to.equal(false);
});

describe('comment hint, live character count, max comment length, and inline error', () => {
  it('renders no hint, count, or error chrome by default when unset', async () => {
    const el = await fixture<LyraMessageFeedback>(html`
      <lr-message-feedback .detail=${{ commentable: true }}></lr-message-feedback>
    `);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
    await el.updateComplete;
    const comment = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment"]')!;
    const hint = el.shadowRoot!.querySelector<HTMLElement>('[part="comment-hint"]')!;
    const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    expect(hint.hidden).to.equal(true);
    expect(getComputedStyle(hint).display).to.equal('none');
    expect(el.shadowRoot!.querySelector('[part="comment-count"]') === null).to.equal(true);
    expect(error.hidden).to.equal(true);
    expect(getComputedStyle(error).display).to.equal('none');
    expect(comment.getAttribute('aria-invalid')).to.equal('false');
    expect(comment.hasAttribute('aria-describedby')).to.equal(false);
  });

  it('displays comment-hint prop and slot, live character count with max-comment-length, and custom strings', async () => {
    const el = await fixture<LyraMessageFeedback>(html`
      <lr-message-feedback
        comment-hint="Avoid sharing personal data."
        with-count
        max-comment-length="10"
        .detail=${{ commentable: true }}
      ></lr-message-feedback>
    `);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
    await el.updateComplete;
    const comment = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment"]')!;
    const hint = el.shadowRoot!.querySelector<HTMLElement>('[part="comment-hint"]')!;
    const count = el.shadowRoot!.querySelector<HTMLElement>('[part="comment-count"]')!;

    expect(hint.hidden).to.equal(false);
    expect(hint.textContent?.trim()).to.equal('Avoid sharing personal data.');
    expect(comment.getAttribute('aria-describedby')).to.include(hint.id);
    expect(comment.getAttribute('maxlength')).to.equal('10');
    expect(count.textContent?.trim()).to.equal('10 characters remaining');

    comment.value = 'hello';
    comment.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(count.textContent?.trim()).to.equal('5 characters remaining');
    await waitUntil(() =>
      [...document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"] > *`)].some((node) =>
        node.textContent?.includes('5 characters remaining'),
      ),
    );

    // Removing max-comment-length switches to character count and honors .strings overrides.
    el.removeAttribute('max-comment-length');
    el.strings = { textareaCharacterCount: '{count} chars typed' };
    await el.updateComplete;
    expect(el.maxCommentLength).to.equal(undefined);
    expect(count.textContent?.trim()).to.equal('5 chars typed');

    // Slotted comment-hint replaces the comment-hint property.
    const slottedHint = document.createElement('span');
    slottedHint.slot = 'comment-hint';
    slottedHint.textContent = 'Slotted guidance';
    el.appendChild(slottedHint);
    await waitUntil(() => hint.textContent?.trim() === '');
    expect(slottedHint.textContent).to.equal('Slotted guidance');
    await expect(el).to.be.accessible();
  });

  it('displays inline error-text and error slot in both thumbs-only and open-panel modes', async () => {
    const thumbsOnly = await fixture<LyraMessageFeedback>(html`
      <lr-message-feedback error-text="Could not save rating."></lr-message-feedback>
    `);
    const thumbsError = thumbsOnly.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    const upBtn = thumbsOnly.shadowRoot!.querySelector<HTMLButtonElement>('[part="up-button"]')!;
    expect(thumbsError.hidden).to.equal(false);
    expect(thumbsError.textContent?.trim()).to.equal('Could not save rating.');
    expect(upBtn.getAttribute('aria-describedby')).to.equal(thumbsError.id);
    await expect(thumbsOnly).to.be.accessible();

    const withSlot = await fixture<LyraMessageFeedback>(html`
      <lr-message-feedback
        comment-hint="Optional note"
        with-count
        .detail=${{ reasons, commentable: true }}
      >
        <span slot="error">Server returned 503</span>
      </lr-message-feedback>
    `);
    withSlot.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
    await withSlot.updateComplete;
    const panelError = withSlot.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    const comment = withSlot.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment"]')!;
    expect(panelError.hidden).to.equal(false);
    // The error is about the submission; only a too long comment makes the comment invalid.
    expect(comment.getAttribute('aria-invalid')).to.equal('false');
    expect(comment.getAttribute('aria-describedby')).to.include(panelError.id);
    expect(withSlot.shadowRoot!.querySelector('[part="submit-button"]')!.getAttribute('aria-describedby')).to.equal(panelError.id);
    await expect(withSlot).to.be.accessible();
  });
});
