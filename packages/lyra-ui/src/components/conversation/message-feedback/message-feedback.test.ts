import {
  fixture,
  expect,
  html,
  oneEvent,
  aTimeout,
  waitUntil,
} from "@open-wc/testing";
import "../../lr-message-feedback.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";
import type { LyraMessageFeedback } from "../../lr-message-feedback.js";
import type { LyraChip } from "../../overlays/chip/chip.class.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";

const reasons = [
  { id: "wrong", label: "Factually wrong" },
  { id: "unhelpful", label: "Not helpful" },
];

function expectFeedbackSubmission(
  detail: {
    readonly rating: unknown;
    readonly reasonIds: readonly string[];
    readonly comment: unknown;
    readonly submissionId: unknown;
  },
  expected: {
    readonly rating: unknown;
    readonly reasonIds: readonly string[];
    readonly comment: unknown;
  }
): void {
  expect(detail.rating).to.equal(expected.rating);
  expect(detail.reasonIds).to.deep.equal(expected.reasonIds);
  expect(detail.comment).to.equal(expected.comment);
  expect(typeof detail.submissionId).to.equal('string');
  expect((detail.submissionId as string).trim().length).to.be.greaterThan(0);
}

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

it('uses frozen, nonblank, never-reused submission ids and queues the first synchronous settlement', async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`
  )) as LyraMessageFeedback;
  const up = el.shadowRoot!.querySelector(
    '[part="up-button"]'
  ) as HTMLButtonElement;
  const down = el.shadowRoot!.querySelector(
    '[part="down-button"]'
  ) as HTMLButtonElement;
  const details: Array<{
    readonly submissionId?: unknown;
    readonly reasonIds: readonly string[];
  }> = [];
  let firstFinalize = false;
  let secondSettlement = true;
  el.addEventListener('lr-feedback-submit-request', (event) => {
    const detail = (event as CustomEvent<{
      readonly submissionId?: unknown;
      readonly reasonIds: readonly string[];
    }>).detail;
    details.push(detail);
    event.preventDefault();
    firstFinalize = el.finalizePendingSubmit(detail.submissionId as string);
    secondSettlement = el.revertPendingSubmit(detail.submissionId as string);
  });

  up.click();
  down.click();

  expect(details).to.have.length(2);
  expect(typeof details[0]!.submissionId).to.equal('string');
  expect((details[0]!.submissionId as string).trim().length).to.be.greaterThan(0);
  expect(details[1]!.submissionId).to.not.equal(details[0]!.submissionId);
  expect(Object.isFrozen(details[0])).to.be.true;
  expect(Object.isFrozen(details[0]!.reasonIds)).to.be.true;
  expect(firstFinalize).to.be.true;
  expect(secondSettlement).to.be.false;
  expect(el.pending).to.be.false;
});

it('invalidates a pending transaction before a same-dispatch controlled write can settle it', async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`
  )) as LyraMessageFeedback;
  let settlement = true;
  el.addEventListener('lr-feedback-submit-request', (event) => {
    const submissionId = (event as CustomEvent<{ readonly submissionId?: string }>).detail
      .submissionId;
    event.preventDefault();
    el.rating = null;
    settlement = el.finalizePendingSubmit(submissionId);
  });

  (
    el.shadowRoot!.querySelector('[part="up-button"]') as HTMLButtonElement
  ).click();

  expect(settlement).to.be.false;
  expect(el.pending).to.be.false;
  expect(el.rating).to.equal(null);
});

it('auto-finalizes an uncanceled submission only after listeners observe its live transaction', async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`,
  )) as LyraMessageFeedback;
  let pendingDuringDispatch = false;
  let submissionId = '';
  el.addEventListener('lr-feedback-submit-request', (event) => {
    pendingDuringDispatch = el.pending;
    submissionId = (event as CustomEvent<{ readonly submissionId: string }>).detail
      .submissionId;
  });

  (el.shadowRoot!.querySelector('[part="up-button"]') as HTMLButtonElement).click();

  expect(pendingDuringDispatch).to.be.true;
  expect(el.pending).to.be.false;
  expect(el.finalizePendingSubmit(submissionId)).to.be.false;
  expect(el.revertPendingSubmit(submissionId)).to.be.false;
});

it('rejects stale, wrong, duplicate, and legacy no-argument settlements after a later transaction', async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`,
  )) as LyraMessageFeedback;
  const submissions: string[] = [];
  el.addEventListener('lr-feedback-submit-request', (event) => {
    event.preventDefault();
    submissions.push(
      (event as CustomEvent<{ readonly submissionId: string }>).detail.submissionId,
    );
  });
  const up = el.shadowRoot!.querySelector(
    '[part="up-button"]',
  ) as HTMLButtonElement;

  up.click();
  const first = submissions[0]!;
  expect(el.finalizePendingSubmit('wrong')).to.be.false;
  expect(el.revertPendingSubmit(first)).to.be.true;
  await el.updateComplete;

  up.click();
  const second = submissions[1]!;
  expect(el.finalizePendingSubmit()).to.be.false;
  expect(el.finalizePendingSubmit(first)).to.be.false;
  expect(el.revertPendingSubmit('wrong')).to.be.false;
  expect(el.finalizePendingSubmit(second)).to.be.true;
  expect(el.finalizePendingSubmit(second)).to.be.false;
});

