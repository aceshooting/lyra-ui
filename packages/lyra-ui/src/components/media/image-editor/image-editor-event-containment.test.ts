import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-image-editor.js';
import type { LyraImageEditor } from './image-editor.class.js';
import type { LyraNumberInput } from '../../forms/input/number-input.class.js';

function tinyPhoto(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 6;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(80, 120, 160)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL();
}

describe('lr-image-editor child event containment', () => {
  it('contains localized lr-number-input, range, and comparison-slider events without letting ancestor listeners veto internal edits', async () => {
    const el = await fixture<LyraImageEditor>(
      html`<lr-image-editor locale="en-u-nu-arab" comparison="split" .src=${tinyPhoto()}></lr-image-editor>`,
    );
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('canvas')));
    await el.updateComplete;

    const leaked: string[] = [];
    const forbidden = [
      'lr-change-request',
      'lr-input',
      'lr-input-settled',
      'lr-invalid',
      'input',
      'change',
      'beforeinput',
      'focus',
      'blur',
    ] as const;
    for (const type of forbidden) {
      el.addEventListener(type, (event) => {
        leaked.push(type);
        if (type === 'lr-change-request') event.preventDefault();
      });
    }

    const hostChanges: number[] = [];
    el.addEventListener('lr-change', (event) => {
      hostChanges.push(event.detail.editState.adjustments.exposure);
    });

    const numInput = el.shadowRoot!.querySelector<LyraNumberInput>('lr-number-input[name="exposure-number"]')!;
    expect(numInput, 'comma-decimal locale renders localized lr-number-input').to.not.equal(null);
    await numInput.updateComplete;

    const inner = numInput.shadowRoot!.querySelector<HTMLInputElement>('input')!;
    inner.focus();
    inner.value = '25';
    inner.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, composed: true, inputType: 'insertText', data: '25' }));
    inner.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: '25' }));
    inner.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    inner.blur();
    await el.updateComplete;

    const range = el.shadowRoot!.querySelector<HTMLInputElement>('input[type="range"][name="exposure"]')!;
    range.value = '30';
    range.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    const comparison = el.shadowRoot!.querySelector<HTMLInputElement>('[part="comparison-slider"]')!;
    comparison.value = '65';
    comparison.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(leaked).to.deep.equal([]);
    expect(el.editState.adjustments.exposure).to.equal(30);
    expect(hostChanges).to.include(25);
    expect(hostChanges).to.include(30);
  });
});
