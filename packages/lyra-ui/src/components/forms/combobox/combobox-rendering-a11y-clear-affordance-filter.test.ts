import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-option.js';
import '../../lr-input.js';
import '../../lr-select.js';
import '../../lr-button.js';
import '../../lr-token-input.js';
import '../../lr-color-picker.js';
import '../../lr-segmented.js';
import type { ComboboxFilterDetail, LyraCombobox } from '../../lr-combobox.js';
import { resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import { roundedCenterOf as center } from '../../../../test/geometry.js';
import { basic, typeQuery } from '../../../../test/combobox-rendering-a11y-fixtures.js';

describe("size", () => {
  // Locked to literal pixels rather than to each other: adopting the shared form-control ladder
  // moved where these numbers are DECLARED, and the whole point is that it did not move the
  // numbers. A relative assertion would have passed either way.
  const TIER_HEIGHTS: ReadonlyArray<readonly [string, string]> = [
    ["2xs", "20px"],
    ["xs", "24px"],
    ["s", "32px"],
    ["m", "36px"],
    ["l", "40px"],
    ["xl", "56px"],
  ];

  it("renders the shared trigger height at every tier", async () => {
    for (const [size, px] of TIER_HEIGHTS) {
      const el = await fixture(
        html`<lr-combobox size=${size} label="Tags"></lr-combobox>`
      );
      const trigger = el.shadowRoot!.querySelector(
        '[part="combobox"]'
      ) as HTMLElement;
      expect(
        getComputedStyle(trigger).minBlockSize,
        `min-block-size at size=${size}`
      ).to.equal(px);
    }
  });

  it("renders the laid-out trigger box at the ladder floor, not the ambient font metrics, at every tier", async () => {
    // Deliberately the SAME six numbers TIER_HEIGHTS asserts as the min-block-size floor: the
    // trigger's laid-out height must be decided by the floor at every tier, never by its own
    // content. Content wins only if the search input's text box plus this row's block padding plus
    // its border outgrows the floor, and that text box is `line-height: normal` -- a metric of
    // whatever font family system-ui resolves to on the machine running the test. xs used to read
    // 25 for exactly that reason, which made the assertion a fingerprint of one machine's installed
    // fonts (a CI runner rendered 24) and left the trigger a pixel taller than the lr-input beside
    // it.
    const expected: ReadonlyArray<readonly [string, number]> = [
      ["2xs", 20],
      ["xs", 24],
      ["s", 32],
      ["m", 36],
      ["l", 40],
      ["xl", 56],
    ];
    for (const [size, px] of expected) {
      const el = await fixture(
        html`<lr-combobox size=${size} label="Tags"></lr-combobox>`
      );
      const trigger = el.shadowRoot!.querySelector(
        '[part="combobox"]'
      ) as HTMLElement;
      expect(
        trigger.getBoundingClientRect().height,
        `laid-out height at size=${size}`
      ).to.equal(px);
    }
  });

  it("scales the clear-button hit-area floor down at compact tiers instead of forcing the full unscaled icon-button-size on every tier", async () => {
    async function triggerHeight(size: string): Promise<number> {
      const el = (await fixture(html`
        <lr-combobox size=${size} label="Tags" clearable>
          <lr-option value="a" selected>Apple</lr-option>
        </lr-combobox>
      `)) as LyraCombobox;
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelector('[part="clear-button"]'),
        `clear button present at size=${size}`
      ).to.not.equal(null);
      return (
        el.shadowRoot!.querySelector('[part="combobox"]') as HTMLElement
      ).getBoundingClientRect().height;
    }
    // Before this fix, [part="clear-button"] forced min-inline/block-size to the unscaled
    // --lr-icon-button-size at every tier: this component's theme resolves that to 42px, so a
    // 2xs/xs/s row (whose own un-clearable height ladder is 20/24/30px) was always forced to 42.
    // Each compact tier's row must now render strictly under that unscaled floor.
    for (const size of ["2xs", "xs", "s"]) {
      expect(
        await triggerHeight(size),
        `size=${size} clear-button row must scale below the unscaled 42px --lr-icon-button-size floor`
      ).to.be.lessThan(42);
    }
  });

  // The invariant sizes.styles.ts actually promises -- "a control of any of those types sits at the
  // same height as its neighbours in a toolbar row at every tier" -- asserted as one row of real
  // neighbours rather than five separate per-component pixel tables. Nothing used to cover it past
  // size="s" (see the size="s" alignment test further down), which is how lr-combobox and
  // lr-token-input drifted 1-7px off the rest of the ladder at xs/l/xl without a red test.
  it("lays every laddered control out at the same height as its toolbar neighbours, at every tier", async () => {
    const SELECTORS: ReadonlyArray<readonly [string, string]> = [
      ["lr-input", "input-wrapper"],
      ["lr-select", "trigger"],
      ["lr-button", "base"],
      ["lr-combobox", "combobox"],
      ["lr-token-input", "input-wrapper"],
    ];
    for (const [size, px] of TIER_HEIGHTS) {
      const root = await fixture(html`
        <div style="display:flex;align-items:center;">
          <lr-input size=${size} aria-label="Input"></lr-input>
          <lr-select size=${size} aria-label="Select"></lr-select>
          <lr-button size=${size}>Go</lr-button>
          <lr-combobox size=${size} aria-label="Combobox"
            ><lr-option value="a">Apple</lr-option></lr-combobox
          >
          <lr-token-input size=${size} aria-label="Tokens"></lr-token-input>
        </div>
      `);
      const heights = SELECTORS.map(([tag, part]) => {
        const box = root
          .querySelector(tag)!
          .shadowRoot!.querySelector(`[part~="${part}"]`) as HTMLElement;
        return box.getBoundingClientRect().height;
      });
      const labelled = SELECTORS.map(([tag], i) => `${tag}=${heights[i]}`).join(
        ", "
      );
      expect(
        new Set(heights).size,
        `size=${size} heights: ${labelled}`
      ).to.equal(1);
      // ...and that one height is the ladder's own floor, not whatever the ambient font happened to
      // push every control to in unison.
      expect(`${heights[0]}px`, `size=${size} ladder floor`).to.equal(px);
    }
  });

  it("accepts the Web Awesome size spellings, rendering small/medium/large as s/m/l", async () => {
    const pairs: ReadonlyArray<readonly [string, string]> = [
      ["small", "s"],
      ["medium", "m"],
      ["large", "l"],
    ];
    for (const [alias, step] of pairs) {
      const aliasEl = await fixture(
        html`<lr-combobox size=${alias} label="Tags"></lr-combobox>`
      );
      const stepEl = await fixture(
        html`<lr-combobox size=${step} label="Tags"></lr-combobox>`
      );
      const box = (el: Element) =>
        el.shadowRoot!.querySelector('[part="combobox"]') as HTMLElement;
      expect(
        getComputedStyle(box(aliasEl)).minBlockSize,
        `min-block-size for ${alias}`
      ).to.equal(getComputedStyle(box(stepEl)).minBlockSize);
      expect(
        getComputedStyle(box(aliasEl)).fontSize,
        `font-size for ${alias}`
      ).to.equal(getComputedStyle(box(stepEl)).fontSize);
      expect(
        box(aliasEl).getBoundingClientRect().height,
        `laid-out height for ${alias}`
      ).to.equal(box(stepEl).getBoundingClientRect().height);
    }
  });

  it("rounds the trigger row to a pill without a ::part() rule", async () => {
    const plain = (await fixture(basic())) as LyraCombobox;
    const pill = (await fixture(html`
      <lr-combobox pill><lr-option value="a">Apple</lr-option></lr-combobox>
    `)) as LyraCombobox;
    const radius = (el: LyraCombobox) =>
      getComputedStyle(
        el.shadowRoot!.querySelector('[part="combobox"]') as HTMLElement
      ).borderStartStartRadius;
    expect(pill.pill).to.be.true;
    expect(pill.getAttribute("pill")).to.equal("");
    expect(radius(pill)).to.not.equal(radius(plain));
    expect(Number.parseFloat(radius(pill))).to.be.greaterThan(
      Number.parseFloat(radius(plain))
    );
  });

  it('defaults to size="m" and reflects the attribute', async () => {
    const el = (await fixture(basic())) as LyraCombobox;
    expect(el.size).to.equal("m");
    expect(el.getAttribute("size")).to.equal("m");
  });

  it('applies size="2xs" with a 20px trigger min-height', async () => {
    const el = await fixture(
      html`<lr-combobox size="2xs" label="Tags"></lr-combobox>`
    );
    const trigger = el.shadowRoot!.querySelector(
      '[part="combobox"]'
    ) as HTMLElement;
    expect(getComputedStyle(trigger).minBlockSize).to.equal("20px");
  });

  it('reflects size="2xs" as a host attribute', async () => {
    const el = (await fixture(
      html`<lr-combobox size="2xs"></lr-combobox>`
    )) as LyraCombobox;
    expect(el.size).to.equal("2xs");
    expect(el.getAttribute("size")).to.equal("2xs");
  });

  it("a non-default size changes the trigger min-block-size", async () => {
    const mEl = (await fixture(basic())) as LyraCombobox;
    const xsEl = (await fixture(html`
      <lr-combobox size="xs">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    const mBox = mEl.shadowRoot!.querySelector(
      '[part="combobox"]'
    ) as HTMLElement;
    const xsBox = xsEl.shadowRoot!.querySelector(
      '[part="combobox"]'
    ) as HTMLElement;
    expect(parseFloat(getComputedStyle(xsBox).minHeight)).to.be.lessThan(
      parseFloat(getComputedStyle(mBox).minHeight)
    );
  });

  it('aligns input, select, combobox, and segmented at size="s" without part overrides', async () => {
    const root = await fixture(html`
      <div style="display:flex;align-items:center;">
        <lr-input size="s" aria-label="Input"></lr-input>
        <lr-select size="s" aria-label="Select"></lr-select>
        <lr-combobox size="s" aria-label="Combobox"
          ><lr-option value="a">Apple</lr-option></lr-combobox
        >
        <lr-segmented
          size="s"
          value="a"
          .items=${[{ value: "a", label: "Alpha" }]}
        ></lr-segmented>
      </div>
    `);
    const input = root
      .querySelector("lr-input")!
      .shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
    const select = root
      .querySelector("lr-select")!
      .shadowRoot!.querySelector('[part="trigger"]') as HTMLElement;
    const combobox = root
      .querySelector("lr-combobox")!
      .shadowRoot!.querySelector('[part="combobox"]') as HTMLElement;
    const segmented = root
      .querySelector("lr-segmented")!
      .shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const heights = [input, select, combobox, segmented].map(
      (element) => element.getBoundingClientRect().height
    );
    expect(
      new Set(heights).size,
      `control heights: ${heights.join(", ")}`
    ).to.equal(1);

    const expand = root
      .querySelector("lr-combobox")!
      .shadowRoot!.querySelector('[part="expand-icon"]') as HTMLElement;
    expect(expand.getAttribute("aria-hidden")).to.equal("true");
    expect(expand.hasAttribute("tabindex")).to.be.false;
    expect(expand.getBoundingClientRect().height).to.be.at.most(
      combobox.getBoundingClientRect().height
    );
  });

  it('the "+N" overflow tag scales its font-size with size', async () => {
    const mEl = (await fixture(html`
      <lr-combobox multiple max-options-visible="0">
        <lr-option value="a" selected>Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    const xsEl = (await fixture(html`
      <lr-combobox multiple max-options-visible="0" size="xs">
        <lr-option value="a" selected>Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    await mEl.updateComplete;
    await xsEl.updateComplete;
    // [part~=] because with max-options-visible="0" the only rendered chip is the overflow tag,
    // which now carries both 'tag' and 'tag-overflow'.
    const mTag = mEl.shadowRoot!.querySelector('[part~="tag"]') as HTMLElement;
    const xsTag = xsEl.shadowRoot!.querySelector('[part~="tag"]') as HTMLElement;
    expect(parseFloat(getComputedStyle(xsTag).fontSize)).to.be.lessThan(
      parseFloat(getComputedStyle(mTag).fontSize)
    );
  });
});

describe("exact-height escape hatch", () => {
  const combo = (el: LyraCombobox) =>
    el.shadowRoot!.querySelector('[part="combobox"]') as HTMLElement;

  it("keeps the per-size min-height floor when --lr-combobox-trigger-height is unset", async () => {
    const mEl = (await fixture(basic())) as LyraCombobox;
    const sEl = (await fixture(html`
      <lr-combobox size="s"><lr-option value="a">Apple</lr-option></lr-combobox>
    `)) as LyraCombobox;
    expect(getComputedStyle(combo(mEl)).minBlockSize).to.equal("36px");
    expect(getComputedStyle(combo(sEl)).minBlockSize).to.equal("32px");
  });

  it("pins an exact trigger height with no ::part() rule, at the default and non-default sizes", async () => {
    const mEl = (await fixture(basic())) as LyraCombobox;
    mEl.style.setProperty("--lr-combobox-trigger-height", "44px");
    await mEl.updateComplete;
    expect(getComputedStyle(combo(mEl)).blockSize).to.equal("44px");
    expect(getComputedStyle(combo(mEl)).minBlockSize).to.equal("44px");

    const sEl = (await fixture(html`
      <lr-combobox size="s"><lr-option value="a">Apple</lr-option></lr-combobox>
    `)) as LyraCombobox;
    sEl.style.setProperty("--lr-combobox-trigger-height", "44px");
    await sEl.updateComplete;
    expect(getComputedStyle(combo(sEl)).blockSize).to.equal("44px");
  });

  it("does not clip a wrapping multi-select tag row when a height is pinned", async () => {
    const el = (await fixture(html`
      <lr-combobox multiple max-options-visible="6" style="inline-size:9rem">
        <lr-option value="a" selected>Alphabet</lr-option>
        <lr-option value="b" selected>Buttercup</lr-option>
        <lr-option value="c" selected>Chrysanthemum</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    await el.updateComplete;
    el.style.setProperty("--lr-combobox-trigger-height", "40px");
    await el.updateComplete;
    const box = combo(el);
    expect(getComputedStyle(box).blockSize).to.equal("40px");
    // Documented behaviour: the hatch is a single-row affordance. A tag row that wraps past the
    // pinned height overflows visibly rather than being clipped, so nothing becomes unreachable.
    expect(getComputedStyle(box).overflow).to.equal("visible");
    expect(box.scrollHeight).to.be.greaterThan(box.clientHeight);
  });

  it("renders lr-select, lr-combobox and lr-input at one exact toolbar height with no ::part() rule", async () => {
    const root = await fixture(html`
      <div style="display:flex;align-items:center;">
        <lr-input
          aria-label="Input"
          style="--lr-input-control-height:44px"
        ></lr-input>
        <lr-select
          aria-label="Select"
          style="--lr-select-trigger-height:44px"
        ></lr-select>
        <lr-combobox
          aria-label="Combobox"
          style="--lr-combobox-trigger-height:44px"
        >
          <lr-option value="a">Apple</lr-option>
        </lr-combobox>
      </div>
    `);
    const parts = [
      root
        .querySelector("lr-input")!
        .shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement,
      root
        .querySelector("lr-select")!
        .shadowRoot!.querySelector('[part="trigger"]') as HTMLElement,
      root
        .querySelector("lr-combobox")!
        .shadowRoot!.querySelector('[part="combobox"]') as HTMLElement,
    ];
    const heights = parts.map(
      (element) => element.getBoundingClientRect().height
    );
    expect(heights, `control heights: ${heights.join(", ")}`).to.deep.equal([
      44, 44, 44,
    ]);
  });
});

describe("start/end adornment slots", () => {
  const part = (el: LyraCombobox, name: string) =>
    el.shadowRoot!.querySelector(`[part="${name}"]`) as HTMLElement;

  it("renders a slotted glyph inside the trigger, before the field text, with no consumer padding", async () => {
    const el = (await fixture(html`
      <lr-combobox size="s" label="Fruit">
        <svg slot="start" width="12" height="12" aria-hidden="true">
          <circle cx="6" cy="6" r="5"></circle>
        </svg>
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    await el.updateComplete;
    const start = part(el, "start");
    expect(start.hasAttribute("hidden")).to.be.false;
    const startRect = start.getBoundingClientRect();
    const boxRect = part(el, "combobox").getBoundingClientRect();
    const inputRect = part(el, "combobox-input").getBoundingClientRect();
    expect(startRect.width).to.be.greaterThan(0);
    expect(startRect.left).to.be.at.least(boxRect.left);
    expect(startRect.right).to.be.at.most(inputRect.left + 1);
  });

  it("places the end adornment before the expand icon", async () => {
    const el = (await fixture(html`
      <lr-combobox label="Fruit">
        <kbd slot="end">K</kbd>
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    await el.updateComplete;
    const end = part(el, "end");
    expect(end.hasAttribute("hidden")).to.be.false;
    expect(
      end.compareDocumentPosition(part(el, "expand-icon")) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).to.be.greaterThan(0);
    expect(end.getBoundingClientRect().right).to.be.at.most(
      part(el, "expand-icon").getBoundingClientRect().left + 1
    );
  });

  it("hides both wrappers when nothing is slotted", async () => {
    const el = (await fixture(basic())) as LyraCombobox;
    await el.updateComplete;
    expect(part(el, "start").hasAttribute("hidden")).to.be.true;
    expect(part(el, "end").hasAttribute("hidden")).to.be.true;
    expect(getComputedStyle(part(el, "start")).display).to.equal("none");
    expect(getComputedStyle(part(el, "end")).display).to.equal("none");
  });

  it("reveals the wrapper when an adornment is slotted in after first render", async () => {
    const el = (await fixture(basic())) as LyraCombobox;
    const startSlot = el.shadowRoot!.querySelector(
      'slot[name="start"]'
    ) as HTMLSlotElement;
    const changed = oneEvent(startSlot, "slotchange");
    const glyph = document.createElement("span");
    glyph.slot = "start";
    glyph.textContent = "⌕";
    el.append(glyph);
    await changed;
    await el.updateComplete;
    expect(part(el, "start").hasAttribute("hidden")).to.be.false;
  });

  it('places the start adornment on the inline-start under dir="rtl"', async () => {
    const root = await fixture(html`
      <div dir="rtl">
        <lr-combobox label="Fruit">
          <span slot="start">⌕</span>
          <lr-option value="a">Apple</lr-option>
        </lr-combobox>
      </div>
    `);
    const el = root.querySelector("lr-combobox") as LyraCombobox;
    await el.updateComplete;
    const startRect = part(el, "start").getBoundingClientRect();
    const inputRect = part(el, "combobox-input").getBoundingClientRect();
    expect(startRect.left).to.be.greaterThan(inputRect.left);
  });

  it("does not collect adornment content as an option", async () => {
    const el = (await fixture(html`
      <lr-combobox label="Fruit" open>
        <span slot="start">⌕</span>
        <kbd slot="end">K</kbd>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).to.equal(
      2
    );
  });

  it("is accessible with adornments slotted and the listbox open", async () => {
    const el = (await fixture(html`
      <lr-combobox label="Fruit" open>
        <span slot="start" aria-hidden="true">⌕</span>
        <kbd slot="end">K</kbd>
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).to.equal(
      1
    );
    await expect(el).to.be.accessible();
  });
});

describe("clear affordance on the filter axis", () => {
  const clearButton = (el: LyraCombobox) =>
    el.shadowRoot!.querySelector(
      '[part="clear-button"]'
    ) as HTMLButtonElement | null;
  const inputEl = (el: LyraCombobox) =>
    el.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement;

  for (const asyncSource of [false, true]) {
    it(`reports a query-only clear after a native pointer click with ${asyncSource ? 'async' : 'slotted'} options`, async () => {
      const el = await fixture<LyraCombobox>(html`
        <lr-combobox data-lr-theme-scope clearable label="Fruit" style="--lr-transition-fast: 0s">
          <lr-option value="a">Apple</lr-option>
        </lr-combobox>
      `);
      const queries: string[] = [];
      if (asyncSource) {
        el.sourceDelay = 0;
        el.source = async (query) => {
          queries.push(query);
          return [{ value: 'a', label: 'Apple' }];
        };
      }
      try {
        await sendMouse({ type: 'click', position: center(inputEl(el)) });
        await sendKeys({ type: 'Apple' });
        await waitUntil(() => el.inputValue === 'Apple' && clearButton(el) !== null);
        if (asyncSource) await waitUntil(() => queries.includes('Apple'));
        const filters: string[] = [];
        const selectionEvents: string[] = [];
        el.addEventListener('lr-filter', (event) => filters.push((event as CustomEvent<ComboboxFilterDetail>).detail.query));
        for (const name of ['input', 'change', 'lr-input', 'lr-change', 'lr-clear']) {
          el.addEventListener(name, () => selectionEvents.push(name));
        }
        const button = clearButton(el)!;
        await sendMouse({ type: 'move', position: center(button) });
        await sendMouse({ type: 'down' });
        await settlePointer();
        expect(el.inputValue, 'the pointer press preserves the query until activation').to.equal('Apple');
        await sendMouse({ type: 'up' });
        await waitUntil(() => filters.length > 0, 'clear must report an empty filter');
        await el.updateComplete;
        expect(filters).to.deep.equal(['']);
        expect(selectionEvents).to.deep.equal([]);
        expect(inputEl(el).value).to.equal('');
        expect(el.value).to.equal('');
        expect(el.shadowRoot!.activeElement === inputEl(el)).to.equal(true);
        if (asyncSource) await waitUntil(() => queries.at(-1) === '');
      } finally {
        await resetMouse();
      }
    });
  }

  it('reports both axes exactly once when a native pointer clears selection and query', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox data-lr-theme-scope clearable label="Fruit" style="--lr-transition-fast: 0s">
        <lr-option value="a" selected>Apple</lr-option>
      </lr-combobox>
    `);
    try {
      await sendMouse({ type: 'click', position: center(inputEl(el)) });
      await sendKeys({ type: 'Banana' });
      await waitUntil(() => el.inputValue === 'Banana');
      const reported: string[] = [];
      for (const name of ['lr-filter', 'input', 'change', 'lr-input', 'lr-change', 'lr-clear']) {
        el.addEventListener(name, (event) => reported.push(name === 'lr-filter'
          ? `${name}:${(event as CustomEvent<ComboboxFilterDetail>).detail.query}` : name));
      }
      await sendMouse({ type: 'click', position: center(clearButton(el)!) });
      await waitUntil(() => el.value === '');
      expect(reported.sort()).to.deep.equal(['change', 'input', 'lr-change', 'lr-clear', 'lr-filter:', 'lr-input']);
      expect(inputEl(el).value).to.equal('');
    } finally {
      await resetMouse();
    }
  });

  it('clears a closed committed selection without opening the listbox', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox data-lr-theme-scope clearable label="Fruit" style="--lr-transition-fast: 0s">
        <lr-option value="a" selected>Apple</lr-option>
      </lr-combobox>
    `);
    let shows = 0;
    el.addEventListener('lr-show', () => shows++);
    expect(el.open).to.equal(false);
    try {
      await sendMouse({ type: 'click', position: center(clearButton(el)!) });
      await waitUntil(() => el.value === '');
      await settlePointer();
      expect(el.open).to.equal(false);
      expect(shows).to.equal(0);
      expect(el.shadowRoot!.activeElement === inputEl(el)).to.equal(true);
    } finally {
      await resetMouse();
    }
  });

  for (const key of ['Enter', 'Space']) {
    it(`preserves the query while tabbing to clear and activates it with ${key}`, async () => {
      const el = await fixture<LyraCombobox>(html`
        <lr-combobox data-lr-theme-scope clearable label="Fruit" style="--lr-transition-fast: 0s">
          <lr-option value="a">Apple</lr-option>
        </lr-combobox>
      `);
      await focusByKeyboard(inputEl(el));
      await sendKeys({ type: 'Apple' });
      await waitUntil(() => clearButton(el) !== null);
      const filters: string[] = [];
      el.addEventListener('lr-filter', (event) => filters.push((event as CustomEvent<ComboboxFilterDetail>).detail.query));
      await sendKeys({ press: 'Tab' });
      await el.updateComplete;
      expect(el.shadowRoot!.activeElement === clearButton(el), 'Tab reaches the retained clear control').to.equal(true);
      expect(el.inputValue).to.equal('Apple');
      await sendKeys({ press: key });
      await waitUntil(() => filters.length > 0);
      await el.updateComplete;
      expect(filters).to.deep.equal(['']);
      expect(inputEl(el).value).to.equal('');
      expect(el.shadowRoot!.activeElement === inputEl(el)).to.equal(true);
    });
  }

  it('closes and discards the query when Tab leaves the clear control', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-combobox data-lr-theme-scope clearable label="Fruit" style="--lr-transition-fast: 0s">
          <lr-option value="a">Apple</lr-option>
        </lr-combobox>
        <button id="after-clear">After</button>
      </div>
    `);
    const el = wrapper.querySelector<LyraCombobox>('lr-combobox')!;
    await focusByKeyboard(inputEl(el));
    await sendKeys({ type: 'Apple' });
    await sendKeys({ press: 'Tab' });
    expect(el.shadowRoot!.activeElement === clearButton(el)).to.equal(true);
    await sendKeys({ press: 'Tab' });
    await waitUntil(() => !el.open && el.inputValue === '');
    expect(document.activeElement?.id).to.equal('after-clear');
  });

  it("renders the clear button for a query-only state and clearing it emits lr-filter with an empty value", async () => {
    const el = (await fixture(html`
      <lr-combobox clearable label="Fruit">
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    await typeQuery(el, "foo");
    expect(el.value).to.equal("");
    const button = clearButton(el);
    expect(
      button !== null,
      "clear button should render for a query with no selection"
    ).to.be.true;

    const filtered = oneEvent(el, "lr-filter");
    button!.click();
    const event = (await filtered) as CustomEvent<ComboboxFilterDetail>;
    expect(event.detail.query).to.equal("");
    await el.updateComplete;
    expect(inputEl(el).value).to.equal("");
    expect(clearButton(el) === null).to.be.true;
  });

  it("does not emit change/input/lr-clear for a query-only clear", async () => {
    const el = (await fixture(html`
      <lr-combobox clearable label="Fruit"
        ><lr-option value="a">Apple</lr-option></lr-combobox
      >
    `)) as LyraCombobox;
    await typeQuery(el, "foo");
    let changes = 0;
    let clears = 0;
    let inputs = 0;
    el.addEventListener("change", () => changes++);
    el.addEventListener("lr-clear", () => clears++);
    el.addEventListener("input", () => inputs++);

    clearButton(el)!.click();
    await el.updateComplete;
    expect(changes).to.equal(0);
    expect(clears).to.equal(0);
    expect(inputs).to.equal(0);
  });

  it("still emits change and lr-clear when a real selection is cleared", async () => {
    const el = (await fixture(html`
      <lr-combobox clearable label="Fruit"
        ><lr-option value="a" selected>Apple</lr-option></lr-combobox
      >
    `)) as LyraCombobox;
    await el.updateComplete;
    let changes = 0;
    el.addEventListener("change", () => changes++);
    const cleared = oneEvent(el, "lr-clear");
    clearButton(el)!.click();
    await cleared;
    await el.updateComplete;
    expect(changes).to.equal(1);
    expect(el.value).to.equal("");
  });

  it("announces both axes when a selection and a query are cleared together", async () => {
    const el = (await fixture(html`
      <lr-combobox clearable label="Fruit">
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b" selected>Banana</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    await el.updateComplete;
    await typeQuery(el, "app");
    const filters: string[] = [];
    let changes = 0;
    let clears = 0;
    el.addEventListener("lr-filter", (event) =>
      filters.push((event as CustomEvent<ComboboxFilterDetail>).detail.query)
    );
    el.addEventListener("change", () => changes++);
    el.addEventListener("lr-clear", () => clears++);

    clearButton(el)!.click();
    await el.updateComplete;
    expect(filters).to.deep.equal([""]);
    expect(changes).to.equal(1);
    expect(clears).to.equal(1);
    expect(el.value).to.equal("");
  });

  it("emits no lr-filter when a selection is cleared with an already-empty query", async () => {
    const el = (await fixture(html`
      <lr-combobox clearable label="Fruit"
        ><lr-option value="a" selected>Apple</lr-option></lr-combobox
      >
    `)) as LyraCombobox;
    await el.updateComplete;
    let filters = 0;
    el.addEventListener("lr-filter", () => filters++);
    clearButton(el)!.click();
    await el.updateComplete;
    expect(filters).to.equal(0);
  });

  it("hides the clear button for a single-select query the user cannot see (listbox closed)", async () => {
    const el = (await fixture(html`
      <lr-combobox clearable label="Fruit"
        ><lr-option value="a">Apple</lr-option></lr-combobox
      >
    `)) as LyraCombobox;
    await typeQuery(el, "foo");
    expect(clearButton(el) !== null).to.be.true;
    // A direct `open = false` write bypasses hide()'s own query reset, which is exactly the state
    // where `displayValue` shows the selected label (here: nothing) rather than `query`.
    el.open = false;
    await el.updateComplete;
    expect(inputEl(el).value).to.equal("");
    expect(clearButton(el) === null).to.be.true;
  });

  it("keeps the clear button for a multi-select query while closed, where the query is still visible", async () => {
    const el = (await fixture(html`
      <lr-combobox clearable multiple label="Fruit"
        ><lr-option value="a">Apple</lr-option></lr-combobox
      >
    `)) as LyraCombobox;
    await typeQuery(el, "foo");
    el.open = false;
    await el.updateComplete;
    expect(inputEl(el).value).to.equal("foo");
    expect(clearButton(el) !== null).to.be.true;
  });

  it("leaves the clear button absent when neither a selection nor a query exists", async () => {
    const el = (await fixture(html`
      <lr-combobox clearable label="Fruit" open
        ><lr-option value="a">Apple</lr-option></lr-combobox
      >
    `)) as LyraCombobox;
    await el.updateComplete;
    expect(clearButton(el) === null).to.be.true;
  });

  it('ignores a synthetic click on the clear button while disabled', async () => {
    const el = (await fixture(html`
      <lr-combobox clearable label="Fruit"
        ><lr-option value="a" selected>Apple</lr-option></lr-combobox
      >
    `)) as LyraCombobox;
    await el.updateComplete;
    const button = clearButton(el)!;
    el.disabled = true;
    await el.updateComplete;
    button.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, composed: true })
    );
    await el.updateComplete;
    expect(el.value, "a disabled clear button must not clear the selection").to.equal(
      "a"
    );
  });

  it('is a no-op the second time the clear button fires before a re-render drops it', async () => {
    const el = (await fixture(html`
      <lr-combobox clearable label="Fruit"
        ><lr-option value="a" selected>Apple</lr-option></lr-combobox
      >
    `)) as LyraCombobox;
    await el.updateComplete;
    const button = clearButton(el)!;
    let clearCount = 0;
    el.addEventListener("lr-clear", () => clearCount++);

    button.click();
    button.click(); // same closed-over element, fired again before Lit re-renders it away
    await el.updateComplete;

    expect(el.value).to.equal("");
    expect(
      clearCount,
      "the redundant second clear must not re-emit lr-clear"
    ).to.equal(1);
  });

  it('ignores a synthetic remove-tag click while disabled', async () => {
    const el = (await fixture(html`
      <lr-combobox multiple label="Fruit"
        ><lr-option value="a" selected>Apple</lr-option></lr-combobox
      >
    `)) as LyraCombobox;
    await el.updateComplete;
    const removeBtn = el.shadowRoot!.querySelector(
      '[part~="tag__remove-button"]'
    ) as HTMLButtonElement;
    el.disabled = true;
    await el.updateComplete;
    removeBtn.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, composed: true })
    );
    await el.updateComplete;
    expect(
      el.value,
      "a disabled tag remove button must not remove the selection"
    ).to.deep.equal(["a"]);
  });

  it('ignores a synthetic input event on the filter input while disabled', async () => {
    const el = (await fixture(basic())) as LyraCombobox;
    el.disabled = true;
    await el.updateComplete;
    const input = inputEl(el);
    input.value = "ban";
    input.dispatchEvent(
      new InputEvent("input", { bubbles: true, composed: true, data: "ban" })
    );
    await el.updateComplete;

    expect(
      el.open,
      "typing into a disabled filter input must not open the listbox"
    ).to.be.false;
    expect((el as unknown as { query: string }).query).to.equal("");
  });
});

// -- Per-component theming indirection --------------------------------------
describe("--lr-combobox-option-active-bg", () => {
  it("retints a hovered/active option row via the cssprop, not just the bare shared token", async () => {
    const el = (await fixture(basic())) as LyraCombobox;
    // Rows ease their fill; read the settled colour.
    el.style.setProperty('--lr-transition-interactive', 'none');
    el.open = true;
    await el.updateComplete;
    el.style.setProperty("--lr-combobox-option-active-bg", "rgb(10, 20, 30)");
    const row = el.shadowRoot!.querySelector('[part="option"]') as HTMLElement;
    // [data-active] shares the same declaration as :hover in the stylesheet (comma-separated) --
    // real :hover can't be forced from test JS without an actual pointer move, so this exercises
    // the identical rule via its keyboard-active twin.
    row.setAttribute("data-active", "");
    expect(getComputedStyle(row).backgroundColor).to.equal("rgb(10, 20, 30)");
  });

  it("still falls back to the shared --lr-color-brand-quiet token when unset", async () => {
    const el = (await fixture(basic())) as LyraCombobox;
    // Rows ease their fill; read the settled colour.
    el.style.setProperty('--lr-transition-interactive', 'none');
    el.open = true;
    await el.updateComplete;
    el.style.setProperty("--lr-color-brand-quiet", "rgb(40, 50, 60)");
    const row = el.shadowRoot!.querySelector('[part="option"]') as HTMLElement;
    row.setAttribute("data-active", "");
    expect(getComputedStyle(row).backgroundColor).to.equal("rgb(40, 50, 60)");
  });
});

describe("--lr-combobox-option-badge-bg", () => {
  it('retints the "not in catalog" badge via the cssprop, not just the bare shared token', async () => {
    const el = (await fixture(html`
      <lr-combobox with-unknown-option style="--lr-combobox-option-badge-bg: rgb(1, 2, 3);">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    el.value = "ghost";
    el.open = true;
    await el.updateComplete;
    const badge = el.shadowRoot!.querySelector(
      '[part="option-badge"]'
    ) as HTMLElement;
    expect(badge, "the synthetic unmatched-value row renders its badge while open")
      .to.exist;
    expect(getComputedStyle(badge).backgroundColor).to.equal("rgb(1, 2, 3)");
  });

  it("still falls back to the shared --lr-color-brand-quiet token when unset", async () => {
    const el = (await fixture(html`
      <lr-combobox with-unknown-option style="--lr-color-brand-quiet: rgb(40, 50, 60);">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    el.value = "ghost";
    el.open = true;
    await el.updateComplete;
    const badge = el.shadowRoot!.querySelector(
      '[part="option-badge"]'
    ) as HTMLElement;
    expect(getComputedStyle(badge).backgroundColor).to.equal("rgb(40, 50, 60)");
  });
});
