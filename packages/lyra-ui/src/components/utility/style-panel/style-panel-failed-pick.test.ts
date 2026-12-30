import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraStylePanel, LyraStylePanelFailureAxis } from './style-panel.class.js';
import '../../lr-style-panel.js';
import { getLyraStyle, setLyraStyle } from '../../../theme/theme.js';
import type { LyraSegmented } from '../../layout/segmented/segmented.class.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraSwatchPicker } from '../../forms/swatch-picker/swatch-picker.class.js';

const LOADER_KEY = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');
const doc = document as unknown as Record<symbol, unknown>;
let previousLoader: unknown;
let previousRecord: string | null;
/** Whether the stubbed optional sheets load; flipped to `true` to let a retry succeed. */
let loads = false;
let previousSheets: CSSStyleSheet[];
let sheets: CSSStyleSheet[];

before(async () => {
  sheets = await Promise.all(['theme.css', 'density.css', 'accents.css', 'surfaces/glass.css'].map(async (path) => {
    const response = await fetch(new URL(`../../../${path}`, import.meta.url));
    if (!response.ok) throw new Error(`Missing style fixture: ${path}`);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await response.text());
    return sheet;
  }));
});

function resetStyle(): void {
  setLyraStyle({
    mode: 'light', look: null, surface: null, density: null, accent: null, overrides: null,
    accentBackground: null, surfaceOpacity: null,
  });
}

beforeEach(() => {
  previousRecord = localStorage.getItem('lyra-theme');
  previousLoader = doc[LOADER_KEY];
  previousSheets = document.adoptedStyleSheets;
  document.adoptedStyleSheets = [...previousSheets, ...sheets];
  loads = false;
  resetStyle();
  setLyraStyle({ look: 'lyra', surface: 'solid', density: 'comfortable', accent: 'ruby' });
  doc[LOADER_KEY] = {
    failed: '',
    pending: '',
    ensure: () => Promise.resolve(loads),
    ensureField: (field: string) => (
      ['look', 'surface', 'density', 'accent'].includes(field) ? Promise.resolve(loads) : undefined
    ),
  };
});

afterEach(() => {
  if (previousLoader === undefined) delete doc[LOADER_KEY];
  else doc[LOADER_KEY] = previousLoader;
  resetStyle();
  setLyraStyle({ mode: 'unset' });
  document.adoptedStyleSheets = previousSheets;
  if (previousRecord === null) localStorage.removeItem('lyra-theme');
  else localStorage.setItem('lyra-theme', previousRecord);
});

async function settled(el: LyraStylePanel): Promise<void> {
  await el.updateComplete;
  for (const child of el.shadowRoot!.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>('*')) {
    await child.updateComplete;
  }
}

function part<T extends HTMLElement>(panel: LyraStylePanel, name: string): T {
  return panel.shadowRoot!.querySelector<T>(`[part~="${name}"]`)!;
}

interface Recorder {
  errors: string[];
  clears: string[][];
  changes: string[][];
}

function record(panel: LyraStylePanel): Recorder {
  const log: Recorder = { errors: [], clears: [], changes: [] };
  panel.addEventListener('lr-style-error', (event) => { log.errors.push(`${event.detail.axis}:${event.detail.value}`); });
  panel.addEventListener('lr-style-error-clear', (event) => { log.clears.push([...event.detail.axes]); });
  panel.addEventListener('lr-change', (event) => { log.changes.push([...event.detail.changed]); });
  return log;
}

function segmentButton(control: LyraSegmented, value: string): HTMLElement {
  const index = control.items.findIndex((item) => item.value === value);
  return control.shadowRoot!.querySelector<HTMLElement>(`[part~="segment"][data-index="${index}"]`)!;
}

function swatchButton(control: LyraSwatchPicker, value: string): HTMLElement {
  const index = control.items.findIndex((item) => item.value === value);
  return control.shadowRoot!.querySelectorAll<HTMLElement>('button')[index]!;
}

async function pickLook(control: LyraSelect, value: string): Promise<void> {
  control.open = true;
  await control.updateComplete;
  await aTimeout(0);
  control.shadowRoot!.querySelector<HTMLElement>(`[part~="option"][data-value="${value}"]`)!.click();
  await control.updateComplete;
}

interface AxisCase {
  axis: LyraStylePanelFailureAxis;
  fallback: string;
  picked: string;
  current: () => string | null;
  /** Activates `value` on the axis control with a pointer. */
  pick: (panel: LyraStylePanel, value: string) => Promise<void>;
}

