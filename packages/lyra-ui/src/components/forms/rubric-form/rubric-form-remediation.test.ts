import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-rubric-form.js';
import type { LyraRubricForm, RubricKey } from '../../lr-rubric-form.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';
import type { LyraCheckboxGroup } from '../../lr-checkbox-group.js';
import type { LyraSelect } from '../../lr-select.js';
import type { LyraSlider } from '../../lr-slider.js';
import type { LyraTextarea } from '../../lr-textarea.js';
import type { LyraSegmented } from '../../lr-segmented.js';
import '../../../translations/fr/forms.js';
import '../../../translations/fr/shared.js';

const keys: RubricKey[] = [{ key: 'tags', type: 'category', label: 'Tags', description: 'Field guidance', multiple: true, options: [{ value: 'a' }, { value: 'b' }] }];

function owner(field: LyraRubricForm): HTMLElement {
  return field.shadowRoot!.querySelector<HTMLElement>('[part="base"][role="group"]')!;
}

describe('rubric controlled checked values', () => {
  it('reuses score choices when another field is edited and relabels them on locale changes', async () => {
    const schema: RubricKey[] = [{ key: 'score', type: 'score', min: 1000, max: 1002 },
      { key: 'comment', type: 'comment' }];
    const field = await fixture<LyraRubricForm>(html`<lr-rubric-form lang="en"
      .keys=${schema} .value=${{ score: 1001 }}></lr-rubric-form>`);
    const score = field.shadowRoot!.querySelector('lr-segmented')!;
    const items = score.items;
    expect(items.map(item => item.label)).to.deep.equal(['1,000', '1,001', '1,002']);
    field.value = { score: 1001, comment: 'Edited' };
    await field.updateComplete;
    expect(score.items === items).to.equal(true);
    field.lang = 'fr';
    await field.updateComplete;
    expect(score.items.map(item => item.label)).to.deep.equal(['1 000', '1 001', '1 002']);
  });

  for (const settleUserEdit of [false, true]) {
    it(`reconciles child checked/group/submission after parent replacement (settled=${settleUserEdit})`, async () => {
      const form = await fixture<HTMLFormElement>(html`<form><lr-rubric-form name="review" .keys=${keys} .value=${{ tags: ['a'] }}></lr-rubric-form></form>`);
      const field = form.querySelector('lr-rubric-form')!;
      await field.updateComplete;
      const group = field.shadowRoot!.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
      const boxes = Array.from(group.querySelectorAll<LyraCheckbox>('lr-checkbox'));
      await Promise.all(boxes.map((box) => box.updateComplete));
      boxes[1]!.click();
      expect(boxes[1]!.checked).to.equal(true);
      expect(field.value).to.deep.equal({ tags: ['a', 'b'] });
      if (settleUserEdit) await field.updateComplete;
      let changes = 0;
      for (const name of ['input', 'change', 'lr-input', 'lr-change']) field.addEventListener(name, () => changes++);
      field.value = { tags: ['a'] };
      await field.updateComplete;
      await Promise.all(boxes.map((box) => box.updateComplete));
      expect(field.value).to.deep.equal({ tags: ['a'] });
      expect(boxes.map((box) => box.checked)).to.deep.equal([true, false]);
      await waitUntil(() => group.value.length === 1 && group.value[0] === 'a');
      expect(JSON.parse(String(new FormData(form).get('review')))).to.deep.equal({ tags: ['a'] });
      expect(changes).to.equal(0);
      field.value = { tags: ['b'] };
      await field.updateComplete;
      await Promise.all(boxes.map((box) => box.updateComplete));
      expect(boxes.map((box) => box.checked)).to.deep.equal([false, true]);
      await waitUntil(() => group.value.length === 1 && group.value[0] === 'b');
      expect(changes).to.equal(0);
      const checked = boxes[1]!;
      checked.defaultChecked = false;
      checked.setAttribute('checked', '');
      checked.removeAttribute('checked');
      expect(checked.checked).to.equal(true);
    });
  }
});

