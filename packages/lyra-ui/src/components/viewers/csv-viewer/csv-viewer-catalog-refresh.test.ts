import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-csv-viewer.js';
import type { LyraCsvViewer } from '../../lr-csv-viewer.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';

it('names highlighted cells anew when the catalog of the same locale is replaced', async () => {
  const register = (word: string) =>
    registerLyraLocale('x-csvh', { ...LYRA_DEFAULT_STRINGS, highlightWithLabel: `${word} {label}` });
  register('First');
  const el = await fixture<LyraCsvViewer>(html`<lr-csv-viewer locale="x-csvh" .rows=${[['Name'], ['Ada']]}
    .highlights=${[{ id: 'head', anchor: { kind: 'cell-range', range: 'A1' } }]}></lr-csv-viewer>`);
  const action = () => el.shadowRoot!.querySelector('[part="header-row"] button');
  await waitUntil(() => action()?.getAttribute('aria-label') === 'First Name');
  const button = action();
  register('Second');
  el.requestUpdate();
  await el.updateComplete;
  expect(action()?.getAttribute('aria-label')).to.equal('Second Name');
  expect(action() === button, 'the cell stays mounted').to.equal(true);
});
