import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-drop-zone.js';
import '../../lr-file-input.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { contrastRatio, toRgba } from '../../../../test/color-contrast.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraFileInput } from '../../lr-file-input.js';
import type { LyraDropZone, LyraDropZoneFilesDetail, LyraDropZoneFilesEvent } from '../../lr-drop-zone.js';

function makeFile(name: string, type = 'text/plain'): File {
  return new File(['x'], name, { type });
}

function makeSizedFile(name: string, sizeBytes: number): File {
  const file = new File([], name, { type: 'text/plain' });
  Object.defineProperty(file, 'size', { value: sizeBytes });
  return file;
}

function base(el: LyraDropZone): HTMLElement {
  return el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
}

function dragEnterWith(el: HTMLElement, files: File[]): void {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  const ev = new DragEvent('dragenter', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: dt });
  el.dispatchEvent(ev);
}

/** Dispatches a drag event carrying either files or a plain-text payload; returns the event so the
 *  caller can read `defaultPrevented`. */
function dragWith(el: HTMLElement, type: string, payload: File[] | string): DragEvent {
  const dt = new DataTransfer();
  if (typeof payload === 'string') dt.setData('text/plain', payload);
  else for (const f of payload) dt.items.add(f);
  const ev = new DragEvent(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: dt });
  el.dispatchEvent(ev);
  return ev;
}

function dropWith(el: HTMLElement, files: File[]): void {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  const ev = new DragEvent('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: dt });
  el.dispatchEvent(ev);
}

function dropFolderWith(el: HTMLElement, folderName: string): void {
  const fakeDataTransfer = {
    files: [] as unknown as FileList,
    items: [{ kind: 'file', webkitGetAsEntry: () => ({ isDirectory: true, name: folderName }) }],
  };
  const ev = new DragEvent('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: fakeDataTransfer });
  el.dispatchEvent(ev);
}

it('renders the wrapped region as real light-DOM content behind the base part', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone><button>upload target</button></lr-drop-zone>`);
  expect(base(el), 'the base part exists').to.not.equal(null);
  const slot = el.shadowRoot!.querySelector('slot:not([name])') as HTMLSlotElement;
  const assigned = slot.assignedElements();
  expect(assigned).to.have.lengthOf(1);
  expect(assigned[0]!.tagName).to.equal('BUTTON');
  await expect(el).to.be.accessible();
});

it('fires lr-files on drop with no lr-file-input anywhere in the tree', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple><div class="panel">drop here</div></lr-drop-zone>`);
  expect(
    el.querySelector('lr-file-input, input[type="file"]') === null,
    'no file-input present',
  ).to.equal(true);
  const result = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeFile('a.txt'), makeFile('b.txt')]);
  const event = await result;
  const detail = event.detail as LyraDropZoneFilesDetail;
  expect(detail.files.map((f) => f.name)).to.deep.equal(['a.txt', 'b.txt']);
  expect(detail.rejected).to.deep.equal([]);
});

it('previews accept/reject on dragenter and clears back to default on dragleave', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone accept="image/*"><div>region</div></lr-drop-zone>`);
  const overlay = el.shadowRoot!.querySelector('[part="overlay"]') as HTMLElement;
  expect(overlay.hidden).to.equal(true);

  dragEnterWith(base(el), [makeFile('photo.png', 'image/png')]);
  await el.updateComplete;
  expect(overlay.hidden).to.equal(false);
  expect(overlay.dataset['dragState']).to.equal('accept');
  expect(el.dragging).to.equal(true);
  expect(el.matches(':state(dragging)')).to.equal(true);

  base(el).dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(overlay.hidden).to.equal(true);
  expect(el.dragging).to.equal(false);
});

it('previews reject for a disallowed type', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone accept="image/*"><div>region</div></lr-drop-zone>`);
  const overlay = el.shadowRoot!.querySelector('[part="overlay"]') as HTMLElement;
  dragEnterWith(base(el), [makeFile('doc.pdf', 'application/pdf')]);
  await el.updateComplete;
  expect(overlay.dataset['dragState']).to.equal('reject');
});

for (const mode of ['light', 'dark'] as const) {
  it(`keeps the overlay instruction legible on each composited veil in ${mode} mode`, async () => {
    const el = await fixture<LyraDropZone>(html`<lr-drop-zone data-lr-mode=${mode} accept="image/*"
      style="background-color: var(--lr-color-surface); color: var(--lr-color-text); --lr-transition-fast: 0ms;">
      <div>Drop target region</div>
    </lr-drop-zone>`);
    const overlay = el.shadowRoot!.querySelector<HTMLElement>('[part="overlay"]')!;
    const message = el.shadowRoot!.querySelector<HTMLElement>('[part="overlay-text"]')!;
    const backdrop = toRgba(getComputedStyle(el).backgroundColor);
    expect(backdrop[3]).to.equal(255);

    const assertContrast = (state: string) => {
      expect(overlay.dataset['dragState']).to.equal(state);
      const [red, green, blue, opacity] = toRgba(getComputedStyle(overlay).backgroundColor);
      expect(opacity).to.be.within(1, 254);
      const alpha = opacity / 255;
      const composite = [red, green, blue].map((channel, index) =>
        channel * alpha + backdrop[index]! * (1 - alpha));
      const foreground = getComputedStyle(message).color;
      expect(contrastRatio(foreground, `rgb(${composite.join(' ')})`), state).to.be.at.least(4.5);
      expect(foreground).to.equal(getComputedStyle(el).color);
    };

    assertContrast('default');
    dragEnterWith(base(el), [makeFile('photo.png', 'image/png')]);
    await el.updateComplete;
    expect(overlay.hidden).to.equal(false);
    assertContrast('accept');

    base(el).dispatchEvent(new DragEvent('dragleave', { bubbles: true }));
    dragEnterWith(base(el), [makeFile('doc.pdf', 'application/pdf')]);
    await el.updateComplete;
    assertContrast('reject');
    dropWith(base(el), [makeFile('doc.pdf', 'application/pdf')]);
    await el.updateComplete;
    expect(overlay.hidden).to.equal(true);
  });
}

it('lets the overlay color token style drop instructions across drag verdicts', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone accept="image/*">
    <div>Drop target region</div>
  </lr-drop-zone>`);
  const message = el.shadowRoot!.querySelector<HTMLElement>('[part="overlay-text"]')!;
  const overlay = el.shadowRoot!.querySelector<HTMLElement>('[part="overlay"]')!;
  el.style.setProperty('--lr-drop-zone-overlay-color', 'rgb(30, 50, 70)');
  dragEnterWith(base(el), [makeFile('photo.png', 'image/png')]);
  await el.updateComplete;
  expect(overlay.dataset['dragState']).to.equal('accept');
  expect(getComputedStyle(message).color).to.equal('rgb(30, 50, 70)');
  base(el).dispatchEvent(new DragEvent('dragleave', { bubbles: true }));
  dragEnterWith(base(el), [makeFile('doc.pdf', 'application/pdf')]);
  await el.updateComplete;
  expect(overlay.dataset['dragState']).to.equal('reject');
  expect(getComputedStyle(message).color).to.equal('rgb(30, 50, 70)');
});

it('renders the English fallback overlay text with no locale registered', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone><div>region</div></lr-drop-zone>`);
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  dragEnterWith(base(el), [makeFile('a.txt')]);
  await el.updateComplete;
  expect(status.textContent).to.equal('Release to add the file.');
});

