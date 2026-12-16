import { expect } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from './announcer.js';
import { sinkTexts } from '../../test/announcements.js';
import { glyphRect } from '../../test/geometry.js';
import { resolvedInShadow } from '../../test/shadow-style.js';
import { resetMouse, sendMouse } from '../../test/wtr-mouse.js';
import { focusAfterPointer, focusByKeyboard } from '../../test/wtr-focus.js';
import { measureListboxRow } from '../../test/row-style.js';
import { expectInteractionTokens, sinkTexts as gridSinkTexts } from '../../test/data-grid.js';
import { installTableTestHooks, sinkTexts as tableSinkTexts } from '../../test/table.js';
import { recordInlineStyleWrites } from '../../test/inline-style-writes.js';
import { captureDevWarnings, captureKeyedWarnings } from '../../test/expected-dev-warnings.js';
import { captureDeprecationWarnings } from '../../test/expected-deprecations.js';
import { measureArrayMembership } from '../../test/array-membership-cost.js';
import { measureElementArrayLookups } from '../../test/element-array-lookup-cost.js';
import { devWarnOnce, deprecationWarningKey } from './dev-mode-attribute-warning.js';
import { getRegisteredLyraLocales } from './localization-runtime.js';
import { renderedTemplateWhitespace } from '../../test/rendered-whitespace.js';
import { forceCoarsePointer } from '../../test/coarse-pointer-media.js';
import { readScrollbarColor, readScrollbarWidth } from '../../test/scrollbar-reporting.js';
import { toRgba } from '../../test/color-contrast.js';
import { benchmark, countCalls } from '../../test/scale-budgets.js';
import { settledTransform } from '../../test/svg-transform.js';
import { expectFocusReturnsToReshownOpener } from '../../test/hidden-opener.js';
import { installCameraPeerEnvironment } from '../../test/map-camera-peer.js';
import { restoreMapEnvironment, stubMapEnvironment } from '../../test/map-anchors.js';
import { ScriptedOverlayMap } from '../../test/map-scripted-engine.js';
import { deepActiveElementIn } from './active-element.js';

async function failure(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return 'no failure';
}

function mounted<T extends HTMLElement>(element: T): T {
  document.body.append(element);
  return element;
}

const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  await resetMouse();
});

it('reads computed styles and text geometry inside the owning shadow root', () => {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  const label = document.createElement('span');
  label.textContent = 'Shadow text';
  shadow.append(label);
  document.body.append(host);
  try {
    expect(resolvedInShadow(host, 'color: rgb(12, 34, 56)', 'color')).to.equal('rgb(12, 34, 56)');
    expect(glyphRect(shadow, 'Shadow').width).to.be.greaterThan(0);
  } finally {
    host.remove();
  }
});

it('reads only the selected announcement channel in its owner document', () => {
  const doc = document.implementation.createHTMLDocument();
  const polite = doc.createElement('div');
  polite.setAttribute(ANNOUNCEMENT_SINK_ATTRIBUTE, 'polite');
  polite.append(doc.createElement('div'));
  polite.firstElementChild!.textContent = 'Ready';
  doc.body.append(polite);
  expect(sinkTexts('polite', doc)).to.deep.equal(['Ready']);
  expect(sinkTexts('assertive', doc)).to.deep.equal([]);
});

it('reports every mounted sink from the table and grid helpers', () => {
  const doc = document.implementation.createHTMLDocument();
  for (const text of ['First', 'Second']) {
    const sink = doc.createElement('div');
    sink.setAttribute(ANNOUNCEMENT_SINK_ATTRIBUTE, 'polite');
    sink.append(doc.createElement('div'));
    sink.firstElementChild!.textContent = text;
    doc.body.append(sink);
  }
  expect(gridSinkTexts('polite', doc)).to.deep.equal(['First', 'Second']);
  expect(tableSinkTexts(doc)).to.deep.equal(['First', 'Second']);
});

