import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-dialog.js';
import type { LyraDialog } from './dialog.class.js';

function panelName(el: LyraDialog): string {
  const panel = el.shadowRoot!.querySelector('[part~="panel"]')!;
  return panel.getAttribute('aria-label') ?? el.shadowRoot!
    .getElementById(panel.getAttribute('aria-labelledby') ?? '')?.textContent?.trim() ?? '';
}

describe('dialog content boundary contracts', () => {
  it('makes horizontal-only prose overflow keyboard reachable and removes the stop after content shrinks', async () => {
    const el = await fixture<LyraDialog>(html`
      <lr-dialog label="Wide content" without-close
        style="--lr-dialog-width: 300px; --lr-dialog-height: 250px; --lr-duration-base: 0ms">
        <div style="inline-size: 1800px; block-size: 20px">Wide non-interactive content</div>
      </lr-dialog>
    `);
    try {
      await el.show();
      const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      expect(body.scrollHeight).to.be.at.most(body.clientHeight);
      expect(body.scrollWidth).to.be.greaterThan(body.clientWidth);
      await waitUntil(() => body.tabIndex === 0, 'horizontal overflow enters sequential focus order');
      await focusByKeyboard(body);
      expect(el.shadowRoot!.activeElement === body).to.equal(true);
      await expect(el).to.be.accessible();
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(() => body.scrollLeft > 0, 'the keyboard can reveal the wide content');
      const content = el.querySelector<HTMLElement>('div')!;
      content.textContent = 'X';
      content.style.inlineSize = '20px';
      await waitUntil(() => body.scrollWidth <= body.clientWidth && body.scrollHeight <= body.clientHeight,
        'short content fits in both dimensions');
      await waitUntil(() => body.tabIndex === -1, 'short content leaves sequential focus order');
    } finally {
      await el.hide();
    }
  });

  for (const referenced of [false, true]) {
    it(`falls back to its visible label when a ${referenced ? 'referenced' : 'direct'} heading becomes empty`, async () => {
      const el = await fixture<LyraDialog>(html`
        <lr-dialog label="Fallback title" style="--lr-duration-base: 0ms">
          ${referenced
            ? html`<h2 aria-labelledby="dialog-boundary-reference"><span id="dialog-boundary-reference">Referenced title</span></h2>`
            : html`<h2>Initial heading</h2>`}<p>Body content</p>
        </lr-dialog>
      `);
      try {
        const heading = el.querySelector('h2')!;
        const nameSource = referenced ? el.querySelector('span')! : heading;
        await el.show();
        await waitUntil(() => panelName(el) === (referenced ? 'Referenced title' : 'Initial heading'));
        nameSource.textContent = '  ';
        await waitUntil(() => panelName(el) === 'Fallback title', 'empty custom headings retain the authored fallback name');
        expect(el.shadowRoot!.querySelector('[part~="heading"]')?.textContent?.trim()).to.equal('Fallback title');
        nameSource.textContent = 'Restored heading';
        await waitUntil(() => panelName(el) === 'Restored heading',
          'restored content supplies the panel name again');
        await el.hide();
        nameSource.textContent = 'Next opening';
        await el.show();
        await waitUntil(() => panelName(el) === 'Next opening', 'reopening refreshes the current heading name');
      } finally {
        await el.hide();
      }
    });
  }

  for (const exclusion of ['hidden', 'inert', 'aria-hidden', 'display'] as const) {
    it(`keeps a ${exclusion} referenced heading excluded after opening and admits it after restoration`, async () => {
      const el = await fixture<LyraDialog>(html`
        <lr-dialog label="Fallback title" style="--lr-duration-base: 0ms">
          <h2 aria-labelledby="dialog-excluded-reference"><span id="dialog-excluded-reference">Excluded title</span></h2>
          <button>Action</button>
        </lr-dialog>
      `);
      const heading = el.querySelector('h2')!;
      if (exclusion === 'display') heading.style.display = 'none';
      else heading.setAttribute(exclusion, exclusion === 'aria-hidden' ? 'true' : '');
      try {
        await el.show();
        await el.updateComplete;
        expect(panelName(el)).to.equal('Fallback title');
        if (exclusion === 'display') heading.style.removeProperty('display');
        else heading.removeAttribute(exclusion);
        await waitUntil(() => panelName(el) === 'Excluded title', 'the restored heading becomes the accessible name');
      } finally {
        await el.hide();
      }
    });
  }

  it('honors nested external modal ownership acquired before opening and resumes only after both owners release', async () => {
    const el = await fixture<LyraDialog>(html`
      <lr-dialog label="Background dialog" style="--lr-duration-base: 0ms"><button>Dialog action</button></lr-dialog>
    `);
    el.modal.activateExternal();
    el.modal.activateExternal();
    try {
      await el.show();
      await sendKeys({ press: 'Escape' });
      await el.updateComplete;
      expect(el.open).to.equal(true);
      const parent = el.parentNode!;
      el.remove();
      parent.appendChild(el);
      await el.updateComplete;
      await sendKeys({ press: 'Escape' });
      expect(el.open).to.equal(true);
      el.modal.deactivateExternal();
      await sendKeys({ press: 'Escape' });
      await el.updateComplete;
      expect(el.open).to.equal(true);
      el.modal.deactivateExternal();
      await waitUntil(() => document.activeElement === el.querySelector('button'), 'the released dialog regains initial focus');
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => !el.open, 'Escape closes the dialog after both external owners release');
    } finally {
      el.modal.deactivateExternal();
      el.modal.deactivateExternal();
      await el.hide();
    }
  });
});

