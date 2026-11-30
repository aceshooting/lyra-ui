import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import type { LyraBarList } from './bar-list.class.js';
import '../../lr-bar-list.js';

const rows = [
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
  const hits = root.elementsFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  expect(hits.indexOf(label)).to.be.at.least(0);
  expect(hits.indexOf(label)).to.be.lessThan(hits.indexOf(root.querySelector('[part="bar"]')!));
  expect(getComputedStyle(label).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
  el.items = [{ ...rows[0]!, variant: 'danger', color: 'red; background-image:url(https://invalid.example/x)' }];
  await el.updateComplete;
  const bar = root.querySelector<HTMLElement>('[part="bar"]')!;
  expect(bar.style.backgroundColor).to.equal('');
  expect(getComputedStyle(bar).backgroundImage).to.equal('none');
});

it('activates keyed rows from the keyboard, deselects, and isolates hint and rich content', async () => {
  const el = await fixture<LyraBarList>(html`<lr-bar-list selectable selected="b" .items=${rows}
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
  expect(el.selected).to.equal('a');
  expect(root.activeElement === buttons[0]).to.equal(true);
  expect(events).to.deep.equal([{ key: 'a' }, { selected: 'a' }]);
  await sendKeys({ press: 'Space' });
  await el.updateComplete;
  expect(el.selected).to.equal('');
  expect(events).to.have.length(4);
  const summary = root.querySelector('summary')!;
  expect(summary.textContent).to.include('Information');
  await focusByKeyboard(summary);
  await sendKeys({ press: 'Enter' });
  expect(root.querySelector('details')!.open).to.equal(true);
  expect(root.querySelector('slot')?.assignedElements()[0]?.textContent).to.equal('Read more');
  const link = el.querySelector('a')!;
  link.addEventListener('click', event => event.preventDefault(), { once: true });
  link.click();
  expect(events).to.have.length(4);
  el.selected = 'b';
  await el.updateComplete;
  expect(events).to.have.length(4);
  expect(el.selected).to.equal('b');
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
