import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-tool-timeline.js';
import '../../lr-tool-approval-dialog.js';
import type { LyraToolTimeline, ToolTimelineEntry } from '../../lr-tool-timeline.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { entriesEl, entryAt, resultViewIn, openEntry, makeEntry } from '../../../../test/tool-timeline-fixtures.js';

it('uses prototype-safe redaction clones', async () => {
  const args = JSON.parse('{"safe":"yes","__proto__":{"secret":"value"}}') as Record<string, unknown>;
  const entry = makeEntry({ args, redactedFields: ['args.safe'] });
  const el = (await fixture(html`<lr-tool-timeline .entries=${[entry]}></lr-tool-timeline>`)) as LyraToolTimeline;
  const details = entryAt(el).querySelector('lr-details') as HTMLElement & { open: boolean };
  details.open = true;
  details.dispatchEvent(new CustomEvent('lr-toggle', { detail: { expanded: true }, bubbles: true, composed: true }));
  await el.updateComplete;
  const view = resultViewIn(entriesEl(el)[0]);
  expect(Object.getPrototypeOf(view.args)).to.equal(null);
  expect((view.args as Record<string, unknown>)['secret']).to.be.undefined;
});

it('does not mount heavy result views until an entry is disclosed', async () => {
  const entries = Array.from({ length: 100 }, (_, index) => makeEntry({ id: `call-${index}` }));
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(el.shadowRoot!.querySelectorAll('lr-tool-result-view')).to.have.lengthOf(0);
});

for (const { change, sources, needed } of [
  { change: 'all entries disappear', sources: [], needed: false },
  { change: 'another source reuses the call id', sources: ['other'], needed: false },
  { change: 'one disclosed result remains', sources: ['second'], needed: true },
]) {
  it(`checks the current entries before announcing a result load failure when ${change}`, async () => {
    const entry = (sourceKey: string) => makeEntry({ id: 'read', sourceKey });
    const message = 'Result view unavailable';
    const el = await fixture<LyraToolTimeline>(html`
      <lr-tool-timeline .entries=${['first', 'second'].map(entry)}
        .strings=${{ toolTimelineLoadError: message }}></lr-tool-timeline>
    `);
    let rejectLoad!: (error: Error) => void;
    const loader = el as unknown as { loadSurface(kind: 'result' | 'approval'): Promise<unknown> };
    loader.loadSurface = () => new Promise((_, reject) => { rejectLoad = reject; });
    for (const row of entriesEl(el)) row.querySelector('lr-details')!.shadowRoot!.querySelector('summary')!.click();
    // updateComplete waits for the import too. The two rendered results show that both disclosures reached the timeline.
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="entry-result"]').length === 2);

    // Queue the rejection handler before Lit's update, but replace the entries before either runs.
    rejectLoad(new Error('offline'));
    el.entries = sources.map(entry);
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="load-error"]').length).to.equal(needed ? 1 : 0);
    expect(sinkTexts('assertive').filter(text => text === message)).to.deep.equal(needed ? [message] : []);
  });
}

it('defers opaque payload traversal until disclosure and does not re-read it afterwards', async () => {
  let ownKeyReads = 0;
  const args = new Proxy({ secret: 'hidden', visible: 'ok' }, {
    ownKeys(target) {
      ownKeyReads++;
      return Reflect.ownKeys(target);
    },
  });
  const entry = makeEntry({ args, redactedFields: ['args.secret'] });
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[entry]}></lr-tool-timeline>
  `);

  expect(ownKeyReads).to.equal(0);
  expect(el.shadowRoot!.querySelector('lr-tool-result-view') === null).to.be.true;
  expect(resultViewIn(await openEntry(el)).args).to.deep.equal({ secret: 'Value hidden', visible: 'ok' });
  const readsAfterOpen = ownKeyReads;
  expect(readsAfterOpen).to.equal(1);

  el.approvalReadonly = true;
  await el.updateComplete;
  expect(ownKeyReads).to.equal(readsAfterOpen);
});

it('fails redaction closed at path, depth, and node ceilings without throwing', async () => {
  const tooManyPaths = Array.from({ length: 101 }, (_, index) => `args.field-${index}`);
  const deepPath = `args.${Array.from({ length: 65 }, () => 'child').join('.')}`;
  const wide = Object.fromEntries(Array.from({ length: 10_001 }, (_, index) => [`field-${index}`, index]));
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[
      makeEntry({ id: 'paths', args: { visible: 'sensitive' }, redactedFields: tooManyPaths }),
      makeEntry({ id: 'depth', args: { child: { visible: 'sensitive' } }, redactedFields: [deepPath] }),
      makeEntry({ id: 'nodes', args: wide, redactedFields: ['args.field-10000'] }),
    ]}></lr-tool-timeline>
  `);

  expect(resultViewIn(await openEntry(el, 0)).args).to.equal('Value hidden');
  expect(resultViewIn(await openEntry(el, 1)).args).to.equal('Value hidden');
  expect(resultViewIn(await openEntry(el, 2)).args).to.equal('Value hidden');
});

