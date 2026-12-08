import { sinkTexts } from '../../../../test/announcements.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-graph-legend.js';
import type { LyraGraphLegend } from '../../lr-graph-legend.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

function sinkElement(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  );
}

const types = [
  { id: 'person', label: 'Person' },
  {
    id: 'org',
    label: 'Organization',
    color: '#7c3aed',
    shape: 'square' as const,
  },
];

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('ar-EG', [
  'graphLegendLabel',
]);
it('defaults to empty types/counts/hiddenTypes, withoutInteraction=false, an unset label', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  expect(el.types).to.deep.equal([]);
  expect(el.counts).to.equal(undefined);
  expect(el.hiddenTypes).to.deep.equal([]);
  expect(el.withoutInteraction).to.be.false;
  expect(el.label).to.equal(undefined);
});

it('renders one [part="item"] button per type, with visible text = label (+ count when given)', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  el.types = types;
  el.counts = { person: 3 };
  await el.updateComplete;
  const items = el.shadowRoot!.querySelectorAll('[part~="item"]');
  expect(items.length).to.equal(2);
  expect(items[0]!.textContent).to.include('Person');
  expect(items[0]!.textContent).to.include('3');
  expect(items[1]!.textContent).to.include('Organization');
  expect(items[1]!.textContent).to.not.match(/\d/); // no count entry for 'org'
});

it('omits malformed or blank type labels while retaining a valid neighboring type', async () => {
  const el = await fixture<LyraGraphLegend>(
    html`<lr-graph-legend></lr-graph-legend>`
  );
  (el as unknown as { types: unknown }).types = [
    { id: 'empty', label: '' },
    { id: 'blank', label: '   ' },
    { id: 'numeric', label: 42 },
    { id: 'valid', label: 'Valid type' },
  ];
  await el.updateComplete;

  const items = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="item"]'),
  ];
  expect(items.map((item) => item.textContent?.trim())).to.deep.equal([
    'Valid type',
  ]);
  await expect(el).to.be.accessible();
});

it("uses a type's own color for its swatch when set, and a palette fallback otherwise", async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  el.types = types;
  await el.updateComplete;
  const fills = [...el.shadowRoot!.querySelectorAll('[part~="swatch"] > :first-child')].map(
    (shape) => getComputedStyle(shape).fill
  );
  // 'person' has no explicit color: the graph's own `--lr-graph-cat-1`.
  expect(fills).to.deep.equal(['rgb(130, 80, 223)', 'rgb(124, 58, 237)']);
});

it('repaints palette swatches when the theme switches, like the graph nodes', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
  const swatch = el.shadowRoot!.querySelector('[part~="swatch"] > :first-child')!;
  expect(getComputedStyle(swatch).fill).to.equal('rgb(130, 80, 223)');
  el.setAttribute('data-lr-theme', 'dark');
  expect(getComputedStyle(swatch).fill).to.equal('rgb(181, 140, 255)');
});

it('keeps an explicitly empty label empty', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend label="" .types=${types}></lr-graph-legend>`);
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('');
});

it('tints a hovered item from the shared mix tokens', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend
    style="--lr-color-mix-partner: rgb(255, 0, 0)"
    .types=${types}
  ></lr-graph-legend>`);
  const item = el.shadowRoot!.querySelector<HTMLElement>('button[part~="item"]')!;
  item.style.transition = 'none';
  try {
    await hoverUntilMatched(item, 'legend item hovered');
    const red = getComputedStyle(item).backgroundColor;
    el.style.setProperty('--lr-color-mix-partner', 'rgb(0, 0, 255)');
    expect(getComputedStyle(item).backgroundColor).to.not.equal(red);
  } finally {
    await resetMouse();
  }
});

it('rejects url paint servers and falls back to the categorical palette', async () => {
  const el = await fixture<LyraGraphLegend>(
    html`<lr-graph-legend></lr-graph-legend>`
  );
  el.types = [
    {
      id: 'unsafe',
      label: 'Unsafe',
      color: 'url("data:image/svg+xml,<svg/>")',
    },
  ];
  await el.updateComplete;
  const swatch = el.shadowRoot!.querySelector('[part~="swatch"] > :first-child')!;
  expect(getComputedStyle(swatch).fill).to.equal('rgb(130, 80, 223)');
});

