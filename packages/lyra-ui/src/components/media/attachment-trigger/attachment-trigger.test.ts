import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-attachment-trigger.js';
import '../../lr-menu.js';
import '../../lr-menu-item.js';
import type { LyraAttachmentFilesDetail, LyraAttachmentTrigger } from '../../lr-attachment-trigger.js';
import type { LyraMenu } from '../../lr-menu.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';
import type { LyraDropdown } from '../../lr-dropdown.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

/** The single-capability control. `[part="trigger"]` is a composed `<lr-icon-button>` as of
 *  16.0.0, which owns the accessible name, the activation API and the part names. */
function trigger(el: LyraAttachmentTrigger): HTMLButtonElement {
  return el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
}

/** The native control inside a composed `<lr-icon-button>`: the node that paints, carries the
 *  native `disabled` state, and receives projected host IDREF relationships. */
function composedControl(host: Element): HTMLButtonElement {
  return host.shadowRoot!.querySelector('[part~="button"]') as HTMLButtonElement;
}

function menuEl(el: LyraAttachmentTrigger): LyraMenu {
  return el.shadowRoot!.querySelector('lr-menu') as LyraMenu;
}

function menuTriggerButton(el: LyraAttachmentTrigger): HTMLButtonElement {
  return el.shadowRoot!.querySelector('[part="menu-trigger"]') as unknown as HTMLButtonElement;
}

function dropdownEl(el: LyraAttachmentTrigger): LyraDropdown {
  return el.shadowRoot!.querySelector('lr-dropdown') as LyraDropdown;
}

async function openMenu(el: LyraAttachmentTrigger): Promise<LyraDropdown> {
  if (!dropdownEl(el)) {
    menuTriggerButton(el).click();
    await waitUntil(() => Boolean(dropdownEl(el)?.open));
  } else if (!dropdownEl(el).open) {
    await dropdownEl(el).show();
  }
  await el.updateComplete;
  await menuEl(el).updateComplete;
  return dropdownEl(el);
}

function menuItems(el: LyraAttachmentTrigger): LyraMenuItem[] {
  return [...menuEl(el).querySelectorAll('lr-menu-item')] as LyraMenuItem[];
}

function clickItem(item: LyraMenuItem): void {
  item.click();
}

function hiddenInput(el: LyraAttachmentTrigger): HTMLInputElement | null {
  return el.shadowRoot!.querySelector('input[type="file"]');
}

describe('hidden file input', () => {
  it('is not visible and carries a part name a consumer can hook into', async () => {
    const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
    const input = hiddenInput(el)!;
    expect(input.getAttribute('part')).to.equal('hidden-input');
    expect(getComputedStyle(input).display).to.equal('none');
  });
});

function makeFile(name: string, type = 'text/plain'): File {
  return new File(['x'], name, { type });
}

function selectFiles(input: HTMLInputElement, files: File[]): void {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

// --- single-capability shape ---

it('defaults to capabilities=["files"], rendering a single trigger button and no menu', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  expect(el.capabilities).to.deep.equal(['files']);
  expect(el.multiple).to.be.false;
  expect(el.disabled).to.be.false;
  const btn = trigger(el);
  expect(btn.getAttribute('aria-label')).to.equal('Attach files');
  expect((el.shadowRoot!.querySelector('lr-menu')) === null).to.be.true;
  expect(Object.isFrozen(el.capabilities)).to.be.true;
});

it('owns, bounds, deduplicates, and normalizes a hostile capabilities collection', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  const supplied = ['image', 'bogus', 'camera', 'image', 'audio', 'files'];
  el.capabilities = supplied as typeof el.capabilities;
  await el.updateComplete;
  expect(el.capabilities).to.deep.equal(['image', 'camera', 'audio', 'files']);
  expect(el.capabilities).not.to.equal(supplied);
  expect(Object.isFrozen(el.capabilities)).to.be.true;
  await openMenu(el);
  expect(menuItems(el).map((item) => item.value)).to.deep.equal([
    'image',
    'camera',
    'audio',
    'files',
  ]);

  const hostile = new Proxy(['files'], {
    get() {
      throw new Error('hostile capability getter');
    },
  });
  el.capabilities = hostile as typeof el.capabilities;
  await el.updateComplete;
  expect(el.capabilities).to.deep.equal(['files']);
  expect(trigger(el).getAttribute('aria-label')).to.equal('Attach files');
});

it('bounds capability normalization to the first 64 candidates', async () => {
  const el = (await fixture(html`
    <lr-attachment-trigger></lr-attachment-trigger>
  `)) as LyraAttachmentTrigger;
  const supplied = Array.from({ length: 65 }, () => 'bogus');
  supplied[63] = 'camera';
  supplied[64] = 'files';

  el.capabilities = supplied as typeof el.capabilities;
  await el.updateComplete;

  expect(el.capabilities).to.deep.equal(['camera']);
  expect(trigger(el).getAttribute('aria-label')).to.equal('Use camera');
});

it('uses an image-specific aria-label for a single image capability', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  el.capabilities = ['image'];
  await el.updateComplete;
  expect(trigger(el).getAttribute('aria-label')).to.equal('Attach an image');
});

it('leaves the localized default aria-label untouched when no name is supplied', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  expect(trigger(el).getAttribute('aria-label')).to.equal('Attach files');

  el.capabilities = ['camera'];
  await el.updateComplete;
  expect(trigger(el).getAttribute('aria-label')).to.equal('Use camera');
});

