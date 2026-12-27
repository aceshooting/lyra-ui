import { expect } from '@open-wc/testing';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import type { LyraRadio } from './radio.class.js';
import type { LyraRadioGroup } from './radio-group.class.js';

// A group that finds no defined radio in its first update schedules a second one.
before(() => expectDevWarning('change-in-update'));

// Its own file: the markup and the group must exist before `lr-radio` is defined.
it('lr-radio-group: a selection the group holds outlasts the checked attribute of radios defined later', async () => {
  expect(customElements.get('lr-radio')).to.equal(undefined);
  const box = document.createElement('div');
  const other = '<lr-radio checked value="other">Other</lr-radio>';
  const group = (id: string, attributes: string, radios: string): string =>
    `<form id="${id}"><lr-radio-group label="Plan" name="f" ${attributes}>${radios}</lr-radio-group></form>`;
  box.innerHTML =
    group('empty', 'value=""', `<lr-radio value="">Empty</lr-radio>${other}`) +
    group('empty-last', 'value=""', `${other}<lr-radio value="">Empty</lr-radio>`) +
    group('attribute', 'value="gold"', `<lr-radio value="gold">Gold</lr-radio>${other}`) +
    group('unknown', 'value="none"', other) +
    group('property', '', `<lr-radio value="gold">Gold</lr-radio>${other}`) +
    group('cleared', '', other) +
    group('absent', '', `<lr-radio checked value="first">First</lr-radio>${other}`) +
    group('written', 'value="gold"', `<lr-radio value="gold">Gold</lr-radio>${other}`) +
    group('inserted', 'value="gold"', '<lr-radio value="gold">Gold</lr-radio>');
  document.body.append(box);
  const submitted = (id: string): FormDataEntryValue[] => new FormData(box.querySelector<HTMLFormElement>(`#${id}`)!).getAll('f');
  const field = (id: string): LyraRadioGroup => box.querySelector<LyraRadioGroup>(`#${id} > *`)!;
  try {
    await import('../../lr-radio-group.js');
    field('property').value = 'gold';
    (field('cleared') as { value: string | null }).value = null;
    await Promise.all([...box.querySelectorAll<LyraRadioGroup>('lr-radio-group')].map((element) => element.updateComplete));
    await import('../../lr-radio.js');
    // A write by script is a new selection, also before the radio has rendered.
    const written = field('written').querySelector<LyraRadio>('[value="other"]')!;
    written.checked = true;
    const inserted = document.createElement('lr-radio') as LyraRadio;
    inserted.value = 'late';
    inserted.setAttribute('checked', '');
    field('inserted').append(inserted);
    await Promise.all([...box.querySelectorAll<LyraRadio>('lr-radio')].map((element) => element.updateComplete));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const ids = [...box.children].map((form) => form.id);
    expect(Object.fromEntries(ids.map((id) => [id, submitted(id)]))).to.deep.equal({
      empty: [''], 'empty-last': [''], attribute: ['gold'], unknown: [], property: ['gold'], cleared: [],
      absent: ['other'], written: ['other'], inserted: ['late'],
    });
  } finally {
    box.remove();
  }
});