it('composes lr-tool-result-view per entry, wiring tool-name/args/result', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ args: { query: 'x' }, result: { count: 3 } }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const view = resultViewIn(await openEntry(el));
  expect(view.toolName).to.equal('web_search');
  expect(view.args).to.deep.equal({ query: 'x' });
  expect(view.result).to.deep.equal({ count: 3 });
});

it('redacts top-level and nested fields named in redactedFields with the localized placeholder, leaving other fields intact', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({
      args: { apiKey: 'sk-secret', query: 'ok' },
      result: { rows: [{ ssn: '000-00-0000', name: 'ok' }] },
      redactedFields: ['args.apiKey', 'result.rows.0.ssn'],
    }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const view = resultViewIn(await openEntry(el));
  expect(view.args).to.deep.equal({ apiKey: 'Value hidden', query: 'ok' });
  expect(view.result).to.deep.equal({ rows: [{ ssn: 'Value hidden', name: 'ok' }] });
  expect(entryAt(el).querySelector('[part="entry-redacted-indicator"]')).to.exist;
});

it('exposes localized redaction state text while hiding only the decorative glyph', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline
      .entries=${[makeEntry({ redactedFields: ['args.secret'] })]}
      .strings=${{ envListValueHidden: 'Sensitive fields hidden' }}
    ></lr-tool-timeline>
  `);
  const indicator = entriesEl(el)[0]!.querySelector<HTMLElement>('[part="entry-redacted-indicator"]')!;
  expect(indicator.hasAttribute('aria-hidden')).to.be.false;
  expect(indicator.querySelector('[aria-hidden="true"]')).to.exist;
  expect(indicator.textContent).to.contain('Sensitive fields hidden');
});

it('renders no redacted-indicator and leaves args/result untouched when redactedFields is unset', async () => {
  const entries: ToolTimelineEntry[] = [makeEntry({ args: { query: 'ok' }, result: { count: 1 } })];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const row = await openEntry(el);
  expect((row.querySelector('[part="entry-redacted-indicator"]')) == null).to.be.true;
  expect(resultViewIn(row).args).to.deep.equal({ query: 'ok' });
});

it('a dangling redaction path is a no-op rather than throwing, and does not affect unrelated fields', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ args: { query: 'ok' }, redactedFields: ['args.doesNotExist.deeper'] }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(resultViewIn(await openEntry(el)).args).to.deep.equal({ query: 'ok' });
});

it('contains details lifecycle events and translates renderer failures with entry identity', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[
      makeEntry({ id: 'first', sourceKey: 'run-a' }),
      makeEntry({ id: 'second', sourceKey: 'run-a' }),
    ]}></lr-tool-timeline>
  `);
  let rawShows = 0;
  let rawErrors = 0;
  el.addEventListener('lr-show', () => rawShows++);
  el.addEventListener('lr-render-error', () => rawErrors++);
  const second = await openEntry(el, 1);
  expect(rawShows).to.equal(0);

  const correlated = oneEvent(el, 'lr-tool-render-error');
  second.querySelector('lr-tool-result-view')!.dispatchEvent(new CustomEvent('lr-render-error', {
    bubbles: true,
    composed: true,
    detail: { toolName: 'web_search', error: 'failed' },
  }));
  expect((await correlated).detail).to.deep.equal({
    invocationId: 'second',
    sourceKey: 'run-a',
    toolName: 'web_search',
    error: 'failed',
  });
  expect(rawErrors).to.equal(0);
});

it('honors a `.strings` override for the reused "envListValueHidden" redaction placeholder', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ args: { apiKey: 'secret' }, redactedFields: ['args.apiKey'] }),
  ];
  const el = (await fixture(
    html`<lr-tool-timeline .entries=${entries} .strings=${{ envListValueHidden: 'Masqué' }}></lr-tool-timeline>`,
  )) as LyraToolTimeline;
  expect(resultViewIn(await openEntry(el)).args).to.deep.equal({ apiKey: 'Masqué' });
});

it('forgets a closed details disclosure and keeps it closed after rerender', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[makeEntry()]}></lr-tool-timeline>
  `);
  await openEntry(el);
  const details = entriesEl(el)[0]!.querySelector('lr-details') as HTMLElement & { open: boolean };
  expect(details.open).to.equal(true);

  details.dispatchEvent(new CustomEvent('lr-toggle', {
    detail: { expanded: false },
    bubbles: true,
    composed: true,
  }));
  await el.updateComplete;

  expect((entriesEl(el)[0]!.querySelector('lr-details') as HTMLElement & { open: boolean }).open)
    .to.equal(false);
});

it('redacts a top-level error before rendering expanded details', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline
      .entries=${[makeEntry({ error: 'private failure', redactedFields: ['error'] })]}
    ></lr-tool-timeline>
  `);
  const row = await openEntry(el);

  expect(row.querySelector('[part="entry-error"]')!.textContent).to.equal('Value hidden');
});
