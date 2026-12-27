import { aTimeout, expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { focusAfterPointer, focusByKeyboard } from '../../../test/wtr-focus.js';
import { setReducedMotion } from '../../../test/wtr-media.js';
import '../lr-accordion.js';
import '../lr-accordion-item.js';
import '../lr-activity-feed.js';
import '../lr-color-picker.js';
import '../lr-combobox.js';
import '../lr-context-menu.js';
import '../lr-date-input.js';
import '../lr-details.js';
import '../lr-dock-panel.js';
import '../lr-dropdown.js';
import '../lr-help.js';
import '../lr-locale-picker.js';
import '../lr-menu-item.js';
import '../lr-option.js';
import '../lr-popover.js';
import '../lr-responsive-panel.js';
import '../lr-select.js';
import '../lr-task-list.js';
import '../lr-thinking-panel.js';
import '../lr-time-input.js';
import '../lr-tooltip.js';

type Subject = HTMLElement & Record<string, unknown> & { updateComplete: Promise<unknown> };
type Act = (el: Subject) => void;

const invoke = (method: string, ...args: unknown[]): Act => (el) => { void (el[method] as (...values: unknown[]) => unknown)(...args); };
const write = (property: string, value: boolean): Act => (el) => { el[property] = value; };
const press = (part: string): Act => (el) => { el.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!.click(); };
const remove: Act = (el) => { el.remove(); };
const reconnect: Act = (el) => { const home = el.parentElement!; el.remove(); home.append(el); };
const show = invoke('show');
const hide = invoke('hide');
const toggle = invoke('toggle');
const click: Act = (el) => { el.click(); };
const showAt = invoke('showAt', { x: 20, y: 20 });
const settle = async (el: Subject): Promise<void> => {
  await el.updateComplete;
  await aTimeout(20);
  await el.updateComplete;
};

const time = html`<lr-time-input label="Time"></lr-time-input>`;
const date = html`<lr-date-input label="Date"></lr-date-input>`;
const color = html`<lr-color-picker label="Color"></lr-color-picker>`;
const menu = html`<lr-context-menu><button>Area</button><lr-menu-item slot="menu">One</lr-menu-item></lr-context-menu>`;
const accordion = html`<lr-accordion><lr-accordion-item label="One">Text</lr-accordion-item></lr-accordion>`;
const dock = html`<lr-dock-panel collapsible>Text</lr-dock-panel>`;
const panel = html`<lr-responsive-panel mode="overlay" label="A">Text</lr-responsive-panel>`;
const details = html`<lr-details summary="More">Text</lr-details>`;
const thinking = html`<lr-thinking-panel>Text</lr-thinking-panel>`;
const tasks = html`<lr-task-list .items=${[{ id: 'a', label: 'A', status: 'pending' }]}></lr-task-list>`;
const feed = html`<lr-activity-feed .entries=${[{ id: 'a', type: 'log', label: 'A' }]}></lr-activity-feed>`;

/** Name, markup, what puts it in its first state, what starts the change, its event, the listener, the state after it. */
const cases: ReadonlyArray<readonly [string, TemplateResult, string, Act[], Act, string, Act[], string, boolean]> = [
  ['is removed', time, 'lr-time-input', [], show, 'lr-show', [remove], 'open', false],
  ['shows it again after a move', time, 'lr-time-input', [show], hide, 'lr-hide', [reconnect, show], 'open', true],
  ['writes open and then hides', date, 'lr-date-input', [], show, 'lr-show', [write('open', true), hide], 'open', false],
  ['writes open = false and then shows', date, 'lr-date-input', [show], hide, 'lr-hide', [write('open', false), show], 'open', true],
  ['shows it again after a move', date, 'lr-date-input', [show], hide, 'lr-hide', [reconnect, show], 'open', true],
  ['shows it again and removes it', color, 'lr-color-picker', [show], hide, 'lr-hide', [show, remove], 'open', false],
  ['shows it again and removes it', menu, 'lr-context-menu', [showAt], hide, 'lr-hide', [showAt, remove], 'open', false],
  ['moves it and shows it again', menu, 'lr-context-menu', [showAt], hide, 'lr-hide', [reconnect, showAt], 'open', true],
  ['collapses and toggles', accordion, 'lr-accordion-item', [], invoke('expand'), 'lr-expand', [invoke('collapse'), toggle], 'expanded', true],
  ['expands and toggles', accordion, 'lr-accordion-item', [invoke('expand')], invoke('collapse'), 'lr-collapse', [invoke('expand'), toggle], 'expanded', false],
  ['collapses it and clicks', accordion, 'lr-accordion-item', [], invoke('expand'), 'lr-expand', [invoke('collapse'), click], 'expanded', true],
  ['hides it and clicks', details, 'lr-details', [], show, 'lr-show', [hide, click], 'open', true],
  ['shows it and clicks', details, 'lr-details', [show], hide, 'lr-hide', [show, click], 'open', false],
  ['collapses it', dock, 'lr-dock-panel', [invoke('collapse')], invoke('expand'), 'lr-toggle-request', [invoke('collapse')], 'collapsed', true],
  ['collapses and expands it', dock, 'lr-dock-panel', [invoke('collapse')], invoke('expand'), 'lr-toggle-request', [invoke('collapse'), invoke('expand')], 'collapsed', false],
  ['writes and collapses it', dock, 'lr-dock-panel', [invoke('collapse')], invoke('expand'), 'lr-toggle-request', [write('collapsed', false), invoke('collapse')], 'collapsed', true],
  ['collapses it', dock, 'lr-dock-panel', [invoke('collapse')], invoke('expand'), 'lr-toggle', [invoke('collapse')], 'collapsed', true],
  ['shows it', panel, 'lr-responsive-panel', [show], invoke('close'), 'lr-close-request', [show], 'open', true],
  ['shows and closes it', panel, 'lr-responsive-panel', [show], invoke('close'), 'lr-close-request', [show, invoke('close')], 'open', false],
  ['shows and closes it', panel, 'lr-responsive-panel', [show], invoke('close'), 'lr-close', [show, invoke('close')], 'open', false],
  ['confirms the current state', thinking, 'lr-thinking-panel', [], press('header'), 'lr-toggle-request', [write('expanded', false)], 'expanded', false],
  ['confirms the current state', tasks, 'lr-task-list', [], press('header'), 'lr-toggle-request', [write('collapsed', false)], 'collapsed', false],
  ['confirms the current state', feed, 'lr-activity-feed', [], press('header'), 'lr-toggle-request', [write('expanded', false)], 'expanded', false],
];

describe('the last request of a listener decides', () => {
  before(() => setReducedMotion('reduce'));
  after(() => setReducedMotion('no-preference'));

  for (const [what, markup, name, prepare, start, type, answers, property, expected] of cases) {
    it(`${name}: a listener of ${type} ${what}`, async () => {
      const home = await fixture<HTMLElement>(html`<div>${markup}</div>`);
      const el = home.querySelector<Subject>(name)!;
      await settle(el);
      for (const act of prepare) { act(el); await settle(el); }
      let calls = 0;
      home.addEventListener(type, () => {
        calls += 1;
        for (const act of answers) act(el);
      }, { once: true });
      start(el);
      await settle(el);
      if (!el.isConnected) { home.append(el); await settle(el); }
      expect(calls).to.equal(1);
      expect(el[property]).to.equal(expected);
      if (name === 'lr-context-menu') expect(el.matches(':state(open)')).to.equal(expected);
      else expect(el.hasAttribute(property)).to.equal(expected);
    });
  }

  for (const delay of [0, 60]) for (const name of ['lr-tooltip', 'lr-popover']) for (const type of ['lr-show', 'lr-hide']) {
    it(`${name}: focus and a click on the trigger inside ${type} do not open it again after ${delay} ms`, async () => {
      const home = await fixture<HTMLElement>(name === 'lr-tooltip'
        ? html`<div><lr-tooltip trigger="hover focus click" show-delay=${delay} hide-delay="0" content="Text"><button>A</button></lr-tooltip></div>`
        : html`<div><lr-popover trigger="focus click" show-delay=${delay} hide-delay="0"><button slot="trigger">B</button>Text</lr-popover></div>`);
      const el = home.querySelector<Subject>(name)!;
      const trigger = el.querySelector('button')!;
      const closing = type === 'lr-hide';
      if (closing) {
        show(el);
        await settle(el);
        expect(el['open']).to.equal(true);
      }
      const seen: string[] = [];
      for (const each of ['lr-show', 'lr-hide']) el.addEventListener(each, () => seen.push(each));
      el.addEventListener(type, (event) => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
        trigger.focus();
        trigger.click();
        if (!closing) event.preventDefault();
      }, { once: true });
      if (closing) hide(el);
      else show(el);
      await aTimeout(delay + 60);
      expect(seen).to.deep.equal([type]);
      expect(el['open']).to.equal(false);
    });
  }

  const anchored: Readonly<Record<string, readonly [TemplateResult, Act]>> = {
    'lr-popover': [html`<lr-popover><button slot="trigger">A</button>Text</lr-popover>`, show],
    'lr-dropdown': [html`<lr-dropdown><button slot="trigger">A</button><lr-menu-item>One</lr-menu-item></lr-dropdown>`, show],
    'lr-tooltip': [html`<lr-tooltip trigger="manual" content="Text"><button>A</button></lr-tooltip>`, show],
    'lr-help': [html`<lr-help label="Help">Text</lr-help>`, show],
    'lr-context-menu': [menu, showAt],
    'lr-time-input': [time, show],
    'lr-date-input': [date, show],
    'lr-color-picker': [color, show],
  };
  for (const [name, [markup, open]] of Object.entries(anchored)) for (const type of ['lr-show', 'lr-hide'] as const) {
    it(`${name}: disabled inside ${type} ends closed, also when the event is cancelled`, async () => {
      const el = (await fixture<HTMLElement>(html`<div>${markup}</div>`)).querySelector<Subject>(name)!;
      await settle(el);
      if (type === 'lr-hide') {
        open(el);
        await settle(el);
        expect(el['open']).to.equal(true);
      }
      const seen: string[] = [];
      for (const each of ['lr-show', 'lr-after-show', 'lr-hide']) el.addEventListener(each, (event) => {
        if (event.target !== el) return;
        seen.push(each);
        if (each === type) el['disabled'] = true;
        if (each === 'lr-hide') event.preventDefault();
      });
      if (type === 'lr-show') open(el);
      else hide(el);
      await settle(el);
      expect(el['open']).to.equal(false);
      expect(el.hasAttribute('open')).to.equal(false);
      expect(seen).to.deep.equal([type]);
    });
  }

  for (const type of ['lr-show', 'lr-hide'] as const) {
    it(`lr-date-input: writing open towards the running change inside ${type} keeps the settled event`, async () => {
      const el = await fixture<Subject>(date);
      const opening = type === 'lr-show';
      if (!opening) {
        show(el);
        await settle(el);
      }
      const settled: string[] = [];
      el.addEventListener(opening ? 'lr-after-show' : 'lr-after-hide', (event) => settled.push(event.type));
      el.addEventListener(type, () => { el['open'] = opening; }, { once: true });
      (opening ? show : hide)(el);
      await waitUntil(() => settled.length === 1, 'the settled event follows');
      expect(el['open']).to.equal(opening);
    });
  }

  for (const [name, markup] of [['lr-time-input', time], ['lr-date-input', date]] as const) {
    it(`${name}: a listener of lr-show that moves it to another document ends the opening`, async () => {
      const home = await fixture<HTMLElement>(html`<div>${markup}<iframe></iframe></div>`);
      const el = home.querySelector<Subject>(name)!;
      await settle(el);
      const settled: string[] = [];
      el.addEventListener('lr-after-show', () => settled.push('lr-after-show'));
      el.addEventListener('lr-show', () => { home.querySelector('iframe')!.contentDocument!.body.append(el); }, { once: true });
      show(el);
      await settle(el);
      expect(el['open']).to.equal(false);
      expect(el.hasAttribute('open')).to.equal(false);
      expect(settled.length).to.equal(0);
    });
  }

  for (const name of ['lr-popover', 'lr-tooltip']) {
    const at = invoke('showAt', { x: 420, y: 320 });
    const popup = (el: Subject): DOMRect => el.shadowRoot!.querySelector('[part~="popup"]')!.getBoundingClientRect();
    it(`${name}: showAt() inside lr-show moves the opening there, unless it is refused`, async () => {
      const el = (await fixture<HTMLElement>(html`<div>${anchored[name]![0]}</div>`)).querySelector<Subject>(name)!;
      const after = async (run: Act): Promise<number> => {
        const shown = new Promise((resolve) => el.addEventListener('lr-after-show', resolve, { once: true }));
        run(el);
        await shown;
        const { left } = popup(el);
        hide(el);
        await settle(el);
        return Math.round(left);
      };
      const own = await after(show);
      el.addEventListener('lr-show', () => { at(el); }, { once: true });
      const moved = await after(show);
      expect(moved).to.be.greaterThan(own + 200);
    });

    it(`${name}: a refused showAt() inside lr-show leaves the trigger as the anchor`, async () => {
      const el = (await fixture<HTMLElement>(html`<div>${anchored[name]![0]}</div>`)).querySelector<Subject>(name)!;
      el.addEventListener('lr-show', (event) => {
        at(el);
        event.preventDefault();
      }, { once: true });
      show(el);
      expect(el['open']).to.equal(false);
      const shown = new Promise((resolve) => el.addEventListener('lr-after-show', resolve, { once: true }));
      show(el);
      await shown;
      expect(popup(el).left).to.be.lessThan(200);
    });

    it(`${name}: show({ returnFocusTo }) inside lr-show sets where focus returns`, async () => {
      const home = await fixture<HTMLElement>(html`<div>${anchored[name]![0]}<button id="custom">Custom</button></div>`);
      const el = home.querySelector<Subject>(name)!;
      const custom = home.querySelector<HTMLElement>('#custom')!;
      el.addEventListener('lr-show', () => { invoke('show', { returnFocusTo: custom })(el); }, { once: true });
      show(el);
      await settle(el);
      invoke('hide', { focusTrigger: true, restoreFocus: true })(el);
      await waitUntil(() => document.activeElement?.id === 'custom', 'focus returns to the given element');
    });
  }

  const besideFocus: Readonly<Record<string, TemplateResult>> = {
    'lr-popover': html`<lr-popover trigger="focus"><button slot="trigger">A</button>Text</lr-popover>`,
    'lr-help': html`<lr-help trigger="focus" label="Help">Text</lr-help>`,
    'lr-tooltip': html`<lr-tooltip content="Text"><button>A</button></lr-tooltip>`,
  };
  for (const [name, markup] of Object.entries(besideFocus)) for (const delay of [0, 60]) {
    it(`${name}: focus that leaves the trigger inside lr-show does not stop the opening, hide-delay ${delay}`, async () => {
      const home = await fixture<HTMLElement>(html`<div><button id="other">Other</button>${markup}</div>`);
      const el = home.querySelector<Subject>(name)!, other = home.querySelector<HTMLElement>('#other')!;
      el['hideDelay'] = delay;
      await settle(el);
      await focusAfterPointer(el.querySelector<HTMLElement>('button') ?? el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!);
      await settle(el);
      expect(el['open'], 'a pointer focus opens nothing').to.equal(false);
      const seen: string[] = [];
      for (const type of ['lr-show', 'lr-after-show', 'lr-hide']) el.addEventListener(type, () => seen.push(type));
      el.addEventListener('lr-show', () => { other.focus(); }, { once: true });
      show(el);
      await waitUntil(() => seen.includes('lr-after-show'), 'the opening completes');
      await aTimeout(delay + 60);
      expect([el['open'], ...seen]).to.deep.equal([true, 'lr-show', 'lr-after-show']);
      expect(document.activeElement === other, 'focus stays where the listener put it').to.equal(true);
    });
  }

  for (const [name, markup] of Object.entries(besideFocus)) for (const [showDelay, hideDelay] of [[0, 0], [40, 0], [0, 40]] as const) {
    it(`${name}: opened by keyboard focus that a listener of lr-show takes away, it closes again (${showDelay}, ${hideDelay})`, async () => {
      const home = await fixture<HTMLElement>(html`<div><button id="other">Other</button>${markup}</div>`);
      const el = home.querySelector<Subject>(name)!, other = home.querySelector<HTMLElement>('#other')!;
      Object.assign(el, { showDelay, hideDelay });
      await settle(el);
      const seen: string[] = [];
      for (const type of ['lr-show', 'lr-hide', 'lr-after-hide']) el.addEventListener(type, () => seen.push(type));
      el.addEventListener('lr-show', () => { other.focus(); }, { once: true });
      await focusByKeyboard(el.querySelector<HTMLElement>('button') ?? el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!);
      await waitUntil(() => seen.includes('lr-after-hide'), 'it closes');
      await aTimeout(80);
      expect([el['open'], ...seen]).to.deep.equal([false, 'lr-show', 'lr-hide', 'lr-after-hide']);
      expect(document.activeElement === other, 'focus stays where the listener put it').to.equal(true);
    });
  }

  const lists: Readonly<Record<string, TemplateResult>> = {
    'lr-select': html`<lr-select label="Pick"><lr-option value="a">Alpha</lr-option></lr-select>`,
    'lr-combobox': html`<lr-combobox label="Pick"><lr-option value="a">Alpha</lr-option></lr-combobox>`,
    'lr-locale-picker': html`<lr-locale-picker label="Language" without-flags .locales=${['en', 'de']}></lr-locale-picker>`,
  };
  for (const [name, markup] of Object.entries(lists)) {
    it(`${name}: focus that a listener of lr-show moves away does not stop the opening, a later blur closes`, async () => {
      const home = await fixture<HTMLElement>(html`<div><button id="other">Other</button>${markup}</div>`);
      const el = home.querySelector<Subject>(name)!, other = home.querySelector<HTMLElement>('#other')!;
      await settle(el);
      const seen: string[] = [];
      for (const type of ['lr-show', 'lr-after-show', 'lr-hide']) el.addEventListener(type, () => seen.push(type));
      el.addEventListener('lr-show', () => { other.focus(); }, { once: true });
      el.focus();
      show(el);
      await waitUntil(() => seen.includes('lr-after-show'), 'the opening completes');
      await settle(el);
      expect([el['open'], ...seen]).to.deep.equal([true, 'lr-show', 'lr-after-show']);
      expect(document.activeElement === other, 'focus stays where the listener put it').to.equal(true);
      el.focus();
      other.focus();
      await settle(el);
      expect([el['open'], ...seen]).to.deep.equal([false, 'lr-show', 'lr-after-show', 'lr-hide']);
    });
  }

  it('lr-help: hide() after show() before the first render opens nothing', async () => {
    const home = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-help') as unknown as Subject;
    const seen: string[] = [];
    for (const type of ['lr-show', 'lr-hide', 'lr-after-hide']) el.addEventListener(type, () => seen.push(type));
    home.append(el);
    show(el);
    hide(el);
    await settle(el);
    expect(el['open']).to.equal(false);
    expect(seen).to.deep.equal([]);
    hide(el);
    show(el);
    await waitUntil(() => el['open'] === true);
  });

  it('starts a new request after the listener returned', async () => {
    const el = await fixture<Subject>(time);
    el.addEventListener('lr-show', () => { hide(el); }, { once: true });
    show(el);
    expect(el['open']).to.equal(false);
    show(el);
    await waitUntil(() => el['open'] === true);
    fixtureCleanup();
  });
});