const AXIS_CASES: readonly AxisCase[] = [
  {
    axis: 'surface', fallback: 'solid', picked: 'glass', current: () => getLyraStyle().surface,
    pick: async (panel, value) => { segmentButton(part<LyraSegmented>(panel, 'surface'), value).click(); },
  },
  {
    axis: 'density', fallback: 'comfortable', picked: 'compact', current: () => getLyraStyle().density,
    pick: async (panel, value) => { segmentButton(part<LyraSegmented>(panel, 'density'), value).click(); },
  },
  {
    axis: 'accent', fallback: 'ruby', picked: 'emerald', current: () => getLyraStyle().accentName,
    pick: async (panel, value) => { swatchButton(part<LyraSwatchPicker>(panel, 'accent-picker'), value).click(); },
  },
  {
    axis: 'look', fallback: 'lyra', picked: 'shadcn', current: () => getLyraStyle().look,
    pick: async (panel, value) => { await pickLook(part<LyraSelect>(panel, 'look'), value); },
  },
];

async function failPick(panel: LyraStylePanel, log: Recorder, c: AxisCase): Promise<void> {
  await c.pick(panel, c.picked);
  await waitUntil(() => log.errors.length === 1, `the ${c.axis} failure is reported`);
  expect(log.errors).to.deep.equal([`${c.axis}:${c.picked}`]);
  expect(c.current()).to.equal(c.fallback);
  await settled(panel);
}

describe('<lr-style-panel> re-picking the fallback discards a failed pick', () => {
  for (const c of AXIS_CASES) {
    it(`${c.axis}: re-picking the current choice clears the failure, notifies the host and retry() keeps it`, async () => {
      const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes=${c.axis}></lr-style-panel>`);
      await settled(panel);
      const log = record(panel);
      await failPick(panel, log, c);

      await c.pick(panel, c.fallback);
      expect(log.clears).to.deep.equal([[c.axis]]);
      expect(log.changes, 'an unchanged pick writes nothing').to.deep.equal([]);

      loads = true;
      panel.retry();
      await aTimeout(30);
      expect(c.current(), 'the newest explicit choice wins').to.equal(c.fallback);
      expect(log.changes).to.deep.equal([]);
      expect(log.errors).to.have.length(1);
    });
  }

  it('keyboard activation of the current segment is equivalent, and focus alone does nothing', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface"></lr-style-panel>`);
    await settled(panel);
    const log = record(panel);
    await failPick(panel, log, AXIS_CASES[0]!);

    const solid = segmentButton(part<LyraSegmented>(panel, 'surface'), 'solid');
    await focusByKeyboard(solid);
    await aTimeout(0);
    expect(log.clears, 'focus is not a choice').to.deep.equal([]);
    await sendKeys({ press: 'Space' });
    await waitUntil(() => log.clears.length === 1, 'Space re-picks the current segment');
    expect(log.clears).to.deep.equal([['surface']]);

    loads = true;
    panel.retry('surface');
    await aTimeout(30);
    expect(getLyraStyle().surface).to.equal('solid');
  });

  it('a newer successful pick still clears the failure', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="density"></lr-style-panel>`);
    await settled(panel);
    const log = record(panel);
    await failPick(panel, log, AXIS_CASES[1]!);

    loads = true;
    await AXIS_CASES[1]!.pick(panel, 'touch');
    await waitUntil(() => log.changes.length === 1, 'the newer pick applies');
    expect(log.clears).to.deep.equal([['density']]);
    expect(getLyraStyle().density).to.equal('touch');
    panel.retry();
    await aTimeout(30);
    expect(getLyraStyle().density).to.equal('touch');
    expect(log.changes).to.have.length(1);
  });

  it('retry() still replays the failures nobody overrode', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface density"></lr-style-panel>`);
    await settled(panel);
    const log = record(panel);
    await AXIS_CASES[0]!.pick(panel, 'glass');
    await AXIS_CASES[1]!.pick(panel, 'compact');
    await waitUntil(() => log.errors.length === 2, 'both failures are reported');
    await settled(panel);

    await AXIS_CASES[1]!.pick(panel, 'comfortable');
    expect(log.clears).to.deep.equal([['density']]);

    loads = true;
    panel.retry();
    await waitUntil(() => log.changes.length === 1, 'the surviving failure is retried');
    expect(log.changes).to.deep.equal([['surface']]);
    expect(getLyraStyle().surface).to.equal('glass');
    expect(getLyraStyle().density).to.equal('comfortable');
  });
});

