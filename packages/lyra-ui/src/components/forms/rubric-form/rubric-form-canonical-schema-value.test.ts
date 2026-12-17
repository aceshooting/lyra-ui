import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-rubric-form.js';
import type { LyraRubricForm, RubricKey } from '../../lr-rubric-form.js';

expectLocaleFallback('ar-EG', ['rangeEnd', 'rangeStart', 'rubricSubmit']);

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

// `CustomStateSet` and the `:state()` selector ship separately from each other and from the rest
// of `ElementInternals` -- these two guards are why the same block passes on WebKit, where a
// missing `CustomStateSet` would otherwise throw on the very first assertion.
const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === "function";
  } catch {
    return false;
  }
})();

const supportsStateSelector = (() => {
  try {
    document.createElement("div").matches(":state(x)");
    return true;
  } catch {
    return false;
  }
})();

describe("validity custom states", () => {
  it("publishes required/optional from the keys, and valid/invalid from the answers", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} name="rubric"></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    // `required` is a per-key flag here, not a host property: KEYS has one required key.
    expect(el.matches(":state(required)"), "required").to.be.true;
    expect(el.matches(":state(optional)"), "optional").to.be.false;
    expect(el.matches(":state(invalid)"), "invalid").to.be.true;
    expect(el.matches(":state(valid)"), "valid").to.be.false;

    el.value = { accuracy: 5 };
    await el.updateComplete;
    expect(
      el.matches(":state(valid)"),
      "valid once the required key is answered"
    ).to.be.true;
    expect(
      el.matches(":state(invalid)"),
      "invalid once the required key is answered"
    ).to.be.false;

    el.keys = KEYS.map((key) => ({ ...key, required: false }));
    await el.updateComplete;
    expect(el.matches(":state(optional)"), "optional once no key is required")
      .to.be.true;
    expect(el.matches(":state(required)"), "required once no key is required")
      .to.be.false;
  });

  it("keeps user-valid/user-invalid off a pristine rubric until reportValidity() reveals the errors", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const form = (await fixture(html`
      <form><lr-rubric-form .keys=${KEYS} name="rubric"></lr-rubric-form></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-rubric-form") as LyraRubricForm;
    await el.updateComplete;
    expect(el.matches(":state(invalid)"), "invalid while pristine").to.be.true;
    expect(el.matches(":state(user-invalid)"), "user-invalid while pristine").to
      .be.false;
    expect(el.matches(":state(user-valid)"), "user-valid while pristine").to.be
      .false;

    el.reportValidity();
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)"), "user-invalid after reporting")
      .to.be.true;

    el.value = { accuracy: 5 };
    await el.updateComplete;
    expect(el.matches(":state(user-valid)"), "user-valid once satisfied").to.be
      .true;
    expect(el.matches(":state(user-invalid)"), "user-invalid once satisfied").to
      .be.false;

    form.reset();
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)"), "user-invalid after reset").to.be
      .false;
    expect(el.matches(":state(user-valid)"), "user-valid after reset").to.be
      .false;
    expect(el.matches(":state(invalid)"), "invalid after reset").to.be.true;
  });

  it("does not turn a disabled field focusout into user interaction after re-enabling", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} name="rubric"></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const field = el.shadowRoot!.querySelector(
      '[data-key="accuracy"]'
    ) as HTMLElement;

    el.disabled = true;
    field.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, composed: true })
    );
    el.disabled = false;
    await el.updateComplete;

    expect(
      el.matches(":state(user-invalid)"),
      "a disable-forced focusout leaves the rubric pristine"
    ).to.be.false;
  });

  it("publishes neither invalid nor user-invalid while disabled", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    // A native `<input required disabled>` matches neither `:valid` nor `:invalid`. Publishing
    // `invalid`/`user-invalid` from a barred control is what painted every disabled required field
    // red under the documented `lr-rubric-form:state(user-invalid) { ... }` rule.
    const el = (await fixture(
      html`<lr-rubric-form
        .keys=${KEYS}
        name="rubric"
        disabled
      ></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    expect(el.checkValidity(), "a barred control reports no violation").to.be
      .true;
    expect(el.validity.valueMissing).to.be.false;
    expect(el.matches(":state(invalid)"), "invalid while disabled").to.be.false;
    expect(
      el.matches(":state(valid)"),
      "barred matches neither half of the pair"
    ).to.be.false;
    expect(
      el.matches(":state(required)"),
      "requiredness describes the keys, not the outcome"
    ).to.be.true;
    el.reportValidity();
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)"), "user-invalid while disabled").to
      .be.false;

    el.disabled = false;
    await el.updateComplete;
    expect(el.checkValidity(), "the constraint returns with the control").to.be
      .false;
    expect(el.matches(":state(invalid)"), "invalid once enabled again").to.be
      .true;
  });

  it("publishes neither invalid nor user-invalid inside a disabled fieldset", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const form = (await fixture(html`
      <form>
        <fieldset disabled>
          <lr-rubric-form .keys=${KEYS} name="rubric"></lr-rubric-form>
        </fieldset>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-rubric-form") as LyraRubricForm;
    await el.updateComplete;
    expect(el.disabled, "a fieldset never mutates the control own disabled").to
      .be.false;
    expect(
      el.validity.valueMissing,
      "fieldset-disabled bars validation exactly like own disabled"
    ).to.be.false;
    expect(el.matches(":state(invalid)")).to.be.false;
    el.reportValidity();
    await el.updateComplete;
    expect(el.matches(":state(user-invalid)")).to.be.false;
  });
});

describe("lr-rubric-form setCustomValidity()", () => {
  const optionalKeys: RubricKey[] = [
    { key: "comment", type: "comment", label: "Comment" },
  ];
  const requiredKeys: RubricKey[] = [
    { key: "comment", type: "comment", label: "Comment", required: true },
  ];

  it("blocks form submission and becomes the validationMessage", async () => {
    const form = (await fixture(html`
      <form><lr-rubric-form name="rubric"></lr-rubric-form></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-rubric-form") as LyraRubricForm;
    el.keys = optionalKeys;
    await el.updateComplete;
    let submits = 0;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submits += 1;
    });

    form.requestSubmit();
    expect(submits, "an otherwise-valid rubric submits").to.equal(1);

    el.setCustomValidity("This item was already annotated by someone else");
    expect(el.validationMessage).to.equal(
      "This item was already annotated by someone else"
    );
    expect(el.validity.customError, "customError").to.be.true;
    expect(el.checkValidity()).to.be.false;

    form.requestSubmit();
    expect(submits, "a custom error blocks submission").to.equal(1);
  });

  it("survives an intrinsic revalidation", async () => {
    const el = (await fixture(
      html`<lr-rubric-form></lr-rubric-form>`
    )) as LyraRubricForm;
    el.keys = requiredKeys;
    await el.updateComplete;
    el.setCustomValidity("Server says no");
    el.value = { comment: "looks good" }; // clears valueMissing and re-runs the intrinsic recompute
    await el.updateComplete;
    expect(el.validity.valueMissing, "valueMissing cleared").to.be.false;
    expect(el.validity.customError, "custom error survives the recompute").to.be
      .true;
    expect(el.validationMessage).to.equal("Server says no");
  });

  // Native `setCustomValidity()` is sticky: `form.reset()` restores values, never the custom
  // error, which only another `setCustomValidity('')` clears. Matching that here.
  it("keeps the custom error across a form reset", async () => {
    const form = (await fixture(html`
      <form><lr-rubric-form name="rubric"></lr-rubric-form></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-rubric-form") as LyraRubricForm;
    el.keys = optionalKeys;
    await el.updateComplete;
    el.setCustomValidity("Server says no");
    form.reset();
    await el.updateComplete;
    expect(el.validity.customError).to.be.true;
    expect(el.validationMessage).to.equal("Server says no");
  });

  it("restores the computed validity when cleared, rather than forcing the rubric valid", async () => {
    const el = (await fixture(
      html`<lr-rubric-form></lr-rubric-form>`
    )) as LyraRubricForm;
    el.keys = requiredKeys;
    await el.updateComplete;
    el.setCustomValidity("Server says no");
    el.setCustomValidity("");
    expect(el.validity.customError, "custom error cleared").to.be.false;
    expect(
      el.validity.valueMissing,
      "an empty custom error must not force a rubric with unanswered required keys valid"
    ).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.not.equal("");
    el.value = { comment: "looks good" };
    await el.updateComplete;
    expect(el.checkValidity()).to.be.true;
  });

  it("drives the valid/invalid custom states", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-rubric-form></lr-rubric-form>`
    )) as LyraRubricForm;
    el.keys = optionalKeys;
    await el.updateComplete;
    expect(el.matches(":state(valid)"), "valid before").to.be.true;
    el.setCustomValidity("Server says no");
    expect(el.matches(":state(invalid)"), "invalid while a custom error is set")
      .to.be.true;
    expect(el.matches(":state(valid)")).to.be.false;
    el.setCustomValidity("");
    expect(el.matches(":state(valid)"), "valid again once cleared").to.be.true;
  });
});

