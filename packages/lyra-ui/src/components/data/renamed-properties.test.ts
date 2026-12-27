import { expect, fixture } from '@open-wc/testing';
import type { LyraElement } from '../../internal/lyra-element.js';
import { captureDeprecationWarnings } from '../../../test/expected-deprecations.js';
import '../lr-bar-list.js';
import '../lr-calendar.js';
import '../lr-data-grid.js';
import '../lr-document-library.js';
import '../lr-env-list.js';
import '../lr-flame-graph.js';
import '../lr-log-viewer.js';
import '../lr-table.js';
import '../lr-waterfall-chart.js';

interface Renamed {
  readonly tag: string;
  readonly old: string;
  readonly oldAttribute: string;
  readonly current: string;
  readonly attribute: string;
  /** The current default, then a value that differs from it. */
  readonly values: readonly [unknown, unknown];
  /** The same two states in the old property. */
  readonly oldValues: readonly [unknown, unknown];
  /** Attribute text that turns the second state on, new and old. */
  readonly text: readonly [string, string];
}

const same = { values: [false, true], oldValues: [false, true], text: ['', ''] } as const;
const inverted = { values: [false, true], oldValues: [true, false], text: ['', 'false'] } as const;

const searchText = { values: ['', 'abc'], oldValues: ['', 'abc'], text: ['abc', 'abc'] } as const;

const renamed: readonly Renamed[] = [
  {
    tag: 'lr-bar-list', old: 'selected', oldAttribute: 'selected', current: 'selectedKey', attribute: 'selected-key',
    values: ['', 'a'], oldValues: ['', 'a'], text: ['a', 'a'],
  },
  { tag: 'lr-calendar', old: 'showWeekNumbers', oldAttribute: 'show-week-numbers', current: 'withWeekNumbers', attribute: 'with-week-numbers', ...same },
  { tag: 'lr-document-library', old: 'searchTerm', oldAttribute: 'search-term', current: 'query', attribute: 'query', ...searchText },
  { tag: 'lr-env-list', old: 'withoutCopyButton', oldAttribute: 'without-copy-button', current: 'withoutCopy', attribute: 'without-copy', ...same },
  { tag: 'lr-flame-graph', old: 'showTable', oldAttribute: 'show-table', current: 'withDataTable', attribute: 'with-data-table', ...same },
  { tag: 'lr-flame-graph', old: 'search', oldAttribute: 'search', current: 'query', attribute: 'query', ...searchText },
  { tag: 'lr-log-viewer', old: 'search', oldAttribute: 'search', current: 'query', attribute: 'query', ...searchText },
  { tag: 'lr-log-viewer', old: 'showSources', oldAttribute: 'show-sources', current: 'withoutSources', attribute: 'without-sources', ...inverted },
  { tag: 'lr-log-viewer', old: 'showTimestamps', oldAttribute: 'show-timestamps', current: 'withoutTimestamps', attribute: 'without-timestamps', ...inverted },
  { tag: 'lr-table', old: 'groupHeaders', oldAttribute: 'group-headers', current: 'withoutGroupHeaders', attribute: 'without-group-headers', ...inverted },
  { tag: 'lr-waterfall-chart', old: 'showConnectors', oldAttribute: 'show-connectors', current: 'withoutConnectors', attribute: 'without-connectors', ...inverted },
  { tag: 'lr-waterfall-chart', old: 'showTable', oldAttribute: 'show-table', current: 'withDataTable', attribute: 'with-data-table', ...same },
  { tag: 'lr-waterfall-chart', old: 'showValues', oldAttribute: 'show-values', current: 'withoutValues', attribute: 'without-values', ...inverted },
];

const read = (el: LyraElement, name: string): unknown => Reflect.get(el, name);

