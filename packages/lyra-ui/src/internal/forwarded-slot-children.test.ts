import { expect, fixture } from '@open-wc/testing';
import { twoFrames } from '../../test/frames.js';
import '../components/lr-accordion.js';
import '../components/lr-accordion-item.js';
import '../components/lr-avatar.js';
import '../components/lr-avatar-group.js';
import '../components/lr-button.js';
import '../components/lr-chip.js';
import '../components/lr-chip-group.js';
import '../components/lr-dropdown.js';
import '../components/lr-icon-button.js';
import '../components/lr-menu.js';
import '../components/lr-menu-item.js';
import '../components/lr-popover.js';
import '../components/lr-responsive-panel.js';
import '../components/lr-source-list.js';
import '../components/lr-thread-list.js';
import '../components/lr-tooltip.js';
import '../components/lr-widget.js';

interface Case {
  name: string;
  open: string;
  slot?: string;
  /** Markup of a child around its content. */
  child: string;
  /** Children that differ from `child`: the sibling that does not change, and the late one. */
  other?: string;
  late?: string;
  state: (host: any, assigned: Element[]) => unknown;
}

const roles = (assigned: Element[]) => assigned.map((item) => item.getAttribute('role'));
const part = (host: any, name: string): any => host.shadowRoot.querySelector(`[part~="${name}"]`);
const cases: Case[] = [
  { name: 'source-list', open: 'lr-source-list expanded', child: 'div', state: (h, a) => [h.sourceCount, roles(a)] },
  { name: 'avatar-group', open: 'lr-avatar-group max="1"', child: 'lr-avatar', state: (h) => part(h, 'overflow-badge')?.textContent.trim() },
  { name: 'icon-button', open: 'lr-icon-button', child: 'span', other: 'path', state: (h) => [part(h, 'base')!.getAttribute('aria-label'), !!h.shadowRoot.querySelector('svg')] },
  { name: 'button', open: 'lr-button', child: 'span', late: 'svg', state: (h) => part(h, 'base')!.hasAttribute('data-icon-button') },
  { name: 'button start', open: 'lr-button', slot: 'start', child: 'span', state: (h) => part(h, 'start')!.hidden },
  { name: 'dropdown', open: 'lr-dropdown', child: 'div', late: 'lr-menu', state: (h, a) => [h.shadowRoot.querySelectorAll('lr-menu').length, a.length] },
  { name: 'popover', open: 'lr-popover', slot: 'trigger', child: 'button', state: (_h, a) => a.map((item) => item.getAttribute('aria-expanded')) },
  { name: 'tooltip', open: 'lr-tooltip content="Tip"', slot: 'trigger', child: 'button', state: (h, a) => a.indexOf(h.slottedTriggerElement) },
  { name: 'tooltip default', open: 'lr-tooltip content="Tip"', child: 'button', state: (h, a) => a.indexOf(h.slottedTriggerElement) },
  { name: 'chip-group', open: 'lr-chip-group max-visible="1"', child: 'lr-chip', state: (h, a) => [h.shadowRoot.textContent.replace(/\s+/g, ' ').trim(), a.map((chip) => (chip as HTMLElement).checkVisibility())] },
  { name: 'accordion', open: 'lr-accordion', child: 'lr-accordion-item', state: (_h, a) => a.map((item) => item.shadowRoot!.querySelector('button')!.tabIndex) },
  { name: 'widget label', open: 'lr-widget', slot: 'label', child: 'span', state: (h) => [h.labelSlotText, part(h, 'label')!.getAttribute('role')] },
  { name: 'menu', open: 'lr-menu', child: 'lr-menu-item', state: (_h, a) => a.map((item) => (item as HTMLElement).tabIndex) },
  { name: 'menu-item label', open: 'lr-menu-item', child: 'span', state: (h) => h.slottedLabel },
  { name: 'menu-item details', open: 'lr-menu-item', slot: 'details', child: 'span', state: (h) => part(h, 'details')!.hidden },
  { name: 'menu-item submenu items', open: 'lr-menu-item', slot: 'submenu', child: 'lr-menu-item', state: (h) => [h.submenuKind, h.getAttribute('aria-haspopup')] },
  { name: 'menu-item submenu panel', open: 'lr-menu-item', slot: 'submenu', child: 'div', late: 'lr-menu', state: (h) => [h.submenuKind, h.getAttribute('aria-haspopup')] },
  { name: 'responsive-panel header', open: 'lr-responsive-panel mode="overlay"', slot: 'header', child: 'span', state: (h) => part(h, 'panel')!.getAttribute('aria-label') },
  { name: 'thread-list', open: 'lr-thread-list', child: 'div', state: (h, a) => [h.hasDefaultSlotContent, roles(a)] },
];

