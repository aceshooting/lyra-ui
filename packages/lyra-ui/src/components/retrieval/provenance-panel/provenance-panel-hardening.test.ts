import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-provenance-panel.js';
import type { LyraProvenancePanel } from '../../lr-provenance-panel.js';
import type { LyraProvenance } from './provenance-panel.class.js';

describe('lr-provenance-panel hardening', () => {
  it('never coerces a non-text entity label or type into chip text', async () => {
    const provenance = {
      entities: [
        { id: 'e1', label: { name: 'object' }, type: { kind: 'object' } },
        { id: 'e2' },
        { id: 'e3', label: 'Ada', type: 'person' },
      ],
    } as unknown as LyraProvenance;
    const el = await fixture<LyraProvenancePanel>(html`<lr-provenance-panel .provenance=${provenance}></lr-provenance-panel>`);
    const chips = [...el.shadowRoot!.querySelectorAll('lr-entity-chip')];
    expect(chips.map((chip) => [chip.getAttribute('text'), chip.getAttribute('type'), chip.getAttribute('type-label')])).to.deep.equal([
      ['', '', ''],
      ['', '', ''],
      ['Ada', 'person', 'person'],
    ]);
    expect(el.shadowRoot!.innerHTML).not.to.contain('[object Object]');
  });

  it('forwards strings overrides to every composed child', async () => {
    const provenance: LyraProvenance = {
      entities: [{ id: 'e1', label: '' }],
      relationships: [{ path: [{ kind: 'node', node: { id: 'n1', label: 'N' } }] }],
      chunks: [{ id: 'c1', text: 'Chunk', sourceId: 's1', title: 'T' }],
    } as unknown as LyraProvenance;
    const el = await fixture<LyraProvenancePanel>(html`<lr-provenance-panel .provenance=${provenance}></lr-provenance-panel>`);
    el.strings = { untitledEntity: 'Unbenannt' };
    await el.updateComplete;
    for (const name of ['lr-entity-chip', 'lr-path-strip', 'lr-chunk-inspector']) {
      const child = el.shadowRoot!.querySelector(name) as HTMLElement & { strings: Record<string, unknown> };
      expect(child.strings['untitledEntity'], name).to.equal('Unbenannt');
    }
    const chip = el.shadowRoot!.querySelector('lr-entity-chip') as HTMLElement & { updateComplete: Promise<boolean> };
    await chip.updateComplete;
    expect(chip.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Unbenannt');
  });
});