it('toggles hiddenTypes and emits lr-visibility-change with the full updated array on click', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  el.types = types;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelectorAll(
    '[part~="item"]'
  )[0] as HTMLButtonElement;
  expect(button.getAttribute('aria-pressed')).to.equal('true');

  const listener = oneEvent(el, 'lr-visibility-change');
  button.click();
  const event = await listener;
  expect(event.detail.hiddenTypes).to.deep.equal(['person']);
  expect(el.hiddenTypes).to.deep.equal(['person']);
  await el.updateComplete;
  expect(button.getAttribute('aria-pressed')).to.equal('false');

  const listener2 = oneEvent(el, 'lr-visibility-change');
  button.click();
  const event2 = await listener2;
  expect(event2.detail.hiddenTypes).to.deep.equal([]);
});

it('preserves a replacement legend binding installed by a visibility listener', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
  let changes = 0;
  el.addEventListener('lr-visibility-change', () => { changes++; });
  el.addEventListener('lr-visibility-change-request', () => {
    el.types = [{ id: 'place', label: 'Place' }];
    el.hiddenTypes = ['place'];
  });
  el.shadowRoot!.querySelector<HTMLButtonElement>('button')!.click();
  await el.updateComplete;
  expect(el.hiddenTypes).to.deep.equal(['place']);
  expect(el.shadowRoot!.querySelector('button')!.getAttribute('aria-pressed')).to.equal('false');
  expect(changes).to.equal(0);
});

it('ignores an activation that lands after interaction was switched off', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="item"]')!;
  const requests: string[] = [];
  el.addEventListener('lr-visibility-change-request', () => requests.push('request'));

  el.withoutInteraction = true;
  button.click();

  expect(requests).to.deep.equal([]);
  expect(el.hiddenTypes).to.deep.equal([]);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('button[part~="item"]') === null).to.equal(true);
});

it('emits a frozen cancelable proposal before assigning, announcing, and posting an accepted visibility change', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="item"]')!;
  const announcementsBefore = sinkTexts().length;
  let preEvent: CustomEvent<{ hiddenTypes: string[] }> | undefined;
  let preSawCurrentState = false;
  let postSawCommittedState = false;
  let postSawAnnouncement = false;
  let proposals = 0;
  let commits = 0;
  el.addEventListener('lr-visibility-change-request', (event) => {
    proposals += 1;
    preEvent = event as CustomEvent<{ hiddenTypes: string[] }>;
    preSawCurrentState = el.hiddenTypes.length === 0 && sinkTexts().length === announcementsBefore;
    try {
      preEvent.detail.hiddenTypes.push('mutated');
    } catch {
      // A frozen proposal may throw in strict mode; either outcome must leave the detail unchanged.
    }
  });
  el.addEventListener('lr-visibility-change', () => {
    commits += 1;
    postSawCommittedState = el.hiddenTypes.join(',') === 'person';
    postSawAnnouncement = sinkTexts().length === announcementsBefore + 1;
  });

  button.click();
  await el.updateComplete;

  expect(preEvent === undefined).to.equal(false);
  expect(preEvent!.bubbles).to.equal(true);
  expect(preEvent!.composed).to.equal(true);
  expect(preEvent!.cancelable).to.equal(true);
  expect(Object.isFrozen(preEvent!.detail)).to.equal(true);
  expect(Object.isFrozen(preEvent!.detail.hiddenTypes)).to.equal(true);
  expect(preEvent!.detail.hiddenTypes).to.deep.equal(['person']);
  expect(preSawCurrentState).to.equal(true);
  expect(postSawCommittedState).to.equal(true);
  expect(postSawAnnouncement).to.equal(true);
  expect(proposals).to.equal(1);
  expect(commits).to.equal(1);
  expect(el.hiddenTypes).to.deep.equal(['person']);

  el.hiddenTypes = ['org'];
  await el.updateComplete;
  expect(proposals).to.equal(1);
  expect(commits).to.equal(1);
  expect(sinkTexts().length).to.equal(announcementsBefore + 1);
  await expect(el).to.be.accessible();
});

it('lets only a canceled proposal veto the child mutation, announcement, and post event', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="item"]')!;
  const announcementsBefore = sinkTexts().length;
  let proposals = 0;
  let commits = 0;
  el.addEventListener('lr-visibility-change-request', (event) => {
    proposals += 1;
    event.preventDefault();
  });
  el.addEventListener('lr-visibility-change', () => commits += 1);

  button.click();
  await el.updateComplete;

  expect(proposals).to.equal(1);
  expect(commits).to.equal(0);
  expect(el.hiddenTypes).to.deep.equal([]);
  expect(sinkTexts().length).to.equal(announcementsBefore);
  expect(button.getAttribute('aria-pressed')).to.equal('true');
});