for (const { tag, old, oldAttribute, current, attribute, values, oldValues, text } of renamed) {
  describe(`${tag} ${current}`, () => {
    const usage = [{ tag, kind: 'property', name: old }] as const;
    const mount = (attributes = '') => fixture<LyraElement>(`<${tag} aria-label="Renamed" ${attributes}></${tag}>`);

    it('keeps the default while neither name is set', async () => {
      const warnings = await captureDeprecationWarnings(usage, async () => {
        const el = await mount();
        expect(read(el, current)).to.equal(values[0]);
        expect(read(el, old)).to.equal(oldValues[0]);
        expect(el.hasAttribute(oldAttribute), `default mount never stamps deprecated ${oldAttribute}`).to.equal(false);
      });
      expect(warnings.length).to.equal(0);
    });

    it('takes the current property and attribute without a warning', async () => {
      const warnings = await captureDeprecationWarnings(usage, async () => {
        const el = await mount(`${attribute}="${text[0]}"`);
        expect(read(el, current)).to.equal(values[1]);
        expect(read(el, old)).to.equal(oldValues[1]);
        expect(el.hasAttribute(oldAttribute), `canonical ${attribute} never stamps deprecated ${oldAttribute}`).to.equal(false);
        Reflect.set(el, current, values[0]);
        await el.updateComplete;
        expect(read(el, old)).to.equal(oldValues[0]);
        expect(el.hasAttribute(oldAttribute)).to.equal(false);
        Reflect.set(el, current, values[1]);
        await el.updateComplete;
        expect(el.hasAttribute(oldAttribute), `canonical ${current} write never stamps deprecated ${oldAttribute}`).to.equal(false);
      });
      expect(warnings.length).to.equal(0);
    });

    it(`keeps ${attribute} when the absent ${oldAttribute} attribute is removed`, async () => {
      const el = await mount(`${attribute}="${text[0]}"`);
      el.removeAttribute(oldAttribute);
      await el.updateComplete;
      expect(read(el, current)).to.equal(values[1]);
    });

    it(`still takes the ${oldAttribute} attribute, with a warning`, async () => {
      const warnings = await captureDeprecationWarnings(usage, async () => {
        const el = await mount(`${oldAttribute}="${text[1]}"`);
        expect(read(el, current)).to.equal(values[1]);
        el.removeAttribute(oldAttribute);
        await el.updateComplete;
        expect(read(el, current)).to.equal(values[0]);
      });
      expect(warnings.length).to.equal(1);
      expect(warnings[0]!.message).to.contain(attribute);
    });

    it(`still takes the ${old} property, with a warning, and the later write wins`, async () => {
      const warnings = await captureDeprecationWarnings(usage, async () => {
        const el = await mount();
        Reflect.set(el, old, oldValues[1]);
        await el.updateComplete;
        expect(read(el, current)).to.equal(values[1]);
        Reflect.set(el, current, values[0]);
        await el.updateComplete;
        expect(read(el, old)).to.equal(oldValues[0]);
        Reflect.set(el, current, values[1]);
        Reflect.set(el, old, oldValues[0]);
        await el.updateComplete;
        expect(read(el, current)).to.equal(values[0]);
      });
      expect(warnings.length).to.equal(1);
    });
  });
}

for (const [tag, control, attributes] of [
  ['lr-table', '[part="filter"]', 'filterable'],
  ['lr-data-grid', 'input[type="search"]', 'with-search'],
] as const) {
  describe(`${tag} autocorrect`, () => {
    type Host = LyraElement & { autoCorrect: string };
    const usage = [{ tag, kind: 'property', name: 'autoCorrect' }] as const;
    const mount = async (extra = '') => {
      const el = await fixture<Host>(`<${tag} aria-label="Rows" ${attributes} ${extra}></${tag}>`);
      Reflect.set(el, 'columns', [tag === 'lr-table' ? { key: 'name', label: 'Name', cell: (row: { name: string }) => row.name } : { field: 'name', label: 'Name' }]);
      Reflect.set(el, tag === 'lr-table' ? 'rows' : 'data', [{ id: 'a', name: 'Ada' }]);
      await el.updateComplete;
      return el;
    };
    const hint = (el: Host) => el.shadowRoot!.querySelector(control)!.getAttribute('autocorrect');

    it('leaves the field alone while unset and reads as true', async () => {
      const el = await mount();
      expect(hint(el)).to.equal(null);
      expect(el.autocorrect).to.equal(true);
      expect(el.autoCorrect).to.equal('');
    });

    it('is a boolean property with an on or off attribute, and null unsets it', async () => {
      const warnings = await captureDeprecationWarnings(usage, async () => {
        const el = await mount('autocorrect="off"');
        expect(el.autocorrect).to.equal(false);
        expect(hint(el)).to.equal('off');
        el.autocorrect = true;
        await el.updateComplete;
        expect(hint(el)).to.equal('on');
        Reflect.set(el, 'autocorrect', null);
        await el.updateComplete;
        expect(hint(el)).to.equal(null);
        el.autocorrect = false;
        await el.updateComplete;
        expect(hint(el)).to.equal('off');
      });
      expect(warnings.length).to.equal(0);
    });

    it('still takes the autoCorrect string, with a warning, and the later write wins', async () => {
      const warnings = await captureDeprecationWarnings(usage, async () => {
        const el = await mount();
        el.autoCorrect = 'off';
        await el.updateComplete;
        expect(el.autocorrect).to.equal(false);
        expect(hint(el)).to.equal('off');
        el.autocorrect = true;
        expect(el.autoCorrect).to.equal('on');
        el.autoCorrect = '';
        await el.updateComplete;
        expect(hint(el)).to.equal(null);
      });
      expect(warnings.length).to.equal(1);
    });
  });
}