describe("canonical rubric schema/value model", () => {
  const canonicalKeys: RubricKey[] = [
    {
      key: "bounded",
      type: "score",
      min: 0,
      max: 100,
      step: 5,
      required: true,
    },
    { key: "nonfinite", type: "score", min: 0, max: 10, required: true },
    {
      key: "category",
      type: "category",
      required: true,
      options: [{ value: "known" }, { value: "other" }],
    },
    {
      key: "tags",
      type: "category",
      multiple: true,
      options: [{ value: "a" }, { value: "b" }],
    },
    { key: "comment", type: "comment" },
  ];

  it("omits blank rubric keys without rewriting retained identity spelling", async () => {
    const el = await fixture<LyraRubricForm>(
      html`<lr-rubric-form></lr-rubric-form>`
    );
    el.keys = [
      { key: "", type: "comment" },
      { key: "   ", type: "comment" },
      { key: " padded ", type: "comment" },
    ];
    await el.updateComplete;

    expect(el.keys.map((key) => key.key)).to.deep.equal([" padded "]);
  });

  it("normalizes every external write once before render, validity, readout, and FormData", async () => {
    const form = (await fixture(html`
      <form>
        <lr-rubric-form
          name="rubric"
          .keys=${canonicalKeys}
          .value=${{
            bounded: 999,
            nonfinite: Infinity,
            category: "unknown",
            tags: ["a", "unknown", "b", "a"],
            comment: 42,
            undeclared: "drop me",
          } as unknown as Record<string, unknown>}
        ></lr-rubric-form>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-rubric-form") as LyraRubricForm;
    await el.updateComplete;

    expect(el.value).to.deep.equal({ bounded: 100, tags: ["a", "b"] });
    expect(el.validity.valueMissing).to.equal(true);
    const slider = el.shadowRoot!.querySelector<
      HTMLElement & { value: number }
    >('[data-key="bounded"] lr-slider')!;
    const select = el.shadowRoot!.querySelector<
      HTMLElement & { value: string }
    >('[data-key="category"] lr-select')!;
    expect(slider.value).to.equal(100);
    expect(select.value).to.equal("");
    expect(new FormData(form).get("rubric")).to.equal(
      '{"bounded":100,"tags":["a","b"]}'
    );

    const snapshot = el.value;
    expect(() => (snapshot["tags"] as string[]).push("mutated")).to.throw(
      TypeError
    );
    expect(Object.isFrozen(snapshot["tags"])).to.equal(true);
    expect(el.value).to.deep.equal({ bounded: 100, tags: ["a", "b"] });
  });

  it("renormalizes live/default/restored values when the schema changes and resets explicitly", async () => {
    const form = (await fixture(html`
      <form>
        <lr-rubric-form
          name="rubric"
          .keys=${canonicalKeys}
          .defaultValue=${{ bounded: 24, nonfinite: 3, category: "known" }}
        ></lr-rubric-form>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-rubric-form") as LyraRubricForm;
    await el.updateComplete;
    expect(el.value).to.deep.equal({
      bounded: 25,
      nonfinite: 3,
      category: "known",
    });

    el.value = {
      bounded: 73,
      nonfinite: 8,
      category: "other",
      undeclared: "drop",
    } as never;
    expect(el.value).to.deep.equal({
      bounded: 75,
      nonfinite: 8,
      category: "other",
    });
    el.keys = [
      {
        key: "bounded",
        type: "score",
        min: 0,
        max: 50,
        step: 10,
        required: true,
      },
      { key: "category", type: "category", options: [{ value: "known" }] },
    ];
    expect(el.value).to.deep.equal({ bounded: 50 });

    el.formStateRestoreCallback(
      '{"bounded":37,"category":"unknown","extra":1}',
      "restore"
    );
    expect(el.value).to.deep.equal({ bounded: 40 });
    form.reset();
    expect(el.value).to.deep.equal({ bounded: 30, category: "known" });
    expect(el.defaultValue).to.deep.equal({ bounded: 30, category: "known" });
  });

  it("republishes user validity atomically when item identity clears interaction", async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(html`
      <lr-rubric-form item-id="first" .keys=${canonicalKeys}></lr-rubric-form>
    `)) as LyraRubricForm;
    await el.updateComplete;
    el.reportValidity();
    expect(el.matches(":state(user-invalid)")).to.equal(true);

    el.itemId = "second";
    expect(
      el.matches(":state(user-invalid)"),
      "new item is pristine synchronously"
    ).to.equal(false);
    expect(
      el.matches(":state(invalid)"),
      "intrinsic requiredness remains"
    ).to.equal(true);
  });

  it("drops a non-array keys assignment to the safe empty list", async () => {
    const el = await fixture<LyraRubricForm>(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    );
    await el.updateComplete;
    el.keys = "not-an-array" as unknown as RubricKey[];
    await el.updateComplete;
    expect(el.keys).to.deep.equal([]);
  });

  it("drops null, non-object, and array candidates from a keys array before validating fields", async () => {
    const el = await fixture<LyraRubricForm>(
      html`<lr-rubric-form></lr-rubric-form>`
    );
    el.keys = [
      null,
      "not-an-object",
      ["nested-array"],
      { key: "ok", type: "comment" },
    ] as unknown as RubricKey[];
    await el.updateComplete;
    expect(el.keys.map((k) => k.key)).to.deep.equal(["ok"]);
  });

  it("drops a candidate whose key field is missing or non-string", async () => {
    const el = await fixture<LyraRubricForm>(
      html`<lr-rubric-form></lr-rubric-form>`
    );
    el.keys = [
      { type: "comment" },
      { key: 42, type: "comment" },
      { key: "ok", type: "comment" },
    ] as unknown as RubricKey[];
    await el.updateComplete;
    expect(el.keys.map((k) => k.key)).to.deep.equal(["ok"]);
  });

  it("keeps only the first occurrence of a duplicate key", async () => {
    const el = await fixture<LyraRubricForm>(
      html`<lr-rubric-form></lr-rubric-form>`
    );
    el.keys = [
      { key: "dup", type: "comment", label: "First" },
      { key: "dup", type: "comment", label: "Second" },
    ];
    await el.updateComplete;
    expect(el.keys).to.have.lengthOf(1);
    expect(el.keys[0]!.label).to.equal("First");
  });

  it("drops null, non-object, array, and missing-value option entries from a category key", async () => {
    const el = await fixture<LyraRubricForm>(
      html`<lr-rubric-form></lr-rubric-form>`
    );
    el.keys = [
      {
        key: "category",
        type: "category",
        options: [
          null,
          "not-an-object",
          ["nested"],
          { label: "no value field" },
          { value: "kept" },
        ],
      },
    ] as unknown as RubricKey[];
    await el.updateComplete;
    const category = el.keys[0] as unknown as { options: { value: string }[] };
    expect(category.options.map((o) => o.value)).to.deep.equal(["kept"]);
  });

  it("falls back to an empty type string for a runtime key with no type property at all", async () => {
    const el = (await fixture(
      html`<lr-rubric-form
        .strings=${{ unsupportedFieldType: 'Type: "{type}".' }}
      ></lr-rubric-form>`
    )) as LyraRubricForm;
    el.keys = [{ key: "x" }] as unknown as RubricKey[];
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="unsupported"]')!.textContent
    ).to.equal('Type: "".');
  });

  it("normalizes a non-object (string or array) value assignment to the safe empty value", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.value = "not-an-object" as unknown as typeof el.value;
    expect(el.value).to.deep.equal({});
    el.value = [1, 2, 3] as unknown as typeof el.value;
    expect(el.value).to.deep.equal({});
  });

  it("does not discard a .value assigned before .keys is set", async () => {
    const el = (await fixture(
      html`<lr-rubric-form></lr-rubric-form>`
    )) as LyraRubricForm;
    el.value = { accuracy: 5, comment: "Looks solid" };
    el.keys = KEYS;
    await el.updateComplete;
    expect(el.value).to.deep.equal({ accuracy: 5, comment: "Looks solid" });
  });

  it("skips a value field whose access throws instead of propagating", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const throwing: Record<string, unknown> = {};
    Object.defineProperty(throwing, "accuracy", {
      enumerable: true,
      get(): number {
        throw new Error("boom");
      },
    });
    expect(() => {
      el.value = throwing as unknown as typeof el.value;
    }).to.not.throw();
    expect(el.value).to.deep.equal({});
  });

  // `normalizeRubricKeys` always fills in `options: []` for a category key (never leaves it
  // `undefined`), so `normalizeRubricValue`'s own `key.options ?? []` fallback is unreachable
  // through the public `.keys`/`.value` setters -- this proves the *behavior* (no options means
  // no selection survives normalization), not that literal fallback branch.
  it("retains no selections for a multiple-category value when the key declares no options", async () => {
    const el = (await fixture(html`
      <lr-rubric-form
        .keys=${[
          { key: "tags", type: "category", multiple: true },
        ] as RubricKey[]}
        .value=${{ tags: ["a", "b"] }}
      ></lr-rubric-form>
    `)) as LyraRubricForm;
    await el.updateComplete;
    expect(el.value).to.deep.equal({ tags: [] });
  });

  it("drops a multiple-category value that is not an array", async () => {
    const keys: RubricKey[] = [
      {
        key: "tags",
        type: "category",
        multiple: true,
        options: [{ value: "a" }],
      },
    ];
    const el = (await fixture(html`
      <lr-rubric-form
        .keys=${keys}
        .value=${{ tags: "oops" } as unknown as Record<string, unknown>}
      ></lr-rubric-form>
    `)) as LyraRubricForm;
    await el.updateComplete;
    expect(el.value).to.deep.equal({});
  });

  it("drops non-string candidates from a multiple-category array value", async () => {
    const keys: RubricKey[] = [
      {
        key: "tags",
        type: "category",
        multiple: true,
        options: [{ value: "a" }, { value: "b" }],
      },
    ];
    const el = (await fixture(html`
      <lr-rubric-form
        .keys=${keys}
        .value=${{ tags: ["a", 42, null, "b"] } as unknown as Record<
          string,
          unknown
        >}
      ></lr-rubric-form>
    `)) as LyraRubricForm;
    await el.updateComplete;
    expect(el.value).to.deep.equal({ tags: ["a", "b"] });
  });

  it("set defaultValue does not overwrite an already-dirtied live value", async () => {
    const el = (await fixture(html`
      <lr-rubric-form
        .keys=${KEYS}
        .defaultValue=${{ accuracy: 1 }}
      ></lr-rubric-form>
    `)) as LyraRubricForm;
    await el.updateComplete;
    el.value = { accuracy: 5 };
    await el.updateComplete;
    el.defaultValue = { accuracy: 3 };
    await el.updateComplete;
    expect(el.value, "live value stays at the explicit write").to.deep.equal({
      accuracy: 5,
    });
    expect(el.defaultValue, "defaultValue itself still updates").to.deep.equal({
      accuracy: 3,
    });
  });

  it("normalizes a nullish defaultValue assignment to the safe empty value", async () => {
    const el = (await fixture(
      html`<lr-rubric-form
        .keys=${KEYS}
        .defaultValue=${{ accuracy: 2 }}
      ></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.defaultValue = null as unknown as typeof el.defaultValue;
    await el.updateComplete;
    expect(el.defaultValue).to.deep.equal({});
    expect(
      el.value,
      "a pristine live value follows the reset default"
    ).to.deep.equal({});
  });

  it("setCustomValidity treats a nullish message the same as an empty string (runtime safety)", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.setCustomValidity("Blocked");
    expect(el.validity.customError).to.be.true;
    (el.setCustomValidity as (message: string) => void)(
      null as unknown as string
    );
    expect(el.validity.customError).to.be.false;
  });

  it("scoreValues() called directly for a non-segmented score key returns an empty array", () => {
    const detached = document.createElement("lr-rubric-form") as LyraRubricForm;
    const values = (
      detached as unknown as { scoreValues(candidate: RubricKey): number[] }
    ).scoreValues({ key: "score", type: "score", min: 0, max: 5, step: 0 });
    expect(values).to.deep.equal([]);
  });
});

describe("lr-rubric-form remaining public accessors and interaction paths", () => {
  it("click() forwards focus to the first control (host click forwarding)", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const segmented = el.shadowRoot!.querySelector(
      '[data-key="accuracy"] lr-segmented'
    );
    el.click();
    expect(el.shadowRoot!.activeElement === segmented).to.be.true;
  });

  it("focus() moves focus to the first control, matching click()'s target", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const segmented = el.shadowRoot!.querySelector(
      '[data-key="accuracy"] lr-segmented'
    );
    el.focus();
    expect(el.shadowRoot!.activeElement === segmented).to.be.true;
  });

  it("focus() no-ops while disabled (host focus forwarding guard)", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} disabled></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.focus();
    expect(el.shadowRoot!.activeElement === null).to.be.true;
  });

  it("honours the global autofocus attribute, focusing the first control after first render", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} autofocus></lr-rubric-form>`
    )) as LyraRubricForm;
    const segmented = el.shadowRoot!.querySelector(
      '[data-key="accuracy"] lr-segmented'
    );
    await waitUntil(() => el.shadowRoot!.activeElement === segmented);
    expect(el.shadowRoot!.activeElement === segmented).to.be.true;
  });

  it("click() no-ops while disabled (host click forwarding guard)", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS} disabled></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.click();
    expect(el.shadowRoot!.activeElement === null).to.be.true;
  });

  it("getForm() delegates to the same ElementInternals form owner as the form getter", async () => {
    const form = (await fixture(html`
      <form><lr-rubric-form name="rubric" .keys=${KEYS}></lr-rubric-form></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-rubric-form") as LyraRubricForm;
    await el.updateComplete;
    expect(el.getForm() === form).to.equal(true);
    expect(el.getForm() === el.form).to.equal(true);
  });

  it("the form setter reflects a string id or an element id onto the form attribute, and clears it for null", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.form = "external-form";
    expect(el.getAttribute("form")).to.equal("external-form");

    const namedForm = document.createElement("form");
    namedForm.id = "named-form";
    document.body.append(namedForm);
    try {
      el.form = namedForm;
      expect(el.getAttribute("form")).to.equal("named-form");
      el.form = null;
      expect(el.hasAttribute("form")).to.equal(false);
    } finally {
      namedForm.remove();
    }
  });

  it("emits lr-input with the full value object when a non-segmented (slider) score control changes", async () => {
    const keys: RubricKey[] = [
      { key: "wide", type: "score", min: 0, max: 100, step: 1 },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const slider = el.shadowRoot!.querySelector(
      '[data-key="wide"] lr-slider'
    ) as HTMLElement;
    setTimeout(() =>
      slider.dispatchEvent(
        new CustomEvent("lr-change", { detail: { value: 42 } })
      )
    );
    const ev = await oneEvent(el, "lr-input");
    expect(ev.detail.value.wide).to.equal(42);
  });

  it("contains a slider child lr-input alias instead of leaking its scalar detail", async () => {
    const keys: RubricKey[] = [
      { key: "wide", type: "score", min: 0, max: 100, step: 1 },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const slider = el.shadowRoot!.querySelector(
      '[data-key="wide"] lr-slider'
    ) as HTMLElement;
    const details: unknown[] = [];
    el.addEventListener("lr-input", (event) => {
      details.push((event as CustomEvent<{ value: unknown }>).detail.value);
    });

    slider.dispatchEvent(
      new CustomEvent("lr-input", {
        detail: { value: 42 },
        bubbles: true,
        composed: true,
      })
    );

    expect(
      details,
      "no child-shaped alias crosses the aggregate host"
    ).to.deep.equal([]);
  });

  it("emits lr-input with the full value object when a single-select category control changes", async () => {
    const keys: RubricKey[] = [
      {
        key: "category",
        type: "category",
        options: [{ value: "hallucination" }, { value: "tone" }],
      },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector(
      '[data-key="category"] lr-select'
    ) as HTMLElement & {
      value: string;
    };
    select.value = "tone";
    setTimeout(() => select.dispatchEvent(new Event("change")));
    const ev = await oneEvent(el, "lr-input");
    expect(ev.detail.value.category).to.equal("tone");
  });

  it("contains a select child lr-input alias instead of leaking its scalar detail", async () => {
    const keys: RubricKey[] = [
      {
        key: "category",
        type: "category",
        options: [{ value: "hallucination" }, { value: "tone" }],
      },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector(
      '[data-key="category"] lr-select'
    ) as HTMLElement;
    const details: unknown[] = [];
    el.addEventListener("lr-input", (event) => {
      details.push((event as CustomEvent<{ value: unknown }>).detail.value);
    });

    select.dispatchEvent(
      new CustomEvent("lr-input", {
        detail: { value: "tone" },
        bubbles: true,
        composed: true,
      })
    );

    expect(
      details,
      "no child-shaped alias crosses the aggregate host"
    ).to.deep.equal([]);
  });

  it("renders the inline error span for a required comment field once revealed", async () => {
    const keys: RubricKey[] = [
      { key: "comment", type: "comment", label: "Notes", required: true },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.reportValidity();
    await el.updateComplete;
    const errorSpan = el.shadowRoot!.querySelector(
      '[data-key="comment"] lr-textarea span[slot="error"]'
    );
    expect(errorSpan).to.exist;
    expect(errorSpan!.textContent).to.equal(el.errors["comment"]);
  });

  it("renders the inline error span for a required category field (single and multiple) once revealed", async () => {
    const keys: RubricKey[] = [
      {
        key: "single",
        type: "category",
        required: true,
        options: [{ value: "a" }],
      },
      {
        key: "multi",
        type: "category",
        multiple: true,
        required: true,
        options: [{ value: "a" }],
      },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    el.reportValidity();
    await el.updateComplete;
    for (const key of ["single", "multi"]) {
      const errorSpan = el.shadowRoot!.querySelector(
        `[data-key="${key}"] [slot="error"]`
      );
      expect(errorSpan, key).to.exist;
    }
  });
});

describe("lr-rubric-form contains the composed scale control's lr-activate", () => {
  it("swallows lr-activate from its inner lr-segmented, like every other child event", async () => {
    const el = (await fixture(
      html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const scale = el.shadowRoot!.querySelector(
      '[data-key="accuracy"] lr-segmented'
    ) as HTMLElement | null;
    expect(
      scale?.localName,
      "the scale control is the composed segmented"
    ).to.equal("lr-segmented");
    let escaped = 0;
    const listener = (): void => {
      escaped++;
    };
    document.addEventListener("lr-activate", listener);
    try {
      scale!.dispatchEvent(
        new CustomEvent("lr-activate", {
          bubbles: true,
          composed: true,
          detail: { value: "1" },
        })
      );
    } finally {
      document.removeEventListener("lr-activate", listener);
    }
    expect(
      escaped,
      "this component owns its own event surface; the child's raw event never escapes"
    ).to.equal(0);
  });
});

describe("collecting an already-slotted aggregate label/hint/error without relying on the initial slotchange", () => {
  it("shows the already-slotted aggregate label when the initial slotchange is suppressed (simulating happy-dom)", async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow that one event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to the <slot> itself,
    // before the slot's own bubble-phase `@slotchange` binding (`onAggregateSlotChange`) ever
    // sees it.
    const labelSpan = document.createElement("span");
    labelSpan.slot = "label";
    labelSpan.textContent = "Review checklist";
    const el = document.createElement("lr-rubric-form") as LyraRubricForm;
    el.append(labelSpan);
    document.body.append(el);
    // Synchronously after connect: `renderRoot` already exists (created in the constructor,
    // before the first render), well before the browser can dispatch the initial event.
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      "slotchange",
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true, once: true }
    );
    try {
      await el.updateComplete;
      // Give a real initial slotchange (queued around slot assignment) time to arrive and be
      // swallowed, so the assertions below only see whatever `firstUpdated()` alone collected.
      await waitUntil(() => intercepted === 1, 'the initial slotchange was intercepted');
      expect(
        intercepted,
        "a real browser does fire the slot's initial slotchange -- this test suppresses it to reproduce happy-dom, which never fires it at all"
      ).to.equal(1);
      const label = el.shadowRoot!.querySelector(
        '[part~="aggregate-label"]'
      ) as HTMLElement;
      expect(
        label.hidden,
        "firstUpdated() collected the already-slotted label content, so the aggregate label wrapper is not hidden, with no slotchange ever reaching the component's own listener"
      ).to.equal(false);
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(base.getAttribute("aria-labelledby")).to.equal(label.id);
    } finally {
      el.remove();
    }
  });

  it("is idempotent: a real slotchange landing on top of the firstUpdated() collection leaves the aggregate label/hint state unchanged", async () => {
    // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed
    // initial `slotchange` fire for the same batch. The diagnostic listener below proves the
    // second (real) firing actually happened, so this test exercises the double-invocation path
    // it claims to, rather than accidentally passing because the browser only fired the event
    // once.
    const labelSpan = document.createElement("span");
    labelSpan.slot = "label";
    labelSpan.textContent = "Review checklist";
    const hintSpan = document.createElement("span");
    hintSpan.slot = "hint";
    hintSpan.textContent = "Rate every criterion";
    const el = document.createElement("lr-rubric-form") as LyraRubricForm;
    el.append(labelSpan, hintSpan);
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener(
      "slotchange",
      () => realSlotchangeCount++,
      { capture: true }
    );
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the real initial slotchange fired');
      expect(
        realSlotchangeCount,
        "the real initial slotchange must actually have fired for this to prove anything about double-invocation"
      ).to.be.greaterThan(0);
      const label = el.shadowRoot!.querySelector(
        '[part~="aggregate-label"]'
      ) as HTMLElement;
      const hint = el.shadowRoot!.querySelector(
        '[part~="aggregate-hint"]'
      ) as HTMLElement;
      // `.textContent` on the wrapper would not see the slotted content either way -- a `<slot>`
      // does not reparent its assigned nodes into its own DOM children, only projects them for
      // rendering -- so the meaningful, fix-specific assertion is the `hidden` state (and the
      // aria wiring it drives), not the wrapper's own text.
      expect(
        label.hidden,
        "label stays shown, not flipped back off by the second (real) collection"
      ).to.equal(false);
      expect(
        hint.hidden,
        "hint stays shown, not flipped back off by the second (real) collection"
      ).to.equal(false);
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      expect(base.getAttribute("aria-labelledby")).to.equal(label.id);
      expect(base.getAttribute("aria-describedby")!.split(/\s+/)).to.include(hint.id);
      const labelSlotEl = label.querySelector("slot") as HTMLSlotElement;
      const hintSlotEl = hint.querySelector("slot") as HTMLSlotElement;
      expect(labelSlotEl.assignedElements()[0]?.textContent).to.equal("Review checklist");
      expect(hintSlotEl.assignedElements()[0]?.textContent).to.equal("Rate every criterion");
    } finally {
      el.remove();
    }
  });
});
