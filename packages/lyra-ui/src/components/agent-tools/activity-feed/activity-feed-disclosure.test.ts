import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-activity-feed.js';
import '../../lr-tool-call-block.js';
import '../../lr-thinking-panel.js';
import type { ActivityEntry, LyraActivityFeed } from '../../lr-activity-feed.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';

const entries: ActivityEntry[] = [
  { id: 'plain', text: 'Plain' },
  { id: 'plan', text: 'Planned', kind: 'reasoning', durationMs: 4200, detail: 'First line\nsecond line' },
  {
    id: 'agent', text: 'Reviewed', kind: 'subagent', status: 'running',
    children: [
      { id: 'c1', text: 'Read', kind: 'tool', status: 'success' },
      { id: 'c2', text: 'Ran', status: 'error', detail: '1 failed' },
      { id: 'c2', text: 'Duplicate' },
    ],
  },
];
const feed = async (virtualized = false, list = entries): Promise<LyraActivityFeed> => {
  const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed
    lang="en" mode="post-hoc" expanded .virtualizeAt=${virtualized ? 0 : 199} .entries=${list}></lr-activity-feed>`);
  await waitUntil(() => rows(el).querySelector('[part~="entry"]') !== null, 'the entries rendered');
  return el;
};
const rows = (el: LyraActivityFeed): ParentNode =>
  el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot ?? el.shadowRoot!;
const header = (el: LyraActivityFeed, text: string) =>
  [...rows(el).querySelectorAll<HTMLButtonElement>('[part="entry-header"]')].find((button) => button.textContent!.includes(text))!;
const body = (el: LyraActivityFeed, id: string) => rows(el).querySelector<HTMLElement>(`[data-entry-id="${id}"] > [part="entry-body"]`);
const settled = async (el: LyraActivityFeed): Promise<void> => {
  await el.updateComplete;
  await el.shadowRoot!.querySelector('lr-virtual-list')?.updateComplete;
};

it('leaves entries without the new fields as they were', async () => {
  const el = await feed(false, [{ id: 'a', text: 'One', icon: '*' }, { id: 'b', text: 'Two', variant: 'success', detail: '', children: [] }]);
  expect(el.expandedEntryIds).to.deep.equal([]);
  expect([...rows(el).querySelectorAll('[part~="entry"]')].map((row) => [row.getAttribute('part'), row.textContent!.replace(/\s+/g, ' ').trim(), row.children.length]))
    .to.deep.equal([['entry', '* One', 2], ['entry', 'Two', 2]]);
  expect(rows(el).querySelectorAll('button[part="entry-header"]').length).to.equal(0);
});

for (const virtualized of [false, true]) {
  const path = virtualized ? 'virtualized' : 'plain';

  it(`opens, reports and keeps a body (${path})`, async () => {
    const el = await feed(virtualized);
    const button = header(el, 'Planned');
    expect([button.localName, button.getAttribute('aria-expanded'), body(el, 'plan') === null]).to.deep.equal(['button', 'false', true]);
    expect(button.querySelector('[part="entry-duration"]')!.textContent).to.equal('4.2s');

    const opened = oneEvent(el, 'lr-entry-toggle');
    button.click();
    expect((await opened).detail).to.deep.equal({ id: 'plan', expanded: true });
    expect(el.expandedEntryIds).to.deep.equal(['plan']);
    await settled(el);
    const shown = body(el, 'plan')!;
    expect([header(el, 'Planned').getAttribute('aria-expanded'), shown.hidden, shown.querySelector('[part~="entry-detail"]')!.textContent])
      .to.deep.equal(['true', false, 'First line\nsecond line']);
    expect(getComputedStyle(shown.querySelector('[part~="entry-detail"]')!).whiteSpace).to.equal('pre-wrap');

    header(el, 'Planned').click();
    await settled(el);
    expect([el.expandedEntryIds.length, body(el, 'plan') === shown, shown.hidden]).to.deep.equal([0, true, true]);
  });

  it(`paints the row, its state glyph and the open chevron (${path})`, async () => {
    const el = await feed(virtualized);
    el.expandedEntryIds = ['agent'];
    await settled(el);
    try {
      await setReducedMotion('no-preference');
      const button = header(el, 'Reviewed');
      const style = getComputedStyle(button);
      expect([style.display, style.borderTopWidth, button.getBoundingClientRect().height >= 36]).to.deep.equal(['flex', '0px', true]);
      expect(button.querySelector('.sr-only')!.textContent).to.equal('Running');
      expect(button.querySelector('.sr-only')!.getBoundingClientRect().width).to.be.at.most(1);
      expect(getComputedStyle(button.querySelector('[part~="entry-status"]')!).animationName).to.equal('lr-tool-status-spin');
      expect(getComputedStyle(button.querySelector('[part~="entry-toggle"]')!).transform).to.not.equal('none');
      expect(getComputedStyle(header(el, 'Planned').querySelector('[part~="entry-toggle"]')!).transform).to.equal('none');
      const color = (text: string) => getComputedStyle([...rows(el).querySelectorAll('[part~="entry"]')].find((row) => row.querySelector('[part="entry-text"]')!.textContent === text)!.querySelector('[part~="entry-status"]')!).color;
      expect(color('Read')).to.not.equal(color('Ran'));
      await setReducedMotion('reduce');
      expect(getComputedStyle(button.querySelector('[part~="entry-status"]')!).animationName).to.equal('none');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it(`shows children as a nested list whose entries open too (${path})`, async () => {
    const el = await feed(virtualized);
    el.expandedEntryIds = ['agent', 'c2'];
    await settled(el);
    const list = body(el, 'agent')!.querySelector('[part="entry-children"]')!;
    expect([list.getAttribute('role'), list.getAttribute('aria-label'), [...list.children].map((row) => row.getAttribute('role'))])
      .to.deep.equal(['list', 'Reviewed', ['listitem', 'listitem']]);
    expect(body(el, 'c2')!.textContent!.trim()).to.equal('1 failed');
    await expect(el).to.be.accessible();
  });

  it(`moves focus from a body that the application closes to its button (${path})`, async () => {
    const el = await feed(virtualized);
    el.renderDetail = () => html`<a href="#x">Open</a>`;
    el.expandedEntryIds = ['plan'];
    await settled(el);
    body(el, 'plan')!.querySelector('a')!.focus();
    el.expandedEntryIds = [];
    await settled(el);
    expect(shadowFocusTarget(el)?.getAttribute('part') ?? (rows(el) as ShadowRoot).activeElement?.getAttribute('part')).to.equal('entry-header');
  });
}

const link = () => html`<a href="#x">Open</a>`;
const [, plan, agent] = entries as [ActivityEntry, ActivityEntry, ActivityEntry];
const [c1, c2] = agent.children!;
const focusRepairs: readonly [name: string, id: string, inHeader: boolean, change: (el: LyraActivityFeed) => void, target: string][] = [
  ['renderDetail loses the control', 'plan', false, (el) => { el.renderDetail = () => html`<b>Done</b>`; }, 'Planned'],
  ['renderDetail is cleared', 'empty', false, (el) => { el.renderDetail = undefined; }, 'feed'],
  ['a child loses its detail', 'c2', false, (el) => { el.entries = [plan, { ...agent, children: [c1!, { ...c2!, detail: undefined }] }]; }, 'Reviewed'],
  ['a child with focus on its header leaves', 'c2', true, (el) => { el.entries = [plan, { ...agent, children: [c1!] }]; }, 'Reviewed'],
  ['the whole entry leaves', 'c2', false, (el) => { el.entries = [plan]; }, 'feed'],
];
for (const virtualized of [false, true]) {
  for (const [name, id, inHeader, change, target] of focusRepairs) {
    it(`keeps focus at the nearest surviving header when ${name} (${virtualized ? 'virtualized' : 'plain'})`, async () => {
      const el = await feed(virtualized, [plan, agent, { id: 'empty', text: 'Empty', detail: '' }]);
      el.renderDetail = link;
      el.expandedEntryIds = ['plan', 'agent', 'c2', 'empty'];
      await settled(el);
      (inHeader ? header(el, 'Ran') : body(el, id)!.querySelector('a')!).focus();
      change(el);
      await settled(el);
      const expected = target === 'feed' ? el.shadowRoot!.querySelector('[part="header"]')! : header(el, target);
      await waitUntil(() => expected.matches(':focus'), `focus on ${target}`);
    });
  }
}

it('forgets a closed body when the entries change and keeps an open one', async () => {
  const el = await feed();
  el.expandedEntryIds = ['plan', 'agent'];
  await settled(el);
  el.expandedEntryIds = ['agent'];
  await settled(el);
  const kept = body(el, 'agent');
  const asked: string[] = [];
  el.renderDetail = (entry) => { asked.push(entry.id); return html`${entry.text}`; };
  el.entries = [{ id: 'plan', text: 'Next run', detail: 'b' }, agent];
  await settled(el);
  expect([asked, body(el, 'plan') === null, body(el, 'agent') === kept]).to.deep.equal([[], true, true]);
});

for (const virtualized of [false, true]) {
  it(`paints the quiet texts in the row color while a key presses the row (${virtualized ? 'virtualized' : 'plain'})`, async function () {
    const el = await feed(virtualized);
    const button = header(el, 'Planned');
    await focusByKeyboard(button);
    try {
      await sendKeys({ down: 'Space' });
      // Not every engine matches :active for a key press.
      if (!button.matches(':active')) this.skip();
      await waitUntil(() => getComputedStyle(button.querySelector('[part="entry-duration"]')!).color === getComputedStyle(button).color, 'the pressed color');
    } finally {
      await sendKeys({ up: 'Space' });
    }
  });
}

it('treats an unknown kind as unset', async () => {
  const list = ['constructor', 'toString', 'bogus'].map((kind) => ({ id: kind, text: kind, kind }) as unknown as ActivityEntry);
  const el = await feed(false, list);
  expect(rows(el).querySelectorAll('[part="entry-icon"] [part~="variant-dot"]').length).to.equal(3);
});

it('gives every kind its glyph without a status and shows the word of a stopped step', async () => {
  const kinds = ['reasoning', 'narration', 'tool', 'subagent'] as const;
  const el = await feed(false, [
    ...kinds.map((kind): ActivityEntry => ({ id: kind, text: kind, kind })),
    { id: 'stopped', text: 'Write', status: 'incomplete' },
  ]);
  const shown = [...rows(el).querySelectorAll<HTMLElement>('[part="entry"]')];
  const shapes = shown.slice(0, 4).map((row) => row.querySelector('[part="entry-icon"] svg')!.innerHTML.replace(/<!--.*?-->/g, ''));
  expect([new Set(shapes).size, shown.slice(0, 4).some((row) => row.querySelector('[part~="entry-status"]'))]).to.deep.equal([4, false]);
  const word = shown[4]!.querySelector('[part="entry-status-text"]')!;
  expect([word.textContent, word.getBoundingClientRect().width > 20]).to.deep.equal(['Incomplete', true]);
  await expect(el).to.be.accessible();
});

it('calls renderDetail for open entries only and falls back to the text when it throws', async () => {
  const el = await feed();
  const asked: string[] = [];
  el.renderDetail = (entry) => { asked.push(entry.id); return html`<b>${entry.id}</b>`; };
  el.entries = [...entries, { id: 'empty', text: 'Empty', detail: '' }];
  await settled(el);
  expect(asked).to.deep.equal([]);
  expect(header(el, 'Empty') !== undefined).to.equal(true);
  el.expandedEntryIds = ['empty'];
  await settled(el);
  expect([asked, body(el, 'empty')!.textContent!.trim()]).to.deep.equal([['empty'], 'empty']);
  el.renderDetail = () => { throw new Error('no detail'); };
  el.expandedEntryIds = ['plan'];
  await settled(el);
  expect(body(el, 'plan')!.textContent!.trim()).to.equal('First line\nsecond line');
});

it('keeps both of two toggles made before the next update', async () => {
  const el = await feed();
  header(el, 'Planned').click();
  header(el, 'Reviewed').click();
  await settled(el);
  expect(el.expandedEntryIds).to.deep.equal(['plan', 'agent']);
});

it('lets the application refuse a toggle and does not report its own writes', async () => {
  const el = await feed();
  let events = 0;
  el.addEventListener('lr-entry-toggle', () => { events += 1; el.expandedEntryIds = []; });
  el.expandedEntryIds = ['plan'];
  await settled(el);
  expect(events).to.equal(0);
  header(el, 'Reviewed').click();
  await settled(el);
  expect([events, header(el, 'Reviewed').getAttribute('aria-expanded'), body(el, 'agent') === null]).to.deep.equal([1, 'false', true]);
});

it('ignores a second level of children with one development warning', async () => {
  const warnings: unknown[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => { warnings.push(args[0]); };
  try {
    const el = await feed(false, [{ id: 'a', text: 'A', children: [{ id: 'b', text: 'B', children: [{ id: 'c', text: 'C' }] }] }]);
    el.expandedEntryIds = ['a', 'b'];
    await settled(el);
    expect(body(el, 'a')!.textContent!.replace(/\s+/g, ' ').trim()).to.equal('B');
    expect(body(el, 'b') === null).to.equal(true);
    expect(warnings.filter((text) => String(text).includes('one level of `children`')).length).to.equal(1);
  } finally {
    console.warn = original;
  }
});

it('lines up plain tool calls, plain reasoning and disclosure entries', async () => {
  for (const width of [320, 700]) {
    const box = await fixture<HTMLElement>(html`<div style="inline-size: ${width}px">
      <lr-thinking-panel frame="plain" mode="post-hoc" label="Reasoning"></lr-thinking-panel>
      <lr-tool-call-block frame="plain" name="read" status="success"></lr-tool-call-block>
      <lr-activity-feed frame="plain" mode="post-hoc" expanded .entries=${entries}></lr-activity-feed>
    </div>`);
    const boxes = [
      box.querySelector('lr-thinking-panel')!.shadowRoot!.querySelector('[part="header"]')!,
      box.querySelector('lr-tool-call-block')!.shadowRoot!.querySelector('[part="header"]')!,
      box.querySelector('lr-activity-feed')!.shadowRoot!.querySelector('[part="entry-header"]')!,
    ].map((row) => {
      const { paddingBlock, paddingInline, columnGap, fontSize, fontWeight, minBlockSize } = getComputedStyle(row);
      const chevron = row.querySelector('svg')!.getBoundingClientRect();
      return { paddingBlock, paddingInline, columnGap, fontSize, fontWeight, minBlockSize, start: Math.round(chevron.left - box.getBoundingClientRect().left), top: Math.round(row.getBoundingClientRect().height) };
    });
    expect(boxes[1], `tool call at ${width}px`).to.deep.equal(boxes[0]);
    expect(boxes[2], `entry at ${width}px`).to.deep.equal(boxes[0]);
    expect(box.scrollWidth).to.be.at.most(width);
  }
});

it('mirrors the closed chevron and the nested indent in a right-to-left page', async () => {
  const box = await fixture<HTMLElement>(html`<div dir="rtl" style="inline-size: 320px"><lr-activity-feed
    mode="post-hoc" expanded .expandedEntryIds=${['agent']} .entries=${entries}></lr-activity-feed></div>`);
  const el = box.querySelector('lr-activity-feed')!;
  await el.updateComplete;
  expect(getComputedStyle(header(el, 'Planned').querySelector('[part~="entry-toggle"]')!).transform).to.equal('matrix(-1, 0, 0, 1, 0, 0)');
  const nested = body(el, 'agent')!.querySelector('[part="entry-children"]')!;
  expect(nested.firstElementChild!.getBoundingClientRect().right).to.be.below(nested.getBoundingClientRect().right);
  expect(box.scrollWidth).to.be.at.most(320);
});