describe('rubric removable aggregate copy', () => {
  for (const [attribute, selector] of [['label', '[part~="aggregate-label"]'], ['hint', '[part~="aggregate-hint"]']] as const) {
    it(`safely removes ${attribute}, restoring the empty default, and recovers`, async () => {
      const field = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`);
      field.setAttribute(attribute, 'Guidance');
      await field.updateComplete;
      expect(field.shadowRoot!.querySelector<HTMLElement>(selector)!.hidden).to.equal(false);
      field.removeAttribute(attribute);
      const error = await field.updateComplete.then(() => '', (reason: Error) => reason.message);
      expect(error).to.equal('');
      expect(field[attribute]).to.equal('');
      expect(field.shadowRoot!.querySelector<HTMLElement>(selector)!.hidden).to.equal(true);
      field.setAttribute(attribute, '');
      await field.updateComplete;
      expect(field[attribute]).to.equal('');
      field.setAttribute(attribute, 'Restored');
      await field.updateComplete;
      expect(field.shadowRoot!.querySelector(selector)!.textContent).to.include('Restored');
    });
  }
});

describe('rubric aggregate external descriptions', () => {
  it('keeps external-first aggregate guidance live without copying it to child fields', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><span id="rubric-external">External</span><lr-rubric-form .keys=${keys} aria-describedby="rubric-external missing rubric-external" hint="Hint" error-text="Error"></lr-rubric-form></div>`);
    const field = wrapper.querySelector('lr-rubric-form')!;
    const source = wrapper.querySelector('span')!;
    const refs = (): readonly Element[] => owner(field).ariaDescribedByElements ?? [];
    const hint = field.shadowRoot!.querySelector<HTMLElement>('[part~="aggregate-hint"]')!;
    const error = field.shadowRoot!.querySelector<HTMLElement>('[part~="aggregate-error"]')!;
    await waitUntil(() => refs()[0] === source);
    expect(refs().map((node) => node.id)).to.deep.equal([source.id, error.id, hint.id]);
    const group = field.shadowRoot!.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
    expect(group.getAttribute('aria-describedby')).to.equal(null);
    expect(group.hint).to.equal('');
    expect(group.querySelector('[slot="hint"]')!.textContent).to.equal('Field guidance');
    const replacement = document.createElement('span');
    replacement.id = source.id;
    source.replaceWith(replacement);
    await waitUntil(() => refs()[0] === replacement);
    replacement.textContent = 'Replacement';
    expect(refs()[0]?.textContent).to.equal('Replacement');
    replacement.remove();
    await waitUntil(() => refs().length === 2);
    wrapper.prepend(replacement);
    await waitUntil(() => refs()[0] === replacement);
    replacement.id = 'rubric-renamed';
    await waitUntil(() => refs().length === 2);
    field.setAttribute('aria-describedby', replacement.id);
    await waitUntil(() => refs()[0] === replacement);
    field.hint = '';
    await field.updateComplete;
    await waitUntil(() => refs().length === 2);
    expect(refs().map((node) => node.id)).to.deep.equal([replacement.id, error.id]);
    field.removeAttribute('aria-describedby');
    await waitUntil(() => refs().length === 1);
    field.remove();
    field.setAttribute('aria-describedby', replacement.id);
    wrapper.append(field);
    await waitUntil(() => refs()[0] === replacement);
  });

  it('resolves within the host shadow root and newly adopted document', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><iframe></iframe></div>`);
    const scope = document.createElement('div');
    wrapper.append(scope);
    const root = scope.attachShadow({ mode: 'open' });
    root.innerHTML = '<span id="rubric-scoped">Scoped</span><lr-rubric-form aria-describedby="rubric-scoped"></lr-rubric-form>';
    const field = root.querySelector('lr-rubric-form')!;
    await field.updateComplete;
    const refs = (): readonly Element[] => owner(field).ariaDescribedByElements ?? [];
    await waitUntil(() => refs()[0] === root.querySelector('span'));
    const targetDocument = wrapper.querySelector('iframe')!.contentDocument!;
    const target = targetDocument.createElement('span');
    target.id = 'rubric-scoped';
    targetDocument.body.append(target, field);
    await waitUntil(() => refs()[0] === target);
  });
});

describe('rubric same-object rebinds', () => {
  it('keeps the reviewer edits when a parent rebinds the same keys and value, and still takes a new object', async () => {
    const saved = { tags: ['a'] };
    const field = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${keys} .value=${saved}></lr-rubric-form>`);
    const boxes = Array.from(field.shadowRoot!.querySelectorAll<LyraCheckbox>('lr-checkbox'));
    await Promise.all(boxes.map((box) => box.updateComplete));
    boxes[1]!.click();
    expect(field.value).to.deep.equal({ tags: ['a', 'b'] });
    field.keys = keys;
    field.value = saved;
    await field.updateComplete;
    expect(field.value).to.deep.equal({ tags: ['a', 'b'] });
    field.value = { tags: ['a'] };
    expect(field.value).to.deep.equal({ tags: ['a'] });
  });

  it('accepts re-binding the same value reference after form.reset() and formStateRestoreCallback()', async () => {
    const saved = { tags: ['a'] };
    const form = await fixture<HTMLFormElement>(
      html`<form><lr-rubric-form .keys=${keys} .value=${saved}></lr-rubric-form></form>`,
    );
    const field = form.querySelector<LyraRubricForm>('lr-rubric-form')!;
    await field.updateComplete;
    expect(field.value).to.deep.equal({ tags: ['a'] });

    form.reset();
    expect(field.value).to.deep.equal({});
    field.value = saved;
    expect(field.value, 'same reference reapplies after form.reset()').to.deep.equal({ tags: ['a'] });

    field.formStateRestoreCallback(JSON.stringify({ tags: ['b'] }), 'restore');
    expect(field.value).to.deep.equal({ tags: ['b'] });
    field.value = saved;
    expect(field.value, 'same reference reapplies after formStateRestoreCallback()').to.deep.equal({ tags: ['a'] });
  });
});