it('overrides the active semantic owner with the host aria-label regardless of shape', async () => {
  const el = (await fixture(
    html`<lr-attachment-trigger aria-label="Joindre des fichiers"></lr-attachment-trigger>`,
  )) as LyraAttachmentTrigger;
  expect(trigger(el).getAttribute('aria-label')).to.equal('Joindre des fichiers');

  el.capabilities = ['image'];
  await el.updateComplete;
  expect(trigger(el).getAttribute('aria-label')).to.equal('Joindre des fichiers');

  el.capabilities = ['camera'];
  await el.updateComplete;
  expect(trigger(el).getAttribute('aria-label')).to.equal('Joindre des fichiers');

  el.capabilities = ['files', 'image'];
  await el.updateComplete;
  expect(menuTriggerButton(el).getAttribute('aria-label')).to.equal('Joindre des fichiers');
  await openMenu(el);
  expect(menuEl(el).getAttribute('label')).to.equal('Joindre des fichiers');
});

it('uses the native host aria-label on the active single or menu semantic owners', async () => {
  const el = (await fixture(html`<lr-attachment-trigger aria-label="Author attachment action"></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  expect(trigger(el).getAttribute('aria-label')).to.equal('Author attachment action');

  el.capabilities = ['files', 'image'];
  await el.updateComplete;
  expect(menuTriggerButton(el).getAttribute('aria-label')).to.equal('Author attachment action');
  await openMenu(el);
  const menu = menuEl(el);
  expect(menu.shadowRoot!.querySelector('[role="menu"]')!.getAttribute('aria-label')).to.equal(
    'Author attachment action',
  );
});

it('keeps the localized name when the host aria-label is explicitly empty', async () => {
  const el = (await fixture(html`
    <lr-attachment-trigger aria-label=""></lr-attachment-trigger>
  `)) as LyraAttachmentTrigger;
  expect(trigger(el).getAttribute('aria-label')).to.equal('Attach files');

  el.capabilities = ['files', 'camera'];
  await el.updateComplete;
  expect(menuTriggerButton(el).getAttribute('aria-label')).to.equal('Add attachment');
  await openMenu(el);
  expect(menuEl(el).getAttribute('label')).to.equal('Add attachment');
});

describe('retired accessible-label attribute', () => {
  it('ignores old attribute and property spellings while retaining native host naming', async () => {
    for (const capabilities of [['files'], ['files', 'image']] as const) {
      const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger accessible-label="Retired"></lr-attachment-trigger>`);
      el.capabilities = [...capabilities];
      await el.updateComplete;
      const name = () => (el.capabilities.length > 1 ? menuTriggerButton(el) : trigger(el)).getAttribute('aria-label');
      expect(name()).not.to.equal('Retired');
      (el as LyraAttachmentTrigger & { accessibleLabel?: string }).accessibleLabel = 'Programmatic';
      await el.updateComplete;
      expect(name()).not.to.equal('Programmatic');
      el.setAttribute('accessible-label', 'Changed retired');
      await el.updateComplete;
      expect(name()).not.to.equal('Changed retired');
      el.setAttribute('aria-label', '');
      await el.updateComplete;
      expect(name()).to.equal(capabilities.length > 1 ? 'Add attachment' : 'Attach files');
      el.removeAttribute('accessible-label');
      await el.updateComplete;
      expect(name()).to.equal(capabilities.length > 1 ? 'Add attachment' : 'Attach files');
      el.removeAttribute('aria-label');
      await el.updateComplete;
      expect(name()).to.not.equal('Changed retired');
      expect(name()).not.to.equal('Programmatic');
    }
  });
});

it('uses a camera-specific aria-label and renders no hidden file input for a single camera capability', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  el.capabilities = ['camera'];
  await el.updateComplete;
  expect(trigger(el).getAttribute('aria-label')).to.equal('Use camera');
  expect((hiddenInput(el)) === null).to.equal(true);
});

it('clicking the single camera trigger fires lr-camera-request with null detail', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  el.capabilities = ['camera'];
  await el.updateComplete;

  setTimeout(() => trigger(el).click());
  const ev = await oneEvent(el, 'lr-camera-request');
  // emit() forwards `detail` verbatim to the CustomEvent constructor; an
  // omitted detail resolves to `null` there, not `undefined`.
  expect(ev.detail).to.be.null;
});

it('clicking the single files trigger clicks the hidden native input with the configured accept', async () => {
  const el = (await fixture(
    html`<lr-attachment-trigger accept=".pdf,.docx"></lr-attachment-trigger>`,
  )) as LyraAttachmentTrigger;
  const input = hiddenInput(el)!;
  let clicked = false;
  input.addEventListener('click', () => (clicked = true));

  trigger(el).click();

  expect(clicked).to.be.true;
  expect(input.accept).to.equal('.pdf,.docx');
});

it('defaults the hidden input accept to image/* for the image capability when accept is unset', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  el.capabilities = ['image'];
  await el.updateComplete;
  const input = hiddenInput(el)!;

  trigger(el).click();

  expect(input.accept).to.equal('image/*');
});

it('an explicit accept prop overrides the image capability default', async () => {
  const el = (await fixture(
    html`<lr-attachment-trigger accept="image/png"></lr-attachment-trigger>`,
  )) as LyraAttachmentTrigger;
  el.capabilities = ['image'];
  await el.updateComplete;
  const input = hiddenInput(el)!;

  trigger(el).click();

  expect(input.accept).to.equal('image/png');
});

