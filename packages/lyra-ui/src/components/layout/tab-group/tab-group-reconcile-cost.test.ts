import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from './tab-group.class.js';
import type { LyraTab } from './tab.class.js';

interface Descriptor {
  slotName: string;
  label: string;
  disabled: boolean;
  inert: boolean;
  element: LyraTab;
}
interface Reconciliation {
  tabs: Descriptor[];
  syncTabs(): void;
  syncElementActiveState(): void;
  willUpdate(changed: Map<string, unknown>): void;
}

async function mount(count: number) {
  const names = Array.from({ length: count }, (_, index) => `reconcile-${index}`);
  const group = await fixture<LyraTabGroup>(html`<lr-tab-group>
    ${names.map(name => html`<lr-tab panel=${name}>${name}</lr-tab>`)}
    ${[...names].reverse().map(name => html`<lr-tab-panel name=${name}>${name} content</lr-tab-panel>`)}
  </lr-tab-group>`);
  await waitUntil(() => group.shadowRoot!.querySelectorAll('[part="tab"]').length === count);
  return { group, names, model: group as unknown as Reconciliation };
}

for (const count of [32, 64]) {
  it(`matches ${count} reversed panels with linear name reads`, async () => {
    const { group, names, model } = await mount(count);
    const panels = [...group.querySelectorAll('lr-tab-panel')];
    let reads = 0;
    const originals = panels.map(panel => panel.getAttribute);
    panels.forEach((panel, index) => {
      panel.getAttribute = function (name: string) {
        if (name === 'name') reads++;
        return originals[index]!.call(this, name);
      };
    });
    try { model.syncTabs(); }
    finally { panels.forEach((panel, index) => { panel.getAttribute = originals[index]!; }); }
    expect(model.tabs.map(tab => tab.slotName)).to.deep.equal(names);
    expect(panels.map(panel => panel.slot)).to.deep.equal([...names].reverse());
    expect(reads).to.be.at.most(count * 4);
  });
}

it('mirrors active descriptor identity with linear element reads', async () => {
  const { group, names, model } = await mount(64);
  group.active = names.at(-1)!;
  await group.updateComplete;
  let reads = 0;
  const descriptors = model.tabs.map(tab => Object.getOwnPropertyDescriptor(tab, 'element')!);
  model.tabs.forEach((tab, index) => Object.defineProperty(tab, 'element', {
    configurable: true, enumerable: true,
    get() { reads++; return descriptors[index]!.value as LyraTab; },
  }));
  try { model.syncElementActiveState(); }
  finally { model.tabs.forEach((tab, index) => Object.defineProperty(tab, 'element', descriptors[index]!)); }
  expect([...group.querySelectorAll('lr-tab[active]')].map(tab => tab.getAttribute('panel'))).to.deep.equal([names.at(-1)]);
  expect([...group.querySelectorAll('lr-tab-panel[active]')].map(panel => panel.getAttribute('name'))).to.deep.equal([names.at(-1)]);
  expect(reads).to.be.at.most(names.length * 2);
});

it('repairs a removed active descriptor in former order with linear name reads', async () => {
  const { group, names, model } = await mount(64);
  group.active = names[16]!;
  await group.updateComplete;
  const previous = model.tabs;
  const live = previous.filter(tab => tab.slotName !== group.active).reverse();
  let reads = 0;
  const descriptors = live.map(tab => Object.getOwnPropertyDescriptor(tab, 'slotName')!);
  live.forEach((tab, index) => Object.defineProperty(tab, 'slotName', {
    configurable: true, enumerable: true,
    get() { reads++; return descriptors[index]!.value as string; },
  }));
  const events: string[] = [];
  group.addEventListener('lr-tab-hide', event => events.push(`hide:${(event as CustomEvent<{ name: string }>).detail.name}`));
  group.addEventListener('lr-tab-show', event => events.push(`show:${(event as CustomEvent<{ name: string }>).detail.name}`));
  try {
    model.tabs = live;
    model.willUpdate(new Map([['tabs', previous]]));
  } finally {
    live.forEach((tab, index) => Object.defineProperty(tab, 'slotName', descriptors[index]!));
  }
  await Promise.resolve();
  expect(group.active).to.equal(names[17]);
  expect(events).to.deep.equal([`hide:${names[16]}`, `show:${names[17]}`]);
  expect(reads).to.be.at.most(names.length * 8);
});

it('keeps the first duplicate descriptor and panel projection while mirroring all named panels', async () => {
  const group = await fixture<LyraTabGroup>(html`<lr-tab-group active="same">
    <lr-tab panel="same">First label</lr-tab><lr-tab panel="same">Second label</lr-tab>
    <lr-tab-panel name="same" id="first">First panel</lr-tab-panel>
    <lr-tab-panel name="same" id="second">Second panel</lr-tab-panel>
  </lr-tab-group>`);
  await waitUntil(() => group.shadowRoot!.querySelectorAll('[part="tab"]').length === 1);
  const model = group as unknown as Reconciliation;
  expect(model.tabs.map(tab => tab.label)).to.deep.equal(['First label']);
  expect(group.querySelector('#first')!.getAttribute('slot')).to.equal('same');
  expect(group.querySelector('#second')!.getAttribute('slot')).to.equal(null);
  expect(group.querySelectorAll('lr-tab[active]').length).to.equal(1);
  expect(group.querySelectorAll('lr-tab-panel[active]').length).to.equal(2);
});

