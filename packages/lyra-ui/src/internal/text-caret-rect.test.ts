import { expect, fixture, html } from '@open-wc/testing';
import { caretClientRect } from './text-caret-rect.js';

describe('caretClientRect', () => {
  it('measures the first-line caret offset instead of a multi-line union box across newlines', async () => {
    const textarea = await fixture<HTMLTextAreaElement>(html`<textarea></textarea>`);
    textarea.style.width = '240px';
    textarea.style.height = '120px';
    textarea.style.fontFamily = 'monospace';
    textarea.style.fontSize = '14px';
    textarea.style.lineHeight = '20px';
    textarea.style.padding = '4px';
    textarea.value = 'hello world\nsecond line';

    const startRect = caretClientRect(textarea, 0);
    const midFirstLineRect = caretClientRect(textarea, 6);
    const endFirstLineRect = caretClientRect(textarea, 11);
    const startSecondLineRect = caretClientRect(textarea, 12);

    expect(startRect !== null && midFirstLineRect !== null && endFirstLineRect !== null && startSecondLineRect !== null).to.equal(true);
    expect(midFirstLineRect!.left).to.be.greaterThan(startRect!.left + 10);
    expect(Math.abs(midFirstLineRect!.top - startRect!.top)).to.be.lessThan(2);
    expect(endFirstLineRect!.left).to.be.greaterThan(midFirstLineRect!.left + 10);
    expect(Math.abs(endFirstLineRect!.top - startRect!.top)).to.be.lessThan(2);
    expect(startSecondLineRect!.top).to.be.greaterThan(startRect!.top + 10);
    expect(Math.abs(startSecondLineRect!.left - startRect!.left)).to.be.lessThan(2);
  });

  it('uses the first client rect on a soft-wrapped line rather than the wrapped bounding box', async () => {
    const textarea = await fixture<HTMLTextAreaElement>(html`<textarea></textarea>`);
    textarea.style.width = '120px';
    textarea.style.height = '120px';
    textarea.style.fontFamily = 'monospace';
    textarea.style.fontSize = '14px';
    textarea.style.lineHeight = '20px';
    textarea.style.padding = '4px';
    textarea.value = 'alpha beta gamma delta epsilon zeta';

    const atStart = caretClientRect(textarea, 0);
    const atBeta = caretClientRect(textarea, 6);
    expect(atStart !== null && atBeta !== null).to.equal(true);
    expect(atBeta!.left).to.be.greaterThan(atStart!.left + 10);
    expect(Math.abs(atBeta!.top - atStart!.top)).to.be.lessThan(2);
  });

  it('anchors caret X on the trailing edge under direction: rtl', async () => {
    const textarea = await fixture<HTMLTextAreaElement>(html`<textarea dir="rtl"></textarea>`);
    textarea.style.width = '240px';
    textarea.style.height = '80px';
    textarea.style.fontFamily = 'sans-serif';
    textarea.style.fontSize = '16px';
    textarea.style.lineHeight = '22px';
    textarea.style.padding = '4px';
    textarea.value = 'مرحبا بالعالم';

    const atStart = caretClientRect(textarea, 0);
    const atSpace = caretClientRect(textarea, 6);
    const atEnd = caretClientRect(textarea, textarea.value.length);

    expect(atStart !== null && atSpace !== null && atEnd !== null).to.equal(true);
    expect(atStart!.left).to.be.greaterThan(atSpace!.left + 5);
    expect(atSpace!.left).to.be.greaterThan(atEnd!.left + 5);
  });

  it('removes the offscreen mirror in finally even if measurement throws', async () => {
    const textarea = await fixture<HTMLTextAreaElement>(html`<textarea></textarea>`);
    textarea.style.width = '200px';
    textarea.style.height = '80px';
    textarea.value = 'hello';
    const beforeCount = document.body.children.length;

    const originalGetClientRects = HTMLElement.prototype.getClientRects;
    HTMLElement.prototype.getClientRects = function patchedGetClientRects() {
      if (this.localName === 'span') throw new Error('measurement failure');
      return originalGetClientRects.call(this);
    };
    try {
      let threw = false;
      try {
        caretClientRect(textarea, 2);
      } catch {
        threw = true;
      }
      expect(threw).to.equal(true);
      expect(document.body.children.length).to.equal(beforeCount);
    } finally {
      HTMLElement.prototype.getClientRects = originalGetClientRects;
    }
  });
});

it('takes the end of the text for a control that has no selection', async () => {
  const input = await fixture<HTMLInputElement>(html`<input type="email" value="a@example.test" style="inline-size: 300px; line-height: normal">`);
  const end = caretClientRect(input)!;
  expect(input.selectionStart).to.equal(null);
  expect(end.left).to.equal(caretClientRect(input, input.value.length)!.left);
  expect(end.left).to.be.greaterThan(caretClientRect(input, 0)!.left);
  expect(end.height).to.be.greaterThan(0);
});