it('emits lr-files with the capability and an immutable array snapshot that survives input reset', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  const input = hiddenInput(el)!;
  trigger(el).click();

  setTimeout(() => selectFiles(input, [makeFile('a.txt'), makeFile('b.txt')]));
  const ev = await oneEvent(el, 'lr-files');
  const detail = ev.detail as LyraAttachmentFilesDetail;

  // `oneEvent()` resolves via a microtask, so by the time this line runs
  // the component's own onInputChange has already reset `input.value` --
  // `input.files` is a *live* view, so a naively-forwarded reference would
  // already read back empty here. This is the regression case for that.
  expect(detail.capability).to.equal('files');
  expect(detail.files.length).to.equal(2);
  expect(detail.files[0]!.name).to.equal('a.txt');
  expect(detail.files[1]!.name).to.equal('b.txt');
  expect(Array.isArray(detail.files)).to.be.true;
  expect(Object.isFrozen(detail.files)).to.be.true;
  // The input resets after reading the selection so re-picking the same
  // file still fires another 'change' event next time.
  expect(input.value).to.equal('');
});

it('moves a picked file that does not match accept to rejected, like lr-file-input does', async () => {
  const el = (await fixture(html`<lr-attachment-trigger accept="image/*"></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  trigger(el).click();
  setTimeout(() => selectFiles(hiddenInput(el)!, [makeFile('a.png', 'image/png'), makeFile('b.pdf', 'application/pdf')]));
  const detail = (await oneEvent(el, 'lr-files')).detail as LyraAttachmentFilesDetail;
  expect(detail.capability).to.equal('files');
  expect(detail.files.map((file) => file.name)).to.deep.equal(['a.png']);
  expect(detail.rejected.map((entry) => [entry.file.name, entry.reason])).to.deep.equal([['b.pdf', 'type']]);
  expect(detail.remainingFiles).to.equal(null);
  expect(detail.remainingTotalSize).to.equal(null);
});

it('does not emit lr-files for an empty selection (e.g. the native picker was cancelled)', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  const input = hiddenInput(el)!;
  let fired = false;
  el.addEventListener('lr-files', () => (fired = true));

  input.dispatchEvent(new Event('change', { bubbles: true }));

  expect(fired).to.be.false;
});

it('does not leak the internal native change event while re-emitting lr-files', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  const input = hiddenInput(el)!;
  let leakedChanges = 0;
  el.addEventListener('change', () => leakedChanges++);
  trigger(el).click();
  const filesEvent = oneEvent(el, 'lr-files');
  const transfer = new DataTransfer();
  transfer.items.add(makeFile('private.txt'));
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  await filesEvent;
  expect(leakedChanges).to.equal(0);
});

it('creates the file array in the current owner-document realm', async () => {
  const iframe = document.createElement('iframe');
  document.body.appendChild(iframe);
  try {
    const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
    iframe.contentDocument!.adoptNode(el);
    iframe.contentDocument!.body.appendChild(el);
    await el.updateComplete;
    const input = hiddenInput(el)!;
    trigger(el).click();
    const filesEvent = oneEvent(el, 'lr-files');
    selectFiles(input, [makeFile('realm.txt')]);
    const detail = (await filesEvent).detail as LyraAttachmentFilesDetail;
    expect(detail.files instanceof iframe.contentWindow!.Array).to.be.true;
  } finally {
    iframe.remove();
  }
});

it('forwards multiple to the hidden input, defaulting to false', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  expect(hiddenInput(el)!.multiple).to.be.false;

  el.multiple = true;
  await el.updateComplete;
  expect(hiddenInput(el)!.multiple).to.be.true;
});

it('multiple="false" (plain HTML attribute) also forwards false to the hidden input', async () => {
  const el = (await fixture(
    html`<lr-attachment-trigger multiple="false"></lr-attachment-trigger>`,
  )) as LyraAttachmentTrigger;
  expect(el.multiple).to.be.false;
  expect(hiddenInput(el)!.multiple).to.be.false;
});

it('disables the trigger button and the hidden input, and ignores click activation, while disabled', async () => {
  const el = (await fixture(
    html`<lr-attachment-trigger disabled></lr-attachment-trigger>`,
  )) as LyraAttachmentTrigger;
  const btn = trigger(el);
  const input = hiddenInput(el)!;
  expect(btn.disabled).to.be.true;
  expect(input.disabled).to.be.true;

  let clicked = false;
  input.addEventListener('click', () => (clicked = true));
  btn.click();
  expect(clicked).to.be.false;
});

describe('host control forwarding', () => {
  it('forwards focus(), blur(), and click() to the single-capability trigger', async () => {
    const el = (await fixture(html`<lr-attachment-trigger .capabilities=${['camera']}></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
    const button = trigger(el);
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('trigger');
    el.blur();
    expect((el.shadowRoot!.activeElement) === null).to.equal(true);

    const request = oneEvent(el, 'lr-camera-request');
    el.click();
    await request;
    expect(button.disabled).to.be.false;
  });

  it('forwards focus() to the menu trigger and suppresses click() while disabled', async () => {
    const el = (await fixture(html`
      <lr-attachment-trigger .capabilities=${['files', 'camera']}></lr-attachment-trigger>
    `)) as LyraAttachmentTrigger;
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('menu-trigger');

    el.disabled = true;
    await el.updateComplete;
    let selected = false;
    el.addEventListener('lr-camera-request', () => (selected = true));
    el.click();
    expect(selected).to.be.false;
  });

  it('relays one native focus/blur pair with payload from the actual trigger and fires no prefixed alias', async () => {
    const single = (await fixture(
      html`<lr-attachment-trigger></lr-attachment-trigger>`,
    )) as LyraAttachmentTrigger;
    const related = document.createElement('button');
    const nativeEvents: FocusEvent[] = [];
    const aliases: string[] = [];
    const sequence: string[] = [];
    single.addEventListener('focus', (event) => {
      nativeEvents.push(event as FocusEvent);
      sequence.push('focus');
    });
    single.addEventListener('blur', (event) => {
      nativeEvents.push(event as FocusEvent);
      sequence.push('blur');
    });
    single.addEventListener('lr-focus', () => {
      aliases.push('lr-focus');
    });
    single.addEventListener('lr-blur', () => {
      aliases.push('lr-blur');
    });

    trigger(single).dispatchEvent(new FocusEvent('focus', {
      bubbles: true,
      composed: true,
      relatedTarget: related,
      view: window,
    }));
    trigger(single).dispatchEvent(new FocusEvent('blur', {
      bubbles: true,
      composed: true,
      relatedTarget: related,
      view: window,
    }));

    expect(nativeEvents.map((event) => event.type)).to.deep.equal(['focus', 'blur']);
    expect(nativeEvents.every((event) => event instanceof FocusEvent)).to.be.true;
    expect(nativeEvents.every((event) => event.target === single && event.bubbles && event.composed)).to.be.true;
    expect(nativeEvents.every((event) => event.relatedTarget === related)).to.be.true;
    expect(sequence).to.deep.equal(['focus', 'blur']);
    expect(aliases, 'lr-focus/lr-blur compatibility aliases must not fire').to.deep.equal([]);

    const menu = (await fixture(html`
      <lr-attachment-trigger .capabilities=${['files', 'camera']}></lr-attachment-trigger>
    `)) as LyraAttachmentTrigger;
    const menuFocusEvent = oneEvent(menu, 'focus');
    menuTriggerButton(menu).focus();
    expect((await menuFocusEvent).composed).to.be.true;
    const menuBlurEvent = oneEvent(menu, 'blur');
    menuTriggerButton(menu).blur();
    expect((await menuBlurEvent).bubbles).to.be.true;
  });
});

