import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';

const LABELS = [
  ['overview', 'Overview of everything'],
  ['activity', 'Activity history'],
  ['artifacts', 'Generated artifacts'],
  ['evaluations', 'Evaluations and scores'],
  ['settings', 'Workspace settings'],
  ['permissions', 'Permissions and access'],
] as const;

const tabs = () => html`
  ${LABELS.map(([id, label]) => html`<lr-tab panel=${id}>${label}</lr-tab>`)}
  ${LABELS.map(([id, label]) => html`<lr-tab-panel name=${id}>${label} panel</lr-tab-panel>`)}
`;

const list = (el: LyraTabGroup): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
const button = (el: LyraTabGroup, slot: string): HTMLElement =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tab"]')].find((tab) => tab.dataset['slot'] === slot)!;

/** Whether the tab for `slot` lies fully inside the visible tablist box (1px rounding slack). */
function inView(el: LyraTabGroup, slot: string): boolean {
  const outer = list(el).getBoundingClientRect();
  const inner = button(el, slot)?.getBoundingClientRect();
  return !!inner && inner.left >= outer.left - 1 && inner.right <= outer.right + 1 &&
    inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
}

async function settled(el: LyraTabGroup): Promise<void> {
  await el.updateComplete;
  await twoFrames();
  await el.updateComplete;
}

/**
 * A strip width, measured with the current fonts, at which the widest tab fits between both scroll
 * controls while the tabs together still overflow.
 */
async function roomyWidth(): Promise<{ width: number; widest: number }> {
  const probe = await fixture<LyraTabGroup>(html`<lr-tab-group style="display: block; inline-size: 220px">${tabs()}</lr-tab-group>`);
  await settled(probe);
  const end = probe.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-button-end"]');
  expect(end != null, 'the narrow strip shows its end control').to.equal(true);
  const widest = Math.ceil(Math.max(...LABELS.map(([slot]) => button(probe, slot).getBoundingClientRect().width)));
  const width = widest + 2 * Math.ceil(end!.getBoundingClientRect().width) + 4;
  expect(list(probe).scrollWidth > width, 'the tabs overflow the measured width').to.equal(true);
  probe.remove();
  return { width, widest };
}