it('a .strings override on the overlay/status text provably reaches rendered DOM', async () => {
  const el = await fixture<LyraDropZone>(html`
    <lr-drop-zone
      accept="image/*"
      .strings=${{
        dropzoneReleaseToAdd: 'Relâchez pour ajouter le fichier.',
        dropzoneRejectedType: "Ce type de fichier n'est pas accepté.",
      }}
    ><div>region</div></lr-drop-zone>
  `);
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;

  dragEnterWith(base(el), [makeFile('photo.png', 'image/png')]);
  await el.updateComplete;
  expect(status.textContent).to.equal('Relâchez pour ajouter le fichier.');

  base(el).dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
  await el.updateComplete;
  dragEnterWith(base(el), [makeFile('doc.pdf', 'application/pdf')]);
  await el.updateComplete;
  expect(status.textContent).to.equal("Ce type de fichier n'est pas accepté.");
});

it('rejects a file beyond max-files, keeping the rest of the drop', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple max-files="2"><div>region</div></lr-drop-zone>`);
  const result = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeFile('a.txt'), makeFile('b.txt'), makeFile('c.txt')]);
  const event = await result;
  const detail = event.detail as LyraDropZoneFilesDetail;
  expect(detail.files.map((f) => f.name)).to.deep.equal(['a.txt', 'b.txt']);
  expect(detail.rejected.map((r) => r.reason)).to.deep.equal(['maxFiles']);
  const rejection = el.shadowRoot!.querySelector('[part="rejection"]');
  expect(rejection, 'the visible rejection list renders').to.not.equal(null);
  expect(rejection!.textContent).to.include('c.txt');
});

it('without-rejection-list omits the visible list but keeps the announcement and the rejected detail', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone without-rejection-list max-files="1" multiple><div>region</div></lr-drop-zone>`);
  expect(el.withoutRejectionList).to.equal(true);
  const result = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeFile('a.txt'), makeFile('skipped.txt')]);
  const detail = (await result).detail as LyraDropZoneFilesDetail;
  await el.updateComplete;
  expect(detail.rejected.map((r) => r.file.name)).to.deep.equal(['skipped.txt']);
  expect(el.shadowRoot!.querySelectorAll('[part="rejection"]').length).to.equal(0);
  await waitUntil(() => sinkTexts('assertive').some((text) => text.includes('skipped.txt')), 'the rejection is still announced');
  el.withoutRejectionList = false;
  await el.updateComplete;
  expect(el.hasAttribute('without-rejection-list')).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[part="rejection"]').length).to.equal(1);
});

/** Drops onto a separate, unflagged zone and waits for its polite and assertive announcements, so
 *  any announcement the flagged zone queued earlier has had the same chance to land. */
async function flushAnnouncementsWithControl(marker: string): Promise<void> {
  const control = await fixture<LyraDropZone>(html`<lr-drop-zone accept=".png" multiple accepted-message=${`${marker} accepted`}><div>control</div></lr-drop-zone>`);
  dropWith(base(control), [makeFile(`${marker}.png`, 'image/png'), makeFile(`${marker}-skip.txt`)]);
  await waitUntil(() => sinkTexts('polite').some((text) => text.includes(`${marker} accepted`)), 'the control polite announcement lands');
  await waitUntil(() => sinkTexts('assertive').some((text) => text.includes(`${marker}-skip.txt`)), 'the control assertive announcement lands');
}

for (const [label, files] of [
  ['accepted', ['quiet-ok-a.png']],
  ['rejected', ['quiet-bad-r.txt']],
  ['mixed', ['quiet-ok-m.png', 'quiet-bad-m.txt']],
] as const) {
  it(`without-announcements suppresses both outcome announcements for a ${label} drop and keeps the detail`, async () => {
    const droppedFiles = files.map((name) => makeFile(name, name.endsWith('.png') ? 'image/png' : 'text/plain'));
    const plain = await fixture<LyraDropZone>(html`<lr-drop-zone accept=".png" multiple><div>plain</div></lr-drop-zone>`);
    const plainResult = oneEvent(plain, 'lr-files');
    dropWith(base(plain), droppedFiles);
    const expected = (await plainResult).detail as LyraDropZoneFilesDetail;
    // The unflagged baseline announces these same file names; count from after it lands.
    await flushAnnouncementsWithControl(`base-${label}`);
    const assertiveBefore = sinkTexts('assertive').filter((text) => text.includes('quiet-bad-')).length;

    const el = await fixture<LyraDropZone>(html`
      <lr-drop-zone without-announcements accept=".png" multiple accepted-message="quiet {count} accepted" rejected-message="quiet {count} rejected">
        <div>region</div>
      </lr-drop-zone>
    `);
    expect(el.withoutAnnouncements).to.equal(true);
    const result = oneEvent(el, 'lr-files');
    dropWith(base(el), droppedFiles);
    const detail = (await result).detail as LyraDropZoneFilesDetail;
    expect(detail.files.map((f) => f.name)).to.deep.equal(expected.files.map((f) => f.name));
    expect(detail.rejected.map((r) => [r.file.name, r.reason])).to.deep.equal(expected.rejected.map((r) => [r.file.name, r.reason]));
    expect(detail.remainingFiles).to.equal(expected.remainingFiles);
    expect(detail.remainingTotalSize).to.equal(expected.remainingTotalSize);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="rejection"]').length, 'the visible list still follows without-rejection-list')
      .to.equal(detail.rejected.length > 0 ? 1 : 0);

    await flushAnnouncementsWithControl(`ctl-${label}`);
    expect(sinkTexts('polite').filter((text) => text.includes('quiet ')).length, 'no polite outcome announcement').to.equal(0);
    expect(sinkTexts('assertive').filter((text) => text.includes('quiet-bad-')).length, 'no assertive outcome announcement').to.equal(assertiveBefore);
  });
}

it('without-announcements keeps the drag instruction announcement', async () => {
  const el = await fixture<LyraDropZone>(html`
    <lr-drop-zone without-announcements accept=".png" .strings=${{ dropzoneReleaseToAdd: 'Quiet zone: release to add.' }}>
      <div>region</div>
    </lr-drop-zone>
  `);
  dragEnterWith(base(el), [makeFile('drag.png', 'image/png')]);
  await waitUntil(() => sinkTexts('polite').includes('Quiet zone: release to add.'), 'the drag instruction is announced');
});