it('returns focus to a target assigned while the dialog is already open', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <button id="opener">Open</button><button id="later">Later</button>
    <lr-dialog label="Retarget" style="--lr-duration-base: 0ms"><button>Inside</button></lr-dialog>
  </div>`);
  const el = wrapper.querySelector<LyraDialog>('lr-dialog')!;
  const later = wrapper.querySelector<HTMLButtonElement>('#later')!;
  await focusByKeyboard(wrapper.querySelector<HTMLButtonElement>('#opener')!);
  await el.show();
  el.returnFocusTo = later;
  await el.updateComplete;
  await el.hide();
  await waitUntil(() => document.activeElement === later, 'focus returns to the newer target');
  await el.show();
  el.returnFocusTo = null;
  await el.updateComplete;
  await el.hide();
  await waitUntil(() => document.activeElement === later, 'without a target, focus returns to where it was');
});

it('takes its name from a heading that replaces another child while open', async () => {
  const el = await fixture<LyraDialog>(html`<lr-dialog style="--lr-duration-base: 0ms"><h2>First name</h2><p>Body</p></lr-dialog>`);
  await el.show();
  try {
    await waitUntil(() => panelName(el) === 'First name', 'the first heading names the dialog');
    const heading = document.createElement('h2');
    heading.textContent = 'Second name';
    el.querySelector('h2')!.replaceWith(heading);
    await waitUntil(() => panelName(el) === 'Second name', 'the replacement names the dialog');
    heading.textContent = 'Third name';
    await waitUntil(() => panelName(el) === 'Third name', 'the replacement is observed');
  } finally { await el.hide(); }
});

it('observes content swapped in the same turn that reopens it', async () => {
  const el = await fixture<LyraDialog>(html`<lr-dialog style="--lr-duration-base: 0ms"><p>Body</p></lr-dialog>`);
  await el.show();
  await el.hide();
  for (const swap of ['replace', 'append'] as const) {
    const heading = document.createElement('h2');
    heading.textContent = `${swap} name`;
    const shown = el.show();
    if (swap === 'replace') el.querySelector('p')!.replaceWith(heading);
    else el.append(heading);
    await shown;
    await waitUntil(() => panelName(el) === `${swap} name`, 'the swapped heading names the dialog');
    heading.textContent = `${swap} renamed`;
    await waitUntil(() => panelName(el) === `${swap} renamed`, 'the swapped heading is observed');
    heading.replaceWith(document.createElement('p'));
    await el.hide();
  }
});

it('keeps its host description after a round trip through another document', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><p id="dialog-moved-hint">Read this first</p>
    <lr-dialog label="Moved" aria-describedby="dialog-moved-hint" style="--lr-duration-base: 0ms">Body</lr-dialog><iframe></iframe></div>`);
  const el = wrapper.querySelector<LyraDialog>('lr-dialog')!;
  wrapper.querySelector('iframe')!.contentDocument!.body.append(el);
  wrapper.append(el);
  await el.updateComplete;
  await el.show();
  try {
    const owner = el.shadowRoot!.querySelector('[role="dialog"]') as HTMLElement & { ariaDescribedByElements?: readonly Element[] | null };
    await waitUntil(() => owner.ariaDescribedByElements?.[0]?.textContent === 'Read this first', 'the description still applies');
  } finally { await el.hide(); }
});

describe('dialog content that changes in place', () => {
  it('follows a heading role in the content and in the label slot', async () => {
    const el = await fixture<LyraDialog>(html`<lr-dialog open label="Edit"><div>Edit invoice</div></lr-dialog>`);
    const heading = el.querySelector('div')!;
    const named = () => el.shadowRoot!.querySelector('[aria-label="Edit invoice"]') !== null;
    expect(named()).to.equal(false);
    heading.setAttribute('role', 'heading');
    await waitUntil(named, 'the new heading names the dialog');
    heading.removeAttribute('role');
    await waitUntil(() => !named(), 'the label names the dialog again');

    const labelled = await fixture<LyraDialog>(html`<lr-dialog open><div slot="label">Edit</div>Body</lr-dialog>`);
    const label = labelled.querySelector('div')!;
    const wrapperRole = () => labelled.shadowRoot!.querySelector('[part~="heading"]')!.getAttribute('role');
    await waitUntil(() => wrapperRole() === 'heading');
    label.setAttribute('role', 'heading');
    await waitUntil(() => wrapperRole() === null, 'the slotted heading owns the role');
    label.removeAttribute('role');
    await waitUntil(() => wrapperRole() === 'heading', 'the wrapper takes the role back');
  });

  it('puts the body in the Tab order when text assigned to it grows in place', async () => {
    const el = await fixture<LyraDialog>(html`<lr-dialog label="Notes" style="--lr-dialog-width: 300px; --lr-dialog-height: 250px; --lr-duration-base: 0ms"></lr-dialog>`);
    const text = document.createTextNode('Short');
    el.append(text);
    await el.show();
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    expect(body.tabIndex).to.equal(-1);
    text.data = 'A long paragraph of plain dialog text. '.repeat(120);
    await waitUntil(() => body.tabIndex === 0, 'the scrollable body joins the Tab order');
    expect(body.scrollHeight).to.be.greaterThan(body.clientHeight);
    text.data = 'Short';
    await waitUntil(() => body.tabIndex === -1, 'the short body leaves the Tab order');
  });
});
