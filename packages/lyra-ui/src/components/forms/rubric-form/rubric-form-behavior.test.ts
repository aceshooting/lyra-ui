import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-rubric-form.js';
import type { LyraRubricForm, RubricKey } from '../../lr-rubric-form.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';

expectLocaleFallback('ar-EG', ['rangeEnd', 'rangeStart', 'rubricSubmit']);

type CssEscapeHost = { escape?: (identifier: string) => string };

interface WindowWithCss extends Window {
  CSS: typeof CSS;
}

function createRealmFrame(): {
  iframe: HTMLIFrameElement;
  frameDocument: Document;
  frameWindow: WindowWithCss;
} {
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument;
  const frameWindow = iframe.contentWindow;
  if (!frameDocument || !frameWindow) {
    iframe.remove();
    throw new Error(
      "Could not create an iframe realm for the rubric-form test."
    );
  }
  return { iframe, frameDocument, frameWindow: frameWindow as WindowWithCss };
}

function replaceCssEscape(
  target: CssEscapeHost,
  replacement: CssEscapeHost["escape"]
): () => void {
  const previous = Object.getOwnPropertyDescriptor(target, "escape");
  Object.defineProperty(target, "escape", {
    configurable: true,
    writable: true,
    value: replacement,
  });
  return () => {
    if (previous) Object.defineProperty(target, "escape", previous);
    else Reflect.deleteProperty(target, "escape");
  };
}

const KEYS: RubricKey[] = [
  {
    key: "accuracy",
    type: "score",
    label: "Accuracy",
    min: 0,
    max: 5,
    step: 1,
    required: true,
  },
  {
    key: "category",
    type: "category",
    label: "Issue category",
    options: [
      { value: "hallucination", label: "Hallucination" },
      { value: "tone", label: "Tone" },
    ],
  },
  {
    key: "comment",
    type: "comment",
    label: "Notes",
    placeholder: "Optional notes",
  },
];

