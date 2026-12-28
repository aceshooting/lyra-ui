import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraTodoItem, LyraTodoList } from './todo-list.class.js';
import '../../lr-todo-list.js';

describe('lr-todo-list', () => {
  it('starts collapsed, sorts priorities stably with completed items last, and opens by keyboard', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list dir="rtl" .items=${[
      { text: 'Read', severity: 'info' }, { text: 'Review', severity: 'urgent', icon: 'calendar', count: 0, href: '/review' },
      { text: 'Draft' }, { text: 'Filed', severity: 'urgent', done: true }, { text: 'Send', severity: 'urgent' },
    ]}></lr-todo-list>`);
    const root = el.shadowRoot!;
    const summary = root.querySelector('summary')!;
    expect(summary.textContent?.trim()).to.equal('4 remaining · 5 in all');
    expect(root.querySelector('details')!.open).to.equal(false);
    await focusByKeyboard(summary);
    await sendKeys({ press: 'Enter' });
    expect(root.querySelector('details')!.open).to.equal(true);
    expect([...root.querySelectorAll('[part="text"]')].map(node => node.textContent)).to.deep.equal(['Review', 'Send', 'Draft', 'Read', 'Filed']);
    const icon = root.querySelector('lr-icon')!;
    expect(icon.getAttribute('aria-hidden')).to.equal('true');
    expect(icon.shadowRoot?.querySelectorAll('svg path').length).to.be.greaterThan(0);
    expect(root.querySelector('a')?.getAttribute('href')).to.equal('/review');
    expect(root.querySelector('[part="count"]')?.textContent).to.equal('0');
    expect(root.querySelector('ol')!.textContent).to.include('Completed');
    el.style.inlineSize = '320px';
    expect(getComputedStyle(root.querySelector('a')!).direction).to.equal('rtl');
    expect(root.querySelector('a')!.getBoundingClientRect().height).to.be.at.least(24);
    expect(root.querySelector('details')!.scrollWidth).to.be.at.most(320);
    await expect(el).to.be.accessible();
  });

  it('emits the selected command and renders unsafe destinations as text', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${[
      { text: 'Choose', action: 'choose' }, { text: 'Unsafe', href: 'javascript:void(0)', action: 'unsafe' },
    ]}></lr-todo-list>`);
    const selected = oneEvent(el, 'lr-action');
    const button = el.shadowRoot!.querySelector('button')!;
    await focusByKeyboard(button);
    await sendKeys({ press: 'Space' });
    expect((await selected).detail).to.deep.equal({ action: 'choose', item: { text: 'Choose', action: 'choose' } });
    expect(el.shadowRoot!.querySelectorAll('a,button').length).to.equal(1);
  });

  it('renders caller overrides and the empty slot for invalid data', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${[null, {text: ' '}, {}]}
      .strings=${{ todoListEmpty: 'Nothing pending', todoListSummary: '{remaining}/{total}' }}>
      <span slot="empty">Everything filed</span></lr-todo-list>`);
    const root = el.shadowRoot!;
    expect(root.querySelectorAll('summary').length).to.equal(0);
    const slot = root.querySelector('slot')!;
    expect(slot.textContent).to.equal('Nothing pending');
    expect(slot.assignedElements()[0]?.textContent).to.equal('Everything filed');
    expect(root.querySelectorAll('li').length).to.equal(0);
    await expect(el).to.be.accessible();
    el.items = [{ text: 'Filed', done: true }];
    await el.updateComplete;
    expect(root.querySelector('summary')?.textContent?.trim()).to.equal('0/1');
  });

  it('renders caller path data and respects the reduced-motion preference', async () => {
    await setReducedMotion('no-preference');
    try {
      const path = 'M3 12h18';
      const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${[
        { text: 'Review', iconPath: path, action: 'review' },
      ]}></lr-todo-list>`);
      const root = el.shadowRoot!;
      expect(root.querySelector('lr-icon')?.shadowRoot?.querySelector('path')?.getAttribute('d')).to.equal(path);
      const button = root.querySelector('button')!;
      expect(getComputedStyle(button).transitionProperty).to.include('background-color');
      await setReducedMotion('reduce');
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      // The shared transition token flattens to a negligible duration under reduced motion.
      expect(getComputedStyle(button).transitionDuration.split(',').every(value => Number.parseFloat(value) <= 0.00001)).to.equal(true);
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('exposes the localized empty message when mounted without items', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list></lr-todo-list>`);
    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]')!;
    expect(empty.textContent).to.equal('All up to date');
    expect(empty.getBoundingClientRect().height).to.be.greaterThan(0);
    await expect(el).to.be.accessible();
  });

  it('names the disclosure group from the host label while the control keeps its visible counts', async () => {
    const items = [{ text: 'Review' }, { text: 'Filed', done: true }];
    const el = await fixture<LyraTodoList>(html`<lr-todo-list aria-label="Inbox" .items=${items}></lr-todo-list>`);
    const root = el.shadowRoot!;
    expect(root.querySelector('summary')!.hasAttribute('aria-label')).to.equal(false);
    expect(root.querySelector('details')!.getAttribute('aria-label')).to.equal('Inbox');
    await expect(el).to.be.accessible();
    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(root.querySelector('summary')!.hasAttribute('aria-label')).to.equal(false);
    expect(root.querySelector('details')!.hasAttribute('aria-label')).to.equal(false);
    await expect(el).to.be.accessible();
  });

  it('renders no icon for a blank icon name or path', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${[
      { text: 'Blank name', icon: '' }, { text: 'Blank path', iconPath: '   ' },
    ]}></lr-todo-list>`);
    expect(el.shadowRoot!.querySelectorAll('lr-icon').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(2);
  });

  it('announces the retained count when the items exceed the collection limit', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-todo-list', 'items'));
    const items = Array.from({ length: 10_001 }, (_, index) => ({ text: `Task ${index}` }));
    const el = await fixture<LyraTodoList>(html`<lr-todo-list .items=${items}></lr-todo-list>`);
    const root = el.shadowRoot!;
    expect(root.querySelector('summary')!.textContent?.trim()).to.equal('10,000 remaining · 10,000 in all');
    expect(root.querySelector('[part="limit"]')?.textContent).to.equal('Only the first 10,000 items are shown.');
    el.items = items.slice(0, 2);
    await el.updateComplete;
    expect(root.querySelectorAll('[part="limit"]').length).to.equal(0);
    el.items = items.map((item, index) => index < 10_000 ? { text: ' ' } : item);
    await el.updateComplete;
    expect(root.querySelectorAll('[part="empty"]').length).to.equal(1);
    expect(root.querySelector('[part="limit"]')?.textContent).to.equal('Only the first 10,000 items are shown.');
  });

  it('centres the summary text, lets the host shrink, and keeps state edges in forced colors', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="display: flex; inline-size: 200px">
      <lr-todo-list .items=${[{ text: 'A very long task name that should not widen its flex parent at all', severity: 'urgent' }]}></lr-todo-list>
    </div>`);
    const el = wrapper.querySelector<LyraTodoList>('lr-todo-list')!;
    await el.updateComplete;
    const summary = el.shadowRoot!.querySelector('summary')!;
    const range = document.createRange();
    range.selectNodeContents(summary);
    const text = range.getBoundingClientRect();
    const box = summary.getBoundingClientRect();
    expect(Math.abs((text.top + text.bottom) / 2 - (box.top + box.bottom) / 2)).to.be.below(2);
    expect(el.getBoundingClientRect().width).to.be.at.most(200);
    el.open = true;
    await el.updateComplete;
    const severity = el.shadowRoot!.querySelector<HTMLElement>('[part="severity"]')!;
    expect(getComputedStyle(severity).borderTopStyle).to.equal('none');
    await setForcedColors('active');
    try {
      expect(getComputedStyle(severity).borderTopStyle).to.equal('solid');
    } finally {
      await setForcedColors('none');
    }
  });

  it('exposes text titles, marks completed rows with data-done, and paints active edges in forced colors', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${[
      { text: 'Review quarterly metrics', action: 'review' },
      { text: 'Archive completed brief', done: true },
      { text: 'Non-boolean done', done: 'yes' as unknown as boolean },
    ]}></lr-todo-list>`);
    const root = el.shadowRoot!;
    const rows = [...root.querySelectorAll<HTMLElement>('[part="row"]')];
    const texts = [...root.querySelectorAll<HTMLElement>('[part="text"]')];
    expect(texts.map(node => node.getAttribute('title'))).to.deep.equal([
      'Review quarterly metrics',
      'Non-boolean done',
      'Archive completed brief',
    ]);
    expect(rows.map(row => row.hasAttribute('data-done'))).to.deep.equal([false, false, true]);
    await expect(el).to.be.accessible();

    const action = root.querySelector<HTMLElement>('[part="action"]')!;
    await setForcedColors('active');
    try {
      await hoverUntilMatched(action, 'pointer reaches todo action');
      await waitUntil(() => getComputedStyle(action).outlineStyle === 'dashed', 'forced-colors hover outline applies');
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => action.matches(':active') && getComputedStyle(action).outlineStyle === 'solid',
        'forced-colors active outline applies',
      );
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('keeps bdi task labels aligned beside the leading icon under RTL', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 480px">
        <lr-todo-list open .items=${[
          { text: 'Review submissions', severity: 'urgent', icon: 'calendar', count: 3 },
        ]}></lr-todo-list>
      </div>
    `);
    const el = wrapper.querySelector('lr-todo-list') as LyraTodoList;
    await el.updateComplete;
    const text = el.shadowRoot!.querySelector<HTMLElement>('[part="text"]')!;
    expect(getComputedStyle(text).textAlign).to.equal('right');
    const range = document.createRange();
    range.selectNodeContents(text);
    expect(text.getBoundingClientRect().right - range.getBoundingClientRect().right).to.be.at.most(4);
  });

  it('emits lr-toggle for a user disclosure change but not for an assigned open, and marks the done text', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list .items=${[
      { text: 'Draft' }, { text: 'Filed', done: true },
    ]}></lr-todo-list>`);
    const root = el.shadowRoot!;
    expect([...root.querySelectorAll('[part="done"]')].map(node => node.textContent)).to.deep.equal(['Completed']);
    const seen: unknown[] = [];
    el.addEventListener('lr-toggle', event => {
      const { detail, bubbles, composed, cancelable } = event as CustomEvent<unknown>;
      seen.push({ detail, bubbles, composed, cancelable });
    });
    await focusByKeyboard(root.querySelector('summary')!);
    const opened = oneEvent(el, 'lr-toggle');
    await sendKeys({ press: 'Enter' });
    await opened;
    expect(el.open).to.equal(true);
    expect(seen).to.deep.equal([{ detail: { expanded: true }, bubbles: true, composed: true, cancelable: false }]);

    el.open = false;
    await el.updateComplete;
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(root.querySelector('details')!.open).to.equal(false);
    expect(seen.length).to.equal(1);
  });

  it('keeps details closed when an lr-toggle listener synchronously reverts open', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list .items=${[{ text: 'Draft' }]}></lr-todo-list>`);
    const root = el.shadowRoot!;
    let toggles = 0;
    el.addEventListener('lr-toggle', () => {
      toggles += 1;
      el.open = false;
    });
    root.querySelector<HTMLElement>('summary')!.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(toggles).to.equal(1);
    expect(el.open).to.equal(false);
    expect(root.querySelector('details')!.open).to.equal(false);

    root.querySelector<HTMLElement>('summary')!.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(toggles).to.equal(2);
    expect(root.querySelector('details')!.open).to.equal(false);
  });

  it('applies container, summary, list, action and severity custom properties', async () => {
    const el = await fixture<LyraTodoList>(html`<lr-todo-list open style="
      --lr-todo-list-bg: rgb(10, 20, 30);
      --lr-todo-list-padding: 12px;
      --lr-todo-list-summary-color: rgb(40, 50, 60);
      --lr-todo-list-list-gap: 6px;
      --lr-todo-list-action-radius: 8px;
      --lr-todo-list-urgent-bg: rgb(200, 10, 20);
      --lr-todo-list-urgent-color: rgb(250, 250, 250);
    " .items=${[{ text: 'Ship fix', severity: 'urgent', action: 'ship' }]}></lr-todo-list>`);
    const root = el.shadowRoot!;
    expect(getComputedStyle(root.querySelector('[part="base"]')!).backgroundColor).to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(root.querySelector('[part="base"]')!).paddingTop).to.equal('12px');
    expect(getComputedStyle(root.querySelector('[part="summary"]')!).color).to.equal('rgb(40, 50, 60)');
    expect(getComputedStyle(root.querySelector('[part="list"]')!).rowGap).to.equal('6px');
    expect(getComputedStyle(root.querySelector('[part="action"]')!).borderTopLeftRadius).to.equal('8px');
    expect(getComputedStyle(root.querySelector('[part="severity"]')!).backgroundColor).to.equal('rgb(200, 10, 20)');
    expect(getComputedStyle(root.querySelector('[part="severity"]')!).color).to.equal('rgb(250, 250, 250)');
  });

  it('supports multi-column list tokens, row break-inside avoidance, and typography tokens', async () => {
    const items = [
      { text: 'One', severity: 'urgent' as const, action: 'one' },
      { text: 'Two', severity: 'normal' as const, action: 'two' },
      { text: 'Three', severity: 'info' as const, action: 'three' },
      { text: 'Four', severity: 'normal' as const, action: 'four' },
    ];
    const baseline = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${items}></lr-todo-list>`);
    const baseRoot = baseline.shadowRoot!;
    expect(getComputedStyle(baseRoot.querySelector('[part="list"]')!).columnCount).to.equal('auto');
    expect(getComputedStyle(baseRoot.querySelector('[part="row"]')!).breakInside).to.equal('avoid');

    const styled = await fixture<LyraTodoList>(html`<lr-todo-list open style="
      inline-size: 520px;
      --lr-todo-list-list-columns: 2;
      --lr-todo-list-list-column-gap: 24px;
      --lr-todo-list-summary-font-weight: 700;
      --lr-todo-list-action-font-size: 13px;
      --lr-todo-list-severity-font-weight: 600;
    " .items=${items}></lr-todo-list>`);
    const root = styled.shadowRoot!;
    const listStyle = getComputedStyle(root.querySelector('[part="list"]')!);
    expect(listStyle.columnCount).to.equal('2');
    expect(listStyle.columnGap).to.equal('24px');
    expect(getComputedStyle(root.querySelector('[part="summary"]')!).fontWeight).to.equal('700');
    expect(getComputedStyle(root.querySelector('[part="action"]')!).fontSize).to.equal('13px');
    expect(getComputedStyle(root.querySelector('[part="severity"]')!).fontWeight).to.equal('600');
  });

  it('forwards locale and strings to composed lr-icon children', async () => {
    const strings = { iconLoadError: 'Missing icon', todoListSummary: '{remaining}/{total}' };
    const el = await fixture<LyraTodoList>(html`<lr-todo-list open locale="fr" .strings=${strings} .items=${[
      { text: 'Review', icon: 'calendar', action: 'review' },
    ]}></lr-todo-list>`);
    const icon = el.shadowRoot!.querySelector<HTMLElement & { locale?: string; strings?: Record<string, unknown> }>('lr-icon')!;
    expect(icon.locale).to.equal('fr');
    expect(icon.strings).to.deep.equal(strings);
  });
});