it('fires one canonical visibility request and no removed before-alias', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="item"]')!;
  const requests: CustomEvent<{ hiddenTypes: string[] }>[] = [];
  let removedAliasEvents = 0;
  let commits = 0;
  el.addEventListener('lr-visibility-change-request', (event) => {
    requests.push(event as CustomEvent<{ hiddenTypes: string[] }>);
  });
  el.addEventListener('lr-before-visibility-change', () => removedAliasEvents++);
  el.addEventListener('lr-visibility-change', () => commits += 1);

  button.click();
  await el.updateComplete;

  expect(requests.length).to.equal(1);
  expect(removedAliasEvents).to.equal(0);
  expect(requests[0]?.detail.hiddenTypes).to.deep.equal(['person']);
  expect(requests[0]?.cancelable).to.equal(true);
  expect(commits).to.equal(1);
});

it('vetoes the visibility toggle when only the canonical -request name is canceled', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="item"]')!;
  let commits = 0;
  el.addEventListener('lr-visibility-change-request', (event) => event.preventDefault());
  el.addEventListener('lr-visibility-change', () => commits += 1);

  button.click();
  await el.updateComplete;

  expect(commits).to.equal(0);
  expect(el.hiddenTypes).to.deep.equal([]);
});

it('does not dispatch the removed visibility veto alias or let its listener veto', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="item"]')!;
  let removedAliasEvents = 0;
  let commits = 0;
  el.addEventListener('lr-before-visibility-change', (event) => {
    removedAliasEvents++;
    event.preventDefault();
  });
  el.addEventListener('lr-visibility-change', () => commits += 1);

  button.click();
  await el.updateComplete;

  expect(removedAliasEvents).to.equal(0);
  expect(commits).to.equal(1);
  expect(el.hiddenTypes).to.deep.equal(['person']);
});

it('uses the same proposal and commit sequence for native pointer and keyboard activation', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="item"]')!;
  const proposals: string[][] = [];
  const commits: string[][] = [];
  el.addEventListener('lr-visibility-change-request', (event) => {
    proposals.push([...(event as CustomEvent<{ hiddenTypes: string[] }>).detail.hiddenTypes]);
  });
  el.addEventListener('lr-visibility-change', (event) => {
    commits.push([...(event as CustomEvent<{ hiddenTypes: string[] }>).detail.hiddenTypes]);
  });
  try {
    await resetMouse();
    button.scrollIntoView({ block: 'center', inline: 'center' });
    const rect = button.getBoundingClientRect();
    await sendMouse({
      type: 'click',
      position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
    });
    await waitUntil(() => el.hiddenTypes.join(',') === 'person', 'native pointer activation did not commit');

    button.focus();
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => el.hiddenTypes.length === 0, 'keyboard activation did not commit');
  } finally {
    await resetMouse();
  }
  expect(proposals).to.deep.equal([['person'], []]);
  expect(commits).to.deep.equal([['person'], []]);
});

it('wires the Default story to visible hide and restore feedback', async () => {
  const { Default } = await import('./graph-legend.stories.js');
  const root = (await fixture(
    Default.render!({}, null as never)
  )) as HTMLElement;
  const legend = root.querySelector<LyraGraphLegend>('lr-graph-legend')!;
  const feedback = root.querySelector<HTMLElement>(
    '[data-visibility-feedback]'
  )!;
  const first =
    legend.shadowRoot!.querySelector<HTMLButtonElement>('[part~="item"]')!;

  expect(feedback.textContent?.trim()).to.equal('All types are visible.');
  first.click();
  await legend.updateComplete;
  expect(feedback.textContent?.trim()).to.equal('Hidden types: person');
  first.click();
  await legend.updateComplete;
  expect(feedback.textContent?.trim()).to.equal('All types are visible.');
});

it('shows the controlled story vetoing first and accepting a later proposal', async () => {
  const { ControlledVisibility } = await import('./graph-legend.stories.js');
  const root = (await fixture(ControlledVisibility.render!({}, null as never))) as HTMLElement;
  const legend = root.querySelector<LyraGraphLegend>('lr-graph-legend')!;
  const allow = root.querySelector<HTMLInputElement>('[data-allow-visibility]')!;
  const feedback = root.querySelector<HTMLElement>('[data-controlled-visibility-feedback]')!;
  const first = legend.shadowRoot!.querySelector<HTMLButtonElement>('[part~="item"]')!;

  first.click();
  await legend.updateComplete;
  expect(legend.hiddenTypes).to.deep.equal([]);
  expect(feedback.textContent?.trim()).to.equal('Change vetoed before it was applied.');

  allow.checked = true;
  first.click();
  await legend.updateComplete;
  expect(legend.hiddenTypes).to.deep.equal(['person']);
  expect(feedback.textContent?.trim()).to.equal('Accepted hidden types: person');
});

