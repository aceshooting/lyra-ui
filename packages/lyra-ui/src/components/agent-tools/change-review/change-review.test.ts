import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-change-review.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import type { ChangeReviewFile, LyraChangeReview } from './change-review.class.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { sinkTexts } from '../../../../test/announcements.js';

const files: readonly ChangeReviewFile[] = [{ id: 'file', path: 'src/example.ts', hunks: [
  { id: 'hunk', before: 'old value', after: 'new value' },
] }];

describe('lr-change-review', () => {
  it('renders an accessible populated review with the English fallback', async () => {
    const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${files}></lr-change-review>`);
    expect(el.shadowRoot!.textContent).to.include('Review changes');
    expect(el.shadowRoot!.querySelectorAll('lr-diff-view').length).to.equal(1);
    await expect(el).to.be.accessible();
  });

  it('requests controlled hunk decisions with exact identities and no mutation', async () => {
    const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${files}></lr-change-review>`);
    const details: unknown[] = [];
    el.addEventListener('lr-change-decision-request', (event) => details.push(event.detail));
    (el.shadowRoot!.querySelector('[data-decision="keep"]') as HTMLButtonElement).click();
    expect(details).to.deep.equal([{ fileId: 'file', hunkId: 'hunk', decision: 'keep' }]);
    expect(el.files[0]!.hunks[0]!.decision).to.equal(undefined);
    el.files = [{ ...files[0]!, hunks: [{ ...files[0]!.hunks[0]!, decision: 'keep' }] }];
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector('[data-decision="keep"]') as HTMLButtonElement;
    expect(button.getAttribute('aria-pressed')).to.equal('true');
    button.click();
    expect(details.length).to.equal(1);
  });

  it('normalizes duplicate and blank identities before rendering or acting', async () => {
    const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${[
      { ...files[0]!, hunks: [files[0]!.hunks[0]!, { ...files[0]!.hunks[0]!, after: 'ignored' }, { id: '', before: '', after: '' }] },
      files[0]!, { id: ' ', path: 'ignored', hunks: [] },
    ]}></lr-change-review>`);
    expect(el.shadowRoot!.querySelectorAll('[part="file"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="hunk"]').length).to.equal(1);
    const oldButton = el.shadowRoot!.querySelector('[data-decision="keep"]') as HTMLButtonElement;
    el.files = [];
    let events = 0;
    el.addEventListener('lr-change-decision-request', () => events++);
    oldButton.click();
    await el.updateComplete;
    expect(events).to.equal(0);
    expect(el.shadowRoot!.textContent).to.include('No changes to review');
  });

  it('rejects approval of replaced same-id content before rendering', async () => {
    const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${files}></lr-change-review>`);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-decision="keep"]')!;
    let calls = 0;
    el.addEventListener('lr-change-decision-request', () => calls++);
    el.files = [{ ...files[0]!, hunks: [{ ...files[0]!.hunks[0]!, after: 'unseen replacement' }] }];
    button.click();
    expect(calls).to.equal(0);
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-decision="keep"]')!.click();
    expect(calls).to.equal(1);
  });

  it('prevents synchronous decision reentry while permitting later requests', async () => {
    const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${files}></lr-change-review>`);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-decision="keep"]')!;
    let calls = 0;
    el.addEventListener('lr-change-decision-request', () => {
      calls++;
      if (calls === 1) button.dispatchEvent(new MouseEvent('click'));
    });
    button.click();
    expect(calls).to.equal(1);
    button.click();
    expect(calls).to.equal(2);
  });

  it('gates actions for disabled and readonly review and localizes copy', async () => {
    const el = await fixture<LyraChangeReview>(html`<lr-change-review disabled .files=${files} .strings=${{ changeReviewKeep: 'Garder' }}></lr-change-review>`);
    expect(el.shadowRoot!.textContent).to.include('Garder');
    expect(el.shadowRoot!.querySelector('button')?.getAttribute('aria-label')).to.match(/^Garder\b/);
    expect((el.shadowRoot!.querySelector('button') as HTMLButtonElement).disabled).to.equal(true);
    el.disabled = false;
    el.readonly = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('button').length).to.equal(0);
  });

  it('keeps native keyboard decisions usable in a narrow RTL allocation', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div dir="rtl" style="inline-size: 320px"><lr-change-review .files=${files}></lr-change-review></div>`);
    const el = wrapper.querySelector<LyraChangeReview>('lr-change-review')!;
    await el.updateComplete;
    let decision = '';
    el.addEventListener('lr-change-decision-request', (event) => { decision = event.detail.decision; });
    await focusByKeyboard(el.shadowRoot!.querySelector('[data-decision="discard"]') as HTMLButtonElement);
    await sendKeys({ press: 'Enter' });
    expect(decision).to.equal('discard');
    expect(el.getBoundingClientRect().width).to.be.at.most(320);
    expect(el.scrollWidth).to.be.at.most(320);
  });

  it('takes an owned collection snapshot and caps total rendered hunks', async () => {
    const input: ChangeReviewFile[] = [{ id: 'file', path: 'before', hunks: Array.from({ length: 201 }, (_, index) => ({ id: String(index), before: '', after: 'x' })) }];
    const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${input}></lr-change-review>`);
    input[0]!.path = 'mutated';
    expect(el.files[0]!.path).to.equal('before');
    expect(el.shadowRoot!.querySelectorAll('[part="hunk"]').length).to.equal(200);
    expect(el.shadowRoot!.textContent).to.include('Only the first 200 changes are shown.');
  });
});

it('follows heading-level and renders no heading for an empty label', async () => {
  const el = await fixture<LyraChangeReview>(html`<lr-change-review heading-level="4"></lr-change-review>`);
  const heading = (): Element | null => el.shadowRoot!.querySelector('[part="heading"]');
  expect([heading()!.getAttribute('role'), heading()!.getAttribute('aria-level')]).to.deep.equal(['heading', '4']);
  el.label = '';
  await el.updateComplete;
  expect(heading() === null).to.equal(true);
});

it('requests a decision through lr-change-decision-request, and no longer fires the removed lr-change-decision alias', async () => {
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${files}></lr-change-review>`);
  const seen: string[] = [];
  for (const name of ['lr-change-decision-request', 'lr-change-decision']) {
    el.addEventListener(name, (event) => seen.push(`${name}:${(event as CustomEvent<{ decision: string }>).detail.decision}`));
  }
  (el.shadowRoot!.querySelector('[data-decision="keep"]') as HTMLButtonElement).click();
  expect(seen).to.deep.equal(['lr-change-decision-request:keep']);
});

