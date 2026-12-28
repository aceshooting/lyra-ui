import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-otp-input.js';
import '../../lr-button.js';
import type { LyraOtpInput } from './otp-input.class.js';
import { key, type } from '../../../../test/otp-input-fixtures.js';

for (const state of ['own disabled', 'fieldset disabled', 'readonly'] as const) {
  it(`cancels queued OTP autosubmission when a completion listener makes it ${state}`, async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <fieldset><lr-otp-input name="code" label="Code" length="1" autosubmit></lr-otp-input></fieldset>
        <button type="submit">Continue</button>
      </form>
    `);
    const el = form.querySelector<LyraOtpInput>('lr-otp-input')!;
    let completions = 0;
    let submissions = 0;
    form.addEventListener('submit', event => { event.preventDefault(); submissions += 1; });
    el.addEventListener('lr-complete', async () => {
      completions += 1;
      await Promise.resolve();
      if (state === 'own disabled') el.disabled = true;
      else if (state === 'fieldset disabled') form.querySelector('fieldset')!.disabled = true;
      else el.readonly = true;
    }, { once: true });
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input')!;
    await focusByKeyboard(input);
    await sendKeys({ type: '7' });
    await waitUntil(() => completions === 1);
    // wait-reason: asserting nothing changes after the completion event (negative assertion)
    await aTimeout(60);
    expect(el.value).to.equal('7');
    expect(submissions).to.equal(0);
    if (state !== 'readonly') expect(new FormData(form).has('code')).to.equal(false);
    if (state === 'own disabled') el.disabled = false;
    else if (state === 'fieldset disabled') form.querySelector('fieldset')!.disabled = false;
    else el.readonly = false;
    await el.updateComplete;
    // wait-reason: asserting the cancelled submission is not replayed (negative assertion)
    await aTimeout(30);
    expect(submissions, 'restoring editability must not replay the cancelled submission').to.equal(0);
    el.clear();
    await focusByKeyboard(input);
    await sendKeys({ type: '8' });
    await waitUntil(() => submissions === 1, 'a fresh completion should submit after editability returns');
  });
}

it('autosubmits exactly once through the named custom default submitter after native typing', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="1" autosubmit></lr-otp-input>
      <lr-button type="submit" name="action" value="verify">Verify</lr-button>
    </form>
  `);
  const el = form.querySelector<LyraOtpInput>('lr-otp-input')!;
  const submissions: Array<{ code: string; submitterName: string; submitterValue: string }> = [];
  form.addEventListener('submit', event => {
    event.preventDefault();
    const submitter = (event as SubmitEvent).submitter as HTMLButtonElement | null;
    submissions.push({ code: String(new FormData(form).get('code')), submitterName: submitter?.name ?? '', submitterValue: submitter?.value ?? '' });
  });
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLInputElement>('input')!);
  await sendKeys({ type: '7' });
  await waitUntil(() => submissions.length === 1);
  // wait-reason: asserting no second submission follows the first (negative assertion)
  await aTimeout(30);
  expect(submissions).to.deep.equal([{ code: '7', submitterName: 'action', submitterValue: 'verify' }]);
});

it('keeps autosubmission enabled for a control in the first legend of a disabled fieldset', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><fieldset disabled>
      <legend><lr-otp-input name="code" label="Code" length="1" autosubmit></lr-otp-input></legend>
    </fieldset><button type="submit">Continue</button></form>
  `);
  const el = form.querySelector<LyraOtpInput>('lr-otp-input')!;
  let submittedCode = '';
  form.addEventListener('submit', event => { event.preventDefault(); submittedCode = String(new FormData(form).get('code')); });
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLInputElement>('input')!);
  await sendKeys({ type: '7' });
  await waitUntil(() => submittedCode === '7');
  expect(el.effectiveDisabled).to.equal(false);
});

for (const path of ['native', 'cell'] as const) {
  for (const mutation of ['length', 'format', 'move', 'restore'] as const) {
    it(`does not complete or submit a ${path} edit retired by a ${mutation} change in a listener`, async () => {
      const root = await fixture<HTMLElement>(html`
        <div>
          <form><lr-otp-input name="code" label="Code" length="2" autosubmit></lr-otp-input></form>
          <form></form>
        </div>
      `);
      const el = root.querySelector<LyraOtpInput>('lr-otp-input')!;
      const events: string[] = [];
      const text = mutation === 'length' || mutation === 'format' ? '1' : '12';
      root.addEventListener('submit', (event) => { event.preventDefault(); events.push('submit'); });
      el.addEventListener('lr-complete', () => { events.push('lr-complete'); });
      el.addEventListener('lr-input', (event) => {
        if (event.detail.value !== text) return;
        if (mutation === 'length') el.length = 1;
        if (mutation === 'format') el.format = '#';
        if (mutation === 'move') root.querySelector('form:last-child')!.append(el);
        if (mutation === 'restore') el.formStateRestoreCallback(text, 'restore');
      });
      if (path === 'native') await type(el, text);
      else for (const digit of text) key(el, digit);
      // wait-reason: a submission would follow one task later (negative assertion)
      await aTimeout(30);
      expect(el.value).to.equal(text);
      expect(events).to.deep.equal([]);
    });
  }

  for (const [what, text] of [['a partial', '1'], ['the completing', '12']] as const) {
    it(`does not complete or submit a code that a listener writes during ${what} ${path} edit`, async () => {
      const form = await fixture<HTMLFormElement>(html`
        <form><lr-otp-input name="code" label="Code" length="2" autosubmit></lr-otp-input></form>
      `);
      const el = form.querySelector<LyraOtpInput>('lr-otp-input')!;
      const events: string[] = [];
      form.addEventListener('submit', (event) => { event.preventDefault(); events.push('submit'); });
      el.addEventListener('lr-complete', () => { events.push('lr-complete'); });
      el.addEventListener('lr-input', (event) => { if (event.detail.value === text) el.value = '42'; });
      if (path === 'native') await type(el, text);
      else for (const digit of text) key(el, digit);
      // wait-reason: a submission would follow one task later (negative assertion)
      await aTimeout(30);
      expect(el.value).to.equal('42');
      expect(events).to.deep.equal([]);
    });
  }
}

it('still completes when a listener writes back the code it was given', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="2"></lr-otp-input>`);
  const completed: string[] = [];
  el.addEventListener('lr-complete', (event) => { completed.push(event.detail.value); });
  el.addEventListener('lr-input', (event) => { el.value = event.detail.value; });
  await type(el, '12');
  expect(completed).to.deep.equal(['12']);
});
