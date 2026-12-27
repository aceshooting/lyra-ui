import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { setReducedMotion } from '../../../test/wtr-media.js';
import type { LyraAccordionItem } from '../layout/details/accordion-item.class.js';
import type { LyraContextMenu } from './context-menu/context-menu.class.js';
import '../lr-accordion.js';
import '../lr-accordion-item.js';
import '../lr-color-picker.js';
import '../lr-combobox.js';
import '../lr-context-menu.js';
import '../lr-date-input.js';
import '../lr-details.js';
import '../lr-dropdown.js';
import '../lr-export-button.js';
import '../lr-help.js';
import '../lr-menu.js';
import '../lr-menu-item.js';
import '../lr-option.js';
import '../lr-popover.js';
import '../lr-select.js';
import '../lr-time-input.js';
import '../lr-toast-item.js';
import '../lr-tooltip.js';
import '../lr-tree-select.js';

interface Disclosure extends HTMLElement {
  open: boolean;
  updateComplete: Promise<unknown>;
  show?(): unknown;
  hide?(): unknown;
}

const surfaces: Record<string, TemplateResult> = {
  'lr-popover': html`<div><lr-popover><button slot="trigger">Info</button>Text</lr-popover></div>`,
  'lr-tooltip': html`<div><lr-tooltip trigger="manual" content="Text"><button>Info</button></lr-tooltip></div>`,
  'lr-dropdown': html`<div><lr-dropdown><button slot="trigger">More</button><lr-menu><lr-menu-item>One</lr-menu-item></lr-menu></lr-dropdown></div>`,
  'lr-help': html`<div><lr-help label="Help">Text</lr-help></div>`,
  'lr-details': html`<div><lr-details summary="More">Text</lr-details></div>`,
  'lr-time-input': html`<div><lr-time-input label="Time"></lr-time-input></div>`,
  'lr-date-input': html`<div><lr-date-input label="Date"></lr-date-input></div>`,
  'lr-color-picker': html`<div><lr-color-picker label="Color"></lr-color-picker></div>`,
  'lr-select': html`<div><lr-select label="Pick"><lr-option value="a">A</lr-option></lr-select></div>`,
  'lr-combobox': html`<div><lr-combobox label="Pick"><lr-option value="a">A</lr-option></lr-combobox></div>`,
  'lr-tree-select': html`<div><lr-tree-select label="Pick" .items=${[{ id: 'a', label: 'A' }]}></lr-tree-select></div>`,
  'lr-export-button': html`<div><lr-export-button .formats=${['csv', 'json']}></lr-export-button></div>`,
};

const settle = async (el: Disclosure): Promise<void> => {
  await el.updateComplete;
  await aTimeout(60);
  await el.updateComplete;
};
const request = (el: Disclosure, next: boolean, how: 'method' | 'property'): void => {
  if (how === 'property') el.open = next;
  else if (next) void el.show!();
  else void el.hide!();
};

