import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-button.js';
import '../../lr-input.js';
import type { LyraButton } from '../../lr-button.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

/** The `op` value of every submission of `form`. */
function submissionsOf(form: HTMLFormElement): (FormDataEntryValue | null)[] {
  const submissions: (FormDataEntryValue | null)[] = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submissions.push(new FormData(form, event.submitter).get('op'));
  });
  return submissions;
}

for (const [name, listener, runs] of [
  ['a canceled click', (event: Event) => event.preventDefault(), 0],
  ['a canceled click that stops', (event: Event) => { event.preventDefault(); event.stopPropagation(); }, 0],
  ['a stopped click', (event: Event) => event.stopPropagation(), 1],
  ['an ordinary click', () => {}, 1],
] as const) {
  it(`counts ${runs} form actions for ${name} of a real pointer`, async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-button type="reset">Reset</lr-button><lr-button type="submit" name="op" value="save">Save</lr-button>
    </form>`);
    const submissions = submissionsOf(form);
    let resets = 0;
    form.addEventListener('reset', () => resets++);
    try {
      for (const button of form.querySelectorAll<LyraButton>('lr-button')) {
        button.addEventListener('click', listener);
        await hoverUntilMatched(button, 'the pointer never reached the button');
        await sendMouse({ type: 'down' });
        await sendMouse({ type: 'up' });
        await settled();
      }
    } finally {
      await resetMouse();
    }
    expect([resets, submissions.length]).to.deep.equal([runs, runs]);
  });
}

for (const [name, cancel, runs] of [
  ['an ordinary click', false, 1],
  ['a click that a later listener cancels', true, 0],
] as const) {
  it(`submits ${runs} times for ${name} on the external label`, async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <label for="pointer-label-target">Save draft</label>
      <lr-button id="pointer-label-target" type="submit" name="op" value="save">Save</lr-button>
    </form>`);
    await form.querySelector<LyraButton>('lr-button')!.updateComplete;
    const submissions = submissionsOf(form);
    form.addEventListener('click', (event) => {
      if (cancel && (event.target as Element).localName === 'label') event.preventDefault();
    });
    try {
      await hoverUntilMatched(form.querySelector('label')!, 'the pointer never reached the label');
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'up' });
      await settled();
    } finally {
      await resetMouse();
    }
    expect(submissions.length).to.equal(runs);
  });
}

it('changes the native validity in the same task as loading', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-button type="submit" required loading>Save</lr-button></form>`);
  const button = form.querySelector<LyraButton>('lr-button')!;
  const submissions = submissionsOf(form);
  button.loading = false;
  form.requestSubmit();
  expect(submissions.length).to.equal(0);
  button.loading = true;
  form.requestSubmit();
  expect(submissions.length).to.equal(1);
});

it('submits through the button on Enter in fields outside its form, until it leaves', async () => {
  const box = await fixture<HTMLElement>(html`<div>
    <input form="outer-fields" name="a"><input form="outer-fields" name="b"><input id="foreign">
    <form id="outer-fields"><lr-button type="submit" name="op" value="save">Save</lr-button></form>
  </div>`);
  const form = box.querySelector('form')!;
  const submissions = submissionsOf(form);
  for (const [selector, count] of [['[name="b"]', 1], ['#foreign', 1]] as const) {
    await focusByKeyboard(box.querySelector<HTMLElement>(selector)!);
    await sendKeys({ press: 'Enter' });
    await settled();
    expect(submissions).to.deep.equal(Array(count).fill('save'));
  }
  form.querySelector('lr-button')!.remove();
  await focusByKeyboard(box.querySelector<HTMLElement>('[name="b"]')!);
  await sendKeys({ press: 'Enter' });
  await settled();
  expect(submissions.length).to.equal(1);
});

it('passes over a button in link mode when Enter looks for the default button', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <input name="a"><input name="b"><lr-input name="c" label="C"></lr-input>
    <lr-button type="submit" href="#help" name="op" value="help">Help</lr-button>
    <lr-button type="submit" name="op" value="save">Save</lr-button>
  </form>`);
  const submissions = submissionsOf(form);
  const [link] = form.querySelectorAll<LyraButton>('lr-button');
  for (const field of ['[name="a"]', 'lr-input']) {
    const target = form.querySelector<HTMLElement>(field)!;
    await focusByKeyboard(target.shadowRoot?.querySelector('input') ?? target);
    await sendKeys({ press: 'Enter' });
    await settled();
  }
  expect(submissions).to.deep.equal(['save', 'save']);
  // Without a link it is the first submit button again, and a disabled one blocks.
  link!.href = undefined;
  link!.disabled = true;
  await sendKeys({ press: 'Enter' });
  await settled();
  expect(submissions.length).to.equal(2);
});
