import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { TextareaWidthObserver, clearTextareaFit, fitTextareaToContent } from './textarea-auto-size.js';

describe('textarea-auto-size', () => {
  it('keeps block-size: auto when a non-empty textarea is hidden with scrollHeight <= 0', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><textarea rows="3">Line 1\nLine 2\nLine 3</textarea></div>`);
    const textarea = wrapper.querySelector('textarea')!;
    textarea.style.border = '2px solid transparent';
    wrapper.style.display = 'none';

    expect(textarea.scrollHeight).to.equal(0);
    fitTextareaToContent(textarea);
    expect(textarea.style.blockSize).to.equal('auto');

    // Once visible, fitTextareaToContent measures and writes an explicit pixel height.
    wrapper.style.display = 'block';
    const expectedScrollHeight = textarea.scrollHeight;
    expect(expectedScrollHeight).to.be.greaterThan(0);
    fitTextareaToContent(textarea);
    expect(textarea.style.blockSize).to.equal(`${expectedScrollHeight + 4}px`);

    clearTextareaFit(textarea);
    expect(textarea.style.blockSize).to.equal('');
  });

  it('does not trigger a spurious initial RAF refit on a padded and bordered textarea, and refits when width actually changes', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><textarea rows="2">Some wrapping content inside a padded textarea</textarea></div>`);
    host.style.width = '300px';
    const textarea = host.querySelector('textarea')!;
    textarea.style.boxSizing = 'border-box';
    textarea.style.width = '100%';
    textarea.style.padding = '8px 16px';
    textarea.style.border = '2px solid currentColor';

    let refits = 0;
    const observer = new TextareaWidthObserver(host, () => { refits += 1; });
    try {
      observer.observe(textarea);
      await nextFrame();
      await nextFrame();
      expect(refits, 'initial ResizeObserver delivery matches content-box width and must not refit').to.equal(0);

      host.style.width = '180px';
      await waitUntil(() => refits === 1, 'real width change triggers refit');
      expect(refits).to.equal(1);
    } finally {
      observer.disconnect();
    }
  });

  it('keeps its own scroll offset and a parent minimum when it refits below a cap', async () => {
    const parent = await fixture<HTMLDivElement>(html`<div style="min-block-size: 10px; writing-mode: vertical-rl">
      <textarea style="writing-mode: horizontal-tb; max-block-size: 60px" .value=${'line\n'.repeat(30)}></textarea></div>`);
    const textarea = parent.querySelector('textarea')!;
    fitTextareaToContent(textarea);
    textarea.scrollTop = 40;
    expect(textarea.scrollTop).to.equal(40);
    fitTextareaToContent(textarea);
    expect(textarea.scrollTop).to.equal(40);
    expect(parent.style.minBlockSize).to.equal('10px');
  });

  it('fits a textarea that sits directly in a shadow root, and tolerates clearing none', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const textarea = document.createElement('textarea');
    textarea.value = 'one\ntwo\nthree\nfour\nfive';
    host.attachShadow({ mode: 'open' }).append(textarea);
    fitTextareaToContent(textarea);
    expect(textarea.clientHeight).to.be.greaterThan(0);
    expect(textarea.scrollHeight).to.be.at.most(textarea.clientHeight);
    clearTextareaFit(undefined);
    clearTextareaFit(textarea);
    expect(textarea.style.blockSize).to.equal('');
  });

  it('refits a vertical textarea when its height changes, and one first observed while hidden', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="block-size: 300px; inline-size: 300px"></div>`);
    for (const start of ['writing-mode: vertical-rl; block-size: 120px; inline-size: 200px; overflow: hidden',
      'display: none; inline-size: 200px']) {
      const textarea = document.createElement('textarea');
      textarea.style.cssText = start;
      host.replaceChildren(textarea);
      let refits = 0;
      const observer = new TextareaWidthObserver(host, () => { refits += 1; });
      expect(observer.active).to.equal(false);
      observer.observe(textarea);
      expect(observer.active).to.equal(true);
      try {
        await nextFrame();
        await nextFrame();
        expect(refits, start).to.equal(0);
        textarea.style.display = 'block';
        textarea.style.inlineSize = '120px';
        await waitUntil(() => refits === 1, start);
      } finally {
        observer.disconnect();
      }
      expect(observer.active).to.equal(false);
    }
  });
});

it('keeps the internal scroll position of a height-capped textarea', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><textarea style="max-block-size: 40px; min-block-size: 0" rows="2"></textarea></div>`);
  const textarea = wrapper.querySelector('textarea')!;
  textarea.value = 'line\n'.repeat(30);
  textarea.style.blockSize = '40px';
  textarea.scrollTop = 120;
  const before = textarea.scrollTop;
  fitTextareaToContent(textarea);
  expect(textarea.scrollTop).to.equal(before);
});

it('leaves a textarea without layout unsized and its container as it was', () => {
  const doc = document.implementation.createHTMLDocument('');
  const textarea = doc.body.appendChild(doc.createElement('div')).appendChild(doc.createElement('textarea'));
  textarea.value = 'text';
  textarea.parentElement!.style.minBlockSize = '7px';
  fitTextareaToContent(textarea);
  expect(textarea.style.blockSize).to.equal('auto');
  expect(textarea.parentElement!.style.minBlockSize).to.equal('7px');
});

it('keeps the scroll offset of a textarea whose height is capped', async () => {
  const textarea = await fixture<HTMLTextAreaElement>(html`<textarea style="max-block-size: 60px; line-height: 20px"></textarea>`);
  textarea.value = Array.from({ length: 30 }, (_, index) => `Line ${index}`).join('\n');
  fitTextareaToContent(textarea);
  textarea.scrollTop = 200;
  fitTextareaToContent(textarea);
  expect(textarea.scrollTop).to.equal(200);
  textarea.style.maxBlockSize = 'none';
  textarea.style.writingMode = 'vertical-rl';
  fitTextareaToContent(textarea);
  expect(textarea.style.overflowY).to.equal('auto');
});
