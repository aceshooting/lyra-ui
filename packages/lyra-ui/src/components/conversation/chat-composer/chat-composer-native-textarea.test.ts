import '../../lr-button.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-chat-composer.js';
import type { LyraChatComposer } from '../../lr-chat-composer.js';

function textareaOf(el: LyraChatComposer): HTMLTextAreaElement {
  return el.shadowRoot!.querySelector(
    '[part="textarea"]'
  ) as HTMLTextAreaElement;
}

describe('toolbar slot', () => {
  it('hides the toolbar wrapper when the toolbar slot is empty, shows it once populated', async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    const toolbar = el.shadowRoot!.querySelector(
      '[part="toolbar"]'
    ) as HTMLElement;
    const slot = el.shadowRoot!.querySelector(
      'slot[name="toolbar"]'
    ) as HTMLSlotElement;
    expect(toolbar.hidden).to.be.true;

    const picker = document.createElement('button');
    picker.slot = 'toolbar';
    const slotChanged = oneEvent(slot, 'slotchange');
    el.appendChild(picker);
    await slotChanged;
    await el.updateComplete;
    expect(toolbar.hidden).to.be.false;
  });

  it('re-hides the toolbar wrapper once its slot becomes empty again', async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    const toolbar = el.shadowRoot!.querySelector(
      '[part="toolbar"]'
    ) as HTMLElement;
    const slot = el.shadowRoot!.querySelector(
      'slot[name="toolbar"]'
    ) as HTMLSlotElement;

    const picker = document.createElement('button');
    picker.slot = 'toolbar';
    let slotChanged = oneEvent(slot, 'slotchange');
    el.appendChild(picker);
    await slotChanged;
    await el.updateComplete;
    expect(toolbar.hidden).to.be.false;

    slotChanged = oneEvent(slot, 'slotchange');
    el.removeChild(picker);
    await slotChanged;
    await el.updateComplete;
    expect(toolbar.hidden).to.be.true;
  });

  it('renders declaratively-slotted toolbar content without waiting on the first slotchange', async () => {
    const el = (await fixture(html`
      <lr-chat-composer><button slot="toolbar">Model</button></lr-chat-composer>
    `)) as LyraChatComposer;
    const toolbar = el.shadowRoot!.querySelector(
      '[part="toolbar"]'
    ) as HTMLElement;
    expect(toolbar.hidden).to.be.false;
  });

  it('renders the toolbar inside the frame, sharing its :focus-within affordance', async () => {
    const el = (await fixture(html`
      <lr-chat-composer data-lr-theme-scope style="--lr-theme-transition-fast: 0s">
        <button slot="toolbar">Model</button>
      </lr-chat-composer>
    `)) as LyraChatComposer;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const toolbar = el.shadowRoot!.querySelector(
      '[part="toolbar"]'
    ) as HTMLElement;
    expect(base.contains(toolbar)).to.be.true;
    const restingBorder = getComputedStyle(base).borderTopColor;
    textareaOf(el).focus();
    await waitUntil(
      () => getComputedStyle(base).borderTopColor !== restingBorder,
      'the toolbar sits inside the part that gains the :focus-within border'
    );
  });
});