it('skips tablist scrollWidth reads for empty groups and fill-body toggles', async () => {
  const empty = await fixture<LyraTabGroup>(html`<lr-tab-group></lr-tab-group>`);
  await empty.updateComplete;
  const emptyList = empty.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
  const scrollWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth')!;
  let emptyReads = 0;
  Object.defineProperty(emptyList, 'scrollWidth', {
    configurable: true,
    get() { emptyReads += 1; return scrollWidth.get!.call(this); },
  });
  try {
    for (const attr of ['fill-body', 'fixed-scroll-controls', 'without-panels', 'no-scroll-controls'] as const) {
      empty.toggleAttribute(attr);
      await empty.updateComplete;
    }
    expect(emptyReads, 'empty tab-group never reads scrollWidth on attribute toggles').to.equal(0);
  } finally {
    Reflect.deleteProperty(emptyList, 'scrollWidth');
  }

  const { group } = await mount(4);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const list = group.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
  let fillBodyReads = 0;
  Object.defineProperty(list, 'scrollWidth', {
    configurable: true,
    get() { fillBodyReads += 1; return scrollWidth.get!.call(this); },
  });
  try {
    group.fillBody = true;
    await group.updateComplete;
    group.fillBody = false;
    await group.updateComplete;
    expect(fillBodyReads, 'fill-body toggles never re-measure tablist scrollWidth').to.equal(0);
  } finally {
    Reflect.deleteProperty(list, 'scrollWidth');
  }
});

it('reads plain-text tab labels without getComputedStyle or checkVisibility', async () => {
  const group = await fixture<LyraTabGroup>(html`<lr-tab-group>
    ${Array.from({ length: 8 }, (_, index) => html`<lr-tab panel=${`t${index}`}>Tab ${index}</lr-tab>`)}
    <lr-tab panel="split">${1}. ${'Core'}</lr-tab>
    <lr-tab panel="foreign">Alpha<span slot="other">ignored</span>Beta</lr-tab>
    <lr-tab panel="empty"></lr-tab>
  </lr-tab-group>`);
  await group.updateComplete;
  const model = group as unknown as Reconciliation;
  const originalStyle = window.getComputedStyle;
  const originalCheck = Element.prototype.checkVisibility;
  let styleReads = 0;
  let visibilityChecks = 0;
  window.getComputedStyle = ((...args: Parameters<typeof window.getComputedStyle>) => {
    styleReads += 1;
    return originalStyle.apply(window, args);
  }) as typeof window.getComputedStyle;
  if (typeof originalCheck === 'function') {
    Element.prototype.checkVisibility = function (...args: Parameters<Element['checkVisibility']>) {
      visibilityChecks += 1;
      return originalCheck.apply(this, args);
    };
  }
  try {
    model.syncTabs();
  } finally {
    window.getComputedStyle = originalStyle;
    if (originalCheck) Element.prototype.checkVisibility = originalCheck;
  }
  expect(styleReads, 'plain-text tab labels should not read computed style').to.equal(0);
  expect(visibilityChecks, 'plain-text tab labels should not call checkVisibility').to.equal(0);
  expect(model.tabs.map((tab) => tab.label)).to.deep.equal([
    ...Array.from({ length: 8 }, (_, index) => `Tab ${index}`),
    '1. Core',
    'Alpha Beta',
    'empty',
  ]);
});

it('hoists isHostLayoutRendered to one host checkVisibility call per syncTabs for rich tabs', async () => {
  const group = await fixture<LyraTabGroup>(html`<lr-tab-group>
    ${Array.from({ length: 8 }, (_, index) => html`<lr-tab panel=${`r${index}`}><span>Rich ${index}</span></lr-tab>`)}
  </lr-tab-group>`);
  await group.updateComplete;
  const model = group as unknown as Reconciliation;
  const originalCheck = Element.prototype.checkVisibility;
  let hostChecks = 0;
  if (typeof originalCheck === 'function') {
    Element.prototype.checkVisibility = function (...args: Parameters<Element['checkVisibility']>) {
      if (this === group) hostChecks += 1;
      return originalCheck.apply(this, args);
    };
  }
  try {
    model.syncTabs();
  } finally {
    if (originalCheck) Element.prototype.checkVisibility = originalCheck;
  }
  if (typeof originalCheck === 'function') {
    expect(hostChecks, 'host layout visibility is evaluated once per syncTabs').to.equal(1);
  }
  expect(model.tabs.map((tab) => tab.label)).to.deep.equal(
    Array.from({ length: 8 }, (_, index) => `Rich ${index}`),
  );
});

