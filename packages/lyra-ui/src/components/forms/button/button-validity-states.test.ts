import { expect, fixture, html } from '@open-wc/testing';
import type { LyraButton } from './button.class.js';
import '../../lr-button.js';

const states = (el: LyraButton) =>
  ['required', 'optional', 'valid', 'invalid', 'user-valid', 'user-invalid'].filter((name) => el.matches(`:state(${name})`));

describe('lr-button validity states', () => {
  it('publishes optional and valid at rest', async () => {
    const el = await fixture<LyraButton>(html`<lr-button>Send</lr-button>`);
    expect(states(el)).to.deep.equal(['optional', 'valid']);
  });

  it('follows required, a custom error and the first report', async () => {
    const el = await fixture<LyraButton>(html`<lr-button required>Send</lr-button>`);
    expect(states(el)).to.deep.equal(['required', 'invalid']);
    el.reportValidity();
    expect(states(el)).to.deep.equal(['required', 'invalid', 'user-invalid']);
    el.value = 'go';
    await el.updateComplete;
    expect(states(el)).to.deep.equal(['required', 'valid', 'user-valid']);
    el.setCustomValidity('Not now');
    expect(states(el)).to.deep.equal(['required', 'invalid', 'user-invalid']);
    el.setCustomValidity('');
    expect(states(el)).to.deep.equal(['required', 'valid', 'user-valid']);
  });

  it('publishes neither valid nor invalid while barred', async () => {
    const el = await fixture<LyraButton>(html`<lr-button required disabled>Send</lr-button>`);
    expect(states(el)).to.deep.equal(['required']);
    el.disabled = false;
    await el.updateComplete;
    expect(states(el)).to.deep.equal(['required', 'invalid']);
  });

  it('counts a failed form submission and clears on form reset', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-button type="submit" required>Send</lr-button></form>`);
    const el = form.querySelector<LyraButton>('lr-button')!;
    await el.updateComplete;
    form.addEventListener('submit', (event) => event.preventDefault());
    form.requestSubmit();
    expect(states(el)).to.deep.equal(['required', 'invalid', 'user-invalid']);
    form.reset();
    expect(states(el)).to.deep.equal(['required', 'invalid']);
    form.reportValidity();
    expect(states(el)).to.deep.equal(['required', 'invalid', 'user-invalid']);
  });

  it('does not count a report or click while barred, and resetValidity republishes', async () => {
    const el = await fixture<LyraButton>(html`<lr-button required loading>Send</lr-button>`);
    el.reportValidity();
    el.click();
    el.loading = false;
    await el.updateComplete;
    expect(states(el)).to.deep.equal(['required', 'invalid']);
    el.value = 'go';
    el.setCustomValidity('Not now');
    await el.updateComplete;
    expect(states(el)).to.include('invalid');
    el.resetValidity();
    expect(states(el)).to.deep.equal(['required', 'valid']);
  });
});
