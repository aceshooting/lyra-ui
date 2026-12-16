import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-entity-card.js';
import { expectLimitNoteStyle } from '../../../../test/limit-note.js';
import type { LyraEntityCard, LyraEntity } from '../../lr-entity-card.js';

const valueOf = (field: Element): string | null => field.getAttribute('value');

describe('lr-entity-card hardening', () => {
  it('formats nested, null-prototype and non-text property values without throwing', async () => {
    const nullPrototype = Object.assign(Object.create(null) as Record<string, unknown>, { c: 2 });
    const entity = {
      id: 'e1',
      label: 'Ada',
      properties: { text: 'plain', count: 3, nested: { b: 1 }, bare: nullPrototype, flag: true },
    } as unknown as LyraEntity;
    const el = await fixture<LyraEntityCard>(html`<lr-entity-card .entity=${entity}></lr-entity-card>`);
    const rows = [...el.shadowRoot!.querySelectorAll('[part="property"]')];
    expect(rows.map(valueOf)).to.deep.equal(['plain', '3', '{b: 1}', '{c: 2}', 'true']);
    expect(el.shadowRoot!.innerHTML).not.to.contain('[object Object]');
  });

  it('caps property rows at 500 with a localized notice', async () => {
    const properties: Record<string, string> = {};
    for (let index = 0; index < 501; index++) properties[`k${index}`] = `v${index}`;
    const el = await fixture<LyraEntityCard>(html`<lr-entity-card .entity=${{ id: 'e1', label: 'Ada', properties }}></lr-entity-card>`);
    expect(el.shadowRoot!.querySelectorAll('[part="property"]').length).to.equal(500);
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Only the first 500 properties are shown.');
    expectLimitNoteStyle(el.shadowRoot!.querySelector('[part="limit"]')!);
    await expect(el).to.be.accessible();
  });

  it('forwards strings overrides to its composed children', async () => {
    const el = await fixture<LyraEntityCard>(html`<lr-entity-card .entity=${{ id: 'e1', label: 'Ada', type: 'person', properties: { a: 'b' } }}></lr-entity-card>`);
    el.strings = { noData: 'Keine Daten' };
    await el.updateComplete;
    for (const name of ['lr-result-field', 'lr-badge', 'lr-button']) {
      const child = el.shadowRoot!.querySelector(name) as HTMLElement & { strings: Record<string, unknown> };
      expect(child.strings['noData'], name).to.equal('Keine Daten');
    }
  });
});
