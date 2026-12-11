import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-time-strip.js';
import type { LyraTimeStrip, TimeStripEdge, TimeStripKind, TimeStripSegment, TimeStripTick } from './time-strip.class.js';

const allParts = (strip: LyraTimeStrip, name: string): HTMLElement[] =>
  [...strip.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${name}"]`)];
const texts = (elements: readonly Element[]): string[] =>
  elements.map((element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim());

describe('<lr-time-strip> caller input boundaries', () => {
  it('drops malformed segments and ticks, names unnamed kinds and labels edges only when named', async () => {
    const segments = [
      { start: 0, end: 4, kind: 'run', label: 'Warm-up' },
      { start: 4, end: 6, label: 'No kind' },
      null,
      { start: 6, end: 9, kind: '' },
      { start: 9, end: 10, kind: 'idle' },
    ] as unknown as TimeStripSegment[];
    const kinds: TimeStripKind[] = [{ kind: 'run', label: 'Running' }, { kind: 'idle' }];
    const ticks = [
      { value: 0, label: 'Start' },
      { value: 5, label: 'Midway' },
      { value: 5, label: 'Midway again' },
      { value: Number.NaN, label: 'Broken' },
      { value: 50, label: 'Off axis' },
      null,
    ] as unknown as TimeStripTick[];
    const edges: TimeStripEdge[] = [{ start: 1, end: 2, label: 'Handover' }, { start: 7, end: 8 }];
    const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip label="Shift" min="0" max="10"
      .segments=${segments} .kinds=${kinds} .ticks=${ticks} .edges=${edges}></lr-time-strip>`);

    expect(allParts(strip, 'segment')).to.have.length(3);
    const legend = texts([...strip.shadowRoot!.querySelectorAll('[part="legend"] > li')]);
    expect(legend.some((item) => item.includes('Running'))).to.equal(true);
    expect(legend.some((item) => item.includes('idle'))).to.equal(true);
    expect(legend).to.have.length(3);
    expect(texts(allParts(strip, 'tick'))).to.deep.equal(['Start', 'Midway', 'Midway again']);
    const tickWidths = allParts(strip, 'tick').map((tick) => tick.style.maxInlineSize);
    expect(tickWidths[2]).to.equal('0%');
    expect(tickWidths[1]).to.not.equal('0%');
    expect(texts(allParts(strip, 'edge'))).to.deep.equal(['Handover', '']);
    expect(allParts(strip, 'edge')[1]!.getAttribute('aria-label')).to.not.equal('');
    await expect(strip).shadowDom.to.be.accessible();

    strip.segments = { start: 0, end: 1, kind: 'run' } as unknown as TimeStripSegment[];
    strip.ticks = 'ticks' as unknown as TimeStripTick[];
    strip.kinds = { kind: 'run' } as unknown as TimeStripKind[];
    await strip.updateComplete;
    expect(allParts(strip, 'segment')).to.have.length(0);
    expect(allParts(strip, 'tick')).to.have.length(0);
  });

  it('leaves a modified arrow key to the page and moves on the plain one', async () => {
    const segments: TimeStripSegment[] = [
      { start: 0, end: 2, kind: 'run', label: 'First' },
      { start: 3, end: 5, kind: 'run', label: 'Second' },
    ];
    const strip = await fixture<LyraTimeStrip>(html`<lr-time-strip min="0" max="10" .segments=${segments}></lr-time-strip>`);
    const [first] = allParts(strip, 'segment');
    await focusByKeyboard(first!);
    await sendKeys({ press: 'Alt+ArrowRight' });
    expect(strip.shadowRoot!.activeElement?.getAttribute('aria-label')).to.contain('First');
    await sendKeys({ press: 'ArrowRight' });
    expect(strip.shadowRoot!.activeElement?.getAttribute('aria-label')).to.contain('Second');
  });
});