describe('pointer and focus helpers', () => {
  it('establishes keyboard focus between sentinels inside a shadow root', async () => {
    const host = mounted(document.createElement('div'));
    cleanups.push(() => host.remove());
    const root = host.attachShadow({ mode: 'open' });
    const scope = document.createElement('section');
    const button = document.createElement('button');
    scope.append(button);
    root.append(scope);
    await focusByKeyboard(button, scope);
    expect(deepActiveElementIn(document) === button).to.equal(true);
    expect(scope.childElementCount).to.equal(1);
  });

  it('keeps an authored auto popover open and reaches past an authored modal', async () => {
    const popover = mounted(document.createElement('div'));
    popover.popover = 'auto';
    const inPopover = popover.appendChild(document.createElement('button'));
    popover.showPopover();
    const dialog = mounted(document.createElement('dialog'));
    const inDialog = dialog.appendChild(document.createElement('button'));
    cleanups.push(() => { popover.remove(); dialog.remove(); });
    await focusAfterPointer(inPopover);
    expect(popover.matches(':popover-open')).to.equal(true);
    expect(document.activeElement === inPopover).to.equal(true);
    popover.hidePopover();
    dialog.showModal();
    await focusByKeyboard(inDialog);
    expect(document.activeElement === inDialog).to.equal(true);
  });

  it('resets the pointer when the sentinel click fails', async () => {
    const button = mounted(document.createElement('button'));
    cleanups.push(() => button.remove());
    await sendMouse({ type: 'move', position: [60, 60] });
    const positions: string[] = [];
    const onMove = (event: MouseEvent): void => void positions.push(`${event.clientX},${event.clientY}`);
    document.addEventListener('mousemove', onMove);
    const rect = Object.getOwnPropertyDescriptor(Element.prototype, 'getBoundingClientRect')!;
    Object.defineProperty(Element.prototype, 'getBoundingClientRect', { ...rect, value: () => new DOMRect(NaN, NaN, 0, 0) });
    let message: string;
    try {
      message = await failure(() => focusAfterPointer(button));
    } finally {
      Object.defineProperty(Element.prototype, 'getBoundingClientRect', rect);
    }
    // The move is dispatched natively; give the page two frames to receive it.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    document.removeEventListener('mousemove', onMove);
    expect(message).to.not.equal('no failure');
    expect(positions.at(-1)).to.equal('0,0');
  });

  it('fails instead of skipping when a listbox row never takes hover', async function () {
    this.timeout(20000);
    const message = await failure(() => measureListboxRow(async () => {
      const host = mounted(document.createElement('div'));
      host.attachShadow({ mode: 'open' }).innerHTML = '<div part="option" inert>Row</div>';
      return host;
    }, (rows) => rows[0]!));
    expect(message).to.contain('never registered :hover');
  });

  it('rejects a retired grid token that still paints through a transition', async () => {
    const message = await failure(() => expectInteractionTokens(
      '--lr-transition-interactive: background-color 2s linear; --row-hover-background: rgb(1, 2, 3); --lr-data-grid-control-hover-bg: rgb(7, 8, 9)',
      true,
    ));
    expect(message).to.contain('rgb(7, 8, 9)');
  });
});

