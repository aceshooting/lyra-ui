import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-condition-builder.js';
import '../../lr-filter-bar.js';
import '../../lr-document-library.js';
import '../../lr-graph-query-builder.js';
import '../../lr-style-panel.js';
import { BUILDER_CHILD_EVENTS, BUILDER_CHILD_FOCUS_EVENTS } from '../../../internal/child-event-containment.js';
import type { LyraConditionBuilder } from '../../lr-condition-builder.js';
import type { LyraFilterBar } from '../../lr-filter-bar.js';
import type { LyraDocumentLibrary } from '../../lr-document-library.js';
import type { LyraGraphQueryBuilder } from '../../lr-graph-query-builder.js';
import type { LyraStylePanel } from '../../lr-style-panel.js';

function recordEvents(host: EventTarget, names: readonly string[]): string[] {
  const seen: string[] = [];
  for (const name of names) {
    host.addEventListener(name, () => { seen.push(name); });
  }
  return seen;
}

describe('builder and composite child event containment', () => {
  it('includes combobox lr-select, lr-option-change, and lr-input-settled in BUILDER_CHILD_EVENTS and focus/blur in BUILDER_CHILD_FOCUS_EVENTS', () => {
    expect(BUILDER_CHILD_EVENTS).to.include.members(['lr-select', 'lr-option-change', 'lr-input-settled']);
    expect(BUILDER_CHILD_FOCUS_EVENTS).to.deep.equal(['focus', 'blur']);
  });

  it('contains focus, blur, lr-select, lr-option-change, and lr-input-settled inside lr-condition-builder', async () => {
    const el = await fixture<LyraConditionBuilder>(html`
      <lr-condition-builder
        .fields=${[{ name: 'status', label: 'Status', type: 'enum', options: [{ value: 'open', label: 'Open' }] }]}
        .value=${{
          combinator: 'and',
          conditions: [{ id: 'c1', field: 'status', operator: 'in', value: [] }],
        }}
      ></lr-condition-builder>
    `);
    await el.updateComplete;
    const leaked = recordEvents(el, ['focus', 'blur', 'lr-select', 'lr-option-change', 'lr-input-settled']);
    const control = el.shadowRoot!.querySelector<HTMLElement>('lr-combobox, lr-select, lr-input')!;
    for (const name of ['focus', 'blur', 'lr-select', 'lr-option-change', 'lr-input-settled']) {
      control.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
    }
    expect(leaked).to.deep.equal([]);
  });

  it('contains focus, blur, lr-select, lr-option-change, and lr-input-settled inside lr-filter-bar while native input and change leave it', async () => {
    const el = await fixture<LyraFilterBar>(html`
      <lr-filter-bar
        .filters=${[
          { filterId: 'query', type: 'text', label: 'Query' },
          { filterId: 'status', type: 'combobox', label: 'Status', options: [{ value: 'open', label: 'Open' }] },
        ]}
      ></lr-filter-bar>
    `);
    await el.updateComplete;
    const leaked = recordEvents(el, [
      'input', 'change', 'focus', 'blur', 'lr-select', 'lr-option-change', 'lr-input-settled',
    ]);
    const textInput = el.shadowRoot!.querySelector<HTMLElement>('lr-input[data-filter-id="query"]')!;
    const combo = el.shadowRoot!.querySelector<HTMLElement>('lr-combobox[data-filter-id="status"]')!;
    for (const name of ['input', 'change', 'focus', 'blur', 'lr-input-settled']) {
      textInput.dispatchEvent(new Event(name, { bubbles: true, composed: true }));
    }
    for (const name of ['lr-select', 'lr-option-change', 'focus', 'blur']) {
      combo.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
    }
    expect(leaked).to.deep.equal(['input', 'change']);
  });

  it('contains focus, blur, lr-select, lr-option-change, lr-invalid, and lr-input-settled inside lr-document-library', async () => {
    const el = await fixture<LyraDocumentLibrary>(html`
      <lr-document-library
        .documents=${[{ id: 'd1', name: 'Spec.md', tags: ['alpha'] }]}
      ></lr-document-library>
    `);
    await el.updateComplete;
    const leaked = recordEvents(el, [
      'focus', 'blur', 'lr-select', 'lr-option-change', 'lr-input-settled', 'lr-invalid', 'lr-clear',
    ]);
    const search = el.shadowRoot!.querySelector<HTMLElement>('[part="search"]')!;
    const tagFilter = el.shadowRoot!.querySelector<HTMLElement>('[part="tag-filter"]')!;
    for (const name of ['focus', 'blur', 'lr-invalid', 'lr-clear', 'lr-input-settled']) {
      search.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
    }
    for (const name of ['focus', 'blur', 'lr-select', 'lr-option-change', 'lr-input-settled']) {
      tagFilter.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
    }
    expect(leaked).to.deep.equal([]);
  });

  it('contains focus, blur, lr-select, lr-option-change, and lr-input-settled inside lr-graph-query-builder', async () => {
    const el = await fixture<LyraGraphQueryBuilder>(html`
      <lr-graph-query-builder
        .nodeTypes=${[{ id: 'service', label: 'Service' }]}
        .relationshipTypes=${[{ id: 'calls', label: 'Calls' }]}
      ></lr-graph-query-builder>
    `);
    await el.updateComplete;
    const leaked = recordEvents(el, ['focus', 'blur', 'lr-select', 'lr-option-change', 'lr-input-settled']);
    const control = el.shadowRoot!.querySelector<HTMLElement>('lr-select, lr-combobox, lr-input')!;
    for (const name of ['focus', 'blur', 'lr-select', 'lr-option-change', 'lr-input-settled']) {
      control.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
    }
    expect(leaked).to.deep.equal([]);
  });

  it('contains focus, blur, lr-select, lr-option-change, lr-input-settled, and lr-load-error inside lr-style-panel', async () => {
    const el = await fixture<LyraStylePanel>(html`<lr-style-panel></lr-style-panel>`);
    await el.updateComplete;
    const leaked = recordEvents(el, [
      'focus', 'blur', 'lr-select', 'lr-option-change', 'lr-input-settled', 'lr-load-error',
    ]);
    const target = el.shadowRoot!.firstElementChild as HTMLElement;
    for (const name of ['focus', 'blur', 'lr-select', 'lr-option-change', 'lr-input-settled', 'lr-load-error']) {
      target.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
    }
    expect(leaked).to.deep.equal([]);
  });
});