it('without-announcements unset still announces both outcomes, and clearing the flag restores them', async () => {
  const el = await fixture<LyraDropZone>(html`
    <lr-drop-zone accept=".png" multiple accepted-message="loud {count} accepted"><div>region</div></lr-drop-zone>
  `);
  expect(el.withoutAnnouncements).to.equal(false);
  expect(el.hasAttribute('without-announcements')).to.equal(false);
  dropWith(base(el), [makeFile('loud-ok.png', 'image/png'), makeFile('loud-bad.txt')]);
  await waitUntil(() => sinkTexts('polite').some((text) => text.includes('loud 1 accepted')), 'the polite outcome is announced');
  await waitUntil(() => sinkTexts('assertive').some((text) => text.includes('loud-bad.txt')), 'the assertive outcome is announced');

  el.withoutAnnouncements = true;
  await el.updateComplete;
  expect(el.hasAttribute('without-announcements')).to.equal(true);
  el.withoutAnnouncements = false;
  await el.updateComplete;
  dropWith(base(el), [makeFile('loud-again.txt')]);
  await waitUntil(() => sinkTexts('assertive').some((text) => text.includes('loud-again.txt')), 'clearing the flag restores announcements');
});

it('rejects a file beyond max-total-size', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple max-total-size="100"><div>region</div></lr-drop-zone>`);
  const result = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeSizedFile('small.bin', 60), makeSizedFile('big.bin', 60)]);
  const event = await result;
  const detail = event.detail as LyraDropZoneFilesDetail;
  expect(detail.files.map((f) => f.name)).to.deep.equal(['small.bin']);
  expect(detail.rejected.map((r) => r.reason)).to.deep.equal(['maxTotalSize']);
});

for (const scenario of [
  { reason: 'size', key: 'fileInputRejectedSize', english: 'this file is too large.' },
  { reason: 'read', key: 'fileInputRejectedRead', english: 'the file could not be read.' },
  { reason: 'limit', key: 'fileInputRejectedLimit', english: 'the folder contains too many entries.' },
] as const) {
  it(`shows a localized ${scenario.reason} rejection and recovers on the next valid drop`, async () => {
    const el = await fixture<LyraDropZone>(html`
      <lr-drop-zone multiple max-file-size="10"><p>Drop documents</p></lr-drop-zone>
    `);
    const name = '<b>report</b>';
    const result = oneEvent<LyraDropZoneFilesEvent>(el, 'lr-files');
    if (scenario.reason === 'size') {
      dropWith(base(el), [makeSizedFile(name, 11)]);
    } else {
      let readerCalls = 0;
      const folder = {
        isDirectory: true,
        isFile: false,
        name,
        createReader: () => { readerCalls++; throw new Error('private filesystem details'); },
      };
      const item = { kind: 'file', webkitGetAsEntry: () => folder };
      const transfer = { files: [], items: scenario.reason === 'limit' ? Array.from({ length: 10_001 }, () => item) : [item] };
      const event = new DragEvent('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: transfer });
      base(el).dispatchEvent(event);
      await result;
      expect(readerCalls).to.equal(scenario.reason === 'read' ? 1 : 0);
    }
    const { detail } = await result;
    expect(detail.files.length).to.equal(0);
    expect(detail.rejected.map(entry => [entry.file.name, entry.reason])).to.deep.equal([[name, scenario.reason]]);
    await el.updateComplete;
    const rejection = el.shadowRoot!.querySelector('[part="rejection"]')!;
    expect(rejection.textContent).to.include(`${name}: ${scenario.english}`);
    expect(rejection.textContent).not.to.include('private filesystem details');
    expect(rejection.querySelectorAll('b').length).to.equal(0);

    el.strings = { [scenario.key]: 'Cannot add {filename}' };
    await el.updateComplete;
    expect(rejection.textContent).to.include(`Cannot add ${name}`);
    const accepted = oneEvent<LyraDropZoneFilesEvent>(el, 'lr-files');
    dropWith(base(el), [makeFile('ok.txt')]);
    const next = (await accepted).detail;
    expect(next.files.map(file => file.name)).to.deep.equal(['ok.txt']);
    expect(next.rejected.length).to.equal(0);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="rejection"]').length).to.equal(0);
    expect(el.dragging).to.equal(false);
  });
}

it('heldFileCount/heldTotalSize default to 0, leaving max-files rejection and remaining-allowance byte-identical to before they existed', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple max-files="2"><div>region</div></lr-drop-zone>`);
  expect(el.heldFileCount).to.equal(0);
  expect(el.heldTotalSize).to.equal(0);
  const result = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeFile('a.txt'), makeFile('b.txt'), makeFile('c.txt')]);
  const event = await result;
  const detail = event.detail as LyraDropZoneFilesDetail;
  expect(detail.files.map((f) => f.name)).to.deep.equal(['a.txt', 'b.txt']);
  expect(detail.rejected.map((r) => r.reason)).to.deep.equal(['maxFiles']);
  expect(detail.remainingFiles).to.equal(0);
  expect(detail.remainingTotalSize).to.equal(null);
});

it('held-file-count adds an externally-held baseline to max-files, spanning separate drops', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple max-files="3" held-file-count="2"><div>region</div></lr-drop-zone>`);
  const result = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeFile('a.txt'), makeFile('b.txt')]);
  const event = await result;
  const detail = event.detail as LyraDropZoneFilesDetail;
  // held baseline 2 + 1 accepted reaches the cap of 3; the second file is rejected -- this
  // component retains nothing of its own between drops, so only the held baseline could do this.
  expect(detail.files.map((f) => f.name)).to.deep.equal(['a.txt']);
  expect(detail.rejected.map((r) => r.reason)).to.deep.equal(['maxFiles']);
  expect(detail.remainingFiles).to.equal(0);
});

it('held-total-size adds an externally-held byte baseline to max-total-size', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple max-total-size="100" held-total-size="60"><div>region</div></lr-drop-zone>`);
  const result = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeSizedFile('small.bin', 30), makeSizedFile('big.bin', 30)]);
  const event = await result;
  const detail = event.detail as LyraDropZoneFilesDetail;
  // baseline 60 + 30 accepted = 90; the second file (another 30) would reach 120 > 100.
  expect(detail.files.map((f) => f.name)).to.deep.equal(['small.bin']);
  expect(detail.rejected.map((r) => r.reason)).to.deep.equal(['maxTotalSize']);
  expect(detail.remainingTotalSize).to.equal(10);
});