describe('console helpers', () => {
  it('captures unprintable arguments and keeps Lit\'s own dev-mode seed', async () => {
    const runtime = globalThis as { litIssuedWarnings?: Set<string> };
    const before = runtime.litIssuedWarnings;
    let seeds: string[] = [];
    const messages = await captureDevWarnings(() => {
      seeds = [...(runtime.litIssuedWarnings ?? [])];
      console.warn(Object.create(null));
      console.warn('headline', 'detail');
    });
    expect(messages).to.deep.equal(['[object Object]', 'headline']);
    expect(seeds).to.deep.equal(['dev-mode']);
    expect(runtime.litIssuedWarnings === before).to.equal(true);
  });

  it('captures only the warnings in scope and forwards every other one', async () => {
    const store = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings!;
    const warn = console.warn;
    const forwarded: unknown[][] = [];
    console.warn = (...args: unknown[]) => void forwarded.push(args);
    store.add('lyra-test:seeded').add('lyra-test-scope:issued');
    try {
      const run = () => {
        devWarnOnce('lyra-test:seeded', 'seeded');
        devWarnOnce('lyra-test-scope:issued', 'in scope');
        console.warn('plain', 'detail');
        devWarnOnce('lyra-test:other', 'other', 1);
        devWarnOnce('lyra-test-scope:fresh', 'in scope too');
      };
      expect(await captureDevWarnings(run, ['lyra-test-scope:'])).to.deep.equal(['in scope', 'in scope too']);
      expect(forwarded).to.deep.equal([['plain', 'detail'], ['other', 1]]);
      expect(store.has('lyra-test-scope:issued')).to.equal(true);
      expect(store.has('lyra-test-scope:fresh'), 'a captured key is not left behind').to.equal(false);

      // A seed that is only re-armed warns again inside the run and is seeded again afterwards.
      store.add('lyra-test-rearm:seeded').add('lyra-test-rearm:quiet');
      forwarded.length = 0;
      await captureKeyedWarnings({ captures: key => key.startsWith('lyra-test-scope:'), rearms: key => key.startsWith('lyra-test-rearm:') },
        () => { devWarnOnce('lyra-test-rearm:seeded', 'again'); });
      expect(forwarded).to.deep.equal([['again']]);
      expect(['lyra-test-rearm:seeded', 'lyra-test-rearm:quiet'].map(key => store.has(key))).to.deep.equal([true, true]);

      const usage = { tag: 'lr-test', kind: 'property', name: 'old' } as const;
      const key = deprecationWarningKey(usage.tag, usage.kind, usage.name);
      forwarded.length = 0;
      const deprecations = await captureDeprecationWarnings([usage], () => {
        devWarnOnce(key, 'deprecated', 'use', 'new');
        console.warn('unrelated');
      });
      expect(deprecations).to.deep.equal([{ key, message: 'deprecated use new' }]);
      expect(forwarded).to.deep.equal([['unrelated']]);
    } finally {
      console.warn = warn;
      for (const key of [...store]) if (key.startsWith('lyra-test')) store.delete(key);
    }
  });

  it('registers no catalog with the table fixtures', () => {
    expect(getRegisteredLyraLocales()).to.not.include('ar');
  });

  it('leaves console.warn alone when the table hooks never ran their setup', () => {
    const scope = globalThis as unknown as Record<'beforeEach' | 'afterEach', (hook: () => void) => void>;
    const { beforeEach: originalBefore, afterEach: originalAfter } = scope;
    let teardown: (() => void) | undefined;
    scope.beforeEach = () => undefined;
    scope.afterEach = (hook) => { teardown = hook; };
    try {
      installTableTestHooks();
    } finally {
      scope.beforeEach = originalBefore;
      scope.afterEach = originalAfter;
    }
    const warn = console.warn;
    teardown!();
    const kept = console.warn === warn;
    console.warn = warn;
    expect(kept).to.equal(true);
  });

  it('records shadow-root markup and slash-separated style attributes, not URL paths', async () => {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    const writes = await recordInlineStyleWrites(() => {
      root.innerHTML = '<style>b { color: red }</style>';
      host.innerHTML = '<div/style="color: red"></div>';
      host.innerHTML = '<a href="https://example.test/style=1">x</a>';
    });
    expect(writes).to.have.length(2);
    expect(writes[0]).to.contain('#shadow-root of <div>');
    expect(writes[1]).to.contain('innerHTML on <div>');
  });
});

