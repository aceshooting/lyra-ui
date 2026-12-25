import { expect } from '@open-wc/testing';
import '../components/lr-checkbox-group.js';
import '../components/lr-code-block.js';
import '../components/lr-code-editor.js';
import '../components/lr-drilldown-panel.js';
import '../components/lr-input.js';
import '../components/lr-video.js';
import { isComposedFocusAvailable } from './focus-navigation.js';
import { getNumberFormat } from './intl-cache.js';
import type { LyraElement } from './lyra-element.js';

type Loose = LyraElement & Record<string, unknown>;

async function mount(tag: string, set: Record<string, unknown> = {}): Promise<Loose> {
  const el = document.createElement(tag) as unknown as Loose;
  Object.assign(el, set);
  document.body.append(el);
  while (!(await el.updateComplete));
  return el;
}

async function rendersAfter(el: LyraElement, act: () => void): Promise<number> {
  let renders = 0;
  const controller = { hostUpdated: () => { renders++; } };
  el.addController(controller);
  act();
  while (!(await el.updateComplete));
  el.removeController(controller);
  return renders;
}

const collections: ReadonlyArray<[string, string, () => unknown[]]> = [
  ['lr-code-block', 'highlights', () => [{ id: 'a', anchor: { kind: 'line-range', startLine: 1, endLine: 1 } }]],
  ['lr-code-editor', 'diagnostics', () => [{ line: 1, severity: 'error', message: 'Broken' }]],
  ['lr-drilldown-panel', 'path', () => [{ nodeId: 'a', label: 'A' }]],
  ['lr-drilldown-panel', 'types', () => [{ type: 'a', label: 'A' }]],
];
for (const [tag, property, make] of collections) {
  it(`${tag} renders ${property} for a new array, not for the one it already took in`, async () => {
    const value = make();
    const el = await mount(tag, { 'aria-label': 'L', [property]: value });
    try {
      const published = el[property];
      expect(await rendersAfter(el, () => { el[property] = value; }), 'same array').to.equal(0);
      expect(await rendersAfter(el, () => { el[property] = published; }), 'published array').to.equal(0);
      expect(await rendersAfter(el, () => { el[property] = make(); }), 'new array').to.equal(1);
      expect(await rendersAfter(el, () => { el[property] = value; }), 'the first array again').to.equal(1);
    } finally { el.remove(); }
  });
}

it('lr-checkbox-group renders a custom error once', async () => {
  const el = await mount('lr-checkbox-group', { label: 'L' });
  const setError = (message: string) => () => { (el as unknown as { setCustomValidity(m: string): void }).setCustomValidity(message); };
  try {
    expect(await rendersAfter(el, setError(''))).to.equal(0);
    expect(await rendersAfter(el, setError('No'))).to.equal(1);
    expect(await rendersAfter(el, setError('No'))).to.equal(0);
    expect(await rendersAfter(el, setError(''))).to.equal(1);
  } finally { el.remove(); }
});

it('hands an unchanged validity to the browser once', async () => {
  const el = await mount('lr-input', { label: 'L', required: true });
  const original = ElementInternals.prototype.setValidity;
  let calls = 0;
  ElementInternals.prototype.setValidity = function (...args) { calls++; original.apply(this, args); };
  try {
    el.requestUpdate();
    while (!(await el.updateComplete));
    expect(calls, 'render without a change').to.equal(0);
    el['value'] = 'x';
    while (!(await el.updateComplete));
    expect(calls, 'valid').to.equal(1);
    expect((el as unknown as HTMLInputElement).checkValidity()).to.equal(true);
    el['value'] = '';
    while (!(await el.updateComplete));
    expect((el as unknown as HTMLInputElement).validity.valueMissing).to.equal(true);
  } finally {
    ElementInternals.prototype.setValidity = original;
    el.remove();
  }
});

it('asks once whether a focus target is rendered', () => {
  const button = document.createElement('button');
  document.body.append(button);
  let checks = 0;
  button.checkVisibility = (options) => { checks++; return Element.prototype.checkVisibility.call(button, options); };
  try {
    expect(isComposedFocusAvailable(button)).to.equal(true);
    expect(checks).to.equal(1);
    button.style.visibility = 'hidden';
    expect(isComposedFocusAvailable(button)).to.equal(false);
  } finally { button.remove(); }
});

it('inspects a frozen Intl option object once and an ordinary one every time', () => {
  const inspections = (options: Intl.NumberFormatOptions): number => {
    let count = 0;
    const watched = new Proxy(options, { ownKeys: (target) => { count++; return Reflect.ownKeys(target); } });
    const first = getNumberFormat('en', watched);
    const seen = count;
    expect(getNumberFormat('en', watched)).to.equal(first);
    expect(getNumberFormat('de', watched).resolvedOptions().locale).to.equal('de');
    return count - seen;
  };
  expect(inspections(Object.freeze({ maximumFractionDigits: 3 }))).to.equal(0);
  expect(inspections({ maximumFractionDigits: 3 })).to.be.greaterThan(0);
});

it('renders no panorama state for a flat lr-video', async () => {
  const el = document.createElement('lr-video') as unknown as Loose;
  const keys: PropertyKey[] = [];
  const own = el as unknown as { updated(changed: Map<PropertyKey, unknown>): void };
  const updated = own.updated;
  own.updated = function (changed) { keys.push(...changed.keys()); updated.call(this, changed); };
  document.body.append(el);
  try {
    while (!(await el.updateComplete));
    el.shadowRoot!.querySelector('video')!.dispatchEvent(new Event('loadeddata'));
    while (!(await el.updateComplete));
    expect(keys.filter((key) => String(key).startsWith('panoramaState') || key === 'panoramaMedia')).to.deep.equal([]);
  } finally { el.remove(); }
});