describe('actionsLayout', () => {
  it("defaults to 'inline' and reflects the attribute, rendering the row as a flex layout", async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    expect(el.actionsLayout).to.equal('inline');
    expect(el.getAttribute('actions-layout')).to.equal('inline');
    const row = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement;
    expect(getComputedStyle(row).display).to.equal('flex');
  });

  it("normalizes a hostile actions-layout attribute to 'inline' and reflects that canonical value", async () => {
    const el = (await fixture(
      html`<lr-chat-composer actions-layout="bogus"></lr-chat-composer>`
    )) as LyraChatComposer;
    expect(el.actionsLayout).to.equal('inline');
    expect(el.getAttribute('actions-layout')).to.equal('inline');
  });

  it("switches the row to a CSS grid stacking start above end beside a spanning textarea under 'stacked'", async () => {
    const el = (await fixture(html`
      <lr-chat-composer actions-layout="stacked" min-rows="3">
        <button slot="start">Attach</button>
      </lr-chat-composer>
    `)) as LyraChatComposer;
    expect(el.actionsLayout).to.equal('stacked');
    const row = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement;
    expect(getComputedStyle(row).display).to.equal('grid');

    const start = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
    const end = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
    const startRect = start.getBoundingClientRect();
    const endRect = end.getBoundingClientRect();
    const textareaRect = textareaOf(el).getBoundingClientRect();

    // start sits above end, both to the left of a spanning textarea.
    expect(startRect.bottom).to.be.at.most(endRect.top + 1);
    expect(textareaRect.left).to.be.at.least(startRect.right - 1);
    expect(textareaRect.left).to.be.at.least(endRect.right - 1);
    expect(textareaRect.height).to.be.at.least(
      startRect.height + endRect.height - 1
    );
  });

  it("puts the textarea on its own full-width line with start and end on one row below it under 'below'", async () => {
    const el = (await fixture(html`
      <div style="inline-size: 360px">
        <lr-chat-composer actions-layout="below">
          <button slot="start">Attach</button>
        </lr-chat-composer>
      </div>
    `)).querySelector('lr-chat-composer') as LyraChatComposer;
    await el.updateComplete;
    expect(el.actionsLayout).to.equal('below');
    expect(el.getAttribute('actions-layout')).to.equal('below');
    const row = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement;
    expect(getComputedStyle(row).display).to.equal('grid');

    const start = el.shadowRoot!.querySelector('[part="start"]')!.getBoundingClientRect();
    const end = el.shadowRoot!.querySelector('[part="end"]')!.getBoundingClientRect();
    const textarea = textareaOf(el).getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();

    // The textarea spans the row's whole inline size, above both action slots.
    expect(Math.round(textarea.left)).to.equal(Math.round(rowRect.left));
    expect(Math.round(textarea.right)).to.equal(Math.round(rowRect.right));
    expect(start.top).to.be.at.least(textarea.bottom - 1);
    expect(end.top).to.be.at.least(textarea.bottom - 1);
    // start and end share one row: start at the inline start, end at the inline end.
    expect(Math.abs(start.top + start.height / 2 - (end.top + end.height / 2))).to.be.at.most(1);
    expect(Math.round(start.left)).to.equal(Math.round(rowRect.left));
    expect(Math.round(end.right)).to.equal(Math.round(rowRect.right));
    await expect(el).to.be.accessible();
  });

  it("keeps end at the inline end under 'below' when start is empty, and mirrors under RTL", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir="rtl" style="inline-size: 360px">
        <lr-chat-composer actions-layout="below">
          <button slot="start">Attach</button>
        </lr-chat-composer>
        <lr-chat-composer actions-layout="below" id="no-start"></lr-chat-composer>
      </div>
    `);
    const [withStart, withoutStart] = [...wrapper.querySelectorAll('lr-chat-composer')] as LyraChatComposer[];
    await withStart!.updateComplete;
    await withoutStart!.updateComplete;
    const rowOf = (el: LyraChatComposer): DOMRect =>
      el.shadowRoot!.querySelector('[part="row"]')!.getBoundingClientRect();
    const rectOf = (el: LyraChatComposer, part: string): DOMRect =>
      el.shadowRoot!.querySelector(`[part="${part}"]`)!.getBoundingClientRect();
    // RTL: start hugs the right edge, end the left edge.
    expect(Math.round(rectOf(withStart!, 'start').right)).to.equal(Math.round(rowOf(withStart!).right));
    expect(Math.round(rectOf(withStart!, 'end').left)).to.equal(Math.round(rowOf(withStart!).left));
    // An empty (hidden) start leaves end in place rather than pulling it to the inline start.
    expect(Math.round(rectOf(withoutStart!, 'end').left)).to.equal(Math.round(rowOf(withoutStart!).left));
    expect(rectOf(withoutStart!, 'end').top).to.be.at.least(rectOf(withoutStart!, 'textarea').bottom - 1);
  });

  it("keeps min-rows/max-rows growth and inner scrolling under 'below'", async () => {
    const el = (await fixture(html`
      <lr-chat-composer actions-layout="below" min-rows="2" max-rows="3"></lr-chat-composer>
    `)) as LyraChatComposer;
    const ta = textareaOf(el);
    const lineHeight = parseFloat(getComputedStyle(ta).lineHeight);
    const restingHeight = ta.getBoundingClientRect().height;
    expect(restingHeight).to.be.at.least(lineHeight * 2);
    el.value = 'one\ntwo\nthree\nfour\nfive\nsix';
    await el.updateComplete;
    await waitUntil(() => ta.style.overflowY === 'auto', 'textarea never switched to inner scrolling');
    const grownHeight = ta.getBoundingClientRect().height;
    expect(grownHeight).to.be.greaterThan(restingHeight);
    expect(grownHeight).to.be.at.most(lineHeight * 3 + parseFloat(getComputedStyle(ta).paddingTop) * 2 + 2);
  });
});

describe("native textarea surface", () => {
  it("spellcheck defaults to true", async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    expect(textareaOf(el).spellcheck).to.be.true;
  });

  it('parses spellcheck="FALSE" case-insensitively', async () => {
    const el = await fixture<LyraChatComposer>(
      html`<lr-chat-composer spellcheck="FALSE"></lr-chat-composer>`
    );
    expect(el.spellcheck).to.equal(false);
    expect(textareaOf(el).spellcheck).to.equal(false);
  });

  it("forwards native editing-assistance attributes onto the textarea", async () => {
    const el = (await fixture(html`
      <lr-chat-composer
        spellcheck="false"
        autocapitalize="off"
        autocorrect="off"
        wrap="hard"
        autocomplete="one-time-code"
        inputmode="numeric"
        enterkeyhint="send"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    const ta = textareaOf(el);
    expect(ta.spellcheck).to.be.false;
    expect(ta.getAttribute("autocapitalize")).to.equal("off");
    expect(ta.getAttribute("autocorrect")).to.equal("off");
    expect(ta.getAttribute("wrap")).to.equal("hard");
    expect(ta.getAttribute("autocomplete")).to.equal("one-time-code");
    expect(ta.getAttribute("inputmode")).to.equal("numeric");
    expect(ta.getAttribute("enterkeyhint")).to.equal("send");
    expect(el.autocorrect).to.be.false;
  });

  it("uses the canonical boolean autocorrect IDL while accepting string writes", async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    expect(el.autocorrect).to.be.true;
    expect(textareaOf(el).hasAttribute("autocorrect")).to.be.false;

    const compatible = el as unknown as { autocorrect: boolean | string };
    compatible.autocorrect = "off";
    await el.updateComplete;
    expect(el.autocorrect).to.be.false;
    expect(textareaOf(el).getAttribute("autocorrect")).to.equal("off");

    compatible.autocorrect = "sentences";
    await el.updateComplete;
    expect(el.autocorrect).to.be.true;
    expect(textareaOf(el).hasAttribute("autocorrect")).to.be.false;
  });

  it("forwards readonly/minlength/maxlength and mirrors intrinsic length validity", async () => {
    const el = (await fixture(html`
      <lr-chat-composer
        value="four"
        readonly
        minlength="5"
        maxlength="8"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    const textarea = textareaOf(el);
    expect(el.readonly).to.be.true;
    expect(textarea.readOnly).to.be.true;
    expect(textarea.minLength).to.equal(5);
    expect(textarea.maxLength).to.equal(8);
    expect(el.checkValidity(), "read-only bars intrinsic validation").to.be
      .true;

    el.readonly = false;
    await el.updateComplete;
    expect(el.checkValidity()).to.be.false;
    expect(el.validity.tooShort).to.be.true;
    expect(el.validationMessage).to.equal("Minimum length: 5.");

    el.value = "ninechars";
    await el.updateComplete;
    expect(el.validity.tooLong).to.be.true;
    expect(el.validationMessage).to.equal("Maximum length: 8.");

    el.strings = { inputTooLong: "At most {max} characters." };
    await el.updateComplete;
    expect(el.validationMessage).to.equal("At most 8 characters.");
    el.strings = {};

    el.minlength = undefined;
    el.maxlength = undefined;
    await el.updateComplete;
    expect(textarea.hasAttribute("minlength")).to.be.false;
    expect(textarea.hasAttribute("maxlength")).to.be.false;
    expect(el.checkValidity()).to.be.true;

    el.minlength = Number.NaN;
    el.maxlength = Number.POSITIVE_INFINITY;
    await el.updateComplete;
    expect(textarea.hasAttribute("minlength")).to.be.false;
    expect(textarea.hasAttribute("maxlength")).to.be.false;

    el.minlength = -1;
    el.maxlength = 7.9;
    await el.updateComplete;
    expect(textarea.hasAttribute("minlength")).to.be.false;
    expect(textarea.maxLength).to.equal(7);
  });

  it("blocks a same-dispatch edit after the host becomes read-only", async () => {
    const el = (await fixture(
      html`<lr-chat-composer value="stable"></lr-chat-composer>`
    )) as LyraChatComposer;
    const textarea = textareaOf(el);
    let nativeInputs = 0;
    let prefixedInputs = 0;
    el.addEventListener("input", () => nativeInputs++);
    el.addEventListener("lr-input", () => prefixedInputs++);
    el.addEventListener(
      "input",
      () => {
        el.readonly = true;
      },
      { capture: true }
    );
    textarea.value = "must not commit";
    textarea.dispatchEvent(
      new InputEvent("input", { data: "x", bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(el.value).to.equal("stable");
    expect(nativeInputs).to.equal(0);
    expect(prefixedInputs).to.equal(0);
  });

  it("ignores a synthetic input/change dispatch while effectively disabled, leaving the value unchanged", async () => {
    const el = (await fixture(
      html`<lr-chat-composer value="stable" disabled></lr-chat-composer>`
    )) as LyraChatComposer;
    const textarea = textareaOf(el);
    let nativeInputs = 0;
    let nativeChanges = 0;
    el.addEventListener("input", () => nativeInputs++);
    el.addEventListener("change", () => nativeChanges++);
    textarea.value = "attempted edit";
    textarea.dispatchEvent(
      new InputEvent("input", { data: "x", bubbles: true, composed: true })
    );
    textarea.dispatchEvent(
      new Event("change", { bubbles: true, composed: true })
    );
    expect(el.value).to.equal("stable");
    expect(nativeInputs).to.equal(0);
    expect(nativeChanges).to.equal(0);
  });

  it("stops a synthetic focus dispatch from bubbling out while effectively disabled", async () => {
    const el = (await fixture(
      html`<lr-chat-composer disabled></lr-chat-composer>`
    )) as LyraChatComposer;
    const textarea = textareaOf(el);
    let focused = false;
    el.addEventListener("focus", () => (focused = true));
    textarea.dispatchEvent(
      new FocusEvent("focus", { bubbles: true, composed: true })
    );
    expect(focused).to.be.false;
  });

  it("exposes focus, blur, selection, and range editing while keeping the form value synchronized", async () => {
    const form = (await fixture(html`
      <form>
        <lr-chat-composer name="message" value="hello world"></lr-chat-composer>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-chat-composer") as LyraChatComposer;
    const ta = textareaOf(el);

    expect(el.input?.getAttribute("part")).to.equal("textarea");
    el.focus();
    expect(el.shadowRoot!.activeElement === ta).to.be.true;

    el.setSelectionRange(6, 11, "forward");
    expect(el.selectionStart).to.equal(6);
    expect(el.selectionEnd).to.equal(11);
    expect(el.selectionDirection).to.equal("forward");

    el.setRangeText("there", 6, 11, "select");
    expect(el.value).to.equal("hello there");
    expect(new FormData(form).get("message")).to.equal("hello there");

    el.setSelectionRange(6, 11);
    el.setRangeText("world");
    expect(el.value).to.equal("hello world");
    expect(new FormData(form).get("message")).to.equal("hello world");

    el.select();
    expect(el.selectionStart).to.equal(0);
    expect(el.selectionEnd).to.equal(el.value.length);
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it("renders and sizes normally when the owner realm has no ResizeObserver support", async () => {
    const original = window.ResizeObserver;
    (window as unknown as { ResizeObserver?: unknown }).ResizeObserver =
      undefined;
    try {
      const el = (await fixture(
        html`<lr-chat-composer></lr-chat-composer>`
      )) as LyraChatComposer;
      expect(el.input).to.not.equal(null);
      expect(textareaOf(el).style.height).to.equal("");
      el.value = "line 1\nline 2";
      await el.updateComplete;
      expect(textareaOf(el).style.height).to.not.equal("");
    } finally {
      window.ResizeObserver = original;
    }
  });

  it("forwards host click() to the textarea unless effectively disabled", async () => {
    const enabled = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    enabled.click();
    expect(enabled.shadowRoot!.activeElement === textareaOf(enabled)).to.be
      .true;

    const fieldset = (await fixture(html`
      <fieldset disabled><lr-chat-composer></lr-chat-composer></fieldset>
    `)) as HTMLFieldSetElement;
    const disabled = fieldset.querySelector(
      "lr-chat-composer"
    ) as LyraChatComposer;
    disabled.click();
    expect(disabled.shadowRoot!.activeElement === null).to.be.true;
  });
});

describe("blur/focus bubbling", () => {
  it("re-dispatches a bubbling, composed blur event when the native textarea blurs", async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    const ta = textareaOf(el);
    ta.focus();
    const eventPromise = oneEvent(el, "blur");
    ta.blur();
    const ev = await eventPromise;
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it("re-dispatches a bubbling, composed focus event when the native textarea focuses", async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    const eventPromise = oneEvent(el, "focus");
    textareaOf(el).focus();
    const ev = await eventPromise;
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it('delivers exactly one realm-native focus/blur pair, and never lr-focus/lr-blur', async () => {
    const wrapper = await fixture(html`
      <div><lr-chat-composer></lr-chat-composer><button>Outside</button></div>
    `);
    const el = wrapper.querySelector("lr-chat-composer") as LyraChatComposer;
    const outside = wrapper.querySelector("button")!;
    const realm = el.ownerDocument.defaultView!;
    const focusEvents: FocusEvent[] = [];
    const blurEvents: FocusEvent[] = [];
    let prefixedFocus = 0;
    let prefixedBlur = 0;
    el.addEventListener("focus", (event) => focusEvents.push(event));
    el.addEventListener("blur", (event) => blurEvents.push(event));
    el.addEventListener("lr-focus", () => prefixedFocus++);
    el.addEventListener("lr-blur", () => prefixedBlur++);

    textareaOf(el).focus();
    outside.focus();
    expect(focusEvents).to.have.length(1);
    expect(blurEvents).to.have.length(1);
    expect(focusEvents[0]).to.be.instanceOf(realm.FocusEvent);
    expect(blurEvents[0]).to.be.instanceOf(realm.FocusEvent);
    expect(blurEvents[0]!.relatedTarget === outside).to.be.true;
    // v9 dropped the v8 lr-focus/lr-blur compatibility aliases -- only the native pair remains.
    expect(prefixedFocus).to.equal(0);
    expect(prefixedBlur).to.equal(0);
  });
});

describe("frame", () => {
  const baseOf = (el: LyraChatComposer): HTMLElement =>
    el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  const baseChrome = (el: LyraChatComposer) => {
    const s = getComputedStyle(baseOf(el));
    return {
      paddingTop: s.paddingTop,
      paddingLeft: s.paddingLeft,
      borderTopWidth: s.borderTopWidth,
      borderTopStyle: s.borderTopStyle,
      borderTopLeftRadius: s.borderTopLeftRadius,
      backgroundColor: s.backgroundColor,
      rowGap: s.rowGap,
      transitionProperty: s.transitionProperty,
    };
  };

  it('defaults to frame="card", rendering identically to that value restated', async () => {
    const implicit = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    const explicit = (await fixture(
      html`<lr-chat-composer frame="card"></lr-chat-composer>`
    )) as LyraChatComposer;

    expect(implicit.frame).to.equal("card");
    expect(implicit.getAttribute("frame")).to.equal("card");
    expect(baseChrome(explicit)).to.deep.equal(baseChrome(implicit));

    const chrome = baseChrome(implicit);
    expect(chrome.paddingTop).to.equal("8px"); // --lr-space-s
    expect(chrome.borderTopWidth).to.equal("1px");
    expect(chrome.borderTopStyle).to.equal("solid");
    expect(chrome.backgroundColor).to.not.equal("rgba(0, 0, 0, 0)");
  });

  it('keeps the configured card shadow while focused and restores the plain focus underline', async () => {
    const el = await fixture<LyraChatComposer>(html`
      <lr-chat-composer style="--lr-chat-composer-focus-shadow: inset 0 -3px 0 rgb(9, 9, 9)">
      </lr-chat-composer>
    `);
    const shadow = () => getComputedStyle(baseOf(el)).boxShadow;
    expect(shadow()).to.equal('none');
    el.style.setProperty('--lr-chat-composer-shadow', '0 8px 20px rgb(9, 9, 9)');
    const cardShadow = shadow();
    expect(cardShadow).to.contain('0px 8px 20px');
    await focusByKeyboard(textareaOf(el));
    expect(shadow()).to.equal(cardShadow);

    el.frame = 'plain';
    await el.updateComplete;
    expect(shadow()).to.contain('inset');
    expect(shadow()).to.contain('0px -3px');
    textareaOf(el).blur();
    expect(shadow()).to.equal('none');
  });

  it('drops border, background, padding and radius under frame="plain"', async () => {
    const el = (await fixture(
      html`<lr-chat-composer frame="plain"></lr-chat-composer>`
    )) as LyraChatComposer;
    expect(el.getAttribute("frame")).to.equal("plain");
    const chrome = baseChrome(el);
    expect(chrome.borderTopWidth).to.equal("0px");
    expect(chrome.borderTopLeftRadius).to.equal("0px");
    expect(chrome.backgroundColor).to.equal("rgba(0, 0, 0, 0)");
    expect(chrome.paddingTop).to.equal("0px");
    expect(chrome.paddingLeft).to.equal("0px");
    // The row layout survives the chrome reset -- only the box decoration goes.
    expect(chrome.rowGap).to.equal("4px"); // --lr-space-xs
  });

  it("keeps a visible focus affordance under plain, where there is no border left to recolor", async () => {
    // The card affordance is a transitioned border-color, so getComputedStyle reports the
    // mid-transition value right after focus -- zero out the duration to read the settled one.
    const card = (await fixture(
      html`<lr-chat-composer data-lr-theme-scope
        style="--lr-theme-transition-fast: 0s"
      ></lr-chat-composer>`
    )) as LyraChatComposer;
    const cardResting = getComputedStyle(baseOf(card)).borderTopColor;
    textareaOf(card).focus();
    expect(getComputedStyle(baseOf(card)).borderTopColor).to.not.equal(
      cardResting
    );

    const plain = (await fixture(
      html`<lr-chat-composer frame="plain"></lr-chat-composer>`
    )) as LyraChatComposer;
    const resting = getComputedStyle(baseOf(plain)).boxShadow;
    expect(resting).to.equal("none");
    textareaOf(plain).focus();
    const focused = getComputedStyle(baseOf(plain)).boxShadow;
    expect(focused).to.not.equal(resting);
    expect(focused).to.include("inset");
  });

  it("retunes the plain focus underline through the shared focus-ring tokens", async () => {
    const wrapper = (await fixture(html`
      <div data-lr-theme-scope
        style="--lr-theme-focus-ring-width: 5px; --lr-theme-color-focus: rgb(10, 20, 30)"
      >
        <lr-chat-composer frame="plain"></lr-chat-composer>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-chat-composer") as LyraChatComposer;
    await el.updateComplete;
    textareaOf(el).focus();
    const shadow = getComputedStyle(baseOf(el)).boxShadow;
    expect(shadow).to.include("rgb(10, 20, 30)");
    expect(shadow).to.include("-5px");
  });

  it('lets a consumer reshape or fully cede the plain focus underline via --lr-chat-composer-focus-shadow', async () => {
    const reshaped = (await fixture(html`
      <lr-chat-composer
        frame="plain"
        style="--lr-chat-composer-focus-shadow: inset 0 -3px 0 0 rgb(9, 9, 9)"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    textareaOf(reshaped).focus();
    expect(getComputedStyle(baseOf(reshaped)).boxShadow).to.include(
      'rgb(9, 9, 9)'
    );

    const ceded = (await fixture(html`
      <lr-chat-composer
        frame="plain"
        style="--lr-chat-composer-focus-shadow: none"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    textareaOf(ceded).focus();
    expect(getComputedStyle(baseOf(ceded)).boxShadow).to.equal('none');
  });

  it("leaves the disabled treatment and the transition the reduced-motion block overrides untouched under plain", async () => {
    const el = (await fixture(
      html`<lr-chat-composer frame="plain" disabled></lr-chat-composer>`
    )) as LyraChatComposer;
    const s = getComputedStyle(baseOf(el));
    expect(s.opacity).to.equal("0.5"); // --lr-opacity-disabled
    expect(s.cursor).to.equal("not-allowed");
    // The @media (prefers-reduced-motion: reduce) block targets [part='base'] unqualified by
    // frame, so what it overrides has to still be there for plain too.
    const card = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    expect(s.transitionProperty).to.equal(
      getComputedStyle(baseOf(card)).transitionProperty
    );
    expect(s.transitionProperty).to.equal("border-color");
  });

  it('is accessible under frame="plain" with the textarea focused', async () => {
    const el = (await fixture(html`
      <lr-chat-composer
        frame="plain"
        placeholder="Message the assistant…"
        value="Draft"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    textareaOf(el).focus();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === textareaOf(el)).to.be.true;
    await expect(el).to.be.accessible();
  });

  it('exposes no `appearance` property, and a stale appearance="plain" keeps the card chrome', async () => {
    // A stale appearance="plain" is deliberately an unrecognized attribute here (dev mode warns
    // about it via warnUnknownAttributes) -- stub console.warn around fixture creation so that
    // expected warning doesn't trip WTR_STRICT_CONSOLE.
    const originalWarn = console.warn;
    console.warn = () => {};
    let el: LyraChatComposer;
    try {
      el = (await fixture(
        html`<lr-chat-composer appearance="plain"></lr-chat-composer>`
      )) as LyraChatComposer;
    } finally {
      console.warn = originalWarn;
    }
    expect("appearance" in el, "appearance is gone from the instance").to.be
      .false;
    const chrome = baseChrome(el);
    expect(chrome.borderTopWidth, "the card border is still drawn").to.equal(
      "1px"
    );
    expect(
      chrome.backgroundColor,
      "the card background is still drawn"
    ).to.not.equal("rgba(0, 0, 0, 0)");
  });
});

describe('card chrome theming hooks', () => {
  const base = (el: LyraChatComposer) =>
    el.shadowRoot!.querySelector("[part='base']") as HTMLElement;

  it('repaints the card through --lr-chat-composer-bg/-border-color/-radius', async () => {
    const el = (await fixture(html`
      <lr-chat-composer
        style="--lr-chat-composer-bg: rgb(1, 2, 3); --lr-chat-composer-border-color: rgb(4, 5, 6); --lr-chat-composer-radius: 11px"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    const chrome = getComputedStyle(base(el));
    expect(chrome.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(chrome.borderTopColor).to.equal('rgb(4, 5, 6)');
    expect(chrome.borderTopLeftRadius).to.equal('11px');
  });

  it('leaves the card paint byte-identical when the hooks are unset', async () => {
    const control = (await fixture(html`<lr-chat-composer></lr-chat-composer>`)) as LyraChatComposer;
    const tokened = (await fixture(html`
      <lr-chat-composer
        style="--lr-chat-composer-bg: var(--lr-color-surface); --lr-chat-composer-border-color: var(--lr-color-border); --lr-chat-composer-radius: var(--lr-radius)"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    const unset = getComputedStyle(base(control));
    const explicit = getComputedStyle(base(tokened));
    expect(unset.backgroundColor).to.equal(explicit.backgroundColor);
    expect(unset.borderTopColor).to.equal(explicit.borderTopColor);
    expect(unset.borderTopLeftRadius).to.equal(explicit.borderTopLeftRadius);
    expect(unset.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
  });

  it('ignores the retired background token while the canonical token repaints the card', async () => {
    const alias = (await fixture(html`
      <lr-chat-composer style="--lr-chat-composer-background: rgb(1, 2, 3)"></lr-chat-composer>
    `)) as LyraChatComposer;
    expect(getComputedStyle(base(alias)).backgroundColor).to.not.equal('rgb(1, 2, 3)');
    const both = (await fixture(html`
      <lr-chat-composer
        style="--lr-chat-composer-background: rgb(1, 2, 3); --lr-chat-composer-bg: rgb(7, 8, 9)"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    expect(getComputedStyle(base(both)).backgroundColor).to.equal('rgb(7, 8, 9)');
  });

  it('resizes the card through --lr-chat-composer-padding/-gap', async () => {
    const el = (await fixture(html`
      <lr-chat-composer
        style="--lr-chat-composer-padding: 30px; --lr-chat-composer-gap: 20px"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    const chrome = getComputedStyle(base(el));
    expect(chrome.paddingTop).to.equal('30px');
    expect(chrome.paddingLeft).to.equal('30px');
    expect(chrome.rowGap).to.equal('20px');
  });

  for (const toolbarPlacement of ['above', 'actions']) {
    it(`sets the attachment chip gap independently with the toolbar at ${toolbarPlacement}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div>
          <lr-chat-composer actions-layout="below" toolbar-placement=${toolbarPlacement}>
            <button slot="toolbar" type="button">Model</button>
            <button slot="toolbar" type="button">Options</button>
            <span slot="chips">notes.txt</span>
            <span slot="chips">report.pdf</span>
          </lr-chat-composer>
        </div>
      `);
      const el = wrapper.querySelector<LyraChatComposer>('lr-chat-composer')!;
      await el.updateComplete;
      const part = (name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
      const chips = part('chips');
      const toolbar = part('toolbar');
      const row = part('row');
      expect(getComputedStyle(chips).display).to.equal('flex');
      expect(getComputedStyle(toolbar).display).to.equal('flex');
      expect(toolbar.parentElement === (toolbarPlacement === 'actions' ? row : base(el))).to.be.true;
      const toolbarGap = getComputedStyle(toolbar).gap;
      const rowGap = getComputedStyle(row).gap;
      expect(getComputedStyle(chips).gap).to.equal(toolbarGap);
      expect(getComputedStyle(base(el)).gap).to.equal(toolbarGap);

      wrapper.style.setProperty('--lr-chat-composer-chips-gap', '1px 2px');
      el.style.setProperty('--lr-chat-composer-gap', '20px');
      expect(getComputedStyle(chips).rowGap).to.equal('1px');
      expect(getComputedStyle(chips).columnGap).to.equal('2px');
      expect(getComputedStyle(base(el)).gap).to.equal('20px');
      expect(getComputedStyle(toolbar).gap).to.equal(toolbarGap);
      expect(getComputedStyle(row).gap).to.equal(rowGap);

      el.style.setProperty('--lr-chat-composer-chips-gap', '0px');
      expect(getComputedStyle(chips).gap).to.equal('0px');
      el.style.removeProperty('--lr-chat-composer-chips-gap');
      wrapper.style.removeProperty('--lr-chat-composer-chips-gap');
      expect(getComputedStyle(chips).gap).to.equal(toolbarGap);
    });
  }

  it('leaves the card padding/gap byte-identical when the hooks are unset', async () => {
    const control = (await fixture(html`<lr-chat-composer></lr-chat-composer>`)) as LyraChatComposer;
    const tokened = (await fixture(html`
      <lr-chat-composer
        style="--lr-chat-composer-padding: var(--lr-space-s); --lr-chat-composer-gap: var(--lr-space-xs)"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    const unset = getComputedStyle(base(control));
    const explicit = getComputedStyle(base(tokened));
    expect(unset.paddingTop).to.equal(explicit.paddingTop);
    expect(unset.rowGap).to.equal(explicit.rowGap);
  });

  it('keeps the brand focus-within border, which is state paint rather than card chrome', async () => {
    // The card affordance is a transitioned border-color, so the value right after focus is
    // mid-transition -- zero the duration and poll for the exact settled colour, read from an
    // unhooked control rather than restated here as a literal.
    const control = (await fixture(html`
      <lr-chat-composer data-lr-theme-scope style="--lr-theme-transition-fast: 0s"></lr-chat-composer>
    `)) as LyraChatComposer;
    textareaOf(control).focus();
    const focusedBorder = getComputedStyle(base(control)).borderTopColor;
    expect(focusedBorder).to.not.equal('rgb(4, 5, 6)');

    const el = (await fixture(html`
      <lr-chat-composer data-lr-theme-scope
        style="--lr-theme-transition-fast: 0s; --lr-chat-composer-border-color: rgb(4, 5, 6)"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    expect(getComputedStyle(base(el)).borderTopColor).to.equal('rgb(4, 5, 6)');
    textareaOf(el).focus();
    await waitUntil(
      () => getComputedStyle(base(el)).borderTopColor === focusedBorder,
      'the focus-within border reaches the brand colour even with the chrome hook set'
    );
  });
});