it('keeps focus on the chosen item when its action completes it', async () => {
  const items: LyraTodoItem[] = [{ text: 'First', action: 'open' }, { text: 'Second', action: 'open' }, { text: 'Third', action: 'third' }];
  const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${items}></lr-todo-list>`);
  const ran: string[] = [];
  el.addEventListener('lr-action', ({ detail }) => {
    ran.push(detail.item.text);
    el.items = el.items.map(item => (item.text === detail.item.text ? { ...item, done: true } : item));
  });
  await focusByKeyboard(el.shadowRoot!.querySelector('button')!);
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect([...el.shadowRoot!.querySelectorAll('[part="text"]')].map(node => node.textContent)).to.deep.equal(['Second', 'Third', 'First']);
  expect(el.shadowRoot!.activeElement?.querySelector('[part="text"]')?.textContent).to.equal('First');
  await sendKeys({ press: 'Enter' });
  expect(ran).to.deep.equal(['First', 'First']);

  const third = el.shadowRoot!.querySelectorAll('button')[1]!;
  await focusByKeyboard(third);
  el.items = [{ text: 'Third, 2 left', action: 'third' }, { text: 'New', action: 'new', severity: 'urgent' }];
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.querySelector('[part="text"]')?.textContent, 'renamed').to.equal('Third, 2 left');
});

it('runs the same one of two equal looking items again, and only once while the key is held', async () => {
  const items: LyraTodoItem[] = [1, 2].map(count => ({ text: 'Review', action: 'review', count }));
  const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${items}></lr-todo-list>`);
  const ran: unknown[] = [];
  el.addEventListener('lr-action', ({ detail }) => {
    ran.push(detail.item.count);
    el.items = el.items.map(item => (item.count === detail.item.count ? { ...item, done: true } : item));
  });
  await focusByKeyboard(el.shadowRoot!.querySelector('button')!);
  await sendKeys({ down: 'Enter' });
  await el.updateComplete;
  await sendKeys({ down: 'Enter' });
  await sendKeys({ up: 'Enter' });
  expect(ran, 'held').to.deep.equal([1]);
  await sendKeys({ press: 'Enter' });
  expect(ran, 'pressed again').to.deep.equal([1, 1]);
});

