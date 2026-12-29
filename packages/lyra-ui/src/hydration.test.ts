// The hydration entry has to be evaluated before anything loads Lit, so it stays the first import.
import './hydration.js';
import { expect } from '@open-wc/testing';
import { captureKeyedWarnings } from '../test/expected-dev-warnings.js';
import type { LyraElement } from './internal/lyra-element.js';
import './components/lr-accordion-item.js';
import './components/lr-calendar.js';
import './components/lr-checkbox.js';
import './components/lr-conversation-item.js';
import './components/lr-data-grid.js';
import './components/lr-date-picker.js';
import './components/lr-input.js';
import './components/lr-model-select.js';
import './components/lr-option.js';
import './components/lr-radio.js';
import './components/lr-tab.js';
import './components/lr-table.js';
import './components/lr-textarea.js';
import './components/lr-timeline-item.js';

/** A served shadow root whose template digest is not the one of the browser's template. */
const declarative = (shadow: string): string =>
  `<template shadowrootmode="open"><!--lit-part AEmR7W+R0Ak=-->${shadow}<!--/lit-part--></template>`;

// Markup that another version of the library rendered: Lit cannot adopt it. The component reads the
// state that the server showed, and then has to end up as if no server had rendered it.
const served: [name: string, element: string, attributes: string, shadow: string, light?: string][] = [
  ['an open accordion item', 'lr-accordion-item', 'label="Terms" expanded',
    '<div part="accordion-item" data-appearance="other" data-icon-placement="start"><h2 part="heading"><button part="button" tabindex="-1">Old</button></h2></div>'],
  ['an accordion item without a heading level', 'lr-accordion-item', 'label="Terms"',
    '<div part="accordion-item"><div part="heading"><button part="button" tabindex="0">Old</button></div></div>'],
  ['an accordion item without a tab stop', 'lr-accordion-item', 'label="Terms" heading-level="3"',
    '<div part="accordion-item" data-appearance="outlined" data-icon-placement="end"><h3 part="heading"><button part="button" tabindex="-1">Old</button></h3></div>'],
  ['a tab as a link', 'lr-tab', 'href="/start"', '<a part="base tab" href="/start"><slot></slot></a>', 'Start'],
  ['the current, disabled tab as a link', 'lr-tab', 'href="/start" active disabled aria-label="Home"', '<a part="base tab"><slot></slot></a>', 'Start'],
  ['a checked radio', 'lr-radio', 'value="a" checked', '<span role="radio" aria-checked="false" aria-disabled="true"></span>', 'A'],
  ['a radio button', 'lr-radio', 'value="a" appearance="button"', '<span role="radio" aria-checked="true" aria-disabled="false"></span>', 'A'],
  ['a checkbox that was disabled', 'lr-checkbox', '', '<span role="checkbox" aria-disabled="true"></span>', 'Agree'],
  ['a numbered timeline item', 'lr-timeline-item', 'aria-label="Built"', '<div part="marker" data-ordered><span part="marker-number">3</span></div>'],
  ['a conversation item', 'lr-conversation-item', 'label="Chat"', '<time part="timestamp">yesterday</time>'],
  ['a list option', 'lr-option', 'value="a"', '<slot name="start"></slot><slot></slot>', 'Apple'],
  ['a textarea with limits', 'lr-textarea', 'label="Note" minlength="2" maxlength="9"', '<textarea part="textarea" minlength="1"></textarea>'],
  ['a masked input', 'lr-input', 'label="Phone" mask="(###) ###" value="123456"', '<input part="input" value="123456">'],
  ['an input with a keypad', 'lr-input', 'label="Code" keypad value="12"', '<input part="input" value="12">'],
  ['a calendar of another month', 'lr-calendar', 'aria-label="Plan"', '<section data-clock-month="2001-02-01" data-clock-day="2001-02-03"></section>'],
  ['a date picker of another day', 'lr-date-picker', 'aria-label="Day"', '<table data-server-today="2001-02-03"></table>'],
  ['a table', 'lr-table', 'aria-label="Rows"', '<table part="table"></table>'],
  ['a data grid', 'lr-data-grid', 'label="Rows"', '<div part="grid"></div>'],
];

