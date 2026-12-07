import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, oneEvent, waitUntil } from "@open-wc/testing";
import "../../lr-pagination.js";
import type { LyraNumberInput } from "../../forms/input/number-input.class.js";
import type { LyraPagination } from "../../lr-pagination.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import "../../../translations/pl/shared.js";

function sinkElement(politeness: "polite" | "assertive"): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`
  );
}

async function pagination(
  template = html`<lr-pagination
    total="95"
    page-size="10"
    with-summary
  ></lr-pagination>`
): Promise<LyraPagination> {
  const el = (await fixture(template)) as LyraPagination;
  await el.updateComplete;
  return el;
}

/** The editable page-jump field is the compact layout's centrepiece; the default `standard` layout
 *  renders the numbered page list instead. */
async function compactPagination(
  template = html`
    <lr-pagination
      format="compact"
      total="95"
      page-size="10"
      with-summary
    ></lr-pagination>
  `
): Promise<LyraPagination> {
  return pagination(template);
}

expectLocaleFallback('ar-EG', ['next', 'paginationLabel', 'previous']);

it('wraps the summary and controls when larger type no longer fits the row', async () => {
  const root = document.documentElement;
  const original = root.style.fontSize;
  try {
    root.style.fontSize = '16px';
    const el = await pagination(html`<lr-pagination total="95" with-summary style="inline-size: max-content"></lr-pagination>`);
    const summary = el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
    const controls = el.shadowRoot!.querySelector<HTMLElement>('[part="controls"]')!;
    el.style.inlineSize = `${Math.ceil(el.getBoundingClientRect().width) + 1}px`;
    expect(controls.getBoundingClientRect().top).to.be.lessThan(summary.getBoundingClientRect().bottom);
    root.style.fontSize = '20px';
    expect(controls.getBoundingClientRect().top).to.be.at.least(summary.getBoundingClientRect().bottom);
  } finally {
    root.style.fontSize = original;
  }
});

it('displays and accepts localized page digits while emitting the canonical page', async () => {
  const el = await compactPagination(html`<lr-pagination format="compact" locale="en-u-nu-arab"
    total="120" page-size="10" page="3"></lr-pagination>`);
  const field = el.shadowRoot!.querySelector<LyraNumberInput>('[part="page-input"]')!;
  await field.updateComplete;
  const input = field.shadowRoot!.querySelector('input')!;
  expect(input.value).to.equal('٣');
  input.value = '٠٤';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  await field.updateComplete;
  expect(input.value).to.equal('٠٤', 'keeps the typed draft until commit');
  const requested = oneEvent(el, 'lr-page-change');
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect((await requested).detail.page).to.equal(4);
});

it("exposes totalPages as the sole derived total plus a localized item-range summary", async () => {
  const el = await pagination();

  expect(el.totalPages).to.equal(10);
  expect("pageCount" in el).to.be.false;
  expect(
    el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()
  ).to.equal("1–10 of 95 items");
});

it("recognizes a pending focus target created in another realm as inside the host", async () => {
  const el = await pagination();
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  try {
    const target = iframe.contentDocument!.createElement("button");
    el.append(target);
    expect(
      target instanceof Node,
      "fixture really crosses constructor realms"
    ).to.equal(false);
    const inside = (
      el as unknown as {
        focusTargetIsInside(target: EventTarget): boolean;
      }
    ).focusTargetIsInside(target);
    expect(inside).to.equal(true);
  } finally {
    iframe.remove();
  }
});

it("publishes the disabled CSS custom state only for the public disabled property", async () => {
  const el = await pagination();

  expect(el.matches(":state(disabled)")).to.equal(false);

  el.loading = true;
  await el.updateComplete;
  expect(el.matches(":state(disabled)")).to.equal(false);

  el.disabled = true;
  await el.updateComplete;
  expect(el.matches(":state(disabled)")).to.equal(true);

  el.disabled = false;
  await el.updateComplete;
  expect(el.matches(":state(disabled)")).to.equal(false);
});

it("forwards a host aria-label to the internal navigation landmark", async () => {
  const el = await pagination(
    html`
      <lr-pagination
        aria-label="Search result pages"
        total="95"
      ></lr-pagination>
    `
  );

  expect(
    el.shadowRoot!.querySelector("nav")!.getAttribute("aria-label")
  ).to.equal("Search result pages");
});

it("distinguishes an omitted label from an explicit empty override on the navigation landmark", async () => {
  const omitted = await pagination(
    html` <lr-pagination total="95"></lr-pagination> `
  );
  expect(
    omitted.shadowRoot!.querySelector("nav")!.getAttribute("aria-label")
  ).to.equal("Pagination");

  const explicitEmpty = await pagination(
    html` <lr-pagination total="95" label=""></lr-pagination> `
  );
  expect(
    explicitEmpty.shadowRoot!.querySelector("nav")!.getAttribute("aria-label")
  ).to.equal("");

  const explicitOverride = await pagination(
    html` <lr-pagination total="95" label="Result pages"></lr-pagination> `
  );
  expect(
    explicitOverride.shadowRoot!.querySelector("nav")!.getAttribute("aria-label")
  ).to.equal("Result pages");
});

it("is controlled and emits the requested page without mutating page itself", async () => {
  const el = await pagination();
  const next = el.shadowRoot!.querySelector(
    '[part~="next-button"]'
  ) as HTMLButtonElement;
  const eventPromise = oneEvent(el, "lr-page-change");

  next.click();
  const event = await eventPromise;

  expect(event.detail).to.deep.equal({ page: 2, pageSize: 10, offset: 10 });
  expect(el.page).to.equal(1);
});

it("moves focus to the applied current-page control after navigation is accepted", async () => {
  const applyRequestedPage = (el: LyraPagination): void => {
    el.addEventListener("lr-page-change", (event) => {
      el.page = (event as CustomEvent<{ page: number }>).detail.page;
    });
  };

  const nextPage = await pagination(
    html` <lr-pagination total="200" page-size="10" page="10"></lr-pagination> `
  );
  applyRequestedPage(nextPage);
  const nextButton = nextPage.shadowRoot!.querySelector(
    '[part~="next-button"]'
  ) as HTMLButtonElement;
  nextButton.focus();
  nextButton.click();
  await nextPage.updateComplete;
  const nextCurrent = nextPage.shadowRoot!.querySelector(
    '[part~="page-current"]'
  ) as HTMLElement;
  expect(nextCurrent.textContent?.trim()).to.equal("11");
  expect(nextPage.shadowRoot!.activeElement === nextCurrent).to.equal(true);

  const skippedRange = await pagination(html`
    <lr-pagination
      total="200"
      page-size="10"
      page="10"
      sibling-count="1"
    ></lr-pagination>
  `);
  applyRequestedPage(skippedRange);
  const trailingGap =
    skippedRange.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      '[part~="ellipsis"]'
    )[1]!;
  trailingGap.click();
  await skippedRange.updateComplete;
  const gapCurrent = skippedRange.shadowRoot!.querySelector(
    '[part~="page-current"]'
  ) as HTMLElement;
  expect(skippedRange.shadowRoot!.activeElement === gapCurrent).to.equal(true);

  const compact = await compactPagination();
  applyRequestedPage(compact);
  (
    compact.shadowRoot!.querySelector(
      '[part~="next-button"]'
    ) as HTMLButtonElement
  ).click();
  await compact.updateComplete;
  expect(
    compact.shadowRoot!.activeElement ===
      compact.shadowRoot!.querySelector('[part="page-input"]')
  ).to.equal(true);
});

it("does not reclaim focus when an asynchronously accepted request applies after focus left", async () => {
  const wrapper = (await fixture(html`
    <div>
      <lr-pagination total="50" page="2"></lr-pagination>
      <button type="button">Continue elsewhere</button>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-pagination") as LyraPagination;
  const outside = wrapper.querySelector("button") as HTMLButtonElement;
  await el.updateComplete;
  const next = el.shadowRoot!.querySelector(
    '[part~="next-button"]'
  ) as HTMLButtonElement;
  let requestedPage = 0;
  el.addEventListener("lr-page-change", (event) => {
    requestedPage = event.detail.page;
  });

  next.focus();
  next.click();
  outside.focus();
  await Promise.resolve();
  expect(requestedPage).to.equal(3);
  expect(document.activeElement === outside).to.equal(true);

  el.page = requestedPage;
  await el.updateComplete;
  expect(document.activeElement === outside).to.equal(true);
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it("does not reclaim focus after a synthetic request when focus later moves outside", async () => {
  const wrapper = (await fixture(html`
    <div>
      <lr-pagination total="50" page="2"></lr-pagination>
      <button type="button">Continue elsewhere</button>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-pagination") as LyraPagination;
  const outside = wrapper.querySelector("button") as HTMLButtonElement;
  await el.updateComplete;
  let requestedPage = 0;
  el.addEventListener("lr-page-change", (event) => {
    requestedPage = event.detail.page;
  });

  (
    el.shadowRoot!.querySelector('[part~="next-button"]') as HTMLButtonElement
  ).click();
  outside.focus();
  el.page = requestedPage;
  await el.updateComplete;

  expect(requestedPage).to.equal(3);
  expect(document.activeElement === outside).to.equal(true);
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it("clears a pending synthetic focus-follow request when disconnected", async () => {
  const wrapper = (await fixture(html`
    <div>
      <lr-pagination total="50" page="2"></lr-pagination>
      <button type="button">Continue elsewhere</button>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-pagination") as LyraPagination;
  const outside = wrapper.querySelector("button") as HTMLButtonElement;
  await el.updateComplete;
  let requestedPage = 0;
  el.addEventListener("lr-page-change", (event) => {
    requestedPage = event.detail.page;
  });

  (
    el.shadowRoot!.querySelector('[part~="next-button"]') as HTMLButtonElement
  ).click();
  el.remove();
  wrapper.prepend(el);
  outside.focus();
  el.page = requestedPage;
  await el.updateComplete;

  expect(requestedPage).to.equal(3);
  expect(document.activeElement === outside).to.equal(true);
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it("announces a page after the controlled value is applied", async () => {
  const el = await pagination();
  el.page = 4;
  await el.updateComplete;

  const liveRegion = el.shadowRoot!.querySelector('[part="live-region"]')!;
  expect(liveRegion.textContent).to.equal("Page 4 of 10");
  expect(sinkTexts("polite")).to.deep.equal(["Page 4 of 10"]);
  // The retained part is a styling/inspection mirror only -- a live region inside a shadow root is
  // not reliably announced, and leaving it live would double-announce where it *is* honored.
  expect(liveRegion.getAttribute("role")).to.equal(null);
  expect(liveRegion.getAttribute("aria-live")).to.equal(null);
  expect(liveRegion.getAttribute("aria-hidden")).to.equal("true");
});

it("announces the same page again when it is revisited, instead of rewriting one text node", async () => {
  const el = await pagination();
  el.page = 4;
  await el.updateComplete;
  el.page = 5;
  await el.updateComplete;
  el.page = 4;
  await el.updateComplete;
  expect(
    sinkTexts("polite").filter((text) => text === "Page 4 of 10").length,
    "an identical repeat must be a second addition so assistive tech reads it again"
  ).to.equal(2);
});

it("ref-counts the shared sink away once the last pagination disconnects", async () => {
  const first = await pagination();
  const second = await pagination();
  expect(
    sinkElement("polite") !== null,
    "a connected pagination holds the sink"
  ).to.be.true;
  first.remove();
  expect(
    sinkElement("polite") !== null,
    "a still-connected pagination keeps it mounted"
  ).to.be.true;
  second.remove();
  expect(sinkElement("polite") === null, "the last disconnect unmounts it").to
    .be.true;
});

it("commits a valid numeric page jump on Enter", async () => {
  const el = await compactPagination();
  const input = el.shadowRoot!.querySelector(
    '[part="page-input"]'
  ) as HTMLInputElement;
  input.value = "7";
  input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  const eventPromise = oneEvent(el, "lr-page-change");

  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      composed: true,
    })
  );
  const event = await eventPromise;
  await el.updateComplete;

  expect(event.detail).to.deep.equal({ page: 7, pageSize: 10, offset: 60 });
  expect(input.value).to.equal("1");
});

it("forwards public focus and blur to the current-page control in either format", async () => {
  for (const format of ["standard", "compact"] as const) {
    const el = await pagination(html`
      <lr-pagination
        format=${format}
        total="95"
        page-size="10"
        page="3"
      ></lr-pagination>
    `);
    const primary = el.shadowRoot!.querySelector<HTMLElement>(
      format === "compact" ? '[part="page-input"]' : '[part~="page-current"]'
    )!;

    el.focus();
    expect(el.shadowRoot!.activeElement === primary, format).to.equal(true);
    el.blur();
    expect(el.shadowRoot!.activeElement === null, format).to.equal(true);
  }
});

it("forwards host click to the primary control in either format and suppresses it while disabled", async () => {
  for (const format of ["standard", "compact"] as const) {
    const el = await pagination(html`
      <lr-pagination
        format=${format}
        total="95"
        page-size="10"
        page="3"
      ></lr-pagination>
    `);
    const primary = el.shadowRoot!.querySelector<HTMLElement>(
      format === "compact" ? '[part="page-input"]' : '[part~="page-current"]'
    )!;
    let clicks = 0;
    primary.addEventListener("click", () => clicks++);

    el.click();
    expect(clicks, format).to.equal(1);

    el.disabled = true;
    await el.updateComplete;
    el.click();
    expect(clicks, format).to.equal(1);
  }
});

it("keeps previous and next actions at the shared hit-area floor in every size", async () => {
  for (const size of ["xs", "s", "m", "l", "xl"] as const) {
    const el = await pagination(
      html`<lr-pagination
        size=${size}
        total="95"
        page-size="10"
      ></lr-pagination>`
    );
    for (const part of ["previous-button", "next-button"]) {
      const button = el.shadowRoot!.querySelector(
        `[part~="${part}"]`
      ) as HTMLElement;
      expect(
        button.getBoundingClientRect().width,
        `${size} ${part}`
      ).to.be.at.least(36);
      expect(
        button.getBoundingClientRect().height,
        `${size} ${part}`
      ).to.be.at.least(36);
    }
  }
});

it("relays exactly one native FocusEvent from button, link, and compact controls", async () => {
  const cases = [
    {
      name: "button",
      template: html`<lr-pagination total="50" page="2"></lr-pagination>`,
      selector: '[part~="next-button"]',
      localName: "button",
    },
    {
      name: "link",
      template: html`
        <lr-pagination
          total="50"
          page="2"
          href-template="/results?page={page}"
        ></lr-pagination>
      `,
      selector: '[part~="next-button"]',
      localName: "a",
    },
    {
      name: "compact input",
      template: html`<lr-pagination
        format="compact"
        total="50"
        page="2"
      ></lr-pagination>`,
      selector: '[part="page-input"]',
      localName: "input",
    },
  ] as const;

  for (const testCase of cases) {
    const wrapper = (await fixture(html`
      <div>
        ${testCase.template}
        <button type="button">Related target</button>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-pagination") as LyraPagination;
    await el.updateComplete;
    const control = el.shadowRoot!.querySelector(
      testCase.selector
    ) as HTMLElement;
    const relatedTarget = wrapper.querySelector("button") as HTMLButtonElement;
    expect(control.localName, testCase.name).to.equal(testCase.localName);

    for (const type of ["focus", "blur"] as const) {
      const hostEvents: Array<{
        event: Event;
        origin: EventTarget | undefined;
      }> = [];
      const delegatedEvents: Array<{
        event: Event;
        origin: EventTarget | undefined;
      }> = [];
      el.addEventListener(type, (event) => {
        hostEvents.push({ event, origin: event.composedPath()[0] });
      });
      wrapper.addEventListener(type, (event) => {
        delegatedEvents.push({ event, origin: event.composedPath()[0] });
      });

      control.dispatchEvent(
        new FocusEvent(type, {
          bubbles: true,
          composed: true,
          relatedTarget,
          view: window,
          detail: 7,
        })
      );

      expect(hostEvents.length, `${testCase.name} ${type} host count`).to.equal(
        1
      );
      expect(
        delegatedEvents.length,
        `${testCase.name} ${type} delegated count`
      ).to.equal(1);
      for (const seen of [hostEvents[0]!, delegatedEvents[0]!]) {
        expect(
          seen.event.constructor,
          `${testCase.name} ${type} constructor`
        ).to.equal(FocusEvent);
        expect(
          seen.event instanceof CustomEvent,
          `${testCase.name} ${type} is not custom`
        ).to.equal(false);
        expect(
          seen.event.target === el,
          `${testCase.name} ${type} target`
        ).to.equal(true);
        expect(
          seen.origin === el,
          `${testCase.name} ${type} shadow original stopped`
        ).to.equal(true);
        expect(seen.event.bubbles, `${testCase.name} ${type} bubbles`).to.equal(
          true
        );
        expect(
          seen.event.composed,
          `${testCase.name} ${type} composed`
        ).to.equal(true);
        expect(
          (seen.event as FocusEvent).relatedTarget === relatedTarget,
          `${testCase.name} ${type} relatedTarget`
        ).to.equal(true);
        expect(
          (seen.event as FocusEvent).view === window,
          `${testCase.name} ${type} view`
        ).to.equal(true);
        expect(
          (seen.event as FocusEvent).detail,
          `${testCase.name} ${type} detail`
        ).to.equal(7);
      }
    }
  }
});

it("rejects out-of-range and fractional page jumps", async () => {
  const el = await compactPagination();
  const input = el.shadowRoot!.querySelector(
    '[part="page-input"]'
  ) as HTMLInputElement;
  let calls = 0;
  el.addEventListener("lr-page-change", () => calls++);
  const before = sinkTexts().length;
  const message = () => el.shadowRoot!.querySelector('[part="page-error"]');

  for (const value of ["0", "11", "2.5"]) {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(input.getAttribute("aria-invalid")).to.equal("true");
    expect(message()?.textContent).to.equal("Enter a page from 1 to 10.");
    expect(input.getAttribute("aria-describedby")).to.equal(message()?.id);
  }
  // Enter followed by the native change commits the same draft; it is spoken once per draft.
  input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(sinkTexts().slice(before)).to.deep.equal(Array(3).fill("Enter a page from 1 to 10."));

  input.value = "3";
  input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(message() === null).to.equal(true);
  expect(input.hasAttribute("aria-describedby")).to.equal(false);
  expect(calls).to.equal(0);
});

it("disables every control for empty data, disabled, and loading states", async () => {
  const el = await pagination(
    html`<lr-pagination with-summary></lr-pagination>`
  );
  const controls = () => [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
      "button, input"
    ),
  ];

  expect(el.totalPages).to.equal(0);
  expect(controls().every((control) => control.disabled)).to.equal(true);
  expect(
    el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()
  ).to.equal("0 items");
  await expect(el).to.be.accessible();

  el.total = 10;
  el.disabled = true;
  await el.updateComplete;
  expect(controls().every((control) => control.disabled)).to.equal(true);

  el.disabled = false;
  el.loading = true;
  await el.updateComplete;
  expect(controls().every((control) => control.disabled)).to.equal(true);
  expect(
    el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute("aria-busy")
  ).to.equal("true");
});

it("uses singular item text and accepts localized label overrides", async () => {
  const el = await pagination(html`
    <lr-pagination
      format="compact"
      total="1"
      with-summary
      .strings=${{
        items: { one: "entry", other: "entries" },
        previous: "Back",
        next: "Forward",
        paginationPage: "Result page",
        paginationSummary: "{start}–{end} / {total} {itemLabel}",
      }}
    ></lr-pagination>
  `);

  expect(
    el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()
  ).to.equal("1–1 / 1 entry");
  expect(
    (
      el.shadowRoot!.querySelector(
        '[part~="previous-button"]'
      ) as HTMLButtonElement
    ).ariaLabel
  ).to.equal("Back");
  expect(
    (el.shadowRoot!.querySelector('[part~="next-button"]') as HTMLButtonElement)
      .ariaLabel
  ).to.equal("Forward");
  expect(
    (el.shadowRoot!.querySelector('[part="page-input"]') as HTMLInputElement)
      .ariaLabel
  ).to.equal("Result page");
});

it("uses CLDR plural categories for localized item labels", async () => {
  const expected = new Map([
    [1, "1–1 z 1 element"],
    [2, "1–2 z 2 elementy"],
    [5, "1–5 z 5 elementów"],
  ]);

  for (const [total, summary] of expected) {
    const el = await pagination(html`
      <lr-pagination
        locale="pl"
        .total=${total}
        with-summary
      ></lr-pagination>
    `);
    expect(
      el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()
    ).to.equal(summary);
  }
});

it("distinguishes omitted pagination labels from explicit English and empty overrides", async () => {
  const strings = {
    previous: "Retour",
    next: "Suivant",
    paginationPage: "Page de résultat",
    paginationFirstPage: "Première page",
    paginationLastPage: "Dernière page",
  };
  const labels = (el: LyraPagination): string[] => [
    el
      .shadowRoot!.querySelector('[part="page-input"]')!
      .getAttribute("aria-label") ?? "missing",
    el
      .shadowRoot!.querySelector('[part~="previous-button"]')!
      .getAttribute("aria-label") ?? "missing",
    el
      .shadowRoot!.querySelector('[part~="next-button"]')!
      .getAttribute("aria-label") ?? "missing",
    el
      .shadowRoot!.querySelector('[part~="first-button"]')!
      .getAttribute("aria-label") ?? "missing",
    el
      .shadowRoot!.querySelector('[part~="last-button"]')!
      .getAttribute("aria-label") ?? "missing",
  ];

  const omitted = await pagination(html`
    <lr-pagination
      format="compact"
      total="30"
      with-edges
      .strings=${strings}
    ></lr-pagination>
  `);
  expect(labels(omitted)).to.deep.equal([
    "Page de résultat",
    "Retour",
    "Suivant",
    "Première page",
    "Dernière page",
  ]);

  const explicitEnglish = await pagination(html`
    <lr-pagination
      format="compact"
      total="30"
      with-edges
      page-label="Page"
      previous-label="Previous"
      next-label="Next"
      first-label="First page"
      last-label="Last page"
      .strings=${strings}
    ></lr-pagination>
  `);
  expect(labels(explicitEnglish)).to.deep.equal([
    "Page",
    "Previous",
    "Next",
    "First page",
    "Last page",
  ]);

  const empty = await pagination(html`
    <lr-pagination
      format="compact"
      total="30"
      with-edges
      page-label=""
      previous-label=""
      next-label=""
      first-label=""
      last-label=""
      .strings=${strings}
    ></lr-pagination>
  `);
  expect(labels(empty)).to.deep.equal(labels(omitted));
});

it("localizes the empty summary as one interpolated message", async () => {
  const el = await pagination(html`
    <lr-pagination
      item-label="résultats"
      with-summary
      .strings=${{
        paginationEmptySummary: "Aucun contenu ({total} {itemLabel})",
      }}
    ></lr-pagination>
  `);

  expect(
    el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()
  ).to.equal("Aucun contenu (0 résultats)");
});

it("omits the built-in summary by default, without removing the controls", async () => {
  // Opt-in, matching `wa-pagination`'s `with-summary`. The attribute used to be `hide-summary`,
  // whose default rendered the row, so a mechanical rename silently added a summary to every
  // migrated pager.
  const el = await pagination(
    html` <lr-pagination total="30"></lr-pagination> `
  );

  expect(el.withSummary).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="summary"]') == null).to.be.true;
  expect(el.shadowRoot!.querySelector('[part~="next-button"]')).to.exist;
});

it("renders the built-in summary when with-summary is set", async () => {
  const el = await pagination(
    html` <lr-pagination total="30" with-summary></lr-pagination> `
  );

  expect(el.shadowRoot!.querySelector('[part="summary"]')).to.exist;
});

it("mirrors the directional icons under RTL", async () => {
  const ltr = await pagination();
  const rtl = await pagination(
    html` <lr-pagination dir="rtl" total="95" page-size="10"></lr-pagination> `
  );
  const ltrPrevious = ltr.shadowRoot!.querySelector(
    '[part="previous-icon"]'
  ) as HTMLElement;
  const rtlPrevious = rtl.shadowRoot!.querySelector(
    '[part="previous-icon"]'
  ) as HTMLElement;

  expect(getComputedStyle(ltrPrevious).transform).to.not.equal(
    getComputedStyle(rtlPrevious).transform
  );
});

it("stacks its summary and controls in a narrow allocation", async () => {
  const el = await pagination(html`
    <lr-pagination
      style="inline-size: 18rem"
      with-summary
      total="95"
      page-size="10"
    ></lr-pagination>
  `);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  const summary = el.shadowRoot!.querySelector('[part="summary"]')!;
  const controls = el.shadowRoot!.querySelector('[part="controls"]')!;
  expect(controls.getBoundingClientRect().top).to.be.at.least(summary.getBoundingClientRect().bottom);
});

it("contains long translated labels in a narrow allocation", async () => {
  const el = await pagination(html`
    <lr-pagination
      style="inline-size: 18rem"
      total="95"
      page-size="10"
      with-summary
      previous-label="Zur vorherigen Ergebnisseite wechseln"
      next-label="Zur nächsten Ergebnisseite wechseln"
      .strings=${{
        paginationSummary: "{start}–{end} von insgesamt {total} {itemLabel}",
      }}
    ></lr-pagination>
  `);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const summary = el.shadowRoot!.querySelector(
    '[part="summary"]'
  ) as HTMLElement;
  const controls = el.shadowRoot!.querySelector('[part="controls"]')!;
  expect(controls.getBoundingClientRect().top).to.be.at.least(summary.getBoundingClientRect().bottom);
  expect(summary.scrollWidth).to.be.at.most(base.clientWidth);
});

for (const [width, edges] of [["20rem", true], ["28rem", false], ["28rem", true]] as const) {
  it(`wraps the controls instead of crushing the summary at ${width}${edges ? " with edges" : ""}`, async () => {
    const el = await pagination(html`
      <lr-pagination
        style="inline-size: ${width}"
        total="95"
        page-size="10"
        with-summary
        ?with-edges=${edges}
      ></lr-pagination>
    `);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const root = el.shadowRoot!;
    const base = root.querySelector('[part~="base"]') as HTMLElement;
    const summary = root.querySelector('[part="summary"]') as HTMLElement;
    const controls = root.querySelector('[part="controls"]') as HTMLElement;
    const lineHeight = parseFloat(getComputedStyle(summary).lineHeight) || 24;
    expect(summary.getBoundingClientRect().height).to.be.at.most(lineHeight * 1.5);
    expect(summary.scrollWidth).to.be.at.most(summary.clientWidth);
    const baseRect = base.getBoundingClientRect();
    const controlsRect = controls.getBoundingClientRect();
    expect(controlsRect.right).to.be.at.most(baseRect.right + 0.5);
    expect(controlsRect.left).to.be.at.least(baseRect.left - 0.5);
    expect(base.scrollWidth).to.be.at.most(base.clientWidth);
  });
}

it("is accessible", async () => {
  const el = await pagination();
  await expect(el).to.be.accessible();
});

it("normalizes NaN/negative pageSize and total to an empty, zero-page state instead of NaN", async () => {
  const el = await pagination(
    html`
      <lr-pagination total="95" page-size="10" with-summary></lr-pagination>
    `
  );

  el.pageSize = NaN;
  el.total = -50;
  await el.updateComplete;
  expect(el.totalPages).to.equal(0);
  expect(
    el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()
  ).to.equal("0 items");
});

it("clamps an oversized or negative page to the last/first valid page instead of NaN/out-of-range", async () => {
  const el = await pagination(
    html`
      <lr-pagination format="compact" total="95" page-size="10"></lr-pagination>
    `
  );
  const input = el.shadowRoot!.querySelector(
    '[part="page-input"]'
  ) as HTMLInputElement;

  el.page = 9999;
  await el.updateComplete;
  expect(input.value).to.equal("10"); // clamped to the last valid page

  el.page = -7;
  await el.updateComplete;
  expect(input.value).to.equal("1"); // clamped to the first valid page

  el.page = NaN;
  await el.updateComplete;
  expect(input.value).to.equal("1"); // non-finite falls back to the first valid page
});

describe("indeterminate mode (total=\"-1\")", () => {
  it("enables next by default with an unknown total and hides the numbered list and page-count", async () => {
    const el = await pagination(
      html`<lr-pagination total="-1" page="3" with-summary with-edges></lr-pagination>`
    );

    expect(el.totalPages).to.equal(0);
    const nextButton = el.shadowRoot!.querySelector(
      '[part~="next-button"]'
    ) as HTMLButtonElement;
    expect(nextButton.disabled).to.equal(false);
    // No total to lay a numbered list, an item-range summary, or a "last page" edge button
    // against -- all three are suppressed even though `with-summary`/`with-edges` are set.
    expect(el.shadowRoot!.querySelector('[part="pages"]') === null, 'no numbered list').to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="summary"]') === null, 'no item-range summary').to.equal(true);
    expect(el.shadowRoot!.querySelector('[part~="last-button"]') === null, 'no last-page edge button').to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="page-count"]') === null, 'no page count').to.equal(true);
    const input = el.shadowRoot!.querySelector(
      '[part="page-input"]'
    ) as HTMLInputElement;
    expect(input.value).to.equal("3");
    expect(input.hasAttribute("max")).to.equal(false);
  });

  it("disables previous at page 1 while next stays enabled", async () => {
    const el = await pagination(
      html`<lr-pagination total="-1" page="1"></lr-pagination>`
    );

    const previousButton = el.shadowRoot!.querySelector(
      '[part~="previous-button"]'
    ) as HTMLButtonElement;
    const nextButton = el.shadowRoot!.querySelector(
      '[part~="next-button"]'
    ) as HTMLButtonElement;
    expect(previousButton.disabled).to.equal(true);
    expect(nextButton.disabled).to.equal(false);
  });

  it("disables next once the caller reports has-next false", async () => {
    const el = await pagination(
      html`<lr-pagination total="-1" page="4" .hasNext=${false}></lr-pagination>`
    );

    const nextButton = el.shadowRoot!.querySelector(
      '[part~="next-button"]'
    ) as HTMLButtonElement;
    expect(nextButton.disabled).to.equal(true);

    let changed = false;
    el.addEventListener("lr-page-change", () => {
      changed = true;
    });
    nextButton.click();
    await el.updateComplete;
    expect(changed, "a disabled next must not accept a page request").to.equal(false);
    expect(el.page).to.equal(4);
  });

  it("accepts has-next=\"false\" as a plain-HTML attribute string, not just a property binding", async () => {
    const el = await pagination(
      html`<lr-pagination total="-1" page="4" has-next="false"></lr-pagination>`
    );

    expect(el.hasNext).to.equal(false);
    const nextButton = el.shadowRoot!.querySelector(
      '[part~="next-button"]'
    ) as HTMLButtonElement;
    expect(nextButton.disabled).to.equal(true);
  });

  it("rejects a typed jump past the known last page when has-next is false but accepts one backwards", async () => {
    const el = await pagination(
      html`<lr-pagination total="-1" page="4" .hasNext=${false}></lr-pagination>`
    );
    const pages: number[] = [];
    el.addEventListener("lr-page-change", (e) => pages.push((e as CustomEvent<{ page: number }>).detail.page));
    const input = el.shadowRoot!.querySelector('[part="page-input"]') as HTMLInputElement;
    const type = async (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await el.updateComplete;
    };
    await type("9");
    expect(pages).to.deep.equal([]);
    expect(el.page).to.equal(4);
    await type("2");
    expect(pages).to.deep.equal([2]);
  });

  it("does not strand focus when a page request is accepted with an unknown total", async () => {
    const el = await pagination(
      html`<lr-pagination total="-1" page="4"></lr-pagination>`
    );
    el.addEventListener("lr-page-change", (event) => {
      el.page = (event as CustomEvent<{ page: number }>).detail.page;
    });
    const nextButton = el.shadowRoot!.querySelector(
      '[part~="next-button"]'
    ) as HTMLButtonElement;
    nextButton.focus();
    nextButton.click();
    await el.updateComplete;

    const input = el.shadowRoot!.querySelector(
      '[part="page-input"]'
    ) as HTMLInputElement;
    expect(input.value).to.equal("5");
    expect(el.shadowRoot!.activeElement === input).to.equal(true);
  });

  it("announces the applied page through a localized, total-free message with no literal fallback", async () => {
    const el = await pagination(
      html`<lr-pagination total="-1" page="1"></lr-pagination>`
    );
    el.page = 4;
    await el.updateComplete;

    const liveRegion = el.shadowRoot!.querySelector('[part="live-region"]')!;
    expect(liveRegion.textContent).to.equal("Page 4");
    expect(sinkTexts("polite")).to.deep.equal(["Page 4"]);
  });

  it("still renders the ordinary empty state for any other negative total", async () => {
    const el = await pagination(
      html`<lr-pagination total="-2" page="1" with-summary></lr-pagination>`
    );

    expect(el.totalPages).to.equal(0);
    const controls = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
        "button, input"
      ),
    ];
    expect(controls.every((control) => control.disabled)).to.equal(true);
    expect(
      el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()
    ).to.equal("0 items");
  });
});

describe("control padding knob (--lr-pagination-control-padding)", () => {
  const nextButton = (el: LyraPagination): HTMLElement =>
    el.shadowRoot!.querySelector('[part~="next-button"]') as HTMLElement;
  const pageInput = (el: LyraPagination): HTMLElement | null =>
    el.shadowRoot!.querySelector('[part="page-input"]');

  it("defaults the control padding to var(--lr-space-xs) (4px) identically at every tier", async () => {
    // Byte-identical to today, which hardcoded var(--lr-space-xs) at every tier on both sites.
    for (const size of ["xs", "s", "m", "l", "xl"] as const) {
      const el = await pagination(
        html`<lr-pagination
          format="compact"
          size=${size}
          total="95"
          page-size="10"
        ></lr-pagination>`
      );
      expect(
        getComputedStyle(nextButton(el)).paddingTop,
        `${size} button`
      ).to.equal("4px");
      const input = pageInput(el);
      if (input)
        expect(getComputedStyle(input).paddingTop, `${size} input`).to.equal(
          "4px"
        );
    }
  });

  it("applies --lr-pagination-control-padding to both the nav buttons and the page input", async () => {
    const el = await compactPagination();
    el.style.setProperty("--lr-pagination-control-padding", "9px");
    await el.updateComplete;
    expect(getComputedStyle(nextButton(el)).paddingTop).to.equal("9px");
    const input = pageInput(el);
    if (input) expect(getComputedStyle(input).paddingTop).to.equal("9px");
  });
});

describe("layout gap hooks", () => {
  async function themedPagination(
    format: "standard" | "compact",
    inlineSize?: string
  ): Promise<LyraPagination> {
    const wrapper = (await fixture(html`
      <div
        style="
          ${inlineSize ? `inline-size: ${inlineSize};` : ""}
          --lr-pagination-base-gap: 11px;
          --lr-pagination-controls-gap: 12px;
          --lr-pagination-pages-gap: 13px;
        "
      >
        <lr-pagination
          format=${format}
          total="95"
          page-size="10"
          page="2"
          with-summary
        ></lr-pagination>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-pagination") as LyraPagination;
    await el.updateComplete;
    return el;
  }

  function gap(el: LyraPagination, selector: string): string | null {
    const node = el.shadowRoot!.querySelector(selector) as HTMLElement | null;
    return node ? getComputedStyle(node).gap : null;
  }

  it("inherits separate base, controls, and page-list gaps in the standard layout", async () => {
    const el = await themedPagination("standard");
    expect(gap(el, '[part~="base"]')).to.equal("11px");
    expect(gap(el, '[part="controls"]')).to.equal("12px");
    expect(gap(el, '[part="pages"]')).to.equal("13px");
  });

  it("inherits base and controls gaps in compact format without rendering a page list", async () => {
    const el = await themedPagination("compact");
    expect(gap(el, '[part~="base"]')).to.equal("11px");
    expect(gap(el, '[part="controls"]')).to.equal("12px");
    expect(gap(el, '[part="pages"]')).to.equal(null);
  });

  it("preserves all three scoped gaps in a 320px allocation", async () => {
    const el = await themedPagination("standard", "320px");
    expect(gap(el, '[part~="base"]')).to.equal("11px");
    expect(gap(el, '[part="controls"]')).to.equal("12px");
    expect(gap(el, '[part="pages"]')).to.equal("13px");
  });
});

describe("compact page input paint", () => {
  it("follows the appearance variant and the control background and border hooks", async () => {
    const wrapper = (await fixture(html`
      <div>
        <lr-pagination format="compact" appearance="plain" total="95" page-size="10"></lr-pagination>
        <lr-pagination
          format="compact"
          total="95"
          page-size="10"
          style="--lr-pagination-control-bg: rgb(1, 2, 3); --lr-pagination-control-border-color: rgb(4, 5, 6)"
        ></lr-pagination>
      </div>
    `)) as HTMLElement;
    const [plain, themed] = [...wrapper.querySelectorAll("lr-pagination")] as [LyraPagination, LyraPagination];
    await Promise.all([plain.updateComplete, themed.updateComplete]);
    const input = (el: LyraPagination) => getComputedStyle(el.shadowRoot!.querySelector('[part="page-input"]')!);
    expect(input(plain).backgroundColor).to.equal("rgba(0, 0, 0, 0)");
    expect(input(plain).borderTopColor).to.equal("rgba(0, 0, 0, 0)");
    expect(input(themed).backgroundColor).to.equal("rgb(1, 2, 3)");
    expect(input(themed).borderTopColor).to.equal("rgb(4, 5, 6)");
  });
});

describe("state color hooks", () => {
  it("inherits resting and current-page color hooks from an ancestor", async () => {
    const wrapper = (await fixture(html`
      <div
        style="
          --lr-pagination-control-bg: rgb(1, 2, 3);
          --lr-pagination-control-border-color: rgb(4, 5, 6);
          --lr-pagination-control-color: rgb(7, 8, 9);
          --lr-pagination-current-bg: rgb(10, 11, 12);
          --lr-pagination-current-border-color: rgb(13, 14, 15);
          --lr-pagination-current-color: rgb(16, 17, 18);
        "
      >
        <lr-pagination total="95" page-size="10" page="2"></lr-pagination>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-pagination") as LyraPagination;
    await el.updateComplete;
    const next = el.shadowRoot!.querySelector(
      '[part~="next-button"]'
    ) as HTMLElement;
    const current = el.shadowRoot!.querySelector(
      '[part~="page-current"]'
    ) as HTMLElement;

    expect(getComputedStyle(next).backgroundColor).to.equal("rgb(1, 2, 3)");
    expect(getComputedStyle(next).borderTopColor).to.equal("rgb(4, 5, 6)");
    expect(getComputedStyle(next).color).to.equal("rgb(7, 8, 9)");
    expect(getComputedStyle(current).backgroundColor).to.equal(
      "rgb(10, 11, 12)"
    );
    expect(getComputedStyle(current).borderTopColor).to.equal(
      "rgb(13, 14, 15)"
    );
    expect(getComputedStyle(current).color).to.equal("rgb(16, 17, 18)");
  });

  it("inherits independent hover and pressed colors for ordinary and current controls", async function () {
    this.timeout(15_000);
    const wrapper = (await fixture(html`
      <div
        style="
          --lr-pagination-hover-bg: rgb(21, 22, 23);
          --lr-pagination-hover-border-color: rgb(24, 25, 26);
          --lr-pagination-active-bg: rgb(27, 28, 29);
          --lr-pagination-active-border-color: rgb(30, 31, 32);
          --lr-pagination-current-hover-bg: rgb(33, 34, 35);
          --lr-pagination-current-hover-border-color: rgb(36, 37, 38);
          --lr-pagination-current-active-bg: rgb(39, 40, 41);
          --lr-pagination-current-active-border-color: rgb(42, 43, 44);
        "
      >
        <lr-pagination total="95" page-size="10" page="2"></lr-pagination>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-pagination") as LyraPagination;
    await el.updateComplete;

    const probe = async (
      target: HTMLElement,
      hoverBg: string,
      hoverBorder: string,
      activeBg: string,
      activeBorder: string
    ): Promise<void> => {
      target.scrollIntoView();
      const rect = target.getBoundingClientRect();
      try {
        await sendMouse({
          type: "move",
          position: [
            Math.round(rect.left + rect.width / 2),
            Math.round(rect.top + rect.height / 2),
          ],
        });
        await waitUntil(() => {
          const style = getComputedStyle(target);
          return (
            style.backgroundColor === hoverBg &&
            style.borderTopColor === hoverBorder
          );
        }, "pagination hover paint did not settle");
        expect(getComputedStyle(target).backgroundColor).to.equal(hoverBg);
        expect(getComputedStyle(target).borderTopColor).to.equal(hoverBorder);
        await sendMouse({ type: "down" });
        await waitUntil(() => {
          const style = getComputedStyle(target);
          return (
            style.backgroundColor === activeBg &&
            style.borderTopColor === activeBorder
          );
        }, "pagination pressed paint did not settle");
        expect(getComputedStyle(target).backgroundColor).to.equal(activeBg);
        expect(getComputedStyle(target).borderTopColor).to.equal(activeBorder);
      } finally {
        await sendMouse({ type: "up" });
        await resetMouse();
      }
    };

    await probe(
      el.shadowRoot!.querySelector('[part~="next-button"]') as HTMLElement,
      "rgb(21, 22, 23)",
      "rgb(24, 25, 26)",
      "rgb(27, 28, 29)",
      "rgb(30, 31, 32)"
    );
    await probe(
      el.shadowRoot!.querySelector('[part~="page-current"]') as HTMLElement,
      "rgb(33, 34, 35)",
      "rgb(36, 37, 38)",
      "rgb(39, 40, 41)",
      "rgb(42, 43, 44)"
    );
  });
});

it("renders the compact page input with textfield appearance to suppress native number spin buttons", async () => {
  const el = await compactPagination();
  const input = el.shadowRoot!.querySelector(
    '[part="page-input"]'
  ) as HTMLInputElement;

  expect(getComputedStyle(input).appearance).to.equal("textfield");
  const bounds = input.getBoundingClientRect();
  try {
    await sendMouse({
      type: "click",
      position: [
        Math.floor(bounds.right - 4),
        Math.floor(bounds.top + bounds.height / 4),
      ],
    });
    expect(input.value).to.equal("1");
  } finally {
    await resetMouse();
  }
});

describe("nav button hover specificity", () => {
  it("lets a consumer ::part(...):hover override win without !important", async () => {
    const style = document.createElement("style");
    style.textContent = `
      lr-pagination::part(previous-button):hover,
      lr-pagination::part(next-button):hover,
      lr-pagination::part(page-current):hover {
        background: rgb(1, 2, 3);
      }
    `;
    document.head.append(style);
    try {
      const el = await pagination();
      const targets = [
        el.shadowRoot!.querySelector<HTMLElement>('[part~="previous-button"]')!,
        el.shadowRoot!.querySelector<HTMLElement>('[part~="next-button"]')!,
        el.shadowRoot!.querySelector<HTMLElement>('[part~="page-current"]')!,
      ];
      for (const target of targets) {
        target.scrollIntoView({ block: "center" });
        const rect = target.getBoundingClientRect();
        try {
          await sendMouse({
            type: "move",
            position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
          });
          await waitUntil(
            () => getComputedStyle(target).backgroundColor === "rgb(1, 2, 3)",
            `${target.getAttribute("part")} did not accept the consumer hover override`,
          );
        } finally {
          await resetMouse();
        }
      }
    } finally {
      style.remove();
    }
  });
});

it("declares a non-zero transition on the next-button paint so hover/press ease like lr-button", async () => {
  const el = await pagination();
  const next = el.shadowRoot!.querySelector<HTMLElement>('[part~="next-button"]')!;
  const computed = getComputedStyle(next);
  expect(computed.transitionDuration).to.not.equal("0s");
  expect(computed.transitionProperty).to.include("background-color");
  expect(computed.transitionProperty).to.include("border-color");
});

it("leaves the resting next-button background unchanged (unset-regression)", async () => {
  const el = await pagination();
  const next = el.shadowRoot!.querySelector<HTMLElement>('[part~="next-button"]')!;
  const sharedSurface = getComputedStyle(el).getPropertyValue("--lr-color-surface").trim();
  const probe = document.createElement("div");
  probe.style.color = sharedSurface;
  el.shadowRoot!.appendChild(probe);
  const resolvedSurface = getComputedStyle(probe).color;
  probe.remove();
  expect(getComputedStyle(next).backgroundColor).to.equal(resolvedSurface);
});

describe("page-input invalid-state specificity (regression)", () => {
  it("lets a consumer ::part(page-input) border-color override win while invalid", async () => {
    const style = document.createElement("style");
    style.textContent = `lr-pagination::part(page-input) { border-color: rgb(1, 2, 3); }`;
    document.head.append(style);
    try {
      const el = await compactPagination();
      const input = el.shadowRoot!.querySelector('[part="page-input"]') as HTMLInputElement;
      input.value = "0";
      input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(input.getAttribute("aria-invalid")).to.equal("true");
      expect(getComputedStyle(input).borderTopColor).to.equal("rgb(1, 2, 3)");
    } finally {
      style.remove();
    }
  });

  it("lets a consumer retint the invalid page-input border via the scoped --lr-pagination-invalid-border-color cssprop (regression)", async () => {
    const el = await compactPagination();
    el.style.setProperty("--lr-pagination-invalid-border-color", "rgb(1, 2, 3)");
    const input = el.shadowRoot!.querySelector(
      '[part="page-input"]'
    ) as HTMLInputElement;
    input.value = "0";
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(input.getAttribute("aria-invalid")).to.equal("true");
    // Committing the invalid draft announces it, which can resolve style before the attribute
    // flips; the border then eases (--lr-transition-fast) to the invalid colour instead of snapping.
    await waitUntil(() => getComputedStyle(input).borderTopColor === "rgb(1, 2, 3)", "the scoped invalid border applies");
    expect(getComputedStyle(input).borderTopColor).to.equal("rgb(1, 2, 3)");
  });
});

describe("numbered page list", () => {
  function pageNodes(el: LyraPagination): HTMLElement[] {
    return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="page"]')];
  }

  function pageLabels(el: LyraPagination): string[] {
    return pageNodes(el).map((node) => node.textContent!.trim());
  }

  function itemCount(el: LyraPagination): number {
    return el.shadowRoot!.querySelectorAll('[part="pages"] > li').length;
  }

  it("renders every page as its own control when they all fit", async () => {
    const el = await pagination(html`
      <lr-pagination
        total="50"
        page-size="10"
        page="2"
        sibling-count="1"
        boundary-count="1"
      ></lr-pagination>
    `);

    expect(el.format).to.equal("standard");
    expect(pageLabels(el)).to.deep.equal(["1", "2", "3", "4", "5"]);
    expect(
      el.shadowRoot!.querySelectorAll('[part~="ellipsis"]').length
    ).to.equal(0);
    expect(
      el.shadowRoot!.querySelectorAll('[part="page-input"]').length
    ).to.equal(0);
  });

  it("marks the current page with aria-current and renders the false state on the others", async () => {
    const el = await pagination(html`
      <lr-pagination
        total="50"
        page-size="10"
        page="3"
        sibling-count="1"
        boundary-count="1"
      ></lr-pagination>
    `);
    const current = el.shadowRoot!.querySelector(
      '[part~="page-current"]'
    ) as HTMLElement;

    expect(current.textContent!.trim()).to.equal("3");
    expect(current.getAttribute("aria-current")).to.equal("page");
    expect(
      pageNodes(el)
        .filter((node) => node !== current)
        .map((node) => node.getAttribute("aria-current"))
    ).to.deep.equal(["false", "false", "false", "false"]);
  });

  it("elides long runs and keeps the item count constant as the page moves", async () => {
    const el = await pagination(html`
      <lr-pagination
        total="200"
        page-size="10"
        page="10"
        sibling-count="1"
        boundary-count="1"
      ></lr-pagination>
    `);

    expect(pageLabels(el)).to.deep.equal(["1", "9", "10", "11", "20"]);
    expect(
      el.shadowRoot!.querySelectorAll('[part~="ellipsis"]').length
    ).to.equal(2);
    const middleCount = itemCount(el);

    el.page = 1;
    await el.updateComplete;
    expect(
      itemCount(el),
      "the control must not resize as the page changes"
    ).to.equal(middleCount);
    el.page = 20;
    await el.updateComplete;
    expect(itemCount(el)).to.equal(middleCount);
    expect(pageLabels(el).at(-1)).to.equal("20");
  });

  it("shows a single hidden page instead of spending an ellipsis on it", async () => {
    const el = await pagination(html`
      <lr-pagination total="200" page-size="10" page="4" sibling-count="1" boundary-count="1"></lr-pagination>
    `);
    expect(pageLabels(el)).to.deep.equal(["1", "2", "3", "4", "5", "20"]);
    el.page = 17;
    await el.updateComplete;
    expect(pageLabels(el)).to.deep.equal(["1", "16", "17", "18", "19", "20"]);
  });

  it("renders each elided gap as a named control that requests a multi-page jump", async () => {
    const el = await pagination(html`
      <lr-pagination
        total="200"
        page-size="10"
        page="10"
        sibling-count="1"
        boundary-count="1"
      ></lr-pagination>
    `);
    const gaps = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
        '[part~="ellipsis"]'
      ),
    ];

    expect(gaps.length).to.equal(2);
    for (const gap of gaps) {
      expect(gap.localName).to.equal("button");
      expect(gap.getAttribute("aria-label")).to.match(/^Jump to page \d+$/);
      expect(gap.hasAttribute("aria-current")).to.be.false;
    }
    const request = oneEvent(el, "lr-page-change");
    gaps[1]!.click();
    expect((await request).detail).to.deep.equal({ page: 14, pageSize: 10, offset: 130 });
    expect(el.page, "the stronger Lyra API remains controlled").to.equal(10);
  });

  it("widens the window with sibling-count and pins more pages with boundary-count", async () => {
    const el = await pagination(html`
      <lr-pagination
        total="200"
        page-size="10"
        page="10"
        sibling-count="2"
        boundary-count="2"
      ></lr-pagination>
    `);

    expect(pageLabels(el)).to.deep.equal([
      "1",
      "2",
      "8",
      "9",
      "10",
      "11",
      "12",
      "19",
      "20",
    ]);
  });

  it("emits a page request from a numbered control without mutating page", async () => {
    const el = await pagination(html`
      <lr-pagination
        total="50"
        page-size="10"
        page="1"
        sibling-count="1"
      ></lr-pagination>
    `);
    const target = pageNodes(el)[3] as HTMLButtonElement;
    const eventPromise = oneEvent(el, "lr-page-change");

    target.click();
    const event = await eventPromise;

    expect(event.detail).to.deep.equal({ page: 4, pageSize: 10, offset: 30 });
    expect(Object.isFrozen(event.detail)).to.equal(true);
    expect(el.page).to.equal(1);
  });

  it("renders no first/last controls until with-edges is set", async () => {
    const el = await pagination(
      html` <lr-pagination total="50" page-size="10" page="3"></lr-pagination> `
    );
    expect(el.withEdges).to.equal(false);
    expect(
      el.shadowRoot!.querySelectorAll('[part~="first-button"]').length
    ).to.equal(0);
    expect(
      el.shadowRoot!.querySelectorAll('[part~="last-button"]').length
    ).to.equal(0);
  });

  it("jumps to the first and last page through the edge controls", async () => {
    const el = await pagination(
      html`
        <lr-pagination
          total="50"
          page-size="10"
          page="3"
          with-edges
        ></lr-pagination>
      `
    );
    const first = el.shadowRoot!.querySelector(
      '[part~="first-button"]'
    ) as HTMLButtonElement;
    const last = el.shadowRoot!.querySelector(
      '[part~="last-button"]'
    ) as HTMLButtonElement;

    const lastRequest = oneEvent(el, "lr-page-change");
    last.click();
    expect((await lastRequest).detail).to.deep.equal({ page: 5, pageSize: 10, offset: 40 });

    const firstRequest = oneEvent(el, "lr-page-change");
    first.click();
    expect((await firstRequest).detail).to.deep.equal({
      page: 1,
      pageSize: 10,
      offset: 0,
    });

    el.page = 1;
    await el.updateComplete;
    expect(
      first.disabled,
      "the first-page control is spent on page 1"
    ).to.equal(true);
    expect(last.disabled).to.equal(false);
  });

  it("renders pages as links from an href-template string, current page excepted", async () => {
    const el = await pagination(html`
      <lr-pagination
        total="50"
        page-size="10"
        page="2"
        href-template="/products?page={page}"
      ></lr-pagination>
    `);
    const nodes = pageNodes(el);

    expect(nodes.map((node) => node.localName)).to.deep.equal([
      "a",
      "a",
      "a",
      "a",
      "a",
    ]);
    expect(nodes[0]!.getAttribute("href")).to.equal("/products?page=1");
    expect(nodes[2]!.getAttribute("href")).to.equal("/products?page=3");
    expect(
      nodes[1]!.hasAttribute("href"),
      "the current page is where the reader already is"
    ).to.be.false;
    expect(nodes[1]!.getAttribute("aria-current")).to.equal("page");
    // No target, therefore no rel to get wrong.
    expect(nodes[0]!.hasAttribute("target")).to.be.false;
  });

  it("removes every link-mode tab stop while disabled or loading", async () => {
    const enabled = await pagination(html`
      <lr-pagination
        total="50"
        page="2"
        href-template="/products?page={page}"
      ></lr-pagination>
    `);
    const enabledCurrent = enabled.shadowRoot!.querySelector(
      '[part~="page-current"]'
    ) as HTMLAnchorElement;
    expect(enabledCurrent.localName).to.equal("a");
    expect(enabledCurrent.getAttribute("tabindex")).to.equal("0");

    const inertCases = [
      {
        name: "disabled",
        template: html`
          <lr-pagination
            total="50"
            page="2"
            href-template="/products?page={page}"
            disabled
          ></lr-pagination>
        `,
      },
      {
        name: "loading",
        template: html`
          <lr-pagination
            total="50"
            page="2"
            href-template="/products?page={page}"
            loading
          ></lr-pagination>
        `,
      },
    ] as const;

    for (const testCase of inertCases) {
      const el = await pagination(testCase.template);
      const anchors = el.shadowRoot!.querySelectorAll("a");
      expect(anchors.length, `${testCase.name} link branch`).to.be.greaterThan(
        0
      );
      expect(
        el.shadowRoot!.querySelectorAll('a[href], a[tabindex="0"]').length,
        `${testCase.name} tab stops`
      ).to.equal(0);
      expect(
        el
          .shadowRoot!.querySelector('[part~="page-current"]')!
          .hasAttribute("tabindex"),
        `${testCase.name} current tabindex`
      ).to.equal(false);
    }
  });

  it("calls an href-template function only for active valid page targets", async () => {
    const seen: number[] = [];
    const el = await pagination(
      html` <lr-pagination total="50" page="1" with-edges></lr-pagination> `
    );
    el.hrefTemplate = (page: number) => {
      seen.push(page);
      return `/products?page=${page}`;
    };
    await el.updateComplete;

    expect(seen.length).to.be.greaterThan(0);
    expect(
      seen.every(
        (page) => page >= 1 && page <= el.totalPages && page !== el.page
      ),
      "first-page render"
    ).to.equal(true);

    seen.length = 0;
    el.page = el.totalPages;
    await el.updateComplete;
    expect(seen.length).to.be.greaterThan(0);
    expect(
      seen.every(
        (page) => page >= 1 && page <= el.totalPages && page !== el.page
      ),
      "last-page render"
    ).to.equal(true);

    for (const testCase of [
      {
        name: "disabled",
        apply: () => {
          el.disabled = true;
        },
      },
      {
        name: "loading",
        apply: () => {
          el.disabled = false;
          el.loading = true;
        },
      },
      {
        name: "empty",
        apply: () => {
          el.loading = false;
          el.total = 0;
        },
      },
    ]) {
      seen.length = 0;
      testCase.apply();
      await el.updateComplete;
      expect(seen.length, `${testCase.name} callback count`).to.equal(0);
      const anchors = [...el.shadowRoot!.querySelectorAll("a")];
      expect(
        anchors.length,
        `${testCase.name} configured link branch`
      ).to.be.greaterThan(0);
      expect(
        anchors.every((anchor) => !anchor.hasAttribute("href")),
        `${testCase.name} href omission`
      ).to.equal(true);
    }
  });

  it("accepts a function href-template and formats the URL page as a plain integer", async () => {
    const el = await pagination(html`
      <lr-pagination
        locale="ar-EG"
        total="50"
        page-size="10"
        page="1"
      ></lr-pagination>
    `);
    el.hrefTemplate = (page: number) => `#results/${page}`;
    await el.updateComplete;
    const nodes = pageNodes(el);

    expect(nodes[2]!.getAttribute("href")).to.equal("#results/3");
    expect(
      nodes[2]!.textContent!.trim(),
      "the visible label is still localized"
    ).to.equal(new Intl.NumberFormat("ar-EG").format(3));
  });

  it("falls back to buttons when an href-template resolves to an unsafe scheme", async () => {
    const el = await pagination(html`
      <lr-pagination
        total="30"
        page-size="10"
        href-template="javascript:alert({page})"
      ></lr-pagination>
    `);

    const nodes = pageNodes(el);
    expect(nodes.map((node) => node.localName)).to.deep.equal([
      "a",
      "button",
      "button",
    ]);
    expect(
      nodes[0]!.hasAttribute("href"),
      "the inactive current link is not resolved"
    ).to.equal(false);
  });

  it("disables every page control while disabled or loading", async () => {
    const el = await pagination(html`
      <lr-pagination
        total="50"
        page-size="10"
        page="2"
        with-edges
        disabled
      ></lr-pagination>
    `);
    expect(
      [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>("button")].every(
        (button) => button.disabled
      )
    ).to.equal(true);

    el.disabled = false;
    el.hrefTemplate = "/page/{page}";
    await el.updateComplete;
    expect(
      pageNodes(el).every(
        (node) => node.getAttribute("aria-disabled") === "false"
      )
    ).to.equal(true);

    el.loading = true;
    await el.updateComplete;
    expect(
      pageNodes(el).every(
        (node) => node.getAttribute("aria-disabled") === "true"
      )
    ).to.equal(true);
    expect(pageNodes(el).some((node) => node.hasAttribute("href"))).to.equal(
      false
    );
  });

  it("keeps every numbered control at the shared hit-area floor in every size", async () => {
    for (const size of ["xs", "s", "m", "l", "xl"] as const) {
      const el = await pagination(
        html`<lr-pagination
          size=${size}
          total="50"
          page-size="10"
          with-edges
        ></lr-pagination>`
      );
      for (const node of [
        ...pageNodes(el),
        el.shadowRoot!.querySelector('[part~="first-button"]') as HTMLElement,
        el.shadowRoot!.querySelector('[part~="last-button"]') as HTMLElement,
      ]) {
        const box = node.getBoundingClientRect();
        expect(
          box.width,
          `${size} ${node.getAttribute("part")}`
        ).to.be.at.least(36);
        expect(
          box.height,
          `${size} ${node.getAttribute("part")}`
        ).to.be.at.least(36);
      }
    }
  });

  it("formats every page number with the effective locale", async () => {
    const el = await pagination(html`
      <lr-pagination
        locale="ar-EG"
        total="30"
        page-size="10"
        page="2"
      ></lr-pagination>
    `);
    const arabic = new Intl.NumberFormat("ar-EG");

    expect(pageLabels(el)).to.deep.equal([
      arabic.format(1),
      arabic.format(2),
      arabic.format(3),
    ]);
  });

  it("localizes the edge-control names through .strings", async () => {
    const el = await pagination(html`
      <lr-pagination
        total="50"
        page-size="10"
        page="3"
        with-edges
        .strings=${{
          paginationFirstPage: "Première page",
          paginationLastPage: "Dernière page",
        }}
      ></lr-pagination>
    `);

    expect(
      el
        .shadowRoot!.querySelector('[part~="first-button"]')!
        .getAttribute("aria-label")
    ).to.equal("Première page");
    expect(
      el
        .shadowRoot!.querySelector('[part~="last-button"]')!
        .getAttribute("aria-label")
    ).to.equal("Dernière page");
  });

  it("mirrors the edge-control glyphs under RTL", async () => {
    const ltr = await pagination(
      html`
        <lr-pagination total="50" page-size="10" with-edges></lr-pagination>
      `
    );
    const rtl = await pagination(html`
      <lr-pagination
        dir="rtl"
        total="50"
        page-size="10"
        with-edges
      ></lr-pagination>
    `);

    expect(
      getComputedStyle(
        ltr.shadowRoot!.querySelector('[part="first-icon"]') as HTMLElement
      ).transform
    ).to.not.equal(
      getComputedStyle(
        rtl.shadowRoot!.querySelector('[part="first-icon"]') as HTMLElement
      ).transform
    );
  });

  it("renders the compact layout as previous/next around the page-jump field", async () => {
    const el = await compactPagination();

    expect(
      el.shadowRoot!.querySelectorAll('[part="page-input"]').length
    ).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="pages"]').length).to.equal(
      0
    );
    expect(el.shadowRoot!.querySelectorAll('[part~="page"]').length).to.equal(
      0
    );
    expect(
      el.shadowRoot!.querySelectorAll('[part~="next-button"]').length
    ).to.equal(1);
  });

  it("keeps compact previous/next and edge controls in link mode, including inactive boundaries", async () => {
    const firstPage = await pagination(html`
      <lr-pagination
        format="compact"
        total="50"
        page-size="10"
        page="1"
        with-edges
        href-template="/p/{page}"
      ></lr-pagination>
    `);
    const first = firstPage.shadowRoot!.querySelector(
      '[part~="first-button"]'
    ) as HTMLAnchorElement;
    const previous = firstPage.shadowRoot!.querySelector(
      '[part~="previous-button"]'
    ) as HTMLAnchorElement;
    const next = firstPage.shadowRoot!.querySelector(
      '[part~="next-button"]'
    ) as HTMLAnchorElement;
    const last = firstPage.shadowRoot!.querySelector(
      '[part~="last-button"]'
    ) as HTMLAnchorElement;

    expect(first.localName).to.equal("a");
    expect(first.hasAttribute("href")).to.equal(false);
    expect(first.getAttribute("aria-disabled")).to.equal("true");
    expect(previous.localName).to.equal("a");
    expect(previous.hasAttribute("href")).to.equal(false);
    expect(previous.getAttribute("aria-disabled")).to.equal("true");
    expect(next.getAttribute("href")).to.equal("/p/2");
    expect(last.getAttribute("href")).to.equal("/p/5");
    expect(firstPage.shadowRoot!.querySelector('[part="page-input"]') !== null)
      .to.be.true;
    expect(firstPage.shadowRoot!.querySelector('[part="pages"]') === null).to.be
      .true;

    const lastPage = await pagination(html`
      <lr-pagination
        format="compact"
        total="50"
        page-size="10"
        page="5"
        with-edges
        href-template="/p/{page}"
      ></lr-pagination>
    `);
    expect(
      lastPage
        .shadowRoot!.querySelector('[part~="first-button"]')!
        .getAttribute("href")
    ).to.equal("/p/1");
    expect(
      lastPage
        .shadowRoot!.querySelector('[part~="previous-button"]')!
        .getAttribute("href")
    ).to.equal("/p/4");
    expect(
      lastPage
        .shadowRoot!.querySelector('[part~="next-button"]')!
        .hasAttribute("href")
    ).to.equal(false);
    expect(
      lastPage
        .shadowRoot!.querySelector('[part~="last-button"]')!
        .hasAttribute("href")
    ).to.equal(false);
  });

  it("normalizes foreign format values to the standard behavior and reflected property value", async () => {
    const el = await pagination(
      html`<lr-pagination format="unknown" total="50"></lr-pagination>`
    );

    expect(el.format).to.equal("standard");
    expect(el.shadowRoot!.querySelector('[part="pages"]') !== null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="page-input"]') === null).to.be
      .true;

    (el as unknown as { format: string }).format = "also-unknown";
    await el.updateComplete;
    expect(el.format).to.equal("standard");
    expect(el.getAttribute("format")).to.equal("standard");
  });

  it("is accessible as a populated page list, as links, and in the compact layout", async () => {
    const standard = await pagination(html`
      <lr-pagination
        total="200"
        page-size="10"
        page="10"
        with-edges
        with-summary
      ></lr-pagination>
    `);
    expect(
      standard.shadowRoot!.querySelectorAll('[part~="ellipsis"]').length
    ).to.be.greaterThan(0);
    await expect(standard).to.be.accessible();

    const links = await pagination(html`
      <lr-pagination
        total="200"
        page-size="10"
        page="10"
        href-template="/p/{page}"
      ></lr-pagination>
    `);
    await expect(links).to.be.accessible();

    await expect(await compactPagination()).to.be.accessible();
  });

  describe("appearance", () => {
    async function appearanceFixture(
      appearance?: string
    ): Promise<LyraPagination> {
      return pagination(html`
        <lr-pagination
          total="50"
          page-size="10"
          page="2"
          appearance=${appearance ?? "outlined"}
        ></lr-pagination>
      `);
    }

    it("defaults to outlined: a bordered control on the surface", async () => {
      const el = await appearanceFixture();
      expect(el.appearance).to.equal("outlined");
      const page = pageNodes(el)[0]!;
      expect(getComputedStyle(page).borderTopStyle).to.equal("solid");
      expect(getComputedStyle(page).borderTopColor).to.equal(
        resolvedInShadow(
          el,
          "border-color: var(--lr-color-border)",
          "border-top-color"
        )
      );
      expect(getComputedStyle(page).backgroundColor).to.equal(
        resolvedInShadow(
          el,
          "background: var(--lr-color-surface)",
          "background-color"
        )
      );
    });

    it("strips both the fill and the border for plain, and keeps the border for filled-outlined", async () => {
      const plain = await appearanceFixture("plain");
      expect(getComputedStyle(pageNodes(plain)[0]!).backgroundColor).to.equal(
        "rgba(0, 0, 0, 0)"
      );
      expect(getComputedStyle(pageNodes(plain)[0]!).borderTopColor).to.equal(
        "rgba(0, 0, 0, 0)"
      );

      const filled = await appearanceFixture("filled");
      expect(getComputedStyle(pageNodes(filled)[0]!).borderTopColor).to.equal(
        "rgba(0, 0, 0, 0)"
      );
      expect(
        getComputedStyle(pageNodes(filled)[0]!).backgroundColor
      ).to.not.equal("rgba(0, 0, 0, 0)");

      const filledOutlined = await appearanceFixture("filled-outlined");
      expect(
        getComputedStyle(pageNodes(filledOutlined)[0]!).borderTopColor
      ).to.not.equal("rgba(0, 0, 0, 0)");
      expect(
        getComputedStyle(pageNodes(filledOutlined)[0]!).backgroundColor
      ).to.equal(getComputedStyle(pageNodes(filled)[0]!).backgroundColor);
    });

    it("keeps the current page a solid brand chip in every appearance, accent included", async () => {
      for (const appearance of [
        "accent",
        "filled",
        "outlined",
        "filled-outlined",
        "plain",
      ]) {
        const el = await appearanceFixture(appearance);
        const current = el.shadowRoot!.querySelector(
          '[part~="page-current"]'
        ) as HTMLElement;
        const other = pageNodes(el)[0]!;
        expect(getComputedStyle(current).backgroundColor, appearance).to.equal(
          resolvedInShadow(
            el,
            "background: var(--lr-color-brand)",
            "background-color"
          )
        );
        expect(
          getComputedStyle(current).backgroundColor,
          appearance
        ).to.not.equal(getComputedStyle(other).backgroundColor);
      }
    });

    it("tints the resting controls for accent without erasing the current-page chip", async () => {
      const accent = await appearanceFixture("accent");
      const outlined = await appearanceFixture("outlined");
      expect(
        getComputedStyle(pageNodes(accent)[0]!).backgroundColor
      ).to.not.equal(getComputedStyle(pageNodes(outlined)[0]!).backgroundColor);
    });
  });
});

