import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-terminal.js';
import type { LyraTerminal } from './terminal.class.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

function outputOf(el: LyraTerminal) {
  return (el as unknown as {
    output: { lines: { text: string; runs: { start: number; end: number }[] }[]; retainedCellCount: number };
  }).output;
}

it('stores a 20,000-character line as text and one style run', () => {
  const el = document.createElement('lr-terminal') as LyraTerminal;
  el.write('x'.repeat(20000));
  const line = outputOf(el).lines[0]!;
  expect(line.text?.length).to.equal(20000);
  expect(line.runs.length).to.equal(1);
  recordScaleMeasurement('lr-terminal', 'plain-line@20000', { styleRuns: line.runs.length });
});

it('keeps 250,000 ordinary output characters within the raised retention ceiling', () => {
  const el = document.createElement('lr-terminal') as LyraTerminal;
  el.write(Array(2500).fill('x'.repeat(100)).join('\n'));
  const text = el.getPlainText();
  expect(text.split('\n').length).to.equal(2500);
  recordScaleMeasurement('lr-terminal', 'retention@250000', { retainedLines: text.split('\n').length });
});

it('preserves the virtual row renderer across unrelated updates', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal .content=${Array(1000).fill('line').join('\n')}></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as unknown as { renderItem: unknown };
  const render = list.renderItem;
  el.downloadable = true;
  await el.updateComplete;
  expect(list.renderItem === render).to.equal(true);
});

it('signals truncation of write and content input', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
  const notices: unknown[] = [];
  el.addEventListener('lr-overflow', event => notices.push((event as CustomEvent).detail));
  el.write('x'.repeat(20001));
  expect(notices.length).to.equal(1);
  el.content = 'y'.repeat(1000001);
  await el.updateComplete;
  expect(notices.length).to.equal(2);
});

it('keeps scalar cursor positions and style runs aligned through overwrite, tabs and erasure', () => {
  const el = document.createElement('lr-terminal') as LyraTerminal;
  el.write('\u001b[31m😀ab\u001b[0m\rX');
  expect(el.getPlainText()).to.equal('Xab');
  el.write('\b😀\tY');
  expect(el.getPlainText()).to.equal('😀ab     Y');
  el.write('\r\u001b[1K');
  expect(el.getPlainText()).to.equal(' ab     Y');
  el.write('\u001b[2KZ');
  expect(el.getPlainText()).to.equal('Z');
  const line = outputOf(el).lines[0]!;
  expect(line.runs.map(run => line.text.slice(run.start, run.end)).join('')).to.equal('Z');
});

it('enforces the 2,000,000-character total while reporting dropped lines', () => {
  const el = document.createElement('lr-terminal') as LyraTerminal;
  el.maxScrollback = 10000;
  let dropped = 0;
  el.addEventListener('lr-overflow', event => { dropped += (event as CustomEvent<{linesDropped: number}>).detail.linesDropped; });
  for (let i = 0; i < 3; i++) el.write(`${'x'.repeat(20000)}\n`.repeat(40));
  const retained = outputOf(el).retainedCellCount;
  expect(retained).to.equal(2000000);
  expect(dropped).to.equal(20);
});

it('reuses the 10,000-match line set on unrelated renders', () => {
  const el = document.createElement('lr-terminal') as LyraTerminal;
  const probe = el as unknown as {searchMatches: {lineNumber: number}[]; matchedLineNumbers(): Set<number>};
  probe.searchMatches = Array.from({length:10000}, (_, i) => ({lineNumber:i+1}));
  const first = probe.matchedLineNumbers();
  let replacements = 0;
  for (let i = 0; i < 100; i++) if (probe.matchedLineNumbers() !== first) replacements++;
  expect(replacements).to.equal(0);
  recordScaleMeasurement('lr-terminal', 'match-set@10000', {replacements});
});

it('paints and clears search markers when explicit refresh coalesces with named changes', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal content="match"></lr-terminal>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {updateComplete: Promise<boolean>};
  const seam = el as unknown as {scrollTargetLineNumber: number};
  seam.scrollTargetLineNumber = 1;
  el.follow = true;
  await el.updateComplete;
  await list.updateComplete;
  await el.search('match');
  await list.updateComplete;
  expect(list.shadowRoot!.querySelectorAll('[data-match]').length).to.equal(1);
  el.downloadable = true;
  el.clearSearch();
  await el.updateComplete;
  await list.updateComplete;
  expect(list.shadowRoot!.querySelectorAll('[data-match]').length).to.equal(0);
});

