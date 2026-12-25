import { expect, fixture, html } from '@open-wc/testing';
import '../lr-message-feedback.js';
import '../lr-thread-list.js';
import '../lr-voice-picker.js';
import type { LyraMessageFeedback } from '../lr-message-feedback.js';
import type { LyraThreadList } from '../lr-thread-list.js';
import type { LyraVoicePicker } from '../lr-voice-picker.js';

/** A control stays in the DOM until the next render, so it can be activated after its action ended. */
const control = (host: HTMLElement, part: string): HTMLButtonElement =>
  host.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="${part}"]`)!;

const detail = { reasons: [{ id: 'clear', label: 'Clear' }], commentable: true };

describe('controls activated again before the next render', () => {
  it('clears a conversation search only once', async () => {
    const list = await fixture<LyraThreadList>(html`<lr-thread-list searchable .threads=${[]}></lr-thread-list>`);
    const input = list.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    input.value = 'budget';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await list.updateComplete;
    const clear = control(list, 'clear-button');
    let focuses = 0;
    input.addEventListener('focus', () => { focuses += 1; });
    clear.click();
    input.blur();
    clear.click();
    await list.updateComplete;
    expect(input.value).to.equal('');
    expect(focuses, 'the second click does nothing').to.equal(1);
  });

  it('requests no withdrawal after the feedback control was disabled', async () => {
    const feedback = await fixture<LyraMessageFeedback>(html`<lr-message-feedback withdrawable detail-for="both" .detail=${detail}></lr-message-feedback>`);
    control(feedback, 'up-button').click();
    await feedback.updateComplete;
    const withdraw = control(feedback, 'withdraw-button');
    let requests = 0;
    feedback.addEventListener('lr-feedback-withdraw-request', () => { requests += 1; });
    feedback.disabled = true;
    withdraw.click();
    expect(requests).to.equal(0);
    expect(feedback.rating).to.equal('up');
  });

  it('closes the feedback panel only once', async () => {
    const feedback = await fixture<LyraMessageFeedback>(html`<lr-message-feedback with-close detail-for="both" .detail=${detail}></lr-message-feedback>`);
    control(feedback, 'up-button').click();
    await feedback.updateComplete;
    const close = control(feedback, 'close-button');
    close.click();
    const down = control(feedback, 'down-button');
    down.focus();
    close.click();
    expect(feedback.shadowRoot!.activeElement?.getAttribute('part'), 'focus is not pulled back').to.include('down-button');
    await feedback.updateComplete;
    expect(feedback.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute('data-open')).to.equal(false);
  });

  it('requests no voice preview once an ancestor fieldset is disabled', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset>
      <lr-voice-picker open value="aria" .catalog=${[{ id: 'aria', label: 'Aria', previewUrl: 'data:audio/wav;base64,' }]}></lr-voice-picker>
    </fieldset>`);
    const picker = fieldset.querySelector<LyraVoicePicker>('lr-voice-picker')!;
    await picker.updateComplete;
    let requests = 0;
    picker.addEventListener('lr-preview-request', (event) => { requests += 1; event.preventDefault(); });
    const preview = control(picker, 'preview-button');
    const row = control(picker, 'option-preview');
    fieldset.disabled = true;
    preview.click();
    row.click();
    expect(requests).to.equal(0);
  });
});
