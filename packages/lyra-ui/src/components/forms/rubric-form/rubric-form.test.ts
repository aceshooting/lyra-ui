import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-rubric-form.js';
import type { LyraRubricForm, RubricKey } from '../../lr-rubric-form.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

expectLocaleFallback('ar-EG', ['rangeEnd', 'rangeStart', 'rubricSubmit']);

describe('schema-key and range normalization regressions', () => {
  it('requires own answers for prototype-named fields and preserves their saved values', async () => {
    const names = ['__proto__', 'constructor', 'toString'];
    const keys: RubricKey[] = names.map(key => ({ key, type: 'comment', required: true }));
    const form = await fixture<HTMLFormElement>(html`<form><lr-rubric-form name="answers" .keys=${keys}></lr-rubric-form></form>`);
    const el = form.querySelector('lr-rubric-form') as LyraRubricForm;
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(false);
    expect(Object.keys(el.errors)).to.deep.equal(names);
    const answers = Object.fromEntries(names.map(key => [key, `Answer for ${key}`]));
    el.defaultValue = answers;
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);
    expect(el.value).to.deep.equal(answers);
    expect(JSON.parse(String(new FormData(form).get('answers')))).to.deep.equal(answers);
    el.value = {};
    expect(el.checkValidity()).to.equal(false);
    form.reset();
    await el.updateComplete;
    expect(el.value).to.deep.equal(answers);
    expect(el.checkValidity()).to.equal(true);
  });

  it('renders exactly the selected occurrence count of duplicate category values', async () => {
    const keys: RubricKey[] = [{ key: 'category', type: 'category', multiple: true, options: [
      { value: 'same', label: 'First' }, { value: 'same', label: 'Second' },
    ] }];
    const originalWarn = console.warn;
    let el: LyraRubricForm;
    console.warn = (...args: unknown[]) => {
      if (args[0] === '<lr-checkbox-group>: duplicate child values make submitted FormData ambiguous; give each child a distinct value.') return;
      originalWarn(...args);
    };
    try {
      el = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${keys} .value=${{ category: ['same'] }}></lr-rubric-form>`);
    } finally {
      console.warn = originalWarn;
    }
    const group = el.shadowRoot!.querySelector('lr-checkbox-group') as HTMLElement & { updateComplete: Promise<boolean>; value: readonly string[] };
    const boxes = [...group.querySelectorAll('lr-checkbox')] as (HTMLElement & { checked: boolean; updateComplete: Promise<boolean> })[];
    await Promise.all(boxes.map(box => box.updateComplete));
    await group.updateComplete;
    expect(boxes.map(box => box.checked)).to.deep.equal([true, false]);
    expect(group.value).to.deep.equal(['same']);
    expect(el.value).to.deep.equal({ category: ['same'] });
    el.value = { category: ['same', 'same'] };
    await el.updateComplete;
    await Promise.all(boxes.map(box => box.updateComplete));
    await group.updateComplete;
    expect(boxes.map(box => box.checked)).to.deep.equal([true, true]);
    expect(group.value).to.deep.equal(['same', 'same']);
  });

  it('records the finite rendered midpoint and retains extreme finite score endpoints', async () => {
    const keys: RubricKey[] = [{ key: 'score', type: 'score', required: true, min: -Number.MAX_VALUE, max: Number.MAX_VALUE, step: 1 }];
    const form = await fixture<HTMLFormElement>(html`<form><lr-rubric-form name="answers" .keys=${keys}></lr-rubric-form></form>`);
    const el = form.querySelector('lr-rubric-form') as LyraRubricForm;
    const slider = el.shadowRoot!.querySelector('lr-slider') as HTMLElement & { value: number; updateComplete: Promise<boolean> };
    await slider.updateComplete;
    expect(el.value).to.deep.equal({ score: 0 });
    expect(slider.value).to.equal(0);
    expect(el.checkValidity()).to.equal(true);
    expect(JSON.parse(String(new FormData(form).get('answers')))).to.deep.equal({ score: 0 });
    el.value = { score: Number.MAX_VALUE };
    await el.updateComplete;
    await slider.updateComplete;
    expect(el.value['score']).to.equal(Number.MAX_VALUE);
    expect(slider.value).to.equal(Number.MAX_VALUE);
    form.reset();
    await el.updateComplete;
    expect(el.value['score']).to.equal(0);
    el.keys = [{ ...keys[0]!, step: Number.MAX_VALUE } as RubricKey];
    el.value = { score: 1e308 };
    await el.updateComplete;
    await slider.updateComplete;
    expect(el.value['score']).to.equal(Number.MAX_VALUE);
    expect(slider.value).to.equal(Number.MAX_VALUE);
  });
});

it('uses shared button size and radius tokens on the native rubric actions', async () => {
  const keys: RubricKey[] = [{ key: 'comment', type: 'comment', label: 'Comment' }];
  const el = await fixture<LyraRubricForm>(html`
    <lr-rubric-form skippable .keys=${keys}
      style="--lr-button-size-m: 44px; --lr-button-radius: 13px; --lr-button-accent-fill: rgb(10, 20, 30);"
    ></lr-rubric-form>
  `);
  const submit = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit"]')!;
  const skip = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="skip"]')!;
  expect(getComputedStyle(submit).minBlockSize).to.equal('44px');
  expect(getComputedStyle(skip).borderTopLeftRadius).to.equal('13px');
  expect(getComputedStyle(submit).backgroundColor).to.equal('rgb(10, 20, 30)');
});

it("contains long field and action content at 320px in LTR and RTL", async () => {
  const label =
    "InternationalizedRubricContentWithoutAnyNaturalBreakOpportunity";
  const keys: RubricKey[] = [
    {
      key: "comment",
      type: "comment",
      label,
      description: label,
      placeholder: label,
    },
  ];
  for (const direction of ["ltr", "rtl"] as const) {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir=${direction} style="inline-size: 320px; max-inline-size: 320px">
        <lr-rubric-form
          skippable
          .keys=${keys}
          .strings=${{ rubricSubmit: label, rubricSkip: label }}
        ></lr-rubric-form>
      </div>
    `);
    expect(wrapper.scrollWidth, `dir=${direction}`).to.be.at.most(
      wrapper.clientWidth
    );
  }
});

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

