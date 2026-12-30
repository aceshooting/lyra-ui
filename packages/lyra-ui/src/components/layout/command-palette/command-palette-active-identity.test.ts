import { expect, fixture, html } from '@open-wc/testing';
import type { LyraCommandPalette } from '../../lr-command-palette.js';
import '../../lr-command-palette.js';

it('reuses unfiltered command rows and tracks the selected id across fresh projections', async () => {
  const commands = [{ commandId: 'save', label: 'Save' }, { commandId: 'print', label: 'Print' }];
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open .commands=${commands}></lr-command-palette>`);
  const model = el as unknown as { filtered: readonly unknown[]; effectiveCommands: readonly unknown[] };
  const selected = () => el.shadowRoot!.querySelector('[aria-selected="true"] [part="label"]')?.textContent;
  expect(selected()).to.equal('Save');
  expect(model.filtered === model.effectiveCommands).to.equal(true);

  el.commands = [commands[1]!, { commandId: 'save', label: 'Save as' }];
  await el.updateComplete;
  expect(selected()).to.equal('Save as');
  el.commands = [commands[1]!, { commandId: 'save', label: 'Save as', disabled: true }];
  await el.updateComplete;
  expect(selected()).to.equal('Print');

  el.query = 'save';
  await el.updateComplete;
  expect(selected()).to.equal(undefined);
  el.manualFilter = true;
  await el.updateComplete;
  expect(model.filtered === model.effectiveCommands).to.equal(true);
  expect(selected()).to.equal('Print');
});