const ID_ATTRIBUTES = new Set(['id', 'for', 'list', 'form', 'popovertarget', 'aria-activedescendant', 'aria-controls',
  'aria-describedby', 'aria-details', 'aria-errormessage', 'aria-flowto', 'aria-labelledby', 'aria-owns']);
const LIVE_STATE = ['value', 'checked', 'indeterminate', 'disabled', 'selected', 'selectedIndex'];

/** What the element renders and the live state of its controls, without Lit's markers. A generated id
 *  and the references to it read as the place at which that id first appears. */
function rendered(root: Element): string {
  const ids = new Map<string, string>();
  const token = (id: string): string => {
    if (!/\d/.test(id)) return id;
    if (!ids.has(id)) ids.set(id, `generated-${ids.size}`);
    return ids.get(id)!;
  };
  const show = (element: Element): string => {
    const attributes = element.getAttributeNames().sort().map((name) => {
      const value = element.getAttribute(name)!;
      return ` ${name}="${ID_ATTRIBUTES.has(name) ? value.split(/\s+/).map(token).join(' ') : value}"`;
    }).join('');
    const live = LIVE_STATE.map((name) => [name, Reflect.get(element, name) as unknown] as const)
      .filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value))
      .map(([name, value]) => ` .${name}=${JSON.stringify(value)}`).join('');
    const inner = (node: ParentNode): string => [...node.childNodes].map((child) =>
      child instanceof Element ? show(child) : child.nodeType === Node.TEXT_NODE ? child.textContent!.trim() : '').join('');
    const shadow = element.shadowRoot ? `#(${inner(element.shadowRoot)})` : '';
    return `<${element.localName}${attributes}${live}>${shadow}${inner(element)}</>`;
  };
  return show(root);
}

const mismatches = { captures: (key: string) => key.startsWith('lyra-hydration:mismatch:') };

async function settled(host: LyraElement): Promise<void> {
  for (let round = 0; round < 3; round++) {
    await host.updateComplete;
    await new Promise((resolve) => setTimeout(resolve));
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  await host.updateComplete;
}

describe('a server-rendered page of another library version', () => {
  let container: HTMLElement & { setHTMLUnsafe(markup: string): void };
  beforeEach(() => { container = document.body.appendChild(document.createElement('div')) as typeof container; });
  afterEach(() => container.remove());

  for (const [name, element, attributes, shadow, light = ''] of served) {
    it(`shows ${name} as a page without a server does`, async () => {
      const markup = (root: string) => `<${element} ${attributes}>${root}${light}</${element}>`;
      container.setHTMLUnsafe(markup(''));
      const client = container.firstElementChild as LyraElement;
      await settled(client);
      const expected = rendered(client);

      let host!: LyraElement;
      const warnings = await captureKeyedWarnings(mismatches, async () => {
        container.setHTMLUnsafe(markup(declarative(shadow)));
        host = container.firstElementChild as LyraElement;
        await settled(host);
      });
      expect(warnings.map(({ key }) => key)).to.deep.equal([`lyra-hydration:mismatch:${element}`]);
      expect(rendered(host)).to.equal(expected);
    });
  }

  it('disables the picker controls of a disabled fieldset on the first render', async () => {
    const warnings = await captureKeyedWarnings(mismatches, async () => {
      container.setHTMLUnsafe(`<fieldset disabled><lr-model-select label="Model">${declarative('<button>Old</button>')}</lr-model-select></fieldset>`);
      const picker = container.querySelector('lr-model-select') as LyraElement;
      while (!picker.hasUpdated) await picker.updateComplete;
      const controls = [...picker.shadowRoot!.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button')];
      expect(controls.length).to.be.greaterThan(0);
      expect(controls.every((control) => control.disabled)).to.equal(true);
    });
    expect(warnings).to.have.lengthOf(1);
  });
});
