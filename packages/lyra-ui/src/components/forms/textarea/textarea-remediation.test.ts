import { expect, fixture, html } from '@open-wc/testing';
import type { LyraTextarea } from '../../lr-textarea.js';
import '../../lr-textarea.js';

for (const attribute of ['label', 'hint', 'help-text', 'error-text']) {
  it(`lr-textarea safely removes ${attribute} with the empty default and later recovery`, async () => {
    const el = await fixture<LyraTextarea>('<lr-textarea></lr-textarea>');
    const property = attribute === 'help-text' ? 'helpText' : attribute === 'error-text' ? 'errorText' : attribute;
    el.setAttribute(attribute, 'Guidance');
    await el.updateComplete;
    el.removeAttribute(attribute);
    await el.updateComplete;
    expect(Reflect.get(el, property)).to.equal('');
    expect(el.shadowRoot!.textContent?.includes('Guidance')).to.equal(false);
    el.setAttribute(attribute, '');
    await el.updateComplete;
    expect(Reflect.get(el, property)).to.equal('');
    el.setAttribute(attribute, 'Recovered');
    await el.updateComplete;
    expect(el.shadowRoot!.textContent?.includes('Recovered')).to.equal(true);
  });
}

it('lr-textarea keeps updating when the engine rejects a custom state name', async () => {
  const el = await fixture<LyraTextarea>('<lr-textarea></lr-textarea>');
  const states = (el as unknown as { internals: ElementInternals }).internals.states;
  const reject = (): never => {
    throw new DOMException('The state name is not a valid custom state.', 'SyntaxError');
  };
  Object.defineProperty(states, 'add', { configurable: true, value: reject });
  Object.defineProperty(states, 'delete', { configurable: true, value: reject });
  try {
    el.value = 'typed';
    await el.updateComplete;
    el.value = '';
    await el.updateComplete;
  } finally {
    delete (states as unknown as Record<string, unknown>)['add'];
    delete (states as unknown as Record<string, unknown>)['delete'];
  }
  expect(el.value).to.equal('');
});

const field = (el: LyraTextarea): HTMLTextAreaElement => el.shadowRoot!.querySelector('textarea')!;

it('drops aria-invalid while disabled or readonly keeps a retained custom error', async () => {
  const el = await fixture<LyraTextarea>('<lr-textarea label="Bio"></lr-textarea>');
  el.setCustomValidity('Rejected');
  el.reportValidity();
  await el.updateComplete;
  expect(field(el).getAttribute('aria-invalid')).to.equal('true');
  el.disabled = true;
  await el.updateComplete;
  expect(field(el).getAttribute('aria-invalid')).to.equal('false');
  el.disabled = false;
  el.readonly = true;
  await el.updateComplete;
  expect(field(el).getAttribute('aria-invalid')).to.equal('false');
});

it('wraps the character count under the field beside a start-placed label', async () => {
  const el = await fixture<LyraTextarea>('<lr-textarea label="Bio" label-placement="start" with-count style="inline-size: 600px"></lr-textarea>');
  const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part~="textarea-wrapper"]')!.getBoundingClientRect();
  const footer = el.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!.getBoundingClientRect();
  expect(footer.top).to.be.at.least(wrapper.bottom - 0.5);
  expect(wrapper.width).to.be.greaterThan(360);
});

it('refits an auto-resizing field in the same update when wrap or size changes its content height', async () => {
  const el = await fixture<LyraTextarea>(html`<lr-textarea resize="auto" rows="1" size="s" wrap="off" style="inline-size: 200px" .value=${'word '.repeat(40)}></lr-textarea>`);
  const overflows = (): boolean => field(el).scrollHeight > field(el).clientHeight + 1;
  el.wrap = 'soft';
  await el.updateComplete;
  expect(overflows(), 'after wrap').to.equal(false);
  el.size = 'xl';
  await el.updateComplete;
  expect(overflows(), 'after size').to.equal(false);
});

it('schedules the settle debounce on the owner document realm', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  await new Promise<void>((resolve) => {
    if (iframe.contentDocument?.readyState === 'complete') resolve();
    else iframe.addEventListener('load', () => resolve(), { once: true });
  });
  const el = document.createElement('lr-textarea');
  el.debounce = 37;
  const target = iframe.contentDocument!;
  target.body.append(target.adoptNode(el));
  await el.updateComplete;
  const view = iframe.contentWindow!;
  const original = view.setTimeout;
  let scheduled = 0;
  view.setTimeout = ((handler: TimerHandler, timeout?: number) => {
    if (timeout === 37) scheduled += 1;
    return original.call(view, handler, timeout);
  }) as typeof view.setTimeout;
  try {
    field(el).value = 'typed';
    field(el).dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    expect(scheduled).to.equal(1);
  } finally {
    view.setTimeout = original;
    el.remove();
    iframe.remove();
  }
});

it('cancels a pending settle debounce on cross-document adoption', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  await new Promise<void>((resolve) => {
    if (iframe.contentDocument?.readyState === 'complete') resolve();
    else iframe.addEventListener('load', () => resolve(), { once: true });
  });
  const el = await fixture<LyraTextarea>(html`<lr-textarea debounce="30" aria-label="Notes"></lr-textarea>`);
  const settled: string[] = [];
  el.addEventListener('lr-input-settled', (event) => settled.push(event.detail.value));
  const target = iframe.contentDocument!;
  try {
    field(el).value = 'draft';
    field(el).dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    target.adoptNode(el);
    // wait-reason: confirm the cancelled debounce does not fire past its delay window
    await new Promise<void>((resolve) => setTimeout(resolve, 70));
    expect(settled).to.deep.equal([]);
  } finally {
    el.remove();
    iframe.remove();
  }
});

it('suppresses lr-input-settled when an ancestor fieldset disables during input or before the debounce settles', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-textarea debounce="25" aria-label="Notes"></lr-textarea></fieldset>`);
  const el = fieldset.querySelector<LyraTextarea>('lr-textarea')!;
  const settled: string[] = [];
  el.addEventListener('lr-input-settled', (event) => settled.push(event.detail.value));

  el.addEventListener('lr-input', () => { fieldset.disabled = true; }, { once: true });
  field(el).value = 'first';
  field(el).dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  // wait-reason: confirm no settle fires after synchronous fieldset disablement during input
  await new Promise<void>((resolve) => setTimeout(resolve, 60));
  expect(settled).to.deep.equal([]);

  fieldset.disabled = false;
  await el.updateComplete;
  field(el).value = 'second';
  field(el).dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  fieldset.disabled = true;
  // wait-reason: confirm a pending debounce does not emit once the ancestor fieldset disables
  await new Promise<void>((resolve) => setTimeout(resolve, 60));
  expect(settled).to.deep.equal([]);
});
