import { expect, waitUntil } from '@open-wc/testing';
import { confirm } from './confirm.js';
import { prompt } from './prompt.js';

it('loads the dialog, button and input elements only when a helper is first called', async () => {
  expect(['lr-dialog', 'lr-button', 'lr-input'].map((name) => customElements.get(name) === undefined)).to.deep.equal([true, true, true]);
  // Importing the helpers fetched none of the element modules; the first call does.
  const loaded = (name: string): boolean => performance.getEntriesByType('resource').some((entry) => entry.name.includes(name));
  expect(['/dialog/dialog.class', '/button/button.class', '/input/input.class'].map(loaded)).to.deep.equal([false, false, false]);
  const result = confirm({ title: 'Proceed?' });
  await waitUntil(() => document.querySelector('lr-dialog') !== null, 'the confirmation mounts');
  expect(customElements.get('lr-input') === undefined, 'confirm() never needs the input').to.equal(true);
  expect(['/dialog/dialog.class', '/button/button.class'].map(loaded)).to.deep.equal([true, true]);
  const dialog = document.querySelector<HTMLElement & { close(reason: string): Promise<void> }>('lr-dialog')!;
  await dialog.close('cancel');
  expect(await result).to.equal(false);
  const asked = prompt({ title: 'Rename', label: 'Name' });
  await waitUntil(() => customElements.get('lr-input') !== undefined, 'prompt() loads the input');
  await waitUntil(() => document.querySelectorAll('lr-dialog').length > 0 && document.querySelector('lr-input') !== null);
  await document.querySelector<HTMLElement & { close(reason: string): Promise<void> }>('lr-dialog:has(lr-input)')!.close('cancel');
  expect(await asked).to.equal(null);
});
