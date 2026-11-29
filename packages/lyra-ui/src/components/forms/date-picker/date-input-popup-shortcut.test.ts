import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-date-input.js';

const cases: readonly [string, KeyboardEventInit, boolean][] = [
  ['already canceled', {}, true],
  ['composing', { isComposing: true }, false],
  ['legacy composing', { keyCode: 229 }, false],
  ['Control', { ctrlKey: true }, false],
  ['Meta', { metaKey: true }, false],
];

for (const [description, modifiers, canceled] of cases) {
  it(`leaves ${description} Alt+ArrowDown to its owner without opening the date picker`, async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-date-input']>(html`<lr-date-input value="2024-03-18"></lr-date-input>`);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    let shows = 0;
    el.addEventListener('lr-show', () => shows++);
    if (canceled) el.addEventListener('keydown', event => event.preventDefault(), { capture: true, once: true });
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true, composed: true, ...modifiers,
    });
    input.dispatchEvent(event);
    expect(shows).to.equal(0);
    expect(el.open).to.equal(false);
    expect(event.defaultPrevented).to.equal(canceled);
    expect(el.value).to.equal('2024-03-18');
  });
}

for (const shiftKey of [false, true]) {
  it(`opens the date picker with ${shiftKey ? 'Shift+' : ''}Alt+ArrowDown`, async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-date-input']>(html`<lr-date-input></lr-date-input>`);
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowDown', altKey: true, shiftKey, bubbles: true, cancelable: true, composed: true,
    });
    el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!.dispatchEvent(event);
    expect(el.open).to.equal(true);
    expect(event.defaultPrevented).to.equal(true);
    await el.hide();
  });
}