it('compare-restores feedback thumb tab stops without overwriting a consumer takeover', async () => {
  const el = (await fixture(
    html`<lr-message-feedback></lr-message-feedback>`,
  )) as LyraMessageFeedback;
  const up = el.shadowRoot!.querySelector(
    '[part="up-button"]',
  ) as HTMLButtonElement;
  const action = el.getToolbarActions()[0]!;
  up.setAttribute('tabindex', '7');
  action.setTabIndex(-1);
  action.releaseTabIndex?.();
  expect(up.getAttribute('tabindex')).to.equal('7');

  action.setTabIndex(-1);
  up.setAttribute('tabindex', '5');
  action.releaseTabIndex?.();
  expect(up.getAttribute('tabindex')).to.equal('5');

  action.setTabIndex(-1);
  el.remove();
  expect(up.getAttribute('tabindex')).to.equal('5');
});

it('invalidates a held transaction synchronously for controlled ownership changes but not strings or disabled', async () => {
  const beginHeldSubmission = async (): Promise<{
    readonly element: LyraMessageFeedback;
    readonly submissionId: string;
  }> => {
    const element = (await fixture(
      html`<lr-message-feedback></lr-message-feedback>`,
    )) as LyraMessageFeedback;
    let submissionId = '';
    element.addEventListener('lr-feedback-submit-request', (event) => {
      event.preventDefault();
      submissionId = (
        event as CustomEvent<{ readonly submissionId: string }>
      ).detail.submissionId;
    });
    (
      element.shadowRoot!.querySelector('[part="up-button"]') as HTMLButtonElement
    ).click();
    expect(element.pending).to.be.true;
    return { element, submissionId };
  };

  for (const change of [
    (element: LyraMessageFeedback) => {
      element.rating = null;
    },
    (element: LyraMessageFeedback) => {
      element.detail = { commentable: true };
    },
    (element: LyraMessageFeedback) => {
      element.detailFor = 'both';
    },
    (element: LyraMessageFeedback) => {
      element.pending = false;
    },
  ]) {
    const { element, submissionId } = await beginHeldSubmission();
    change(element);
    expect(element.pending).to.be.false;
    expect(element.finalizePendingSubmit(submissionId)).to.be.false;
  }

  const { element, submissionId } = await beginHeldSubmission();
  element.strings = { feedbackPositive: 'Positive' };
  element.disabled = true;
  expect(element.pending).to.be.true;
  expect(element.finalizePendingSubmit(submissionId)).to.be.true;
});

it('retires a held id across removal, reconnect, and adoption', async () => {
  const wrapper = await fixture(html`<div><button id="outside">Outside</button></div>`);
  const el = document.createElement('lr-message-feedback') as LyraMessageFeedback;
  wrapper.append(el);
  await el.updateComplete;
  let submissionId = '';
  el.addEventListener('lr-feedback-submit-request', (event) => {
    event.preventDefault();
    submissionId = (event as CustomEvent<{ readonly submissionId: string }>).detail
      .submissionId;
  });
  (
    el.shadowRoot!.querySelector('[part="up-button"]') as HTMLButtonElement
  ).click();
  expect(el.pending).to.be.true;

  el.remove();
  expect(el.pending).to.be.false;
  wrapper.append(el);
  await el.updateComplete;
  expect(el.finalizePendingSubmit(submissionId)).to.be.false;

  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(el));
    await el.updateComplete;
    expect(el.revertPendingSubmit(submissionId)).to.be.false;

  } finally {
    el.remove();
    frame.remove();
  }
});

