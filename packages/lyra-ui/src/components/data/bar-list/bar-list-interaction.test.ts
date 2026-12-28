import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { accessibleName } from '../../../../test/accessible-name.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import type { LyraBarList, LyraBarListItem } from './bar-list.class.js';
import '../../lr-bar-list.js';

const rows: readonly LyraBarListItem[] = [
  { key: 'a', label: 'Alpha', value: 10, color: 'rgb(13, 47, 83)', variant: 'danger', markerValue: 3, secondary: 'Three provisional', hint: 'Collected yesterday' },
  { key: 'b', label: 'Beta', value: 8 },
];

it('keeps ordinary rows non-interactive and gives validated row colors precedence', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list .items=${rows}></lr-bar-list>`);
  const root = el.shadowRoot!;
  expect(root.querySelectorAll('button,[aria-pressed]').length).to.equal(0);
  expect(getComputedStyle(root.querySelector('[part="bar"]')!).backgroundColor).to.equal('rgb(13, 47, 83)');
  const label = root.querySelector<HTMLElement>('[part="label"] bdi')!;
  const bounds = label.getBoundingClientRect();
  const hits = root.elementsFromPoint(Math.round(bounds.x + bounds.width / 2), Math.round(bounds.y + bounds.height / 2));
  expect(hits.indexOf(label)).to.be.at.least(0);
  expect(hits.indexOf(label)).to.be.lessThan(hits.indexOf(root.querySelector('[part="bar"]')!));
  expect(getComputedStyle(label).textShadow).to.not.equal('none');
  el.items = [{ ...rows[0]!, variant: 'danger', color: 'red; background-image:url(https://invalid.example/x)' }];
  await el.updateComplete;
  const bar = root.querySelector<HTMLElement>('[part="bar"]')!;
  expect(bar.style.backgroundColor).to.equal('');
  expect(getComputedStyle(bar).backgroundImage).to.equal('none');
});

it('activates keyed rows from the keyboard, deselects, and isolates hint and rich content', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list selectable selected-key="b" .items=${rows}
    .strings=${{ details: 'Information' }}><a slot="secondary-a" href="#info">Read more</a></lr-bar-list>`);
  const root = el.shadowRoot!;
  const buttons = root.querySelectorAll('button');
  expect([...buttons].map(button => button.getAttribute('aria-pressed'))).to.deep.equal(['false', 'true']);
  const events: unknown[] = [];
  el.addEventListener('lr-row-activate', event => events.push(event.detail));
  el.addEventListener('lr-selection-change', event => events.push(event.detail));
  await focusByKeyboard(buttons[0]!);
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(el.selectedKey).to.equal('a');
  expect(root.activeElement === buttons[0]).to.equal(true);
  expect(events).to.deep.equal([{ key: 'a' }, { selectedKey: 'a', selected: 'a' }]);
  await sendKeys({ press: 'Space' });
  await el.updateComplete;
  expect(el.selectedKey).to.equal('');
  expect(events).to.have.length(4);
  const summary = root.querySelector('summary')!;
  expect(summary.textContent).to.include('Information');
  await focusByKeyboard(summary);
  await sendKeys({ press: 'Enter' });
  expect(root.querySelector('details')!.open).to.equal(true);
  expect(root.querySelector<HTMLSlotElement>('slot[name=secondary-a]')?.assignedElements()[0]?.textContent).to.equal('Read more');
  const link = el.querySelector('a')!;
  link.addEventListener('click', event => event.preventDefault(), { once: true });
  link.click();
  expect(events).to.have.length(4);
  el.selectedKey = 'b';
  await el.updateComplete;
  expect(events).to.have.length(4);
  expect(el.selectedKey).to.equal('b');
  await expect(el).to.be.accessible();
});

