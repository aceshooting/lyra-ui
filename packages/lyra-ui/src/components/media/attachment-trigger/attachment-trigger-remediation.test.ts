import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-attachment-trigger.js';
import type { LyraAttachmentFilesDetail, LyraAttachmentTrigger } from '../../lr-attachment-trigger.js';

it('restores the declared accept default when the attribute is removed', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger accept="image/png"></lr-attachment-trigger>`);
  expect(el.accept).to.equal('image/png');
  el.removeAttribute('accept');
  await el.updateComplete;
  expect(el.accept).to.equal('');
});

const pick = (el: LyraAttachmentTrigger, files: File[]): void => {
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!.click();
  setTimeout(() => {
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input[type="file"]')!;
    const transfer = new DataTransfer();
    for (const file of files) transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
};

it('applies the opt-in size and count limits to a picked selection', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger multiple max-file-size="4" max-files="2"></lr-attachment-trigger>`);
  const result = oneEvent(el, 'lr-files');
  pick(el, [new File(['abc'], 'a.txt'), new File(['abcdefgh'], 'big.txt'), new File(['x'], 'b.txt'), new File(['y'], 'c.txt')]);
  const detail = (await result).detail as LyraAttachmentFilesDetail;
  expect(detail.files.map((file) => file.name)).to.deep.equal(['a.txt', 'b.txt']);
  expect(detail.rejected.map((entry) => `${entry.file.name}:${entry.reason}`)).to.deep.equal(['big.txt:size', 'c.txt:maxFiles']);
  expect(detail.remainingFiles).to.equal(0);
});

it('stays unlimited while no limit property is set', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger multiple></lr-attachment-trigger>`);
  const result = oneEvent(el, 'lr-files');
  pick(el, [new File(['abcdefgh'], 'big.txt')]);
  const detail = (await result).detail as LyraAttachmentFilesDetail;
  expect(detail.files.length).to.equal(1);
  expect(detail.remainingFiles).to.equal(null);
});

it('names the trigger from the localized default when aria-label is whitespace only', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger aria-label="   "></lr-attachment-trigger>`);
  const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
  expect(trigger.getAttribute('aria-label')).to.equal('Attach files');
});

it('applies MIME policies and counts files already held by the host', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger multiple
    max-files="4" held-file-count="1" max-total-size="7" held-total-size="4"
    .allowedMimeTypes=${['text/plain', 'text/csv']} .forbiddenMimeTypes=${['text/csv']}></lr-attachment-trigger>`);
  const result = oneEvent(el, 'lr-files');
  pick(el, [
    new File(['x'], 'no.csv', { type: 'text/csv' }),
    new File(['ok'], 'one.txt', { type: 'text/plain' }),
    new File(['xx'], 'two.txt', { type: 'text/plain' }),
    new File(['x'], 'no.png', { type: 'image/png' }),
  ]);
  const detail = (await result).detail as LyraAttachmentFilesDetail;
  expect(detail.files.map(file => file.name)).to.deep.equal(['one.txt']);
  expect(detail.rejected.map(({ file, reason }) => [file.name, reason])).to.deep.equal([
    ['no.csv', 'type'], ['two.txt', 'maxTotalSize'], ['no.png', 'type'],
  ]);
  expect(detail.remainingFiles).to.equal(2);
  expect(detail.remainingTotalSize).to.equal(1);
});

it('snapshots MIME policies on assignment so later caller mutation cannot change filtering', async () => {
  const allowed = ['text/plain'];
  const forbidden: string[] = [];
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger multiple
    .allowedMimeTypes=${allowed} .forbiddenMimeTypes=${forbidden}></lr-attachment-trigger>`);
  allowed.push('image/png');
  forbidden.push('text/plain');
  expect([el.allowedMimeTypes, el.forbiddenMimeTypes]).to.deep.equal([['text/plain'], []]);
  expect(Object.isFrozen(el.allowedMimeTypes)).to.equal(true);
  const result = oneEvent(el, 'lr-files');
  pick(el, [new File(['x'], 'a.txt', { type: 'text/plain' }), new File(['x'], 'b.png', { type: 'image/png' })]);
  const detail = (await result).detail as LyraAttachmentFilesDetail;
  expect(detail.files.map((file) => file.name)).to.deep.equal(['a.txt']);
  expect(detail.rejected.map(({ file, reason }) => [file.name, reason])).to.deep.equal([['b.png', 'type']]);
});

