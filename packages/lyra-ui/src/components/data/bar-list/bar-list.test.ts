import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { BarListHints } from './bar-list-hints.js';
import type { LyraBarList, LyraBarListItem, LyraBarListSort } from './bar-list.class.js';
import '../../lr-bar-list.js';

const PAGES: LyraBarListItem[] = [
  { label: '/pricing', value: 1200 },
  { label: '/home', value: 4800 },
  { label: '/docs', value: 2400, variant: 'success' },
];

function parts(el: LyraBarList, name: string): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${name}"]`)];
}

function part(el: LyraBarList, name: string): HTMLElement | null {
  return el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`);
}

// Locale formatters use narrow/non-breaking spaces; normalize so assertions read as plain text.
function text(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/[  \s]+/g, ' ').trim();
}

expectLocaleFallback('de-DE', ['chart']);

describe('<lr-bar-list>', () => {
  it('renders a labeled list whose rows read "label value", largest first, and stays accessible', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list label="Top pages" .items=${PAGES}></lr-bar-list>`);
    const list = part(el, 'list')!;
    expect(list.localName).to.equal('ul');
    expect(list.getAttribute('role')).to.equal('list');
    expect(list.getAttribute('aria-label')).to.equal('Top pages');
    expect(parts(el, 'row').map(text)).to.deep.equal(['/home 4,800', '/docs 2,400', '/pricing 1,200']);
    expect(parts(el, 'bar').every((bar) => bar.getAttribute('aria-hidden') === 'true')).to.equal(true);
    expect(parts(el, 'bar').map((bar) => bar.style.inlineSize)).to.deep.equal(['100%', '50%', '25%']);
    await expect(el).to.be.accessible();
  });

  it('uses the same scale for values with different formatted widths', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list sort="none" style="inline-size: 400px"
      .items=${[{ label: 'First', value: 10 }, { label: 'Second', value: 5 }]}
      .valueFormatter=${(value: number) => value === 10 ? '10 measurements' : '5'}></lr-bar-list>`);
    const widths = parts(el, 'bar').map(bar => bar.getBoundingClientRect().width);
    expect(widths[0]!).to.be.closeTo(widths[1]! * 2, 1);
  });

  it('sorts ascending, keeps caller order with none, and places missing values last when sorting', async () => {
    const items: LyraBarListItem[] = [...PAGES, { label: '/broken', value: Number.NaN }];
    const el = await fixture<LyraBarList>(html`<lr-bar-list sort="ascending" .items=${items}></lr-bar-list>`);
    expect(parts(el, 'label').map(text)).to.deep.equal(['/pricing', '/docs', '/home', '/broken']);
    expect(text(parts(el, 'value')[3])).to.equal('No data');
    expect(parts(el, 'bar')[3]!.style.inlineSize).to.equal('0%');

    el.sort = 'none';
    await el.updateComplete;
    expect(parts(el, 'label').map(text)).to.deep.equal(['/pricing', '/home', '/docs', '/broken']);
  });

  it('measures bars against max, clamping values above it, and ignores a non-positive max', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list max="9600" .items=${PAGES}></lr-bar-list>`);
    expect(el.max).to.equal(9600);
    expect(parts(el, 'bar').map((bar) => bar.style.inlineSize)).to.deep.equal(['50%', '25%', '12.5%']);

    el.max = 2400;
    await el.updateComplete;
    expect(parts(el, 'bar').map((bar) => bar.style.inlineSize)).to.deep.equal(['100%', '100%', '50%']);

    el.max = -1;
    await el.updateComplete;
    expect(parts(el, 'bar')[0]!.style.inlineSize).to.equal('100%');

    el.setAttribute('max', '');
    await el.updateComplete;
    expect(el.max).to.equal(undefined);
  });

  it('formats values in the effective locale and lets a valueFormatter replace the text', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list lang="de-DE" .items=${PAGES}></lr-bar-list>`);
    expect(parts(el, 'value').map(text)).to.deep.equal(['4.800', '2.400', '1.200']);

    el.valueFormatter = (value) => `${value / 1000}k`;
    await el.updateComplete;
    expect(parts(el, 'value').map(text)).to.deep.equal(['4.8k', '2.4k', '1.2k']);
    expect(el.hasAttribute('value-formatter')).to.equal(false);

    el.valueFormatter = () => {
      throw new Error('boom');
    };
    await el.updateComplete;
    expect(parts(el, 'value').map(text)).to.deep.equal(['4.800', '2.400', '1.200']);
  });

  it('paints a variant bar from its own semantic fill', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list .items=${PAGES}></lr-bar-list>`);
    const [home, docs] = parts(el, 'bar');
    expect(docs!.dataset['variant']).to.equal('success');
    expect(home!.hasAttribute('data-variant')).to.equal(false);
    expect(getComputedStyle(docs!).backgroundColor).to.not.equal(getComputedStyle(home!).backgroundColor);

    el.style.setProperty('--lr-bar-list-bar-color', 'rgb(1, 2, 3)');
    await el.updateComplete;
    expect(getComputedStyle(home!).backgroundColor).to.equal('rgb(1, 2, 3)');
  });

  it('names the list from a host aria-label first, then a localized fallback', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list label="Top pages" .items=${PAGES}></lr-bar-list>`);
    el.setAttribute('aria-label', 'Traffic');
    el.label = 'Top pages ';
    await el.updateComplete;
    expect(part(el, 'list')!.getAttribute('aria-label')).to.equal('Traffic');

    el.removeAttribute('aria-label');
    el.label = '';
    await el.updateComplete;
    expect(part(el, 'list')!.getAttribute('aria-label')).to.equal('Chart');

    el.strings = { chart: 'Diagramme' };
    await el.updateComplete;
    expect(part(el, 'list')!.getAttribute('aria-label')).to.equal('Diagramme');
  });

  it('renders the localized empty state and skips malformed entries', async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list></lr-bar-list>`);
    expect(text(part(el, 'empty'))).to.equal('No data');
    expect(part(el, 'list') === null).to.equal(true);

    el.items = [null, { value: 3 }, { label: 'ok', value: 3, variant: 'bogus' }] as unknown as LyraBarListItem[];
    await el.updateComplete;
    expect(parts(el, 'row').map(text)).to.deep.equal(['ok 3']);
    expect(parts(el, 'bar')[0]!.hasAttribute('data-variant')).to.equal(false);
  });

  it('detaches the assigned items from later caller mutation', async () => {
    const items = PAGES.map((item) => ({ ...item }));
    const el = await fixture<LyraBarList>(html`<lr-bar-list .items=${items}></lr-bar-list>`);
    items.push({ label: '/late', value: 99_999 });
    el.requestUpdate();
    await el.updateComplete;
    expect(parts(el, 'row')).to.have.lengthOf(3);
  });

  it('mirrors rows under RTL through logical layout', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div dir="rtl" style="inline-size: 30rem"><lr-bar-list .items=${PAGES}></lr-bar-list></div>`,
    );
    const el = wrapper.querySelector('lr-bar-list') as LyraBarList;
    await el.updateComplete;
    const row = parts(el, 'row')[0]!.getBoundingClientRect();
    const bar = parts(el, 'bar')[0]!.getBoundingClientRect();
    const value = parts(el, 'value')[0]!.getBoundingClientRect();
    // The bar starts at the inline-start (right) edge and the value sits at the inline end (left).
    expect(Math.abs(bar.right - row.right)).to.be.lessThan(1);
    expect(value.left).to.be.lessThan(bar.left);
  });

  it('keeps a usable size in a narrow and a shrink-to-fit allocation', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="display: grid; place-items: center; inline-size: 320px">
      <lr-bar-list .items=${[{ label: 'A very long page path that has to wrap in a narrow column', value: 5 }]}></lr-bar-list>
    </div>`);
    const el = wrapper.querySelector('lr-bar-list') as LyraBarList;
    await el.updateComplete;
    expect(el.getBoundingClientRect().width).to.be.greaterThan(100);
    expect(el.getBoundingClientRect().width).to.be.at.most(320);
    expect(getComputedStyle(parts(el, 'label')[0]!).whiteSpace).to.not.equal('nowrap');
  });

  it('animates bar length and stops under reduced motion', async () => {
    await setReducedMotion('no-preference');
    try {
      const el = await fixture<LyraBarList>(html`<lr-bar-list .items=${PAGES}></lr-bar-list>`);
      const bar = parts(el, 'bar')[0]!;
      expect(getComputedStyle(bar).transitionProperty).to.equal('inline-size');
      await setReducedMotion('reduce');
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      expect(getComputedStyle(bar).transitionDuration).to.equal('0s');
    } finally {
      await setReducedMotion('no-preference');
    }
  });
});