describe("lr-rubric-form", () => {
  it('rejects accessor-backed schema rows without invoking them while retaining a later valid row', async () => {
    let typeReads = 0;
    const accessorBacked: Record<string, unknown> = {
      key: 'accessor-backed',
      label: 'Accessor backed',
      placeholder: 'Write a note',
    };
    Object.defineProperty(accessorBacked, 'type', {
      enumerable: true,
      get(): never {
        typeReads += 1;
        throw new Error('do not invoke rubric accessors');
      },
    });
    const el = (await fixture(html`<lr-rubric-form></lr-rubric-form>`)) as LyraRubricForm;
    el.keys = [accessorBacked as unknown as RubricKey, { key: 'later', type: 'comment', label: 'Later' }];
    await el.updateComplete;

    expect(typeReads).to.equal(0);
    expect([...el.shadowRoot!.querySelectorAll('[part="field"]')].map((field) => field.getAttribute('data-key')))
      .to.deep.equal(['later']);
  });

  it("renders one control per key, in array order", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const fields = [...el.shadowRoot!.querySelectorAll('[part="field"]')].map(
      (f) => f.getAttribute("data-key")
    );
    expect(fields).to.deep.equal(["accuracy", "category", "comment"]);
    expect(el.shadowRoot!.querySelector('[data-key="accuracy"] lr-segmented'))
      .to.exist;
    expect(el.shadowRoot!.querySelector('[data-key="category"] lr-select')).to
      .exist;
    expect(el.shadowRoot!.querySelector('[data-key="comment"] lr-textarea')).to
      .exist;
  });

  it("uses one shared required marker for owned and child labels", async () => {
    const markerKeys: RubricKey[] = [
      { key: "score", type: "score", label: "Score", required: true },
      {
        key: "category",
        type: "category",
        label: "Category",
        required: true,
        options: [{ value: "one", label: "One" }],
      },
      {
        key: "categories",
        type: "category",
        label: "Categories",
        required: true,
        multiple: true,
        options: [{ value: "one", label: "One" }],
      },
      { key: "comment", type: "comment", label: "Comment", required: true },
      {
        key: "unsupported",
        type: "unsupported",
        label: "Unsupported",
        required: true,
      } as unknown as RubricKey,
    ];
    const el = (await fixture(html`
      <lr-rubric-form
        style="--lr-form-control-required-content: ' (required)'"
        .keys=${markerKeys}
      ></lr-rubric-form>
    `)) as LyraRubricForm;
    await el.updateComplete;

    for (const key of ["score", "unsupported"]) {
      const field = el.shadowRoot!.querySelector(
        `[data-key="${key}"]`
      ) as HTMLElement;
      const label = field.querySelector('[part="label"]') as HTMLElement;
      expect(field.hasAttribute("data-required"), `${key} field owns its label`)
        .to.be.true;
      expect(
        label.querySelectorAll("span[aria-hidden]").length,
        `${key} has no literal marker`
      ).to.equal(0);
      expect(
        getComputedStyle(label, "::after").content,
        `${key} shared marker`
      ).to.contain("required");
    }

    for (const key of ["category", "categories"]) {
      const categoryField = el.shadowRoot!.querySelector(
        `[data-key="${key}"]`
      ) as HTMLElement;
      const category = categoryField.querySelector(
        "lr-select, lr-checkbox-group"
      ) as HTMLElement & {
        updateComplete: Promise<boolean>;
      };
      await category.updateComplete;
      const categoryLabel = category.shadowRoot!.querySelector(
        '[part~="form-control-label"]'
      ) as HTMLElement;
      expect(
        categoryField.hasAttribute("data-required"),
        `${key} label stays child-owned`
      ).to.be.false;
      expect(
        category.querySelectorAll("span[aria-hidden]").length,
        `${key} has no literal marker`
      ).to.equal(0);
      expect(
        getComputedStyle(categoryLabel, "::after").content,
        `${key} shared marker`
      ).to.contain("required");
    }

    const commentField = el.shadowRoot!.querySelector(
      '[data-key="comment"]'
    ) as HTMLElement;
    const comment = commentField.querySelector("lr-textarea") as HTMLElement & {
      updateComplete: Promise<boolean>;
    };
    await comment.updateComplete;
    const commentLabel = comment.shadowRoot!.querySelector(
      '[part~="form-control-label"]'
    ) as HTMLElement;
    expect(
      commentField.hasAttribute("data-required"),
      "comment label stays child-owned"
    ).to.be.false;
    expect(
      comment.querySelectorAll("span[aria-hidden]").length,
      "comment has no literal marker"
    ).to.equal(0);
    expect(
      getComputedStyle(commentLabel, "::after").content,
      "comment shared marker"
    ).to.contain("required");
  });

  it("renders a score field with >10 discrete steps as lr-slider instead of lr-segmented", async () => {
    const keys: RubricKey[] = [
      { key: "score", type: "score", min: 0, max: 100, step: 1 },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-key="score"] lr-slider')).to
      .exist;
    expect(
      el.shadowRoot!.querySelector('[data-key="score"] lr-segmented') == null
    ).to.be.true;
  });

  it("names the required state in a score control's accessible label (slider and segmented)", async () => {
    const keys: RubricKey[] = [
      { key: "wide", type: "score", label: "Quality", min: 0, max: 100, step: 1, required: true },
      { key: "compact", type: "score", label: "Clarity", min: 1, max: 3, step: 1, required: true },
      { key: "optional", type: "score", label: "Tone", min: 0, max: 100, step: 1 },
    ];
    const el = (await fixture(html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`)) as LyraRubricForm;
    await el.updateComplete;
    const slider = el.shadowRoot!.querySelector('[data-key="wide"] lr-slider')!;
    const segmented = el.shadowRoot!.querySelector('[data-key="compact"] lr-segmented')!;
    const optional = el.shadowRoot!.querySelector('[data-key="optional"] lr-slider')!;
    expect(slider.getAttribute("aria-label")).to.equal("Quality. Required");
    expect(segmented.getAttribute("label")).to.equal("Clarity. Required");
    expect(optional.getAttribute("aria-label")).to.equal("Tone");
  });

  it("records the synthesized midpoint shown by an unanswered wide slider score", async () => {
    const keys: RubricKey[] = [
      {
        key: "quality",
        type: "score",
        min: 0,
        max: 100,
        step: 1,
        required: true,
      },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const slider = el.shadowRoot!.querySelector<
      HTMLElement & {
        value: number;
        updateComplete: Promise<unknown>;
      }
    >('[data-key="quality"] lr-slider')!;
    await slider.updateComplete;

    expect(slider.value, "the visible score").to.equal(50);
    expect(el.value["quality"], "the canonical recorded score").to.equal(50);
    expect(el.checkValidity(), "the displayed answer satisfies requiredness").to
      .be.true;
  });

  it("localizes visible segmented scores like slider scores while preserving raw values", async () => {
    const keys: RubricKey[] = [
      { key: "compact", type: "score", min: 0, max: 2, step: 1 },
      { key: "wide", type: "score", min: 0, max: 2000, step: 1 },
    ];
    const el = (await fixture(html`
      <lr-rubric-form
        locale="ar-EG"
        .keys=${keys}
        .value=${{ compact: 1, wide: 1234 }}
      ></lr-rubric-form>
    `)) as LyraRubricForm;
    await el.updateComplete;
    const segmented = el.shadowRoot!.querySelector(
      '[data-key="compact"] lr-segmented'
    ) as HTMLElement & {
      items: Array<{ value: string; label: string }>;
      updateComplete: Promise<boolean>;
    };
    const slider = el.shadowRoot!.querySelector(
      '[data-key="wide"] lr-slider'
    ) as HTMLElement & {
      shadowRoot: ShadowRoot;
      updateComplete: Promise<boolean>;
    };
    await segmented.updateComplete;
    await slider.updateComplete;

    const formatter = new Intl.NumberFormat("ar-EG", {
      maximumFractionDigits: 20,
    });
    expect(segmented.items.map((item) => item.value)).to.deep.equal([
      "0",
      "1",
      "2",
    ]);
    expect(segmented.items.map((item) => item.label)).to.deep.equal(
      [0, 1, 2].map((value) => formatter.format(value))
    );
    expect(
      slider.shadowRoot.querySelector('[part="value"]')!.textContent
    ).to.equal(formatter.format(1234));
    expect(el.value).to.deep.equal({ compact: 1, wide: 1234 });
  });

  it("enumerates a single-point extreme score domain without a non-advancing loop", async () => {
    const key: RubricKey = {
      key: "score",
      type: "score",
      min: Number.MAX_VALUE,
      max: Number.MAX_VALUE,
      step: 1,
    };
    const detached = document.createElement("lr-rubric-form") as LyraRubricForm;
    const values = (
      detached as unknown as {
        scoreValues(candidate: RubricKey): number[];
      }
    ).scoreValues(key);
    expect(values).to.deep.equal([Number.MAX_VALUE]);

    const el = (await fixture(
      html`<lr-rubric-form .keys=${[key]}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const segmented = el.shadowRoot!.querySelector(
      '[data-key="score"] lr-segmented'
    ) as (HTMLElement & { items: Array<{ value: string }> }) | null;
    expect(segmented !== null).to.be.true;
    expect(segmented!.items.map((item) => item.value)).to.deep.equal([
      String(Number.MAX_VALUE),
    ]);
  });

  it("renders a multiple category field as lr-checkbox-group with slotted lr-checkbox options", async () => {
    const keys: RubricKey[] = [
      {
        key: "tags",
        type: "category",
        multiple: true,
        options: [{ value: "a" }, { value: "b" }],
      },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const group = el.shadowRoot!.querySelector(
      '[data-key="tags"] lr-checkbox-group'
    ) as HTMLElement;
    expect(group != null).to.equal(true);
    expect(group.querySelectorAll("lr-checkbox").length).to.equal(2);
  });

  it("emits lr-input with the full value object when a score control changes", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const segmented = el.shadowRoot!.querySelector(
      '[data-key="accuracy"] lr-segmented'
    ) as HTMLElement;
    setTimeout(() =>
      segmented.dispatchEvent(
        new CustomEvent("lr-change", { detail: { value: "4" } })
      )
    );
    const ev = await oneEvent(el, "lr-input");
    expect(ev.detail.value.accuracy).to.equal(4);
  });

  it("keeps a real segmented pick's lr-change-request inside and reports the score as its own lr-input", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const segmented = el.shadowRoot!.querySelector(
      '[data-key="accuracy"] lr-segmented'
    ) as HTMLElement & { updateComplete: Promise<unknown> };
    await segmented.updateComplete;
    let requestLeaks = 0;
    el.addEventListener("lr-change-request", () => requestLeaks++);
    const input = oneEvent(el, "lr-input");
    segmented.shadowRoot!.querySelector<HTMLElement>('[part~="segment"][data-value="4"]')!.click();
    expect((await input).detail.value.accuracy).to.equal(4);
    expect(requestLeaks).to.equal(0);
  });

  it("emits lr-input with the full value object when a multiple category control changes", async () => {
    const keys: RubricKey[] = [
      {
        key: "tags",
        type: "category",
        multiple: true,
        options: [{ value: "a" }, { value: "b" }],
      },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const group = el.shadowRoot!.querySelector(
      '[data-key="tags"] lr-checkbox-group'
    ) as HTMLElement;
    setTimeout(() =>
      group.dispatchEvent(
        new CustomEvent("lr-change", { detail: { value: ["a", "b"] } })
      )
    );
    const ev = await oneEvent(el, "lr-input");
    expect(ev.detail.value.tags).to.deep.equal(["a", "b"]);
    expect(Object.isFrozen(ev.detail)).to.equal(true);
    expect(Object.isFrozen(ev.detail.value)).to.equal(true);
    expect(Object.isFrozen(ev.detail.value.tags)).to.equal(true);
  });

  it("emits one host lr-input event for one bubbling comment-field lr-input event", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    const textarea = el.shadowRoot!.querySelector(
      '[data-key="comment"] lr-textarea'
    ) as HTMLElement;
    let count = 0;
    el.addEventListener("lr-input", () => count++);

    textarea.dispatchEvent(
      new CustomEvent("lr-input", {
        detail: { value: "Clear and accurate" },
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;

    expect(count).to.equal(1);
  });

  it("emits lr-validity-change on mount and again once a required field is filled", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    expect(el.checkValidity()).to.be.false;
    setTimeout(() => {
      el.value = { ...el.value, accuracy: 3 };
    });
    const ev = await oneEvent(el, "lr-validity-change");
    expect(ev.detail.valid).to.be.true;
  });

  it('honors a nested comment control canceling the submit shortcut', async () => {
    const el = await fixture<LyraRubricForm>(html`
      <lr-rubric-form .keys=${[{ key: 'comment', type: 'comment', label: 'Comment' }]}></lr-rubric-form>
    `);
    const comment = el.shadowRoot!.querySelector('[data-key="comment"] lr-textarea')!;
    let submits = 0;
    el.addEventListener('lr-submit', () => { submits++; });
    comment.addEventListener('keydown', event => event.preventDefault(), { once: true });
    const shortcut = (): KeyboardEvent => new KeyboardEvent('keydown', {
      key: 'Enter', ctrlKey: true, bubbles: true, composed: true, cancelable: true,
    });
    comment.dispatchEvent(shortcut());
    expect(submits).to.equal(0);
    comment.dispatchEvent(shortcut());
    expect(submits).to.equal(1);
  });

  it("emits lr-submit with the value and itemId only after validity passes", async () => {
    const el = (await fixture(
      html`<lr-rubric-form
        .keys=${KEYS}
        item-id="item-1"
        .value=${{ accuracy: 5 }}
      ></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const submit = el.shadowRoot!.querySelector(
      '[part="submit"]'
    ) as HTMLElement;
    setTimeout(() => submit.click());
    const ev = await oneEvent(el, "lr-submit");
    expect(ev.detail).to.deep.equal({
      value: { accuracy: 5 },
      itemId: "item-1",
    });
    expect(Object.isFrozen(ev.detail)).to.equal(true);
    expect(Object.isFrozen(ev.detail.value)).to.equal(true);
  });

  it("returns fresh deeply frozen value snapshots without exposing owned arrays", async () => {
    const el = (await fixture(html`
      <lr-rubric-form
        .keys=${[
          {
            key: "tags",
            type: "category",
            multiple: true,
            options: [{ value: "a" }],
          },
        ]}
        .value=${{ tags: ["a"] }}
      ></lr-rubric-form>
    `)) as LyraRubricForm;
    const first = el.value;
    const second = el.value;

    expect(first).to.deep.equal({ tags: ["a"] });
    expect(Object.isFrozen(first)).to.equal(true);
    expect(Object.isFrozen(first["tags"])).to.equal(true);
    expect(first === second).to.equal(false);
    expect(first["tags"] === second["tags"]).to.equal(false);
  });

  it("does not emit lr-submit when validity fails, and reveals the error", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} item-id="item-1"></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const submit = el.shadowRoot!.querySelector(
      '[part="submit"]'
    ) as HTMLElement;
    let fired = false;
    el.addEventListener("lr-submit", () => (fired = true));
    submit.click();
    await el.updateComplete;
    expect(fired).to.be.false;
    const error = el.shadowRoot!.querySelector(
      '[data-key="accuracy"] [part="error"]'
    )!;
    expect(error.textContent?.trim().length).to.be.greaterThan(0);
    expect(error.getAttribute("role")).to.equal(null);
    expect(
      el.shadowRoot!.querySelectorAll(
        '[role="alert"], [role="status"], [aria-live]'
      ).length
    ).to.equal(0);
    const score = el.shadowRoot!.querySelector(
      '[data-key="accuracy"] .control'
    )!;
    expect(
      score.getAttribute("label") ?? score.getAttribute("aria-label")
    ).to.contain(error.textContent?.trim());
  });

  it("switches the submit label between rubricSubmit and rubricSubmitAndNext based on has-next", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} has-next></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="submit"]')!.textContent!.trim()
    ).to.equal("Submit and next");
  });

  it("emits lr-skip without validating when skippable", async () => {
    const el = (await fixture(
      html`<lr-rubric-form
        .keys=${KEYS}
        item-id="item-1"
        skippable
      ></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const skip = el.shadowRoot!.querySelector('[part="skip"]') as HTMLElement;
    setTimeout(() => skip.click());
    const ev = await oneEvent(el, "lr-skip");
    expect(ev.detail).to.deep.equal({ itemId: "item-1" });
  });

  it("resets touched/error-reveal state when itemId changes", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} item-id="item-1"></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.reportValidity();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-key="accuracy"] [part="error"]'))
      .to.exist;
    el.itemId = "item-2";
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[data-key="accuracy"] [part="error"]') ==
        null
    ).to.be.true;
  });

  it("forwards required to lr-select, lr-checkbox-group, and lr-textarea, matching each sibling’s own required-driven aria state", async () => {
    const keys: RubricKey[] = [
      {
        key: "category",
        type: "category",
        required: true,
        options: [{ value: "a" }],
      },
      { key: "optionalCategory", type: "category", options: [{ value: "a" }] },
      {
        key: "tags",
        type: "category",
        multiple: true,
        required: true,
        options: [{ value: "a" }, { value: "b" }],
      },
      { key: "comment", type: "comment", required: true },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector(
      '[data-key="category"] lr-select'
    ) as HTMLElement & {
      required: boolean;
    };
    const optionalSelect = el.shadowRoot!.querySelector(
      '[data-key="optionalCategory"] lr-select'
    ) as HTMLElement & {
      required: boolean;
    };
    const group = el.shadowRoot!.querySelector(
      '[data-key="tags"] lr-checkbox-group'
    ) as HTMLElement & {
      required: boolean;
    };
    const textarea = el.shadowRoot!.querySelector(
      '[data-key="comment"] lr-textarea'
    ) as HTMLElement & {
      required: boolean;
    };
    expect(select.required).to.be.true;
    expect(optionalSelect.required).to.be.false;
    expect(group.required).to.be.true;
    expect(textarea.required).to.be.true;
  });

  it("does not steal focus when item-id is set directly in initial markup (mount, not a real transition)", async () => {
    const el = (await fixture(
      html`<lr-rubric-form item-id="item-1" .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    // `=== null` (rather than a direct chai `.to.equal(node)` on a real
    // element) throughout this focus-assertion block on purpose: comparing
    // first to a plain boolean sidesteps chai ever needing to format a live
    // custom element into a failure message.
    expect(el.shadowRoot!.activeElement === null).to.be.true;
  });

  it("does not arm the mount-time auto-focus for a property set before the component has ever updated (regression)", () => {
    // The DOM-focus assertion above can't, by itself, distinguish "correctly
    // skipped" from an unrelated, unavoidable one-tick gap: every sibling
    // control this component renders (segmented/slider/select/textarea/
    // checkbox-group) forwards `.focus()` into its own shadow DOM, which
    // can't exist before that control's own first, async Lit update runs --
    // so a focus *attempt* made at true first-render time is always a no-op
    // regardless of this bug. Inspecting the private flag `set itemId()`
    // uses to arm `focusFirstControl()` gives a direct, synchronous,
    // race-free signal instead: it must still be `false` right after
    // upgrade with `item-id` set in markup, before this component's first
    // update has ever run.
    const container = document.createElement("div");
    document.body.appendChild(container);
    try {
      render(
        html`<lr-rubric-form item-id="item-1" .keys=${KEYS}></lr-rubric-form>`,
        container
      );
      const el = container.querySelector("lr-rubric-form") as unknown as {
        pendingFocusFirst: boolean;
      };
      expect(el.pendingFocusFirst).to.be.false;
    } finally {
      container.remove();
    }
  });

  it("publishes custom, own-disabled, and fieldset-disabled validity as frozen deduplicated snapshots", async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset>
        <lr-rubric-form
          .keys=${KEYS}
          .value=${{ accuracy: 3 }}
        ></lr-rubric-form>
      </fieldset>
    `);
    const el = fieldset.querySelector("lr-rubric-form") as LyraRubricForm;
    await el.updateComplete;
    const snapshots: CustomEvent<{
      valid: boolean;
      errors: Record<string, string>;
    }>[] = [];
    el.addEventListener("lr-validity-change", (event) => snapshots.push(event));

    el.setCustomValidity("Rejected by policy.");
    expect(snapshots).to.have.lengthOf(1);
    expect(snapshots[0]!.detail).to.deep.equal({
      valid: false,
      errors: { base: "Rejected by policy." },
    });
    expect(Object.isFrozen(snapshots[0]!.detail)).to.equal(true);
    expect(Object.isFrozen(snapshots[0]!.detail.errors)).to.equal(true);
    expect(el.errors).to.deep.equal({ base: "Rejected by policy." });

    el.setCustomValidity("Rejected by policy.");
    expect(
      snapshots,
      "an identical effective snapshot is deduplicated"
    ).to.have.lengthOf(1);

    el.disabled = true;
    expect(snapshots[1]!.detail).to.deep.equal({ valid: true, errors: {} });
    expect(el.willValidate).to.equal(false);
    el.disabled = false;
    expect(snapshots[2]!.detail.valid).to.equal(false);

    fieldset.disabled = true;
    await el.updateComplete;
    expect(snapshots[3]!.detail).to.deep.equal({ valid: true, errors: {} });
    expect(el.willValidate).to.equal(false);
    fieldset.disabled = false;
    await el.updateComplete;
    expect(snapshots[4]!.detail.valid).to.equal(false);
  });

  it("still focuses the first control on a genuine itemId transition after mount", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.itemId = "item-1";
    await el.updateComplete;
    const segmented = el.shadowRoot!.querySelector(
      '[data-key="accuracy"] lr-segmented'
    );
    expect(el.shadowRoot!.activeElement === segmented).to.be.true;
    el.itemId = "item-2";
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === segmented).to.be.true;
  });

  it("uses the adopted owner realm CSS escape to resolve a special-key validity anchor", async () => {
    const specialKey = 'target"] [data-key="decoy';
    const keys: RubricKey[] = [
      { key: specialKey, type: "comment", required: true },
      { key: "decoy", type: "comment", required: true },
    ];
    const { iframe, frameDocument, frameWindow } = createRealmFrame();
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    el.remove();
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await el.updateComplete;

    const ownerEscape = frameWindow.CSS.escape.bind(frameWindow.CSS);
    let ownerCalls = 0;
    const restoreOwner = replaceCssEscape(frameWindow.CSS, (identifier) => {
      ownerCalls += 1;
      return ownerEscape(identifier);
    });
    const restoreAmbient = replaceCssEscape(CSS, () => "decoy");
    try {
      const anchor = el[VALIDITY_ANCHOR]();
      expect(ownerCalls).to.equal(1);
      expect(anchor?.closest("[data-key]")?.getAttribute("data-key")).to.equal(
        specialKey
      );
    } finally {
      restoreAmbient();
      restoreOwner();
      el.remove();
      iframe.remove();
    }
  });

  it("uses an exact key scan for adopted initial focus when owner CSS escape is missing or throws", async () => {
    const specialKey = 'target"] [data-key="decoy';
    const keys: RubricKey[] = [
      { key: specialKey, type: "comment" },
      { key: "decoy", type: "comment" },
    ];
    for (const mode of ["missing", "throwing"] as const) {
      const { iframe, frameDocument, frameWindow } = createRealmFrame();
      const el = (await fixture(
        html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
      )) as LyraRubricForm;
      el.remove();
      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;

      let ownerCalls = 0;
      const restoreOwner = replaceCssEscape(
        frameWindow.CSS,
        mode === "missing"
          ? undefined
          : () => {
              ownerCalls += 1;
              throw new Error("owner CSS escape unavailable");
            }
      );
      const restoreAmbient = replaceCssEscape(CSS, () => "decoy");
      try {
        el.itemId = `item-${mode}`;
        await el.updateComplete;

        const active = el.shadowRoot!.activeElement as HTMLElement | null;
        expect(
          active?.closest("[data-key]")?.getAttribute("data-key")
        ).to.equal(specialKey);
        expect(ownerCalls).to.equal(mode === "throwing" ? 1 : 0);
      } finally {
        restoreAmbient();
        restoreOwner();
        el.remove();
        iframe.remove();
      }
    }
  });

  it("renders a .strings override for the empty-keys message", async () => {
    const el = (await fixture(
      html`<lr-rubric-form
        .strings=${{ noData: "Rien à évaluer" }}
      ></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="empty"]')!.textContent
    ).to.equal("Rien à évaluer");
  });

  it("localizes the required-field and unsupported-field-type messages via .strings, reaching the DOM", async () => {
    const keys = [
      {
        key: "accuracy",
        type: "score",
        min: 0,
        max: 5,
        step: 1,
        required: true,
      },
      { key: "x", type: "bogus" },
    ] as unknown as RubricKey[];
    const el = (await fixture(
      html`<lr-rubric-form
        .keys=${keys}
        .strings=${{
          fieldRequired: "Ce champ est requis.",
          unsupportedFieldType: 'Type de champ non pris en charge : "{type}".',
        }}
      ></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.reportValidity();
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[data-key="accuracy"] [part="error"]')!
        .textContent
    ).to.equal("Ce champ est requis.");
    expect(
      el.shadowRoot!.querySelector('[part="unsupported"]')!.textContent
    ).to.equal('Type de champ non pris en charge : "bogus".');
  });

  it("localizes the submit/submit-and-next/skip button labels via .strings", async () => {
    const el = (await fixture(
      html`<lr-rubric-form
        .keys=${KEYS}
        skippable
        .strings=${{
          rubricSubmit: "Envoyer",
          rubricSubmitAndNext: "Envoyer et suivant",
          rubricSkip: "Passer",
        }}
      ></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="submit"]')!.textContent!.trim()
    ).to.equal("Envoyer");
    expect(
      el.shadowRoot!.querySelector('[part="skip"]')!.textContent!.trim()
    ).to.equal("Passer");
    el.hasNext = true;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="submit"]')!.textContent!.trim()
    ).to.equal("Envoyer et suivant");
  });

  it("renders a visible unsupported-field note for a key outside the three types and marks the form invalid", async () => {
    const keys = [{ key: "x", type: "bogus" }] as unknown as RubricKey[];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="unsupported"]')).to.exist;
    expect(el.checkValidity()).to.be.false;
  });

  it("participates in a form: submits the value as JSON under name", async () => {
    const form = (await fixture(html`
      <form>
        <lr-rubric-form
          name="rubric"
          .keys=${KEYS}
          .value=${{ accuracy: 3 }}
        ></lr-rubric-form>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-rubric-form") as LyraRubricForm;
    await el.updateComplete;
    const data = new FormData(form);
    expect(JSON.parse(data.get("rubric") as string).accuracy).to.equal(3);
  });

  it("renders noData when keys is empty", async () => {
    const el = (await fixture(
      html`<lr-rubric-form></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="empty"]')!.textContent
    ).to.equal("No data");
  });

  it("registers its score and comment controls as a side effect of importing lr-rubric-form.js (regression)", async () => {
    // Importing the *.class.js module alone never calls defineElement -- only the barrel (*.js)
    // does. A component that imports a composed control via its .class.js path renders an
    // un-upgraded, plain HTMLElement for it, silently breaking anything that calls a method on
    // that control. The category controls register when a category key first renders.
    expect(customElements.get("lr-segmented")).to.exist;
    expect(customElements.get("lr-slider")).to.exist;
    expect(customElements.get("lr-textarea")).to.exist;
  });

  it("is accessible", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} skippable has-next></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it("renders aggregate label, hint, and error chrome with same-shadow ARIA links", async () => {
    const el = (await fixture(html`
      <lr-rubric-form
        label="Review rubric"
        hint="Score every dimension"
        error-text="Review could not be saved"
        .keys=${KEYS}
      >
        <span slot="label">for this response</span>
        <span slot="hint">before submitting</span>
        <span slot="error">Try again</span>
      </lr-rubric-form>
    `)) as LyraRubricForm;
    const group = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const label = el.shadowRoot!.querySelector(
      '[part~="aggregate-label"]'
    ) as HTMLElement;
    const hint = el.shadowRoot!.querySelector(
      '[part~="aggregate-hint"]'
    ) as HTMLElement;
    const error = el.shadowRoot!.querySelector(
      '[part~="aggregate-error"]'
    ) as HTMLElement;

    expect(label.textContent).to.contain("Review rubric");
    expect(
      label.querySelector("slot")!.assignedElements()[0]?.textContent
    ).to.contain("for this response");
    expect(hint.textContent).to.contain("Score every dimension");
    expect(
      hint
        .querySelector<HTMLSlotElement>('slot[name="hint"]')!
        .assignedElements()[0]?.textContent
    ).to.contain("before submitting");
    expect(error.textContent).to.contain("Review could not be saved");
    expect(
      error.querySelector("slot")!.assignedElements()[0]?.textContent
    ).to.contain("Try again");
    expect(group.getAttribute("aria-labelledby")).to.equal(label.id);
    expect(group.getAttribute("aria-describedby")?.split(/\s+/)).to.deep.equal([
      error.id,
      hint.id,
    ]);

    el.setAttribute("aria-label", "");
    await el.updateComplete;
    expect(group.hasAttribute("aria-label")).to.equal(true);
    expect(group.getAttribute("aria-label")).to.equal("");
    expect(group.hasAttribute("aria-labelledby")).to.equal(false);
  });

  it("renders a blocking aggregate custom error when no errorText or error slot is supplied", async () => {
    const el = (await fixture(html`
      <lr-rubric-form label="Review rubric" .keys=${KEYS}></lr-rubric-form>
    `)) as LyraRubricForm;
    el.setCustomValidity("This response was already reviewed");
    await el.updateComplete;
    const group = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector(
      '[part~="aggregate-error"]'
    ) as HTMLElement;
    expect(error.hidden).to.equal(false);
    expect(error.textContent).to.contain("This response was already reviewed");
    expect(group.getAttribute("aria-describedby")?.split(/\s+/)).to.include(
      error.id
    );

    el.setCustomValidity("");
    await el.updateComplete;
    expect(error.hidden).to.equal(true);
    expect(group.hasAttribute("aria-describedby")).to.equal(false);
  });

  it("honors and can unset aggregate label/hint SSR presence hints", async () => {
    const el = (await fixture(html`
      <lr-rubric-form
        with-label
        with-hint
        hint="Supporting context"
      ></lr-rubric-form>
    `)) as LyraRubricForm;
    const label = el.shadowRoot!.querySelector(
      '[part~="aggregate-label"]'
    ) as HTMLElement;
    const hint = el.shadowRoot!.querySelector(
      '[part~="aggregate-hint"]'
    ) as HTMLElement;
    expect(label.hidden).to.equal(false);
    expect(hint.hidden).to.equal(false);
    expect(hint.textContent).to.contain("Supporting context");

    el.withLabel = false;
    el.withHint = false;
    el.hint = "";
    await el.updateComplete;
    expect(label.hidden).to.equal(true);
    expect(hint.hidden).to.equal(true);
  });

  it("exposes ElementInternals-backed getters: form, validity, validationMessage, willValidate", async () => {
    const form = (await fixture(html`
      <form>
        <lr-rubric-form name="rubric" .keys=${KEYS}></lr-rubric-form>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-rubric-form") as LyraRubricForm;
    await el.updateComplete;
    // Assert `labels.length` (a number), never the NodeList itself: a *failing* chai assertion whose
    // `actual` is a DOM node/NodeList hangs the whole wtr session, because @web/test-runner-mocha
    // ships `err.actual` verbatim in the `wtr-session-finished` message and @web/dev-server-core
    // serializes that message via `structuredClone()`, which throws DataCloneError on DOM values.
    // The run then reports `0 passed, 0 failed` only when the per-file watchdog expires.
    expect(el.labels.length).to.equal(0);
    expect(el.form === form).to.equal(true);
    expect(el.validity.valid).to.be.false;
    expect(el.validationMessage).to.be.a("string");
    expect(el.willValidate).to.be.true;
  });

  it("exposes a frozen snapshot of the current per-key errors via the errors getter", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.reportValidity();
    await el.updateComplete;
    expect(el.errors).to.deep.equal({ accuracy: "This field is required." });
    const snapshot = el.errors;
    expect(Object.isFrozen(snapshot)).to.equal(true);
    expect(el.errors["accuracy"]).to.equal("This field is required.");
  });

  it("normalizes a nullish keys/value assignment to the safe empty defaults", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.keys = null as unknown as RubricKey[];
    el.value = undefined as unknown as typeof el.value;
    await el.updateComplete;
    expect(el.keys).to.deep.equal([]);
    expect(el.value).to.deep.equal({});
    expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
  });

  it("normalizes a nullish itemId to an empty string and removes the item-id attribute", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} item-id="item-1"></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    expect(el.hasAttribute("item-id")).to.be.true;
    el.itemId = null as unknown as string;
    expect(el.itemId).to.equal("");
    // Asserted both before and after the pending update flushes: the setter removes the
    // attribute synchronously, and the reflecting converter omits an empty string.
    expect(el.hasAttribute("item-id")).to.be.false;
    await el.updateComplete;
    expect(el.hasAttribute("item-id")).to.be.false;
  });

  it("toggles the name attribute on and off as the name property changes", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.name = "rubric";
    await el.updateComplete;
    expect(el.getAttribute("name")).to.equal("rubric");
    el.name = "";
    // Asserted both before and after the pending update flushes: the setter removes the
    // attribute synchronously, and the reflecting converter omits an empty string.
    expect(el.hasAttribute("name")).to.be.false;
    await el.updateComplete;
    expect(el.hasAttribute("name")).to.be.false;
  });

  it("renders a slider (not segmented) for score keys with a non-positive step, a fractional bound, a fractional step count, or a negative step count", async () => {
    const keys: RubricKey[] = [
      { key: "zeroStep", type: "score", min: 0, max: 5, step: 0 },
      { key: "fracMin", type: "score", min: 0.5, max: 5, step: 1 },
      { key: "fracCount", type: "score", min: 0, max: 5, step: 2 },
      { key: "negCount", type: "score", min: 5, max: 0, step: 1 },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    for (const k of keys) {
      expect(
        el.shadowRoot!.querySelector(`[data-key="${k.key}"] lr-slider`),
        `${k.key} should be lr-slider`
      ).to.exist;
      expect(
        el.shadowRoot!.querySelector(`[data-key="${k.key}"] lr-segmented`) ==
          null,
        `${k.key} should not be lr-segmented`
      ).to.be.true;
    }
  });

  it("applies the full default score domain (min 0, max 5, step 1) when a score key omits all three, rendering it as segmented", async () => {
    const keys: RubricKey[] = [{ key: "bare", type: "score" }];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const segmented = el.shadowRoot!.querySelector(
      '[data-key="bare"] lr-segmented'
    ) as HTMLElement & {
      items: { value: string }[];
    };
    expect(segmented != null).to.equal(true);
    expect(segmented.items.map((i) => i.value)).to.deep.equal([
      "0",
      "1",
      "2",
      "3",
      "4",
      "5",
    ]);
  });

  it("applies default min/step (0/1) to a slider score field and reflects a preset numeric value", async () => {
    const keys: RubricKey[] = [{ key: "s2", type: "score", max: 100 }];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys} .value=${{ s2: 42 }}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const slider = el.shadowRoot!.querySelector(
      '[data-key="s2"] lr-slider'
    ) as HTMLElement & { value: number };
    expect(slider != null).to.equal(true);
    expect(slider.value).to.equal(42);
  });

  it("defaults to an empty option list for a category field with no options, and reflects a preset string value in a single-select", async () => {
    const keys: RubricKey[] = [
      { key: "catNoOpts", type: "category" },
      {
        key: "category",
        type: "category",
        options: [{ value: "hallucination" }, { value: "tone" }],
      },
    ];
    const el = (await fixture(
      html`<lr-rubric-form
        .keys=${keys}
        .value=${{ category: "tone" }}
      ></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const emptySelect = el.shadowRoot!.querySelector(
      '[data-key="catNoOpts"] lr-select'
    ) as HTMLElement;
    expect(emptySelect != null).to.equal(true);
    expect(emptySelect.querySelectorAll("lr-option").length).to.equal(0);
    const select = el.shadowRoot!.querySelector(
      '[data-key="category"] lr-select'
    ) as HTMLElement & { value: string };
    expect(select.value).to.equal("tone");
  });

  it("renders the description paragraph for a key that has one", async () => {
    const keys: RubricKey[] = [
      {
        key: "accuracy",
        type: "score",
        min: 0,
        max: 5,
        step: 1,
        description: "How factually accurate is the response?",
      },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const desc = el.shadowRoot!.querySelector(
      '[data-key="accuracy"] [part="description"]'
    );
    expect(desc != null).to.equal(true);
    expect(desc!.textContent).to.equal(
      "How factually accurate is the response?"
    );
  });

  it("reflects a preset string value in a comment field's textarea", async () => {
    const keys: RubricKey[] = [{ key: "comment", type: "comment" }];
    const el = (await fixture(
      html`<lr-rubric-form
        .keys=${keys}
        .value=${{ comment: "Looks correct." }}
      ></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector(
      '[data-key="comment"] lr-textarea'
    ) as HTMLElement & {
      value: string;
    };
    expect(textarea.value).to.equal("Looks correct.");
  });

  it("drops undeclared circular data before the canonical value reaches FormData", async () => {
    const form = (await fixture(html`
      <form>
        <lr-rubric-form name="rubric" .keys=${KEYS}></lr-rubric-form>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-rubric-form") as LyraRubricForm;
    await el.updateComplete;
    const circular: Record<string, unknown> = {};
    circular["self"] = circular;
    expect(() => {
      el.value = circular as unknown as typeof el.value;
    }).to.not.throw();
    await el.updateComplete;
    const data = new FormData(form);
    expect(data.get("rubric")).to.equal("{}");
  });

  it("resets value and touched/error-reveal state when the owning form is reset (formResetCallback)", async () => {
    const initialValue = { accuracy: 5 };
    const form = (await fixture(html`
      <form>
        <lr-rubric-form
          name="rubric"
          .keys=${KEYS}
          .defaultValue=${initialValue}
        ></lr-rubric-form>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-rubric-form") as LyraRubricForm;
    await el.updateComplete;
    el.value = {};
    el.reportValidity();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-key="accuracy"] [part="error"]'))
      .to.exist;
    initialValue.accuracy = 2;
    form.reset();
    await el.updateComplete;
    expect(el.value).to.deep.equal({ accuracy: 5 });
    expect(el.value === initialValue).to.equal(false);
    expect(
      el.shadowRoot!.querySelector('[data-key="accuracy"] [part="error"]') ==
        null
    ).to.be.true;

    expect(() => {
      (el.value as Record<string, number>)["accuracy"] = 1;
    }).to.throw(TypeError);
    form.reset();
    await el.updateComplete;
    expect(el.value).to.deep.equal({ accuracy: 5 });
  });

  it("formStateRestoreCallback canonicalizes a valid JSON object, and falls back to {} for malformed state", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.formStateRestoreCallback('{"accuracy":4}', "restore");
    expect(el.value).to.deep.equal({ accuracy: 4 });
    el.formStateRestoreCallback("not valid json", "restore");
    expect(el.value).to.deep.equal({});
    el.formStateRestoreCallback("[1,2,3]", "restore");
    expect(el.value).to.deep.equal({});
    el.formStateRestoreCallback(null, "restore");
    expect(el.value).to.deep.equal({});
  });

  it("ignores control-change events while disabled (setFieldValue guard)", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} disabled></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const segmented = el.shadowRoot!.querySelector(
      '[data-key="accuracy"] lr-segmented'
    ) as HTMLElement;
    let fired = false;
    el.addEventListener("lr-input", () => (fired = true));
    segmented.dispatchEvent(
      new CustomEvent("lr-change", { detail: { value: "4" } })
    );
    await el.updateComplete;
    expect(fired).to.be.false;
    expect(el.value).to.deep.equal({});
  });

  it("does not recreate the touched-fields set when a field is already touched (markTouched guard)", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} item-id="item-1"></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const field = el.shadowRoot!.querySelector(
      '[data-key="accuracy"]'
    ) as HTMLElement;
    field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await el.updateComplete;
    const touchedAfterFirst = (el as unknown as { touchedFields: Set<string> })
      .touchedFields;
    field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await el.updateComplete;
    const touchedAfterSecond = (el as unknown as { touchedFields: Set<string> })
      .touchedFields;
    // Identity equality proves the guard returned early instead of building a new Set.
    expect(touchedAfterSecond).to.equal(touchedAfterFirst);
  });

  it("does not emit lr-submit when disabled, even with a valid value (submit guard)", async () => {
    const el = (await fixture(
      html`<lr-rubric-form
        .keys=${KEYS}
        .value=${{ accuracy: 5 }}
        disabled
      ></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    let fired = false;
    el.addEventListener("lr-submit", () => (fired = true));
    (el as unknown as { submit: () => void }).submit();
    await el.updateComplete;
    expect(fired).to.be.false;
  });

  it("does not emit lr-skip when disabled (skip guard)", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} skippable disabled></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    let fired = false;
    el.addEventListener("lr-skip", () => (fired = true));
    (el as unknown as { skip: () => void }).skip();
    await el.updateComplete;
    expect(fired).to.be.false;
  });

  it("focusFirstControl no-ops (no throw) when keys is empty during an itemId transition", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${[]}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.itemId = "item-1";
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === null).to.be.true;
  });

  it("focusFirstControl no-ops when the first key has no matching .control element (unsupported type)", async () => {
    const keys = [{ key: "x", type: "bogus" }] as unknown as RubricKey[];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.itemId = "item-1";
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === null).to.be.true;
  });

  it("focuses the slider thumb when the first key is a non-segmented score, on a genuine itemId transition", async () => {
    const keys: RubricKey[] = [
      { key: "score", type: "score", min: 0, max: 100, step: 1 },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.itemId = "item-1";
    await el.updateComplete;
    const slider = el.shadowRoot!.querySelector('[data-key="score"] lr-slider');
    expect(el.shadowRoot!.activeElement === slider).to.be.true;
  });

  it("focuses the first lr-checkbox when the first key is a multiple category, on a genuine itemId transition", async () => {
    const keys: RubricKey[] = [
      {
        key: "tags",
        type: "category",
        multiple: true,
        options: [{ value: "a" }, { value: "b" }],
      },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.itemId = "item-1";
    await el.updateComplete;
    const firstCheckbox = el.shadowRoot!.querySelector(
      '[data-key="tags"] lr-checkbox'
    );
    expect(el.shadowRoot!.activeElement === firstCheckbox).to.be.true;
  });

  it("focuses the control directly when the first key is a comment field, on a genuine itemId transition", async () => {
    const keys: RubricKey[] = [{ key: "comment", type: "comment" }];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.itemId = "item-1";
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector(
      '[data-key="comment"] lr-textarea'
    );
    expect(el.shadowRoot!.activeElement === textarea).to.be.true;
  });

  it("dims the disabled submit/skip buttons through the shared disabled-opacity token", async () => {
    const wrapper = (await fixture(
      html`<div data-lr-theme-scope style="--lr-theme-opacity-disabled: 0.25">
        <lr-rubric-form .keys=${KEYS} skippable disabled></lr-rubric-form>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-rubric-form") as LyraRubricForm;
    await el.updateComplete;
    const submit = el.shadowRoot!.querySelector(
      '[part="submit"]'
    ) as HTMLButtonElement;
    const skip = el.shadowRoot!.querySelector(
      '[part="skip"]'
    ) as HTMLButtonElement;
    expect(submit.disabled).to.be.true;
    expect(skip.disabled).to.be.true;
    expect(getComputedStyle(submit).opacity).to.equal("0.25");
    expect(getComputedStyle(skip).opacity).to.equal("0.25");
  });

  it("keeps disabled submit and skip paint unchanged on hover and press", async () => {
    const el = (await fixture(html`
      <lr-rubric-form
        .keys=${KEYS}
        skippable
        disabled
        style="
          --lr-rubric-form-submit-hover-bg:rgb(1,2,3);
          --lr-rubric-form-submit-active-bg:rgb(4,5,6);
          --lr-rubric-form-skip-hover-bg:rgb(7,8,9);
          --lr-rubric-form-skip-active-bg:rgb(10,11,12)
        "
      ></lr-rubric-form>
    `)) as LyraRubricForm;
    await el.updateComplete;
    for (const part of ["submit", "skip"] as const) {
      const button = el.shadowRoot!.querySelector<HTMLElement>(
        `[part="${part}"]`
      )!;
      const rest = getComputedStyle(button).backgroundColor;
      const rect = button.getBoundingClientRect();
      try {
        // A hover/press that must change NOTHING cannot be polled for: there is no state to wait
        // for, and `sendMouse` resolves when the synthesized command completes, not when the
        // browser has processed the resulting native pointer event -- so a synchronous read here
        // cannot tell "the press was correctly inert" from "the press has not landed yet" and
        // passes vacuously either way. settlePointer() gives the browser two frames to process the
        // already-dispatched event and recompute style, which turns each read into a real
        // assertion (docs/agents/testing.md; test/wtr-mouse.ts).
        await sendMouse({
          type: "move",
          position: [
            Math.round(rect.left + rect.width / 2),
            Math.round(rect.top + rect.height / 2),
          ],
        });
        await settlePointer();
        expect(
          getComputedStyle(button).backgroundColor,
          `${part} hover`
        ).to.equal(rest);
        await sendMouse({ type: "down" });
        await settlePointer();
        expect(
          getComputedStyle(button).backgroundColor,
          `${part} press`
        ).to.equal(rest);
      } finally {
        await sendMouse({ type: "up" });
        await resetMouse();
      }
    }
  });

  it("submits on Ctrl/Cmd+Enter, but not on a plain Enter or an unmodified other key (onFormKeyDown)", async () => {
    const el = (await fixture(
      html`<lr-rubric-form
        .keys=${KEYS}
        item-id="item-1"
        .value=${{ accuracy: 5 }}
      ></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    let fired = false;
    el.addEventListener("lr-submit", () => (fired = true));
    el.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    );
    await el.updateComplete;
    expect(fired).to.be.false;
    el.dispatchEvent(
      new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true })
    );
    await el.updateComplete;
    expect(fired).to.be.false;
    setTimeout(() =>
      el.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          ctrlKey: true,
          bubbles: true,
        })
      )
    );
    const ev = await oneEvent(el, "lr-submit");
    expect(ev.detail).to.deep.equal({
      value: { accuracy: 5 },
      itemId: "item-1",
    });
  });

  // Driven through the real pointer rather than the stylesheet text: a `filter: brightness()`
  // hover (what these two buttons used to ship) also matches a "has a hover rule" text assertion
  // while doing nothing whatsoever on a theme whose brand colour is pure white or pure black, and
  // while dragging the button's own label along with its background. Reading the painted
  // background back at each stage is the only assertion that can tell those apart. Colour STRINGS
  // are compared, never elements — a DOM node as chai's actual/expected hangs the whole file.
  // Hover/active backgrounds now ease over --lr-transition-fast instead of snapping, so a bare
  // post-move/post-down synchronous read can sample a frame before the browser even starts the
  // transition -- indistinguishable from "no change" (see the resting-colour equality failure this
  // replaced). Resolve each state's exact colour from the same custom-property expression the
  // stylesheet uses, then poll for it.
  function resolvedBackground(el: LyraRubricForm, declaration: string): string {
    const probe = document.createElement("span");
    probe.setAttribute("style", declaration);
    el.shadowRoot!.append(probe);
    const value = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return value;
  }

  const HOVER_ACTIVE_DECLARATIONS = {
    submit: {
      hover:
        "background: var(--lr-rubric-form-submit-hover-bg, color-mix(in oklab, var(--lr-rubric-form-submit-bg, var(--lr-color-brand)), var(--lr-color-mix-partner) var(--lr-color-mix-hover)))",
      active:
        "background: var(--lr-rubric-form-submit-active-bg, color-mix(in oklab, var(--lr-rubric-form-submit-bg, var(--lr-color-brand)), var(--lr-color-mix-partner) var(--lr-color-mix-active)))",
    },
    skip: {
      hover: "background: var(--lr-rubric-form-skip-hover-bg, var(--lr-color-brand-quiet))",
      active:
        "background: var(--lr-rubric-form-skip-active-bg, color-mix(in oklab, var(--lr-rubric-form-skip-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active)))",
    },
  } as const;

  for (const part of ["submit", "skip"] as const) {
    it(`moves ${part}'s painted background on hover, and further again while pressed`, async () => {
      const el = (await fixture(
        html`<lr-rubric-form
          .keys=${KEYS}
          item-id="item-1"
          skippable
        ></lr-rubric-form>`
      )) as LyraRubricForm;
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector(
        `[part="${part}"]`
      ) as HTMLButtonElement;
      const rest = getComputedStyle(button).backgroundColor;
      const declarations = HOVER_ACTIVE_DECLARATIONS[part];
      const hoverExpected = resolvedBackground(el, declarations.hover);
      const activeExpected = resolvedBackground(el, declarations.active);
      try {
        await hoverUntilMatched(button, `${part} button never reported :hover`);
        await waitUntil(
          () => getComputedStyle(button).backgroundColor === hoverExpected,
          `${part} hover background never eased to the expected colour`
        );
        expect(
          getComputedStyle(button).backgroundColor,
          "hover must move the fill off its resting colour"
        ).to.not.equal(rest);
        await sendMouse({ type: "down" });
        await waitUntil(
          () => getComputedStyle(button).backgroundColor === activeExpected,
          `${part} pressed background never eased to the expected colour`
        );
        expect(
          getComputedStyle(button).backgroundColor,
          "pressed must be visibly stronger than hover, not identical to it"
        ).to.not.equal(hoverExpected);
        expect(getComputedStyle(button).backgroundColor).to.not.equal(rest);
        await sendMouse({ type: "up" });
      } finally {
        await resetMouse();
      }
    });
  }

  it("themes submit and skip rest, hover, and pressed paint through component hooks", async () => {
    const el = (await fixture(html`
      <lr-rubric-form
        .keys=${KEYS}
        .value=${{ accuracy: 5 }}
        item-id="item-1"
        skippable
        style="
          --lr-rubric-form-submit-bg: rgb(1, 2, 3);
          --lr-rubric-form-submit-border-color: rgb(4, 5, 6);
          --lr-rubric-form-submit-color: rgb(7, 8, 9);
          --lr-rubric-form-submit-hover-bg: rgb(10, 11, 12);
          --lr-rubric-form-submit-active-bg: rgb(13, 14, 15);
          --lr-rubric-form-skip-hover-bg: rgb(16, 17, 18);
          --lr-rubric-form-skip-active-bg: rgb(19, 20, 21);
        "
      ></lr-rubric-form>
    `)) as LyraRubricForm;
    await el.updateComplete;
    const submit =
      el.shadowRoot!.querySelector<HTMLElement>('[part="submit"]')!;
    const skip = el.shadowRoot!.querySelector<HTMLElement>('[part="skip"]')!;
    expect(getComputedStyle(submit).backgroundColor).to.equal("rgb(1, 2, 3)");
    expect(getComputedStyle(submit).borderTopColor).to.equal("rgb(4, 5, 6)");
    expect(getComputedStyle(submit).color).to.equal("rgb(7, 8, 9)");
    for (const [button, hover, active] of [
      [submit, "rgb(10, 11, 12)", "rgb(13, 14, 15)"],
      [skip, "rgb(16, 17, 18)", "rgb(19, 20, 21)"],
    ] as const) {
      try {
        await hoverUntilMatched(button, "themed button never reported :hover");
        await waitUntil(() => getComputedStyle(button).backgroundColor === hover, 'button background color never reached hover');
        await sendMouse({ type: "down" });
        await waitUntil(() => getComputedStyle(button).backgroundColor === active, 'button background color never reached active');
      } finally {
        await sendMouse({ type: "up" });
        await resetMouse();
      }
    }
  });

  describe("lifecycle: attachInternals guard", () => {
    it("degrades gracefully instead of throwing when ElementInternals is unavailable", async () => {
      const original = (globalThis as { ElementInternals?: unknown })
        .ElementInternals;
      // Deliberately simulating an environment (e.g. happy-dom) with no ElementInternals
      // implementation at all.
      delete (globalThis as { ElementInternals?: unknown }).ElementInternals;
      try {
        expect(() => document.createElement("lr-rubric-form")).to.not.throw();
        const el = (await fixture(
          html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
        )) as LyraRubricForm;
        await el.updateComplete;
        expect(
          el.shadowRoot!.querySelectorAll('[part="field"]').length
        ).to.equal(KEYS.length);
        expect(() => el.checkValidity()).to.not.throw();
        expect(() => el.reportValidity()).to.not.throw();
      } finally {
        (globalThis as { ElementInternals?: unknown }).ElementInternals =
          original;
      }
    });

    it("degrades gracefully instead of throwing when the native attachInternals() call itself throws", async () => {
      // Scoped to just this tag -- the shadow tree can render other form-associated
      // sibling controls (lr-select, lr-checkbox, ...) whose own constructors are out of this
      // bucket's scope to fix, so a blanket stub would break unrelated children instead of
      // isolating this component's own guard.
      const original = HTMLElement.prototype.attachInternals;
      HTMLElement.prototype.attachInternals = function (this: HTMLElement) {
        if (this.tagName.toLowerCase() === "lr-rubric-form") {
          throw new DOMException(
            "attachInternals is not supported",
            "NotSupportedError"
          );
        }
        return original.call(this);
      };
      try {
        expect(() => document.createElement("lr-rubric-form")).to.not.throw();
        const el = (await fixture(
          html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
        )) as LyraRubricForm;
        await el.updateComplete;
        expect(
          el.shadowRoot!.querySelectorAll('[part="field"]').length
        ).to.equal(KEYS.length);
        expect(() => el.checkValidity()).to.not.throw();
        expect(() => el.reportValidity()).to.not.throw();
      } finally {
        HTMLElement.prototype.attachInternals = original;
      }
    });
  });
});