it('restores the appearance and size defaults when their attributes are removed', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger appearance="accent" size="xl"></lr-attachment-trigger>`);
  el.removeAttribute('appearance');
  el.removeAttribute('size');
  await el.updateComplete;
  expect([el.appearance, el.size]).to.deep.equal(['plain', 'm']);
});

it('relays the host description to the rendered control and releases it when removed', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <span id="trigger-hint">Attach up to 10MB.</span>
    <lr-attachment-trigger aria-describedby="trigger-hint"></lr-attachment-trigger>
  </div>`);
  const el = wrapper.querySelector<LyraAttachmentTrigger>('lr-attachment-trigger')!;
  type Described = HTMLElement & { ariaDescribedByElements?: readonly Element[] | null };
  const iconButton = el.shadowRoot!.querySelector<Described>('[part="trigger"]')!;
  if (!Reflect.has(iconButton, 'ariaDescribedByElements')) return;
  const control = iconButton.shadowRoot!.querySelector<Described>('[part~="button"]')!;
  const ids = (target: Described): string[] => (target.ariaDescribedByElements ?? []).map((node) => node.id);
  expect(ids(control), 'described on first render').to.deep.equal(['trigger-hint']);
  el.removeAttribute('aria-describedby');
  await waitUntil(() => ids(control).length === 0, 'removing the host description clears the control');
  expect(ids(iconButton), 'no stale copy stays on the composed host').to.deep.equal([]);
});

it('sizes the composed tap target from the subtree icon-button size scope', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger style="--lr-icon-button-size-scope: 3.5rem"></lr-attachment-trigger>`);
  const iconButton = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
  expect(getComputedStyle(iconButton).getPropertyValue('--lr-icon-button-size').trim()).to.equal('3.5rem');
});

it('normalizes unsupported appearance and size values across attributes and properties', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger appearance="bogus" size="huge"></lr-attachment-trigger>`);
  await el.updateComplete;
  expect([el.appearance, el.size]).to.deep.equal(['plain', 'm']);
  expect(el.getAttribute('appearance')).to.not.equal('bogus');
  expect(el.getAttribute('size')).to.not.equal('huge');

  el.appearance = 'accent';
  el.size = 'small';
  await el.updateComplete;
  expect([el.appearance, el.size]).to.deep.equal(['accent', 'small']);

  el.appearance = 'invalid' as LyraAttachmentTrigger['appearance'];
  el.size = 'giant' as LyraAttachmentTrigger['size'];
  await el.updateComplete;
  expect([el.appearance, el.size]).to.deep.equal(['plain', 'm']);
  expect(el.getAttribute('appearance')).to.not.equal('invalid');
  expect(el.getAttribute('size')).to.not.equal('giant');

  el.setAttribute('appearance', 'weird');
  el.setAttribute('size', 'tiny');
  await el.updateComplete;
  expect([el.appearance, el.size]).to.deep.equal(['plain', 'm']);
  expect(el.getAttribute('appearance')).to.not.equal('weird');
  expect(el.getAttribute('size')).to.not.equal('tiny');
});

