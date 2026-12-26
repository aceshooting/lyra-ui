import { expect, html } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { TASKS, bar, mountGantt, root } from '../../../../test/gantt-fixtures.js';

describe('<lr-gantt> coarse-pointer touch floor', () => {
  it('expands bar, milestone, toggle, resize, and progress hit areas to at least 44px under coarse pointers', async () => {
    const el = await mountGantt(html`
      <lr-gantt
        editable
        time-zone="UTC"
        range-start="2026-03-01"
        range-end="2026-03-15"
        .tasks=${TASKS}
      ></lr-gantt>
    `);
    await el.updateComplete;

    const toggle = root(el).querySelector<HTMLButtonElement>('[part="toggle"]')!;
    const specBar = bar(el, 'spec')!;
    const milestone = bar(el, 'ship')!;
    const resizeStart = specBar.querySelector<HTMLElement>('[part="resize-handle-start"]')!;
    const resizeEnd = specBar.querySelector<HTMLElement>('[part="resize-handle-end"]')!;
    const progress = specBar.querySelector<HTMLElement>('[part="progress-handle"]')!;

    const restore = forceCoarsePointer(el);
    try {
      expect(parseFloat(getComputedStyle(toggle, '::before').width)).to.be.at.least(44);
      expect(parseFloat(getComputedStyle(toggle, '::before').height)).to.be.at.least(44);
      expect(parseFloat(getComputedStyle(resizeStart, '::before').width)).to.be.at.least(44);
      expect(parseFloat(getComputedStyle(resizeStart, '::before').height)).to.be.at.least(44);
      expect(parseFloat(getComputedStyle(resizeEnd, '::before').width)).to.be.at.least(44);
      expect(parseFloat(getComputedStyle(resizeEnd, '::before').height)).to.be.at.least(44);
      expect(parseFloat(getComputedStyle(progress, '::before').width)).to.be.at.least(44);
      expect(parseFloat(getComputedStyle(progress, '::before').height)).to.be.at.least(44);
      expect(parseFloat(getComputedStyle(specBar, '::before').height)).to.be.at.least(44);
      expect(parseFloat(getComputedStyle(milestone, '::before').width)).to.be.at.least(44);
      expect(parseFloat(getComputedStyle(milestone, '::before').height)).to.be.at.least(44);
    } finally {
      restore();
    }
  });
});