it('reports the selection that the activation listener retained', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list selectable
    .items=${[{ key: 'a', label: 'Alpha', value: 1 }]}></lr-bar-list>`);
  el.addEventListener('lr-row-activate', () => { el.selectedKey = ''; });
  let selected: string | undefined;
  el.addEventListener('lr-selection-change', event => { selected = event.detail.selectedKey; });
  part(el, 'toggle')!.click();
  expect(selected).to.equal('');
});

it('keeps one settled updateComplete promise while idle in tooltip mode', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list hint-mode="tooltip" .items=${[{ label: 'Alpha', value: 1, hint: 'Note' }]}></lr-bar-list>`);
  await el.updateComplete;
  expect(el.updateComplete === el.updateComplete).to.equal(true);
});

it('normalizes reflected sort and restores sort, hintMode, and selectedKey defaults on attribute removal', async () => {
  const items: LyraBarListItem[] = [
    { key: 'a', label: 'Alpha', value: 10, hint: 'Note' },
    { key: 'b', label: 'Beta', value: 20 },
  ];
  const el = await fixture<LyraBarList>(html`
    <lr-bar-list selectable sort="bogus" hint-mode="tooltip" selected-key="a" .items=${items}></lr-bar-list>
  `);
  expect(el.sort).to.equal('descending');
  expect(el.getAttribute('sort')).to.equal('descending');
  expect(parts(el, 'label').map(text)).to.deep.equal(['Beta', 'Alpha']);
  expect(el.hintMode).to.equal('tooltip');
  expect(el.selectedKey).to.equal('a');

  el.setAttribute('sort', 'ascending');
  await el.updateComplete;
  expect(el.sort).to.equal('ascending');
  expect(parts(el, 'label').map(text)).to.deep.equal(['Alpha', 'Beta']);

  el.sort = 'invalid' as LyraBarListSort;
  await el.updateComplete;
  expect(el.sort).to.equal('descending');
  expect(el.getAttribute('sort')).to.equal('descending');

  el.setAttribute('sort', 'none');
  await el.updateComplete;
  el.removeAttribute('sort');
  await el.updateComplete;
  expect(el.sort).to.equal('descending');
  expect(parts(el, 'label').map(text)).to.deep.equal(['Beta', 'Alpha']);

  el.setAttribute('hint-mode', 'bogus');
  await el.updateComplete;
  expect(el.hintMode).to.equal('disclosure');
  expect(part(el, 'hint-trigger') !== null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[role="tooltip"]') === null).to.equal(true);

  el.setAttribute('hint-mode', 'tooltip');
  await el.updateComplete;
  expect(el.hintMode).to.equal('tooltip');
  el.removeAttribute('hint-mode');
  await el.updateComplete;
  expect(el.hintMode).to.equal('disclosure');
  expect(part(el, 'hint-trigger') !== null).to.equal(true);

  el.removeAttribute('selected-key');
  await el.updateComplete;
  expect(el.selectedKey).to.equal('');
  expect(parts(el, 'toggle').every((button) => button.getAttribute('aria-pressed') === 'false')).to.equal(true);
});

it('keeps tooltip hints scoped inside a closed shadow root without mutating the outer host', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const closed = host.attachShadow({ mode: 'closed' });
  const el = document.createElement('lr-bar-list') as LyraBarList;
  el.setAttribute('hint-mode', 'tooltip');
  el.items = [
    { key: 'a', label: 'Alpha', value: 10, hint: 'Closed slotted hint' },
    { label: 'Beta', value: 5, hint: 'Closed plain hint' },
  ];
  const button = document.createElement('button');
  button.type = 'button';
  button.slot = 'label-a';
  button.textContent = 'Alpha control';
  el.append(button);
  closed.append(el);
  await el.updateComplete;

  const tooltips = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tooltip"]')];
  await focusByKeyboard(button);
  await waitUntil(() => !tooltips[0]!.hidden, 'slotted control tooltip did not open inside closed shadow root');
  expect(host.hasAttribute('aria-describedby')).to.equal(false);
  const described = (button.ariaDescribedByElements ?? []).map((node) => node.textContent).join(' ');
  const describedById = button.getAttribute('aria-describedby');
  const resolvedText = described || (describedById ? closed.getElementById(describedById)?.textContent ?? '' : '');
  expect(resolvedText).to.include('Closed slotted hint');

  const staticLabel = document.createElement('em');
  staticLabel.slot = 'label-a';
  staticLabel.textContent = 'Alpha static';
  button.replaceWith(staticLabel);
  await waitUntil(() => tooltips[0]!.hidden, 'removing slotted control inside closed root did not hide tooltip');
  await waitUntil(() => el.querySelectorAll(':scope > span[hidden]').length === 0, 'description proxy was not removed');

  const plainLabel = parts(el, 'label')[1]!;
  await focusByKeyboard(plainLabel);
  await waitUntil(() => !tooltips[1]!.hidden, 'plain label tooltip did not open inside closed shadow root');
  expect(host.hasAttribute('aria-describedby')).to.equal(false);
});