it('normalizes a negative, NaN, or Infinity held-file-count/held-total-size to 0 rather than corrupting the check', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple max-files="2" max-total-size="100"><div>region</div></lr-drop-zone>`);
  el.heldFileCount = Number.NaN;
  el.heldTotalSize = Number.NEGATIVE_INFINITY;
  await el.updateComplete;
  const result = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeSizedFile('a.bin', 40), makeSizedFile('b.bin', 40)]);
  const event = await result;
  const detail = event.detail as LyraDropZoneFilesDetail;
  expect(detail.files.map((f) => f.name)).to.deep.equal(['a.bin', 'b.bin']);
  expect(detail.rejected).to.deep.equal([]);
});

it('recursively adds files from a dropped folder when multiple', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple><div>region</div></lr-drop-zone>`);
  const nested = makeFile('nested.csv', 'text/csv');
  let read = false;
  const directory = {
    isDirectory: true,
    isFile: false,
    name: 'folder',
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        if (read) return success([]);
        read = true;
        success([{
          isDirectory: false,
          isFile: true,
          name: nested.name,
          file: (onFile: (file: File) => void) => onFile(nested),
        }]);
      },
    }),
  };
  const transfer = {
    files: [] as unknown as FileList,
    items: [{ kind: 'file', webkitGetAsEntry: () => directory }],
  };
  const event = new DragEvent('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: transfer });
  const result = oneEvent(el, 'lr-files');
  base(el).dispatchEvent(event);
  const received = await result;
  const detail = received.detail as LyraDropZoneFilesDetail;
  expect(detail.files.map((f) => f.name)).to.deep.equal(['nested.csv']);
});

it('retires a pending directory drop when the bound target changes', async () => {
  const root = await fixture<HTMLElement>(html`
    <div>
      <section id="first">First drop target</section>
      <section id="second">Second drop target</section>
      <lr-drop-zone for="first" multiple></lr-drop-zone>
    </div>
  `);
  const zone = root.querySelector('lr-drop-zone')!;
  const first = root.querySelector<HTMLElement>('#first')!;
  const second = root.querySelector<HTMLElement>('#second')!;
  const received: string[] = [];
  zone.addEventListener('lr-files', (event) => received.push(...event.detail.files.map(file => file.name)));

  const dispatchFolder = (target: HTMLElement, name: string): (() => void) => {
    let complete: (() => void) | undefined;
    const file = makeFile(name);
    const directory = {
      isDirectory: true,
      name: 'folder',
      createReader: () => ({
        readEntries: (success: (entries: unknown[]) => void) => {
          if (complete) {
            success([]);
            return;
          }
          complete = () => success([{
            isDirectory: false,
            isFile: true,
            name,
            file: (onFile: (file: File) => void) => onFile(file),
          }]);
        },
      }),
    };
    const event = new DragEvent('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', {
      value: { files: [], items: [{ kind: 'file', webkitGetAsEntry: () => directory }] },
    });
    target.dispatchEvent(event);
    if (!complete) throw new Error('The drop did not start directory traversal');
    return complete;
  };

  const retire = dispatchFolder(first, 'obsolete.txt');
  zone.target = second;
  await zone.updateComplete;
  zone.target = first;
  await zone.updateComplete;
  retire();
  // Directory readers resume via promises. Wait for the continued asynchronous traversal to settle.
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  expect(received).to.deep.equal([]);

  const finish = dispatchFolder(first, 'current.txt');
  const current = oneEvent(zone, 'lr-files');
  finish();
  await current;
  expect(received).to.deep.equal(['current.txt']);
});

it('honors the plain-HTML attribute form multiple="false"', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple="false"><div>region</div></lr-drop-zone>`);
  expect(el.multiple).to.equal(false);
  const result = oneEvent(el, 'lr-files');
  dropFolderWith(base(el), 'photos');
  const event = await result;
  const detail = event.detail as LyraDropZoneFilesDetail;
  expect(detail.files).to.deep.equal([]);
  expect(detail.rejected.map((r) => r.reason)).to.deep.equal(['directory']);
});

it('rejects a dropped folder outright while not multiple', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone .multiple=${false}><div>region</div></lr-drop-zone>`);
  const result = oneEvent(el, 'lr-files');
  dropFolderWith(base(el), 'photos');
  const event = await result;
  const detail = event.detail as LyraDropZoneFilesDetail;
  expect(detail.files).to.deep.equal([]);
  expect(detail.rejected.map((r) => r.reason)).to.deep.equal(['directory']);
});

it('ignores drag/drop entirely while disabled', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone disabled><div>region</div></lr-drop-zone>`);
  let fired = false;
  el.addEventListener('lr-files', () => { fired = true; });
  dragEnterWith(base(el), [makeFile('a.txt')]);
  await el.updateComplete;
  expect(el.dragging, 'disabled: no preview state').to.equal(false);
  dropWith(base(el), [makeFile('a.txt')]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(fired, 'disabled: drop is a no-op').to.equal(false);
});

it('resets an active drag session when disabled is set mid-drag', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone><div>region</div></lr-drop-zone>`);
  dragEnterWith(base(el), [makeFile('a.txt')]);
  await el.updateComplete;
  expect(el.dragging).to.equal(true);
  el.disabled = true;
  await el.updateComplete;
  expect(el.dragging, 'setting disabled mid-drag resets the session').to.equal(false);
});

it('gives a listener on the zone a typed currentTarget', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone><div>region</div></lr-drop-zone>`);
  let dragging: boolean | undefined;
  el.addEventListener('lr-files', event => { if (event.target === event.currentTarget) dragging = event.currentTarget.dragging; });
  dropWith(base(el), [makeFile('typed.txt')]);
  await waitUntil(() => dragging !== undefined);
  expect(dragging).to.equal(false);
});

it('is accessible with the drag-over overlay showing', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone><p>region content</p></lr-drop-zone>`);
  dragEnterWith(base(el), [makeFile('a.txt')]);
  await el.updateComplete;
  expect(el.dragging, 'the overlay is actually active for this assertion').to.equal(true);
  await expect(el).to.be.accessible();
});

it('is accessible with the visible rejection region populated', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone accept="image/*"><p>region content</p></lr-drop-zone>`);
  const result = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeFile('bad.txt', 'text/plain')]);
  const event = await result;
  const detail = event.detail as LyraDropZoneFilesDetail;
  expect(detail.rejected.map((r) => r.reason), 'the drop actually produced a rejection').to.deep.equal(['type']);
  await el.updateComplete;
  const rejection = el.shadowRoot!.querySelector('[part="rejection"]');
  expect(rejection, 'the visible rejection region rendered').to.not.equal(null);
  expect(rejection!.textContent).to.include('bad.txt');
  await expect(el).to.be.accessible();
});

const overlayChrome = (el: LyraDropZone) => {
  const overlay = el.shadowRoot!.querySelector('[part="overlay"]') as HTMLElement;
  const s = getComputedStyle(overlay);
  return { paddingTop: s.paddingTop, fontSize: s.fontSize };
};

it('defaults to size="m", matching lr-file-input\'s own default tier', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone><div>region</div></lr-drop-zone>`);
  expect(el.size).to.equal('m');
  expect(el.hasAttribute('size')).to.equal(true);
  dragEnterWith(base(el), [makeFile('a.txt')]);
  await el.updateComplete;
  const chrome = overlayChrome(el);
  expect(chrome.paddingTop).to.equal('16px'); // --lr-space-l, unchanged from the pre-size-property default
  expect(chrome.fontSize).to.equal('14px'); // --lr-font-size-md-sm, unchanged from the pre-size-property default
});

