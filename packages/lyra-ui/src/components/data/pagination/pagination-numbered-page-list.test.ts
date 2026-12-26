import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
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
    expect(el.withoutSinglePage).to.be.false;
    expect(el.hideSinglePage).to.be.false;
    expect(el.hasAttribute('without-single-page')).to.equal(false);
    expect(el.hasAttribute('hide-single-page')).to.equal(false);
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

  it('without-nav removes only previous/next and without-single-page renders nothing while keeping deprecated hide-single-page working', async () => {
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

    const usage = [{ tag: 'lr-pagination', kind: 'property', name: 'hideSinglePage' }] as const;
    const canonicalWarnings = await captureDeprecationWarnings(usage, async () => {
      const single = await pagination(
        html` <lr-pagination total="5" without-single-page></lr-pagination> `
      );
      expect(single.shadowRoot!.querySelector('nav') == null).to.equal(true);
      expect([single.withoutSinglePage, single.hideSinglePage]).to.deep.equal([true, true]);
      expect([single.hasAttribute('without-single-page'), single.hasAttribute('hide-single-page')]).to.deep.equal([true, false]);
      single.withoutSinglePage = false;
      await single.updateComplete;
      expect(single.shadowRoot!.querySelector('nav') !== null).to.equal(true);
      expect([single.hideSinglePage, single.hasAttribute('without-single-page'), single.hasAttribute('hide-single-page')]).to.deep.equal([false, false, false]);
    });
    expect(canonicalWarnings.length).to.equal(0);

    const aliasWarnings = await captureDeprecationWarnings(usage, async () => {
      const legacy = await pagination(
        html` <lr-pagination total="5" hide-single-page></lr-pagination> `
      );
      expect([legacy.withoutSinglePage, legacy.hasAttribute('without-single-page')]).to.deep.equal([true, true]);
      expect(legacy.shadowRoot!.querySelector('nav') === null).to.equal(true);
      legacy.withoutSinglePage = false;
      await legacy.updateComplete;
      expect([legacy.hideSinglePage, legacy.shadowRoot!.querySelector('nav') !== null]).to.deep.equal([false, true]);
      legacy.hideSinglePage = true;
      await legacy.updateComplete;
      expect([legacy.withoutSinglePage, legacy.shadowRoot!.querySelector('nav') === null]).to.deep.equal([true, true]);
    });
    expect(aliasWarnings.length).to.equal(1);
    expect(aliasWarnings[0]!.message).to.contain('without-single-page');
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