describe('lr-tab-group reveals the active tab', () => {
  for (const dir of ['ltr', 'rtl'] as const) {
    it(`shows a declarative initial active tab in full, scroll controls included (${dir})`, async () => {
      const { width } = await roomyWidth();
      const el = await fixture<LyraTabGroup>(html`<lr-tab-group dir=${dir} active="permissions"
        style="display: block; max-inline-size: ${width}px">${tabs()}</lr-tab-group>`);
      await settled(el);
      await waitUntil(() => list(el).scrollWidth > list(el).clientWidth, 'the strip overflows');
      await waitUntil(() => inView(el, 'permissions'), 'the initially active tab is clipped');
    });

    it(`shows the start of an active tab that is wider than the strip (${dir})`, async () => {
      const { widest } = await roomyWidth();
      const el = await fixture<LyraTabGroup>(html`<lr-tab-group dir=${dir} active="evaluations"
        style="display: block; inline-size: ${Math.round(widest * 0.9)}px">${tabs()}</lr-tab-group>`);
      await settled(el);
      const start = (): number => {
        const outer = list(el).getBoundingClientRect();
        const inner = button(el, 'evaluations').getBoundingClientRect();
        expect(inner.width > outer.width + 2, 'the tab is wider than the strip').to.equal(true);
        return Math.abs(dir === 'rtl' ? inner.right - outer.right : inner.left - outer.left);
      };
      await waitUntil(() => start() <= 1, 'the start of the active tab is hidden');
    });
  }

  it('shows a tab appended and activated after the first render', async () => {
    const { width } = await roomyWidth();
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group style="display: block; max-inline-size: ${width}px">${tabs()}</lr-tab-group>`);
    await settled(el);
    const tab = document.createElement('lr-tab');
    tab.setAttribute('panel', 'late');
    tab.textContent = 'Added later';
    const panel = document.createElement('lr-tab-panel');
    panel.setAttribute('name', 'late');
    el.append(tab, panel);
    el.active = 'late';
    await settled(el);
    await waitUntil(() => inView(el, 'late'), 'the appended active tab is clipped');
  });

  it('keeps revealing an initial active tab that the end scroll control would cover', async () => {
    // Find a strip width at which the active tab fits the full strip but ends under the end scroll
    // control, which only appears after the first measurement and then covers it. From the measured
    // width on, every tab also fits between both controls, so a clipped one is never just too wide.
    const { width: first, widest } = await roomyWidth();
    const coveredTab = async (width: number): Promise<{ slot: string; width: number } | null> => {
      const probe = await fixture<LyraTabGroup>(html`<lr-tab-group style="display: block; inline-size: ${width}px">${tabs()}</lr-tab-group>`);
      await settled(probe);
      const strip = list(probe).getBoundingClientRect();
      const control = probe.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-button-end"]');
      const covered = control ? control.getBoundingClientRect().width : 0;
      for (const [slot] of LABELS) {
        const right = button(probe, slot).getBoundingClientRect().right;
        if (right > strip.right + 1 && right <= strip.right + covered - 1) return { slot, width };
      }
      return null;
    };
    let found: { slot: string; width: number } | null = null;
    for (let width = first; width <= first + widest + 40 && !found; width += 6) found = await coveredTab(width);
    expect(found != null, 'some width places a tab under the end control').to.equal(true);
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group active=${found!.slot}
      style="display: block; inline-size: ${found!.width}px">${tabs()}</lr-tab-group>`);
    await settled(el);
    await waitUntil(() => inView(el, found!.slot), 'the initially active tab stays under the end control');
  });

  it('reveals an already active tab that a click finds partly hidden', async () => {
    const { width } = await roomyWidth();
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group active="permissions" style="display: block; max-inline-size: ${width}px">${tabs()}</lr-tab-group>`);
    await settled(el);
    await waitUntil(() => inView(el, 'permissions'), 'the active tab starts in view');
    list(el).scrollTo({ left: 0, behavior: 'instant' });
    await settled(el);
    expect(inView(el, 'permissions'), 'scrolled out of view').to.equal(false);
    button(el, 'permissions').click();
    await settled(el);
    await waitUntil(() => inView(el, 'permissions'), 'the clicked active tab stays clipped');
  });

  it('reveals at once even when the page asks for smooth scrolling', async () => {
    const { width } = await roomyWidth();
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group style="display: block; max-inline-size: ${width}px">${tabs()}</lr-tab-group>`);
    await settled(el);
    list(el).style.scrollBehavior = 'smooth';
    el.active = 'permissions';
    await el.updateComplete;
    // A smooth scroll takes several hundred milliseconds; an instant one is done before paint.
    expect(inView(el, 'permissions')).to.equal(true);
  });

  it('measures groups that switch together only after all of them have rendered', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>${[0, 1, 2].map(() => html`<lr-tab-group>${tabs()}</lr-tab-group>`)}</div>`);
    const groups = [...wrap.querySelectorAll<LyraTabGroup>('lr-tab-group')];
    for (const group of groups) await settled(group);
    const rendered: number[] = [];
    for (const group of groups) {
      const { scrollWidth } = list(group);
      Object.defineProperty(list(group), 'scrollWidth', { configurable: true, get: () => {
        rendered.push(groups.filter((other) => button(other, 'settings').getAttribute('aria-selected') === 'true').length);
        return scrollWidth;
      } });
    }
    for (const group of groups) group.active = 'settings';
    await groups[0]!.updateComplete;
    expect(rendered.length > 0, 'the groups were measured').to.equal(true);
    expect(new Set(rendered)).to.deep.equal(new Set([3]));
  });

  /** Renders at once, as several changes in one task can. */
  const render = (el: LyraTabGroup, change: Record<string, unknown>): void => {
    Object.assign(el, change);
    (el as unknown as { performUpdate(): void }).performUpdate();
  };

  for (const [name, change] of [
    ['a second change in the same task', (el: LyraTabGroup) => { render(el, { active: 'activity' }); render(el, { active: 'evaluations' }); }],
    ['a click right after the render', (el: LyraTabGroup) => new Promise<void>((resolve) => {
      const tab = button(el, 'evaluations');
      // The records of a render arrive before the measurement that the render queues.
      const observer = new MutationObserver(() => { observer.disconnect(); tab.click(); resolve(); });
      observer.observe(tab, { attributeFilter: ['aria-selected'] });
      el.active = 'evaluations';
    })],
  ] as const) {
    it(`reveals the tab beside a scroll control that ${name} brings`, async () => {
      const { width } = await roomyWidth();
      const el = await fixture<LyraTabGroup>(html`<lr-tab-group style="display: block; max-inline-size: ${width}px">${tabs()}</lr-tab-group>`);
      await settled(el);
      await change(el);
      await settled(el);
      expect(inView(el, 'evaluations')).to.equal(true);
    });
  }

  it('drops a measurement that a later render in the same task made needless', async () => {
    const hidden = (el: LyraTabGroup) => {
      for (const tab of el.querySelectorAll('lr-tab')) tab.hidden = true;
      return { tabs: (el as unknown as { tabs: object[] }).tabs.map((tab) => ({ ...tab, hidden: true })) };
    };
    for (const [name, change] of [['hidden tabs', hidden], ['a menu', () => ({ overflow: 'menu' })]] as const) {
      const { width } = await roomyWidth();
      const el = await fixture<LyraTabGroup>(html`<lr-tab-group style="display: block; max-inline-size: ${width}px">${tabs()}</lr-tab-group>`);
      await settled(el);
      render(el, { active: 'permissions' });
      render(el, change(el));
      const pendingAtRead: boolean[] = [];
      const { scrollWidth } = list(el);
      Object.defineProperty(list(el), 'scrollWidth', { configurable: true, get: () => {
        pendingAtRead.push(el.isUpdatePending);
        return scrollWidth;
      } });
      await el.updateComplete;
      if (name === 'hidden tabs') expect(pendingAtRead.length, name).to.equal(0);
      else expect(pendingAtRead[0] === true, `${name}: measured before its render`).to.equal(false);
    }
  });

  it('reveals in the block direction for a vertical placement', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group placement="start" active="permissions"
      style="display: block; block-size: 100px">${tabs()}</lr-tab-group>`);
    list(el).style.maxBlockSize = '100px';
    await settled(el);
    el.active = 'overview';
    await settled(el);
    el.active = 'permissions';
    await settled(el);
    await waitUntil(() => list(el).scrollHeight > list(el).clientHeight, 'the strip overflows');
    await waitUntil(() => inView(el, 'permissions'), 'the active vertical tab is clipped');
  });
});