it('leaves duplicate and absent keys inert and keeps keyed content attached after sorting', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list selectable .items=${[
    ...rows, { key: 'b', label: 'Duplicate', value: 11 }, { label: 'Unkeyed', value: 12 },
  ]}></lr-bar-list>`);
  const root = el.shadowRoot!;
  expect(root.querySelectorAll('button').length).to.equal(1);
  const hint = root.querySelector('details')!;
  hint.open = true;
  el.sort = 'ascending';
  await el.updateComplete;
  expect(root.querySelector('details') === hint).to.equal(true);
  expect(root.querySelector('details')?.open).to.equal(true);
});

it('hatches the absolute subportion from the logical end and clamps invalid or excess values', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list dir="rtl" .items=${[
    ...rows, { label: 'Clamped', value: 5, markerValue: 12 }, { label: 'Invalid', value: 3, markerValue: Infinity },
  ]}></lr-bar-list>`);
  const root = el.shadowRoot!;
  const markers = root.querySelectorAll<HTMLElement>('[part="marker"]');
  expect(markers).to.have.length(2);
  const marker = markers[0]!;
  const bar = marker.parentElement!;
  const bounds = marker.getBoundingClientRect();
  expect(bounds.width / bar.getBoundingClientRect().width).to.be.closeTo(0.3, 0.02);
  expect(bounds.left).to.be.closeTo(bar.getBoundingClientRect().left, 1);
  expect(markers[1]!.style.inlineSize).to.equal('100%');
  el.max = 2;
  await el.updateComplete;
  expect(marker.style.inlineSize).to.equal('30%');
  await setForcedColors('active');
  try {
    expect(getComputedStyle(marker).backgroundImage).to.include('repeating-linear-gradient');
    expect(getComputedStyle(marker).borderInlineStartStyle).to.equal('solid');
  } finally {
    await setForcedColors('none');
  }
});

it('allows pointer and keyboard activation of a rich label independently of selection', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list selectable .items=${rows}>
    <button slot="label-a">First category</button></lr-bar-list>`);
  const root = el.shadowRoot!;
  const label = el.querySelector('button')!;
  expect(label.assignedSlot?.name).to.equal('label-a');
  const toggle = root.querySelector<HTMLButtonElement>('[part="toggle"]')!;
  await expect(el).to.be.accessible();
  expect(accessibleName(toggle)).to.equal('First category 10');
  el.style.setProperty('--lr-color-surface', 'rgb(41, 52, 63)');
  expect(getComputedStyle(label).textShadow).to.include('rgb(41, 52, 63)');
  let clicks = 0;
  label.addEventListener('click', () => { clicks++; });
  const bounds = label.getBoundingClientRect();
  try {
    await sendMouse({ type: 'click', position: [Math.round(bounds.x + bounds.width / 2), Math.round(bounds.y + bounds.height / 2)] });
    await focusByKeyboard(label);
    await sendKeys({ press: 'Enter' });
    expect(clicks).to.equal(2);
    expect(el.selectedKey).to.equal('');
    expect(root.querySelector('slot[name=label-b]')?.textContent).to.equal('Beta');
  } finally {
    await resetMouse();
  }
});

it('shows a label hint on hover or keyboard focus in RTL and dismisses it with Escape', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list dir="rtl" selectable hint-mode="tooltip" .items=${rows}></lr-bar-list>`);
  const root = el.shadowRoot!;
  const label = root.querySelector<HTMLElement>('[part="label"]')!;
  const tooltip = root.querySelector<HTMLElement>('[role="tooltip"]')!;
  expect(root.querySelectorAll('details').length).to.equal(0);
  expect(tooltip.textContent).to.equal(rows[0]!.hint);
  try {
    await hoverUntilMatched(label.closest<HTMLElement>('li')!, 'hovered the label', () => {
      const box = label.getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height / 2];
    });
    await waitUntil(() => !tooltip.hidden);
    const bounds = tooltip.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(bounds.x + bounds.width / 2), Math.round(bounds.y + bounds.height / 2)] });
    await waitUntil(() => tooltip.matches(':hover'));
    expect(tooltip.hidden).to.equal(false);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => tooltip.hidden);
    await resetMouse();
    await focusByKeyboard(label);
    await waitUntil(() => !tooltip.hidden);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => tooltip.hidden);
    expect(el.selectedKey).to.equal('');
  } finally {
    await resetMouse();
  }
});

it('uses a slotted label control as the sole label tab stop and describes the control itself', async () => {
  const scope = await fixture<HTMLDivElement>(html`<div><button>Before</button>
    <lr-bar-list selectable hint-mode="tooltip" .items=${rows}>
      <button slot="label-a">First category</button></lr-bar-list></div>`);
  const el = scope.querySelector('lr-bar-list')!;
  const control = el.querySelector('button')!;
  const tooltip = el.shadowRoot!.querySelector<HTMLElement>('[role="tooltip"]')!;
  await focusByKeyboard(scope.querySelector('button')!);
  await sendKeys({ press: 'Tab' });
  expect(document.activeElement === control).to.equal(true);
  await waitUntil(() => !tooltip.hidden);
  expect(control.ariaDescribedByElements?.map(element => element.textContent).join(' ')).to.include('Collected yesterday');
  await sendKeys({ press: 'Enter' });
  expect(el.selectedKey).to.equal('');
  await sendKeys({ press: 'Tab' });
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('toggle');
  const staticLabel = document.createElement('em');
  staticLabel.slot = control.slot;
  staticLabel.textContent = 'First category';
  control.replaceWith(staticLabel);
  await focusByKeyboard(scope.querySelector('button')!);
  await sendKeys({ press: 'Tab' });
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('label');
});