describe('rendered-state helpers', () => {
  it('rejects text the canvas cannot parse as a color', async () => {
    expect(toRgba('#000')).to.deep.equal([0, 0, 0, 255]);
    expect(toRgba('white')).to.deep.equal([255, 255, 255, 255]);
    expect(await failure(() => toRgba('not-a-color'))).to.contain('not-a-color');
    expect(await failure(() => toRgba(''))).to.contain('is not a color');
  });

  it('reads whitespace, coarse-pointer and scrollbar rules of another document', () => {
    const frame = mounted(document.createElement('iframe'));
    cleanups.push(() => frame.remove());
    const doc = frame.contentDocument!;
    const view = frame.contentWindow as Window & typeof globalThis;
    const host = doc.createElement('div');
    doc.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<p part="text" style="white-space: pre">\n  </p>';
    expect(renderedTemplateWhitespace(doc.body)).to.deep.equal(['"\\n  " in p[part="text"]']);
    const sheet = new view.CSSStyleSheet();
    sheet.replaceSync('[part="text"] { scrollbar-width: thin } @media (hover: none), (pointer: coarse) { p { color: rgb(1, 2, 3) } } @media (hover: none) and (pointer: coarse) { p { color: rgb(4, 5, 6) } }');
    root.adoptedStyleSheets = [sheet];
    const paragraph = root.querySelector('p')!;
    expect(readScrollbarWidth(paragraph, '[part="text"]')).to.equal('thin');
    // Both readings belong to the window that renders the element.
    const reads: string[] = [];
    const ambient = { getComputedStyle: window.getComputedStyle, supports: CSS.supports };
    window.getComputedStyle = ((...args: Parameters<typeof ambient.getComputedStyle>) => {
      reads.push('getComputedStyle'); return ambient.getComputedStyle.apply(window, args);
    });
    CSS.supports = ((...args: Parameters<typeof CSS.supports>) => { reads.push('supports'); return ambient.supports.apply(CSS, args); }) as typeof CSS.supports;
    try {
      readScrollbarWidth(paragraph, '[part="text"]');
      readScrollbarColor(paragraph);
    } finally {
      window.getComputedStyle = ambient.getComputedStyle;
      CSS.supports = ambient.supports;
    }
    expect(reads).to.deep.equal([]);
    const restore = forceCoarsePointer(host);
    expect(view.getComputedStyle(paragraph).color).to.equal('rgb(4, 5, 6)');
    restore();
  });

  it('gives up on a transform that never settles', async () => {
    const group = document.createElement('div');
    let frames = 0;
    const oscillate = (): void => {
      group.setAttribute('transform', String(frames % 2));
      if (++frames < 60) requestAnimationFrame(oscillate);
    };
    oscillate();
    expect(await failure(() => settledTransform(group, { maxFrames: 20 }))).to.contain('never settled within 20 frames');
  });

  it('names the element focused when the opener wait times out', async () => {
    const host = mounted(document.createElement('div'));
    const first = host.appendChild(document.createElement('input'));
    const last = host.appendChild(document.createElement('textarea'));
    cleanups.push(() => host.remove());
    const message = await failure(() => expectFocusReturnsToReshownOpener({
      host,
      closeEvent: 'closed',
      open: async () => first.focus(),
      close: async () => {
        host.dispatchEvent(new Event('closed'));
        setTimeout(() => last.focus(), 100);
      },
    }));
    expect(message).to.contain('focus stayed on textarea');
  });
});

