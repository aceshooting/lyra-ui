import { expect, fixture, html } from '@open-wc/testing';
import type { LyraToolCallChip } from './tool-call-chip/tool-call-chip.class.js';
import type { LyraToolTimeline } from './tool-timeline/tool-timeline.class.js';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import { setForcedColors } from '../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../test/wtr-mouse.js';
import '../lr-agent-question.js';
import '../lr-tool-result-view.js';
import '../lr-browser-frame.js';
import '../lr-tool-call-block.js';
import '../lr-trace-tree.js';
import '../lr-confirm-bar.js';
import '../lr-eval-dataset.js';
import '../lr-eval-result.js';
import '../lr-tool-approval-dialog.js';
import '../lr-tool-call-chip.js';
import '../lr-tool-timeline.js';

describe('lr-tool-call-chip host name', () => {
  it('names its button from a host aria-label and falls back when it is removed or blank', async () => {
    const chip = await fixture<LyraToolCallChip>(html`<lr-tool-call-chip name="search" aria-label="Search the web"></lr-tool-call-chip>`);
    const base = () => chip.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
    expect(base()).to.equal('Search the web');
    chip.setAttribute('aria-label', '   ');
    chip.requestUpdate();
    await chip.updateComplete;
    expect(base()).to.contain('search');
    chip.removeAttribute('aria-label');
    chip.requestUpdate();
    await chip.updateComplete;
    expect(base()).to.contain('search');
  });
});