it('does not open tooltip hints on pointer-focused inputs during initial sync or describe targets outside the anchor', async () => {
  const scope = await fixture<HTMLDivElement>(html`<div>
    <button type="button" id="outside">Outside</button>
    <lr-bar-list hint-mode="tooltip" .items=${[{ key: 'a', label: 'Alpha', value: 10, hint: 'Pointer note' }]}>
      <input slot="label-a" aria-label="Filter">
    </lr-bar-list>
  </div>`);
  const outside = scope.querySelector<HTMLButtonElement>('#outside')!;
  const el = scope.querySelector<LyraBarList>('lr-bar-list')!;
  await el.updateComplete;
  const input = el.querySelector<HTMLInputElement>('input')!;
  const anchor = el.shadowRoot!.querySelector<HTMLElement>('.hint-anchor')!;
  const tooltip = el.shadowRoot!.querySelector<HTMLElement>('[role="tooltip"]')!;

  const fresh = new BarListHints(el);
  try {
    fresh.focus(anchor, outside, false);
    expect(outside.hasAttribute('aria-describedby')).to.equal(false);
    expect((outside.ariaDescribedByElements ?? []).length).to.equal(0);

    await focusAfterPointer(input);
    expect(input.matches(':focus-visible')).to.equal(true);
    fresh.sync(el.shadowRoot!, true);
    expect(tooltip.hidden).to.equal(true);

    await focusByKeyboard(input);
    await waitUntil(() => !tooltip.hidden, 'keyboard focus did not open tooltip');
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => tooltip.hidden, 'Escape did not hide tooltip');
    fresh.sync(el.shadowRoot!, true);
    expect(tooltip.hidden).to.equal(false);
  } finally {
    fresh.disconnect();
    await resetMouse();
  }
});

