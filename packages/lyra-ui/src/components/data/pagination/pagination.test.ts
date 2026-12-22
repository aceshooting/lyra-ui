import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-pagination.js';
import type { LyraNumberInput } from '../../forms/input/number-input.class.js';
import type { LyraPagination } from '../../lr-pagination.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../../translations/pl/shared.js';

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

it('normalizes reflected size and appearance attributes on removal and bogus tokens while preserving aliases', async () => {
  const el = await fixture<LyraPagination>(html`<lr-pagination size="small" appearance="filled" total="50"></lr-pagination>`);
  expect(el.size).to.equal('small');
  expect(el.appearance).to.equal('filled');

  el.removeAttribute('size');
  el.removeAttribute('appearance');
  await el.updateComplete;
  expect(el.size).to.equal('m');
  expect(el.appearance).to.equal('outlined');

  el.setAttribute('size', 'huge');
  el.setAttribute('appearance', 'bogus');
  await el.updateComplete;
  expect(el.size).to.equal('m');
  expect(el.getAttribute('size')).to.equal('m');
  expect(el.appearance).to.equal('outlined');
  expect(el.getAttribute('appearance')).to.equal('outlined');
});