it('keeps accessible names for hidden tab groups, hidden tabs, excluded plain tabs and over-ceiling text', async () => {
  const longText = 'x'.repeat(4_200);
  const root = await fixture<HTMLElement>(html`<div>
    <style>.css-hidden-tab { display: none; }</style>
    <lr-tab-group id="attr-hidden" hidden>
      <lr-tab panel="plain">Hidden Group Plain</lr-tab>
      <lr-tab panel="rich"><span>Hidden Group Rich</span></lr-tab>
      <lr-tab-panel name="plain">Plain body</lr-tab-panel>
      <lr-tab-panel name="rich">Rich body</lr-tab-panel>
    </lr-tab-group>
    <lr-tab-group id="css-hidden" style="display: none">
      <lr-tab panel="plain">Display None Plain</lr-tab>
      <lr-tab panel="rich"><span>Display None Rich</span></lr-tab>
      <lr-tab-panel name="plain">Plain body</lr-tab-panel>
      <lr-tab-panel name="rich">Rich body</lr-tab-panel>
    </lr-tab-group>
    <lr-tab-group id="visible-group">
      <lr-tab panel="first">First</lr-tab>
      <lr-tab panel="hidden-plain" hidden>Hidden Plain Tab</lr-tab>
      <lr-tab panel="hidden-rich" hidden><span>Hidden Rich Tab</span></lr-tab>
      <lr-tab panel="inert-tab" inert>Inert Tab</lr-tab>
      <lr-tab panel="aria-hidden-tab" aria-hidden="true">Aria Hidden Tab</lr-tab>
      <lr-tab style="display: none">Style Hidden Unnamed</lr-tab>
      <lr-tab class="css-hidden-tab">Class Hidden Unnamed</lr-tab>
      <lr-tab panel="long">${longText}</lr-tab>
      <lr-tab-panel name="first">First body</lr-tab-panel>
      <lr-tab-panel name="hidden-plain">Hidden plain body</lr-tab-panel>
      <lr-tab-panel name="hidden-rich">Hidden rich body</lr-tab-panel>
      <lr-tab-panel name="long">Long body</lr-tab-panel>
    </lr-tab-group>
  </div>`);
  const attrHidden = root.querySelector<LyraTabGroup>('#attr-hidden')!;
  const cssHidden = root.querySelector<LyraTabGroup>('#css-hidden')!;
  const visible = root.querySelector<LyraTabGroup>('#visible-group')!;
  await Promise.all([attrHidden.updateComplete, cssHidden.updateComplete, visible.updateComplete]);
  const tabLabels = (group: LyraTabGroup) =>
    [...group.shadowRoot!.querySelectorAll('[role="tab"]')].map((btn) => btn.getAttribute('aria-label'));
  expect(tabLabels(attrHidden)).to.deep.equal(['Hidden Group Plain', 'Hidden Group Rich']);
  expect(tabLabels(cssHidden)).to.deep.equal(['Display None Plain', 'Display None Rich']);

  const visibleLabels = tabLabels(visible);
  expect(visibleLabels).to.not.include('Style Hidden Unnamed');
  expect(visibleLabels).to.not.include('Class Hidden Unnamed');
  expect(visibleLabels[0]).to.equal('First');
  expect(visibleLabels[1]).to.equal('inert-tab');
  expect(visibleLabels[2]).to.equal('aria-hidden-tab');
  expect(visibleLabels[3]).to.have.lengthOf(4_096);

  for (const [panelName, expected] of [
    ['hidden-plain', 'Hidden Plain Tab'],
    ['hidden-rich', 'Hidden Rich Tab'],
  ] as const) {
    visible.show(panelName);
    await visible.updateComplete;
    const activePanel = visible.shadowRoot!.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!;
    expect(activePanel.getAttribute('aria-label')).to.equal(expected);
  }
});

it('omits an unpaneled tab hidden by a page #id CSS rule while keeping a paneled one named', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <style>
      #css-hidden-unpaneled,
      #css-hidden-paneled {
        display: none;
      }
      .custom-paneled-tab {
        font-weight: 600;
      }
    </style>
    <lr-tab-group>
      <lr-tab id="css-hidden-unpaneled">Secret</lr-tab>
      <lr-tab id="css-hidden-paneled" panel="p1">Named</lr-tab>
      <lr-tab panel="p2" style="color: inherit">Styled Paneled</lr-tab>
      <lr-tab panel="p3" class="custom-paneled-tab">Classed Paneled</lr-tab>
      <lr-tab-panel name="p1">Named body</lr-tab-panel>
      <lr-tab-panel name="p2">Styled body</lr-tab-panel>
      <lr-tab-panel name="p3">Classed body</lr-tab-panel>
    </lr-tab-group>
  </div>`);
  const group = root.querySelector<LyraTabGroup>('lr-tab-group')!;
  await group.updateComplete;
  const labels = [...group.shadowRoot!.querySelectorAll('[role="tab"]')].map((btn) =>
    btn.getAttribute('aria-label'),
  );
  expect(labels).to.not.include('Secret');
  expect(labels).to.deep.equal(['Named', 'Styled Paneled', 'Classed Paneled']);
});
