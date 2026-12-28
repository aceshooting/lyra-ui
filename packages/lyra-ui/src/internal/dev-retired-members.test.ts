import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { captureKeyedWarnings } from '../../test/expected-dev-warnings.js';
import { warnRetiredListener } from './dev-retired-members.js';
import type { LyraElement } from './lyra-element.js';
import '../components/lr-chip.js';
import '../components/lr-chip-group.js';
import '../components/lr-eval-dataset.js';
import '../components/lr-log-viewer.js';
import '../components/lr-thread-list.js';
import '../components/lr-tour.js';
import type { LyraChip } from '../components/lr-chip.js';

const retired = (run: () => unknown) =>
  captureKeyedWarnings({ captures: key => key.startsWith('lyra-retired:') }, run);

for (const [tag, type, replacement] of [
  ['lr-chip', 'lr-chip-change', 'lr-change'],
  ['lr-tour', 'lr-tour-end-request', 'lr-close-request'],
  ['lr-log-viewer', 'lr-log-copy', 'lr-copy-error'],
  ['lr-log-viewer', 'lr-log-export', 'lr-export-request'],
] as const) {
  it(`names the replacement once when ${tag} gets a listener for ${type}`, async () => {
    const el = document.createElement(tag);
    const warnings = await retired(() => {
      el.addEventListener(type, () => {});
      el.addEventListener(type, () => {});
      el.addEventListener(replacement, () => {});
    });
    expect(warnings.map(({ key }) => key)).to.deep.equal([`lyra-retired:${tag}:event:${type}`]);
    expect(String(warnings[0]!.args[0])).to.include(replacement);
  });
}

it('stays silent about an event named like an Object member', async () => {
  const warnings = await retired(() => document.createElement('lr-tour').addEventListener('constructor', () => {}));
  expect(warnings).to.have.length(0);
});

it('knows every event the migration ledger lists as removed in this major', async () => {
  const ledger = (await import(new URL('../../scripts/fixtures/lyra-renames.json', import.meta.url).href) as {
    default: { profiles: { origin: string; retiredEvents: { tag: string; event: string; replacement: string }[] }[] };
  }).default;
  const events = ledger.profiles.find(({ origin }) => origin === 'lyra-v38')!.retiredEvents
    // Icons and images inside those elements still send an lr-error through them.
    .filter(({ event }) => event !== 'lr-error');
  expect(events.length).to.be.greaterThan(40);
  const warnings = await retired(() => {
    for (const { tag, event } of events) warnRetiredListener({ localName: tag } as Element, event);
  });
  const missing = events.filter(({ tag, event, replacement }) => !warnings.some(({ key, args }) =>
    key === `lyra-retired:${tag}:event:${event}` && String(args[0]).includes(replacement)));
  expect(missing.map(({ tag, event }) => `${tag} ${event}`)).to.deep.equal([]);
});

it('reports a write to the removed sourcePage before and after connection, and does not apply it', async () => {
  for (const [tag, connected] of [['lr-eval-dataset', false], ['lr-thread-list', true]] as const) {
    const el = document.createElement(tag) as LyraElement & { sourcePage?: number; sourcePageNumber: number };
    const warnings = await retired(async () => {
      if (connected) {
        document.body.append(el);
        await el.updateComplete;
      }
      el.sourcePage = 3;
      if (!connected) document.body.append(el);
      el.requestUpdate();
      await el.updateComplete;
    });
    expect(warnings.map(({ key }) => key)).to.deep.equal([`lyra-retired:${tag}:property:sourcePage`]);
    expect(String(warnings[0]!.args[0])).to.include('sourcePageNumber, which starts at 1');
    expect([el.sourcePage, el.sourcePageNumber]).to.deep.equal([3, 1]);
    el.remove();
  }
});

it('names the new attribute, once, for the removed source-page attribute', async () => {
  const warnings = await captureKeyedWarnings({ captures: key => /^lyra-(?:retired|unknown-attribute):lr-thread-list:/.test(key) }, async () => {
    for (let i = 0; i < 2; i++) await fixture(html`<lr-thread-list source-page="3"></lr-thread-list>`);
  });
  expect(warnings.map(({ key }) => key)).to.deep.equal(['lyra-retired:lr-thread-list:attribute:source-page']);
  expect(String(warnings[0]!.args[0])).to.include('source-page-number, which starts at 1');
});

it('leaves the removed sourcePage out of the element, so feature detection answers as in production', async () => {
  const el = await fixture<LyraElement>(html`<lr-thread-list></lr-thread-list>`);
  await el.updateComplete;
  expect('sourcePage' in el).to.equal(false);
  expect('sourcePageNumber' in el).to.equal(true);
});

it('lets one lr-change leave a chip group: its own for managed chips, the chip event otherwise', async () => {
  for (const [selection, expected] of [['multiple', 'LR-CHIP-GROUP'], ['none', 'LR-CHIP']] as const) {
    const group = await fixture<HTMLElement>(html`<lr-chip-group selection=${selection}>
      <lr-chip toggleable value="a">A</lr-chip><lr-chip toggleable value="b">B</lr-chip></lr-chip-group>`);
    const chip = group.querySelector('lr-chip') as LyraChip;
    await chip.updateComplete;
    const seen: string[] = [];
    group.addEventListener('lr-change', event => seen.push((event.target as Element).tagName));
    const changed = oneEvent(group, 'lr-change');
    chip.shadowRoot!.querySelector<HTMLButtonElement>('[part~="toggle-button"]')!.click();
    await changed;
    await chip.updateComplete;
    expect(seen, selection).to.deep.equal([expected]);
  }
});