it("forwards field labels, descriptions, errors, and option descriptions to composed semantic owners", async () => {
  const keys: RubricKey[] = [
    {
      key: "score",
      type: "score",
      label: "Accuracy",
      description: "Judge factual correctness",
      min: 0,
      max: 5,
      step: 1,
    },
    {
      key: "scoreWide",
      type: "score",
      label: "Confidence",
      description: "Use the full confidence range",
      min: 0,
      max: 100,
      step: 1,
    },
    {
      key: "single",
      type: "category",
      label: "Quality",
      description: "Choose the closest match",
      required: true,
      options: [
        {
          value: "good",
          label: "Good",
          description: "Meets every requirement",
        },
      ],
    },
    {
      key: "multiple",
      type: "category",
      label: "Flags",
      multiple: true,
      options: [
        {
          value: "unsafe",
          label: "Unsafe",
          description: "Contains unsafe material",
        },
      ],
    },
    {
      key: "notes",
      type: "comment",
      label: "Notes",
      description: "Explain your decision",
    },
  ];
  const el = (await fixture(
    html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
  )) as LyraRubricForm;
  const segmented = el.shadowRoot!.querySelector<
    HTMLElement & { label: string }
  >('[data-key="score"] lr-segmented')!;
  const slider = el.shadowRoot!.querySelector<
    HTMLElement & { label: string; updateComplete: Promise<unknown> }
  >('[data-key="scoreWide"] lr-slider')!;
  await slider.updateComplete;
  expect(segmented.label).to.contain("Accuracy");
  expect(segmented.label).to.contain("Judge factual correctness");
  expect(slider.label).to.equal("");
  const sliderThumb = slider.shadowRoot!.querySelector(
    '[part~="thumb"]'
  ) as HTMLElement;
  expect(sliderThumb.getAttribute("aria-label")).to.contain("Confidence");
  expect(sliderThumb.getAttribute("aria-label")).to.contain(
    "Use the full confidence range"
  );

  const select = el.shadowRoot!.querySelector("lr-select")!;
  const selectTrigger = select.shadowRoot!.querySelector(
    '[part="trigger"]'
  ) as HTMLElement;
  const selectLabel = select.shadowRoot!.querySelector(
    `label[for="${selectTrigger.id}"]`
  ) as HTMLElement;
  const assignedLabel = selectLabel
    .querySelector("slot")!
    .assignedElements({ flatten: true })[0]!;
  expect(assignedLabel.textContent).to.contain("Quality");
  expect(selectTrigger.getAttribute("aria-describedby")).to.not.equal(null);
  expect(select.querySelector("lr-option")!.sub).to.equal(
    "Meets every requirement"
  );

  const checkbox = el.shadowRoot!.querySelector("lr-checkbox")!;
  expect(checkbox.textContent).to.contain("Contains unsafe material");

  const textarea = el.shadowRoot!.querySelector("lr-textarea")!;
  const nativeTextarea = textarea.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  expect(nativeTextarea.getAttribute("aria-label")).to.equal(null);
  expect(nativeTextarea.getAttribute("aria-describedby")).to.not.equal(null);
});