it('backs plain and slotted labels over every bar fill in static and selectable lists', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list sort="none" .items=${[
    { label: 'Shared', value: 10 },
    { key: 'rich', label: 'Rich', value: 9 },
    { label: 'Semantic', value: 8, variant: 'warning' },
    { label: 'Explicit', value: 7, color: 'ivory' },
  ]}><em slot="label-rich">Rich label</em></lr-bar-list>`);
  el.style.setProperty('--lr-color-surface', 'rgb(23, 24, 25)');
  el.style.setProperty('--lr-color-text', 'rgb(245, 246, 247)');
  const labels = () => [...el.shadowRoot!.querySelectorAll('[part="label"]')].map(label =>
    label.querySelector('slot')?.assignedElements()[0] ?? label.querySelector('bdi')!);
  for (const selectable of [false, true]) {
    el.selectable = selectable;
    await el.updateComplete;
    for (const sharedFill of ['', 'ivory']) {
      el.style.setProperty('--lr-bar-list-bar-color', sharedFill);
      for (const label of labels()) {
        const style = getComputedStyle(label);
        expect(style.textShadow).to.include('rgb(23, 24, 25)');
        expect(style.color).to.equal('rgb(245, 246, 247)');
      }
    }
  }
  await setForcedColors('active');
  try {
    const system = document.createElement('span');
    system.style.color = 'CanvasText';
    system.style.backgroundColor = 'Canvas';
    el.parentElement!.append(system);
    const palette = getComputedStyle(system);
    for (const label of labels()) {
      const style = getComputedStyle(label);
      expect(style.backgroundColor).to.equal(palette.backgroundColor);
      expect(style.color).to.equal(palette.color);
    }
  } finally {
    await setForcedColors('none');
  }
});

it('releases the description and tooltip when a focused slotted label control is removed', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list hint-mode="tooltip" .items=${rows}>
    <button slot="label-a">First category</button></lr-bar-list>`);
  await el.updateComplete;
  const control = el.querySelector('button')!;
  const tooltip = el.shadowRoot!.querySelector<HTMLElement>('[role="tooltip"]')!;
  await focusByKeyboard(control);
  await waitUntil(() => !tooltip.hidden, 'keyboard focus opens the hint');
  expect(el.querySelectorAll(':scope > span[hidden]').length).to.equal(1);
  const staticLabel = document.createElement('em');
  staticLabel.slot = control.slot;
  staticLabel.textContent = 'First category';
  control.replaceWith(staticLabel);
  await waitUntil(() => tooltip.hidden, 'the hint of the removed control closes');
  expect(el.querySelectorAll(':scope > span[hidden]').length).to.equal(0);
});

