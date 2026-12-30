import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { accessibleName } from '../../../../test/accessible-name.js';
import '../../lr-subagent-panel.js';
import type { LyraSubagentPanel, SubagentRun } from '../../lr-subagent-panel.js';

const long = 'Research primary sources for the regional market overview and the quarterly planning meeting';
const run = (label: string): SubagentRun => ({ id: 'a', label, status: 'running' });

const hoveredTitle = (label: HTMLElement): string | null => {
  label.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse' }));
  return label.getAttribute('title');
};

const render = async (label: string, width: number, truncate: boolean, navigation: boolean, dir: string) => {
  const container = await fixture<HTMLElement>(html`
    <div dir=${dir} style="inline-size: ${width}px">
      <lr-subagent-panel ?truncate=${truncate}
        .runs=${[run(label)]}
        .navigationRuns=${navigation ? [{ ...run(label), href: '#a' }] : null}
      ></lr-subagent-panel>
    </div>`);
  const el = container.querySelector<LyraSubagentPanel>('lr-subagent-panel')!;
  await el.updateComplete;
  const part = (name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
  return { el, label: part('label'), status: part('status'), row: part('run'), control: part(navigation ? 'run-link' : 'run-trigger') };
};

describe('lr-subagent-panel truncate', () => {
  for (const navigation of [false, true]) {
    for (const [width, dir] of [[240, 'ltr'], [320, 'rtl'], [640, 'ltr']] as const) {
      it(`keeps a long ${navigation ? 'link' : 'label'} on one line at ${width}px ${dir}`, async () => {
        const short = await render('Research', width, true, navigation, dir);
        const lineHeight = short.label.getBoundingClientRect().height;
        expect(hoveredTitle(short.label), 'a label that fits').to.equal(null);
        const { el, label, status, row, control } = await render(long, width, true, navigation, dir);
        const box = label.getBoundingClientRect();
        expect(box.height).to.be.closeTo(lineHeight, 1);
        expect(label.scrollWidth).to.be.greaterThan(label.clientWidth);
        expect(getComputedStyle(label).textOverflow).to.equal('ellipsis');
        expect(row.scrollWidth).to.be.at.most(row.clientWidth);
        const badge = status.getBoundingClientRect();
        expect(badge.top < box.bottom && badge.bottom > box.top, 'status on the same line').to.equal(true);
        expect(hoveredTitle(label)).to.equal(long);
        await expect(el).to.be.accessible();
        expect(accessibleName(control)).to.contain(long);
      });
    }

    it(`wraps a long ${navigation ? 'link' : 'label'} without truncate`, async () => {
      const { label } = await render(long, 240, false, navigation, 'ltr');
      expect(label.scrollWidth).to.be.at.most(label.clientWidth);
      expect(getComputedStyle(label).whiteSpace).to.equal('normal');
      expect(hoveredTitle(label)).to.equal(null);
    });
  }

  it('has a title only while a mouse or pen is over a cut label', async () => {
    const { el, label } = await render(long, 240, true, true, 'ltr');
    label.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'touch' }));
    expect(label.hasAttribute('title'), 'touch').to.equal(false);
    expect(hoveredTitle(label)).to.equal(long);
    label.dispatchEvent(new PointerEvent('pointerleave'));
    expect(label.hasAttribute('title'), 'after the pointer left').to.equal(false);

    hoveredTitle(label);
    const other = long.replace('Research', 'Compare');
    const rename = (text: string) => { el.navigationRuns = [{ ...run(text), href: '#a' }]; };
    for (const [name, change, title] of [
      ['another long label', () => rename(other), other],
      ['a short label', () => rename('Research'), null],
      ['the long label again', () => rename(long), long],
      ['no truncate', () => { el.truncate = false; }, null],
    ] as const) {
      change();
      await el.updateComplete;
      expect(label.getAttribute('title'), name).to.equal(title);
    }
    el.truncate = true;
    await el.updateComplete;
    el.parentElement!.style.inlineSize = '1200px';
    expect(hoveredTitle(label), 'a wide panel').to.equal(null);
  });

  it('follows a new width while the pointer rests on the label', async () => {
    const { el, label } = await render(long, 240, true, true, 'ltr');
    expect(hoveredTitle(label)).to.equal(long);
    el.parentElement!.style.inlineSize = '1200px';
    await waitUntil(() => !label.hasAttribute('title'), 'the label fits now');
    el.parentElement!.style.inlineSize = '240px';
    await waitUntil(() => label.title === long, 'the label is cut again');
  });

  it('cuts nested, selected and unlinked navigation rows beside their details', async () => {
    const el = await fixture<LyraSubagentPanel>(html`
      <lr-subagent-panel truncate style="inline-size: 280px" selected-run-id="b"
        .navigationRuns=${[
          { ...run(long), href: '#a' },
          { ...run(long), id: 'b', parentId: 'a', href: '#b' },
          { ...run(long), id: 'c', parentId: 'b' },
        ]}
        .navigationDetailRenderer=${() => html`<span>Three of five steps</span>`}
      ></lr-subagent-panel>`);
    await el.updateComplete;
    const all = (part: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${part}"]`)];
    const labels = all('label');
    expect(all('run-selected').length).to.equal(1);
    expect(all('detail').length).to.equal(3);
    expect(labels.map((label) => label.scrollWidth > label.clientWidth)).to.deep.equal([true, true, true]);
    expect(labels.map(hoveredTitle)).to.deep.equal([long, long, long]);
    expect(all('run-row').map((row) => row.scrollWidth <= row.clientWidth)).to.deep.equal([true, true, true]);
    const middle = (node: Element) => { const box = node.getBoundingClientRect(); return box.top + box.height / 2; };
    all('status').forEach((status, index) => expect(middle(status)).to.be.closeTo(middle(labels[index]!), 2));
  });
});
