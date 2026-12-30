import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-option.js';
import '../../lr-combobox.js';
import '../../lr-select.js';
import type { LyraOption } from './option.class.js';
import type { LyraCombobox } from './combobox.class.js';
import type { LyraSelect } from '../select/select.class.js';

const markup = (kind: string, count: number): string =>
  `<lr-${kind} label="Choice">${Array.from({ length: count }, (_, index) =>
    `<lr-option value="v${index}">Option ${index}</lr-option>`).join('')}</lr-${kind}>`;

async function settle(field: LyraSelect | LyraCombobox): Promise<void> {
  await Promise.all([...field.querySelectorAll<LyraOption>('lr-option')].map((option) => option.updateComplete));
  await new Promise((resolve) => setTimeout(resolve, 0));
  await field.updateComplete;
}

/** Mutation observers that mounting a field with `count` options creates. */
async function observersFor(kind: string, count: number): Promise<number> {
  const Native = window.MutationObserver;
  let created = 0;
  window.MutationObserver = class extends Native {
    constructor(callback: MutationCallback) {
      super(callback);
      created += 1;
    }
  };
  try {
    await settle(await fixture<LyraSelect | LyraCombobox>(markup(kind, count)));
    return created;
  } finally {
    window.MutationObserver = Native;
  }
}

const rows = (field: LyraSelect | LyraCombobox): string[] =>
  [...field.shadowRoot!.querySelectorAll('[part~="option"]')].map((row) => row.textContent!.trim());

