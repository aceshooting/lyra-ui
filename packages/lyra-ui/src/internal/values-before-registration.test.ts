import { expect, waitUntil } from '@open-wc/testing';
import { LyraSwatchPicker } from '../components/forms/swatch-picker/swatch-picker.class.js';
import { LyraHeatmap } from '../components/data/heatmap/heatmap.class.js';
import { LyraSequenceStrip } from '../components/data/sequence-strip/sequence-strip.class.js';
import { LyraInput } from '../components/forms/input/input.class.js';
import { LyraPushToTalk } from '../components/conversation/push-to-talk/push-to-talk.class.js';
import { LyraLightbox } from '../components/media/lightbox/lightbox.class.js';
import { LyraPopover } from '../components/overlays/overlay/popover.class.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from './announcer.js';
import { LyraRadio } from '../components/forms/radio/radio.class.js';
import { LyraToggleGroup } from '../components/forms/toggle-group/toggle-group.class.js';
import { LyraPage } from '../components/layout/page/page.class.js';
import { LyraResponsivePanel } from '../components/layout/responsive-panel/responsive-panel.class.js';
import { LyraSplitPanel } from '../components/layout/split-panel/split-panel.class.js';
import { LyraMap } from '../components/media/map/map.class.js';
import '../components/lr-live-region.js';
import '../components/lr-lightbox-item.js';
import '../components/lr-pan-zoom.js';
import '../components/lr-radio-group.js';
import '../components/lr-toggle.js';

const matrix = { revision: 1, rowCount: 2, columnCount: 2, domain: { min: 0, max: 4 },
  query: (request: object) => [{ ...request, count: 4, validCount: 4, min: 0, max: 4, sum: 4 }],
  getCell: (row: number, col: number) => ({ value: row * 2 + col, rowLabel: `R${row}`, columnLabel: `C${col}` }) };
const sequence = { revision: 1, length: 3, getItem: (index: number) => ({ id: `id-${index}`, categoryId: 'a', label: `Exact ${index}` }),
  findIndex: (id: string) => Number(id.slice(3)),
  summarize: () => [{ startIndex: 0, endIndex: 3, categoryCounts: { a: 3 }, markerCount: 0, enabledCount: 3 }] };

// A parent that loads an inner element on demand sets its properties before the element is registered.
for (const [name, Base, values, shown] of [
  ['picker', LyraSwatchPicker, { mode: 'gemstone', value: 'ruby', items: [{ value: 'ruby', color: '#b33', label: 'Ruby', gemstone: 'ruby' }] },
    (root: ShadowRoot) => !!root.querySelector('[part="swatch-icon"] svg')],
  ['heatmap', LyraHeatmap, { accessibleCells: true, matrixSource: matrix, colorSteps: ['rgb(1, 2, 3)', 'rgb(4, 5, 6)'] },
    (root: ShadowRoot) => root.querySelectorAll('[part="cell"]').length === 4
      && getComputedStyle(root.querySelector('[part="legend"] .bar')!).backgroundImage.includes('rgb(1, 2, 3)')],
  ['strip', LyraSequenceStrip, { source: sequence }, (root: ShadowRoot) => !!root.querySelector('[data-range-start]')],
  ['input', LyraInput, { value: '1234', formatValue: (value: string) => `#${value}` }, (root: ShadowRoot) => root.querySelector('input')?.value === '#1234'],
  ['push-to-talk', LyraPushToTalk, { mode: 'toggle' }, (root: ShadowRoot) =>
    (root.host as LyraPushToTalk).mode === 'toggle' && root.host.getAttribute('mode') === 'toggle'],
  ['page', LyraPage, { mobileBreakpoint: '200px' }, (root: ShadowRoot) => root.host.getAttribute('view') === 'desktop'],
  ['responsive-panel', LyraResponsivePanel, { overlayBreakpoint: '200px' }, (root: ShadowRoot) => !!root.querySelector('[part="base"].inline')],
] as const) {
  it(`uses the values that a ${name} got before its registration`, async () => {
    const tag = `early-value-${name}`;
    const element = Object.assign(document.createElement(tag), values);
    element.style.inlineSize = '320px';
    document.body.append(element);
    customElements.define(tag, class extends (Base as unknown as new () => HTMLElement) {});
    try {
      await waitUntil(() => shown(element.shadowRoot!), `${name} never showed its content`, { timeout: 4000 });
    } finally {
      element.remove();
    }
  });
}

it('keeps initially open popovers in their separate groups', async () => {
  const host = document.createElement('div');
  host.innerHTML = `
    <lr-popover open><button slot="trigger">First</button>A</lr-popover>
    <lr-popover open><button slot="trigger">Second</button>B</lr-popover>
    <lr-popover open><button slot="trigger">Third</button>C</lr-popover>`;
  const popovers = [...host.querySelectorAll('lr-popover')];
  popovers[1]!.group = 'shipping';
  popovers[2]!.group = 'billing';
  document.body.append(host);
  try {
    customElements.define('lr-popover', class extends LyraPopover {});
    await Promise.all(popovers.map(popover => popover.updateComplete));
    expect(popovers.map(popover => popover.open)).to.deep.equal([true, true, true]);
  } finally {
    host.remove();
  }
});