describe('rubric submit pointer paint', () => {
  it('mixes hover from the resting accent fill it paints', async () => {
    const comment: RubricKey[] = [{ key: 'comment', type: 'comment', label: 'Comment' }];
    const hoverBg = async (style: string): Promise<string> => {
      const el = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${comment} style=${style}></lr-rubric-form>`);
      const submit = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit"]')!;
      try {
        await hoverUntilMatched(submit, 'the pointer never hovered submit');
        return getComputedStyle(submit).backgroundColor;
      } finally {
        await resetMouse();
        el.remove();
      }
    };
    const viaAccent = await hoverBg('--lr-transition-interactive: none; --lr-transition-fast: 0s; --lr-color-brand: rgb(0, 0, 200); --lr-button-accent-fill: rgb(10, 120, 30)');
    const viaOwn = await hoverBg('--lr-transition-interactive: none; --lr-transition-fast: 0s; --lr-color-brand: rgb(0, 0, 200); --lr-rubric-form-submit-bg: rgb(10, 120, 30)');
    expect(viaAccent).to.equal(viaOwn);
  });
});

describe('rubric validation copy', () => {
  it('re-localizes field errors and the validation message when strings or lang change', async () => {
    const field = await fixture<LyraRubricForm>(html`<lr-rubric-form lang="en"
      .keys=${[{ key: 'note', type: 'comment', required: true }]}></lr-rubric-form>`);
    field.reportValidity();
    await field.updateComplete;
    const copy = (): unknown[] => [field.validationMessage, field.errors['note'],
      field.shadowRoot!.querySelector('[part="error"]')?.textContent];
    field.strings = { fieldRequired: 'Add a note' };
    await field.updateComplete;
    expect(copy()).to.deep.equal(['Add a note', 'Add a note', 'Add a note']);
    field.strings = {};
    field.lang = 'fr';
    await field.updateComplete;
    expect(copy()).to.deep.equal(Array(3).fill('Ce champ est obligatoire.'));
  });
});

describe('rubric owned control events', () => {
  it('keeps request, popup and validity events of its own controls inside the rubric', async () => {
    const schema: RubricKey[] = [
      { key: 'tone', type: 'category', options: [{ value: 'calm' }] },
      { key: 'tags', type: 'category', multiple: true, options: [{ value: 'a' }] },
      { key: 'note', type: 'comment' },
    ];
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-rubric-form .keys=${schema}
      ><button slot="actions">Flag</button></lr-rubric-form></div>`);
    const field = wrapper.querySelector('lr-rubric-form')!;
    await field.updateComplete;
    const types = ['lr-change-request', 'lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide', 'lr-invalid',
      'lr-input-settled'];
    const leaked: string[] = [];
    for (const type of types) wrapper.addEventListener(type, () => leaked.push(type));
    const select = field.shadowRoot!.querySelector<LyraSelect>('lr-select')!;
    await select.show();
    await select.hide();
    for (const control of field.shadowRoot!.querySelectorAll('.control')) {
      for (const type of types) control.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, cancelable: true }));
    }
    expect(leaked).to.deep.equal([]);
    field.querySelector('button')!.dispatchEvent(new CustomEvent('lr-show', { bubbles: true, composed: true }));
    expect(leaked).to.deep.equal(['lr-show']);
  });
});

