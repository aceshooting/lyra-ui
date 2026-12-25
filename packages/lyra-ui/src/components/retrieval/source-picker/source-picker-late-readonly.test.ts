import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-source-picker.js';
import type { LyraSourcePicker } from '../../lr-source-picker.js';
import { checkboxControl, selectAllCheckbox, sources } from '../../../../test/source-picker-fixtures.js';

it('refuses select all when it turned read-only before the next render', async () => {
  const el = await fixture<LyraSourcePicker>(html`<lr-source-picker .sources=${sources}></lr-source-picker>`);
  let changes = 0;
  el.addEventListener('lr-selection-change', () => { changes += 1; });
  const box = selectAllCheckbox(el);
  el.readonly = true;
  checkboxControl(box).click();
  await el.updateComplete;
  await box.updateComplete;
  expect(el.selectedSourceIds).to.deep.equal([]);
  expect(changes).to.equal(0);
  expect(box.checked).to.equal(false);
});