it('announces the toggle through the shared light-DOM region and keeps the shadow part inert', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  el.types = types;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelectorAll(
    '[part~="item"]'
  )[0] as HTMLButtonElement;
  button.click();
  await el.updateComplete;
  const live = el.shadowRoot!.querySelector('[part="live-region"]')!;
  expect(live.textContent).to.equal('Person hidden');
  expect(live.getAttribute('role')).to.equal(null);
  expect(live.getAttribute('aria-live')).to.equal(null);
  expect(live.getAttribute('aria-hidden')).to.equal('true');
  expect(sinkTexts()).to.deep.equal(['Person hidden']);
});

it('releases and reacquires its shared announcement sink across disconnect and reconnect', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  expect(sinkElement() !== null).to.be.true;
  el.remove();
  expect(sinkElement() === null).to.be.true;
  document.body.append(el);
  expect(sinkElement() !== null).to.be.true;
  el.remove();
  expect(sinkElement() === null).to.be.true;
});

it('renders plain (non-interactive) items with no button and no toggling when withoutInteraction is set', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  el.types = types;
  el.withoutInteraction = true;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelectorAll('button[part~="item"]').length
  ).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part~="item"]').length).to.equal(2);
});

it('names the group from label, falling back to the localized default', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal('Graph legend');
  el.label = 'Entity types';
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal('Entity types');
});

it('keeps exactly one owner across explicit-empty and dynamic host naming', async () => {
  const el = (await fixture(
    html`<lr-graph-legend label="Entity types" aria-label=""></lr-graph-legend>`
  )) as LyraGraphLegend;
  const group = () =>
    el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

  expect(el.hasAttribute('aria-label')).to.equal(true);
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(group().getAttribute('aria-label')).to.equal('');
  expect(group().getAttribute('role')).to.equal('group');

  el.setAttribute('aria-label', 'Author legend');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Author legend');
  expect(group().getAttribute('aria-label')).to.equal(null);
  expect(group().getAttribute('role')).to.equal(null);

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal(null);
  expect(group().getAttribute('aria-label')).to.equal('Entity types');
  expect(group().getAttribute('role')).to.equal('group');
});

it('is accessible with types, counts, and a hidden type', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  el.types = types;
  el.counts = { person: 3 };
  el.hiddenTypes = ['org'];
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('honors a .strings override of graphLegendLabel on the group aria-label', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  el.strings = { graphLegendLabel: 'Étiquette du graphe' };
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal('Étiquette du graphe');
});

it('honors a .strings override of legendTypeHidden/legendTypeShown in the live-region announcement', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  el.strings = {
    legendTypeHidden: '{label} masqué',
    legendTypeShown: '{label} affiché',
  };
  el.types = types;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelectorAll(
    '[part~="item"]'
  )[0] as HTMLButtonElement;
  const live = el.shadowRoot!.querySelector('[part="live-region"]')!;

  button.click();
  await el.updateComplete;
  expect(live.textContent).to.equal('Person masqué');

  button.click();
  await el.updateComplete;
  expect(live.textContent).to.equal('Person affiché');
  expect(sinkTexts()).to.deep.equal(['Person masqué', 'Person affiché']);
});

it('without-interaction (plain HTML attribute) renders a read-only legend, matching the property path', async () => {
  const el = (await fixture(
    html`<lr-graph-legend without-interaction></lr-graph-legend>`
  )) as LyraGraphLegend;
  expect(el.withoutInteraction).to.be.true;
  el.types = types;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelectorAll('button[part~="item"]').length
  ).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part~="item"]').length).to.equal(2);
});

it('declares a --lr-graph-legend-hidden-color cssprop indirection layer for a hidden row, independent of the shared quiet-text token', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  el.types = types;
  el.hiddenTypes = ['person'];
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector(
    '[part~="item"][data-hidden] [part="label"]'
  ) as HTMLElement;

  const unset = getComputedStyle(label).color;
  el.style.setProperty('--lr-graph-legend-hidden-color', 'rgb(10, 20, 30)');
  expect(getComputedStyle(label).color).to.equal('rgb(10, 20, 30)');

  el.style.setProperty(
    '--lr-graph-legend-hidden-color',
    'var(--lr-color-text-quiet)'
  );
  expect(getComputedStyle(label).color).to.equal(unset);
});