describe('rubric controlled child values', () => {
  it('rewrites each child control a listener rolled back in the same task', async () => {
    const schema: RubricKey[] = [
      { key: 'tone', type: 'category', options: [{ value: 'calm' }, { value: 'tense' }] },
      { key: 'note', type: 'comment' },
      { key: 'grade', type: 'score', min: 1, max: 3 },
      { key: 'wide', type: 'score', min: 0, max: 100 },
    ];
    const saved = { tone: 'calm', note: 'Saved', grade: 1, wide: 50 };
    const field = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${schema} .value=${saved}></lr-rubric-form>`);
    await field.updateComplete;
    const root = field.shadowRoot!;
    const select = root.querySelector<LyraSelect>('lr-select')!;
    const textarea = root.querySelector<LyraTextarea>('lr-textarea')!;
    const segmented = root.querySelector<LyraSegmented>('lr-segmented')!;
    const slider = root.querySelector<LyraSlider>('lr-slider')!;
    field.addEventListener('lr-input', () => { field.value = { ...saved }; });
    const send = (target: Element, type: string, value: unknown): void => {
      target.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail: { value } }));
    };
    select.value = 'tense';
    send(select, 'change', 'tense');
    textarea.value = 'Edited';
    send(textarea, 'lr-input', 'Edited');
    segmented.value = '3';
    send(segmented, 'lr-change', '3');
    slider.value = 70;
    send(slider, 'lr-change', 70);
    await field.updateComplete;
    expect([select.value, textarea.value, segmented.value, slider.value]).to.deep.equal(['calm', 'Saved', '1', 50]);
  });
});

describe('rubric reflected attributes', () => {
  it('omits empty name and item-id attributes after mount and after clearing', async () => {
    const field = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${keys}></lr-rubric-form>`);
    await field.updateComplete;
    const attributes = (): unknown[] => [field.getAttribute('name'), field.getAttribute('item-id'), field.hasAttribute('has-next')];
    expect(attributes()).to.deep.equal([null, null, false]);
    field.name = 'review';
    field.itemId = 'item-1';
    field.hasNext = true;
    await field.updateComplete;
    expect(attributes()).to.deep.equal(['review', 'item-1', true]);
    field.name = '';
    field.itemId = '';
    field.hasNext = false;
    await field.updateComplete;
    expect(attributes()).to.deep.equal([null, null, false]);
  });
});

describe('rubric item-transition focus', () => {
  it('waits for a newly rendered score control before focusing it', async () => {
    const field = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${[{ key: 'note', type: 'comment' }]}></lr-rubric-form>`);
    field.keys = [{ key: 'grade', type: 'score', min: 1, max: 3 }];
    field.itemId = 'next';
    await field.updateComplete;
    await waitUntil(() => field.shadowRoot!.activeElement?.localName === 'lr-segmented', 'the new score never took focus');
  });

  it('skips leading fields with nothing to focus', async () => {
    const schema = [
      { key: 'odd', type: 'bogus' },
      { key: 'tags', type: 'category', multiple: true, options: [] },
      { key: 'note', type: 'comment' },
    ] as unknown as RubricKey[];
    const field = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${schema}></lr-rubric-form>`);
    field.itemId = 'next';
    await field.updateComplete;
    await waitUntil(() => field.shadowRoot!.activeElement?.localName === 'lr-textarea', 'focus never reached the comment');
  });
});

