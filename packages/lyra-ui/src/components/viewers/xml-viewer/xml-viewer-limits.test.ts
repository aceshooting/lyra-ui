import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import type { LyraXmlViewer } from './xml-viewer.class.js';
import '../../lr-xml-viewer.js';

type Limits = { maxNodes: number; maxRows: number; maxBytes: number };
it('defaults XML ceilings and applies reduced node and row limits', async () => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
  const limits = el as unknown as Limits;
  expect([limits.maxNodes, limits.maxRows, limits.maxBytes]).to.deep.equal([50000, 5000, 26214400]);
  limits.maxRows = 3;
  el.xml = '<root><a/><b/><c/><d/></root>';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(3);
  expect(el.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);
  limits.maxNodes = 2;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
});
it('checks the configured byte budget before invoking the inline XML parser', async () => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
  (el as unknown as Limits).maxBytes = 8;
  await el.updateComplete;
  const original = DOMParser.prototype.parseFromString;
  let calls = 0;
  DOMParser.prototype.parseFromString = function (...args) { calls++; return Reflect.apply(original, this, args); };
  try {
    el.xml = '<root>too much</root>';
    await el.updateComplete;
    expect(calls).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
  } finally { DOMParser.prototype.parseFromString = original; }
});
it('renders at most 256 attributes per element row and counts the rest', async () => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
  const attributes = Array.from({ length: 260 }, (_, index) => `a${index}="v"`).join(' ');
  el.xml = `<root ${attributes}><child x="1"/></root>`;
  await el.updateComplete;
  const row = el.shadowRoot!.querySelector('[part~="node"]')!;
  expect(row.querySelectorAll('[part="attribute"]').length).to.equal(256);
  expect(row.querySelector('[part="attribute-more"]')?.textContent?.trim()).to.equal('+4');
  expect(el.shadowRoot!.querySelectorAll('[part="attribute-more"]').length).to.equal(1);
});
it('measures inline XML without encoding it, counting a lone surrogate as three bytes', async () => {
  const original = TextEncoder.prototype.encode;
  let encodes = 0;
  TextEncoder.prototype.encode = function (this: TextEncoder, input?: string) { encodes++; return original.call(this, input); };
  try {
    // <r></r> is 7 bytes; a lone surrogate adds 3, an astral character 4 and an accented letter 2.
    const xml = '<r>\ud800\u{1f600}é</r>';
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
    const parse = DOMParser.prototype.parseFromString;
    let parses = 0;
    DOMParser.prototype.parseFromString = function (...args) { parses++; return Reflect.apply(parse, this, args); };
    try {
      for (const [maxBytes, expected] of [[15, 0], [16, 1]] as const) {
        el.xml = undefined;
        (el as unknown as Limits).maxBytes = maxBytes;
        await el.updateComplete;
        parses = 0;
        el.xml = xml;
        await el.updateComplete;
        expect(parses, `${maxBytes} bytes`).to.equal(expected);
      }
    } finally { DOMParser.prototype.parseFromString = parse; }
    expect(encodes).to.equal(0);
  } finally { TextEncoder.prototype.encode = original; }
});
it('does not count a fetched document again once its stream is byte-bounded', async () => {
  // One invalid byte decodes to U+FFFD, which re-encodes as three: the response itself is in budget.
  const bytes = new Uint8Array([...new TextEncoder().encode('<r>'), 0xff, ...new TextEncoder().encode('</r>')]);
  const originalFetch = window.fetch;
  window.fetch = (() => Promise.resolve(new Response(bytes))) as typeof fetch;
  try {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
    (el as unknown as Limits).maxBytes = bytes.byteLength;
    await el.updateComplete;
    const loaded = oneEvent(el, 'lr-load');
    el.src = 'https://example.test/a.xml';
    await loaded;
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  } finally { window.fetch = originalFetch; }
});