it("exposes the numbered pages as a real list", async () => {
  const el = await pagination(
    html` <lr-pagination total="200" page-size="10" page="10"></lr-pagination> `
  );
  const list = el.shadowRoot!.querySelector('[part="pages"]') as HTMLElement;

  // list-style: none strips list semantics in some engines, so the roles are explicit.
  expect(list.localName).to.equal("ul");
  expect(list.getAttribute("role")).to.equal("list");
  for (const item of list.querySelectorAll(":scope > li")) {
    expect(item.getAttribute("role")).to.equal("listitem");
  }
});

it("wraps a long page list into a narrow allocation instead of overflowing it", async () => {
  const el = await pagination(html`
    <lr-pagination
      style="inline-size: 18rem"
      total="4000"
      page-size="20"
      page="87"
      with-edges
      with-summary
    ></lr-pagination>
  `);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  expect(
    el.shadowRoot!.querySelectorAll('[part~="page"]').length
  ).to.be.greaterThan(4);
  expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
});

describe("the shared size ladder", () => {
  const baseFontSize = async (size: string): Promise<string> => {
    const el = await pagination(
      html`<lr-pagination
        size=${size}
        total="95"
        page-size="10"
      ></lr-pagination>`
    );
    return getComputedStyle(
      el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement
    ).fontSize;
  };

  it("accepts the Web Awesome / Shoelace spellings as exact synonyms of s/m/l", async () => {
    expect(await baseFontSize("s")).to.equal(await baseFontSize("small"));
    expect(await baseFontSize("m")).to.equal(await baseFontSize("medium"));
    expect(await baseFontSize("l")).to.equal(await baseFontSize("large"));
  });

  it("carries the full six-step ladder, 2xs included, with every step distinct from the default", async () => {
    const medium = await baseFontSize("m");
    for (const size of ["2xs", "xs", "s", "l", "xl"] as const) {
      expect(await baseFontSize(size), size).to.not.equal(medium);
    }
  });

  it("keeps every control at the shared hit-area floor even at the smallest new tier", async () => {
    const el = await pagination(
      html`<lr-pagination
        size="2xs"
        total="95"
        page-size="10"
        with-edges
      ></lr-pagination>`
    );
    for (const part of [
      "first-button",
      "previous-button",
      "next-button",
      "last-button",
    ]) {
      const button = el.shadowRoot!.querySelector(
        `[part~="${part}"]`
      ) as HTMLElement;
      expect(button.getBoundingClientRect().width, part).to.be.at.least(36);
      expect(button.getBoundingClientRect().height, part).to.be.at.least(36);
    }
  });

  it("keeps interactive ellipses and the compact page field at the shared hit-area floor", async () => {
    const paged = await pagination(html`
      <lr-pagination
        size="2xs"
        total="950"
        page-size="10"
        page="48"
      ></lr-pagination>
    `);
    for (const ellipsis of paged.shadowRoot!.querySelectorAll<HTMLElement>(
      '[part~="ellipsis"]'
    )) {
      const box = ellipsis.getBoundingClientRect();
      expect(box.width, "ellipsis width").to.be.at.least(36);
      expect(box.height, "ellipsis height").to.be.at.least(36);
    }

    const compact = await pagination(html`
      <lr-pagination
        size="2xs"
        format="compact"
        total="950"
        page-size="10"
        page="48"
      ></lr-pagination>
    `);
    const field = compact.shadowRoot!.querySelector<HTMLElement>(
      '[part="page-input"]'
    )!;
    const box = field.getBoundingClientRect();
    expect(box.width, "page input width").to.be.at.least(36);
    expect(box.height, "page input height").to.be.at.least(36);
  });
});