for (const kind of ['select', 'combobox'] as const) {
  describe(`text-only options of lr-${kind}`, () => {
    it('share one mutation observer, whatever their number', async () => {
      await observersFor(kind, 2); // Loads what the first field of the page loads.
      expect(await observersFor(kind, 120)).to.equal(await observersFor(kind, 3));
    });

    it('render the same tree as an option outside a field, as the server does', async () => {
      const tree = (option: Element): string => option.shadowRoot!.innerHTML.replace(/<!--.*?-->/g, '');
      const alone = await fixture<LyraOption>(html`<lr-option value="v0">Option 0</lr-option>`);
      const field = await fixture<LyraSelect | LyraCombobox>(markup(kind, 1));
      await settle(field);
      await alone.updateComplete;
      expect(tree(field.querySelector('lr-option')!)).to.equal(tree(alone));
    });

    it('hold the check icon only while selected, and no whitespace', async () => {
      const field = await fixture<LyraSelect | LyraCombobox>(markup(kind, 2));
      await settle(field);
      const [first, second] = [...field.querySelectorAll<LyraOption>('lr-option')];
      const icons = (): boolean[] => [first!, second!].map((option) =>
        option.shadowRoot!.querySelector('[part~="checked-icon"] svg') !== null);
      expect(icons()).to.deep.equal([false, false]);
      expect(first!.shadowRoot!.textContent!.replace(/:host[^]*}/, '')).to.equal('');
      for (const [value, shown] of [['v1', [false, true]], ['v0', [true, false]], ['', [false, false]]] as const) {
        field.value = value;
        await settle(field);
        expect(icons(), `value "${value}"`).to.deep.equal(shown);
      }
      second!.remove();
      second!.selected = true;
      field.append(second!);
      await settle(field);
      expect(icons()[1], 'selected while it was out of the document').to.equal(second!.selected);
    });

    it('follow text, availability and removal through the shared observer', async () => {
      const field = await fixture<LyraSelect | LyraCombobox>(markup(kind, 3));
      await settle(field);
      field.open = true;
      await field.updateComplete;
      const [first, second, third] = [...field.querySelectorAll<LyraOption>('lr-option')];
      let changes = 0;
      second!.addEventListener('lr-option-change', () => { changes += 1; });
      first!.firstChild!.nodeValue = 'Renamed';
      expect(first!.label, 'a read in the same task is current').to.equal('Renamed');
      await waitUntil(() => rows(field)[0] === 'Renamed', 'the row follows the text');
      expect(changes, 'a sibling is not notified').to.equal(0);
      second!.textContent = 'Second';
      await waitUntil(() => rows(field)[1] === 'Second', 'the row follows replaced text');
      expect(changes).to.equal(1);
      third!.setAttribute('aria-hidden', 'true');
      const disabled = () => field.shadowRoot!.querySelectorAll('[part~="option"]')[2]?.getAttribute('aria-disabled');
      await waitUntil(() => disabled() === 'true', 'aria-hidden disables the row');
      first!.remove();
      await waitUntil(() => rows(field)[0] === 'Second', 'the row goes');
      second!.firstChild!.nodeValue = 'Still followed';
      await waitUntil(() => rows(field)[0] === 'Still followed', 'the others stay observed');
    });

    it('follow the elements they receive', async () => {
      const field = await fixture<LyraSelect | LyraCombobox>(markup(kind, 2));
      await settle(field);
      field.open = true;
      await field.updateComplete;
      const option = field.querySelector<LyraOption>('lr-option')!;
      option.replaceChildren(...['Shown', 'Hidden'].map((text) => {
        const span = document.createElement('span');
        span.textContent = text;
        if (text === 'Hidden') span.style.display = 'none';
        return span;
      }));
      expect(option.label, 'hidden text is no label, also in the same task').to.equal('Shown');
      await waitUntil(() => rows(field)[0] === 'Shown', 'the row');
      option.querySelector('span')!.textContent = 'Changed';
      await waitUntil(() => rows(field)[0] === 'Changed', 'nested text stays observed');
    });

    it('show an adornment that arrives together with a metadata write, also when they leave the field', async () => {
      const field = await fixture<LyraSelect | LyraCombobox>(markup(kind, 2));
      const box = await fixture<HTMLDivElement>(html`<div></div>`);
      await settle(field);
      for (const option of [...field.querySelectorAll<LyraOption>('lr-option')]) {
        const badge = document.createElement('span');
        badge.slot = 'start';
        badge.textContent = 'Badge';
        if (option.value === 'v1') box.append(option);
        option.append(badge);
        option.title = 'New title';
        const start = option.shadowRoot!.querySelector<HTMLElement>('[part~="start"]')!;
        await waitUntil(() => !start.hidden, `the adornment of ${option.value}`);
        expect(badge.assignedSlot).to.not.equal(null);
      }
    });

    it('render their anatomy outside the field and are followed in the next one', async () => {
      const field = await fixture<LyraSelect | LyraCombobox>(markup(kind, 2));
      const other = await fixture<LyraSelect | LyraCombobox>(markup(kind, 1));
      const box = await fixture<HTMLDivElement>(html`<div></div>`);
      await settle(field);
      await settle(other);
      const [moved, shown] = [...field.querySelectorAll<LyraOption>('lr-option')];
      other.append(moved!);
      box.append(shown!);
      await shown!.updateComplete;
      expect(shown!.shadowRoot!.querySelector('[part~="base"]')!.getBoundingClientRect().height).to.be.greaterThan(0);
      shown!.dispatchEvent(new PointerEvent('pointerenter'));
      expect(shown!.matches(':state(hover)')).to.equal(true);
      other.open = true;
      await settle(other);
      moved!.firstChild!.nodeValue = 'Moved';
      await waitUntil(() => rows(other)[1] === 'Moved', 'the new field follows it');
      shown!.firstChild!.nodeValue = 'Outside';
      expect(shown!.label).to.equal('Outside');
    });

    it('are observed in the realm of the document that adopts the field', async () => {
      const field = await fixture<LyraSelect | LyraCombobox>(markup(kind, 2));
      await settle(field);
      const frame = document.createElement('iframe');
      document.body.append(frame);
      try {
        frame.contentDocument!.body.append(field);
        const option = field.querySelector<LyraOption>('lr-option')!;
        let changes = 0;
        option.addEventListener('lr-option-change', () => { changes += 1; });
        option.firstChild!.nodeValue = 'Adopted';
        await waitUntil(() => changes > 0, 'the change is reported');
        expect(option.label).to.equal('Adopted');
      } finally {
        frame.remove();
      }
    });

    it('batches shared observer takeRecords during catalog scans while keeping synchronous reads current', async () => {
      const field = await fixture<LyraSelect | LyraCombobox>(markup(kind, 120));
      await settle(field);
      const nativeTake = MutationObserver.prototype.takeRecords;
      let takeRecordsCalls = 0;
      MutationObserver.prototype.takeRecords = function () {
        takeRecordsCalls += 1;
        return nativeTake.call(this);
      };
      try {
        field.open = true;
        await field.updateComplete;
        if (kind === 'combobox') {
          const input = field.shadowRoot!.querySelector('input')!;
          input.value = 'Option 5';
          input.dispatchEvent(new InputEvent('input', { data: '5', inputType: 'insertText', bubbles: true, composed: true }));
          await field.updateComplete;
        }
        expect(takeRecordsCalls, 'catalog scan flushes the shared observer once per batch, not once per option').to.be.lessThan(20);
      } finally {
        MutationObserver.prototype.takeRecords = nativeTake;
      }
      // Synchronous mutations outside a batch still surface immediately on label read.
      const first = field.querySelector<LyraOption>('lr-option')!;
      first.firstChild!.nodeValue = 'Freshly edited';
      expect(first.label).to.equal('Freshly edited');
    });
  });
}