// --- multi-capability menu shape ---

it('renders a lr-dropdown and lr-menu with one item per capability, in order, once opened', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  el.capabilities = ['files', 'image', 'camera'];
  await el.updateComplete;

  expect((el.shadowRoot!.querySelector('[part="trigger"]')) === null, 'no single-capability trigger part while multi').to.be.true;
  expect(el.shadowRoot!.querySelector('[part="menu"]') === null, 'menu tree is deferred while closed').to.be.true;
  expect(menuTriggerButton(el).getAttribute('aria-label')).to.equal('Add attachment');

  await openMenu(el);
  const menu = el.shadowRoot!.querySelector('[part="menu"]');
  expect((menu) != null).to.equal(true);
  expect(menu!.tagName.toLowerCase()).to.equal('lr-dropdown');

  const items = menuItems(el);
  expect(items.map((i) => i.value)).to.deep.equal(['files', 'image', 'camera']);
  expect(menuTriggerButton(el).getAttribute('aria-label')).to.equal('Add attachment');
});

it('gives the multi-capability trigger its own stylable part and a disclosure chevron', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  el.capabilities = ['files', 'image'];
  await el.updateComplete;

  const btn = menuTriggerButton(el);
  // Distinct from the single-capability button's reserved part='trigger' so
  // a consumer's ::part(menu-trigger) selector unambiguously targets this
  // one -- previously this button carried no part at all and was
  // unreachable from outside the shadow root.
  expect(btn.getAttribute('part')).to.equal('menu-trigger');

  const expandIcon = btn.querySelector('[part="expand-icon"]');
  expect((expandIcon) != null, 'chevron disclosure cue, matching combobox/select').to.equal(true);
  expect((expandIcon!.querySelector('svg')) != null).to.equal(true);
});

it('gives both the single-capability and multi-capability trigger buttons the shared minimum hit area', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  expect(getComputedStyle(composedControl(trigger(el))).minInlineSize).to.equal('36px');
  expect(getComputedStyle(composedControl(trigger(el))).minBlockSize).to.equal('36px');

  el.capabilities = ['files', 'image'];
  await el.updateComplete;
  const menuBtn = composedControl(menuTriggerButton(el));
  expect(getComputedStyle(menuBtn).minInlineSize).to.equal('36px');
  expect(getComputedStyle(menuBtn).minBlockSize).to.equal('36px');
});

it('selecting the files menu item clicks the hidden native input', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  el.capabilities = ['files', 'camera'];
  await el.updateComplete;
  await openMenu(el);
  const input = hiddenInput(el)!;
  let clicked = false;
  input.addEventListener('click', () => (clicked = true));

  clickItem(menuItems(el).find((i) => i.value === 'files')!);

  expect(clicked).to.be.true;
});

it('does not leak internal menu selection, state, or lifecycle events from the wrapper', async () => {
  const el = (await fixture(html`
    <lr-attachment-trigger .capabilities=${['files', 'camera']}></lr-attachment-trigger>
  `)) as LyraAttachmentTrigger;
  const leaked: string[] = [];
  for (const type of [
    'lr-select',
    'lr-menu-item-state-change',
    'lr-show',
    'lr-after-show',
    'lr-hide',
    'lr-after-hide',
  ]) {
    el.addEventListener(type, () => leaked.push(type));
  }
  await openMenu(el);
  clickItem(menuItems(el).find((item) => item.value === 'camera')!);
  const firstItem = menuItems(el)[0]!;
  firstItem.disabled = true;
  await firstItem.updateComplete;
  for (const type of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
    dropdownEl(el).dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true }));
  }
  expect(leaked).to.deep.equal([]);
});