it('shows a renamed file path and diffs a hunk without text as empty, tolerating unloaded hunks', async () => {
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${[
    { id: 'renamed', path: 'src/new-name.ts', previousPath: 'src/old-name.ts', hunks: [{ id: 'blank', before: 7, after: null }] },
    { id: 'pending', path: 'src/pending.ts', hunks: null },
  ] as unknown as ChangeReviewFile[]}></lr-change-review>`);
  const headers = [...el.shadowRoot!.querySelectorAll('[part="file-header"]')];
  expect(headers.map((header) => header.textContent?.trim())).to.deep.equal(['src/new-name.tssrc/old-name.ts', 'src/pending.ts']);
  expect(el.shadowRoot!.querySelector('[part="previous-path"]')?.textContent).to.equal('src/old-name.ts');
  const diff = el.shadowRoot!.querySelector('lr-diff-view') as HTMLElement & { oldText: string; newText: string };
  expect([diff.oldText, diff.newText]).to.deep.equal(['', '']);
  expect(el.shadowRoot!.querySelectorAll('[part="hunk"]').length).to.equal(1);
});

it('names each hunk decision button with its hunk, falls back for a blank hunk label, and isolates paths', async () => {
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${[
    { id: 'f', path: 'src/a.ts', hunks: [
      { id: 'h1', label: '   ', before: 'a', after: 'b' },
      { id: 'h2', label: 'Header', before: 'c', after: 'd' },
    ] },
  ] as unknown as ChangeReviewFile[]}></lr-change-review>`);
  const sections = [...el.shadowRoot!.querySelectorAll('[part="hunk"]')];
  expect(sections.map((section) => section.getAttribute('aria-label'))).to.deep.equal(['Change 1', 'Header']);
  const names = [...el.shadowRoot!.querySelectorAll('[part="decision"]')].map((button) => button.getAttribute('aria-label'));
  expect(names).to.deep.equal(['Keep Change 1', 'Discard Change 1', 'Keep Header', 'Discard Header']);
  expect(el.shadowRoot!.querySelector('[part="file-header"] bdi') != null).to.equal(true);
});