it('contains an unbroken public type label within a 320px allocation', async () => {
  const wrapper = await fixture(html`
    <div style="box-sizing:border-box; inline-size:320px; overflow:auto;">
      <lr-graph-legend></lr-graph-legend>
    </div>
  `);
  const el = wrapper.querySelector('lr-graph-legend') as LyraGraphLegend;
  el.types = [{ id: 'long', label: `entity-${'classification'.repeat(32)}` }];
  await el.updateComplete;
  const item = el.shadowRoot!.querySelector('[part~="item"]') as HTMLElement;
  const label = item.querySelector('[part="label"]') as HTMLElement;

  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  expect(item.getBoundingClientRect().width).to.be.at.most(
    el.getBoundingClientRect().width
  );
  expect(label.getBoundingClientRect().width).to.be.at.most(
    item.getBoundingClientRect().width
  );
});

it('exposes the hidden swatch opacity through a component-scoped theme token', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  el.types = types;
  el.hiddenTypes = ['person'];
  await el.updateComplete;
  const swatch = el.shadowRoot!.querySelector(
    '[part~="item"][data-hidden] [part="swatch"]'
  ) as SVGElement;

  expect(getComputedStyle(swatch).opacity).to.equal('0.5');
  el.style.setProperty('--lr-graph-legend-hidden-swatch-opacity', '0.23');
  expect(getComputedStyle(swatch).opacity).to.equal('0.23');
});

it('formats visible counts with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-graph-legend lang="ar-EG"></lr-graph-legend>`
  )) as LyraGraphLegend;
  el.types = types;
  el.counts = { person: 1234 };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="count"]')!.textContent).to.equal(
    new Intl.NumberFormat('ar-EG').format(1234)
  );
});

it('normalizes non-finite public counts to a finite non-negative fallback', async () => {
  const el = await fixture<LyraGraphLegend>(
    html`<lr-graph-legend></lr-graph-legend>`
  );
  el.types = types;
  el.counts = { person: Number.NaN, org: Number.POSITIVE_INFINITY };
  await el.updateComplete;

  expect(
    [...el.shadowRoot!.querySelectorAll('[part="count"]')].map(
      (count) => count.textContent
    )
  ).to.deep.equal(['0', '0']);
});

it('reads no computed style to paint palette swatches', async () => {
  const el = (await fixture(
    html`<lr-graph-legend></lr-graph-legend>`
  )) as LyraGraphLegend;
  el.types = Array.from({ length: 10 }, (_unused, index) => ({
    id: `type-${index}`,
    label: `Type ${index}`,
  }));
  await el.updateComplete;

  const original = window.getComputedStyle;
  let calls = 0;
  window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
    if (target === el) calls++;
    return original.call(window, target, pseudo ?? undefined);
  }) as typeof window.getComputedStyle;
  try {
    el.types = [...el.types];
    await el.updateComplete;
    expect(calls).to.equal(0);
  } finally {
    window.getComputedStyle = original;
  }
});

describe('lr-graph-legend retired interactive alias', () => {
  const observe = (el: LyraGraphLegend): string => String(el.shadowRoot!.querySelectorAll('button[part~="item"]').length);
  const mount = (markup: ReturnType<typeof html>) => fixture<LyraGraphLegend>(markup);

  it('applies without-interaction with canonical defaults', async () => {
    let canonical = '';
    let plain = '';
    canonical = observe(await mount(html`<lr-graph-legend .types=${types} without-interaction></lr-graph-legend>`));
    plain = observe(await mount(html`<lr-graph-legend .types=${types}></lr-graph-legend>`));
    expect(canonical).to.not.equal(plain);
  });
});

it('keeps type colours on the swatches under forced colours', async () => {
  await setForcedColors('active');
  try {
    const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
    const swatch = el.shadowRoot!.querySelectorAll('[part~="swatch"]')[1]!;
    expectForcedColorAdjustNone(swatch);
    expect(getComputedStyle(swatch.querySelector('rect')!).fill).to.equal('rgb(124, 58, 237)');
  } finally {
    await setForcedColors('none');
  }
});

function expectForcedColorAdjustNone(element: Element): void {
  const value = getComputedStyle(element).getPropertyValue('forced-color-adjust');
  // WebKit does not report the property; the paint assertions elsewhere still run there.
  if (value !== '') expect(value).to.equal('none');
}

