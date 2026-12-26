import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../test/announcements.js';
import '../lr-callout.js';
import '../lr-chip.js';
import '../lr-empty.js';
import type { LyraCallout } from '../lr-callout.js';
import type { LyraChip } from '../lr-chip.js';
import type { LyraEmpty } from '../lr-empty.js';

// Lit renders `Files (${3})` as three text nodes; names and announcements must not space them out.
it('names a chip remove button with the phrase the page shows', async () => {
  const el = await fixture<LyraChip>(html`<lr-chip removable>Files (${3})</lr-chip>`);
  await el.updateComplete;
  const label = (): string => el.shadowRoot!.querySelector('[part="remove-button"]')?.getAttribute('aria-label') ?? '';
  await waitUntil(() => label().includes('Files'), 'named');
  expect(label()).to.contain('Files (3)');
});

for (const [name, template] of [
  ['lr-callout', html`<lr-callout announce>Files (${3})</lr-callout>`],
  ['lr-empty', html`<lr-empty announce><span slot="heading">Files (${3})</span></lr-empty>`],
] as const) {
  it(`announces the phrase the page shows from ${name}`, async () => {
    const before = sinkTexts('polite').length;
    await fixture<LyraCallout | LyraEmpty>(template);
    const added = (): string[] => sinkTexts('polite').slice(before);
    await waitUntil(() => added().length > 0 && added().some((text) => text.includes('Files')), 'announced');
    expect(added().filter((text) => text.includes('Files'))).to.deep.equal(['Files (3)']);
  });
}