it('shows hover and active feedback on hint-trigger under forced colors without clobbering focus-visible', async function () {
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    const el = await fixture<LyraBarList>(html`
      <lr-bar-list style="--lr-transition-interactive: none"
        .items=${[{ label: 'Alpha', value: 10, hint: 'Details text' }]}></lr-bar-list>
    `);
    const trigger = part(el, 'hint-trigger')!;
    expect(getComputedStyle(trigger).outlineStyle).to.equal('none');

    await hoverUntilMatched(trigger, 'hint-trigger did not receive hover');
    const hoveredWidth = Number.parseFloat(getComputedStyle(trigger).outlineWidth);
    expect(getComputedStyle(trigger).outlineStyle).to.equal('solid');
    expect(hoveredWidth).to.be.greaterThan(0);

    await sendMouse({ type: 'down' });
    await waitUntil(() => trigger.matches(':active'), 'hint-trigger did not enter active state');
    const activeWidth = Number.parseFloat(getComputedStyle(trigger).outlineWidth);
    expect(getComputedStyle(trigger).outlineStyle).to.equal('solid');
    expect(activeWidth).to.be.greaterThan(hoveredWidth);
    await sendMouse({ type: 'up' });
    await resetMouse();

    await focusByKeyboard(trigger);
    const focusWidth = Number.parseFloat(getComputedStyle(trigger).outlineWidth);
    expect(getComputedStyle(trigger).outlineStyle).to.equal('solid');
    expect(focusWidth).to.be.greaterThan(hoveredWidth);
    await hoverUntilMatched(trigger, 'focused hint-trigger did not receive hover');
    expect(getComputedStyle(trigger).outlineStyle).to.equal('solid');
    expect(Number.parseFloat(getComputedStyle(trigger).outlineWidth)).to.equal(focusWidth);
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('shows the empty state for rows that are not a list, then the rows once they are', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list label="Pages" .items=${'none' as unknown as LyraBarListItem[]}></lr-bar-list>`);
  expect(parts(el, 'row').length).to.equal(0);
  el.items = PAGES;
  await el.updateComplete;
  expect(parts(el, 'row').length).to.equal(3);
});

describe('whole-row navigation links', () => {
  it('renders safe row anchors with guarded rel, strips opener, rejects unsafe protocols, and stays accessible', async () => {
    const items: LyraBarListItem[] = [
      { label: 'Docs', value: 300, href: 'https://example.com/docs', target: '_blank', rel: 'opener external' },
      { label: 'Local', value: 200, href: '/dashboard', rel: 'bookmark' },
      { label: 'Unsafe', value: 100, href: 'javascript:alert(1)' },
    ];
    const el = await fixture<LyraBarList>(html`<lr-bar-list label="Destinations" .items=${items}></lr-bar-list>`);
    const links = parts(el, 'link') as HTMLAnchorElement[];
    expect(links.length).to.equal(2);

    const [docsLink, localLink] = links;
    expect(docsLink!.getAttribute('href')).to.equal('https://example.com/docs');
    expect(docsLink!.getAttribute('target')).to.equal('_blank');
    const docsRel = (docsLink!.getAttribute('rel') ?? '').split(/\s+/);
    expect(docsRel).to.include('external');
    expect(docsRel).to.include('noopener');
    expect(docsRel).to.include('noreferrer');
    expect(docsRel).to.not.include('opener');
    expect(docsLink!.hasAttribute('aria-labelledby')).to.equal(true);

    expect(localLink!.getAttribute('href')).to.equal('/dashboard');
    expect(localLink!.hasAttribute('target')).to.equal(false);
    expect(localLink!.getAttribute('rel')).to.equal('bookmark');

    const rows = parts(el, 'row');
    expect(rows[2]!.querySelector('[part="link"]') === null).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('prefers selection toggles over row links when selectable is enabled and leaves plain items linkless', async () => {
    const el = await fixture<LyraBarList>(html`
      <lr-bar-list
        label="Pages"
        selectable
        .items=${[{ key: 'home', label: 'Home', value: 50, href: '/home' }]}
      ></lr-bar-list>
    `);
    expect(parts(el, 'toggle').length).to.equal(1);
    expect(parts(el, 'link').length).to.equal(0);

    el.selectable = false;
    await el.updateComplete;
    expect(parts(el, 'toggle').length).to.equal(0);
    expect(parts(el, 'link').length).to.equal(1);

    el.items = PAGES;
    await el.updateComplete;
    expect(parts(el, 'link').length).to.equal(0);
  });

  it('shows hover, active, and focus-visible cues on row links under forced colors', async function () {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const el = await fixture<LyraBarList>(html`
        <lr-bar-list
          label="Links"
          style="--lr-transition-interactive: none"
          .items=${[{ label: 'Alpha', value: 42, href: '#alpha' }]}
        ></lr-bar-list>
      `);
      const link = part(el, 'link') as HTMLAnchorElement;
      const restingBorder = getComputedStyle(link).borderTopColor;
      expect(getComputedStyle(link).outlineStyle).to.equal('none');

      await hoverUntilMatched(link, 'bar-list link did not match :hover');
      expect(getComputedStyle(link).borderTopStyle).to.equal('solid');
      expect(getComputedStyle(link).borderTopColor).to.not.equal(restingBorder);

      await sendMouse({ type: 'down' });
      await waitUntil(() => link.matches(':active'), 'bar-list link did not match :active');
      expect(getComputedStyle(link).outlineStyle).to.equal('solid');
      expect(Number.parseFloat(getComputedStyle(link).outlineWidth)).to.be.greaterThan(0);
      await sendMouse({ type: 'up' });
      await resetMouse();

      await focusByKeyboard(link);
      expect(getComputedStyle(link).outlineStyle).to.equal('solid');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