it('announces lightbox navigation but stays silent on the initial image', async () => {
  const name = 'early-value-lightbox';
  const src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
  const box = document.createElement(name) as LyraLightbox;
  box.images = [{ src, alt: 'First' }, { src, alt: 'Second' }];
  box.index = 1;
  box.open = true;
  document.body.append(box);
  try {
    customElements.define(name, class extends LyraLightbox {});
    await box.updateComplete;
    const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
    expect(box.index).to.equal(1);
    expect(sink.childElementCount).to.equal(0);
    box.goTo(0);
    await box.updateComplete;
    expect(sink.textContent).to.equal('Image 1 of 2');
  } finally {
    box.remove();
  }
});

it('uses a radio name set before registration without clearing another selection', async () => {
  const form = document.createElement('form');
  form.innerHTML = `
    <lr-radio name="a" checked value="1">First</lr-radio>
    <lr-radio name="a" checked value="2">Second</lr-radio>
    <lr-radio-group name="group" value="3">
      <lr-radio name="a" value="3">Third</lr-radio>
      <lr-radio name="a" value="4">Fourth</lr-radio>
    </lr-radio-group>`;
  const other = document.createElement('form');
  const radios = [...form.querySelectorAll('lr-radio')];
  const group = form.querySelector('lr-radio-group')!;
  const events: string[] = [];
  for (const type of ['input', 'change', 'lr-input', 'lr-change', 'lr-change-request', 'lr-radio-select-request']) {
    form.addEventListener(type, () => events.push(type));
  }
  radios[1]!.name = 'b';
  customElements.define('lr-radio', class extends LyraRadio {});
  customElements.upgrade(form);
  document.body.append(form, other);
  try {
    // A checked peer that already left this form cannot win its pending selection.
    const moving = document.createElement('lr-radio');
    moving.name = 'a';
    moving.value = '5';
    moving.checked = true;
    form.append(moving);
    other.append(moving);
    await Promise.all([group, moving, ...radios].map(control => control.updateComplete));
    expect(new FormData(other).getAll('a')).to.deep.equal(['5']);
    expect(radios.map((radio) => radio.checked)).to.deep.equal([true, true, true, false]);
    expect([...new FormData(form)]).to.deep.equal([['a', '1'], ['b', '2'], ['group', '3']]);
    expect(events).to.deep.equal([]);
  } finally {
    other.remove();
    form.remove();
  }
});

it('keeps both toggles pressed when multiple selection was set before registration', async () => {
  const group = document.createElement('lr-toggle-group');
  group.setAttribute('selection-mode', 'single');
  group.innerHTML = '<lr-toggle value="a" pressed>A</lr-toggle><lr-toggle value="b" pressed>B</lr-toggle>';
  group.selectionMode = 'multiple';
  customElements.define('lr-toggle-group', class extends LyraToggleGroup {});
  customElements.upgrade(group);
  document.body.append(group);
  try {
    const toggles = [...group.querySelectorAll('lr-toggle')];
    await Promise.all([group, ...toggles].map((control) => control.updateComplete));
    expect(group.value).to.deep.equal(['a', 'b']);
    expect(toggles.map((toggle) => toggle.pressed)).to.deep.equal([true, true]);
  } finally {
    group.remove();
  }
});

it('keeps an early split orientation over conflicting markup', async () => {
  const name = 'early-value-split-panel';
  const panel = document.createElement(name) as LyraSplitPanel;
  panel.setAttribute('orientation', 'horizontal');
  panel.setAttribute('vertical', '');
  panel.orientation = 'vertical';
  document.body.append(panel);
  try {
    customElements.define(name, class extends LyraSplitPanel {});
    await panel.updateComplete;
    expect(panel.orientation).to.equal('vertical');
    expect(panel.shadowRoot!.querySelector('[part="base"]')?.getAttribute('data-orientation')).to.equal('vertical');
  } finally {
    panel.remove();
  }
});

it('loads only the map engine selected before registration', async () => {
  const tag = 'early-value-map';
  const engines: string[] = [];
  const element = document.createElement(tag) as LyraMap;
  element.engine = 'maplibre';
  document.body.append(element);
  try {
    customElements.define(tag, class extends LyraMap {
      constructor() {
        super();
        (this as unknown as { loadLibrary(engine: string): Promise<null> }).loadLibrary = async engine => {
          engines.push(engine);
          return null;
        };
      }
    });
    await element.updateComplete;
    expect(engines).to.deep.equal(['maplibre']);
    // An ordinary write after connection selects the engine for the next connection only.
    const later = document.createElement(tag) as LyraMap;
    document.body.append(later);
    try {
      later.engine = 'maplibre';
      await later.updateComplete;
      expect(engines).to.deep.equal(['maplibre', 'modular']);
    } finally {
      later.remove();
    }
  } finally {
    element.remove();
  }
});