describe("Web Awesome navigation surface", () => {
  it("defaults page/page-size exactly and derives the matching page count", async () => {
    const el = await pagination(
      html`<lr-pagination total="95"></lr-pagination>`
    );
    expect(el.page).to.equal(1);
    expect(el.pageSize).to.equal(10);
    expect(el.totalPages).to.equal(10);
    expect(el.withoutNav).to.be.false;
    expect(el.hideSinglePage).to.be.false;
  });

  it("emits a cancelable before-change with pageSize and suppresses the request when vetoed", async () => {
    const el = await pagination(
      html`<lr-pagination total="95"></lr-pagination>`
    );
    let changed = 0;
    el.addEventListener("lr-page-change", () => changed++);
    el.addEventListener("lr-before-page-change", (event) =>
      event.preventDefault()
    );
    const before = oneEvent(el, "lr-before-page-change");

    (
      el.shadowRoot!.querySelector('[part~="next-button"]') as HTMLButtonElement
    ).click();
    const event = await before;
    await el.updateComplete;
    expect(event.cancelable).to.be.true;
    expect(event.detail).to.deep.equal({ page: 2, pageSize: 10, offset: 10 });
    expect(Object.isFrozen(event.detail)).to.equal(true);
    expect(changed).to.equal(0);
    expect(el.page).to.equal(1);
  });

  it("emits fresh frozen detail snapshots for the before and accepted page requests", async () => {
    const el = await pagination(
      html`<lr-pagination total="950"></lr-pagination>`
    );
    const details: Array<{ page: number; pageSize: number }> = [];
    el.addEventListener("lr-before-page-change", (event) => {
      details.push(event.detail);
      el.pageSize = 100;
    });
    el.addEventListener("lr-page-change", (event) =>
      details.push(event.detail)
    );

    (
      el.shadowRoot!.querySelector('[part~="next-button"]') as HTMLButtonElement
    ).click();

    expect(details).to.have.length(2);
    expect(details[0]).to.deep.equal({ page: 2, pageSize: 10, offset: 10 });
    expect(details[1]).to.deep.equal({ page: 2, pageSize: 10, offset: 10 });
    expect(details[0] === details[1]).to.equal(false);
    expect(details.every(Object.isFrozen)).to.equal(true);
  });

  it("without-nav removes only previous/next and hide-single-page renders nothing", async () => {
    const withoutNav = await pagination(
      html` <lr-pagination total="50" without-nav with-edges></lr-pagination> `
    );
    expect(
      withoutNav.shadowRoot!.querySelector('[part~="previous-button"]') == null
    ).to.be.true;
    expect(
      withoutNav.shadowRoot!.querySelector('[part~="next-button"]') == null
    ).to.be.true;
    expect(withoutNav.shadowRoot!.querySelector('[part~="first-button"]')).to
      .exist;
    expect(withoutNav.shadowRoot!.querySelector('[part~="page"]')).to.exist;

    const single = await pagination(
      html` <lr-pagination total="5" hide-single-page></lr-pagination> `
    );
    expect(single.shadowRoot!.querySelector("nav") == null).to.equal(true);
  });

  it("projects all four custom icon slots without replacing accessible button names", async () => {
    const el = await pagination(html`<lr-pagination
      total="50"
      page="3"
      with-edges
    >
      <span slot="first-icon">first</span>
      <span slot="previous-icon">previous</span>
      <span slot="next-icon">next</span>
      <span slot="last-icon">last</span>
    </lr-pagination>`);
    for (const name of ["first", "previous", "next", "last"]) {
      const icon = el.shadowRoot!.querySelector(`[part="${name}-icon"]`)!;
      const slot = icon.querySelector("slot") as HTMLSlotElement;
      expect(slot.assignedElements()).to.have.length(1);
      expect(
        el
          .shadowRoot!.querySelector(`[part~="${name}-button"]`)!
          .getAttribute("aria-label")
      )
        .to.be.a("string")
        .and.not.equal("");
    }
  });

  it("renders every link-mode navigation control through href-template", async () => {
    const el = await pagination(html`
      <lr-pagination
        total="50"
        page="2"
        with-edges
        href-template="/results?page={page}"
      ></lr-pagination>
    `);
    const expected = new Map([
      ["first-button", "/results?page=1"],
      ["previous-button", "/results?page=1"],
      ["next-button", "/results?page=3"],
      ["last-button", "/results?page=5"],
    ]);
    for (const [part, href] of expected) {
      const control = el.shadowRoot!.querySelector(
        `[part~="${part}"]`
      ) as HTMLAnchorElement;
      expect(control.localName).to.equal("a");
      expect(control.getAttribute("href")).to.equal(href);
      expect(control.part.contains("button")).to.be.true;
    }
  });

  it("puts the shared button part on pages, ellipses, and navigation and label on compact output", async () => {
    const standard = await pagination(
      html` <lr-pagination total="200" page="10" with-edges></lr-pagination> `
    );
    const controls = [
      ...standard.shadowRoot!.querySelectorAll<HTMLElement>('[part~="button"]'),
    ];
    expect(controls.length).to.be.greaterThan(8);
    expect(controls.some((control) => control.part.contains("ellipsis"))).to.be
      .true;
    expect(controls.every((control) => control.matches("button, a"))).to.be
      .true;

    const compact = await compactPagination();
    const label = compact.shadowRoot!.querySelector(
      '[part~="label"]'
    ) as HTMLElement;
    expect(label.part.contains("page-field")).to.be.true;
  });

  it("is accessible with interactive ellipses, custom icons, and an RTL link surface", async () => {
    const el = await pagination(html`<lr-pagination
      dir="rtl"
      label="Search result pages"
      total="200"
      page="10"
      with-edges
      href-template="/results?page={page}"
    >
      <span slot="previous-icon" aria-hidden="true">→</span>
      <span slot="next-icon" aria-hidden="true">←</span>
    </lr-pagination>`);
    await expect(el).to.be.accessible();
  });
});