it('resolves 10,000 full-range highlights over a full buffer without re-walking covered lines', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal max-scrollback="10000"></lr-terminal>`);
  el.write(Array.from({ length: 10_000 }, (_, index) => `line ${index}`).join('\n'));
  el.highlights = Array.from({ length: 10_000 }, (_, index) => ({
    id: `h${index}`, anchor: { kind: 'line-range' as const, start: 1, end: 1_000_000_000 },
  }));
  await el.updateComplete;
  type Resolved = { perLine: Map<number, { id: string }>; owners: Map<{ id: string }, number> };
  const resolve = (): Resolved => (el as unknown as { resolvedHighlightLines(): Resolved }).resolvedHighlightLines();
  let resolved = resolve();
  for (let pass = 0; pass < 9; pass += 1) resolved = resolve();
  expect(resolved.perLine.size).to.equal(10_000);
  expect([...resolved.perLine.values()].every(highlight => highlight.id === 'h0')).to.equal(true);
  expect([...resolved.owners].map(([highlight, line]) => [highlight.id, line])).to.deep.equal([['h0', 1]]);
});

describe('content that only grew', () => {
  type Parser = { output: { ansiParser: { push(chunk: string): unknown } } };
  function countParsed(el: LyraTerminal): () => number {
    const { ansiParser } = (el as unknown as Parser).output;
    const push = ansiParser.push.bind(ansiParser);
    let parsed = 0;
    ansiParser.push = (chunk) => { parsed += chunk.length; return push(chunk); };
    return () => parsed;
  }
  const lines = (el: LyraTerminal): unknown => outputOf(el).lines;

  it('reads each piece of a bound log once', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
    const parsed = countParsed(el);
    let log = '';
    for (let index = 0; index < 40; index += 1) {
      log += `line ${index}\n`;
      el.content = log;
      await el.updateComplete;
    }
    expect(parsed()).to.equal(log.length);
    expect(el.getPlainText()).to.equal(log);
  });

  it('shows the same lines as the whole text, wherever the pieces are cut', async () => {
    const whole = 'a\x1b[1;31mred\x1b[0m\r\nb\u{1F600}c\x1b]0;title\x07\tend\rX\x1b[Ky\n\x1b[4munder';
    const direct = await fixture<LyraTerminal>(html`<lr-terminal .content=${whole}></lr-terminal>`);
    for (let cut = 1; cut < whole.length; cut += 1) {
      const el = await fixture<LyraTerminal>(html`<lr-terminal .content=${whole.slice(0, cut)}></lr-terminal>`);
      el.content = whole;
      await el.updateComplete;
      expect(lines(el), `cut at ${cut}`).to.deep.equal(lines(direct));
    }
  });

  it('starts anew when the text differs, or something else was written, cleared or trimmed since', async () => {
    const changes: Record<string, (el: LyraTerminal) => void> = {
      'other text': () => {},
      write: (el) => el.write('extra'),
      clear: (el) => el.clear(),
      'a smaller limit and back': (el) => { el.maxScrollback = 1; el.scrollToBottom(); el.maxScrollback = 5000; },
      'a larger limit': (el) => { el.maxScrollback = 6000; },
    };
    for (const [name, change] of Object.entries(changes)) {
      const el = await fixture<LyraTerminal>(html`<lr-terminal .content=${'one\ntwo'}></lr-terminal>`);
      change(el);
      const next = name === 'other text' ? 'one\nTWO\nthree' : 'one\ntwo\nthree';
      const parsed = countParsed(el);
      el.content = next;
      await el.updateComplete;
      expect(el.getPlainText(), name).to.equal(next);
      expect(parsed(), name).to.equal(next.length);
    }
  });

  it('keeps an active search and counts the new matches', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal .content=${'hit\n'}></lr-terminal>`);
    await el.search('hit');
    const counts: number[] = [];
    el.addEventListener('lr-search-change', (event) => counts.push(event.detail.matchCount));
    el.content = 'hit\nhit\n';
    await el.updateComplete;
    expect(counts).to.deep.equal([2]);
  });
});