it('scales each swatch with the legend text', async () => {
  const legend = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
  const swatch = legend.shadowRoot!.querySelector('[part="swatch"]')!;
  legend.style.setProperty('--lr-font-size-sm', '16px');
  const width = swatch.getBoundingClientRect().width;
  legend.style.setProperty('--lr-font-size-sm', '32px');
  expect(swatch.getBoundingClientRect().width).to.be.closeTo(width * 2, 0.1);
});

it('paints the configured hover fill on its item', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-graph-legend']>(html`<lr-graph-legend data-lr-theme-scope .types=${types} style="--lr-graph-legend-item-hover-bg:rgb(32,74,96);--lr-transition-fast:0s"></lr-graph-legend>`);
  const button = el.shadowRoot!.querySelector('button[part="item"]')!;
  await hoverUntilMatched(button, 'hover the control');
  await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(32, 74, 96)', 'configured control hover fill');
});

it('keeps the hidden types a request listener wrote back unchanged', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${types}></lr-graph-legend>`);
  let changes = 0;
  el.addEventListener('lr-visibility-change', () => { changes++; });
  el.addEventListener('lr-visibility-change-request', () => { el.hiddenTypes = [...el.hiddenTypes]; }, { once: true });
  el.shadowRoot!.querySelector<HTMLButtonElement>('button')!.click();
  await el.updateComplete;
  expect([el.hiddenTypes.length, changes]).to.deep.equal([0, 0]);
});

describe('lr-graph-legend style-src CSP', () => {
  it('fills every swatch shape without inline style attribute writes (style-src CSP)', async () => {
    let el!: LyraGraphLegend;
    const shapes = [
      { id: 'a', label: 'Circle', color: 'rgb(1, 2, 3)' },
      { id: 'b', label: 'Square', color: 'rgb(4, 5, 6)', shape: 'square' as const },
      { id: 'c', label: 'Diamond', color: 'rgb(7, 8, 9)', shape: 'diamond' as const },
    ];
    const writes = await recordInlineStyleWrites(async () => {
      el = await fixture<LyraGraphLegend>(html`<lr-graph-legend .types=${shapes.slice(0, 1)}></lr-graph-legend>`);
      await el.updateComplete;
      el.types = shapes;
      await el.updateComplete;
    });
    expect(writes).to.deep.equal([]);
    const fills = [...el.shadowRoot!.querySelectorAll('[part~="swatch"] > :first-child')].map(
      (shape) => `${shape.localName} ${getComputedStyle(shape).fill}`
    );
    expect(fills).to.deep.equal(['circle rgb(1, 2, 3)', 'rect rgb(4, 5, 6)', 'polygon rgb(7, 8, 9)']);
  });
});

it('renders counts only from own entries, never from inherited object keys', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend
    .types=${[{ id: 'toString', label: 'Text' }, { id: 'constructor', label: 'Builder' }, { id: 'valueOf', label: 'Value' }]}
    .counts=${{ valueOf: 4 }}
  ></lr-graph-legend>`);
  expect([...el.shadowRoot!.querySelectorAll('[part="count"]')].map((count) => count.textContent)).to.deep.equal(['4']);
});

it('follows a host role="list" added or removed after the first render', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend without-interaction .types=${types}></lr-graph-legend>`);
  const roles = () => [
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role'),
    ...[...el.shadowRoot!.querySelectorAll('[part="item"]')].map((item) => item.getAttribute('role')),
  ];
  expect(roles()).to.deep.equal(['group', null, null]);
  el.setAttribute('role', 'list');
  await el.updateComplete;
  expect(roles()).to.deep.equal([null, 'listitem', 'listitem']);
  el.removeAttribute('role');
  await el.updateComplete;
  expect(roles()).to.deep.equal(['group', null, null]);
});

it('lets the limit note wrap long words with only a block-start margin', async () => {
  const el = await fixture<LyraGraphLegend>(html`<lr-graph-legend
    .types=${Array.from({ length: 201 }, (_unused, index) => ({ id: `t${index}`, label: `T${index}` }))}
  ></lr-graph-legend>`);
  const limit = el.shadowRoot!.querySelector<HTMLElement>('[part="limit"]')!;
  const style = getComputedStyle(limit);
  expect([style.overflowWrap, style.marginBlockEnd, style.marginInlineStart]).to.deep.equal(['break-word', '0px', '0px']);
});