describe('<lr-style-panel> discardFailed()', () => {
  async function twoFailures(): Promise<{ panel: LyraStylePanel; log: Recorder }> {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface density"></lr-style-panel>`);
    await settled(panel);
    const log = record(panel);
    await AXIS_CASES[0]!.pick(panel, 'glass');
    await AXIS_CASES[1]!.pick(panel, 'compact');
    await waitUntil(() => log.errors.length === 2, 'both failures are reported');
    return { panel, log };
  }

  it('discardFailed(axis) forgets that axis only and notifies once', async () => {
    const { panel, log } = await twoFailures();
    panel.discardFailed('density');
    panel.discardFailed('density');
    panel.discardFailed('look');
    expect(log.clears).to.deep.equal([['density']]);

    loads = true;
    panel.retry();
    await waitUntil(() => log.changes.length === 1, 'the kept failure is retried');
    expect(log.changes).to.deep.equal([['surface']]);
    expect(getLyraStyle().density).to.equal('comfortable');
  });

  it('discardFailed() forgets every failure in one notification', async () => {
    const { panel, log } = await twoFailures();
    let frozen = false;
    panel.addEventListener('lr-style-error-clear', (event) => {
      frozen = Object.isFrozen(event.detail) && Object.isFrozen(event.detail.axes);
    });
    panel.discardFailed();
    expect(log.clears).to.have.length(1);
    expect([...log.clears[0]!].sort()).to.deep.equal(['density', 'surface']);
    expect(frozen, 'the detail is immutable').to.equal(true);

    loads = true;
    panel.retry();
    await aTimeout(30);
    expect(log.changes).to.deep.equal([]);
    expect(getLyraStyle().surface).to.equal('solid');
    expect(getLyraStyle().density).to.equal('comfortable');
  });

  it('discardFailed() emits nothing without a remembered failure (unset regression)', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface density accent look"></lr-style-panel>`);
    await settled(panel);
    const log = record(panel);
    panel.discardFailed();
    panel.discardFailed('surface');
    await aTimeout(30);
    expect(log).to.deep.equal({ errors: [], clears: [], changes: [] });
  });

  it('re-picking the current choice confirms it to the host even when the failure is the host\'s own', async () => {
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="surface density accent look"></lr-style-panel>`);
    await settled(panel);
    const log = record(panel);
    segmentButton(part<LyraSegmented>(panel, 'surface'), 'solid').click();
    swatchButton(part<LyraSwatchPicker>(panel, 'accent-picker'), 'ruby').click();
    await pickLook(part<LyraSelect>(panel, 'look'), 'lyra');
    await aTimeout(30);
    expect(log).to.deep.equal({ errors: [], clears: [['surface'], ['accent'], ['look']], changes: [] });
  });
});

describe('<lr-style-panel> retrying a failed reset', () => {
  it('resets only what nobody chose since', async () => {
    setLyraStyle({ mode: 'light', surface: null });
    const defaultSurface = getLyraStyle().surface;
    setLyraStyle({ surface: defaultSurface === 'glass' ? 'solid' : 'glass', surfaceOpacity: 0.5, contrast: 'more' });
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="mode surface surface-opacity contrast"></lr-style-panel>`);
    await settled(panel);
    const log = record(panel);
    part(panel, 'reset').click();
    await waitUntil(() => log.errors.length === 1, 'the failed reset is reported');
    await settled(panel);
    segmentButton(part<LyraSegmented>(panel, 'mode'), 'dark').click();
    setLyraStyle({ surfaceOpacity: 0.7 });
    loads = true;
    panel.retry('surface');
    await waitUntil(() => getLyraStyle().surface === defaultSurface, 'the reset is retried');
    const { mode, surfaceOpacity, contrast } = getLyraStyle();
    expect({ mode, surfaceOpacity }).to.deep.equal({ mode: 'dark', surfaceOpacity: 0.7 });
    expect(contrast, 'an axis nobody touched is reset').to.not.equal('more');
  });

  it('aborts commit() if lr-style-error-clear disables the panel and ignores look resolution after adoption into another document', async () => {
    // 1. Disabling inside lr-style-error-clear aborts commit() (L734).
    const panel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="accent"></lr-style-panel>`);
    await settled(panel);
    const log = record(panel);
    await failPick(panel, log, AXIS_CASES[2]!);
    panel.addEventListener('lr-style-error-clear', () => { panel.disabled = true; }, { once: true });
    part<HTMLButtonElement>(panel, 'clear-accent').click();
    await settled(panel);
    expect(getLyraStyle().accentName).to.equal('ruby');
    expect(log.changes).to.deep.equal([]);

    // 2. Adopting the panel into another document before a pending look load resolves suppresses lr-change (L903).
    let resolveLook!: (ok: boolean) => void;
    doc[LOADER_KEY] = {
      failed: '',
      pending: '',
      ensure: () => new Promise<boolean>((resolve) => { resolveLook = resolve; }),
      ensureField: (field: string) => (
        field === 'look' ? new Promise<boolean>((resolve) => { resolveLook = resolve; }) : Promise.resolve(true)
      ),
    };
    const lookPanel = await fixture<LyraStylePanel>(html`<lr-style-panel axes="look"></lr-style-panel>`);
    await settled(lookPanel);
    const lookLog = record(lookPanel);
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      await pickLook(part<LyraSelect>(lookPanel, 'look'), 'shadcn');
      await waitUntil(() => typeof resolveLook === 'function', 'look load started');
      iframe.contentDocument!.body.append(lookPanel);
      resolveLook(true);
      await aTimeout(20);
      expect(lookLog.changes).to.deep.equal([]);
    } finally {
      resolveLook?.(false);
      iframe.remove();
    }
  });
});
