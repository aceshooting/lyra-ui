import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-textarea.js';
import '../../lr-token-input.js';
import '../../lr-otp-input.js';
import type { LyraTextarea } from '../../lr-textarea.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { nextFrame } from '../../../../test/frames.js';

const native = (el: LyraTextarea): HTMLTextAreaElement =>
  el.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea')!;
const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const userInput = (el: LyraTextarea, value: string): void => {
  native(el).value = value;
  native(el).dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
};

describe('lr-textarea invalid presentation', () => {
  it('publishes data-invalid and aria-invalid when a tightened length limit invalidates a touched value', async () => {
    const el = await fixture<LyraTextarea>(html`<lr-textarea label="Notes" value="abcdef"></lr-textarea>`);
    native(el).focus();
    native(el).blur();
    await el.updateComplete;
    expect(native(el).getAttribute('aria-invalid')).to.equal('false');
    el.maxlength = 3;
    await el.updateComplete;
    expect(el.validity.tooLong).to.equal(true);
    expect(el.hasAttribute('data-invalid')).to.equal(true);
    expect(native(el).getAttribute('aria-invalid')).to.equal('true');
  });

  it('clears aria-invalid in the render that makes a touched invalid field readonly', async () => {
    const el = await fixture<LyraTextarea>(html`<lr-textarea label="Notes" required></lr-textarea>`);
    el.reportValidity();
    await el.updateComplete;
    expect(native(el).getAttribute('aria-invalid')).to.equal('true');
    el.readonly = true;
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(false);
    expect(native(el).getAttribute('aria-invalid')).to.equal('false');
  });
});

describe('lr-textarea native editing before render', () => {
  it('applies selection and range edits to a value assigned in the same task', async () => {
    const el = await fixture<LyraTextarea>(html`<lr-textarea label="Notes" readonly></lr-textarea>`);
    el.value = 'hello';
    el.setSelectionRange(1, 3);
    expect([el.selectionStart, el.selectionEnd]).to.deep.equal([1, 3]);
    el.value = 'world';
    el.select();
    expect([el.selectionStart, el.selectionEnd]).to.deep.equal([0, 5]);
    el.value = 'hello';
    el.setRangeText('J', 0, 1);
    expect(el.value).to.equal('Jello');
    await el.updateComplete;
    expect(native(el).value).to.equal('Jello');
  });
});

describe('lr-textarea auto-size scroll stability', () => {
  it('keeps an ancestor scroller in place while refitting', async () => {
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: 160px; overflow: auto">
      <div style="block-size: 400px"></div>
      <lr-textarea label="Notes" resize="auto" rows="1"></lr-textarea>
    </div>`);
    const el = scroller.querySelector('lr-textarea')!;
    el.value = Array.from({ length: 20 }, (_unused, index) => `line ${index}`).join('\n');
    await el.updateComplete;
    await nextFrame();
    scroller.scrollTop = scroller.scrollHeight;
    const before = scroller.scrollTop;
    expect(before).to.be.greaterThan(0);
    el.value = `${el.value}\nline 20`;
    await el.updateComplete;
    await nextFrame();
    expect(scroller.scrollTop).to.be.at.least(before);
  });
});

describe('lr-textarea reset and adoption timers', () => {
  it('drops a pending settle and count announcement on form reset', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-textarea label="Notes" value="abc" debounce="60" with-count></lr-textarea></form>`);
    const el = form.querySelector('lr-textarea')!;
    (el as unknown as { countAnnounceDelay: number }).countAnnounceDelay = 60;
    await el.updateComplete;
    const settled: string[] = [];
    el.addEventListener('lr-input-settled', (event) => settled.push((event as CustomEvent<{ value: string }>).detail.value));
    userInput(el, 'abcd');
    userInput(el, 'abc');
    form.reset();
    // wait-reason: must outlast both 60ms timers, asserting neither fires after the reset
    await delay(200);
    await el.updateComplete;
    expect(settled).to.deep.equal([]);
    expect(el.shadowRoot!.querySelector('.count-announcement')!.textContent!.trim()).to.equal('');
  });

  it('still settles and announces edits after a reset', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-textarea label="Notes" debounce="30" with-count></lr-textarea></form>`);
    const el = form.querySelector('lr-textarea')!;
    (el as unknown as { countAnnounceDelay: number }).countAnnounceDelay = 30;
    await el.updateComplete;
    form.reset();
    const settled: string[] = [];
    el.addEventListener('lr-input-settled', (event) => settled.push((event as CustomEvent<{ value: string }>).detail.value));
    userInput(el, 'xy');
    await waitUntil(() => settled.length === 1, 'settled after reset');
    await waitUntil(() => el.shadowRoot!.querySelector('.count-announcement')!.textContent!.trim() !== '', 'announced');
  });
});

describe('lr-textarea template whitespace', () => {
  it('renders no template whitespace under an inherited preserving white-space', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"><lr-textarea label="Notes" with-count value="abc"></lr-textarea></div>`);
    await wrapper.querySelector('lr-textarea')!.updateComplete;
    expect(renderedTemplateWhitespace(wrapper)).to.deep.equal([]);
  });
});

describe('filled appearance under forced colors', () => {
  it('keeps a visible field edge for filled textarea, token input and OTP segments', async function () {
    let active = false;
    try {
      await setForcedColors('active');
      active = matchMedia('(forced-colors: active)').matches;
    } catch {
      active = false;
    }
    try {
      if (!active) this.skip();
      const wrapper = await fixture<HTMLElement>(html`<div>
        <span id="probe" style="color: rgb(255, 0, 0)"></span>
        <lr-textarea label="Notes" appearance="filled"></lr-textarea>
        <lr-token-input label="Tags" appearance="filled"></lr-token-input>
        <lr-otp-input label="Code" appearance="filled"></lr-otp-input>
      </div>`);
      // Emulation that only flips the media query (no forced palette) cannot show the forced edge.
      if (getComputedStyle(wrapper.querySelector('#probe')!).color === 'rgb(255, 0, 0)') this.skip();
      const edges = [
        wrapper.querySelector('lr-textarea')!.shadowRoot!.querySelector('textarea')!,
        wrapper.querySelector('lr-token-input')!.shadowRoot!.querySelector('[part~="input-wrapper"]')!,
        wrapper.querySelector('lr-otp-input')!.shadowRoot!.querySelector('[part~="segment"]')!,
      ];
      for (const edge of edges) expect(getComputedStyle(edge).borderTopColor).to.not.equal('rgba(0, 0, 0, 0)');
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('lr-textarea same-task native state', () => {
  it('applies the selection properties to a value assigned in the same task', async () => {
    const el = await fixture<LyraTextarea>(html`<lr-textarea label="Notes"></lr-textarea>`);
    el.value = 'hello';
    el.selectionStart = 1;
    el.selectionEnd = 4;
    expect([el.selectionStart, el.selectionEnd]).to.deep.equal([1, 4]);
    el.setRangeText('i');
    expect(el.value).to.equal('hio');
  });

  it('does not settle an edit that a listener reset back to the same default', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-textarea label="Notes" value="abc" debounce="20"></lr-textarea></form>`);
    const el = form.querySelector('lr-textarea')!;
    let settled = 0;
    el.addEventListener('lr-input-settled', () => settled++);
    el.addEventListener('lr-input', () => form.reset(), { once: true });
    userInput(el, 'abc');
    // wait-reason: asserting no settle event fires, so wait well past the 20 ms debounce
    await delay(120);
    expect(settled).to.equal(0);
  });
});