describe("page-input pointer feedback", () => {
  async function themed(): Promise<LyraPagination> {
    const wrapper = (await fixture(html`
      <div
        style="
          --lr-pagination-hover-bg: rgb(9, 121, 5);
          --lr-pagination-hover-border-color: rgb(1, 2, 3);
          --lr-pagination-active-bg: rgb(0, 51, 102);
          --lr-pagination-active-border-color: rgb(4, 5, 6);
        "
      >
        <lr-pagination
          format="compact"
          total="95"
          page-size="10"
        ></lr-pagination>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-pagination") as LyraPagination;
    await el.updateComplete;
    return el;
  }

  async function moveMouseTo(target: HTMLElement): Promise<void> {
    target.scrollIntoView({ block: "center", inline: "center" });
    const rect = target.getBoundingClientRect();
    await sendMouse({
      type: "move",
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
  }

  it("tints the compact page input while it is hovered", async function () {
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    const el = await themed();
    const input = el.shadowRoot!.querySelector(
      '[part="page-input"]'
    ) as HTMLElement;
    expect(input != null, "expected a compact page input").to.equal(true);

    try {
      await resetMouse();
      await moveMouseTo(input);
      await waitUntil(() => {
        const style = getComputedStyle(input);
        return (
          style.backgroundColor === "rgb(9, 121, 5)" &&
          style.borderTopColor === "rgb(1, 2, 3)"
        );
      }, "the hovered page input never painted the hover fill/border");
    } finally {
      await resetMouse();
    }
  });

  it("deepens the compact page input while it is held", async function () {
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    const el = await themed();
    const input = el.shadowRoot!.querySelector(
      '[part="page-input"]'
    ) as HTMLElement;

    try {
      await resetMouse();
      await moveMouseTo(input);
      await sendMouse({ type: "down" });
      await waitUntil(() => {
        const style = getComputedStyle(input);
        return (
          style.backgroundColor === "rgb(0, 51, 102)" &&
          style.borderTopColor === "rgb(4, 5, 6)"
        );
      }, "the held page input never painted the pressed fill/border");
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }
  });

  it("keeps the invalid border on a hovered out-of-range page input", async function () {
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    const el = await themed();
    el.style.setProperty("--lr-pagination-invalid-border-color", "rgb(7, 8, 9)");
    const input = el.shadowRoot!.querySelector(
      '[part="page-input"]'
    ) as HTMLInputElement;
    input.value = "999";
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(input.getAttribute("aria-invalid")).to.equal("true");

    try {
      await resetMouse();
      await moveMouseTo(input);
      await waitUntil(
        () => getComputedStyle(input).backgroundColor === "rgb(9, 121, 5)",
        "the hovered invalid page input never painted the hover fill"
      );
      expect(getComputedStyle(input).borderTopColor).to.equal("rgb(7, 8, 9)");
    } finally {
      await resetMouse();
    }
  });
});

describe("lr-pagination activation event", () => {
  it("fires lr-activate without lr-page-change when the current page button is clicked again", async () => {
    const el = await pagination();
    el.page = 3;
    await el.updateComplete;
    let changeCount = 0;
    let beforeCount = 0;
    el.addEventListener("lr-page-change", () => changeCount++);
    el.addEventListener("lr-before-page-change", () => beforeCount++);
    const current = el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part~="page-current"]'
    )!;
    setTimeout(() => current.click());
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: 3 });
    expect(el.page).to.equal(3);
    expect(changeCount, "re-requesting the current page is not a change").to.equal(0);
    expect(beforeCount, "and proposes no change either").to.equal(0);
  });

  it("fires lr-activate when Enter re-commits the current page in the jump field", async () => {
    const el = await pagination(
      html`<lr-pagination total="95" page-size="10" format="compact"></lr-pagination>`
    );
    el.page = 4;
    await el.updateComplete;
    let changeCount = 0;
    el.addEventListener("lr-page-change", () => changeCount++);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>(
      '[part="page-input"]'
    )!;
    input.value = "4";
    setTimeout(() =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        })
      )
    );
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: 4 });
    expect(changeCount, "re-entering the current page is not a change").to.equal(0);
  });

  it("emits lr-page-change before lr-activate for a moving request, and bubbles composed and uncancelable", async () => {
    const el = await pagination();
    const order: string[] = [];
    const flags: Array<Record<string, boolean>> = [];
    el.addEventListener("lr-before-page-change", () =>
      order.push("lr-before-page-change")
    );
    el.addEventListener("lr-page-change", () => order.push("lr-page-change"));
    const documentListener = (e: Event): void => {
      order.push("lr-activate");
      flags.push({
        bubbles: e.bubbles,
        cancelable: e.cancelable,
        composed: e.composed,
      });
    };
    document.addEventListener("lr-activate", documentListener);
    try {
      const buttons = [
        ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="page"]'),
      ];
      buttons.find((button) => button.textContent?.trim() === "2")!.click();
      await el.updateComplete;
    } finally {
      document.removeEventListener("lr-activate", documentListener);
    }
    expect(order).to.deep.equal([
      "lr-before-page-change",
      "lr-page-change",
      "lr-activate",
    ]);
    expect(flags).to.deep.equal([
      { bubbles: true, cancelable: false, composed: true },
    ]);
  });

  it("stays silent for a vetoed request, an out-of-range request and a programmatic page assignment", async () => {
    const el = await pagination();
    let activateCount = 0;
    el.addEventListener("lr-activate", () => activateCount++);
    el.addEventListener("lr-before-page-change", (e) => e.preventDefault());
    const buttons = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="page"]'),
    ];
    buttons.find((button) => button.textContent?.trim() === "2")!.click();
    await el.updateComplete;
    expect(el.page, "the veto held").to.equal(1);
    expect(activateCount, "a vetoed request activates nothing").to.equal(0);

    el.shadowRoot!
      .querySelector<HTMLButtonElement>('[part~="previous"]')
      ?.click();
    await el.updateComplete;
    expect(activateCount, "previous on page 1 is out of range").to.equal(0);

    el.page = 5;
    await el.updateComplete;
    expect(el.page, "the assignment still lands").to.equal(5);
    expect(
      activateCount,
      "a host writing `page` is not a user activation"
    ).to.equal(0);
  });
});

// The current page's hover and press used to paint from brand and a transparent border, ignoring a
// themed current chip, so it read as a different state under the pointer. Unset pointer hooks now
// start from the current-page tokens.
describe("lr-pagination current page under the pointer", () => {
  it("keeps the themed current background and border when hovered and pressed", async () => {
    const el = (await fixture(html`
      <lr-pagination data-lr-theme-scope
        total="95"
        page-size="10"
        page="2"
        style="--lr-transition-fast: 0s; --lr-pagination-current-bg: rgb(200, 0, 0); --lr-pagination-current-border-color: rgb(0, 150, 0);"
      ></lr-pagination>
    `)) as LyraPagination;
    await el.updateComplete;
    const current = el.shadowRoot!.querySelector<HTMLElement>('[part~="page-current"]')!;
    current.scrollIntoView();
    const probe = document.createElement("span");
    probe.style.backgroundColor =
      "color-mix(in oklab, rgb(200, 0, 0), var(--lr-color-mix-partner) var(--lr-color-mix-active))";
    el.shadowRoot!.append(probe);
    const pressedBg = getComputedStyle(probe).backgroundColor;
    probe.remove();
    try {
      await hoverUntilMatched(current, "the current page never reported :hover");
      await waitUntil(() => {
        const style = getComputedStyle(current);
        return style.backgroundColor === "rgb(200, 0, 0)" && style.borderTopColor === "rgb(0, 150, 0)";
      }, "hovering the current page replaced its themed paint");
      await sendMouse({ type: "down" });
      await waitUntil(() => {
        const style = getComputedStyle(current);
        return (
          current.matches(":active") &&
          style.backgroundColor === pressedBg &&
          style.borderTopColor === "rgb(0, 150, 0)"
        );
      }, "pressing the current page did not start from its themed paint");
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }
  });
});

it('repairs a foreign format token written on a mounted standard pager', async () => {
  const el = await fixture<LyraPagination>(html`<lr-pagination total="50" format="standard"></lr-pagination>`);
  el.setAttribute('format', 'tiny');
  await el.updateComplete;
  expect(el.getAttribute('format')).to.equal('standard');
});

it('takes the summary noun from the plural `items` message by total, and `item-label` wins', async () => {
  const el = await pagination(html`<lr-pagination total="1" page-size="10" with-summary .strings=${{ items: { one: 'record', other: 'records' } }}></lr-pagination>`);
  const summary = () => el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim();
  expect(summary()).to.equal('1–1 of 1 record');
  el.total = 5;
  await el.updateComplete;
  expect(summary()).to.equal('1–5 of 5 records');
  el.itemLabel = 'rows';
  await el.updateComplete;
  expect(summary()).to.equal('1–5 of 5 rows');
});

describe('compact page field gap', () => {
  const field = (el: LyraPagination) => el.shadowRoot!.querySelector<HTMLElement>('[part~="page-field"]')!;
  const input = (el: LyraPagination) => el.shadowRoot!.querySelector<HTMLElement>('[part="page-input"]')!;
  const count = (el: LyraPagination) => el.shadowRoot!.querySelector<HTMLElement>('[part="page-count"]')!;
  /** Inline distance from the input's trailing edge to the count's leading edge, in either direction. */
  const spacing = (el: LyraPagination, rtl: boolean): number => {
    const a = input(el).getBoundingClientRect();
    const b = count(el).getBoundingClientRect();
    return rtl ? a.left - b.right : b.left - a.right;
  };

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`separates the page input from the page count by a default gap (${dir})`, async () => {
      const el = await compactPagination(html`<lr-pagination dir=${dir} format="compact" total="95" page-size="10"></lr-pagination>`);
      const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
      expect(getComputedStyle(field(el)).columnGap).to.equal(`${0.125 * rootPx}px`);
      expect(spacing(el, dir === 'rtl')).to.be.closeTo(0.125 * rootPx, 0.5);
    });

    it(`retunes the gap through --lr-pagination-page-field-gap (${dir})`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div style="--lr-pagination-page-field-gap: 7px"><lr-pagination dir=${dir} format="compact" total="95" page-size="10"></lr-pagination></div>`);
      const el = wrapper.querySelector('lr-pagination') as LyraPagination;
      await el.updateComplete;
      expect(getComputedStyle(field(el)).columnGap).to.equal('7px');
      expect(spacing(el, dir === 'rtl')).to.be.closeTo(7, 0.5);
    });
  }
});