it('does not move focus after a finalized transaction is removed before its continuation', async () => {
  const wrapper = await fixture(html`
    <div>
      <lr-message-feedback .detail=${{ commentable: true }}></lr-message-feedback>
      <button id="feedback-focus-outside">Outside</button>
    </div>
  `);
  const el = wrapper.querySelector('lr-message-feedback') as LyraMessageFeedback;
  const outside = wrapper.querySelector<HTMLButtonElement>(
    '#feedback-focus-outside',
  )!;
  let submissionId = '';
  el.addEventListener('lr-feedback-submit-request', (event) => {
    event.preventDefault();
    submissionId = (event as CustomEvent<{ readonly submissionId: string }>).detail
      .submissionId;
  });
  (
    el.shadowRoot!.querySelector('[part="down-button"]') as HTMLButtonElement
  ).click();
  await el.updateComplete;
  (
    el.shadowRoot!.querySelector('[part="submit-button"]') as HTMLButtonElement
  ).click();
  expect(el.pending).to.be.true;

  expect(el.finalizePendingSubmit(submissionId)).to.be.true;
  el.remove();
  outside.focus();
  await aTimeout(0);

  expect(document.activeElement === outside).to.be.true;
});

describe("thumbs-only (no detail configuration)", () => {
  it("toggles rating and emits one terminal submit on click, with no panel ever rendered", async () => {
    const el = (await fixture(
      html`<lr-message-feedback></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const up = el.shadowRoot!.querySelector(
      '[part="up-button"]'
    ) as HTMLButtonElement;

    const first = oneEvent(el, "lr-feedback-change");
    const firstSubmit = oneEvent(el, "lr-feedback-submit-request");
    up.click();
    expect((await first).detail).to.deep.equal({ rating: "up" });
    expectFeedbackSubmission((await firstSubmit).detail, {
      rating: "up",
      reasonIds: [],
      comment: "",
    });
    expect(el.rating).to.equal("up");
    expect(el.shadowRoot!.querySelector('[part="panel"]') == null).to.be.true;

    const second = oneEvent(el, "lr-feedback-change");
    const secondSubmit = oneEvent(el, "lr-feedback-submit-request");
    up.click(); // re-activating the pressed thumb clears it
    expect((await second).detail).to.deep.equal({ rating: null });
    expectFeedbackSubmission((await secondSubmit).detail, {
      rating: null,
      reasonIds: [],
      comment: "",
    });
    expect(el.rating).to.equal(null);
  });

  it("uses the same cancelable pending/finalize/revert transaction as detailed feedback", async () => {
    const el = (await fixture(
      html`<lr-message-feedback></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const up = el.shadowRoot!.querySelector(
      '[part="up-button"]'
    ) as HTMLButtonElement;
    const submissions: CustomEvent[] = [];
    el.addEventListener("lr-feedback-submit-request", (event) => {
      submissions.push(event as CustomEvent);
      event.preventDefault();
    });

    up.click();
    expect(submissions).to.have.length(1);
    expect(submissions[0]!.cancelable).to.be.true;
    expect(el.pending).to.be.true;
    expect(el.rating).to.equal("up");

    const firstSubmissionId = submissions[0]!.detail.submissionId as string;
    expect(el.revertPendingSubmit(firstSubmissionId)).to.be.true;
    await el.updateComplete;
    expect(el.pending).to.be.false;
    expect(el.rating).to.equal(null);

    up.click();
    expect(el.pending).to.be.true;
    const secondSubmissionId = submissions[1]!.detail.submissionId as string;
    expect(el.finalizePendingSubmit(secondSubmissionId)).to.be.true;
    await el.updateComplete;
    expect(el.pending).to.be.false;
    expect(el.rating).to.equal("up");
  });

  it("reflects aria-pressed both true and false", async () => {
    const el = (await fixture(
      html`<lr-message-feedback></lr-message-feedback>`
    )) as LyraMessageFeedback;
    const down = el.shadowRoot!.querySelector(
      '[part="down-button"]'
    ) as HTMLButtonElement;
    expect(down.getAttribute("aria-pressed")).to.equal("false");
    down.click();
    await el.updateComplete;
    expect(down.getAttribute("aria-pressed")).to.equal("true");
  });
});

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
      new CustomEvent("lr-chip-toggle-request", {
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
      new CustomEvent("lr-chip-toggle-request", {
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

/** The computed background `selector`'s own rule paints, resolved in the component's shadow scope. */
function renderedRuleBackground(el: HTMLElement, selector: string, scope: Element): string {
  const normalize = (text: string) => text.replace(/"/g, "'");
  let declared = "";
  for (const sheet of el.shadowRoot!.adoptedStyleSheets) {
    for (const rule of sheet.cssRules) {
      if (
        rule instanceof CSSStyleRule &&
        normalize(rule.selectorText) === normalize(selector)
      ) {
        const value =
          rule.style.getPropertyValue("background") ||
          rule.style.getPropertyValue("background-color");
        if (value) declared = value;
      }
    }
  }
  return resolveInShadow(el, "background", declared, "background-color", scope);
}

/** The computed filter `selector`'s own rule applies, resolved the same way. `none` means none. */
function renderedRuleFilter(el: HTMLElement, selector: string): string {
  const normalize = (text: string) => text.replace(/"/g, "'");
  let declared = "";
  for (const sheet of el.shadowRoot!.adoptedStyleSheets) {
    for (const rule of sheet.cssRules) {
      if (
        rule instanceof CSSStyleRule &&
        normalize(rule.selectorText) === normalize(selector) &&
        rule.style.filter
      ) {
        declared = rule.style.filter;
      }
    }
  }
  return resolveInShadow(el, "filter", declared);
}

it("escalates the submit button from resting to hover to pressed with the shared colour-mix tokens", async () => {
  const el = (await fixture(
    html`<lr-message-feedback
      rating="down"
      .detail=${{ reasons, commentable: true }}
    ></lr-message-feedback>`
  )) as LyraMessageFeedback;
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
  const submit = el.shadowRoot!.querySelector('[part="submit-button"]')!;
  const hovered = renderedRuleBackground(
    el,
    ":where([part='submit-button']):hover:where(:not(:disabled))",
    submit
  );
  const pressed = renderedRuleBackground(
    el,
    ":where([part='submit-button']):active:where(:not(:disabled))",
    submit
  );

  // Each step actually moves. The middle assertion is the one that matters most: an :active rule
  // byte-identical to its :hover rule is the same "no pressed state" defect wearing a costume.
  expect(hovered).to.not.equal(resting);
  expect(pressed).to.not.equal(hovered);
  expect(pressed).to.not.equal(resting);

  // ...and each step is exactly the shared token's mix of the resting brand fill, so hover is the
  // 12% step and pressed the 22% one -- provably a stronger press, and both retintable at once.
  expect(hovered).to.equal(
    resolveInShadow(
      el,
      "background",
      "color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-hover))",
      "background-color"
    )
  );
  expect(pressed).to.equal(
    resolveInShadow(
      el,
      "background",
      "color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-active))",
      "background-color"
    )
  );

  // No filter in either state: brightness() applies to the subtree, so it would dim the label along
  // with the fill -- and does nothing at all to a pure white or pure black brand colour.
  expect(renderedRuleFilter(el, "[part='submit-button']:hover")).to.equal(
    "none"
  );
  expect(renderedRuleFilter(el, "[part='submit-button']:active")).to.equal(
    "none"
  );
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

it('does not leave pendingInternalRating stale after reverting an in-place panel submit', async () => {
  const el = await fixture<LyraMessageFeedback>(html`
    <lr-message-feedback .detail=${{ reasons, commentable: true }}></lr-message-feedback>
  `);
  const down = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!;
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment"]')!;
  const submit = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;

  down.click();
  await el.updateComplete;
  const chip = el.shadowRoot!.querySelector<LyraChip>('[part="reasons"] lr-chip')!;
  await chip.updateComplete;
  chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!.click();
  textarea.value = 'Draft for message 1';
  textarea.dispatchEvent(new Event('input'));
  await el.updateComplete;

  let submissionId = '';
  el.addEventListener('lr-feedback-submit-request', (event) => {
    event.preventDefault();
    submissionId = (event as CustomEvent<{ readonly submissionId: string }>).detail.submissionId;
  });

  submit.click();
  await el.updateComplete;
  expect(el.revertPendingSubmit(submissionId)).to.equal(true);
  await el.updateComplete;

  el.rating = null;
  el.rating = 'down';
  await el.updateComplete;
  await chip.updateComplete;
  expect(panel.hasAttribute('data-open')).to.equal(false);
  expect(textarea.value).to.equal('');
  expect(chip.selected).to.equal(false);
});