it("consumes nested control aliases and exposes the aggregate native and typed input pair", async () => {
  const keys: RubricKey[] = [{ key: "notes", type: "comment", label: "Notes" }];
  const el = (await fixture(
    html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
  )) as LyraRubricForm;
  const events: string[] = [];
  for (const type of ["input", "change", "lr-change", "lr-input"]) {
    el.addEventListener(type, event => {
      expect(event.composedPath()[0] === el, `${type} originates on the aggregate form`).to.equal(true);
      if (type === 'lr-input' || type === 'lr-change') {
        expect((event as CustomEvent).detail).to.deep.equal({ previousValue: {}, value: { notes: 'Updated' } });
      }
      events.push(type);
    });
  }
  const textarea = el.shadowRoot!.querySelector("lr-textarea")!;
  const native = textarea.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  native.value = "Updated";
  native.dispatchEvent(
    new InputEvent("input", { bubbles: true, composed: true })
  );

  expect(events).to.deep.equal(["input", "lr-input"]);
  native.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  expect(events).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
  expect(el.value).to.deep.equal({ notes: 'Updated' });
});

it("keeps each keyed composed control with its logical field across reorder", async () => {
  const a: RubricKey = { key: "a", type: "comment", label: "A" };
  const b: RubricKey = { key: "b", type: "comment", label: "B" };
  const el = (await fixture(
    html`<lr-rubric-form .keys=${[a, b]}></lr-rubric-form>`
  )) as LyraRubricForm;
  const originalA = el.shadowRoot!.querySelector('[data-key="a"] lr-textarea');
  const originalB = el.shadowRoot!.querySelector('[data-key="b"] lr-textarea');

  el.keys = [b, a];
  await el.updateComplete;

  expect(
    el.shadowRoot!.querySelector('[data-key="a"] lr-textarea') === originalA
  ).to.be.true;
  expect(
    el.shadowRoot!.querySelector('[data-key="b"] lr-textarea') === originalB
  ).to.be.true;
});

it("resolves the submit action foreground from the on-brand token", async () => {
  const el = (await fixture(html`
    <lr-rubric-form
      .keys=${KEYS}
      style="--lr-color-on-brand: rgb(7, 19, 31);"
    ></lr-rubric-form>
  `)) as LyraRubricForm;
  const submit = el.shadowRoot!.querySelector<HTMLElement>('[part="submit"]')!;

  expect(getComputedStyle(submit).color).to.equal("rgb(7, 19, 31)");
});

