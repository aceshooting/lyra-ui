import { sinkTexts } from '../../../../test/announcements.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-pagination.js';
import type { LyraPagination } from '../../lr-pagination.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../../translations/pl/shared.js';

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

  it('disables next at the highest requestable page even with an unknown total', async () => {
    const el = await pagination(html`<lr-pagination total="-1" .page=${Number.MAX_SAFE_INTEGER}></lr-pagination>`);
    const next = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
    expect(next().disabled).to.equal(true);
    el.page = Number.MAX_SAFE_INTEGER - 1;
    await el.updateComplete;
    expect(next().disabled).to.equal(false);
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
