import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-activity-feed.js';
import type { LyraActivityFeed } from '../../lr-activity-feed.js';

it('does not expand when a toggle-request listener removes the feed', async () => {
  const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed></lr-activity-feed>`);
  el.addEventListener('lr-toggle-request', () => el.remove());
  const toggles: unknown[] = [];
  el.addEventListener('lr-toggle', (event) => toggles.push(event));
  el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!.click();
  expect(el.expanded).to.equal(false);
  expect(toggles.length).to.equal(0);
});

it('does not overwrite a listener that already expanded the feed', async () => {
  const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed></lr-activity-feed>`);
  el.addEventListener('lr-toggle-request', () => { el.expanded = true; });
  const toggles: unknown[] = [];
  el.addEventListener('lr-toggle', (event) => toggles.push(event));
  el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!.click();
  expect(el.expanded).to.equal(true);
  expect(toggles.length).to.equal(0);
});

it('paints header hover with a system-colour edge under forced colors', async () => {
  try {
    await setForcedColors('active');
    const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed></lr-activity-feed>`);
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    await hoverUntilMatched(header, 'header hover');
    expect(getComputedStyle(header).outlineStyle).to.equal('solid');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('distinguishes entry states and the live indicator in forced colors across both list renderers', async () => {
  try {
    await setForcedColors('active');
    const entries = ['warning', 'danger', 'success'].map(variant => ({ id: variant, text: variant, variant }));
    for (const limit of [1, 10]) {
      const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed expanded .virtualizeAt=${limit} .entries=${entries}></lr-activity-feed>`);
      const list = el.shadowRoot!.querySelector('lr-virtual-list');
      if (list) await list.updateComplete;
      const root = list?.shadowRoot ?? el.shadowRoot!;
      const styles = entries.map(({ id }) => getComputedStyle(root.querySelector(`[part~="variant-dot-${id}"]`)!));
      expect(styles.map(style => style.borderTopStyle)).to.deep.equal(['dashed', 'double', 'solid']);
      expect(getComputedStyle(el.shadowRoot!.querySelector('[part="status-dot"]')!).borderTopStyle).to.equal('solid');
    }
  } finally {
    await setForcedColors('none');
  }
});

it('discards a toggle request after a listener reconnects the host', async () => {
  const root = await fixture<HTMLDivElement>(html`<div><lr-activity-feed></lr-activity-feed></div>`);
  const el = root.querySelector('lr-activity-feed')!;
  await el.updateComplete;
  let toggles = 0;
  el.addEventListener('lr-toggle-request', () => { el.remove(); root.append(el); });
  el.addEventListener('lr-toggle', () => toggles++);
  el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!.click();
  expect(el.expanded).to.equal(false);
  expect(toggles).to.equal(0);
});

it('ignores a detached header without dispatching a toggle request', async () => {
  const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed></lr-activity-feed>`);
  let requests = 0;
  el.addEventListener('lr-toggle-request', () => requests++);
  const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
  el.remove();
  header.click();
  expect(requests).to.equal(0);
  expect(el.expanded).to.equal(false);
});

it('keeps the summary on the hovered header colour instead of the quiet resting tone', async () => {
  try {
    const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed data-lr-theme-scope style="--lr-transition-fast: 0s" .entries=${[{ id: 'a', text: 'Read file' }]}></lr-activity-feed>`);
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const summary = el.shadowRoot!.querySelector('[part="summary"]') as HTMLElement;
    const resting = getComputedStyle(summary).color;
    await hoverUntilMatched(header, 'header hover');
    await waitUntil(
      () => getComputedStyle(summary).color === getComputedStyle(header).color && getComputedStyle(summary).color !== resting,
      'the hovered summary colour never painted',
    );
  } finally {
    await resetMouse();
  }
});

it('uses the themed header hover color', async () => {
  const el = await fixture(html`<lr-activity-feed data-lr-theme-scope style="--lr-transition-fast: 0s; --lr-activity-feed-header-hover-bg: rgb(5, 10, 15)"></lr-activity-feed>`);
  const target = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
  try {
    await hoverUntilMatched(target, 'header hover');
    await waitUntil(() => getComputedStyle(target).backgroundColor === 'rgb(5, 10, 15)', 'the hover token never painted');
  } finally { await resetMouse(); }
});

it('paints the pressed header from --lr-activity-feed-header-active-bg', async () => {
  const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed data-lr-theme-scope style="--lr-transition-fast: 0s; --lr-activity-feed-header-active-bg: rgb(1, 2, 3)"></lr-activity-feed>`);
  const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
  try {
    await hoverUntilMatched(header, 'header never reached hover');
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(header).backgroundColor === 'rgb(1, 2, 3)', 'the active token never painted');
  } finally {
    await resetMouse();
  }
});

it('transitions the header and restores body text contrast while pressed', async () => {
  const el = await fixture<LyraActivityFeed>(html`<lr-activity-feed
    data-lr-theme-scope
    style="--lr-transition-fast: 0s"
    .entries=${[{ id: 'a', text: 'Read file' }]}
  ></lr-activity-feed>`);
  const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
  const summary = el.shadowRoot!.querySelector<HTMLElement>('[part="summary"]')!;
  expect(getComputedStyle(header).transitionProperty).to.include('background-color');
  expect(getComputedStyle(header).transitionProperty).to.include('color');
  const restingColor = getComputedStyle(header).color;
  try {
    await hoverUntilMatched(header, 'header hover');
    await waitUntil(() => getComputedStyle(header).color !== restingColor, 'hovered header did not paint brand text');
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => header.matches(':active') && getComputedStyle(header).color === restingColor,
      'pressed header did not restore body text contrast',
    );
    expect(getComputedStyle(summary).color).to.equal(restingColor);
  } finally {
    await resetMouse();
  }
});

it('falls back to the localized list label when host aria-label is whitespace-only', async () => {
  for (const virtualizeAt of [10, 0]) {
    const el = await fixture<LyraActivityFeed>(html`
      <lr-activity-feed
        expanded
        aria-label="   "
        virtualize-at=${virtualizeAt}
        .strings=${{ activityFeedLabel: 'Activité' }}
        .entries=${[{ id: 'e1', text: 'Step 1' }]}
      ></lr-activity-feed>
    `);
    const owner =
      virtualizeAt === 0
        ? el.shadowRoot!.querySelector<HTMLElement>('lr-virtual-list')!
        : el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    expect(owner.getAttribute('aria-label')).to.equal('Activité');
  }
});
