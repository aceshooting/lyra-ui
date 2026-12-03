import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-file-input.js';
import type { LyraFileInput } from '../components/lr-file-input.js';
import { chooseFiles } from './index.js';

function file(name: string, type = 'text/csv', content = 'a,b') {
  return new File([content], name, { type });
}

it('uses the picker to classify types, sizes and counts before one committed event sequence', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-file-input name="uploads" accept=".csv" max-file-size="4" max-files="1" multiple without-announcements></lr-file-input></form>
  `);
  const control = form.querySelector('lr-file-input')!;
  const native = control.shadowRoot!.querySelector<HTMLInputElement>('input[type="file"]')!;
  const chosen = file('upload.csv');
  const log: string[] = [];
  for (const kind of ['input', 'lr-input', 'change', 'lr-change', 'lr-files']) {
    form.addEventListener(kind, event => {
      expect(event.target === control).to.equal(true);
      expect(control.files.map(item => item.name)).to.deep.equal(['upload.csv']);
      log.push(kind);
    });
  }
  let rejected: readonly string[] = [];
  control.addEventListener('lr-files', event => { rejected = event.detail.rejected.map(entry => entry.reason); });
  await chooseFiles(control, [file('photo.png', 'image/png'), file('large.csv', 'text/csv', '123456'), chosen, file('extra.csv')]);
  expect(rejected).to.deep.equal(['type', 'size', 'maxFiles']);
  expect(log).to.deep.equal(['input', 'lr-input', 'change', 'lr-change', 'lr-files']);
  expect(control.files[0] === chosen).to.equal(true);
  expect((new FormData(form).get('uploads') as File | null)?.name).to.equal(chosen.name);
  expect(Object.hasOwn(native, 'files')).to.equal(false);
  expect(native.files?.length).to.equal(0);
});

it('ignores canceled selections and reports rejected batches without fabricating a change', async () => {
  const control = await fixture<LyraFileInput>(html`
    <lr-file-input accept=".csv" without-announcements></lr-file-input>
  `);
  let changes = 0;
  let batches = 0;
  control.addEventListener('lr-change', () => { changes++; });
  let reasons: readonly string[] = [];
  control.addEventListener('lr-files', event => { batches++; reasons = event.detail.rejected.map(entry => entry.reason); });
  await chooseFiles(control, []);
  expect(batches).to.equal(0);
  await chooseFiles(control, [file('photo.png', 'image/png')]);
  expect(batches).to.equal(1);
  expect(reasons).to.deep.equal(['type']);
  await chooseFiles(control, [file('first.csv'), file('second.csv')]);
  expect(batches).to.equal(2);
  expect(reasons).to.deep.equal(['count', 'count']);
  expect(changes).to.equal(0);
  expect(control.files.length).to.equal(0);
});

it('honors retained files, then replaces them in single-selection mode', async () => {
  const control = await fixture<LyraFileInput>(html`
    <lr-file-input multiple max-files="2" without-announcements></lr-file-input>
  `);
  const first = file('existing.csv');
  const second = file('next.csv');
  const third = file('replacement.csv');
  control.files = [first];
  const selection = Object.freeze([second, third]);
  let rejected: readonly string[] = [];
  control.addEventListener('lr-files', event => { rejected = event.detail.rejected.map(entry => entry.reason); });
  await chooseFiles(control, selection);
  expect(rejected).to.deep.equal(['maxFiles']);
  expect(control.files.map(item => item.name)).to.deep.equal(['existing.csv', 'next.csv']);
  expect(selection.map(item => item.name)).to.deep.equal(['next.csv', 'replacement.csv']);
  control.multiple = false;
  await chooseFiles(control, [third]);
  expect(rejected).to.deep.equal([]);
  expect(control.files.length).to.equal(1);
  expect(control.files[0] === third).to.equal(true);
});

it('refuses disabled controls, disabled fieldsets and detached controls before dispatching a selection', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`
    <fieldset><lr-file-input disabled without-announcements></lr-file-input></fieldset>
  `);
  const control = fieldset.querySelector('lr-file-input')!;
  let batches = 0;
  control.addEventListener('lr-files', () => { batches++; });
  for (const disable of [
    () => {},
    () => { control.disabled = false; fieldset.disabled = true; },
    () => { fieldset.disabled = false; control.remove(); },
  ]) {
    disable();
    let rejected = false;
    await chooseFiles(control, [file('upload.csv')]).catch(error => {
      expect(String(error)).to.include('must be mounted and enabled');
      rejected = true;
    });
    expect(rejected).to.equal(true);
  }
  expect(batches).to.equal(0);
});

it('rejects a control that has never been mounted', async () => {
  const control = document.createElement('lr-file-input');
  const message = await chooseFiles(control, [file('upload.csv')]).then(
    () => '',
    error => String(error),
  );
  expect(message).to.include('must be mounted and enabled');
});
