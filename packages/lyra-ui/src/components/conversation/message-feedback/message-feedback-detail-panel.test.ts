import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
import { sinkTexts } from '../../../../test/announcements.js';
import "../../lr-message-feedback.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";
import type { LyraMessageFeedback } from "../../lr-message-feedback.js";
import type { LyraChip } from "../../overlays/chip/chip.class.js";
import { reasons, expectFeedbackSubmission } from '../../../../test/message-feedback-fixtures.js';

describe('detail panel (reasons + commentable, detailFor "down")', () => {
  it("opens the panel only for the thumb detailFor applies to", async () => {
    const el = (await fixture(
      html`<lr-message-feedback
        .detail=${{ reasons, commentable: true }}
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const up = el.shadowRoot!.querySelector(
      '[part="up-button"]'
    ) as HTMLButtonElement;
    up.click();
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.be.false;

    const down = el.shadowRoot!.querySelector(
      '[part="down-button"]'
    ) as HTMLButtonElement;
    down.click();
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.be.true;
  });

  it("supports explicit up-only, both, and no-detail ownership from one detail object", async () => {
    const el = (await fixture(
      html`<lr-message-feedback
        detail-for="up"
        .detail=${{ reasons, commentable: true }}
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const up = el.shadowRoot!.querySelector(
      '[part="up-button"]'
    ) as HTMLButtonElement;
    const down = el.shadowRoot!.querySelector(
      '[part="down-button"]'
    ) as HTMLButtonElement;

    up.click();
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.be.true;

    el.detailFor = "none";
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.be.false;
    expect(up.hasAttribute("aria-controls")).to.be.false;
    expect(down.hasAttribute("aria-controls")).to.be.false;

    el.detailFor = "both";
    await el.updateComplete;
    expect(up.getAttribute("aria-controls")).to.exist;
    expect(down.getAttribute("aria-controls")).to.exist;
  });

  it("toggles reason chips and includes only selected ids in lr-feedback-submit-request", async () => {
    const el = (await fixture(
      html`<lr-message-feedback
        .detail=${{
          reasons: [
            null,
            { id: '', label: 'Missing identity' },
            { id: '   ', label: 'Blank identity' },
            ...reasons,
            { id: 'wrong', label: 'Duplicate reason' },
          ],
        } as unknown}
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const down = el.shadowRoot!.querySelector(
      '[part="down-button"]'
    ) as HTMLButtonElement;
    down.click();
    await el.updateComplete;

    const chips = el.shadowRoot!.querySelectorAll('[part="reasons"] lr-chip');
    expect(chips.length).to.equal(2);
    (chips[0] as HTMLElement).dispatchEvent(
      new CustomEvent("lr-change-request", {
        detail: { selected: true },
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;

    const submitPromise = oneEvent(el, "lr-feedback-submit-request");
    (
      el.shadowRoot!.querySelector(
        '[part="submit-button"]'
      ) as HTMLButtonElement
    ).click();
    const ev = await submitPromise;
    expectFeedbackSubmission(ev.detail, {
      rating: "down",
      reasonIds: ["wrong"],
      comment: "",
    });
  });

  it("includes the trimmed comment in lr-feedback-submit-request when commentable", async () => {
    const el = (await fixture(
      html`<lr-message-feedback
        .detail=${{ commentable: true }}
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const down = el.shadowRoot!.querySelector(
      '[part="down-button"]'
    ) as HTMLButtonElement;
    down.click();
    await el.updateComplete;

    const textarea = el.shadowRoot!.querySelector(
      '[part="comment"]'
    ) as HTMLTextAreaElement;
    textarea.value = "  שלום!  ";
    textarea.dispatchEvent(new Event("input"));
    await el.updateComplete;

    expect(getComputedStyle(textarea).direction).to.equal('rtl');
    const submitPromise = oneEvent(el, "lr-feedback-submit-request");
    (
      el.shadowRoot!.querySelector(
        '[part="submit-button"]'
      ) as HTMLButtonElement
    ).click();
    const ev = await submitPromise;
    expectFeedbackSubmission(ev.detail, {
      rating: "down",
      reasonIds: [],
      comment: "שלום!",
    });
  });

  it("holds a prevented submit pending until the host finalizes or reverts it", async () => {
    const el = (await fixture(
      html`<lr-message-feedback
        .detail=${{ commentable: true }}
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const down = el.shadowRoot!.querySelector(
      '[part="down-button"]'
    ) as HTMLButtonElement;
    down.click();
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector(
      '[part="comment"]'
    ) as HTMLTextAreaElement;
    textarea.value = "persist me";
    textarea.dispatchEvent(new Event("input"));

    let submitCancelable = false;
    let submissionId = '';
    el.addEventListener("lr-feedback-submit-request", (event) => {
      submitCancelable = event.cancelable;
      submissionId = (event as CustomEvent<{ readonly submissionId: string }>).detail.submissionId;
      event.preventDefault();
    });
    const submit = el.shadowRoot!.querySelector(
      '[part="submit-button"]'
    ) as HTMLButtonElement;
    submit.click();
    await el.updateComplete;

    expect(submitCancelable).to.equal(true);
    expect(el.pending).to.equal(true);
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.equal(true);
    expect(textarea.disabled).to.equal(true);
    const earlier = new Set(document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"] > *`));
    const liveText = (): string =>
      [...document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"] > *`)]
        .filter((node) => !earlier.has(node))
        .at(-1)?.textContent ?? "";
    expect(liveText()).to.equal("");
    expect(el.shadowRoot!.querySelector("lr-live-region") === null, "no per-control region element").to.be.true;

    expect(el.revertPendingSubmit(submissionId)).to.be.true;
    await el.updateComplete;
    expect(el.pending).to.equal(false);
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.equal(true);
    expect(textarea.disabled).to.equal(false);
    expect(textarea.value).to.equal("persist me");

    submit.click();
    await el.updateComplete;
    expect(el.pending).to.equal(true);
    expect(el.finalizePendingSubmit(submissionId)).to.be.true;
    await el.updateComplete;
    await waitUntil(
      () => !el.pending && !el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open"),
      "the pending submit never settled and closed the panel"
    );
    expect(el.pending).to.equal(false);
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.equal(false);
    expect(liveText()).to.equal("Feedback submitted");
    expect(el.shadowRoot!.activeElement === down).to.equal(true);
  });

  it("installs the transaction before dispatch so synchronous finalize/revert resolves exactly once", async () => {
    const finalized = (await fixture(
      html`<lr-message-feedback
        .detail=${{ commentable: true }}
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    (
      finalized.shadowRoot!.querySelector(
        '[part="down-button"]'
      ) as HTMLButtonElement
    ).click();
    await finalized.updateComplete;
    let pendingDuringDispatch = false;
    finalized.addEventListener("lr-feedback-submit-request", (event) => {
      pendingDuringDispatch = finalized.pending;
      event.preventDefault();
      finalized.finalizePendingSubmit();
    });
    (
      finalized.shadowRoot!.querySelector(
        '[part="submit-button"]'
      ) as HTMLButtonElement
    ).click();
    await finalized.updateComplete;
    expect(pendingDuringDispatch).to.be.true;
    expect(finalized.pending).to.be.false;
    expect(
      finalized
        .shadowRoot!.querySelector('[part="panel"]')!
        .hasAttribute("data-open")
    ).to.be.false;

    const reverted = (await fixture(
      html`<lr-message-feedback></lr-message-feedback>`
    )) as LyraMessageFeedback;
    reverted.addEventListener("lr-feedback-submit-request", (event) => {
      event.preventDefault();
      reverted.revertPendingSubmit();
    });
    (
      reverted.shadowRoot!.querySelector(
        '[part="up-button"]'
      ) as HTMLButtonElement
    ).click();
    await reverted.updateComplete;
    expect(reverted.pending).to.be.false;
    expect(reverted.rating).to.equal(null);
  });

  it("closes the panel and returns focus to the active thumb on submit", async () => {
    const el = (await fixture(
      html`<lr-message-feedback
        .detail=${{ commentable: true }}
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const down = el.shadowRoot!.querySelector(
      '[part="down-button"]'
    ) as HTMLButtonElement;
    down.click();
    await el.updateComplete;
    (
      el.shadowRoot!.querySelector(
        '[part="submit-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.be.false;
    expect(el.rating).to.equal("down"); // submit does not clear the rating
    expect(el.shadowRoot!.activeElement === down).to.equal(true);
  });

  it("closes the panel on Escape, keeps rating, and returns focus to the active thumb", async () => {
    const el = (await fixture(
      html`<lr-message-feedback
        .detail=${{ commentable: true }}
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const down = el.shadowRoot!.querySelector(
      '[part="down-button"]'
    ) as HTMLButtonElement;
    down.click();
    await el.updateComplete;
    el.shadowRoot!.querySelector('[part="panel"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.be.false;
    expect(el.rating).to.equal("down");
    expect(el.shadowRoot!.activeElement === down).to.equal(true);
  });

  it("re-opens the panel with the prior draft intact when the pressed thumb is clicked again after Escape", async () => {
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
    const textarea = el.shadowRoot!.querySelector(
      '[part="comment"]'
    ) as HTMLTextAreaElement;
    textarea.value = "draft in progress";
    textarea.dispatchEvent(new Event("input"));
    await el.updateComplete;

    el.shadowRoot!.querySelector('[part="panel"]')!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.be.false;

    let changeFired = false;
    el.addEventListener("lr-feedback-change", () => (changeFired = true));
    down.click(); // re-open, not toggle-off, since the panel was closed
    await el.updateComplete;
    expect(
      changeFired,
      "rating did not change, so lr-feedback-change must not re-fire"
    ).to.be.false;
    expect(el.rating).to.equal("down");
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.be.true;
    expect(
      (el.shadowRoot!.querySelector('[part="comment"]') as HTMLTextAreaElement)
        .value
    ).to.equal("draft in progress");
  });

  it("clears rating when the pressed thumb with its panel already open is clicked again", async () => {
    const el = (await fixture(
      html`<lr-message-feedback
        .detail=${{ commentable: true }}
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const down = el.shadowRoot!.querySelector(
      '[part="down-button"]'
    ) as HTMLButtonElement;
    down.click();
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.be.true;

    const changePromise = oneEvent(el, "lr-feedback-change");
    down.click(); // panel is open -- this click is the toggle-off gesture
    expect((await changePromise).detail).to.deep.equal({ rating: null });
    expect(el.rating).to.equal(null);
  });

  it("resets drafts when switching from one thumb to the other", async () => {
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
    const textarea = el.shadowRoot!.querySelector(
      '[part="comment"]'
    ) as HTMLTextAreaElement;
    textarea.value = "stale draft";
    textarea.dispatchEvent(new Event("input"));
    await el.updateComplete;

    const up = el.shadowRoot!.querySelector(
      '[part="up-button"]'
    ) as HTMLButtonElement;
    up.click(); // up has no detail panel (detailFor defaults to 'down'), but still switches rating
    await el.updateComplete;
    down.click(); // back to down -- should show a fresh, empty draft, not the stale one
    await el.updateComplete;
    expect(
      (el.shadowRoot!.querySelector('[part="comment"]') as HTMLTextAreaElement)
        .value
    ).to.equal("");
  });

  it("prunes selected draft reasons when the controlled reasons collection changes", async () => {
    const el = (await fixture(
      html`<lr-message-feedback .detail=${{ reasons }}></lr-message-feedback>`
    )) as LyraMessageFeedback;
    (
      el.shadowRoot!.querySelector('[part="down-button"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    (el.shadowRoot!.querySelector("lr-chip") as HTMLElement).dispatchEvent(
      new CustomEvent("lr-change-request", {
        detail: { selected: true },
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;

    el.detail = { reasons: [{ id: "new", label: "New reason" }] };
    await el.updateComplete;
    const submitted = oneEvent(el, "lr-feedback-submit-request");
    (
      el.shadowRoot!.querySelector(
        '[part="submit-button"]'
      ) as HTMLButtonElement
    ).click();

    expect((await submitted).detail.reasonIds).to.deep.equal([]);
  });

  it("clears a hidden comment draft when commentable is revoked", async () => {
    const el = (await fixture(
      html`<lr-message-feedback
        .detail=${{ reasons, commentable: true }}
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    (
      el.shadowRoot!.querySelector('[part="down-button"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector(
      '[part="comment"]'
    ) as HTMLTextAreaElement;
    textarea.value = "must not leak";
    textarea.dispatchEvent(new Event("input"));

    el.detail = { reasons, commentable: false };
    await el.updateComplete;
    const submitted = oneEvent(el, "lr-feedback-submit-request");
    (
      el.shadowRoot!.querySelector(
        '[part="submit-button"]'
      ) as HTMLButtonElement
    ).click();

    expect((await submitted).detail.comment).to.equal("");
  });

  it("closes and clears an open draft when rating or detail ownership changes externally", async () => {
    const el = (await fixture(
      html`<lr-message-feedback
        .detail=${{ reasons, commentable: true }}
        detail-for="both"
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    (
      el.shadowRoot!.querySelector('[part="up-button"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.be.true;

    el.detailFor = "down";
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.be.false;

    el.detailFor = "both";
    el.rating = "down";
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute("data-open")
    ).to.be.false;
  });
});

describe("comment textarea blur/focus bubbling", () => {
  it("re-dispatches a bubbling, composed focus event when the comment textarea focuses", async () => {
    const el = (await fixture(
      html`<lr-message-feedback
        .detail=${{ commentable: true }}
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    (
      el.shadowRoot!.querySelector('[part="down-button"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector(
      '[part="comment"]'
    ) as HTMLTextAreaElement;

    const eventPromise = oneEvent(el, "focus");
    textarea.focus();
    const ev = await eventPromise;
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it("re-dispatches a bubbling, composed blur event when the comment textarea blurs", async () => {
    const el = (await fixture(
      html`<lr-message-feedback
        .detail=${{ commentable: true }}
      ></lr-message-feedback>`
    )) as LyraMessageFeedback;
    (
      el.shadowRoot!.querySelector('[part="down-button"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector(
      '[part="comment"]'
    ) as HTMLTextAreaElement;
    textarea.focus();

    const eventPromise = oneEvent(el, "blur");
    textarea.blur();
    const ev = await eventPromise;
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });
});

it('keeps the panel open and lets Escape propagate while pending or disabled', async () => {
  const el = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback .detail=${{ reasons, commentable: true }}></lr-message-feedback>
  `);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
  expect(panel.hasAttribute('data-open')).to.equal(true);

  let hostSawEscape = 0;
  el.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hostSawEscape++;
  });

  el.pending = true;
  await el.updateComplete;
  panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
  await el.updateComplete;
  expect(panel.hasAttribute('data-open')).to.equal(true);
  expect(hostSawEscape).to.equal(1);

  el.pending = false;
  el.disabled = true;
  await el.updateComplete;
  panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
  await el.updateComplete;
  expect(panel.hasAttribute('data-open')).to.equal(true);
  expect(hostSawEscape).to.equal(2);
});

it('resets transient panel open and comment error state on disconnect, same-task move, and adoption', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <div id="slot-a"><lr-message-feedback .detail=${{ commentable: true, commentMaxLength: 3 }}></lr-message-feedback></div>
      <div id="slot-b"></div>
    </div>
  `);
  const slotA = wrapper.querySelector<HTMLDivElement>('#slot-a')!;
  const slotB = wrapper.querySelector<HTMLDivElement>('#slot-b')!;
  const el = wrapper.querySelector<LyraMessageFeedback>('lr-message-feedback')!;
  const down = (): HTMLButtonElement => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!;
  const panel = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
  const textarea = (): HTMLTextAreaElement => el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment"]')!;
  const submit = (): HTMLButtonElement => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;

  const openWithError = async (): Promise<void> => {
    down().click();
    await el.updateComplete;
    if (textarea().value !== 'abcd') {
      textarea().value = 'abcd';
      textarea().dispatchEvent(new Event('input'));
      await el.updateComplete;
    }
    submit().click();
    await el.updateComplete;
    expect(panel().hasAttribute('data-open')).to.equal(true);
    expect(textarea().getAttribute('aria-invalid')).to.equal('true');
    expect(el.shadowRoot!.querySelector('[part="comment-error"]') !== null).to.equal(true);
  };

  await openWithError();
  slotB.append(el);
  await el.updateComplete;
  expect(panel().hasAttribute('data-open')).to.equal(false);
  expect(textarea().getAttribute('aria-invalid')).to.equal('false');
  expect(el.shadowRoot!.querySelector('[part="comment-error"]') === null).to.equal(true);

  await openWithError();
  el.remove();
  await el.updateComplete;
  slotA.append(el);
  await el.updateComplete;
  expect(panel().hasAttribute('data-open')).to.equal(false);
  expect(textarea().getAttribute('aria-invalid')).to.equal('false');
  expect(el.shadowRoot!.querySelector('[part="comment-error"]') === null).to.equal(true);

  await openWithError();
  const inertDoc = document.implementation.createHTMLDocument('inert');
  inertDoc.adoptNode(el);
  await el.updateComplete;
  expect(panel().hasAttribute('data-open')).to.equal(false);
  expect(textarea().getAttribute('aria-invalid')).to.equal('false');
  expect(el.shadowRoot!.querySelector('[part="comment-error"]') === null).to.equal(true);

  slotA.append(document.adoptNode(el));
  await el.updateComplete;
  await openWithError();
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(el));
    await el.updateComplete;
    expect(panel().hasAttribute('data-open')).to.equal(false);
    expect(textarea().getAttribute('aria-invalid')).to.equal('false');
    expect(el.shadowRoot!.querySelector('[part="comment-error"]') === null).to.equal(true);
  } finally {
    el.remove();
    frame.remove();
  }
});

it('restores selected reasons and comment draft when a clearing or thumb-switch submission reverts', async () => {
  const el = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback .detail=${{ reasons, commentable: true }}></lr-message-feedback>
  `);
  const up = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="up-button"]')!;
  const down = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!;
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment"]')!;

  down.click();
  await el.updateComplete;
  const chip = el.shadowRoot!.querySelector<LyraChip>('[part="reasons"] lr-chip')!;
  await chip.updateComplete;
  chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!.click();
  textarea.value = 'Needs sources';
  textarea.dispatchEvent(new Event('input'));
  await el.updateComplete;
  await chip.updateComplete;
  expect(chip.selected).to.equal(true);

  let heldId = '';
  let holdNext = true;
  el.addEventListener('lr-feedback-submit-request', (event) => {
    if (!holdNext) return;
    event.preventDefault();
    heldId = (event as CustomEvent<{ readonly submissionId: string }>).detail.submissionId;
  });

  down.click();
  await el.updateComplete;
  expect(el.pending).to.equal(true);
  expect(el.rating).to.equal(null);

  expect(el.revertPendingSubmit(heldId)).to.equal(true);
  await el.updateComplete;
  await chip.updateComplete;
  expect(el.rating).to.equal('down');
  expect(panel.hasAttribute('data-open')).to.equal(true);
  expect(chip.selected).to.equal(true);
  expect(textarea.value).to.equal('Needs sources');

  up.click();
  await el.updateComplete;
  expect(el.pending).to.equal(true);
  expect(el.rating).to.equal('up');

  expect(el.revertPendingSubmit(heldId)).to.equal(true);
  await el.updateComplete;
  await chip.updateComplete;
  expect(el.rating).to.equal('down');
  expect(panel.hasAttribute('data-open')).to.equal(true);
  expect(chip.selected).to.equal(true);
  expect(textarea.value).to.equal('Needs sources');

  holdNext = false;
  const submitted = oneEvent(el, 'lr-feedback-submit-request');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!.click();
  expectFeedbackSubmission((await submitted).detail, {
    rating: 'down',
    reasonIds: ['wrong'],
    comment: 'Needs sources',
  });
});

it('formats feedbackCommentTooLong maximum with effectiveLocale grouping in both visible error and announcement', async () => {
  for (const locale of ['de-DE', 'ar-EG'] as const) {
    const fmt = new Intl.NumberFormat(locale);
    const el = await fixture<LyraMessageFeedback>(html`
      <lr-message-feedback
        lang=${locale}
        max-comment-length="1200"
        with-count
        .detail=${{ commentable: true }}
        .strings=${{
          ...LYRA_DEFAULT_STRINGS,
          feedbackCommentTooLong: 'max:{max}',
        }}
      ></lr-message-feedback>
    `);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
    await el.updateComplete;

    const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment"]')!;
    textarea.value = 'x'.repeat(1_201);
    textarea.dispatchEvent(new Event('input'));
    await el.updateComplete;

    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!.click();
    await el.updateComplete;

    const expected = `max:${fmt.format(1_200)}`;
    const visible = el.shadowRoot!.querySelector<HTMLElement>('[part="comment-error"]')!.textContent!.trim();
    expect(visible).to.equal(expected);
    expect(sinkTexts().at(-1)).to.equal(expected);
  }
});

it('animates the panel when it opens', async () => {
  const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback
    style="--lr-transition-base: 400ms linear" .detail=${{ reasons, commentable: true }}></lr-message-feedback>`);
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
  expect(panel.hidden).to.equal(true);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  await el.updateComplete;
  expect(panel.hasAttribute('data-open')).to.equal(true);
  const animated = panel.getAnimations().map((animation) => (animation as CSSTransition).transitionProperty);
  expect(animated).to.include('grid-template-rows');
  await Promise.all(panel.getAnimations().map((animation) => animation.finished));
  expect(panel.getBoundingClientRect().height).to.be.greaterThan(40);
});