it('shrinks the overlay padding and font under size="s", matching lr-file-input\'s scale', async () => {
  const el = await fixture<LyraDropZone>(
    html`<lr-drop-zone size="s"><div>region</div></lr-drop-zone>`
  );
  dragEnterWith(base(el), [makeFile('a.txt')]);
  await el.updateComplete;
  const chrome = overlayChrome(el);
  expect(chrome.paddingTop).to.equal('12px'); // --lr-space-m
  expect(chrome.fontSize).to.equal('13px'); // --lr-font-size-sm
});

it('grows the overlay padding and font under size="l"', async () => {
  const el = await fixture<LyraDropZone>(
    html`<lr-drop-zone size="l"><div>region</div></lr-drop-zone>`
  );
  dragEnterWith(base(el), [makeFile('a.txt')]);
  await el.updateComplete;
  const chrome = overlayChrome(el);
  expect(chrome.paddingTop).to.equal('32px'); // --lr-space-2xl
  expect(chrome.fontSize).to.equal('18px'); // --lr-font-size-lg
});

it('lets a public --lr-drop-zone-overlay-font-size/-icon-size override win over the size tier', async () => {
  const el = await fixture<LyraDropZone>(
    html`<lr-drop-zone
      size="s"
      style="--lr-drop-zone-overlay-font-size: 22px"
    ><div>region</div></lr-drop-zone>`
  );
  dragEnterWith(base(el), [makeFile('a.txt')]);
  await el.updateComplete;
  expect(overlayChrome(el).fontSize).to.equal('22px');
});

it('defaults to one file and preserves explicit multiple opt-in and false spelling', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone>Drop files</lr-drop-zone>`);
  expect(el.multiple).to.equal(false);
  const result = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeFile('first.txt'), makeFile('second.txt')]);
  const detail = (await result).detail as LyraDropZoneFilesDetail;
  expect(detail.files.map(file => file.name)).to.deep.equal([]);
  expect(detail.rejected.map(item => item.reason)).to.deep.equal(['count', 'count']);
  el.setAttribute('multiple', '');
  await el.updateComplete;
  expect(el.multiple).to.equal(true);
  el.setAttribute('multiple', 'false');
  await el.updateComplete;
  expect(el.multiple).to.equal(false);
  el.multiple = true;
  await el.updateComplete;
  el.removeAttribute('multiple');
  await el.updateComplete;
  expect(el.multiple).to.equal(false);
});

it('does not list the pseudo-file a real folder drop puts in dataTransfer.files', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple><div>region</div></lr-drop-zone>`);
  const nested = makeFile('nested.csv', 'text/csv');
  let read = false;
  const directory = {
    isDirectory: true,
    isFile: false,
    name: 'folder',
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        if (read) success([]);
        else {
          read = true;
          success([{ isDirectory: false, isFile: true, name: nested.name, file: (ok: (file: File) => void) => ok(nested) }]);
        }
      },
    }),
  };
  const transfer = {
    files: [new File([], 'folder')] as unknown as FileList,
    items: [{ kind: 'file', webkitGetAsEntry: () => directory }],
  };
  const event = new DragEvent('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: transfer });
  const result = oneEvent(el, 'lr-files');
  base(el).dispatchEvent(event);
  const detail = (await result).detail as LyraDropZoneFilesDetail;
  expect(detail.files.map((f) => f.name)).to.deep.equal(['nested.csv']);
  expect(detail.rejected).to.deep.equal([]);
});

it('reports a dropped folder only as a rejection while not multiple', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone><div>region</div></lr-drop-zone>`);
  const transfer = {
    files: [new File([], 'My Folder')] as unknown as FileList,
    items: [{ kind: 'file', webkitGetAsEntry: () => ({ isDirectory: true, name: 'My Folder' }) }],
  };
  const event = new DragEvent('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: transfer });
  const result = oneEvent(el, 'lr-files');
  base(el).dispatchEvent(event);
  const detail = (await result).detail as LyraDropZoneFilesDetail;
  expect(detail.files).to.deep.equal([]);
  expect(detail.rejected.map((entry) => entry.reason)).to.deep.equal(['directory']);
});

it('takes the one loose file beside a folder of the same name while not multiple', async () => {
  const loose = new File(['report'], 'folder');
  const sized = new File(['4096'], 'folder');
  for (const files of [[loose, sized], [sized, loose]]) {
    const el = await fixture<LyraDropZone>(html`<lr-drop-zone>Drop files</lr-drop-zone>`);
    const event = new DragEvent('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: {
      files,
      items: [{ kind: 'file', webkitGetAsEntry: () => ({ isDirectory: true, name: 'folder' }), getAsFile: () => sized }],
    } });
    const result = oneEvent(el, 'lr-files');
    base(el).dispatchEvent(event);
    const detail = (await result).detail as LyraDropZoneFilesDetail;
    expect(detail.files.length === 1 && detail.files[0] === loose).to.equal(true);
    expect(detail.rejected.map((entry) => entry.reason)).to.deep.equal(['directory']);
  }
});

it('leaves a drop on a nested lr-file-input to that input and still ends its own drag session', async () => {
  const zone = await fixture<LyraDropZone>(html`
    <lr-drop-zone multiple><lr-file-input multiple></lr-file-input></lr-drop-zone>
  `);
  const input = zone.querySelector('lr-file-input') as LyraFileInput;
  const inner = input.shadowRoot!.querySelector('[part~="dropzone"]') as HTMLElement;
  const sources: string[] = [];
  zone.addEventListener('lr-files', (event) => sources.push((event.target as Element).localName));
  const dispatchComposed = (type: string): void => {
    const dt = new DataTransfer();
    dt.items.add(makeFile('a.txt'));
    const event = new DragEvent(type, { bubbles: true, cancelable: true, composed: true });
    Object.defineProperty(event, 'dataTransfer', { value: dt });
    inner.dispatchEvent(event);
  };
  dispatchComposed('dragenter');
  await zone.updateComplete;
  expect(zone.dragging).to.equal(true);
  dispatchComposed('drop');
  await zone.updateComplete;
  expect(sources).to.deep.equal(['lr-file-input']);
  expect(zone.dragging).to.equal(false);
  expect(input.files.map((file) => file.name)).to.deep.equal(['a.txt']);
});

it('applies exact MIME allow and deny lists like lr-file-input', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone multiple></lr-drop-zone>`);
  el.allowedMimeTypes = ['text/plain', 'image/png'];
  el.forbiddenMimeTypes = ['image/png'];
  const result = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeFile('a.txt'), makeFile('b.png', 'image/png'), makeFile('c.pdf', 'application/pdf')]);
  const detail = (await result).detail as LyraDropZoneFilesDetail;
  expect(detail.files.map((f) => f.name)).to.deep.equal(['a.txt']);
  expect(detail.rejected.map((r) => `${r.file.name}:${r.reason}`)).to.deep.equal(['b.png:type', 'c.pdf:type']);
});

it('uses caller-owned accepted and rejected message overrides', async () => {
  const el = await fixture<LyraDropZone>(
    html`<lr-drop-zone multiple accept=".txt" accepted-message="{count} added" rejected-message="{count} refused"></lr-drop-zone>`,
  );
  const result = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeFile('a.txt'), makeFile('b.png', 'image/png')]);
  await result;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="status"]')!.textContent).to.equal('1 added 1 refused');
});