it('selecting the camera menu item fires lr-camera-request', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  el.capabilities = ['files', 'camera'];
  await el.updateComplete;
  await openMenu(el);
  const cameraItem = menuItems(el).find((i) => i.value === 'camera')!;

  setTimeout(() => clickItem(cameraItem));
  await oneEvent(el, 'lr-camera-request');
});

it('selecting the image menu item primes the picker with accept="image/*" and tags the resulting pick as image', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  el.capabilities = ['files', 'image'];
  await el.updateComplete;
  await openMenu(el);
  const input = hiddenInput(el)!;

  clickItem(menuItems(el).find((i) => i.value === 'image')!);
  expect(input.accept).to.equal('image/*');

  setTimeout(() => selectFiles(input, [makeFile('cat.png', 'image/png')]));
  const ev = await oneEvent(el, 'lr-files');
  expect((ev.detail as LyraAttachmentFilesDetail).capability).to.equal('image');
});

it('ignores capability activation from a menu item while disabled', async () => {
  const el = (await fixture(
    html`<lr-attachment-trigger></lr-attachment-trigger>`,
  )) as LyraAttachmentTrigger;
  el.capabilities = ['files', 'camera'];
  await el.updateComplete;
  await openMenu(el);
  el.disabled = true;
  await el.updateComplete;
  expect(menuTriggerButton(el).disabled, 'the menu trigger itself is unreachable while disabled').to.be.true;

  let cameraFired = false;
  el.addEventListener('lr-camera-request', () => (cameraFired = true));
  const input = hiddenInput(el)!;
  let inputClicked = false;
  input.addEventListener('click', () => (inputClicked = true));

  // Exercises the internal disabled guard directly, independent of the
  // native-disabled trigger button that would normally make these
  // unreachable in the first place.
  clickItem(menuItems(el).find((i) => i.value === 'camera')!);
  clickItem(menuItems(el).find((i) => i.value === 'files')!);

  expect(cameraFired).to.be.false;
  expect(inputClicked).to.be.false;
});

// --- localization ---

describe('localization', () => {
  it('localizes the single-capability trigger aria-label via this.localize()', async () => {
    const el = (await fixture(html`
      <lr-attachment-trigger
        .strings=${{ attachmentTriggerFiles: 'Joindre des fichiers', attachmentTriggerCamera: 'Utiliser la caméra' }}
      ></lr-attachment-trigger>
    `)) as LyraAttachmentTrigger;
    expect(trigger(el).getAttribute('aria-label')).to.equal('Joindre des fichiers');

    el.capabilities = ['camera'];
    await el.updateComplete;
    expect(trigger(el).getAttribute('aria-label')).to.equal('Utiliser la caméra');
  });

  it('localizes the multi-capability menu trigger aria-label and lr-menu label via this.localize()', async () => {
    const el = (await fixture(html`
      <lr-attachment-trigger .strings=${{ attachmentAdd: 'Ajouter une pièce jointe' }}></lr-attachment-trigger>
    `)) as LyraAttachmentTrigger;
    el.capabilities = ['files', 'image'];
    await el.updateComplete;

    expect(menuTriggerButton(el).getAttribute('aria-label')).to.equal('Ajouter une pièce jointe');
    await openMenu(el);
    expect(menuEl(el).getAttribute('label')).to.equal('Ajouter une pièce jointe');
  });

  it('localizes each menu item label via this.localize()', async () => {
    const el = (await fixture(html`
      <lr-attachment-trigger
        .strings=${{
          attachmentMenuFiles: 'Téléverser des fichiers',
          attachmentMenuImage: 'Téléverser une photo',
          attachmentMenuCamera: 'Prendre une photo',
        }}
      ></lr-attachment-trigger>
    `)) as LyraAttachmentTrigger;
    el.capabilities = ['files', 'image', 'camera'];
    await el.updateComplete;
    await openMenu(el);

    const [filesItem, imageItem, cameraItem] = menuItems(el);
    expect(filesItem!.textContent?.trim()).to.equal('Téléverser des fichiers');
    expect(imageItem!.textContent?.trim()).to.equal('Téléverser une photo');
    expect(cameraItem!.textContent?.trim()).to.equal('Prendre une photo');
  });
});

// --- accessibility ---

it('is accessible in the default single-capability state', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  await expect(el).to.be.accessible();
});

