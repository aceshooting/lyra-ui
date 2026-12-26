import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-button.js';
import type { LyraButton } from '../../lr-button.js';

// Its own file: the first Enter on a page comes before the button's lazy helpers have loaded.
it('submits once through the button on the first Enter, and not at all while it is loading', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><input name="q" value="x"><lr-button type="submit" name="op" value="search">Go</lr-button></form>`);
  const button = form.querySelector<LyraButton>('lr-button')!;
  const submissions: (FormDataEntryValue | null)[] = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submissions.push(new FormData(form, event.submitter).get('op'));
  });
  form.querySelector('input')!.focus();
  await sendKeys({ press: 'Enter' });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(submissions).to.deep.equal(['search']);
  button.loading = true;
  await sendKeys({ press: 'Enter' });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(submissions).to.deep.equal(['search']);
});

it('leaves Enter to an earlier native submit button', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><input name="q"><button name="op" value="native">Go</button><lr-button type="submit" name="op" value="lyra">Go</lr-button></form>`);
  const submissions: (FormDataEntryValue | null)[] = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submissions.push(new FormData(form, event.submitter).get('op'));
  });
  form.querySelector('input')!.focus();
  await sendKeys({ press: 'Enter' });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(submissions).to.deep.equal(['native']);
});

it('renders around a child form that has a control named getAttribute', async () => {
  const button = await fixture<LyraButton>(html`<lr-button aria-label="Go"><form><input name="getAttribute"></form></lr-button>`);
  await button.updateComplete;
  expect(button.shadowRoot!.querySelector('button') !== null).to.equal(true);
});