it('treats multiple="false" as false on lr-file-input like on lr-drop-zone', async () => {
  const input = await fixture<LyraFileInput>(html`<lr-file-input multiple="false"></lr-file-input>`);
  expect(input.multiple).to.equal(false);
});
it('leaves every drag native while disabled, file drags included', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone disabled><div>region</div></lr-drop-zone>`);
  for (const type of ['dragenter', 'dragover', 'drop']) {
    expect(dragWith(base(el), type, [makeFile('a.txt')]).defaultPrevented, type).to.equal(false);
    expect(dragWith(base(el), type, 'hello').defaultPrevented, `${type} text`).to.equal(false);
  }
  await el.updateComplete;
  expect(el.dragging).to.equal(false);
});

it('block-when-disabled keeps a dropped file from opening while disabled, also for a target', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <lr-drop-zone disabled block-when-disabled><div>region</div></lr-drop-zone>
    <div id="blocked-region"></div>
    <lr-drop-zone for="blocked-region" disabled block-when-disabled></lr-drop-zone>
  </div>`);
  const [wrapping, targeting] = root.querySelectorAll<LyraDropZone>('lr-drop-zone');
  let fired = 0;
  root.addEventListener('lr-files', () => { fired++; });
  for (const region of [wrapping!.querySelector('div')!, root.querySelector<HTMLElement>('#blocked-region')!]) {
    for (const type of ['dragenter', 'dragover', 'drop']) {
      const files = dragWith(region, type, [makeFile('a.txt')]);
      expect(files.defaultPrevented, type).to.equal(true);
      if (type !== 'drop') expect(files.dataTransfer!.dropEffect, type).to.equal('none');
      expect(dragWith(region, type, 'hello').defaultPrevented, `${type} text`).to.equal(false);
    }
  }
  await wrapping!.updateComplete;
  expect([wrapping!.dragging, targeting!.dragging, fired]).to.deep.equal([false, false, 0]);
  wrapping!.disabled = false;
  const result = oneEvent(wrapping!, 'lr-files');
  dragWith(wrapping!.querySelector('div')!, 'drop', [makeFile('a.txt')]);
  expect((await result).detail.files.length).to.equal(1);
});

it('leaves a text drag over a wrapped textarea native and shows no overlay', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone><textarea></textarea></lr-drop-zone>`);
  const area = el.querySelector('textarea')!;
  let fired = false;
  el.addEventListener('lr-files', () => { fired = true; });
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
    expect(dragWith(area, type, 'quoted text').defaultPrevented, type).to.equal(false);
  }
  await el.updateComplete;
  expect(el.dragging).to.equal(false);
  expect((el.shadowRoot!.querySelector('[part="overlay"]') as HTMLElement).hidden).to.equal(true);
  expect(fired).to.equal(false);
});

it('still claims a file drag over the wrapped region', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone><div>region</div></lr-drop-zone>`);
  expect(dragWith(base(el), 'dragenter', [makeFile('a.txt')]).defaultPrevented).to.equal(true);
  expect(dragWith(base(el), 'dragover', [makeFile('a.txt')]).defaultPrevented).to.equal(true);
  await el.updateComplete;
  expect(el.dragging).to.equal(true);
  const result = oneEvent(el, 'lr-files');
  expect(dragWith(base(el), 'drop', [makeFile('a.txt')]).defaultPrevented).to.equal(true);
  expect((await result).detail.files.length).to.equal(1);
});

