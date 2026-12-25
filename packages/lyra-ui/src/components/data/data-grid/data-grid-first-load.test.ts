import { expect, fixture, html } from '@open-wc/testing';
import { fetchedModule } from '../../../../test/resource-entries.js';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from './data-grid.class.js';

it('a plain grid requests neither the accessible-text walk, the list navigation nor any opt-in part', async () => {
  const grid = await fixture<LyraDataGrid>(html`<lr-data-grid label="People"
    .columns=${[{ key: 'name', label: 'Name', sortable: true }]} .data=${[{ name: 'Ada' }, { name: 'Lin' }]}></lr-data-grid>`);
  await grid.updateComplete;
  const control = '/data-grid.class.ts';
  for (const module of [
    '/internal/accessibility-visibility.ts', '/internal/list-navigation.ts', '/data-grid-editing.ts', '/data-grid-export.ts',
    '/data-grid-selection.ts', '/data-grid-grouping.ts', '/data-grid-column-gestures.ts', '/data-grid-header-panels.ts',
  ]) expect(fetchedModule(module, { control }), module).to.equal(false);
});
