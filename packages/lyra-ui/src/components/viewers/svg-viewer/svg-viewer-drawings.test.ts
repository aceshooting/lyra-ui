import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-svg-viewer.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import type { LyraSvgViewer } from '../../lr-svg-viewer.js';
import { findDocumentRenderer } from '../document-viewer/registry.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { COLOR_DIB, emfStretch } from '../../../../test/metafile-fixtures.js';
import { buildEmf, buildVsdx, buildWmf, emfRecord, longs, visioCells, wmfRecord } from '../../../../test/legacy-office-fixtures.js';

async function load(name: string, bytes: Uint8Array, event = 'lr-load'): Promise<LyraSvgViewer> {
  const original = window.fetch;
  window.fetch = (() => Promise.resolve(new Response(bytes.slice()))) as typeof window.fetch;
  try {
    const el = await fixture<LyraSvgViewer>(html`<lr-svg-viewer name="Drawing"></lr-svg-viewer>`);
    const settled = oneEvent(el, event);
    el.src = `https://example.test/${name}`;
    await settled;
    await el.updateComplete;
    return el;
  } finally {
    window.fetch = original;
  }
}

const emf = buildEmf([emfRecord(43, longs(0, 0, 50, 25))]);
const samples: readonly (readonly [string, Uint8Array])[] = [
  ['a.emf', emf],
  ['a.wmf', buildWmf([wmfRecord(0x041b, 20, 30, 10, 5)])],
  ['a.vsdx', new Uint8Array(buildVsdx({ pages: [{ shapes: `<Shape ID="1">${visioCells({ PinX: 1, PinY: 1 })}<Text>Step</Text></Shape>` }] }))],
];

for (const [name, bytes] of samples) {
  it(`draws ${name} as inline SVG`, async () => {
    const el = await load(name, bytes);
    const svg = el.shadowRoot!.querySelector('[part="svg"] > svg')!;
    expect(svg.childElementCount).to.equal(2);
    const box = svg.getBoundingClientRect();
    expect(box.width > 0 && box.height > 0).to.equal(true);
    await expect(el).to.be.accessible();
  });
}

it('shows an SVG document saved as UTF-16', async () => {
  const markup = '\ufeff<?xml version="1.0" encoding="UTF-16"?><svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><text>\u00e9</text></svg>';
  const units = Uint16Array.from(markup, (character) => character.charCodeAt(0));
  const el = await load('a.svg', new Uint8Array(units.buffer));
  expect(el.shadowRoot!.querySelector('[part="svg"] > svg > text')?.textContent).to.equal('\u00e9');
});

it('recognises a drawing by its bytes when the name does not announce it', async () => {
  const el = await load('download', emf);
  expect(el.shadowRoot!.querySelectorAll('[part="svg"] > svg > path').length).to.equal(1);
});

it('shows the bitmap of a metafile that holds nothing else', async () => {
  const el = await load('a.emf', buildEmf([emfStretch(COLOR_DIB, [0, 0, 50, 25], [0, 0, 2, 2])]));
  const image = el.shadowRoot!.querySelector<SVGImageElement>('[part="svg"] > svg > image')!;
  expect(image.getAttribute('href')?.startsWith('data:image/png;base64,')).to.equal(true);
  const box = image.getBoundingClientRect();
  expect(box.width > 0 && box.height > 0).to.equal(true);
});

it('shows the localized error for a damaged drawing', async () => {
  const el = await load('a.emf', emf.slice(0, 100), 'lr-render-error');
  const error = el.shadowRoot!.querySelector('[part="error"]')?.textContent.trim() ?? '';
  expect(error).to.not.equal('');
  expect(error).to.not.contain('binary');
});

it('registers the drawing types with the document viewer', () => {
  const src = 'https://example.test/file';
  for (const file of [{ name: 'x', mimeType: 'image/x-wmf' }, { name: 'plan.VSDX', mimeType: '' }, { name: 'a.emf', mimeType: '' }]) {
    expect(findDocumentRenderer({ ...file, src })?.capabilities?.anchors, file.name).to.deep.equal(['region']);
  }
});

it('draws an unannounced drawing without the sanitizer peer, which SVG still needs', async () => {
  expectDevWarning('lyra-dompurify-unavailable');
  __setDompurifyImporterForTesting(() => Promise.reject(new Error('not installed')));
  try {
    for (const [, bytes] of samples) {
      const el = await load('download', bytes);
      expect(el.shadowRoot!.querySelectorAll('[part="svg"] > svg').length).to.equal(1);
    }
    const el = await load('download', new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'lr-render-error');
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
  } finally {
    __setDompurifyImporterForTesting();
  }
});
