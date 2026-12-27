import { expect, fixture } from '@open-wc/testing';
import '../lr-date-time-input.js';
import '../lr-model-select.js';
import '../lr-voice-picker.js';

type Control = HTMLElement & {
  value: string; open: boolean; updateComplete: Promise<unknown>; reportValidity(): boolean;
  formStateRestoreCallback(state: string | null, reason: 'restore' | 'autocomplete'): void;
};

/** Every node below `root`, shadow trees included, that shows an error. */
function errors(root: Element | ShadowRoot): string[] {
  return [root, ...root.querySelectorAll('*')].flatMap((node) => {
    if (!(node instanceof Element)) return [];
    const shown = node.getAttribute('aria-invalid') === 'true' || node.hasAttribute('data-invalid') || node.matches(':state(user-invalid)');
    return [...(shown ? [node.localName] : []), ...(node.shadowRoot ? errors(node.shadowRoot) : [])];
  });
}

async function settle(el: Control): Promise<void> {
  await el.updateComplete;
  for (const child of el.shadowRoot!.querySelectorAll<Control>('*')) await child.updateComplete;
  await el.updateComplete;
}

for (const [name, restored] of [
  ['model-select', 'model-a'], ['voice-picker', 'voice-a'], ['date-time-input', '2026-01-05T09:30'],
] as const) {
  for (const state of ['', restored]) {
    it(`lr-${name} shows no error from before a restored ${state ? 'value' : 'empty value'}`, async () => {
      const form = await fixture<HTMLFormElement>(`<form><lr-${name} name="x" label="X" required></lr-${name}></form>`);
      const el = form.firstElementChild as Control;
      await settle(el);
      el.reportValidity();
      await settle(el);
      expect(errors(el)).to.not.deep.equal([]);
      el.formStateRestoreCallback(state, 'restore');
      expect([el.matches(':state(user-invalid)'), el.hasAttribute('data-invalid')]).to.deep.equal([false, false]);
      await settle(el);
      expect(errors(el)).to.deep.equal([]);
      expect([el.value, new FormData(form).get('x'), form.checkValidity()]).to.deep.equal([state, state, state !== '']);
      // The restored control is not muted: the next attempt shows its error again.
      if (state) return;
      el.reportValidity();
      await settle(el);
      expect(el.matches(':state(user-invalid)')).to.equal(true);
    });
  }
}

it('lr-date-time-input drops an unfinished time when its state is restored', async () => {
  const form = await fixture<HTMLFormElement>('<form><lr-date-time-input name="x" label="X"></lr-date-time-input></form>');
  const el = form.firstElementChild as Control;
  await settle(el);
  const date = el.shadowRoot!.querySelector<Control>('lr-date-input')!;
  date.value = '2026-02-03';
  date.dispatchEvent(new CustomEvent('lr-change', { detail: { value: '2026-02-03' }, bubbles: true, composed: true }));
  await settle(el);
  expect(form.checkValidity(), 'a date without a time').to.equal(false);
  el.formStateRestoreCallback('', 'restore');
  await settle(el);
  expect([date.value, form.checkValidity()]).to.deep.equal(['', true]);
});

for (const name of ['model-select', 'voice-picker', 'date-time-input']) {
  it(`lr-${name}: :state(disabled) follows its fieldset in the same task`, async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(`<fieldset><lr-${name} label="X"></lr-${name}></fieldset>`);
    const el = fieldset.querySelector<Control>(`lr-${name}`)!;
    await settle(el);
    for (const disabled of [true, false]) {
      fieldset.disabled = disabled;
      expect(el.matches(':state(disabled)')).to.equal(disabled);
    }
  });
}

for (const name of ['lr-model-select', 'lr-voice-picker'] as const) {
  it(`${name} submits pre-connect writes and preserves a custom error through autocomplete`, async () => {
    const form = await fixture<HTMLFormElement>('<form></form>');
    const el = document.createElement(name);
    el.name = 'choice';
    el.required = true;
    expect(el.validity.valueMissing).to.equal(true);
    el.defaultValue = 'initial';
    expect(el.checkValidity()).to.equal(true);
    el.value = 'live';
    el.defaultValue = 'later';
    form.append(el);
    expect(new FormData(form).get('choice')).to.equal('live');
    el.setCustomValidity('Unavailable');
    await el.updateComplete;
    expect(el.reportValidity()).to.equal(false);
    const events: string[] = [];
    for (const type of ['change', 'lr-change', 'input', 'lr-input']) el.addEventListener(type, () => events.push(type));
    el.formStateRestoreCallback('restored', 'autocomplete');
    expect(new FormData(form).get('choice')).to.equal('restored');
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    expect(el.validationMessage).to.equal('Unavailable');
    await el.updateComplete;
    expect(errors(el)).to.deep.equal([]);
    form.reset();
    expect([el.value, el.validationMessage]).to.deep.equal(['later', 'Unavailable']);
    el.setCustomValidity('');
    expect(form.checkValidity()).to.equal(true);
    expect(events).to.deep.equal([]);
  });
}