describe('for / target', () => {
  function dragLeave(el: HTMLElement): void {
    el.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
  }

  function overlayOf(el: LyraDropZone): HTMLElement {
    return el.shadowRoot!.querySelector('[part="overlay"]') as HTMLElement;
  }

  function rounded(rect: DOMRect): number[] {
    return [rect.left, rect.top, rect.width, rect.height].map((value) => Math.round(value));
  }

  it('attaches the drag session and overlay to a sibling region named by for', async () => {
    const root = await fixture<HTMLElement>(html`
      <div>
        <section id="chat-region" style="margin: 24px; block-size: 120px; inline-size: 300px;">chat</section>
        <lr-drop-zone for="chat-region" accept="image/*" multiple></lr-drop-zone>
      </div>
    `);
    const zone = root.querySelector('lr-drop-zone') as LyraDropZone;
    const region = root.querySelector('#chat-region') as HTMLElement;
    await zone.updateComplete;
    expect(getComputedStyle(zone).display, 'a targeting zone adds no box of its own').to.equal('contents');

    dragEnterWith(region, [makeFile('photo.png', 'image/png')]);
    await zone.updateComplete;
    expect(zone.dragging).to.equal(true);
    expect(zone.matches(':state(dragging)')).to.equal(true);
    const overlay = overlayOf(zone);
    expect(overlay.hidden).to.equal(false);
    expect(overlay.dataset['dragState']).to.equal('accept');
    expect(rounded(overlay.getBoundingClientRect())).to.deep.equal(rounded(region.getBoundingClientRect()));
    await expect(zone).to.be.accessible();

    const over = dragWith(region, 'dragover', [makeFile('photo.png', 'image/png')]);
    expect(over.defaultPrevented, 'dragover on the region allows the drop').to.equal(true);

    const result = oneEvent<LyraDropZoneFilesEvent>(zone, 'lr-files');
    dropWith(region, [makeFile('photo.png', 'image/png'), makeFile('notes.txt')]);
    const event = await result;
    expect(event.target === zone).to.equal(true);
    expect(event.detail.files.map((file) => file.name)).to.deep.equal(['photo.png']);
    expect(event.detail.rejected.map((entry) => entry.reason)).to.deep.equal(['type']);
    await zone.updateComplete;
    expect(zone.dragging).to.equal(false);
  });

  it('ends the session on dragleave from the region', async () => {
    const root = await fixture<HTMLElement>(html`
      <div><div id="leave-region">region</div><lr-drop-zone for="leave-region"></lr-drop-zone></div>
    `);
    const zone = root.querySelector('lr-drop-zone') as LyraDropZone;
    const region = root.querySelector('#leave-region') as HTMLElement;
    await zone.updateComplete;
    dragEnterWith(region, [makeFile('a.txt')]);
    await zone.updateComplete;
    expect(zone.dragging).to.equal(true);
    dragLeave(region);
    await zone.updateComplete;
    expect(zone.dragging).to.equal(false);
    expect(overlayOf(zone).hidden).to.equal(true);
  });

  it('covers the region even when the zone sits inside a transformed ancestor', async () => {
    const root = await fixture<HTMLElement>(html`
      <div>
        <div id="moved-region" style="margin: 40px 0 0 60px; block-size: 80px; inline-size: 200px;">region</div>
        <div style="transform: translate(30px, 50px);"><lr-drop-zone for="moved-region"></lr-drop-zone></div>
      </div>
    `);
    const zone = root.querySelector('lr-drop-zone') as LyraDropZone;
    const region = root.querySelector('#moved-region') as HTMLElement;
    await zone.updateComplete;
    dragEnterWith(region, [makeFile('a.txt')]);
    await zone.updateComplete;
    expect(rounded(overlayOf(zone).getBoundingClientRect())).to.deep.equal(rounded(region.getBoundingClientRect()));
  });

  it('prefers a direct target element over for', async () => {
    const root = await fixture<HTMLElement>(html`
      <div>
        <div id="by-id">by id</div>
        <div id="direct">direct</div>
        <lr-drop-zone for="by-id"></lr-drop-zone>
      </div>
    `);
    const zone = root.querySelector('lr-drop-zone') as LyraDropZone;
    const direct = root.querySelector('#direct') as HTMLElement;
    const byId = root.querySelector('#by-id') as HTMLElement;
    zone.target = direct;
    await zone.updateComplete;
    dragEnterWith(byId, [makeFile('a.txt')]);
    await zone.updateComplete;
    expect(zone.dragging, 'the for region is no longer bound').to.equal(false);
    dragEnterWith(direct, [makeFile('a.txt')]);
    await zone.updateComplete;
    expect(zone.dragging).to.equal(true);
  });

  it('degrades gracefully for a dangling for, then binds once the region appears', async () => {
    const root = await fixture<HTMLElement>(html`<div><lr-drop-zone for="later-region"></lr-drop-zone></div>`);
    const zone = root.querySelector('lr-drop-zone') as LyraDropZone;
    await zone.updateComplete;
    expect(zone.dragging).to.equal(false);
    expect(overlayOf(zone).hidden).to.equal(true);

    const region = document.createElement('div');
    region.id = 'later-region';
    region.textContent = 'late';
    root.prepend(region);
    await waitUntil(() => {
      dragEnterWith(region, [makeFile('a.txt')]);
      return zone.dragging;
    }, 'the late region was never bound');
  });

  it('unbinds the previous region when for changes, and every region on disconnect', async () => {
    const root = await fixture<HTMLElement>(html`
      <div>
        <div id="first-region">first</div>
        <div id="second-region">second</div>
        <lr-drop-zone for="first-region"></lr-drop-zone>
      </div>
    `);
    const zone = root.querySelector('lr-drop-zone') as LyraDropZone;
    const first = root.querySelector('#first-region') as HTMLElement;
    const second = root.querySelector('#second-region') as HTMLElement;
    await zone.updateComplete;
    let fired = 0;
    zone.addEventListener('lr-files', () => fired++);

    zone.for = 'second-region';
    await zone.updateComplete;
    dropWith(first, [makeFile('a.txt')]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fired, 'the old region no longer reports drops').to.equal(0);
    dropWith(second, [makeFile('a.txt')]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fired).to.equal(1);

    zone.remove();
    const over = dragWith(second, 'dragover', [makeFile('a.txt')]);
    expect(over.defaultPrevented, 'a disconnected zone leaves the region alone').to.equal(false);
  });

  it('leaves a text drag into an input inside a large target native', async () => {
    const root = await fixture<HTMLElement>(html`
      <div><section id="text-region"><input id="field"></section><lr-drop-zone for="text-region"></lr-drop-zone></div>
    `);
    const zone = root.querySelector('lr-drop-zone') as LyraDropZone;
    await zone.updateComplete;
    const field = root.querySelector<HTMLElement>('#field')!;
    for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
      expect(dragWith(field, type, 'https://example.com').defaultPrevented, type).to.equal(false);
    }
    await zone.updateComplete;
    expect(zone.dragging).to.equal(false);
    expect(overlayOf(zone).hidden).to.equal(true);
    expect(dragWith(field, 'dragover', [makeFile('a.txt')]).defaultPrevented, 'a file drag is still claimed').to.equal(true);
  });

  it('keeps the overlay of a target taller than the viewport within the viewport while scrolling', async () => {
    const root = await fixture<HTMLElement>(html`
      <div><section id="tall-region" style="block-size: 300vh;">tall</section><lr-drop-zone for="tall-region"></lr-drop-zone></div>
    `);
    const zone = root.querySelector('lr-drop-zone') as LyraDropZone;
    const region = root.querySelector<HTMLElement>('#tall-region')!;
    const scroller = document.scrollingElement ?? document.documentElement;
    const viewportHeight = document.documentElement.clientHeight;
    const startScroll = scroller.scrollTop;
    try {
      await zone.updateComplete;
      dragEnterWith(region, [makeFile('a.txt')]);
      await zone.updateComplete;
      const overlay = overlayOf(zone);
      const text = zone.shadowRoot!.querySelector<HTMLElement>('[part="overlay-text"]')!;
      const inViewport = (): boolean => {
        const box = overlay.getBoundingClientRect();
        const message = text.getBoundingClientRect();
        return box.top >= -1 && box.bottom <= viewportHeight + 1
          && message.top >= 0 && message.bottom <= viewportHeight;
      };
      expect(inViewport(), 'clamped at dragenter').to.equal(true);
      expect(Math.round(overlay.getBoundingClientRect().top)).to.equal(Math.round(Math.max(0, region.getBoundingClientRect().top)));

      scroller.scrollTop = startScroll + viewportHeight;
      await waitUntil(() => Math.abs(overlay.getBoundingClientRect().top) < 1, 'the overlay was not re-measured on scroll');
      expect(inViewport(), 'clamped after scrolling').to.equal(true);
    } finally {
      scroller.scrollTop = startScroll;
    }
  });

  it('re-measures the overlay on resize during a drag', async () => {
    const root = await fixture<HTMLElement>(html`
      <div><section id="resize-region" style="block-size: 80px; inline-size: 200px;">region</section><lr-drop-zone for="resize-region"></lr-drop-zone></div>
    `);
    const zone = root.querySelector('lr-drop-zone') as LyraDropZone;
    const region = root.querySelector<HTMLElement>('#resize-region')!;
    await zone.updateComplete;
    dragEnterWith(region, [makeFile('a.txt')]);
    await zone.updateComplete;
    region.style.inlineSize = '260px';
    region.style.blockSize = '120px';
    window.dispatchEvent(new Event('resize'));
    expect(rounded(overlayOf(zone).getBoundingClientRect())).to.deep.equal(rounded(region.getBoundingClientRect()));
  });

  it('tracks viewport scroll and resize only while a targeted drag is active', async () => {
    const added: Array<{ type: string; listener: EventListenerOrEventListenerObject; capture: boolean }> = [];
    const removed: typeof added = [];
    const add = window.addEventListener;
    const remove = window.removeEventListener;
    const captureOf = (options?: boolean | AddEventListenerOptions | EventListenerOptions): boolean =>
      typeof options === 'boolean' ? options : Boolean(options?.capture);
    window.addEventListener = function (this: Window, type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
      if (type === 'scroll' || type === 'resize') {
        added.push({ type, listener, capture: captureOf(options) });
        if (typeof options === 'object') expect(options.passive, `${type} passive`).to.equal(true);
      }
      add.call(this, type, listener, options);
    } as typeof window.addEventListener;
    window.removeEventListener = function (this: Window, type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) {
      if (type === 'scroll' || type === 'resize') removed.push({ type, listener, capture: captureOf(options) });
      remove.call(this, type, listener, options);
    } as typeof window.removeEventListener;
    // Adds minus matching removes, so a listener re-added by a second drag counts again.
    const outstanding = (): number => {
      const pending = [...added];
      for (const gone of removed) {
        const index = pending.findIndex((entry) =>
          entry.type === gone.type && entry.listener === gone.listener && entry.capture === gone.capture);
        if (index >= 0) pending.splice(index, 1);
      }
      return pending.length;
    };
    try {
      const root = await fixture<HTMLElement>(html`
        <div><section id="track-region">region</section><lr-drop-zone for="track-region"></lr-drop-zone></div>
      `);
      const zone = root.querySelector('lr-drop-zone') as LyraDropZone;
      const region = root.querySelector<HTMLElement>('#track-region')!;
      await zone.updateComplete;
      expect(added.length, 'nothing tracked before a drag').to.equal(0);
      dragEnterWith(region, [makeFile('a.txt')]);
      await zone.updateComplete;
      expect(added.map((entry) => `${entry.type}:${entry.capture}`).sort()).to.deep.equal(['resize:false', 'scroll:true']);
      dragLeave(region);
      await zone.updateComplete;
      expect(outstanding(), 'removed when the drag ends').to.equal(0);

      dragEnterWith(region, [makeFile('a.txt')]);
      await zone.updateComplete;
      expect(outstanding()).to.equal(2);
      zone.remove();
      await zone.updateComplete;
      expect(outstanding(), 'removed on disconnect').to.equal(0);
    } finally {
      window.addEventListener = add;
      window.removeEventListener = remove;
    }
  });

  it('leaves the wrapper behavior unchanged while for and target are unset', async () => {
    const root = await fixture<HTMLElement>(html`
      <div><div id="unrelated">unrelated</div><lr-drop-zone><div>wrapped</div></lr-drop-zone></div>
    `);
    const zone = root.querySelector('lr-drop-zone') as LyraDropZone;
    expect(zone.for).to.equal('');
    expect(zone.target === null).to.equal(true);
    expect(getComputedStyle(zone).display).to.equal('block');
    const over = dragWith(root.querySelector<HTMLElement>('#unrelated')!, 'dragover', [makeFile('a.txt')]);
    expect(over.defaultPrevented).to.equal(false);
    dragEnterWith(base(zone), [makeFile('a.txt')]);
    await zone.updateComplete;
    expect(zone.dragging).to.equal(true);
    expect(overlayOf(zone).getAttribute('style') ?? '').to.equal('');
  });
});