it('runs the item that was pressed when a refresh reorders two equal looking ones', async () => {
  const items: LyraTodoItem[] = [1, 2].map(count => ({ text: 'Review', action: 'review', count }));
  const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${items}></lr-todo-list>`);
  const ran: unknown[] = [];
  el.addEventListener('lr-action', ({ detail }) => ran.push(detail.item.count));
  await focusByKeyboard(el.shadowRoot!.querySelector('button')!);
  await sendKeys({ down: 'Space' });
  el.items = [...items].reverse();
  await el.updateComplete;
  await sendKeys({ up: 'Space' });
  // An engine may also drop the press when the button moves, but it never runs the other item.
  expect(ran.filter(count => count !== 1)).to.deep.equal([]);
  await sendKeys({ press: 'Enter' });
  expect(ran.at(-1)).to.equal(1);
});

it('keeps focus on an item when another one with the same command arrives or leaves', async () => {
  const first: LyraTodoItem = { text: 'First', action: 'open' };
  const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${[first]}></lr-todo-list>`);
  const button = el.shadowRoot!.querySelector('button')!;
  await focusByKeyboard(button);
  for (const items of [[first, { text: 'Second', action: 'open' }], [{ ...first }]]) {
    el.items = items;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === button, `${items.length} items`).to.equal(true);
  }
});

it('drops a press when an update leaves open which of two items it meant', async () => {
  const items = (count: number): LyraTodoItem[] => ['calendar', 'check'].map(icon => ({ text: 'Review', action: 'review', icon, count }));
  const el = await fixture<LyraTodoList>(html`<lr-todo-list open .items=${items(1)}></lr-todo-list>`);
  const ran: unknown[] = [];
  el.addEventListener('lr-action', ({ detail }) => ran.push(detail.item.icon));
  const button = el.shadowRoot!.querySelector('button')!;
  await focusByKeyboard(button);
  await sendKeys({ down: 'Space' });
  el.items = items(2).reverse();
  await el.updateComplete;
  await sendKeys({ up: 'Space' });
  expect(ran).to.deep.equal([]);
  expect(el.shadowRoot!.activeElement === button, 'the focus stays').to.equal(true);
  await sendKeys({ press: 'Space' });
  expect(ran, 'a new press').to.deep.equal(['check']);
});