describe('an opposite request from a listener of the cancelable open or close event', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(() => setReducedMotion('no-preference'));

  for (const [name, template] of Object.entries(surfaces)) {
    for (const how of ['method', 'property'] as const) {
      for (const opening of [true, false]) {
        const type = opening ? 'lr-show' : 'lr-hide';
        // An `open` write of the date input is silent, so only its methods run the request.
        const first = name === 'lr-date-input' ? 'method' : how;
        const start = async (): Promise<Disclosure | undefined> => {
          const page = await fixture<HTMLElement>(template);
          const el = page.querySelector<Disclosure>(name)!;
          await settle(el);
          if (how === 'method' && !el.show) return undefined;
          if (!opening) {
            request(el, true, how);
            await settle(el);
            expect(el.open, 'precondition').to.equal(true);
          }
          return el;
        };

        it(`${name}: a ${how} request in ${type} wins`, async () => {
          const el = await start();
          if (!el) return;
          const log: string[] = [];
          for (const after of ['lr-after-show', 'lr-after-hide'])
            el.addEventListener(after, (event) => { if (event.target === el) log.push(after); });
          el.addEventListener(type, (event) => {
            if (event.target === el) request(el, !opening, how);
          }, { once: true });
          request(el, opening, first);
          await settle(el);
          expect(el.open).to.equal(!opening);
          expect(el.hasAttribute('open')).to.equal(!opening);
          expect(log, 'the abandoned transition').to.not.include(opening ? 'lr-after-show' : 'lr-after-hide');
          request(el, false, how);
          await settle(el);
        });

        it(`${name}: the last of two ${how} requests in ${type} wins`, async () => {
          const el = await start();
          if (!el) return;
          el.addEventListener(type, (event) => {
            if (event.target !== el) return;
            request(el, !opening, how);
            request(el, opening, how);
          }, { once: true });
          request(el, opening, first);
          await settle(el);
          expect(el.open).to.equal(opening);
          request(el, false, how);
          await settle(el);
        });
      }
    }
  }

  for (const expanded of [true, false]) {
    for (const how of ['method', 'property'] as const) {
      it(`lr-accordion-item: a ${how} request in ${expanded ? 'lr-expand' : 'lr-collapse'} wins`, async () => {
        const accordion = await fixture<HTMLElement>(html`<lr-accordion>
          <lr-accordion-item label="One" ?expanded=${!expanded}>Text</lr-accordion-item>
        </lr-accordion>`);
        const item = accordion.querySelector<LyraAccordionItem>('lr-accordion-item')!;
        await item.updateComplete;
        const ask = (next: boolean): void => {
          if (how === 'property') item.expanded = next;
          else void (next ? item.expand() : item.collapse());
        };
        accordion.addEventListener(expanded ? 'lr-expand' : 'lr-collapse', () => ask(!expanded), { once: true });
        ask(expanded);
        await aTimeout(60);
        expect(item.expanded).to.equal(!expanded);
        expect(item.hasAttribute('expanded')).to.equal(!expanded);
      });
    }
  }

  it('lr-context-menu: hide() in lr-show keeps it closed', async () => {
    const menu = await fixture<LyraContextMenu>(html`<lr-context-menu><button>Area</button><lr-menu-item slot="menu">One</lr-menu-item></lr-context-menu>`);
    await menu.updateComplete;
    menu.addEventListener('lr-show', () => { void menu.hide(); }, { once: true });
    menu.showAt({ x: 20, y: 20 });
    await aTimeout(60);
    expect(menu.open).to.equal(false);
    menu.showAt({ x: 20, y: 20 });
    await aTimeout(60);
    expect(menu.open, 'the next request').to.equal(true);
    await menu.hide();
  });

  it('lr-context-menu: showAt() in lr-hide keeps it open, and a later hide() closes it', async () => {
    const menu = await fixture<LyraContextMenu>(html`<lr-context-menu><button>Area</button><lr-menu-item slot="menu">One</lr-menu-item></lr-context-menu>`);
    await menu.updateComplete;
    menu.showAt({ x: 20, y: 20 });
    await aTimeout(60);
    let closed = 0;
    menu.addEventListener('lr-after-hide', () => { closed += 1; });
    menu.addEventListener('lr-hide', () => { menu.showAt({ x: 40, y: 40 }); }, { once: true });
    await menu.hide();
    await aTimeout(60);
    expect(menu.open).to.equal(true);
    expect(menu.matches(':state(open)'), 'the open state').to.equal(true);
    expect(closed).to.equal(0);
    await menu.hide();
    expect(menu.open).to.equal(false);
    expect(closed).to.equal(1);
  });

  it('lr-accordion: a withdrawn expansion leaves the open sibling of a single group open', async () => {
    const accordion = await fixture<HTMLElement>(html`<lr-accordion mode="single">
      <lr-accordion-item label="One" expanded>Text</lr-accordion-item>
      <lr-accordion-item label="Two">Text</lr-accordion-item>
    </lr-accordion>`);
    const [first, second] = accordion.querySelectorAll<LyraAccordionItem>('lr-accordion-item');
    await second!.updateComplete;
    accordion.addEventListener('lr-expand', () => { void second!.collapse(); }, { once: true });
    await second!.expand();
    expect(second!.expanded).to.equal(false);
    expect(first!.expanded).to.equal(true);
  });

  it('lr-popover, lr-tooltip: focus that an lr-hide listener moves to the trigger does not reverse the close', async () => {
    for (const template of [
      html`<div><lr-popover trigger="focus"><button slot="trigger">Info</button>Text</lr-popover></div>`,
      html`<div><lr-tooltip trigger="focus" show-delay="0" hide-delay="0" content="Text"><button>Info</button></lr-tooltip></div>`,
    ]) {
      const page = await fixture<HTMLElement>(template);
      const el = page.firstElementChild as Disclosure;
      await settle(el);
      void el.show!();
      await settle(el);
      el.addEventListener('lr-hide', () => { page.querySelector('button')!.focus(); }, { once: true });
      void el.hide!();
      expect(el.open).to.equal(false);
      page.querySelector('button')!.blur();
      await settle(el);
    }
  });

  it('lr-toast-item: hide() in lr-show removes it', async () => {
    const page = await fixture<HTMLElement>(html`<div></div>`);
    const item = document.createElement('lr-toast-item') as HTMLElement & { hide(): Promise<void> };
    item.textContent = 'Saved';
    const log: string[] = [];
    item.addEventListener('lr-show', () => { log.push('lr-show'); void item.hide(); });
    item.addEventListener('lr-after-show', () => { log.push('lr-after-show'); });
    page.append(item);
    await waitUntil(() => !item.isConnected, 'the item leaves the page');
    expect(log).to.deep.equal(['lr-show']);
  });
});