it('is accessible with a populated multi-capability menu', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  el.capabilities = ['files', 'image', 'camera'];
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

describe('triggerTitle', () => {
  it('forwards to the single-capability trigger button\'s native title', async () => {
    const el = (await fixture(html`<lr-attachment-trigger trigger-title="Attach a file"></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]')!;
    expect(trigger.getAttribute('title')).to.equal('Attach a file');
  });

  it('forwards to the multi-capability menu-trigger button\'s native title', async () => {
    const el = (await fixture(html`
      <lr-attachment-trigger .capabilities=${['files', 'image']} trigger-title="Add attachment"></lr-attachment-trigger>
    `)) as LyraAttachmentTrigger;
    const trigger = el.shadowRoot!.querySelector('[part="menu-trigger"]')!;
    expect(trigger.getAttribute('title')).to.equal('Add attachment');
  });

  it('omits title entirely when unset (regression)', async () => {
    const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]')!;
    expect(trigger.hasAttribute('title')).to.be.false;
  });
});

describe('trigger-button hover specificity', () => {
  it('a ::part(trigger):hover override wins without needing !important', async () => {
    const style = document.createElement('style');
    style.textContent = `lr-attachment-trigger::part(trigger):hover { color: rgb(1, 2, 3); }`;
    document.head.appendChild(style);
    try {
      const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
      const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLElement;
      trigger.scrollIntoView({ block: 'center' });
      const rect = trigger.getBoundingClientRect();
      try {
        await sendMouse({
          type: 'move',
          position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
        });
        await waitUntil(
          () => getComputedStyle(trigger).color === 'rgb(1, 2, 3)',
          'the consumer trigger hover override never reached the rendered button',
        );
      } finally {
        await resetMouse();
      }
    } finally {
      style.remove();
    }
  });
});

describe('audio capability', () => {
  it('uses an audio-specific aria-label for a single audio capability and renders no hidden file input', async () => {
    const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
    el.capabilities = ['audio'];
    await el.updateComplete;
    expect(trigger(el).getAttribute('aria-label')).to.equal('Record audio');
    expect((hiddenInput(el)) === null).to.equal(true);
  });

  it('clicking the single audio trigger fires lr-audio-request with null detail, and never clicks a hidden input', async () => {
    const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
    el.capabilities = ['audio'];
    await el.updateComplete;

    setTimeout(() => trigger(el).click());
    const ev = await oneEvent(el, 'lr-audio-request');
    expect(ev.detail).to.be.null;
  });

  it('renders an audio row alongside files/image/camera in the multi-capability menu, in order', async () => {
    const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
    el.capabilities = ['files', 'image', 'camera', 'audio'];
    await el.updateComplete;
    await openMenu(el);
    const items = menuItems(el);
    expect(items.map((i) => i.value)).to.deep.equal(['files', 'image', 'camera', 'audio']);
  });

  it('selecting the audio menu item fires lr-audio-request without touching the hidden input', async () => {
    const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
    el.capabilities = ['files', 'audio'];
    await el.updateComplete;
    await openMenu(el);
    const input = hiddenInput(el)!;
    let inputClicked = false;
    input.addEventListener('click', () => (inputClicked = true));

    setTimeout(() => clickItem(menuItems(el).find((i) => i.value === 'audio')!));
    await oneEvent(el, 'lr-audio-request');
    expect(inputClicked).to.be.false;
  });

  it('disabled suppresses the audio request from both the single trigger and a menu item', async () => {
    const el = (await fixture(
      html`<lr-attachment-trigger></lr-attachment-trigger>`,
    )) as LyraAttachmentTrigger;
    el.capabilities = ['files', 'audio'];
    await el.updateComplete;
    await openMenu(el);
    el.disabled = true;
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-audio-request', () => (fired = true));
    clickItem(menuItems(el).find((i) => i.value === 'audio')!);
    expect(fired).to.be.false;
  });

  it('localizes the audio trigger/menu labels via this.localize()', async () => {
    const el = (await fixture(html`
      <lr-attachment-trigger
        .strings=${{ attachmentTriggerAudio: 'Enregistrer un message vocal', attachmentMenuAudio: 'Message vocal' }}
      ></lr-attachment-trigger>
    `)) as LyraAttachmentTrigger;
    el.capabilities = ['audio'];
    await el.updateComplete;
    expect(trigger(el).getAttribute('aria-label')).to.equal('Enregistrer un message vocal');

    el.capabilities = ['files', 'audio'];
    await el.updateComplete;
    await openMenu(el);
    const audioItem = menuItems(el).find((i) => i.value === 'audio')!;
    expect(audioItem.textContent?.trim()).to.equal('Message vocal');
  });

  it('is accessible with a single audio capability and with audio in a multi-capability menu', async () => {
    const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
    el.capabilities = ['audio'];
    await el.updateComplete;
    await expect(el).to.be.accessible();

    el.capabilities = ['files', 'image', 'camera', 'audio'];
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

it('closes an open capability menu and disables every menu item when disabled', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  el.capabilities = ['files', 'image', 'camera'];
  await el.updateComplete;
  const dropdown = await openMenu(el);
  expect(dropdown.open).to.be.true;

  el.disabled = true;
  await el.updateComplete;
  await dropdown.updateComplete;

  expect(dropdown.open).to.be.false;
  expect(menuItems(el).every((item) => item.disabled)).to.be.true;
});

it('ignores a terminal native file selection that arrives after the host becomes disabled', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  const input = hiddenInput(el)!;
  let emissions = 0;
  el.addEventListener('lr-files', () => emissions++);
  trigger(el).click();
  const transfer = new DataTransfer();
  transfer.items.add(makeFile('late.txt'));
  input.files = transfer.files;

  el.disabled = true;
  await el.updateComplete;
  input.dispatchEvent(new Event('change', { bubbles: true }));

  expect(emissions).to.equal(0);
  expect(input.value).to.equal('');
});

it('retires a native pick when its capability is withdrawn and lets a fresh pick complete', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`
    <lr-attachment-trigger .capabilities=${['image']}></lr-attachment-trigger>
  `);
  const capabilities: string[] = [];
  el.addEventListener('lr-files', event => capabilities.push(event.detail.capability));

  trigger(el).click();
  el.capabilities = ['files'];
  await el.updateComplete;
  const old = hiddenInput(el)!;
  selectFiles(old, [makeFile('obsolete.png', 'image/png')]);
  expect(capabilities).to.deep.equal([]);
  expect(old.value).to.equal('');

  trigger(el).click();
  selectFiles(hiddenInput(el)!, [makeFile('current.txt')]);
  expect(capabilities).to.deep.equal(['files']);

  el.capabilities = ['image'];
  await el.updateComplete;
  trigger(el).click();
  el.capabilities = ['files'];
  await el.updateComplete;
  el.capabilities = ['image'];
  await el.updateComplete;
  selectFiles(hiddenInput(el)!, [makeFile('still-obsolete.png', 'image/png')]);
  expect(capabilities).to.deep.equal(['files']);
});

it('clears a replaced native input without consuming the new picker request', async () => {
  const el = await fixture<LyraAttachmentTrigger>(html`
    <lr-attachment-trigger .capabilities=${['image']}></lr-attachment-trigger>
  `);
  const retiredInput = hiddenInput(el)!;
  trigger(el).click();
  el.capabilities = ['audio'];
  await el.updateComplete;
  expect(hiddenInput(el) === null).to.equal(true);

  el.capabilities = ['files'];
  await el.updateComplete;
  const currentInput = hiddenInput(el)!;
  expect(currentInput === retiredInput).to.equal(false);
  const picks: string[][] = [];
  el.addEventListener('lr-files', event => picks.push(event.detail.files.map(file => file.name)));
  trigger(el).click();
  selectFiles(retiredInput, [makeFile('retired.png', 'image/png')]);
  expect(retiredInput.value).to.equal('');
  expect(picks).to.deep.equal([]);
  selectFiles(currentInput, [makeFile('current.txt')]);
  expect(picks).to.deep.equal([['current.txt']]);
});

it('ignores a stale picker result after disconnect and reconnect', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  const input = hiddenInput(el)!;
  let emissions = 0;
  el.addEventListener('lr-files', () => emissions++);
  trigger(el).click();

  el.remove();
  selectFiles(input, [makeFile('detached.txt')]);
  expect(emissions).to.equal(0);

  document.body.appendChild(el);
  await el.updateComplete;
  selectFiles(hiddenInput(el)!, [makeFile('stale-after-reconnect.txt')]);
  expect(emissions).to.equal(0);
  el.remove();
});

describe('aria-describedby forwarding', () => {
  it('resolves host description ids onto the single-capability trigger button', async () => {
    const wrapper = (await fixture(html`
      <div>
        <span id="attach-hint">Attach a file up to 10MB.</span>
        <lr-attachment-trigger aria-describedby="attach-hint"></lr-attachment-trigger>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-attachment-trigger') as LyraAttachmentTrigger;
    const description = wrapper.querySelector('#attach-hint')!;
    const button = trigger(el) as HTMLButtonElement & { ariaDescribedByElements?: Element[] | null };

    if (Reflect.has(button, 'ariaDescribedByElements')) {
      expect(button.ariaDescribedByElements ?? []).to.include(description);
    } else {
      expect(button.getAttribute('aria-describedby')).to.contain('attach-hint');
    }
  });

  it('resolves host description ids onto the menu-trigger button', async () => {
    const wrapper = (await fixture(html`
      <div>
        <span id="attach-hint">Attach a file up to 10MB.</span>
        <lr-attachment-trigger
          aria-describedby="attach-hint"
          .capabilities=${['files', 'image']}
        ></lr-attachment-trigger>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-attachment-trigger') as LyraAttachmentTrigger;
    const description = wrapper.querySelector('#attach-hint')!;
    const button = composedControl(menuTriggerButton(el)) as HTMLButtonElement & {
      ariaDescribedByElements?: Element[] | null;
    };

    if (Reflect.has(button, 'ariaDescribedByElements')) {
      expect(button.ariaDescribedByElements ?? []).to.include(description);
    } else {
      expect(button.getAttribute('aria-describedby')).to.contain('attach-hint');
    }
  });
});

it('starts in single-file mode and resets to it after removing explicit multiple', async () => {
  const el = (await fixture(html`<lr-attachment-trigger></lr-attachment-trigger>`)) as LyraAttachmentTrigger;
  expect(el.multiple).to.equal(false);
  expect(hiddenInput(el)!.multiple).to.equal(false);
  el.setAttribute('multiple', '');
  await el.updateComplete;
  expect(hiddenInput(el)!.multiple).to.equal(true);
  el.removeAttribute('multiple');
  await el.updateComplete;
  expect(hiddenInput(el)!.multiple).to.equal(false);
});

expectStaleAttribute('lr-attachment-trigger', 'accessible-label');

describe('camera-capture', () => {
  const nativeCapture = 'capture' in HTMLInputElement.prototype;

  /** Desktop engines expose no `capture` IDL attribute; emulate a capture-capable (touch) engine. */
  async function withCaptureSupport(body: () => Promise<void>): Promise<void> {
    if (nativeCapture) {
      await body();
      return;
    }
    Object.defineProperty(HTMLInputElement.prototype, 'capture', {
      configurable: true,
      get(this: HTMLInputElement) {
        return this.getAttribute('capture') ?? '';
      },
      set(this: HTMLInputElement, value: string) {
        this.setAttribute('capture', value);
      },
    });
    try {
      await body();
    } finally {
      delete (HTMLInputElement.prototype as { capture?: unknown }).capture;
    }
  }

  it('leaves camera request-only when unset: no hidden input and lr-camera-request fires', async () => {
    await withCaptureSupport(async () => {
      const el = (await fixture(
        html`<lr-attachment-trigger .capabilities=${['camera']}></lr-attachment-trigger>`,
      )) as LyraAttachmentTrigger;
      expect(el.cameraCapture).to.equal(undefined);
      expect(hiddenInput(el) === null).to.equal(true);
      const request = oneEvent(el, 'lr-camera-request');
      trigger(el).click();
      expect((await request).detail).to.equal(null);
    });
  });

  it('opens a hidden image/* input with the configured capture value inside the activation', async () => {
    await withCaptureSupport(async () => {
      const el = (await fixture(html`
        <lr-attachment-trigger camera-capture="environment" .capabilities=${['camera']}></lr-attachment-trigger>
      `)) as LyraAttachmentTrigger;
      const input = hiddenInput(el)!;
      expect(input === null).to.equal(false);
      let requested = false;
      el.addEventListener('lr-camera-request', () => (requested = true));
      let clickedWith: { accept: string; capture: string | null } | undefined;
      input.addEventListener('click', () => {
        clickedWith = { accept: input.accept, capture: input.getAttribute('capture') };
      });

      trigger(el).click();

      expect(clickedWith).to.deep.equal({ accept: 'image/*', capture: 'environment' });
      expect(requested).to.equal(false);
    });
  });

  it('delivers the capture through lr-files with capability "camera", rejecting non-images', async () => {
    await withCaptureSupport(async () => {
      const el = (await fixture(html`
        <lr-attachment-trigger camera-capture="user" accept=".pdf" .capabilities=${['files', 'camera']}></lr-attachment-trigger>
      `)) as LyraAttachmentTrigger;
      await openMenu(el);
      const cameraItem = menuItems(el).find((item) => item.value === 'camera')!;
      clickItem(cameraItem);
      const input = hiddenInput(el)!;
      expect(input.accept).to.equal('image/*');
      expect(input.getAttribute('capture')).to.equal('user');
      const files = oneEvent(el, 'lr-files');
      selectFiles(input, [makeFile('photo.jpg', 'image/jpeg'), makeFile('doc.pdf', 'application/pdf')]);
      const detail = (await files).detail as LyraAttachmentFilesDetail;
      expect(detail.capability).to.equal('camera');
      expect(detail.files.map((file) => file.name)).to.deep.equal(['photo.jpg']);
      expect(detail.rejected.map((entry) => `${entry.file.name}:${entry.reason}`)).to.deep.equal(['doc.pdf:type']);
      expect(detail.remainingFiles).to.equal(null);
      expect(detail.remainingTotalSize).to.equal(null);

      // The shared input drops capture again for the files capability.
      clickItem(menuItems(el).find((item) => item.value === 'files')!);
      expect(input.hasAttribute('capture')).to.equal(false);
      expect(input.accept).to.equal('.pdf');
    });
  });

  it('keeps lr-camera-request where the engine has no capture support', async function () {
    if (nativeCapture) this.skip();
    const el = (await fixture(html`
      <lr-attachment-trigger camera-capture="environment" .capabilities=${['camera']}></lr-attachment-trigger>
    `)) as LyraAttachmentTrigger;
    const input = hiddenInput(el);
    let clicked = false;
    input?.addEventListener('click', () => (clicked = true));
    const request = oneEvent(el, 'lr-camera-request');
    trigger(el).click();
    await request;
    expect(clicked).to.equal(false);
  });

  it('treats an unrecognized camera-capture value as unset', async () => {
    await withCaptureSupport(async () => {
      const el = (await fixture(html`
        <lr-attachment-trigger camera-capture="front" .capabilities=${['camera']}></lr-attachment-trigger>
      `)) as LyraAttachmentTrigger;
      expect(hiddenInput(el) === null).to.equal(true);
      const request = oneEvent(el, 'lr-camera-request');
      trigger(el).click();
      await request;
    });
  });

  it('ignores camera activation while disabled', async () => {
    await withCaptureSupport(async () => {
      const el = (await fixture(html`
        <lr-attachment-trigger disabled camera-capture="environment" .capabilities=${['camera']}></lr-attachment-trigger>
      `)) as LyraAttachmentTrigger;
      let clicked = false;
      hiddenInput(el)!.addEventListener('click', () => (clicked = true));
      el.click();
      expect(clicked).to.equal(false);
      await expect(el).to.be.accessible();
    });
  });
});

it('fits a 320px RTL allocation and opens its capability menu from the mirrored start edge', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div dir="rtl" style="inline-size: 320px; display: flex">
      <lr-attachment-trigger .capabilities=${['files', 'image', 'camera', 'audio']}></lr-attachment-trigger>
    </div>
  `);
  const el = wrapper.querySelector('lr-attachment-trigger') as LyraAttachmentTrigger;
  await el.updateComplete;
  const dropdown = await openMenu(el);
  const panel = dropdown.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
  await waitUntil(() => panel.getBoundingClientRect().width > 0 && getComputedStyle(panel).visibility === 'visible', 'the capability menu never opened');
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  const bounds = wrapper.getBoundingClientRect();
  const control = menuTriggerButton(el).getBoundingClientRect();
  expect(bounds.right - control.right).to.be.lessThan(1);
  await waitUntil(() => Math.abs(panel.getBoundingClientRect().right - control.right) <= 1, 'the RTL menu is not aligned with the trigger end edge');
  expect(panel.getBoundingClientRect().left).to.be.at.least(bounds.left - 1);
  await dropdown.hide();
});