it('qualifies generated hunk names with their file while several files render', async () => {
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${[
    { id: 'a', path: 'src/a.ts', hunks: [{ id: 'h1', before: 'a', after: 'b' }] },
    { id: 'b', path: 'src/b.ts', hunks: [{ id: 'h1', before: 'c', after: 'd' }] },
  ] as unknown as ChangeReviewFile[]}></lr-change-review>`);
  const sections = [...el.shadowRoot!.querySelectorAll('[part="hunk"]')];
  expect(sections.map((section) => section.getAttribute('aria-label'))).to.deep.equal(['Change 1 in src/a.ts', 'Change 1 in src/b.ts']);
  expect(sections.map((section) => section.querySelector('[part="hunk-header"] span')!.textContent)).to.deep.equal(['Change 1', 'Change 1']);
  const names = [...el.shadowRoot!.querySelectorAll('[part="decision"]')].map((button) => button.getAttribute('aria-label'));
  expect(names).to.deep.equal(['Keep Change 1 in src/a.ts', 'Discard Change 1 in src/a.ts', 'Keep Change 1 in src/b.ts', 'Discard Change 1 in src/b.ts']);
});

it('keeps focus on the review when readonly removes a decision button', async () => {
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${files}></lr-change-review>`);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-decision="keep"]')!);
  el.readonly = true;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
});

it('omits the visible heading for a blank label while keeping [part="base"] named', async () => {
  const el = await fixture<LyraChangeReview>(html`<lr-change-review label="   " .files=${files}></lr-change-review>`);
  expect(el.shadowRoot!.querySelector('[part="heading"]') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('Review changes');
});

it('omits files whose hunks fall entirely past the render cap instead of showing them as empty', async () => {
  const hunks = (count: number) => Array.from({ length: count }, (_, index) => ({ id: String(index), before: '', after: 'x' }));
  const input: ChangeReviewFile[] = [
    { id: 'first', path: 'first.ts', hunks: hunks(150) },
    { id: 'second', path: 'second.ts', hunks: hunks(100) },
    { id: 'third', path: 'third.ts', hunks: hunks(1) },
  ];
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${input}></lr-change-review>`);
  const rendered = [...el.shadowRoot!.querySelectorAll('[part="file"]')];
  expect(rendered.map((file) => file.querySelectorAll('[part="hunk"]').length)).to.deep.equal([150, 50]);
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.include('200');
});

it('still renders a supplied file that has no hunks while the cap is not reached', async () => {
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${[
    { id: 'empty', path: 'empty.ts', hunks: [] },
    ...files,
  ]}></lr-change-review>`);
  expect(el.shadowRoot!.querySelectorAll('[part="file"]').length).to.equal(2);
  expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
});

it('eases the file header paint by default and stops it under reduced motion', async () => {
  const longest = (element: Element): number => Math.max(...getComputedStyle(element).transitionDuration.split(',')
    .map((value) => parseFloat(value) / (value.trim().endsWith('ms') ? 1000 : 1)));
  await setReducedMotion('no-preference');
  try {
    const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${files}></lr-change-review>`);
    const header = el.shadowRoot!.querySelector('[part="file-header"]')!;
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);
    expect(longest(header)).to.be.greaterThan(0.05);
    await setReducedMotion('reduce');
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(longest(header)).to.be.below(0.01);
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('never loads the optional shiki highlighter peer, so a failing loader leaves every plain diff readable', async () => {
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${files}></lr-change-review>`);
  // No language or grammar ever reaches the composed diff, so its highlighter path stays closed
  // from the first render on.
  for (const view of el.shadowRoot!.querySelectorAll('lr-diff-view')) {
    const inputs = view as unknown as { language: unknown; languages: unknown; languageLoaders: unknown };
    expect(inputs.language).to.equal('');
    expect(inputs.languages === undefined || Object.keys(inputs.languages as object).length === 0).to.equal(true);
    expect(inputs.languageLoaders).to.equal(undefined);
  }
  let loads = 0;
  for (const view of el.shadowRoot!.querySelectorAll('lr-diff-view')) {
    (view as unknown as { loadHighlighterCore: () => Promise<unknown> }).loadHighlighterCore = () => {
      loads += 1;
      return Promise.reject(new Error('optional peer failed to load'));
    };
  }
  el.files = [{ ...files[0]!, hunks: [{ ...files[0]!.hunks[0]!, decision: 'keep' }] }];
  await el.updateComplete;
  const view = el.shadowRoot!.querySelector('lr-diff-view') as HTMLElement & { updateComplete: Promise<unknown> };
  await view.updateComplete;
  expect(loads).to.equal(0);
  expect(view.shadowRoot!.textContent).to.contain('old value');
  expect(view.shadowRoot!.textContent).to.contain('new value');
  expect(el.shadowRoot!.querySelector('[role="alert"]') === null).to.equal(true);
});

