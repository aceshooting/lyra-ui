import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { countCalls } from '../../../../test/scale-budgets.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-menubar.js';

it('keeps keyboard navigation on the focused title when it moves within a menubar', async () => {
  const bar = await fixture<HTMLElement>(html`<lr-menubar label="Application">
    <lr-menubar-item id="file">File</lr-menubar-item>
    <lr-menubar-item id="edit">Edit</lr-menubar-item>
    <lr-menubar-item id="help">Help</lr-menubar-item>
  </lr-menubar>`);
  const edit = bar.querySelector<HTMLElement>('#edit')!;
  await focusByKeyboard(edit);
  expect(edit.tabIndex).to.equal(0);
  bar.append(edit);
  await nextFrame();
  expect(document.activeElement?.id).to.equal('edit');
  await sendKeys({ press: 'ArrowRight' });
  await waitUntil(() => document.activeElement?.id === 'file', 'Right wraps from the new last title');
  expect(bar.querySelectorAll('[tabindex="0"]').length).to.equal(1);
});

it('repairs a focused title reinserted at the same position', async () => {
  const bar = await fixture<HTMLElement>(html`<lr-menubar label="Application">
    <lr-menubar-item id="file">File</lr-menubar-item>
    <lr-menubar-item id="edit">Edit</lr-menubar-item>
  </lr-menubar>`);
  const edit = bar.querySelector<HTMLElement>('#edit')!;
  await focusByKeyboard(edit);
  edit.remove();
  bar.append(edit);
  await nextFrame();
  expect(document.activeElement?.id).to.equal('edit');
});

it('respects explicit blur immediately before reinserting the same title', async () => {
  const bar = await fixture<HTMLElement>(html`<lr-menubar label="Application">
    <lr-menubar-item id="file">File</lr-menubar-item>
    <lr-menubar-item id="edit">Edit</lr-menubar-item>
  </lr-menubar>`);
  const edit = bar.querySelector<HTMLElement>('#edit')!;
  await focusByKeyboard(edit);
  expect(document.activeElement?.id).to.equal('edit');
  edit.blur();
  edit.remove();
  bar.append(edit);
  await nextFrame();
  expect(document.activeElement === document.body).to.equal(true);
  expect(edit.tabIndex).to.equal(0);
  expect(bar.querySelectorAll('[tabindex="0"]').length).to.equal(1);
});

for (const change of ['append', 'prepend', 'reorder'] as const) {
  it(`respects a title blur when siblings change in the same task (${change})`, async () => {
    const bar = await fixture<HTMLElement>(html`<lr-menubar label="Application">
      <lr-menubar-item id="file">File</lr-menubar-item>
      <lr-menubar-item id="edit">Edit</lr-menubar-item>
      <lr-menubar-item id="help">Help</lr-menubar-item>
    </lr-menubar>`);
    const edit = bar.querySelector<HTMLElement>('#edit')!;
    await focusByKeyboard(edit);
    expect(document.activeElement?.id).to.equal('edit');
    const title = document.createElement('lr-menubar-item');
    title.textContent = 'View';
    edit.blur();
    if (change === 'reorder') bar.prepend(bar.querySelector('#help')!);
    else bar[change](title);
    await nextFrame();
    expect(document.activeElement === document.body).to.equal(true);
    expect(edit.tabIndex).to.equal(0);
    expect(bar.querySelectorAll('[tabindex="0"]').length).to.equal(1);
  });
}

it('leaves focus inside an open menu when a sibling title is reordered', async () => {
  const bar = await fixture<HTMLElement>(html`<lr-menubar label="Application">
    <lr-menubar-item id="file">File
      <lr-menu slot="menu"><lr-menu-item id="new">New</lr-menu-item></lr-menu>
    </lr-menubar-item>
    <lr-menubar-item id="help">Help</lr-menubar-item>
  </lr-menubar>`);
  const file = bar.querySelector<HTMLElement>('#file')!;
  await waitUntil(() => file.hasAttribute('aria-haspopup'));
  await focusByKeyboard(file);
  await sendKeys({ press: 'ArrowDown' });
  await waitUntil(() => document.activeElement?.id === 'new');
  bar.prepend(bar.querySelector('#help')!);
  await nextFrame();
  expect(document.activeElement?.id).to.equal('new');
  expect(file.getAttribute('aria-expanded')).to.equal('true');
});

it('checks only the titles needed for the next keyboard step', async () => {
  const bar = await fixture<HTMLElement>(html`<lr-menubar label="Application">
    ${Array.from({ length: 20 }, (_, i) => html`<lr-menubar-item id=${`title-${i}`} ?disabled=${i === 1}>Title ${i}</lr-menubar-item>`)}
  </lr-menubar>`);
  await focusByKeyboard(bar.querySelector<HTMLElement>('#title-0')!);
  const checks = countCalls(bar as unknown as { isNavigable(item: HTMLElement): boolean }, 'isNavigable');
  try {
    await sendKeys({ press: 'ArrowRight' });
    expect(document.activeElement?.id).to.equal('title-2');
    expect(checks.calls).to.be.at.most(5);
  } finally {
    checks.restore();
  }
});