it("reportValidity() reveals current field errors and answers overall validity", async () => {
  const el = (await fixture(
    html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
  )) as LyraRubricForm;
  await el.updateComplete;
  const initial = el.reportValidity();
  await el.updateComplete;
  expect(typeof initial, "reportValidity answers a boolean").to.equal(
    "boolean"
  );

  el.value = { accuracy: 4 };
  await el.updateComplete;
  expect(el.reportValidity(), "a satisfied rubric reports valid").to.be.true;
});

it("emits a cancelable lr-invalid alias whose cancellation cancels the native invalid event", async () => {
  const el = (await fixture(
    html`<lr-rubric-form .keys=${KEYS}></lr-rubric-form>`
  )) as LyraRubricForm;
  await el.updateComplete;
  const aliases: CustomEvent[] = [];
  const nativePrevented: boolean[] = [];
  el.addEventListener("lr-invalid", (event) =>
    aliases.push(event as CustomEvent)
  );
  // Registered after the alias relay's constructor-installed listener, so it observes the native
  // event after the relay has had the opportunity to forward a cancellation.
  el.addEventListener("invalid", (event) =>
    nativePrevented.push(event.defaultPrevented)
  );

  expect(el.checkValidity()).to.equal(false);
  expect(aliases).to.have.lengthOf(1);
  expect(aliases[0]!.cancelable, "lr-invalid is a real veto point").to.equal(
    true
  );
  expect(nativePrevented).to.deep.equal([false]);

  el.addEventListener("lr-invalid", (event) => event.preventDefault(), {
    once: true,
  });
  expect(el.checkValidity()).to.equal(false);
  expect(
    nativePrevented,
    "preventDefault() on lr-invalid suppresses the native validation bubble"
  ).to.deep.equal([false, true]);
});

