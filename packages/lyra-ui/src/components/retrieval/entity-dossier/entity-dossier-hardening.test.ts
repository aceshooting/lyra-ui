import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-entity-dossier.js';
import type { LyraEntityDossier } from '../../lr-entity-dossier.js';
import type { LyraEntityDossierConfidence } from './entity-dossier.class.js';

describe('lr-entity-dossier hardening', () => {
  it('forwards only text confidence fields to the stat', async () => {
    const confidence = {
      label: Object.create(null),
      value: { score: 1 },
      unit: 7,
      caption: 'Calibrated',
      variant: { tone: 'x' },
      rows: { length: 1 },
    } as unknown as LyraEntityDossierConfidence;
    const el = await fixture<LyraEntityDossier>(html`<lr-entity-dossier .entity=${{ id: 'e1', label: 'Ada' }} .confidence=${confidence}></lr-entity-dossier>`);
    const stat = el.shadowRoot!.querySelector('[part="confidence"]') as HTMLElement & {
      label: unknown; value: unknown; unit: unknown; caption: unknown; variant: unknown; rows: unknown; updateComplete: Promise<boolean>;
    };
    await stat.updateComplete;
    expect([stat.label, stat.value, stat.unit, stat.caption, stat.variant, (stat.rows as unknown[]).length])
      .to.deep.equal(['', '', '', 'Calibrated', 'neutral', 0]);
  });

  it('forwards strings overrides to its composed children', async () => {
    const el = await fixture<LyraEntityDossier>(html`<lr-entity-dossier .entity=${{ id: 'e1', label: 'Ada' }}></lr-entity-dossier>`);
    el.strings = { noData: 'Keine Daten' };
    await el.updateComplete;
    for (const name of ['lr-entity-card', 'lr-tab-group', 'lr-neighbor-list']) {
      const child = el.shadowRoot!.querySelector(name) as HTMLElement & { strings: Record<string, unknown> };
      expect(child.strings['noData'], name).to.equal('Keine Daten');
    }
  });
});

it('passes supporting rows to the confidence and ignores a tab it does not have', async () => {
  const el = await fixture<LyraEntityDossier>(html`<lr-entity-dossier .entity=${{ id: 'e1', label: 'Ada' }}
    .confidence=${{ label: 'Confidence', value: '80', rows: [{ label: 'Sources', value: '4' }] } as unknown as LyraEntityDossierConfidence}></lr-entity-dossier>`);
  const stat = el.shadowRoot!.querySelector('[part="confidence"]') as HTMLElement & { rows: readonly unknown[] };
  expect(stat.rows.length).to.equal(1);
  const shown: unknown[] = [];
  el.addEventListener('lr-tab-show', (event) => { shown.push(event.detail); });
  const tabs = el.shadowRoot!.querySelector('lr-tab-group')!;
  const before = tabs.active;
  tabs.dispatchEvent(new CustomEvent('lr-tab-show', { bubbles: true, composed: true, detail: { name: 'secrets' } }));
  await el.updateComplete;
  expect([shown.length, tabs.active]).to.deep.equal([0, before]);
});