describe('optional copy', () => {
  for (const name of ['lr-eval-dataset']) {
    it(`${name} localizes an omitted label and keeps an explicit empty one`, async () => {
      const el = await fixture<HTMLElement & { label?: string; updateComplete: Promise<boolean> }>(`<${name}></${name}>`);
      const grid = () => el.shadowRoot!.querySelector('lr-table')!.getAttribute('aria-label');
      expect(el.label).to.equal(undefined);
      expect(grid()).to.not.equal('');
      el.label = '';
      await el.updateComplete;
      expect(grid()).to.equal('');
    });
  }

  it('lr-eval-result localizes an omitted label and keeps an explicit empty one', async () => {
    const runs = [{ id: 'a', label: 'A', output: 'x' }];
    const el = await fixture<HTMLElement & { label?: string; updateComplete: Promise<boolean> }>(
      html`<lr-eval-result .runs=${runs}></lr-eval-result>`);
    const grid = () => el.shadowRoot!.querySelector('lr-table')!.getAttribute('aria-label');
    expect(el.label).to.equal(undefined);
    expect(grid()).to.not.equal('');
    el.label = '';
    await el.updateComplete;
    expect(grid()).to.equal('');
  });

  it('lr-tool-timeline keeps an explicit empty group summary', async () => {
    const entries = [{ id: 'a', name: 'search', args: {}, status: 'success' as const }];
    const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline grouped .entries=${entries}></lr-tool-timeline>`);
    const summary = () => el.shadowRoot!.querySelector('slot[name="summary"]')!.textContent!.trim();
    expect(el.groupSummary).to.equal(undefined);
    expect(summary()).to.not.equal('');
    el.groupSummary = '';
    await el.updateComplete;
    expect(summary()).to.equal('');
    expect(el.shadowRoot!.querySelector('[part="group-summary"] .sr-only') !== null).to.equal(true);
  });
});

describe('strings forwarding', () => {
  for (const [name, setup, child] of [
    ['lr-confirm-bar', (el: { args: unknown }) => { el.args = { q: 1 }; }, 'lr-json-viewer'],
    ['lr-tool-approval-dialog', (el: { open: boolean; args: unknown }) => { el.open = true; el.args = { q: 1 }; }, 'lr-json-viewer'],
    ['lr-agent-question', (el: { schema: unknown }) => { el.schema = { type: 'object', properties: { a: { type: 'string' } } }; }, 'lr-tool-param-form'],
    ['lr-tool-result-view', (el: { result: unknown; fallback: string; copyable: boolean }) => { el.result = 'plain'; el.fallback = 'text'; el.copyable = true; }, 'lr-copy-button'],
    ['lr-eval-result', (el: { runs: unknown; rubricKeys: unknown; selectedRunId: string }) => {
      el.runs = [{ id: 'a', label: 'A', output: 'x' }, { id: 'b', label: 'B', output: 'y' }];
      el.rubricKeys = [{ key: 'notes', type: 'comment' }];
      el.selectedRunId = 'a';
    }, 'lr-rubric-form'],
    ['lr-eval-result', (el: { runs: unknown; selectedRunId: string }) => {
      el.runs = [{ id: 'a', label: 'A', output: 'x' }, { id: 'b', label: 'B', output: 'y' }];
      el.selectedRunId = 'a';
    }, 'lr-diff-view'],
  ] as const) {
    it(`${name} hands its overrides to its ${child}`, async () => {
      const el = await fixture<HTMLElement & { strings: object; updateComplete: Promise<boolean> }>(`<${name}></${name}>`);
      setup(el as never);
      el.strings = { copy: 'Kopie' };
      await el.updateComplete;
      const nested = el.shadowRoot!.querySelector(child) as unknown as { strings: { copy?: string } } | null;
      expect(nested !== null, `no ${child} rendered`).to.equal(true);
      expect(nested!.strings.copy).to.equal('Kopie');
    });
  }
});

describe('lr-browser-frame frame URL', () => {
  it('admits only its own document\'s custom-scheme origin', async () => {
    const el = await fixture<HTMLElement & { frameSrc: string; updateComplete: Promise<boolean> }>(html`<lr-browser-frame></lr-browser-frame>`);
    let shellDocument!: Document;
    const bound = <T extends object>(target: T, replace: Record<string, () => unknown>): T => new Proxy(target, {
      get(source, key) {
        if (typeof key === 'string' && replace[key]) return replace[key]();
        const value: unknown = Reflect.get(source, key, source);
        return typeof value === 'function' && typeof key === 'string' && /^[a-z]/u.test(key) ? value.bind(source) : value;
      },
    });
    const shellWindow = bound(window, {
      location: () => ({ protocol: 'app:', host: 'shell', origin: 'app://shell', href: 'app://shell/' }),
      document: () => shellDocument,
    });
    shellDocument = bound(document, { defaultView: () => shellWindow });
    Object.defineProperty(el, 'ownerDocument', { configurable: true, value: shellDocument });
    try {
      const frame = () => el.shadowRoot!.querySelector('[part="frame"]')?.getAttribute('src') ?? null;
      el.frameSrc = 'app://other/page.png';
      await el.updateComplete;
      expect(frame()).to.equal(null);
      el.frameSrc = 'app://shell/page.png';
      await el.updateComplete;
      expect(frame()).to.equal('app://shell/page.png');
    } finally {
      Reflect.deleteProperty(el, 'ownerDocument');
    }
  });
});

describe('lr-trace-tree right to left', () => {
  it('turns the toggle part, not only its svg', async () => {
    const spans = [
      { id: 'root', name: 'Root', kind: 'agent', startMs: 0, endMs: 10, status: 'success' },
      { id: 'child', parentId: 'root', name: 'Child', kind: 'tool', startMs: 1, endMs: 5, status: 'success' },
    ];
    const el = await fixture<HTMLElement & { updateComplete: Promise<boolean> }>(html`<lr-trace-tree dir="rtl" .spans=${spans}></lr-trace-tree>`);
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="row"][data-id="root"] [part="toggle"]')!;
    toggle.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="row"][data-id="root"]')!.getAttribute('aria-expanded')).to.equal('false');
    expect(getComputedStyle(toggle).transform).to.not.equal('none');
  });
});

describe('lr-tool-call-block forced colours', () => {
  it('keeps the focus ring on a hovered header', async () => {
    const el = await fixture<HTMLElement>(html`<lr-tool-call-block name="search" status="success"></lr-tool-call-block>`);
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    await setForcedColors('active');
    try {
      expect(matchMedia('(forced-colors: active)').matches, 'forced colours are emulated').to.equal(true);
      await focusByKeyboard(header);
      expect(header.matches(':focus-visible'), 'keyboard focus').to.equal(true);
      const ring = getComputedStyle(header).outlineWidth;
      await hoverUntilMatched(header, 'the header never matched :hover');
      expect(header.matches(':focus-visible'), 'still keyboard focused').to.equal(true);
      expect(getComputedStyle(header).outlineWidth).to.equal(ring);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
