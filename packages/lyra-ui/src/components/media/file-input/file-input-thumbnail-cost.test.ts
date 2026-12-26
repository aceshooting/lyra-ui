import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-file-input.js';
import type { LyraFileInput } from '../../lr-file-input.js';
import { measureArrayProbeReads } from '../../../../test/array-probe-reads.js';

it('keeps thumbnail reconciliation linear while retaining, replacing and retiring File identities', async () => {
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  const created: File[] = [];
  const retired: string[] = [];
  URL.createObjectURL = (blob: Parameters<typeof URL.createObjectURL>[0]): string => {
    created.push(blob as File);
    return `blob:thumbnail-cost-${created.length}`;
  };
  URL.revokeObjectURL = (url: string): void => { retired.push(url); };
  let control: LyraFileInput | undefined;
  try {
    control = await fixture<LyraFileInput>(html`<lr-file-input multiple label="Images"></lr-file-input>`);
    const files = Array.from({ length: 40 }, (_, index) => new File(['image'], `image-${index}.png`, { type: 'image/png' }));
    control.files = files;
    await control.updateComplete;
    expect(control.shadowRoot!.querySelectorAll('[part="file-image"]').length).to.equal(files.length);
    expect(created.length).to.equal(files.length);
    const identities = new Set<File>(files);
    const reversed = [...files].reverse();
    const element = control;
    const measured = measureArrayProbeReads(
      (_array, value) => identities.has(value as File),
      () => { element.files = reversed; },
    );
    await control.updateComplete;
    expect(control.files.map((file) => file.name)).to.deep.equal(reversed.map((file) => file.name));
    expect(Array.from(control.shadowRoot!.querySelectorAll('img'), (image) => image.getAttribute('src')))
      .to.deep.equal(files.map((_file, index) => `blob:thumbnail-cost-${index + 1}`).reverse());
    expect(created.length).to.equal(files.length);
    expect(retired).to.deep.equal([]);

    const replacement = new File(['other'], files[0]!.name, { type: 'image/png' });
    control.files = [files[0]!, files[0]!, replacement];
    await control.updateComplete;
    expect(control.files.length).to.equal(3);
    expect(control.shadowRoot!.querySelectorAll('[part="file-image"]').length).to.equal(3);
    expect(created.length).to.equal(files.length + 1);
    expect(retired.length).to.equal(files.length - 1);
    expect(new Set(retired).size).to.equal(retired.length);
    expect(retired.includes('blob:thumbnail-cost-1')).to.equal(false);
    control.remove();
    expect(retired.length).to.equal(created.length);
    expect(new Set(retired).size).to.equal(retired.length);
    // Every retained File may be inspected a few times, but not once per existing thumbnail.
    expect(measured.reads).to.be.at.most(files.length * 4);
  } finally {
    control?.remove();
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
  }
});

it('renders at most 200 held file rows and counts the rest in a localized note', async () => {
  const control = await fixture<LyraFileInput>(html`<lr-file-input multiple label="Files"></lr-file-input>`);
  control.files = Array.from({ length: 203 }, (_, index) => new File(['x'], `file-${index}.txt`, { type: 'text/plain' }));
  await control.updateComplete;
  expect(control.files.length).to.equal(203);
  expect(control.shadowRoot!.querySelectorAll('[part="file"]').length).to.equal(200);
  expect(control.shadowRoot!.querySelector('[part="file-more"]')?.textContent?.trim()).to.equal('and 3 more not shown.');
  control.files = control.files.slice(0, 2);
  await control.updateComplete;
  expect(control.shadowRoot!.querySelectorAll('[part="file"]').length).to.equal(2);
  expect(control.shadowRoot!.querySelector('[part="file-more"]') === null).to.equal(true);
});

it('creates no preview for files assigned while detached until it is connected again', async () => {
  const host = await fixture<HTMLDivElement>(html`<div><lr-file-input multiple label="Images"></lr-file-input></div>`);
  const control = host.querySelector<LyraFileInput>('lr-file-input')!;
  const image = (name: string): File => new File(['image'], name, { type: 'image/png' });
  control.files = [image('first.png')];
  await control.updateComplete;
  control.remove();
  const create = URL.createObjectURL;
  let created = 0;
  URL.createObjectURL = (blob: Parameters<typeof URL.createObjectURL>[0]): string => { created += 1; return create.call(URL, blob); };
  try {
    control.files = [image('second.png'), image('third.png')];
    await control.updateComplete;
    expect(created).to.equal(0);
    host.append(control);
    await control.updateComplete;
    expect(created).to.equal(2);
    expect(control.shadowRoot!.querySelectorAll('[part="file-image"]').length).to.equal(2);
  } finally { URL.createObjectURL = create; }
});

it('caps preview thumbnails at 50 rows and falls back to the file icon beyond the cap', async () => {
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  let created = 0;
  URL.createObjectURL = (): string => `blob:cap-thumb-${++created}`;
  URL.revokeObjectURL = (): void => {};
  let control: LyraFileInput | undefined;
  try {
    control = await fixture<LyraFileInput>(html`<lr-file-input multiple label="Images"></lr-file-input>`);
    control.files = Array.from({ length: 52 }, (_, index) => new File(['img'], `pic-${index}.png`, { type: 'image/png' }));
    await control.updateComplete;
    expect(created).to.equal(50);
    expect(control.shadowRoot!.querySelectorAll('[part="file-image"]').length).to.equal(50);
    expect(control.shadowRoot!.querySelectorAll('[part="file-icon"]').length).to.equal(2);
  } finally {
    control?.remove();
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
  }
});

it('handles defaultValue reflection, pre-render deferred focus, and lost focus during file removal', async () => {
  const host = await fixture<HTMLDivElement>(html`<div><button type="button" id="outside">Outside</button></div>`);
  const outside = host.querySelector<HTMLButtonElement>('#outside')!;

  // Calling focus() on a connected control before first render defers focus until rendered.
  const control = document.createElement('lr-file-input') as LyraFileInput;
  control.label = 'Upload';
  control.multiple = true;
  host.append(control);
  control.focus();
  await control.updateComplete;
  const dropzone = control.shadowRoot!.querySelector<HTMLElement>('[part~="file-input"]')!;
  expect(control.shadowRoot!.activeElement === dropzone).to.equal(true);

  // Assigning defaultValue invokes the adapter's toAttribute (returning null so no value attribute reflects).
  const sample = new File(['hello'], 'sample.txt', { type: 'text/plain' });
  control.defaultValue = [sample];
  await control.updateComplete;
  expect(control.hasAttribute('value')).to.equal(false);

  // Clicking a focused remove button and immediately moving focus outside cancels post-update focus restoration.
  control.files = [sample, new File(['world'], 'second.txt', { type: 'text/plain' })];
  await control.updateComplete;
  const removeBtn = control.shadowRoot!.querySelector<HTMLButtonElement>('[part~="remove-button"]')!;
  removeBtn.focus();
  expect(control.shadowRoot!.activeElement === removeBtn).to.equal(true);
  removeBtn.click();
  outside.focus();
  await control.updateComplete;
  expect(document.activeElement === outside).to.equal(true);
  expect(control.files.length).to.equal(1);
});