const element = (tagName: string, content: string, slot?: string): string =>
  `<${tagName}${slot ? ` slot="${slot}"` : ''}>${content}</${tagName}>`;

for (const { name, open, slot, child, other = child, late = child, state } of cases) {
  const close = open.split(' ')[0];
  const read = (host: Element): string => {
    const own = [...host.shadowRoot!.querySelectorAll('slot')].filter((each) => each.name === (slot ?? ''));
    return JSON.stringify(state(host, own.flatMap((each) => each.assignedElements({ flatten: true }))) ?? null);
  };
  /** The state that the same children have when they are direct children from the start. */
  const direct = async (children: string): Promise<string> => {
    const root = await fixture<HTMLElement>(`<div><${open}>${children}</${close}></div>`);
    await twoFrames();
    await twoFrames();
    const result = read(root.firstElementChild!);
    root.remove();
    return result;
  };
  const wrap = async (light: string, children: string) => {
    const wrapper = await fixture<HTMLElement>(`<div>${light}</div>`);
    wrapper.attachShadow({ mode: 'open' }).innerHTML = `<${open}>${children}</${close}>`;
    const steps: string[] = [];
    const step = async (label: string, change: () => void, expected: string): Promise<void> => {
      change();
      await twoFrames();
      await twoFrames();
      const actual = read(wrapper.shadowRoot!.firstElementChild!);
      const wanted = await direct(expected);
      if (actual !== wanted) steps.push(`${label}: ${actual} instead of ${wanted}`);
    };
    return { wrapper, steps, step };
  };

  describe(`${name} behind a forwarding wrapper`, () => {
    it('keeps its children when content forwarded into one of them changes', async () => {
      const { wrapper, steps, step } = await wrap('One', element(child, '<slot></slot>', slot) + element(other, 'Plain', slot));
      const both = (content: string) => element(child, content, slot) + element(other, 'Plain', slot);
      await step('start', () => {}, both('One'));
      await step('replaced', () => wrapper.replaceChildren('Two'), both('Two'));
      await step('emptied', () => wrapper.replaceChildren(), both(''));
      expect(steps).to.deep.equal([]);
    });

    it('follows the children in one of two forwarded slots', async () => {
      const forward = slot ? ` slot="${slot}"` : '';
      const { wrapper, steps, step } = await wrap('', `<slot${forward}></slot><slot name="more"${forward}></slot>`);
      const add = (markup: string) => () => wrapper.insertAdjacentHTML('beforeend', markup);
      const a = element(child, 'A', slot);
      const b = element(other, 'B', slot);
      const c = element(late, 'C', slot);
      await step('empty', () => {}, '');
      await step('first', add(element(child, 'A')), a);
      await step('second slot', add(element(other, 'B', 'more')), a + b);
      await step('late', add(element(late, 'C')), a + c + b);
      await step('late removed', () => wrapper.lastElementChild!.remove(), a + b);
      await step('first removed', () => wrapper.firstElementChild!.remove(), b);
      expect(steps).to.deep.equal([]);
    });
  });
}