describe("category option icon", () => {
  it("renders no start-slotted content for an option with no icon (unset-regression)", async () => {
    const keys: RubricKey[] = [
      {
        key: "category",
        type: "category",
        options: [{ value: "a", label: "A" }],
      },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const option = el.shadowRoot!.querySelector(
      '[data-key="category"] lr-option'
    ) as HTMLElement;
    expect(option.querySelector('[slot="start"]') === null).to.be.true;
  });

  it("renders an option's icon into lr-option's start slot in the single-select branch", async () => {
    const keys: RubricKey[] = [
      {
        key: "category",
        type: "category",
        options: [{ value: "a", label: "A", icon: "★" }],
      },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const option = el.shadowRoot!.querySelector(
      '[data-key="category"] lr-option'
    ) as HTMLElement;
    const icon = option.querySelector('[slot="start"]') as HTMLElement;
    expect(icon, "start-slotted icon renders").to.exist;
    expect(icon.getAttribute("aria-hidden")).to.equal("true");
    expect(icon.hasAttribute("inert")).to.be.true;
    expect(icon.textContent).to.equal("★");
  });

  it("renders an option's icon inline before the label in the multiple-select checkbox branch", async () => {
    const keys: RubricKey[] = [
      {
        key: "tags",
        type: "category",
        multiple: true,
        options: [{ value: "a", label: "A", icon: "★" }],
      },
    ];
    const el = (await fixture(
      html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`
    )) as LyraRubricForm;
    await el.updateComplete;
    const checkbox = el.shadowRoot!.querySelector(
      '[data-key="tags"] lr-checkbox'
    ) as HTMLElement;
    const icon = checkbox.querySelector(
      'span[aria-hidden="true"]'
    ) as HTMLElement;
    expect(icon, "an inert aria-hidden icon span renders inside the checkbox").to
      .exist;
    expect(icon.hasAttribute("inert")).to.be.true;
    expect(icon.textContent).to.equal("★");
  });
});

describe("lr-rubric-form contains the composed lr-checkbox-group's toggle proposal", () => {
  const LEAK_EVENTS = [
    'lr-checkbox-group-toggle-request',
    'lr-checkbox-toggle-request',
    'input',
    'change',
    'lr-change',
  ];
  const multipleKeys: RubricKey[] = [
    {
      key: 'tags',
      type: 'category',
      multiple: true,
      options: [{ value: 'a' }, { value: 'b' }],
    },
  ];

  type GroupProposal = CustomEvent<{ value: readonly string[] }>;
  type CheckboxEl = HTMLElement & {
    checked: boolean;
    readonly updateComplete: Promise<boolean>;
  };

  async function multipleForm(): Promise<{
    el: LyraRubricForm;
    group: HTMLElement & { value: string[]; readonly updateComplete: Promise<boolean> };
    options: CheckboxEl[];
  }> {
    const el = await fixture<LyraRubricForm>(
      html`<lr-rubric-form .keys=${multipleKeys}></lr-rubric-form>`
    );
    await el.updateComplete;
    const group = el.shadowRoot!.querySelector('[data-key="tags"] lr-checkbox-group') as HTMLElement & {
      value: string[];
      readonly updateComplete: Promise<boolean>;
    };
    await group.updateComplete;
    const options = [...group.querySelectorAll<CheckboxEl>('lr-checkbox')];
    for (const option of options) await option.updateComplete;
    return { el, group, options };
  }

  function trackLeaks(el: HTMLElement): { leaked: string[]; stop: () => void } {
    const leaked: string[] = [];
    const isAggregateValueEvent = (event: Event): boolean => event.composedPath()[0] === el &&
      ['input', 'change', 'lr-change'].includes(event.type);
    const onHost = (event: Event): void => {
      if (!isAggregateValueEvent(event)) leaked.push(`host:${event.type}`);
    };
    const onDocument = (event: Event): void => {
      if (!isAggregateValueEvent(event)) leaked.push(`document:${event.type}`);
    };
    for (const name of LEAK_EVENTS) {
      el.addEventListener(name, onHost);
      document.addEventListener(name, onDocument);
    }
    return {
      leaked,
      stop: () => {
        for (const name of LEAK_EVENTS) {
          el.removeEventListener(name, onHost);
          document.removeEventListener(name, onDocument);
        }
      },
    };
  }

  it('keeps the proposal inside for native pointer and keyboard activation while lr-input still reports', async () => {
    const { el, group, options } = await multipleForm();
    const proposals: GroupProposal[] = [];
    const onProposal = (event: Event): void => {
      proposals.push(event as GroupProposal);
    };
    const reported: string[][] = [];
    const onInput = (event: Event): void => {
      const value = (event as CustomEvent<{ value: Record<string, unknown> }>).detail.value;
      reported.push([...(value['tags'] as string[])]);
    };
    group.addEventListener('lr-checkbox-group-toggle-request', onProposal);
    el.addEventListener('lr-input', onInput);
    const { leaked, stop } = trackLeaks(el);
    try {
      await resetMouse();
      options[0]!.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = options[0]!.shadowRoot!.querySelector<HTMLElement>('[part~="box"]')!.getBoundingClientRect();
      await sendMouse({
        type: 'click',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(() => reported.length === 1, 'native pointer activation did not select an option');

      options[1]!.focus();
      await sendKeys({ press: 'Space' });
      await waitUntil(() => reported.length === 2, 'keyboard activation did not select an option');
    } finally {
      await resetMouse();
      stop();
      group.removeEventListener('lr-checkbox-group-toggle-request', onProposal);
      el.removeEventListener('lr-input', onInput);
    }

    expect(leaked).to.deep.equal([]);
    expect(proposals.map((event) => [...event.detail.value])).to.deep.equal([['a'], ['a', 'b']]);
    expect(
      proposals.map((event) => event.defaultPrevented),
      'containment never cancels the child proposal'
    ).to.deep.equal([false, false]);
    expect(reported).to.deep.equal([['a'], ['a', 'b']]);
  });

  it('keeps a group-level veto authoritative while containing the proposal', async () => {
    const { el, group, options } = await multipleForm();
    const vetoes: boolean[] = [];
    const onProposal = (event: Event): void => {
      event.preventDefault();
      vetoes.push(event.defaultPrevented);
    };
    let inputs = 0;
    const onInput = (): void => {
      inputs += 1;
    };
    group.addEventListener('lr-checkbox-group-toggle-request', onProposal);
    el.addEventListener('lr-input', onInput);
    const { leaked, stop } = trackLeaks(el);
    try {
      options[0]!.focus();
      await sendKeys({ press: 'Space' });
      await waitUntil(() => vetoes.length === 1, 'keyboard activation did not propose a toggle');
      await options[0]!.updateComplete;
      await el.updateComplete;
    } finally {
      stop();
      group.removeEventListener('lr-checkbox-group-toggle-request', onProposal);
      el.removeEventListener('lr-input', onInput);
    }

    expect(vetoes).to.deep.equal([true]);
    expect(leaked).to.deep.equal([]);
    expect(inputs).to.equal(0);
    expect(options[0]!.checked).to.equal(false);
    expect([...group.value]).to.deep.equal([]);
  });
});

it('submits a shortcut once and leaves composing Enter to the editor', async () => {
  const el = await fixture<LyraRubricForm>(html`<lr-rubric-form
    .keys=${[{ key: 'note', type: 'comment' }]}></lr-rubric-form>`);
  let submits = 0;
  el.addEventListener('lr-submit', () => { submits++; });
  const shortcut = (init: KeyboardEventInit) =>
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, cancelable: true, ...init }));
  expect(shortcut({ isComposing: true })).to.equal(true);
  expect(shortcut({ keyCode: 229 })).to.equal(true);
  expect(shortcut({})).to.equal(false);
  expect(shortcut({ repeat: true })).to.equal(false);
  expect(submits).to.equal(1);
});

it('drops a schema with an unreadable array length', async () => {
  const el = await fixture<LyraRubricForm>(html`<lr-rubric-form></lr-rubric-form>`);
  el.keys = new Proxy<RubricKey[]>([{ key: 'note', type: 'comment' }], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') throw new Error('unreadable');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="field"]').length).to.equal(0);
});

it('blurs the focused rubric editor and preserves focus outside the form', async () => {
  const el = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${[{ type: 'comment', key: 'notes' }]}></lr-rubric-form>`);
  await focusByKeyboard(el);
  expect(document.activeElement === el).to.equal(true);
  el.blur();
  expect(document.activeElement === el).to.equal(false);
  const other = await fixture<HTMLButtonElement>(html`<button>Continue</button>`);
  await focusByKeyboard(other);
  el.blur();
  expect(document.activeElement === other).to.equal(true);
});

it('uses the current aggregate for a comment commit without a preceding edit', async () => {
  const el = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${[{ type: 'comment', key: 'notes' }]}
    .value=${{ notes: 'Saved' }}></lr-rubric-form>`);
  const field = el.shadowRoot!.querySelector('lr-textarea')!;
  const committed = oneEvent(el, 'lr-change');
  field.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true, detail: { value: 'Saved' } }));
  expect((await committed).detail).to.deep.equal({ previousValue: { notes: 'Saved' }, value: { notes: 'Saved' } });
});

it('forwards a rubric override to the required comment editor and updates it live', async () => {
  const keys: RubricKey[] = [{ key: 'note', type: 'comment', required: true }];
  const el = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${keys}
    .strings=${{ fieldRequired: 'Add a note' }}></lr-rubric-form>`);
  const editor = el.shadowRoot!.querySelector('lr-textarea')!;
  await editor.updateComplete;
  expect(editor.validationMessage).to.equal('Add a note');
  el.strings = { fieldRequired: 'A note is required' };
  await el.updateComplete;
  await editor.updateComplete;
  expect(editor.validationMessage).to.equal('A note is required');
});
