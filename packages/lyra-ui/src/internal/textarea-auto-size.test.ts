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
});