it('keeps the selected border on a hovered selected row, including under forced colors', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list selectable selected-key="a" style="--lr-transition-interactive: none" .items=${rows}></lr-bar-list>`);
  const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"][aria-pressed="true"]')!;
  const resting = getComputedStyle(toggle).borderBlockStartColor;
  try {
    await hoverUntilMatched(toggle, 'hovered the selected row');
    expect(getComputedStyle(toggle).borderBlockStartColor).to.equal(resting);
    await setForcedColors('active');
    if (!matchMedia('(forced-colors: active)').matches) return;
    const probe = document.createElement('span');
    probe.style.color = 'Highlight';
    el.parentElement!.append(probe);
    expect(toggle.matches(':hover')).to.equal(true);
    expect(getComputedStyle(toggle).borderBlockStartColor).to.equal(getComputedStyle(probe).color);
  } finally {
    await setForcedColors('none');
    await resetMouse();
  }
});

it('cancels stale hint loads across mode switch or disconnect and tears down hints on document adoption', async () => {
  // Leaving tooltip mode before updateComplete settles must not attach a tooltip controller.
  const transient = document.createElement('lr-bar-list') as LyraBarList;
  transient.hintMode = 'tooltip';
  transient.items = rows;
  document.body.append(transient);
  await Promise.resolve();
  transient.hintMode = 'disclosure';
  await transient.updateComplete;
  expect(transient.shadowRoot!.querySelector('[role="tooltip"]') === null).to.equal(true);
  expect(transient.shadowRoot!.querySelector('[part="hint-trigger"]') !== null).to.equal(true);
  transient.remove();

  // Adopting a connected bar-list with an open hint tooltip into another document tears down the active hint.
  const el = await fixture<LyraBarList>(html`<lr-bar-list hint-mode="tooltip" .items=${rows}>
    <button slot="label-a">First category</button></lr-bar-list>`);
  await el.updateComplete;
  const control = el.querySelector('button')!;
  const tooltip = el.shadowRoot!.querySelector<HTMLElement>('[role="tooltip"]')!;
  await focusByKeyboard(control);
  await waitUntil(() => !tooltip.hidden, 'tooltip opened before adoption');
  expect(el.querySelectorAll(':scope > span[hidden]').length).to.equal(1);

  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const doc = iframe.contentDocument!;
    doc.body.append(doc.adoptNode(el));
    await Promise.resolve();
    expect(tooltip.hidden).to.equal(true);
    expect(el.querySelectorAll(':scope > span[hidden]').length).to.equal(0);
  } finally {
    el.remove();
    iframe.remove();
  }
});

for (const part of ['link', 'toggle'] as const) {
  it(`lets a click on the label text with a hint reach the row's ${part}`, async () => {
    const el = await fixture<LyraBarList>(html`<lr-bar-list ?selectable=${part === 'toggle'} hint-mode="tooltip"
      .items=${[{ label: 'Postal responses', value: 5, key: 'a', hint: 'Collected yesterday', href: '#postal' }]}></lr-bar-list>`);
    const box = el.shadowRoot!.querySelector('[part="label"]')!.getBoundingClientRect();
    const hit = el.shadowRoot!.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    expect(hit?.getAttribute('part')).to.equal(part);
  });
}

for (const part of ['link', 'toggle'] as const) {
  it(`opens the hint of a row with a ${part} on its label only, so the next row stays reachable`, async () => {
    const scope = await fixture<HTMLDivElement>(html`<div></div>`);
    const mount = (): LyraBarList => {
      const list = document.createElement('lr-bar-list');
      list.style.inlineSize = '400px';
      list.selectable = part === 'toggle';
      list.hintMode = 'tooltip';
      list.items = ['a', 'b'].map((key, index) => ({ label: `Row ${key}`, value: 5 - index, key, hint: 'Collected yesterday from every office', href: '#x' }));
      scope.replaceChildren(list);
      return list;
    };
    let el = mount();
    await el.updateComplete;
    const find = (selector: string) => el.shadowRoot!.querySelector<HTMLElement>(selector)!;
    const controlAt = (x: number, y: number) => el.shadowRoot!.elementFromPoint(x, y)?.closest('li')?.querySelector('[part="label"]')?.id;
    const beyond = (): [number, number] => {
      const box = find('[part="label"]').getBoundingClientRect();
      return [box.right + 60, box.y + box.height / 2];
    };
    const nextRowStaysFree = () => {
      expect(find('[role="tooltip"]').hidden, 'beyond the label').to.equal(true);
      const next = find('li:nth-child(2) [part="label"]').getBoundingClientRect();
      expect(controlAt(next.x + next.width / 2, next.y + next.height / 2)).to.equal('row-1-label');
    };
    let clicks = 0;
    try {
      await hoverUntilMatched(find('li'), 'the row beyond its label', beyond);
      await settlePointer();
      nextRowStaysFree();
      // A list that is rendered under a resting pointer follows the same rule.
      el = mount();
      await el.updateComplete;
      await settlePointer();
      nextRowStaysFree();

      el.addEventListener('click', (event) => { clicks += 1; event.preventDefault(); });
      const label = find('[part="label"]').getBoundingClientRect();
      const center: [number, number] = [label.x + label.width / 2, label.y + label.height / 2];
      await sendMouse({ type: 'move', position: center });
      await waitUntil(() => !find('[role="tooltip"]').hidden, 'the label opens the hint');
      await sendMouse({ type: 'click', position: center });
      expect(clicks).to.equal(1);
      expect(el.selectedKey).to.equal(part === 'toggle' ? 'a' : '');
      await sendMouse({ type: 'move', position: beyond() });
      await waitUntil(() => find('[role="tooltip"]').hidden, 'leaving the label closes the hint');
    } finally {
      await resetMouse();
    }
  });
}
