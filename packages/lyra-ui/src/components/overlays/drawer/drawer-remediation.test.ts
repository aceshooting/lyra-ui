import { expect, fixture, waitUntil } from '@open-wc/testing';
import { setViewport } from '@web/test-runner-commands';
import '../../lr-drawer.js';
import type { LyraDrawer, LyraDrawerPlacement } from '../../lr-drawer.js';

const NO_MOTION = '--lr-duration-base: 0ms; --lr-duration-fast: 0ms; --show-duration: 0ms; --hide-duration: 0ms';
const SAFE_AREA = '--lr-safe-area-top: 11px; --lr-safe-area-bottom: 12px; --lr-safe-area-inline-start: 13px; --lr-safe-area-inline-end: 14px';

const panelOf = (el: LyraDrawer): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;

async function mount(attrs = '', style = ''): Promise<LyraDrawer> {
  const el = await fixture<LyraDrawer>(
    `<lr-drawer open label="Filters" ${attrs} style="${NO_MOTION}; ${style}">Body</lr-drawer>`,
  );
  await el.updateComplete;
  return el;
}

async function close(el: LyraDrawer): Promise<void> {
  el.open = false;
  await el.updateComplete;
}

describe('lr-drawer remediation', () => {
  it('never clips an assertive drawer width to the size tier cap', async () => {
    const widths: number[] = [];
    for (const style of ['--size: 36rem', '--lr-drawer-width: 600px', '--lr-dialog-width: 550px']) {
      const el = await mount('', style);
      widths.push(Math.round(panelOf(el).getBoundingClientRect().width));
      await close(el);
    }
    const capped = await mount('', '--size: 40rem; --lr-dialog-max-width: 300px');
    widths.push(Math.round(panelOf(capped).getBoundingClientRect().width));
    await close(capped);
    expect(widths).to.deep.equal([576, 600, 550, 300]);
  });

  it('lays out, animates and reflects an empty or unsupported placement as end', async () => {
    const el = await mount('placement="right"');
    const rect = panelOf(el).getBoundingClientRect();
    const attributeValue = el.placement;
    const initialAttribute = el.getAttribute('placement');
    el.setAttribute('placement', 'bogus');
    await el.updateComplete;
    const repairedAttribute = [el.placement, el.getAttribute('placement')];
    el.placement = 'sideways' as string as LyraDrawerPlacement;
    await el.updateComplete;
    const written = [el.placement, el.getAttribute('placement')];
    el.placement = null as unknown as LyraDrawerPlacement;
    await el.updateComplete;
    const cleared = el.placement;
    await close(el);
    expect(attributeValue).to.equal('end');
    expect(initialAttribute).to.equal('end');
    expect(repairedAttribute).to.deep.equal(['end', 'end']);
    expect(window.innerWidth - rect.right < 20, 'the panel rests at the inline end').to.equal(true);
    expect(written).to.deep.equal(['end', 'end']);
    expect(cleared).to.equal('end');
  });

  describe('fullscreen-narrow', () => {
    const original = { width: window.innerWidth, height: window.innerHeight };
    afterEach(async () => {
      await setViewport(original);
    });

    it('fills the viewport over the floating, edge and contained treatments', async () => {
      await setViewport({ width: 360, height: 640 });
      const read = async (attrs: string): Promise<string[]> => {
        const el = await mount(`fullscreen-narrow ${attrs}`, SAFE_AREA);
        await waitUntil(() => el.hasAttribute('data-fullscreen'), 'the narrow layout applies');
        const host = getComputedStyle(el);
        const panel = getComputedStyle(panelOf(el));
        const values = [
          [host.paddingTop, host.paddingRight, host.paddingBottom, host.paddingLeft].join(' '),
          [panel.paddingTop, panel.paddingRight, panel.paddingBottom, panel.paddingLeft].join(' '),
        ];
        await close(el);
        return values;
      };
      const viewport = ['0px 0px 0px 0px', '11px 14px 12px 13px'];
      expect(await read('floating')).to.deep.equal(viewport);
      expect(await read('placement="top"')).to.deep.equal(viewport);
      expect(await read('placement="bottom"')).to.deep.equal(viewport);
      expect(await read('contained floating')).to.deep.equal(['0px 0px 0px 0px', '0px 0px 0px 0px']);
    });
  });
});