it('keeps its hidden page mirror inside an unpositioned ancestor scrollport', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="max-block-size: 200px; overflow: auto; inline-size: 320px; max-inline-size: 100%">
      <div style="block-size: 1600px"></div>
      <lr-pagination total="100" page-size="10"></lr-pagination>
    </div>
  `);
  const el = wrapper.querySelector<LyraPagination>('lr-pagination')!;
  await el.updateComplete;
  const mirror = el.shadowRoot!.querySelector<HTMLElement>('[part="live-region"]')!;
  const documentLimit = Math.max(innerHeight, Math.ceil(wrapper.getBoundingClientRect().bottom + scrollY) + 20);
  expect(wrapper.scrollHeight).to.be.greaterThan(wrapper.clientHeight);
  expect(document.documentElement.scrollHeight, 'hidden mirror must not extend the outer page').to.be.at.most(documentLimit);
  expect(mirror.getAttribute('aria-hidden')).to.equal('true');
  expect(mirror.hasAttribute('aria-live')).to.equal(false);
  wrapper.scrollTop = wrapper.scrollHeight;
  const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
  el.addEventListener('lr-page-change', (event) => { el.page = event.detail.page; });
  await focusByKeyboard(next);
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  await waitUntil(() => sinkTexts('polite').some((text) => text.includes('Page 2')));
  expect(el.page).to.equal(2);
  expect(document.documentElement.scrollHeight).to.be.at.most(documentLimit);
});