it('renders markup in paths, labels and diff text as inert text, never through unsafeHTML', async () => {
  const markup = '<img src="x" onerror="globalThis.__changeReviewInjected = true">';
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${[{
    id: 'markup', path: `${markup}.ts`, previousPath: `<b>old</b>.ts`,
    hunks: [{ id: 'h', label: '<em>label</em>', before: markup, after: '<script>bad()</script>' }],
  }]}></lr-change-review>`);
  const view = el.shadowRoot!.querySelector('lr-diff-view') as HTMLElement & { updateComplete: Promise<unknown> };
  await view.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('img, b, em, script').length).to.equal(0);
  expect(view.shadowRoot!.querySelectorAll('img, script').length).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="file-header"]')?.textContent).to.include(markup);
  expect(el.shadowRoot!.querySelector('[part="hunk-header"]')?.textContent).to.include('<em>label</em>');
  expect(view.shadowRoot!.textContent).to.include('<script>bad()</script>');
  expect((globalThis as { __changeReviewInjected?: boolean }).__changeReviewInjected).to.equal(undefined);
});

it('renders nothing past the hunk cap, not even a later file without hunks', async () => {
  const input: ChangeReviewFile[] = [
    { id: 'full', path: 'full.ts', hunks: Array.from({ length: 200 }, (_, index) => ({ id: String(index), before: '', after: 'x' })) },
    { id: 'empty', path: 'empty.ts', hunks: [] },
  ];
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${input}></lr-change-review>`);
  expect(el.shadowRoot!.querySelectorAll('[part="file"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);
});

it('moves focus to a neighbouring file header when the focused file falls past the cap', async () => {
  const hunks = (count: number) => Array.from({ length: count }, (_, index) => ({ id: String(index), before: '', after: 'x' }));
  const input: ChangeReviewFile[] = [
    { id: 'first', path: 'first.ts', hunks: hunks(1) },
    { id: 'second', path: 'second.ts', hunks: hunks(1) },
  ];
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${input}></lr-change-review>`);
  const headers = (): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="file-header"]')];
  await focusByKeyboard(headers()[1]!);
  el.files = [{ ...input[0]!, hunks: hunks(200) }, input[1]!];
  await el.updateComplete;
  expect(headers()).to.have.lengthOf(1);
  expect(el.shadowRoot!.activeElement === headers()[0]).to.equal(true);

  el.files = [];
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
});

it('does not announce the render cap again when only its localized text changes', async () => {
  const el = await fixture<LyraChangeReview>(html`<lr-change-review></lr-change-review>`);
  el.files = Array.from({ length: 201 }, (_, index) => ({ id: String(index), path: `file-${index}.ts`, hunks: [] }));
  await el.updateComplete;
  expect(sinkTexts()).to.have.lengthOf(1);
  el.strings = { changeReviewLimit: 'Only {count} changes are listed.' };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Only 200 changes are listed.');
  expect(sinkTexts()).to.have.lengthOf(1);
});

it('moves focus to the last surviving file after several trailing files are removed', async () => {
  const input = Array.from({ length: 4 }, (_, index) => ({ id: String(index), path: `file-${index}.ts`, hunks: [] }));
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${input}></lr-change-review>`);
  const headers = (): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="file-header"]')];
  await focusByKeyboard(headers()[3]!);
  el.files = input.slice(0, 2);
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === headers()[1]).to.equal(true);
});

it('normalizes file.path in multi-file hunk names and omits blank or non-string previousPath badges', async () => {
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${[
    { id: 'blank-path', path: '   ', previousPath: '   ', hunks: [{ id: 'h1', before: 'a', after: 'b' }] },
    { id: 'padded', path: '  src/trimmed.ts  ', previousPath: '  src/old.ts  ', hunks: [{ id: 'h2', before: 'c', after: 'd' }] },
    { id: 'non-string', path: null, previousPath: 42, hunks: [{ id: 'h3', before: 'e', after: 'f' }] },
  ] as unknown as ChangeReviewFile[]}></lr-change-review>`);
  const sections = [...el.shadowRoot!.querySelectorAll('[part="hunk"]')];
  expect(sections.map((section) => section.getAttribute('aria-label'))).to.deep.equal([
    'Change 1',
    'Change 1 in src/trimmed.ts',
    'Change 1',
  ]);
  const previousPaths = [...el.shadowRoot!.querySelectorAll('[part="previous-path"]')];
  expect(previousPaths.map((node) => node.textContent)).to.deep.equal(['src/old.ts']);
});