describe('rubric disabled interaction', () => {
  it('leaves Ctrl+Enter alone while disabled or without fields', async () => {
    const shortcut = (target: Element): boolean => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, composed: true, cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const disabled = await fixture<LyraRubricForm>(html`<lr-rubric-form disabled .keys=${keys}></lr-rubric-form>`);
    const empty = await fixture<LyraRubricForm>(html`<lr-rubric-form></lr-rubric-form>`);
    let submits = 0;
    for (const target of [disabled, empty]) target.addEventListener('lr-submit', () => submits++);
    expect([shortcut(disabled), shortcut(empty), submits]).to.deep.equal([false, false, 0]);
  });

  it('does not reveal a focused field when an ancestor fieldset disables the rubric', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-rubric-form
      .keys=${[{ key: 'note', type: 'comment', required: true }]}></lr-rubric-form></fieldset>`);
    const field = fieldset.querySelector('lr-rubric-form')!;
    await field.updateComplete;
    await focusByKeyboard(field);
    fieldset.disabled = true;
    await field.updateComplete;
    fieldset.disabled = false;
    await field.updateComplete;
    expect([field.matches(':state(user-invalid)'), Object.keys(field.errors)]).to.deep.equal([false, ['note']]);
  });

  it('blocks field edits, commits, submit, and skip synchronously once an ancestor fieldset disables', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-rubric-form
      skippable
      .keys=${[{ key: 'note', type: 'comment' }]}
      .value=${{ note: 'Saved' }}
    ></lr-rubric-form></fieldset>`);
    const field = fieldset.querySelector('lr-rubric-form')!;
    await field.updateComplete;
    const editor = field.shadowRoot!.querySelector('lr-textarea')!;
    const submitButton = field.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit"]')!;
    const skipButton = field.shadowRoot!.querySelector<HTMLButtonElement>('[part="skip"]')!;
    const events: string[] = [];
    for (const name of ['lr-input', 'lr-change', 'lr-submit', 'lr-skip']) {
      field.addEventListener(name, () => events.push(name));
    }
    // Disable synchronously without awaiting updateComplete so isLiveDisabled leads effectiveDisabled.
    fieldset.disabled = true;
    editor.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true, detail: { value: 'Blocked' } }));
    editor.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true, detail: { value: 'Blocked' } }));
    submitButton.click();
    skipButton.click();
    expect(field.value).to.deep.equal({ note: 'Saved' });
    expect(events).to.deep.equal([]);
  });
});

describe('rubric field labels and layout', () => {
  it('uses a native label only for the labelable slider', async () => {
    const schema = [
      { key: 'grade', type: 'score', min: 1, max: 3 },
      { key: 'wide', type: 'score', min: 0, max: 100 },
      { key: 'odd', type: 'bogus' },
    ] as unknown as RubricKey[];
    const field = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${schema}></lr-rubric-form>`);
    const root = field.shadowRoot!;
    expect(Array.from(root.querySelectorAll('[part="field"] > [part="label"]'), label => label.localName))
      .to.deep.equal(['span', 'label', 'span']);
    expect(root.querySelector<HTMLLabelElement>('label[part="label"]')!.control === root.querySelector('lr-slider')).to.equal(true);
  });

  it('wraps aggregate copy and drops the limit notice paragraph margins', async () => {
    const schema = Array.from({ length: 501 }, (_, index) => ({ key: `k${index}`, type: 'bogus' })) as unknown as RubricKey[];
    const field = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${schema} label="Label" hint="Hint"
      error-text="Error"></lr-rubric-form>`);
    const root = field.shadowRoot!;
    const wraps = ['aggregate-label', 'aggregate-hint', 'aggregate-error', 'limit'].map(part =>
      getComputedStyle(root.querySelector(`[part~="${part}"]`)!).overflowWrap);
    const limit = getComputedStyle(root.querySelector('[part="limit"]')!);
    expect([...wraps, limit.marginBlockStart, limit.marginBlockEnd]).to.deep.equal([...Array(4).fill('anywhere'), '0px', '0px']);
  });

  it('treats assigning the keys snapshot back as a no-op during a comment edit', async () => {
    const field = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${[{ key: 'note', type: 'comment' }]}
      .value=${{ note: 'Saved' }}></lr-rubric-form>`);
    const editor = field.shadowRoot!.querySelector('lr-textarea')!;
    editor.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true, detail: { value: 'Edited' } }));
    field.keys = field.keys;
    const committed = oneEvent(field, 'lr-change');
    editor.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true, detail: { value: 'Edited' } }));
    expect((await committed).detail.previousValue).to.deep.equal({ note: 'Saved' });
  });
});

it('publishes no field errors while disabled or inside a disabled fieldset', async () => {
  const required: RubricKey[] = [{ key: 'note', type: 'comment', required: true }];
  const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-rubric-form .keys=${required}></lr-rubric-form></fieldset>`);
  const el = fieldset.querySelector('lr-rubric-form') as LyraRubricForm;
  await el.updateComplete;
  expect(Object.keys(el.errors)).to.deep.equal(['note']);
  el.disabled = true;
  expect(el.errors).to.deep.equal({});
  el.disabled = false;
  fieldset.disabled = true;
  await el.updateComplete;
  expect(el.errors).to.deep.equal({});
  expect(el.checkValidity()).to.equal(true);
});