it('keeps a long rejected file name inside a 320px RTL allocation with its list mirrored', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div dir="rtl" style="inline-size: 320px">
      <lr-drop-zone accept="image/*"><div style="min-block-size: 4rem">Region</div></lr-drop-zone>
    </div>
  `);
  const el = wrapper.querySelector('lr-drop-zone') as LyraDropZone;
  const event = oneEvent(el, 'lr-files');
  dropWith(base(el), [makeFile(`${'quarterly-installation-report-'.repeat(6)}final.txt`)]);
  await event;
  await el.updateComplete;
  const rejection = el.shadowRoot!.querySelector<HTMLElement>('[part="rejection"]');
  expect(rejection === null).to.equal(false);
  const list = rejection!.querySelector('ul')!;
  const item = rejection!.querySelector('li')!;
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  expect(rejection!.scrollWidth).to.be.at.most(rejection!.clientWidth);
  const listRect = list.getBoundingClientRect();
  const itemRect = item.getBoundingClientRect();
  expect(listRect.right - itemRect.right).to.be.greaterThan(1);
  expect(Math.abs(itemRect.left - listRect.left)).to.be.lessThan(1);
});

it('keeps the overlay up while the drag crosses into nested content, ending only on the last leave', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone><div class="outer"><p class="inner">region</p></div></lr-drop-zone>`);
  const outer = el.querySelector<HTMLElement>('.outer')!;
  const inner = el.querySelector<HTMLElement>('.inner')!;
  dragEnterWith(outer, [makeFile('a.txt')]);
  // Entering a child fires its dragenter before the parent's dragleave.
  dragEnterWith(inner, [makeFile('a.txt')]);
  outer.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect([el.dragging, el.matches(':state(dragging)')]).to.deep.equal([true, true]);
  inner.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect([el.dragging, el.matches(':state(dragging)')]).to.deep.equal([false, false]);
});

it('fades the overlay verdict only without a reduced-motion preference', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone accept="image/*"><div>region</div></lr-drop-zone>`);
  const overlay = el.shadowRoot!.querySelector<HTMLElement>('[part="overlay"]')!;
  const longest = (value: string): number =>
    Math.max(...value.split(',').map((entry) => Number.parseFloat(entry) || 0));
  try {
    await setReducedMotion('no-preference');
    expect(matchMedia('(prefers-reduced-motion: no-preference)').matches).to.equal(true);
    dragEnterWith(base(el), [makeFile('photo.png', 'image/png')]);
    await el.updateComplete;
    expect(longest(getComputedStyle(overlay).transitionDuration)).to.be.above(0.01);

    await setReducedMotion('reduce');
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(longest(getComputedStyle(overlay).transitionDuration)).to.be.below(0.01);
    // The verdict still lands at once with motion reduced.
    dragEnterWith(base(el), [makeFile('doc.pdf', 'application/pdf')]);
    await el.updateComplete;
    expect(overlay.dataset['dragState']).to.equal('reject');
    expect(overlay.hidden).to.equal(false);
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('animates its overlay paint through the shared interaction transition token', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone style="--lr-transition-interactive: opacity 2s"></lr-drop-zone>`);
  const overlay = el.shadowRoot!.querySelector<HTMLElement>('[part="overlay"]')!;
  expect([getComputedStyle(overlay).transitionProperty, getComputedStyle(overlay).transitionDuration]).to.deep.equal(['opacity', '2s']);
});

it('keeps the admitted MIME lists when the same mutated arrays are assigned again', async () => {
  const el = await fixture<LyraDropZone>(html`<lr-drop-zone></lr-drop-zone>`);
  const allowed = ['text/plain'], forbidden = ['text/csv'];
  el.allowedMimeTypes = allowed;
  el.forbiddenMimeTypes = forbidden;
  allowed.push('image/png');
  forbidden.push('image/gif');
  el.allowedMimeTypes = allowed;
  el.forbiddenMimeTypes = forbidden;
  expect([[...el.allowedMimeTypes], [...el.forbiddenMimeTypes]]).to.deep.equal([['text/plain'], ['text/csv']]);
  el.allowedMimeTypes = [...allowed];
  expect([...el.allowedMimeTypes]).to.deep.equal(['text/plain', 'image/png']);
});