it('keeps the capability menu closed while disabled, even through the composed dropdown', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger disabled .capabilities=${['files', 'camera']}></lr-attachment-trigger>`);
  el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!.click();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="menu"]') === null).to.equal(true);

  el.disabled = false;
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!.click();
  await waitUntil(() => {
    const d = el.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('[part="menu"]');
    return Boolean(d?.open);
  });
  const dropdown = el.shadowRoot!.querySelector<
    HTMLElement & { open: boolean; disabled: boolean; updateComplete: Promise<boolean>; show(): Promise<void> }
  >('[part="menu"]')!;
  el.disabled = true;
  await el.updateComplete;
  await dropdown.updateComplete;
  expect(dropdown.disabled).to.equal(true);
  await dropdown.show();
  expect(dropdown.open).to.equal(false);
  el.disabled = false;
  await el.updateComplete;
  expect(dropdown.disabled).to.equal(false);
});

it('renders no template whitespace under white-space: pre in single and menu modes', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre"><lr-attachment-trigger
    ></lr-attachment-trigger><lr-attachment-trigger .capabilities=${['files', 'camera']}></lr-attachment-trigger></div>`);
  const owned = new Set<Node>();
  for (const el of wrapper.querySelectorAll('lr-attachment-trigger')) {
    await el.updateComplete;
    owned.add(el.shadowRoot!);
  }
  // Only this component's own template text; composed children own their shadow templates.
  expect(renderedTemplateWhitespace(wrapper, { allow: (text) => !owned.has(text.getRootNode()) })).to.deep.equal([]);
});

it('defers menu nodes until opened and opens via ArrowDown and ArrowUp focusing first or last item', async () => {
  for (const [key, expectedValue] of [['ArrowDown', 'files'], ['ArrowUp', 'audio']] as const) {
    const el = await fixture<LyraAttachmentTrigger>(html`
      <lr-attachment-trigger .capabilities=${['files', 'image', 'audio']}></lr-attachment-trigger>
    `);
    expect(el.shadowRoot!.querySelectorAll('lr-dropdown, lr-menu, lr-menu-item').length).to.equal(0);
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!;
    btn.focus();
    btn.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
    await waitUntil(() => {
      const dropdown = el.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('lr-dropdown');
      return Boolean(dropdown?.open);
    });
    await waitUntil(() => {
      const active = el.shadowRoot!.activeElement as (HTMLElement & { value?: string }) | null;
      return active?.localName === 'lr-menu-item' && active.value === expectedValue;
    }, `${key} should focus ${expectedValue}`);
  }
});

it('suppresses spurious host blur and focus events when moving focus inside the capability menu', async () => {
  const wrap = await fixture<HTMLDivElement>(html`
    <div>
      <lr-attachment-trigger .capabilities=${['files', 'camera']}></lr-attachment-trigger>
      <button id="outside" type="button">Outside</button>
    </div>
  `);
  const el = wrap.querySelector<LyraAttachmentTrigger>('lr-attachment-trigger')!;
  const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
  await el.updateComplete;

  const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!;
  trigger.click();
  await waitUntil(() => {
    const dropdown = el.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('lr-dropdown');
    return Boolean(dropdown?.open);
  });
  outside.focus();

  let hostFocus = 0;
  let hostBlur = 0;
  el.addEventListener('focus', () => { hostFocus += 1; });
  el.addEventListener('blur', () => { hostBlur += 1; });

  const liveTrigger = el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!;
  const items = el.shadowRoot!.querySelectorAll<HTMLElement>('lr-menu-item');
  liveTrigger.focus();
  expect(hostFocus).to.equal(1);
  expect(hostBlur).to.equal(0);

  items[0]!.focus();
  items[1]!.focus();
  liveTrigger.focus();
  expect(hostFocus).to.equal(1);
  expect(hostBlur).to.equal(0);

  outside.focus();
  expect(hostBlur).to.equal(1);
});

it('keeps the input event of its hidden file picker inside', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger></lr-attachment-trigger>`);
  let leaked = 0;
  el.addEventListener('input', () => { leaked++; });
  el.shadowRoot!.querySelector('input[type="file"]')!.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  expect(leaked).to.equal(0);
});
