import { resolvedColorIn } from '../../../../test/shadow-style.js';
import { fixture, expect, oneEvent, html, aTimeout, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-option.js';
import '../../lr-input.js';
import '../../lr-select.js';
import '../../lr-button.js';
import '../../lr-token-input.js';
import '../../lr-color-picker.js';
import '../../lr-segmented.js';
import type { LyraCombobox } from '../../lr-combobox.js';
import type { LyraOption } from '../../lr-option.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import { requiredItem, basic, typeQuery } from '../../../../test/combobox-rendering-a11y-fixtures.js';

describe("selected-state theming tokens", () => {
  it("honours --lr-combobox-option-selected-color on the selected row", async () => {
    const el = (await fixture(html`
      <lr-combobox style="--lr-combobox-option-selected-color: rgb(1, 2, 3);">
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    el.value = "a";
    el.open = true;
    await el.updateComplete;
    const selected = el.shadowRoot!.querySelector(
      '[part="option"][aria-selected="true"]'
    ) as HTMLElement;
    expect(getComputedStyle(selected).color).to.equal("rgb(1, 2, 3)");
  });

  it("honours --lr-combobox-option-selected-bg on the selected row", async () => {
    const el = (await fixture(html`
      <lr-combobox style="--lr-combobox-option-selected-bg: rgb(4, 5, 6);">
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    el.value = "a";
    el.open = true;
    await el.updateComplete;
    const selected = el.shadowRoot!.querySelector(
      '[part="option"][aria-selected="true"]'
    ) as HTMLElement;
    expect(getComputedStyle(selected).backgroundColor).to.equal("rgb(4, 5, 6)");
  });

  it("leaves the selected row at the brand color when the token is unset (regression)", async () => {
    const el = (await fixture(basic())) as LyraCombobox;
    el.value = "a";
    el.open = true;
    await el.updateComplete;
    const selected = el.shadowRoot!.querySelector(
      '[part="option"][aria-selected="true"]'
    ) as HTMLElement;
    const brand = getComputedStyle(el)
      .getPropertyValue("--lr-color-brand")
      .trim();
    const expected = resolvedColorIn(el.ownerDocument.body, brand);
    expect(getComputedStyle(selected).color).to.equal(expected);
  });
});

describe("focus indicator per appearance", () => {
  for (const appearance of [
    "outlined",
    "filled",
    "filled-outlined",
    "accent",
    "plain",
  ] as const) {
    it(`retints the ${appearance} combobox border while focus is inside it (WCAG 2.4.7)`, async () => {
      const el = (await fixture(html`
        <lr-combobox data-lr-theme-scope
          appearance=${appearance}
          style="--lr-transition-fast: 0s; --lr-color-brand: rgb(1, 2, 3);"
        >
          <lr-option value="a">Apple</lr-option>
        </lr-combobox>
      `)) as LyraCombobox;
      await el.updateComplete;
      const box = el.shadowRoot!.querySelector<HTMLElement>(
        '[part="combobox"]'
      )!;
      const input = el.shadowRoot!.querySelector<HTMLInputElement>(
        '[part="combobox-input"]'
      )!;
      const resting = getComputedStyle(box).borderTopColor;
      input.focus();
      await el.updateComplete;
      const focused = getComputedStyle(box).borderTopColor;
      expect(focused, `${appearance} focus-within border`).to.equal(
        "rgb(1, 2, 3)"
      );
      expect(focused, `${appearance} focus vs resting border`).to.not.equal(
        resting
      );
      input.blur();
    });
  }
});

describe("appearance renders the full shared vocabulary", () => {
  it("renders accent distinctly from the outlined default", async () => {
    const outlined = (await fixture(html`
      <lr-combobox appearance="outlined">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    const accent = (await fixture(html`
      <lr-combobox appearance="accent">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    await outlined.updateComplete;
    await accent.updateComplete;
    expect(accent.appearance).to.equal("accent");
    expect(accent.getAttribute("appearance")).to.equal("accent");
    const outlinedBox = outlined.shadowRoot!.querySelector<HTMLElement>(
      '[part="combobox"]'
    )!;
    const accentBox = accent.shadowRoot!.querySelector<HTMLElement>(
      '[part="combobox"]'
    )!;
    expect(
      getComputedStyle(accentBox).backgroundColor,
      "accent vs outlined background"
    ).to.not.equal(getComputedStyle(outlinedBox).backgroundColor);
  });

  it("renders plain distinctly from the outlined default", async () => {
    const outlined = (await fixture(html`
      <lr-combobox appearance="outlined">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    const plain = (await fixture(html`
      <lr-combobox appearance="plain">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    await outlined.updateComplete;
    await plain.updateComplete;
    expect(plain.appearance).to.equal("plain");
    expect(plain.getAttribute("appearance")).to.equal("plain");
    const outlinedBox = outlined.shadowRoot!.querySelector<HTMLElement>(
      '[part="combobox"]'
    )!;
    const plainBox = plain.shadowRoot!.querySelector<HTMLElement>(
      '[part="combobox"]'
    )!;
    expect(
      getComputedStyle(plainBox).borderTopColor,
      "plain vs outlined border"
    ).to.not.equal(getComputedStyle(outlinedBox).borderTopColor);
  });

  it("clamps a genuinely unknown attribute set at first parse to the default", async () => {
    const el = (await fixture(html`
      <lr-combobox appearance="bogus">
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    await el.updateComplete;
    expect(el.appearance).to.equal("outlined");
    expect(el.getAttribute("appearance")).to.equal("outlined");
  });

  it("clamps a genuinely unknown attribute written later, repairing the raw attribute", async () => {
    const el = (await fixture(basic())) as LyraCombobox;
    el.setAttribute("appearance", "bogus");
    await el.updateComplete;
    expect(el.appearance).to.equal("outlined");
    expect(el.getAttribute("appearance")).to.equal("outlined");
  });

  it("keeps every documented value unchanged", async () => {
    for (const appearance of [
      "outlined",
      "filled",
      "filled-outlined",
      "accent",
      "plain",
    ] as const) {
      const el = (await fixture(basic())) as LyraCombobox;
      el.setAttribute("appearance", appearance);
      await el.updateComplete;
      expect(el.appearance).to.equal(appearance);
      expect(el.getAttribute("appearance")).to.equal(appearance);
    }
  });
});

describe("reviewed Web Awesome Pro combobox surface", () => {
  const typeQuery = async (
    el: LyraCombobox,
    value: string
  ): Promise<HTMLInputElement> => {
    const input = el.shadowRoot!.querySelector(
      '[part~="combobox-input"]'
    ) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(
      new InputEvent("input", { bubbles: true, composed: true })
    );
    await el.updateComplete;
    return input;
  };

  it("exposes the reviewed defaults and public validation/editing members", async () => {
    const el = (await fixture(
      html`<lr-combobox></lr-combobox>`
    )) as LyraCombobox;
    await el.updateComplete;

    expect(el.allowCreate).to.be.false;
    expect(el.allowCustomValue).to.be.false;
    expect(el.appearance).to.equal("outlined");
    expect(el.inputValue).to.equal("");
    expect(el.placement).to.equal("bottom");
    expect(el.spellcheck).to.be.false;
    expect(el.withHint).to.be.false;
    expect(el.withLabel).to.be.false;
    expect(el.validators).to.deep.equal([]);
    expect(
      el.validationTarget ===
        el.shadowRoot!.querySelector('[part~="combobox-input"]')
    ).to.equal(true);
    expect(el.resetValidity).to.be.a("function");
    expect(el.show).to.be.a("function");
    expect(el.hide).to.be.a("function");
  });

  it("keeps the mapped autocorrect IDL boolean and forwards the on/off HTML vocabulary", async () => {
    const el = (await fixture(
      html`<lr-combobox></lr-combobox>`
    )) as LyraCombobox;
    el.inputmode = "search";
    el.enterkeyhint = "done";
    el.autocorrect = false;
    el.inputValue = "draft";
    await el.updateComplete;

    const input = el.shadowRoot!.querySelector(
      '[part~="combobox-input"]'
    ) as HTMLInputElement;
    expect(el.inputMode).to.equal("search");
    expect(el.enterKeyHint).to.equal("done");
    expect(el.autocorrect).to.equal(false);
    expect(input.getAttribute("inputmode")).to.equal("search");
    expect(input.getAttribute("enterkeyhint")).to.equal("done");
    expect(input.getAttribute("autocorrect")).to.equal("off");
    expect(input.value).to.equal("draft");

    el.setAttribute("autocorrect", "on");
    await el.updateComplete;
    expect(el.autocorrect).to.equal(true);
    expect(input.getAttribute("autocorrect")).to.equal("on");

    el.removeAttribute("autocorrect");
    await el.updateComplete;
    expect(el.autocorrect).to.equal(true);
    expect(input.hasAttribute("autocorrect")).to.equal(false);
  });

  it("renders a localized create row and lets lr-create veto the default append/select behavior", async () => {
    const el = (await fixture(html`
      <lr-combobox
        allow-create
        .strings=${{ comboboxCreate: "Ajouter {value}" }}
      >
        <lr-option value="existing">Existing</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    await typeQuery(el, "New tag");

    const create = el.shadowRoot!.querySelector("[data-create]") as HTMLElement;
    expect(create != null).to.equal(true);
    expect(create.textContent).to.contain("Ajouter New tag");

    let detail: { inputValue: string } | undefined;
    el.addEventListener(
      "lr-create",
      (event) => {
        detail = event.detail;
        event.preventDefault();
      },
      { once: true }
    );
    create.click();
    await el.updateComplete;

    expect(detail).to.deep.equal({ inputValue: "New tag" });
    expect(el.value).to.equal("");
    expect(
      [...el.querySelectorAll("lr-option")].some(
        (option) => option.getAttribute("value") === "New tag"
      )
    ).to.be.false;
  });

  it("appends and selects a created lr-option by default in single and multiple modes", async () => {
    for (const multiple of [false, true]) {
      const el = (await fixture(html`
        <lr-combobox allow-create ?multiple=${multiple}>
          <lr-option value="existing" ?selected=${multiple}>Existing</lr-option>
        </lr-combobox>
      `)) as LyraCombobox;
      await typeQuery(el, "New tag");
      (el.shadowRoot!.querySelector("[data-create]") as HTMLElement).click();
      await el.updateComplete;

      const created = [...el.querySelectorAll("lr-option")].find(
        (option) => option.getAttribute("value") === "New tag"
      );
      expect(created).to.exist;
      expect(created!.textContent).to.equal("New tag");
      expect(multiple ? el.value : [el.value]).to.deep.equal(
        multiple ? ["existing", "New tag"] : ["New tag"]
      );
    }
  });

  it("commits an arbitrary single-select value on Enter without creating an option", async () => {
    const el = (await fixture(html`
      <lr-combobox allow-custom-value>
        <lr-option value="red">Red</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    const input = await typeQuery(el, "Cerulean");
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        composed: true,
        cancelable: true,
      })
    );
    await el.updateComplete;

    expect(el.value).to.equal("Cerulean");
    expect(el.querySelectorAll("lr-option")).to.have.length(1);
  });

  it("supports custom tags and every reviewed named slot/part alias", async () => {
    const el = (await fixture(html`
      <lr-combobox multiple with-clear with-label with-hint>
        <span slot="label">Label</span>
        <span slot="hint">Hint</span>
        <span slot="start">Start</span>
        <span slot="end">End</span>
        <span slot="clear-icon">Clear</span>
        <span slot="expand-icon">Expand</span>
        <lr-option value="a" selected>Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    el.getTag = (option, index) =>
      html`<span class="custom-tag">${index}:${option.label}</span>`;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector(".custom-tag")!.textContent).to.equal(
      "0:Apple"
    );
    expect(el.shadowRoot!.querySelector('slot[name="clear-icon"]')).to.exist;
    expect(el.shadowRoot!.querySelector('slot[name="expand-icon"]')).to.exist;
    el.getTag = undefined;
    await el.updateComplete;
    for (const part of [
      "form-control-input",
      "label",
      "tag__content",
      "tag__remove-button__base",
    ]) {
      expect(el.shadowRoot!.querySelector(`[part~="${part}"]`), part).to.exist;
    }
  });

  it("emits show/hide lifecycle events in before/after order from the public methods", async () => {
    const el = (await fixture(
      html`<lr-combobox></lr-combobox>`
    )) as LyraCombobox;
    el.style.setProperty("--show-duration", "0ms");
    el.style.setProperty("--hide-duration", "0ms");
    const order: string[] = [];
    for (const name of [
      "lr-show",
      "lr-after-show",
      "lr-hide",
      "lr-after-hide",
    ]) {
      el.addEventListener(name, () => order.push(name));
    }

    const afterShow = oneEvent(el, "lr-after-show");
    el.show();
    await afterShow;
    const afterHide = oneEvent(el, "lr-after-hide");
    el.hide();
    await afterHide;

    expect(order).to.deep.equal([
      "lr-show",
      "lr-after-show",
      "lr-hide",
      "lr-after-hide",
    ]);
  });
});

// contract the code did not have, not merely a missing feature.
describe('option adornments in the popup', () => {
  async function openWith(markup: unknown): Promise<LyraCombobox> {
    const el = (await fixture(markup as never)) as LyraCombobox;
    el.open = true;
    await el.updateComplete;
    await aTimeout(0);
    return el;
  }

  const rowFor = (el: LyraCombobox, value: string): HTMLElement =>
    el.shadowRoot!.querySelector<HTMLElement>(`[part="option"][data-value="${value}"]`)!;

  it('renders a start adornment inside the popup row', async () => {
    const el = await openWith(html`
      <lr-combobox>
        <lr-option value="fr"><span slot="start" id="fr-mark">FR</span>France</lr-option>
      </lr-combobox>
    `);
    const adornment = rowFor(el, 'fr').querySelector('[part~="option-start"]');

    expect(adornment, 'the documented start slot now renders').to.exist;
    expect(adornment!.textContent).to.contain('FR');
    expect(adornment!.getAttribute('aria-hidden'), 'decorative').to.equal('true');
    expect((adornment as HTMLElement).inert, 'not reachable').to.be.true;
  });

  it('renders an end adornment inside the popup row', async () => {
    const el = await openWith(html`
      <lr-combobox>
        <lr-option value="fr">France<span slot="end">€</span></lr-option>
      </lr-combobox>
    `);
    const adornment = rowFor(el, 'fr').querySelector('[part~="option-end"]');

    expect(adornment, 'the documented end slot now renders').to.exist;
    expect(adornment!.textContent).to.contain('€');
  });

  it('treats the Shoelace prefix/suffix aliases identically', async () => {
    const el = await openWith(html`
      <lr-combobox>
        <lr-option value="fr"><span slot="prefix">P</span>France<span slot="suffix">S</span></lr-option>
      </lr-combobox>
    `);
    const row = rowFor(el, 'fr');

    expect(row.querySelector('[part~="option-start"]')!.textContent).to.contain('P');
    expect(row.querySelector('[part~="option-end"]')!.textContent).to.contain('S');
  });

  it('leaves the author light-DOM option subtree untouched', async () => {
    const el = await openWith(html`
      <lr-combobox>
        <lr-option value="fr"><span slot="start" id="original">FR</span>France</lr-option>
      </lr-combobox>
    `);
    const original = el.querySelector('#original');

    expect(original, 'the author node is still where they put it').to.exist;
    expect(original!.parentElement!.tagName.toLowerCase()).to.equal('lr-option');
    expect(
      rowFor(el, 'fr').querySelector('[part~="option-start"]')!.contains(original!),
      'the popup renders a clone, not the original node',
    ).to.be.false;
  });

  it('emits no adornment wrapper for a plain option', async () => {
    const el = await openWith(html`
      <lr-combobox><lr-option value="fr">France</lr-option></lr-combobox>
    `);
    const row = rowFor(el, 'fr');

    expect(row.querySelector('[part~="option-start"]') === null, 'no empty start wrapper').to.be
      .true;
    expect(row.querySelector('[part~="option-end"]') === null, 'no empty end wrapper').to.be.true;
  });

  it('keeps the adornment out of the option accessible name', async () => {
    const el = await openWith(html`
      <lr-combobox>
        <lr-option value="fr"><span slot="start">FR</span>France</lr-option>
      </lr-combobox>
    `);
    const row = rowFor(el, 'fr');

    expect(row.querySelector('[part~="option-label"]')!.textContent!.trim()).to.equal('France');
  });

  it('upgrades a custom element used as an adornment in the clone', async () => {
    // Lit forbids a binding in a tag name, so the tag is written literally below and only the
    // definition is guarded.
    if (!customElements.get('test-combobox-adornment')) {
      customElements.define(
        'test-combobox-adornment',
        class extends HTMLElement {
          connectedCallback(): void {
            this.setAttribute('data-upgraded', 'yes');
          }
        },
      );
    }
    const el = await openWith(html`
      <lr-combobox>
        <lr-option value="fr"
          ><test-combobox-adornment slot="start"></test-combobox-adornment>France</lr-option
        >
      </lr-combobox>
    `);
    const clone = rowFor(el, 'fr').querySelector('test-combobox-adornment')!;

    expect(clone, 'the custom element reached the row').to.exist;
    expect(
      clone.getAttribute('data-upgraded'),
      'cloneNode keeps it upgradeable, unlike createElementNS',
    ).to.equal('yes');
  });
});

// -- only the presentation changes.
describe('unknown committed value presentation', () => {
  it('observes an initially empty local catalog and updates unknown feedback as options change', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox value="pending" with-unknown-option></lr-combobox>
    `);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    await waitUntil(() => input.hasAttribute('data-unknown-value'));
    expect(input.value).to.equal('pending');
    expect(el.shadowRoot!.querySelector('[part="unknown-value"]') !== null).to.equal(true);

    const defaultSlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot:not([name])')!;
    const option = document.createElement('lr-option') as LyraOption;
    option.value = 'pending';
    option.textContent = 'Pending label';
    const added = oneEvent(defaultSlot, 'slotchange');
    el.append(option);
    await added;
    await el.updateComplete;
    expect(input.value).to.equal('Pending label');
    expect(input.hasAttribute('data-unknown-value')).to.equal(false);

    const removed = oneEvent(defaultSlot, 'slotchange');
    option.remove();
    await removed;
    await el.updateComplete;
    expect(el.value).to.equal('pending');
    expect(input.value).to.equal('pending');
    expect(input.hasAttribute('data-unknown-value')).to.equal(true);
  });

  it('flags the closed single-select input as unknown when the committed value matches no option', async () => {
    const el = (await fixture(html`
      <lr-combobox><lr-option value="a">Apple</lr-option></lr-combobox>
    `)) as LyraCombobox;
    el.value = 'ghost';
    await el.updateComplete;

    expect(el.value, 'the raw value is still reachable').to.equal('ghost');
    const input = el.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement;
    expect(input.value, 'the native input value carries only the raw text, never markup').to.equal(
      'ghost',
    );
    expect(input.hasAttribute('data-unknown-value')).to.be.true;
    const badge = el.shadowRoot!.querySelector('[part="unknown-value"]');
    expect(badge, 'a distinguishing badge renders next to the input').to.exist;
  });

  it('renders the shipped English default for the unknown-value badge with no locale registered', async () => {
    const el = (await fixture(html`
      <lr-combobox><lr-option value="a">Apple</lr-option></lr-combobox>
    `)) as LyraCombobox;
    el.value = 'ghost';
    await el.updateComplete;
    const badge = el.shadowRoot!.querySelector('[part="unknown-value"]');
    expect(badge?.textContent).to.equal('not in catalog');
  });

  it('localizes the unknown-value badge through a .strings override', async () => {
    const el = (await fixture(html`
      <lr-combobox><lr-option value="a">Apple</lr-option></lr-combobox>
    `)) as LyraCombobox;
    el.strings = { notInCatalog: 'Hors catalogue' };
    el.value = 'ghost';
    await el.updateComplete;
    const badge = el.shadowRoot!.querySelector('[part="unknown-value"]');
    expect(badge?.textContent).to.equal('Hors catalogue');
  });

  it('does not flag a value that matches an option', async () => {
    const el = (await fixture(basic())) as LyraCombobox;
    el.value = 'a';
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement;
    expect(input.hasAttribute('data-unknown-value')).to.be.false;
    expect(el.shadowRoot!.querySelector('[part="unknown-value"]') === null).to.be.true;
  });

  it('does not flag while the listbox is open and the input shows the live query instead', async () => {
    const el = (await fixture(html`
      <lr-combobox><lr-option value="a">Apple</lr-option></lr-combobox>
    `)) as LyraCombobox;
    el.value = 'ghost';
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement;
    expect(input.hasAttribute('data-unknown-value')).to.be.false;
  });

  it('flags only the unmatched tag in multiple mode, not every selected tag', async () => {
    const el = (await fixture(html`
      <lr-combobox multiple>
        <lr-option value="a">Apple</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    el.value = ['a', 'ghost'];
    await el.updateComplete;

    const tags = el.shadowRoot!.querySelectorAll('[part="tag"]');
    expect(tags).to.have.length(2);
    expect(
      requiredItem(tags, 0, 'matched tag').hasAttribute('data-unknown-value'),
      'the matched value is not flagged',
    ).to.be.false;
    expect(
      requiredItem(tags, 1, 'unmatched tag').hasAttribute('data-unknown-value'),
      'the unmatched value is flagged',
    ).to.be.true;
    expect(
      requiredItem(tags, 1, 'unmatched tag').querySelector('[part="unknown-value"]'),
      'the unmatched chip carries the badge',
    ).to.exist;
  });

  it('never flags an allowCustomValue commit -- a sanctioned unmatched value, not a stale one', async () => {
    const el = (await fixture(html`
      <lr-combobox allow-custom-value>
        <lr-option value="red">Red</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;
    const input = await typeQuery(el, 'Cerulean');
    input.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    await el.updateComplete;

    expect(el.value).to.equal('Cerulean');
    expect(input.hasAttribute('data-unknown-value'), 'a custom value is not "unknown"').to.be
      .false;
    expect(el.shadowRoot!.querySelector('[part="unknown-value"]') === null).to.be.true;
  });

  it('suppresses the badge while an in-flight source call has not resolved yet', async () => {
    const el = (await fixture(
      html`<lr-combobox source-delay="0"></lr-combobox>`,
    )) as LyraCombobox;
    let resolve!: (rows: { value: string; label: string }[]) => void;
    el.source = () => new Promise((r) => (resolve = r));
    el.value = 'ghost';
    await el.updateComplete;
    await waitUntil(
      () => (el as unknown as { sourceLoading: boolean }).sourceLoading,
      'the proactive warm-up fetch never started',
    );
    const input = el.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement;
    expect(
      input.hasAttribute('data-unknown-value'),
      'still loading -- not yet known to be unknown',
    ).to.be.false;

    resolve([]);
    await waitUntil(
      () => !(el as unknown as { sourceLoading: boolean }).sourceLoading,
      'the source call never settled',
    );
    await el.updateComplete;
    expect(
      input.hasAttribute('data-unknown-value'),
      'resolved with no match -- genuinely unknown',
    ).to.be.true;
  });

  it('shows a loading placeholder in place of the raw value while a committed value has never resolved', async () => {
    const el = (await fixture(
      html`<lr-combobox source-delay="0"></lr-combobox>`,
    )) as LyraCombobox;
    let resolve!: (rows: { value: string; label: string }[]) => void;
    el.source = () => new Promise((r) => (resolve = r));
    el.value = 'ghost';
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement;
    // Before the debounced call has even started (`loading` is still false here), the raw
    // value must not leak either -- the gap is the whole unresolved window, not just the
    // in-flight span.
    expect(
      input.value,
      'a localized loading placeholder stands in even before the debounced fetch starts',
    ).to.equal('Loading…');
    await waitUntil(
      () => (el as unknown as { sourceLoading: boolean }).sourceLoading,
      'the proactive warm-up fetch never started',
    );
    expect(
      input.value,
      'the placeholder still stands in once the fetch is actually in flight',
    ).to.equal('Loading…');

    resolve([]);
    await waitUntil(
      () => !(el as unknown as { sourceLoading: boolean }).sourceLoading,
      'the source call never settled',
    );
    await el.updateComplete;
    expect(
      input.value,
      'settled with no match -- the raw value is the only thing left to show, now badged',
    ).to.equal('ghost');
    expect(input.hasAttribute('data-unknown-value')).to.be.true;
  });

  it('shows a loading placeholder on an unresolved tag in multiple mode too', async () => {
    const el = (await fixture(
      html`<lr-combobox multiple source-delay="0"></lr-combobox>`,
    )) as LyraCombobox;
    let resolve!: (rows: { value: string; label: string }[]) => void;
    el.source = () => new Promise((r) => (resolve = r));
    el.value = ['ghost'];
    await el.updateComplete;
    await waitUntil(
      () => (el as unknown as { sourceLoading: boolean }).sourceLoading,
      'the proactive warm-up fetch never started',
    );
    const tag = el.shadowRoot!.querySelector('[part="tag"]');
    expect(tag, 'the unresolved value still renders a tag').to.exist;
    expect(
      tag!.hasAttribute('data-unknown-value'),
      'not yet known to be unknown',
    ).to.be.false;
    expect(
      tag!.querySelector('[part="tag__content"]')?.textContent?.trim(),
      'a loading placeholder stands in for the raw value',
    ).to.equal('Loading…');
    resolve([]);
  });
});

// `<lr-option>` children asynchronously itself -- no `source` involved.
describe('public loading toggle (no source)', () => {
  it('defaults to false', async () => {
    const el = (await fixture(basic())) as LyraCombobox;
    expect(el.loading).to.be.false;
  });

  it('suppresses the unknown-value badge and shows a loading placeholder for a value whose option has not mounted yet', async () => {
    const el = (await fixture(
      html`<lr-combobox value="pending" loading></lr-combobox>`,
    )) as LyraCombobox;
    await el.updateComplete;

    const input = el.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement;
    expect(
      input.hasAttribute('data-unknown-value'),
      'still loading -- not yet known to be unknown',
    ).to.be.false;
    expect(el.shadowRoot!.querySelector('[part="unknown-value"]') === null).to.be.true;
    expect(input.value, 'a loading placeholder stands in for the raw value').to.equal('Loading…');
    expect(el.value, 'the raw value is still reachable').to.equal('pending');
  });

  it('renders the real label once the matching option mounts, with no re-assignment of value', async () => {
    const el = (await fixture(
      html`<lr-combobox value="pending" loading></lr-combobox>`,
    )) as LyraCombobox;
    await el.updateComplete;

    const defaultSlot = el.shadowRoot!.querySelector('slot:not([name])') as HTMLSlotElement;
    const slotchangePromise = oneEvent(defaultSlot, 'slotchange');
    const option = document.createElement('lr-option') as LyraOption;
    option.setAttribute('value', 'pending');
    option.textContent = 'Pending Thing';
    el.append(option);
    await slotchangePromise;
    await el.updateComplete;

    expect(el.value, 'no re-assignment of value was needed').to.equal('pending');
    const input = el.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement;
    expect(input.value, 'the real label renders once the option mounts').to.equal('Pending Thing');
  });

  it('flags a genuinely unmatched value once loading clears', async () => {
    const el = (await fixture(
      html`<lr-combobox value="ghost" loading></lr-combobox>`,
    )) as LyraCombobox;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement;
    expect(input.hasAttribute('data-unknown-value')).to.be.false;

    el.loading = false;
    await el.updateComplete;
    expect(el.value, 'loading never touches value').to.equal('ghost');
    expect(input.value).to.equal('ghost');
    expect(input.hasAttribute('data-unknown-value')).to.be.true;
  });

  it('unset-regression: with loading false (the default), an unmatched value is flagged as before', async () => {
    const el = (await fixture(
      html`<lr-combobox value="ghost"></lr-combobox>`,
    )) as LyraCombobox;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="combobox-input"]') as HTMLInputElement;
    expect(input.hasAttribute('data-unknown-value')).to.be.true;
  });
});

// number adornments are wrapped in one span so the same rule reaches them.
describe("lr-combobox popup adornment truncation", () => {
  const LONG = "Adornment text that is far too long.";

  function expectTruncatedInside(adornment: HTMLElement, part: HTMLElement): void {
    const box = adornment.getBoundingClientRect();
    const partBox = part.getBoundingClientRect();
    expect(box.left, "start edge stays inside the part").to.be.at.least(partBox.left - 0.5);
    expect(box.right, "end edge stays inside the part").to.be.at.most(partBox.right + 0.5);
    expect(getComputedStyle(adornment).textOverflow).to.equal("ellipsis");
    const range = document.createRange();
    range.selectNodeContents(adornment);
    expect(
      range.getBoundingClientRect().width,
      "the text run is wider than its box"
    ).to.be.greaterThan(box.width + 0.01);
  }

  async function openRows(rows: unknown[]): Promise<HTMLElement> {
    const el = (await fixture(
      html`<lr-combobox style="inline-size: 240px"></lr-combobox>`
    )) as LyraCombobox;
    el.source = async () => rows as never;
    el.open = true;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="option"]') !== null,
      "the async row rendered",
      { timeout: 2000 }
    );
    return el.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!;
  }

  for (const slot of ["start", "end"] as const) {
    it(`truncates a long cloned ${slot} text adornment with an ellipsis`, async () => {
      const el = (await fixture(html`
        <lr-combobox style="inline-size: 240px">
          <lr-option value="fr">France<span slot=${slot}>${LONG}</span></lr-option>
        </lr-combobox>
      `)) as LyraCombobox;
      el.open = true;
      await el.updateComplete;
      await aTimeout(0);
      const row = el.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-value="fr"]')!;
      const part = row.querySelector<HTMLElement>(`[part~="option-${slot}"]`)!;
      expectTruncatedInside(part.firstElementChild as HTMLElement, part);
      expect(part.scrollWidth <= part.clientWidth + 1, "the part itself no longer overflows").to.equal(
        true
      );
    });
  }

  it("wraps an async string start adornment so it truncates from its start edge", async () => {
    const row = await openRows([{ value: "a", label: "Alpha", start: "x".repeat(36) }]);
    const part = row.querySelector<HTMLElement>('[part="option-start"]')!;
    const wrapper = part.firstElementChild as HTMLElement;
    expect(wrapper?.localName, "a wrapper span holds the text").to.equal("span");
    expect(
      Math.abs(wrapper.getBoundingClientRect().left - part.getBoundingClientRect().left),
      "the wrapper starts at the part's start edge"
    ).to.be.at.most(0.5);
    expectTruncatedInside(wrapper, part);
  });

  it("wraps an async number end adornment", async () => {
    const row = await openRows([{ value: "a", label: "Alpha", end: 42 }]);
    const part = row.querySelector<HTMLElement>('[part="option-end"]')!;
    expect(part.firstElementChild?.localName).to.equal("span");
    expect(part.textContent!.trim()).to.equal("42");
  });

  it("passes an async element adornment through without a wrapper", async () => {
    const row = await openRows([
      { value: "a", label: "Alpha", start: html`<lr-icon id="async-icon" name="star"></lr-icon>` },
    ]);
    const part = row.querySelector<HTMLElement>('[part="option-start"]')!;
    expect(part.firstElementChild?.id, "the icon stays the part's direct child").to.equal(
      "async-icon"
    );
  });
});

describe("--lr-combobox-color and its deprecated --lr-combobox-text-color alias", () => {
  for (const [name, style] of [
    ["canonical", "--lr-combobox-color: rgb(1, 2, 3)"],
    ["deprecated", "--lr-combobox-text-color: rgb(1, 2, 3)"],
    ["canonical over deprecated", "--lr-combobox-color: rgb(1, 2, 3); --lr-combobox-text-color: rgb(9, 9, 9)"],
  ] as const) {
    it(`checks trigger color reach for ${name}`, async () => {
      const el = (await fixture(html`
        <lr-combobox style=${style}><lr-option value="a">Apple</lr-option></lr-combobox>
      `)) as LyraCombobox;
      await el.updateComplete;
      const box = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
      expect(getComputedStyle(box).color === "rgb(1, 2, 3)").to.equal(!name.startsWith('deprecated'));
    });
  }
});

describe('shared row content-aware decoration', () => {
  const cases = [
    { markup: html`<lr-select label="Role"><lr-option value="a">Editor</lr-option></lr-select>`, row: '[part="trigger"]', name: 'select' },
    { markup: html`<lr-combobox label="Role"><lr-option value="a">Editor</lr-option></lr-combobox>`, row: '[part="combobox"]', name: 'combobox' },
  ];

  it('fits each default decorative indicator inside the medium row content box', async () => {
    for (const testCase of cases) {
      const el = await fixture<HTMLElement>(testCase.markup);
      const row = el.shadowRoot!.querySelector<HTMLElement>(testCase.row)!;
      const indicator = el.shadowRoot!.querySelector<HTMLElement>('[part="expand-icon"]')!;
      const rowStyle = getComputedStyle(row);
      const contentHeight = row.getBoundingClientRect().height
        - parseFloat(rowStyle.paddingTop) - parseFloat(rowStyle.paddingBottom)
        - parseFloat(rowStyle.borderTopWidth) - parseFloat(rowStyle.borderBottomWidth);
      expect(row.getBoundingClientRect().height, testCase.name).to.equal(36);
      expect(indicator.getBoundingClientRect().height, testCase.name).to.be.at.most(contentHeight);
    }
  });

  it('honors authored decorative sizes and row padding while letting their content grow', async () => {
    for (const testCase of cases) {
      const el = await fixture<HTMLElement>(testCase.markup);
      const row = el.shadowRoot!.querySelector<HTMLElement>(testCase.row)!;
      const indicator = el.shadowRoot!.querySelector<HTMLElement>('[part="expand-icon"]')!;
      el.style.setProperty(`--lr-${testCase.name}-trigger-padding`, '12px');
      el.style.setProperty(`--lr-${testCase.name}-expand-size`, '32px');
      expect(getComputedStyle(row).paddingBlock, testCase.name).to.equal('12px');
      expect(getComputedStyle(indicator).minBlockSize, testCase.name).to.equal('32px');
      expect(row.getBoundingClientRect().height, testCase.name).to.be.at.least(58);
    }
  });
});
