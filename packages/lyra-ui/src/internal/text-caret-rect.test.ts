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

  it('follows the caret through a Latin word in an RTL paragraph', async () => {
    const panel = await fixture<HTMLElement>(html`<div><textarea dir="rtl"
      style="inline-size: 300px; font: 16px/20px monospace"></textarea></div>`);
    const area = panel.querySelector('textarea')!;
    area.value = 'مرحبا abcdefghij';
    const advance = () => caretClientRect(area, 14)!.left - caretClientRect(area, 8)!.left;
    const plain = advance();
    expect(plain).to.be.greaterThan(30);
    panel.style.transform = 'scale(1.5, 2)';
    expect(advance()).to.be.closeTo(plain * 1.5, 1);
  });

  it('centers a single line in the input content box before scaling', async () => {
    const panel = await fixture<HTMLElement>(html`<div><input value="@abc"
      style="box-sizing: border-box; border: 0; padding: 0; font: 16px/20px monospace"></div>`);
    const input = panel.querySelector('input')!;
    const top = () => caretClientRect(input, 4)!.top - input.getBoundingClientRect().top;
    input.style.height = '20px';
    const short = top();
    input.style.height = '60px';
    expect(top() - short).to.be.closeTo(20, 1);
    input.style.paddingTop = '8px';
    panel.style.transform = 'scale(1.5, 2)';
    expect(top()).to.be.closeTo((short + 24) * 2, 1);
  });

  it('follows the scale of an enlarged panel, also while the text is scrolled', async () => {
    const panel = await fixture<HTMLElement>(html`<div style="transform-origin: 0 0; inline-size: 300px"><textarea
      style="inline-size: 240px; block-size: 50px; font: 14px/20px monospace; padding: 4px"></textarea></div>`);
    const textarea = panel.querySelector('textarea')!;
    textarea.value = `${'x'.repeat(20)}\nb\nc\nd\ne`;
    textarea.scrollTop = 30;
    const measure = (): number[] => {
      const box = textarea.getBoundingClientRect();
      const [start, end] = [caretClientRect(textarea, 0)!, caretClientRect(textarea, 20)!];
      return [end.left - start.left, start.left - box.left, start.top - box.top, start.height];
    };
    const plain = measure();
    panel.style.transform = 'scale(1.5, 2)';
    const scaled = measure();
    expect(plain[2]).to.be.below(0);
    [1.5, 1.5, 2, 2].forEach((ratio, index) => {
      expect(scaled[index]!, String(index)).to.be.closeTo(plain[index]! * ratio, 2);
    });
  });

  it('stays exact over a long scrolled line when the width is not a whole number', async () => {
    const panel = await fixture<HTMLElement>(html`<div style="transform-origin: 0 0; inline-size: 300px"><textarea wrap="off"
      style="box-sizing: border-box; inline-size: 200.375px; block-size: 50px; font: 14px/20px monospace; padding: 4px"></textarea></div>`);
    const textarea = panel.querySelector('textarea')!;
    textarea.value = 'x'.repeat(1_200);
    textarea.scrollLeft = 8_000;
    const offset = (): number => caretClientRect(textarea, 1_000)!.left - textarea.getBoundingClientRect().left;
    const plain = offset();
    panel.style.transform = 'scale(1.5)';
    expect(offset()).to.be.closeTo(plain * 1.5, 4);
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

describe('caretClientRect breaks lines where the control does', () => {
  const WORDS = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu '.repeat(4).trim();
  const area = async (style: string, value = WORDS): Promise<HTMLTextAreaElement> => {
    const el = await fixture<HTMLTextAreaElement>(html`<textarea style="box-sizing: border-box; margin: 0; padding: 4px;
      border: 1px solid; font: 14px/20px monospace; block-size: 80px; resize: none"></textarea>`);
    el.style.cssText += style;
    el.value = value;
    return el;
  };
  /** How far the caret line at the end of the text is from the end of the scrolled content, which the control lays out. */
  const missBelow = (el: HTMLTextAreaElement): number => {
    const end = caretClientRect(el)!;
    return Math.abs(end.top + 20 + el.scrollTop - (el.getBoundingClientRect().top + 1 + el.scrollHeight - 4));
  };

  it('keeps one line with wrap="off"', async () => {
    const el = await area('inline-size: 160px');
    el.wrap = 'off';
    const start = caretClientRect(el, 0)!;
    const end = caretClientRect(el)!;
    expect(Math.abs(end.top - start.top)).to.be.lessThan(1);
    // The text is as wide as the control itself says.
    expect(Math.abs(end.left - start.left - (el.scrollWidth - 8))).to.be.lessThan(6);
  });

  it('follows an overflowing control and its word break', async () => {
    for (let width = 150; width < 190; width += 5) {
      for (const style of ['', 'overflow-y: scroll', 'word-break: break-all', 'box-sizing: content-box']) {
        const el = await area(`inline-size: ${width}px; ${style}`);
        expect(el.scrollHeight, 'the text overflows').to.be.greaterThan(el.clientHeight);
        expect(missBelow(el), `${width}px ${style}`).to.be.lessThan(3);
      }
    }
  });

  it('leaves out the space of a scrollbar, on either side', async () => {
    // Test browsers hide or overlay their scrollbars, so this one is reported by the control.
    const narrow = await area('inline-size: 200px');
    const scrolled = await area('inline-size: 220px');
    // Both controls report their whole geometry, so a browser that does show a scrollbar measures the same.
    const report = (el: HTMLTextAreaElement, geometry: Partial<HTMLTextAreaElement>): void => {
      for (const [name, value] of Object.entries(geometry)) Object.defineProperty(el, name, { configurable: true, value });
    };
    report(narrow, { clientWidth: 198, clientLeft: 1, offsetWidth: 200 });
    report(scrolled, { clientWidth: 198, clientLeft: 1, offsetWidth: 220 });
    const offsetIn = (el: HTMLTextAreaElement, index: number): number[] => {
      const rect = caretClientRect(el, index)!;
      const box = el.getBoundingClientRect();
      return [Math.round(rect.left - box.left), Math.round(rect.top - box.top)];
    };
    for (const index of [0, 30, 90, WORDS.length]) expect(offsetIn(scrolled, index)).to.deep.equal(offsetIn(narrow, index));
    report(scrolled, { clientLeft: 21 });
    expect(offsetIn(scrolled, 30)[0]).to.equal(offsetIn(narrow, 30)[0]! + 20);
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

it('follows a web font of another width that arrives after the first measurement', async () => {
  const area = await fixture<HTMLTextAreaElement>(html`<textarea
    style="inline-size: 500px; block-size: 80px; font: 16px/20px 'Lyra Caret Test', monospace"></textarea>`);
  area.value = '𝐀𝐀𝐀';
  const sheet = document.createElement('style');
  sheet.textContent = `@font-face { font-family: 'Lyra Caret Test'; src: url("${new URL('../../test/fixtures/unicode-title.ttf', import.meta.url).href}?caret"); }`;
  document.head.append(sheet);
  try {
    const left = (): number => caretClientRect(area, area.value.length)!.left - area.getBoundingClientRect().left;
    const fallback = left();
    const faces = document.fonts.size;
    expect((await document.fonts.load("16px 'Lyra Caret Test'", '𝐀')).length).to.equal(1);
    expect(document.fonts.size, 'the font was in the set from the start').to.equal(faces);
    // Each letter is two em wide in this font.
    expect(left()).to.be.within(96, 110);
    expect(left()).to.be.greaterThan(fallback + 10);
  } finally {
    sheet.remove();
  }
});
