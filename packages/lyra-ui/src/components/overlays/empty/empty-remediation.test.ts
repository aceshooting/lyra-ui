import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-empty.js';
import type { LyraEmpty } from '../../lr-empty.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

for (const property of ['heading', 'description'] as const) {
  it(`safely removes ${property} and recovers later text`, async () => {
    const el = await fixture<LyraEmpty>(html`<lr-empty></lr-empty>`);
    el.setAttribute(property, 'Original');
    await el.updateComplete;
    const part = () => el.shadowRoot!.querySelector<HTMLElement>(`[part="${property}"]`)!;
    expect(part().hidden).to.be.false;
    el.removeAttribute(property);
    await el.updateComplete;
    expect(el[property] === null).to.be.true;
    expect(part().hidden).to.be.true;
    el.setAttribute(property, '');
    await el.updateComplete;
    expect(el[property]).to.equal('');
    expect(part().hidden).to.be.true;
    el.setAttribute(property, 'Restored');
    await el.updateComplete;
    expect(part().hidden).to.be.false;
    expect(part().textContent?.trim()).to.equal('Restored');
  });
}

it('focuses a slotted heading created in another document realm', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Heading realm"></iframe>`);
  const heading = frame.contentDocument!.createElement('h2');
  heading.slot = 'heading';
  heading.textContent = 'Foreign heading';
  const el = await fixture<LyraEmpty>(html`<lr-empty></lr-empty>`);
  el.append(heading);
  await waitUntil(() => !el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!.hidden, 'the slotted heading renders');
  const focused = el.focusHeading();
  expect([focused, document.activeElement === heading]).to.deep.equal([true, true]);
});

it('renders no template indentation under an inherited preserving white-space', async () => {
  const el = await fixture<LyraEmpty>(html`<lr-empty heading="Nothing here" description="Try again" style="white-space: pre-wrap"
    ><button slot="actions">Retry</button></lr-empty
  >`);
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
});

it('re-homes its announcement sink and slot observer on document adoption', async () => {
  const SINK = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`;
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Empty realm"></iframe>`);
  const frameDoc = frame.contentDocument!;
  const el = await fixture<LyraEmpty>(html`<lr-empty><span slot="heading">Initial</span></lr-empty>`);
  await el.updateComplete;
  await Promise.resolve();
  expect(document.querySelector(SINK) !== null).to.equal(true);

  // Direct adoptedCallback while connected re-homes the sink to the new ownerDocument.
  Object.defineProperty(el, 'ownerDocument', { value: frameDoc, configurable: true });
  try {
    el.adoptedCallback();
    expect(document.querySelector(SINK) === null).to.equal(true);
    expect(frameDoc.querySelector(SINK) !== null).to.equal(true);
  } finally {
    Reflect.deleteProperty(el, 'ownerDocument');
    el.adoptedCallback();
  }

  // Real adoption into the iframe routes later slotted heading mutations to the iframe sink.
  frameDoc.body.append(frameDoc.adoptNode(el));
  try {
    await el.updateComplete;
    await Promise.resolve();
    const heading = el.querySelector('span')!;
    heading.textContent = 'Updated in frame';
    await waitUntil(
      () => (frameDoc.querySelector(SINK)?.textContent ?? '').includes('Updated in frame'),
      'adopted empty announces slotted mutations in its new document',
    );
    expect(document.querySelector(SINK) === null).to.equal(true);
  } finally {
    el.remove();
  }
});