describe('measurement helpers', () => {
  it('counts every layout read in a benchmark', async () => {
    const host = mounted(document.createElement('div'));
    cleanups.push(() => host.remove());
    const { layoutReads } = await benchmark(host, () => {
      void host.offsetWidth;
      host.getBoundingClientRect();
    }, async () => {}, 3);
    expect(layoutReads).to.equal(6);
  });

  it('counts array searches wherever the fixture entry sits, from any start, NaN included', () => {
    const cost = (run: () => unknown) => measureArrayMembership('fixture-', run).comparisons;
    const mixed: unknown[] = ['other', 'fixture-1', NaN, 'fixture-2'];
    expect(cost(() => mixed.includes('fixture-2'))).to.equal(4);
    expect(cost(() => mixed.includes('absent'))).to.equal(4);
    expect(cost(() => mixed.includes(NaN))).to.equal(3);
    expect(cost(() => mixed.includes('fixture-2', 2))).to.equal(2);
    expect(cost(() => mixed.includes('fixture-2', -1))).to.equal(1);
    expect(cost(() => mixed.includes('absent', 9))).to.equal(0);
    expect(cost(() => ['other', 'absent'].includes('absent'))).to.equal(0);

    const [first, second] = [document.createElement('i'), document.createElement('b')];
    const elements: unknown[] = [document.createElement('p'), first, NaN, second];
    const lookups = (run: () => unknown) => measureElementArrayLookups([first, second], () => void run());
    expect(lookups(() => elements.indexOf(second))).to.equal(4);
    expect(lookups(() => elements.includes(second, 1))).to.equal(3);
    expect(lookups(() => elements.indexOf(second, -2))).to.equal(2);
    expect(lookups(() => elements.includes(NaN))).to.equal(3);
    expect(lookups(() => elements.indexOf(NaN))).to.equal(4);
    expect(lookups(() => [document.body].includes(document.body))).to.equal(0);
  });

  it('preserves a spied property and restores it once', () => {
    const target = { run: () => 1 };
    const spy = countCalls(target, 'run');
    expect(Object.keys(target)).to.deep.equal(['run']);
    target.run();
    expect(spy.calls).to.equal(1);
    spy.restore();
    const later = (): number => 2;
    target.run = later;
    spy.restore();
    expect(target.run === later).to.equal(true);
  });
});

describe('map helpers', () => {
  const flags = (target: object, key: PropertyKey) => {
    const descriptor = Object.getOwnPropertyDescriptor(target, key)!;
    return [descriptor.configurable, descriptor.enumerable, descriptor.writable];
  };

  it('puts back the exact globals in place when the stubs were installed', () => {
    const canvas = HTMLCanvasElement.prototype;
    const observer = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver')!;
    const context = Object.getOwnPropertyDescriptor(canvas, 'getContext')!;
    const before = [flags(window, 'IntersectionObserver'), flags(canvas, 'getContext')];
    const own = canvas.getContext;
    const replacement = function (this: HTMLCanvasElement, ...args: Parameters<typeof own>) {
      return own.apply(this, args);
    } as typeof own;
    try {
      installCameraPeerEnvironment()();
      expect([flags(window, 'IntersectionObserver'), flags(canvas, 'getContext')]).to.deep.equal(before);
      canvas.getContext = replacement;
      stubMapEnvironment();
      restoreMapEnvironment();
      expect(canvas.getContext === replacement).to.equal(true);
    } finally {
      Object.defineProperty(window, 'IntersectionObserver', observer);
      Object.defineProperty(canvas, 'getContext', context);
    }
  });

  it('delivers a scripted engine event to a once() listener a single time', () => {
    const engine = new ScriptedOverlayMap({ center: [0, 0], zoom: 1 });
    let calls = 0;
    engine.once('load', () => { calls++; });
    engine.fire('load');
    engine.fire('load');
    expect(calls).to.equal(1);
    engine.remove();
  });

  it('releases a removed scripted engine and its listeners', () => {
    const before = ScriptedOverlayMap.instances.length;
    const engine = new ScriptedOverlayMap({ center: [0, 0], zoom: 1 });
    let calls = 0;
    engine.on('move', () => { calls++; });
    engine.remove();
    engine.remove();
    engine.fire('move');
    expect(calls).to.equal(0);
    expect(ScriptedOverlayMap.instances.length).to.equal(before);
  });
});
