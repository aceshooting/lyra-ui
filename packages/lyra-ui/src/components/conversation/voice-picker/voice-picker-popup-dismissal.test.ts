import { sendKeys } from '@web/test-runner-commands';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { retainValidationAnchor } from '../../../../test/validation-anchor.js';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-voice-picker.js';
import type { LyraVoicePicker } from '../../lr-voice-picker.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import {
  CATALOG,
  trigger,
  input,
  rows,
  previewButton,
  listbox,
  supportsCustomStates,
  supportsStateSelector,
  DisabledProbe,
} from '../../../../test/voice-picker-fixtures.js';
import { OBJECT_CATALOG, SILENT_AUDIO_DATA_URL, PREVIEW_CATALOG, stubMediaPlay } from '../../../../test/voice-picker-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

// Fixtures below hand over hostile catalog rows on purpose; the one-time truncation diagnostic is expected.
expectDevWarning(collectionTruncationWarningKey('lr-voice-picker', 'catalog'));

it('keeps outside dismissal working after an open catalog refresh', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  el.catalog = ['alloy'];
  await el.updateComplete;
  expect(rows(el).length).to.equal(1);

  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it('disconnects and reconnects an open picker without stranding popup state or cleanup', async () => {
  const el = (await fixture(
    html`<lr-voice-picker open .catalog=${CATALOG}></lr-voice-picker>`,
  )) as LyraVoicePicker;
  await el.updateComplete;
  const parent = el.parentElement!;

  el.remove();
  expect(el.open, 'disconnect resets transient open state').to.be.false;

  parent.append(el);
  await el.updateComplete;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open, 'the reconnected picker can open normally').to.be.true;

  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.open, 'the reconnected picker owns a live outside-pointer listener').to.be.false;
});

it('mousedown on the combobox shell focuses the input without letting the shell take selection', async () => {
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${CATALOG} allow-custom></lr-voice-picker>`
  )) as LyraVoicePicker;
  const shell = el.shadowRoot!.querySelector('[part="combobox"]') as HTMLElement;
  const event = new MouseEvent('mousedown', {
    bubbles: true,
    cancelable: true,
  });
  shell.dispatchEvent(event);
  await el.updateComplete;
  expect(event.defaultPrevented).to.be.true;
  expect(el.shadowRoot!.activeElement === input(el)).to.equal(true);
});

it('preserves the native caret-placement default for a trusted mousedown on the editable input', async () => {
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${CATALOG} allow-custom value="abcdefghij"></lr-voice-picker>`
  )) as LyraVoicePicker;
  const nativeInput = input(el);
  nativeInput.focus();
  nativeInput.setSelectionRange(0, nativeInput.value.length);
  let trustedMouseDown: MouseEvent | undefined;
  nativeInput.addEventListener('mousedown', (event) => {
    if (event.isTrusted) trustedMouseDown = event;
  });

  const rect = nativeInput.getBoundingClientRect();
  await sendMouse({
    type: 'click',
    position: [Math.round(rect.right - 4), Math.round(rect.top + rect.height / 2)],
  });

  expect(trustedMouseDown?.defaultPrevented).to.equal(false);
  expect(nativeInput.selectionStart).to.equal(nativeInput.selectionEnd);
});

it('mousedown on the combobox shell is inert while disabled', async () => {
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${CATALOG} allow-custom disabled></lr-voice-picker>`
  )) as LyraVoicePicker;
  const shell = el.shadowRoot!.querySelector('[part="combobox"]') as HTMLElement;
  const event = new MouseEvent('mousedown', {
    bubbles: true,
    cancelable: true,
  });
  shell.dispatchEvent(event);
  await el.updateComplete;
  expect(event.defaultPrevented).to.be.false;
});

it('mousedown on a listbox option is prevented so the control keeps focus, but not on the listbox chrome', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  trigger(el).click();
  await el.updateComplete;

  const onOption = new MouseEvent('mousedown', {
    bubbles: true,
    cancelable: true,
  });
  rows(el)[0]!.dispatchEvent(onOption);
  expect(onOption.defaultPrevented).to.be.true;

  const onChrome = new MouseEvent('mousedown', {
    bubbles: true,
    cancelable: true,
  });
  listbox(el).dispatchEvent(onChrome);
  expect(onChrome.defaultPrevented).to.be.false;
});

it('tracks slotted hint and error content through slotchange', async () => {
  const el = (await fixture(html`
    <lr-voice-picker .catalog=${CATALOG}>
      <span slot="hint">Pick a narrator</span>
      <span slot="error">Required</span>
    </lr-voice-picker>
  `)) as LyraVoicePicker;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="hint"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part="error"]')).to.exist;

  el.querySelector('[slot="hint"]')!.remove();
  el.querySelector('[slot="error"]')!.remove();
  const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
  const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
  await waitUntil(() => hint.hidden && error.hidden, 'removing slotted hint/error must collapse both wrappers');
  expect(trigger(el).hasAttribute('aria-describedby')).to.be.false;
});

it('an ended event from a superseded audio element does not stop the current preview', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`
    )) as LyraVoicePicker;
    previewButton(el).click();
    await el.updateComplete;
    const current = (el as unknown as { audioEl?: HTMLAudioElement }).audioEl!;
    expect(current != null).to.equal(true);

    const stale = new Audio();
    stale.addEventListener('ended', (el as unknown as { onAudioEnded: (e: Event) => void }).onAudioEnded);
    stale.dispatchEvent(new Event('ended'));
    await el.updateComplete;
    expect(previewButton(el).hasAttribute('data-playing'), 'a stale ended event is ignored').to.equal(true);

    current.dispatchEvent(new Event('ended'));
    await el.updateComplete;
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
  } finally {
    restore();
  }
});

it('paints the shared required marker on the label, and lets a consumer retune or suppress it', async () => {
  const el = (await fixture(html`
    <lr-voice-picker label="Voice" required .catalog=${CATALOG}></lr-voice-picker>
  `)) as LyraVoicePicker;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector('[part="form-control-label"]') as HTMLElement;
  expect(getComputedStyle(label, '::after').content).to.contain('*');

  // The three knobs the shared sheet publishes are what make the glyph translatable, retunable and
  // suppressible -- a hardcoded `content: ' *'` left a consumer nowhere to say any of that.
  el.style.setProperty('--lr-form-control-required-content', '" (required)"');
  el.style.setProperty('--lr-form-control-required-color', 'rgb(1, 2, 3)');
  await el.updateComplete;
  expect(getComputedStyle(label, '::after').content).to.contain('required');
  expect(getComputedStyle(label, '::after').color).to.equal('rgb(1, 2, 3)');

  el.style.setProperty('--lr-form-control-required-content', '""');
  await el.updateComplete;
  expect(getComputedStyle(label, '::after').content.split('/')[0]!.replace(/["']/g, '').trim()).to.equal('');
});

it('leaves the required marker off an optional picker', async () => {
  const el = (await fixture(html`
    <lr-voice-picker label="Voice" .catalog=${CATALOG}></lr-voice-picker>
  `)) as LyraVoicePicker;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector('[part="form-control-label"]') as HTMLElement;
  expect(getComputedStyle(label, '::after').content).to.not.contain('*');
});

it('bars constraint validation while disabled, natively and in the published states', async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = (await fixture(html`
    <lr-voice-picker label="Voice" required disabled .catalog=${CATALOG}></lr-voice-picker>
  `)) as LyraVoicePicker;
  await el.updateComplete;
  // A native `<input required disabled>` matches neither `:valid` nor `:invalid`; publishing
  // `invalid`/`user-invalid` from one is what painted every disabled required field red.
  expect(el.checkValidity(), 'a barred control reports no violation').to.be.true;
  expect(el.matches(':state(invalid)')).to.be.false;
  expect(el.matches(':state(user-invalid)')).to.be.false;
  expect(el.matches(':state(valid)')).to.be.false;
  expect(el.matches(':state(required)'), 'required/optional describe the attribute, not the outcome').to.be.true;

  el.disabled = false;
  await el.updateComplete;
  expect(el.checkValidity()).to.be.false;
  expect(el.matches(':state(invalid)')).to.be.true;
});

it('emits a cancelable lr-invalid alias whose cancellation cancels the native invalid event', async () => {
  const el = (await fixture(html`
    <lr-voice-picker label="Voice" required .catalog=${CATALOG}></lr-voice-picker>
  `)) as LyraVoicePicker;
  await el.updateComplete;
  const aliases: CustomEvent[] = [];
  const nativePrevented: boolean[] = [];
  el.addEventListener('lr-invalid', (event) => aliases.push(event as CustomEvent));
  // Registered after the alias relay's own constructor-installed `invalid` listener, so it reads
  // the native event exactly as the relay left it.
  el.addEventListener('invalid', (event) => nativePrevented.push(event.defaultPrevented));

  expect(el.checkValidity()).to.be.false;
  expect(aliases).to.have.lengthOf(1);
  expect(aliases[0]!.cancelable, 'lr-invalid is a real veto point').to.be.true;
  expect(nativePrevented).to.deep.equal([false]);

  el.addEventListener('lr-invalid', (event) => event.preventDefault(), {
    once: true,
  });
  expect(el.checkValidity()).to.be.false;
  expect(nativePrevented, 'preventDefault() on lr-invalid suppresses the native validation bubble').to.deep.equal([
    false,
    true,
  ]);
});

/**
 * Mounts `markup` the way a browser mounts a server-rendered page: the parser attaches the
 * declarative shadow root *before* the custom element upgrades, which is the one signal
 * `seedFirstRenderState()` uses to tell a hydrating mount from a browser-only one. Mirrors
 * `src/internal/ssr-hydration.test.ts`'s own helper (a test may not import
 * `@lit-labs/ssr-client`: that would change how every other element in the suite renders).
 */
async function mountServerRendered(markup: string): Promise<LyraVoicePicker> {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement & {
    setHTMLUnsafe(value: string): void;
  };
  container.setHTMLUnsafe(markup);
  return container.firstElementChild as LyraVoicePicker;
}

const SERVER_SHADOW = '<template shadowrootmode="open"></template>';

it('keeps authored hint/error progressively visible while hydration reconciles slot presence', async () => {
  const el = await mountServerRendered(
    `<lr-voice-picker>${SERVER_SHADOW}<span slot="hint">Pick a voice</span><span slot="error">Required</span></lr-voice-picker>`,
  );
  await el.updateComplete;

  // The server cannot inspect light DOM, so it progressively exposes named-slot wrappers. The
  // first browser pass must preserve that visibility instead of replacing the server subtree.
  const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
  const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
  expect(hint.hidden).to.be.false;
  expect(error.hidden).to.be.false;

  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="hint"]') === hint).to.be.true;
  expect(el.shadowRoot!.querySelector('[part="error"]') === error).to.be.true;
  expect(hint.hidden).to.be.false;
  expect(error.hidden).to.be.false;
});

it('still seeds slotted hint/error state synchronously on an ordinary browser-only mount', async () => {
  const el = (await fixture(html`
    <lr-voice-picker>
      <span slot="hint">Pick a voice</span>
      <span slot="error">Nope</span>
    </lr-voice-picker>
  `)) as LyraVoicePicker;

  // No flash of the fallback: a browser-only mount answers the light-DOM question before its
  // first render, exactly as before.
  expect(el.shadowRoot!.querySelector('[part="hint"]')!.hasAttribute('hidden')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="error"]')!.hasAttribute('hidden')).to.equal(false);
});

describe('explicitly empty host aria-label', () => {
  it('keeps the closed-mode trigger explicitly unnamed instead of substituting the generic fallback', async () => {
    const explicit = (await fixture(
      html`<lr-voice-picker aria-label="" .catalog=${CATALOG}></lr-voice-picker>`,
    )) as LyraVoicePicker;
    await explicit.updateComplete;
    const trigger = explicit.shadowRoot!.querySelector('[part="trigger"]')!;
    expect(trigger.hasAttribute('aria-label')).to.equal(true);
    expect(trigger.getAttribute('aria-label')).to.equal('');

    const omitted = (await fixture(
      html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`,
    )) as LyraVoicePicker;
    await omitted.updateComplete;
    expect(omitted.shadowRoot!.querySelector('[part="trigger"]')!.getAttribute('aria-label')).to.equal('Voice');
  });

  it('keeps the free-text combobox input explicitly unnamed instead of substituting the generic fallback', async () => {
    const explicit = (await fixture(
      html`<lr-voice-picker allow-custom aria-label="" .catalog=${CATALOG}></lr-voice-picker>`,
    )) as LyraVoicePicker;
    await explicit.updateComplete;
    const input = explicit.shadowRoot!.querySelector('[part="combobox-input"]')!;
    expect(input.hasAttribute('aria-label')).to.equal(true);
    expect(input.getAttribute('aria-label')).to.equal('');

    const omitted = (await fixture(
      html`<lr-voice-picker allow-custom .catalog=${CATALOG}></lr-voice-picker>`,
    )) as LyraVoicePicker;
    await omitted.updateComplete;
    expect(omitted.shadowRoot!.querySelector('[part="combobox-input"]')!.getAttribute('aria-label')).to.equal(
      'Voice',
    );
  });
});

describe('disabled catalog entries', () => {
  const CATALOG_WITH_DISABLED = [
    { id: 'alloy', label: 'Alloy' },
    { id: 'echo', label: 'Echo', disabled: true },
    { id: 'verse', label: 'Verse' },
  ];
  const active = (el: LyraVoicePicker): number => (el as unknown as { activeIndex: number }).activeIndex;
  const press = async (el: LyraVoicePicker, key: string): Promise<void> => {
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await el.updateComplete;
  };

  it('renders aria-disabled on a disabled row and leaves an ordinary row unset (unset-regression)', async () => {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${CATALOG_WITH_DISABLED}></lr-voice-picker>`,
    )) as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    const all = rows(el);
    expect(all[0]!.getAttribute('aria-disabled')).to.equal(null);
    expect(all[1]!.getAttribute('aria-disabled')).to.equal('true');
    expect(all[2]!.getAttribute('aria-disabled')).to.equal(null);
  });

  it('refuses a click on a disabled row: no lr-change, no value change', async () => {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${CATALOG_WITH_DISABLED}></lr-voice-picker>`,
    )) as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    let changeFired = false;
    el.addEventListener('lr-change', () => (changeFired = true));
    rows(el)[1]!.click();
    await el.updateComplete;
    expect(changeFired, 'a disabled row cannot be activated by pointer').to.be.false;
    expect(el.value).to.equal('');
    expect(el.open, 'the popup stays open -- nothing was committed').to.be.true;
  });

  it('steps ArrowDown/ArrowUp past a disabled row instead of landing on it', async () => {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${CATALOG_WITH_DISABLED}></lr-voice-picker>`,
    )) as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    await press(el, 'ArrowDown');
    expect(active(el), 'lands on Alloy (index 0)').to.equal(0);
    await press(el, 'ArrowDown');
    expect(active(el), 'skips disabled Echo straight to Verse (index 2)').to.equal(2);
    await press(el, 'ArrowUp');
    expect(active(el), 'skips disabled Echo straight back to Alloy (index 0)').to.equal(0);
  });

  it('commits the row actually stepped to with Enter, never the skipped-over disabled row', async () => {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${CATALOG_WITH_DISABLED}></lr-voice-picker>`,
    )) as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    await press(el, 'ArrowDown');
    await press(el, 'ArrowDown');
    const changed = oneEvent(el, 'lr-change');
    await press(el, 'Enter');
    expect((await changed).detail).to.deep.equal({ value: 'verse', inCatalog: true });
  });

  it("a disabled row's own preview control stays independently clickable", async () => {
    const el = (await fixture(
      html`<lr-voice-picker
        .catalog=${[{ id: 'echo', label: 'Echo', disabled: true, previewUrl: SILENT_AUDIO_DATA_URL }]}
      ></lr-voice-picker>`,
    )) as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    const preview = rows(el)[0]!.querySelector('[part="option-preview"]') as HTMLElement;
    let requested = false;
    el.addEventListener('lr-preview-request', () => (requested = true));
    preview.click();
    await el.updateComplete;
    expect(requested, 'previewing a disabled voice is unaffected by its own disabled state').to.be.true;
  });

  it('never invokes an accessor-backed catalog entry disabled, and never treats it as disabled', async () => {
    const el = (await fixture(html`<lr-voice-picker></lr-voice-picker>`)) as LyraVoicePicker;
    let reads = 0;
    const hostile: Record<string, unknown> = { id: 'echo', label: 'Echo' };
    Object.defineProperty(hostile, 'disabled', {
      get() {
        reads += 1;
        return true;
      },
      enumerable: true,
      configurable: true,
    });
    el.catalog = [{ id: 'alloy', label: 'Alloy' }, hostile] as unknown as LyraVoicePicker['catalog'];
    el.open = true;
    await el.updateComplete;

    expect(reads, 'the getter is never invoked').to.equal(0);
    const all = [...rows(el)];
    expect(
      all.map((row) => row.getAttribute('aria-disabled')),
      'the entry survives as an ordinary, non-disabled row',
    ).to.deep.equal([null, null]);
  });
});

describe('catalog entry icon', () => {
  it('renders no option-icon part for an entry with no icon (unset-regression)', async () => {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${[{ id: 'alloy', label: 'Alloy' }]}></lr-voice-picker>`,
    )) as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="option-icon"]') === null).to.be.true;
  });

  it('renders an inert, aria-hidden option-icon before the label for an entry with an icon', async () => {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${[{ id: 'alloy', label: 'Alloy', icon: '★' }]}></lr-voice-picker>`,
    )) as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    const icon = el.shadowRoot!.querySelector('[part="option-icon"]') as HTMLElement;
    expect(icon, 'option-icon part renders').to.exist;
    expect(icon.getAttribute('aria-hidden')).to.equal('true');
    expect(icon.hasAttribute('inert')).to.be.true;
    expect(icon.textContent).to.equal('★');
    const label = el.shadowRoot!.querySelector('[part="option-label"]') as HTMLElement;
    expect(
      icon.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING,
      'the icon precedes the label',
    ).to.be.greaterThan(0);
  });
});

it('exposes autocorrect as a boolean forwarded to the free-text input, omitted until set', async () => {
  // The free-text input renders only with `allow-custom`; otherwise the picker is a button trigger.
  const el = (await fixture(html`<lr-voice-picker allow-custom .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  const native = (): HTMLInputElement => el.shadowRoot!.querySelector('input')!;
  expect(el.autocorrect).to.equal(true);
  expect(native().hasAttribute('autocorrect')).to.equal(false);
  el.autocorrect = false;
  await el.updateComplete;
  expect(native().getAttribute('autocorrect')).to.equal('off');
  expect('autoCorrect' in el).to.equal(false);
});

it('announces a preview failure for a rejected address and a rejected play request', async () => {
  const restore = stubMediaPlay(() => Promise.reject(new Error('play blocked')));
  try {
    const el = await fixture<LyraVoicePicker>(html`<lr-voice-picker value="a"></lr-voice-picker>`);
    for (const previewUrl of ['invalid:sample', '/audio/sample.ogg']) {
      el.catalog = [{ id: 'a', label: 'A', previewUrl }];
      el.strings = { voicePickerPreviewFailed: previewUrl === 'invalid:sample' ? 'Address unavailable' : 'Playback unavailable' };
      await el.updateComplete;
      previewButton(el).click();
      await waitUntil(() => document.querySelector('[data-lr-live-region="polite"]')?.textContent?.includes(
        previewUrl === 'invalid:sample' ? 'Address unavailable' : 'Playback unavailable') === true);
    }
  } finally { restore(); }
});

it('releases the native preview resource on stop, failure and disconnect', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = await fixture<LyraVoicePicker>(html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`);
    for (const reason of ['stop', 'error', 'disconnect']) {
      previewButton(el).click();
      const audio = (el as unknown as { audioEl: HTMLAudioElement }).audioEl;
      expect(audio.hasAttribute('src')).to.equal(true);
      let loads = 0;
      audio.load = () => { loads++; };
      if (reason === 'error') audio.dispatchEvent(new Event('error'));
      else if (reason === 'disconnect') el.remove();
      else previewButton(el).click();
      expect(audio.hasAttribute('src')).to.equal(false);
      expect(loads).to.equal(1);
    }
  } finally { restore(); }
});

it('keeps a replacement preview playing when an unloaded resource rejects', async () => {
  let rejectOld!: (reason: Error) => void;
  const first = new Promise<void>((_, reject) => { rejectOld = reject; });
  let plays = 0;
  const restore = stubMediaPlay(() => ++plays === 1 ? first : Promise.resolve());
  try {
    const el = await fixture<LyraVoicePicker>(html`<lr-voice-picker .catalog=${PREVIEW_CATALOG} value="aria"></lr-voice-picker>`);
    previewButton(el).click();
    el.value = 'nova';
    await el.updateComplete;
    const started = oneEvent(el, 'lr-preview-change');
    previewButton(el).click();
    expect((await started).detail.voiceId).to.equal('nova');
    rejectOld(new Error('Unloaded'));
    await Promise.resolve();
    await el.updateComplete;
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(true);
  } finally { restore(); }
});

it('preserves the playing preview color and border while hovered and pressed', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = await fixture<LyraVoicePicker>(html`
      <lr-voice-picker .catalog=${PREVIEW_CATALOG} value="aria"
        style="--lr-transition-interactive:none; --lr-voice-picker-preview-active-color:rgb(8, 24, 40); --lr-voice-picker-preview-active-border-color:rgb(16, 32, 48); --lr-voice-picker-preview-hover-color:rgb(72, 88, 104)">
      </lr-voice-picker>
    `);
    const started = oneEvent(el, 'lr-preview-change');
    const button = previewButton(el);
    button.click();
    await started;
    await el.updateComplete;
    await hoverUntilMatched(button, 'the playing preview receives the pointer');
    expect(getComputedStyle(button).color).to.equal('rgb(8, 24, 40)');
    expect(getComputedStyle(button).borderTopColor).to.equal('rgb(16, 32, 48)');
    await sendMouse({ type: 'down' });
    await waitUntil(() => button.matches(':active'));
    expect(getComputedStyle(button).color).to.equal('rgb(8, 24, 40)');
    expect(getComputedStyle(button).borderTopColor).to.equal('rgb(16, 32, 48)');
  } finally {
    await resetMouse();
    restore();
  }
});

it('rebases typed filter queries on close, form reset, and non-typing reopen', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-voice-picker name="voice" allow-custom value="aria" .catalog=${OBJECT_CATALOG}></lr-voice-picker>
    </form>
  `);
  const el = form.querySelector<LyraVoicePicker>('lr-voice-picker')!;
  await el.updateComplete;

  input(el).value = 'stale-voice';
  input(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(rows(el).length).to.equal(0);

  el.open = false;
  await el.updateComplete;
  el.open = true;
  await el.updateComplete;
  expect(input(el).value).to.equal('Aria');
  expect(Array.from(rows(el), (row) => row.dataset['value'])).to.include('aria');

  input(el).value = 'unsaved-voice';
  input(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  form.reset();
  await el.updateComplete;
  expect(input(el).value).to.equal('Aria');
});

it('syncs data-invalid when disabled, fieldset disabled, or custom validity flips', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`
    <fieldset>
      <lr-voice-picker required .catalog=${CATALOG}></lr-voice-picker>
    </fieldset>
  `);
  const el = fieldset.querySelector<LyraVoicePicker>('lr-voice-picker')!;
  await el.updateComplete;

  el.reportValidity();
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.equal(true);

  el.disabled = true;
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.equal(false);

  el.disabled = false;
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.equal(true);

  fieldset.disabled = true;
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.equal(false);

  fieldset.disabled = false;
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.equal(true);

  el.value = 'alloy';
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.equal(false);

  el.setCustomValidity('Rejected');
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.equal(true);

  el.setCustomValidity('');
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.equal(false);
});

it('applies interactive transitions and paints the user-invalid resting border on trigger and combobox', async () => {
  const el = await fixture<LyraVoicePicker>(html`
    <lr-voice-picker
      data-lr-theme-scope
      required
      .catalog=${CATALOG}
      style="--lr-transition-fast: 0s; --lr-form-control-invalid-border-color: rgb(201, 21, 31);"
    ></lr-voice-picker>
  `);
  el.open = true;
  await el.updateComplete;
  const option = rows(el)[0]!;
  for (const part of [trigger(el), option]) {
    const properties = getComputedStyle(part).transitionProperty;
    expect(properties).to.include('background-color');
    expect(properties).to.include('border-color');
    expect(properties).to.include('color');
  }

  el.open = false;
  await el.updateComplete;
  if (!supportsCustomStates || !supportsStateSelector) return;

  expect(getComputedStyle(trigger(el)).borderTopColor).to.not.equal('rgb(201, 21, 31)');
  el.reportValidity();
  el.blur();
  await el.updateComplete;
  await waitUntil(
    () => getComputedStyle(trigger(el)).borderTopColor === 'rgb(201, 21, 31)',
    'user-invalid trigger border never painted',
  );
  el.open = true;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === null, 'the trigger is open without focus').to.equal(true);
  expect(getComputedStyle(trigger(el)).borderTopColor, 'an open trigger yields').to.not.equal('rgb(201, 21, 31)');
  el.open = false;
  await el.updateComplete;

  retainValidationAnchor(trigger(el));
  el.allowCustom = true;
  await el.updateComplete;
  const combobox = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox"]')!;
  await waitUntil(
    () => getComputedStyle(combobox).borderTopColor === 'rgb(201, 21, 31)',
    'user-invalid combobox border never painted',
  );
  await focusByKeyboard(input(el));
  expect(getComputedStyle(combobox).borderTopColor).to.not.equal('rgb(201, 21, 31)');
});

for (const mutation of ['close-popup', 'change-value'] as const) {
  it(`starts no orphaned preview when an uncanceled lr-preview-request listener executes ${mutation}`, async () => {
    let playCalls = 0;
    const restore = stubMediaPlay(() => {
      playCalls += 1;
      return Promise.resolve();
    });
    try {
      const el = await fixture<LyraVoicePicker>(
        html`<lr-voice-picker .catalog=${PREVIEW_CATALOG} value="aria"></lr-voice-picker>`,
      );
      const changes: Array<string | null> = [];
      el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));

      if (mutation === 'close-popup') {
        el.open = true;
        await el.updateComplete;
        el.addEventListener('lr-preview-request', () => {
          el.open = false;
        }, { once: true });
        const novaPreview = rows(el)[2]!.querySelector<HTMLElement>('[part="option-preview"]')!;
        novaPreview.click();
      } else {
        el.addEventListener('lr-preview-request', () => {
          el.value = 'sage';
        }, { once: true });
        previewButton(el).click();
      }

      await Promise.resolve();
      await el.updateComplete;
      expect(playCalls).to.equal(0);
      expect(changes).to.deep.equal([]);
      expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.equal(true);
    } finally {
      restore();
    }
  });
}

for (const invalidation of ['withoutPreview', 'catalog'] as const) {
  for (const outcome of ['resolve', 'reject', 'dom-error'] as const) {
    it(`silently retires a pending preview on ${outcome} when ${invalidation} changes before update`, async () => {
      let releasePending: (() => void) | undefined;
      const restore = stubMediaPlay(() => {
        if (outcome === 'resolve') return Promise.resolve();
        if (outcome === 'reject') return Promise.reject(new Error('play blocked'));
        return new Promise<void>((resolve) => {
          releasePending = resolve;
        });
      });
      try {
        const el = await fixture<LyraVoicePicker>(
          html`<lr-voice-picker .catalog=${PREVIEW_CATALOG} value="aria"></lr-voice-picker>`,
        );
        const changes: Array<string | null> = [];
        el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));
        const beforeFailures = sinkTexts().filter((text) => text === 'Voice preview unavailable.').length;

        previewButton(el).click();
        const audio = (el as unknown as { audioEl?: HTMLAudioElement }).audioEl;
        expect(audio !== undefined).to.equal(true);

        if (invalidation === 'withoutPreview') el.withoutPreview = true;
        else el.catalog = [{ ...PREVIEW_CATALOG[0]! }];

        if (outcome === 'dom-error') audio!.dispatchEvent(new Event('error'));
        await new Promise((resolve) => setTimeout(resolve, 0));
        await el.updateComplete;

        expect(changes).to.deep.equal([]);
        expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.equal(true);
        expect(audio!.hasAttribute('src')).to.equal(false);
        expect(sinkTexts().filter((text) => text === 'Voice preview unavailable.').length).to.equal(beforeFailures);
      } finally {
        releasePending?.();
        restore();
      }
    });
  }
}

// Forced colors repaint an authored `transparent` fill as the system Canvas colour while keeping
// its zero alpha (Chromium computes `rgba(255, 255, 255, 0)`), so only the alpha is meaningful.
function isFullyTransparent(color: string): boolean {
  return color === 'transparent' || /^rgba\(\s*[\d.]+,\s*[\d.]+,\s*[\d.]+,\s*0\s*\)$/.test(color);
}

it('inherits HighlightText on active and selected option metadata, badge, and preview action under forced colors', async () => {
  const el = await fixture<LyraVoicePicker>(
    html`<lr-voice-picker value="retired-voice" .catalog=${PREVIEW_CATALOG}></lr-voice-picker>`,
  );
  el.open = true;
  await el.updateComplete;
  await waitUntil(() => {
    const box = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]');
    return box !== null && box.style.left !== '' && box.getBoundingClientRect().height > 0;
  }, 'listbox was never placed');
  trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
  await el.updateComplete;

  const active = el.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-active]')!;
  const meta = active.querySelector<HTMLElement>('[part="option-meta"]')!;
  const rowPreview = active.querySelector<HTMLElement>('[part="option-preview"]')!;
  const selected = el.shadowRoot!.querySelector<HTMLElement>('[part="option"][aria-selected="true"]')!;
  const badge = selected.querySelector<HTMLElement>('[part="option-badge"]')!;
  expect([active !== null, meta !== null, rowPreview !== null, selected !== null, badge !== null]).to.deep.equal([
    true, true, true, true, true,
  ]);
  expect(active === selected).to.equal(false);

  await setForcedColors('active');
  const probe = document.createElement('span');
  probe.style.backgroundColor = 'Highlight';
  probe.style.color = 'HighlightText';
  el.parentElement!.append(probe);
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const highlight = getComputedStyle(probe).backgroundColor;
    const highlightText = getComputedStyle(probe).color;
    await waitUntil(
      () =>
        getComputedStyle(active).backgroundColor === highlight &&
        getComputedStyle(meta).color === highlightText &&
        getComputedStyle(rowPreview).color === highlightText &&
        getComputedStyle(selected).backgroundColor === highlight &&
        getComputedStyle(badge).color === highlightText,
      'active and selected option children never inherited HighlightText under forced colors',
    );

    await hoverUntilMatched(rowPreview, 'row preview never matched :hover under forced colors');
    await waitUntil(
      () =>
        getComputedStyle(rowPreview).color === highlightText &&
        isFullyTransparent(getComputedStyle(rowPreview).backgroundColor),
      'hovered row preview did not preserve HighlightText contrast under forced colors',
    );
    await sendMouse({ type: 'down' });
    await settlePointer();
    expect(getComputedStyle(rowPreview).color).to.equal(highlightText);
    expect(isFullyTransparent(getComputedStyle(rowPreview).backgroundColor)).to.equal(true);
  } finally {
    probe.remove();
    el.remove();
    await resetMouse();
    await setForcedColors('none');
  }
});

customElements.define('test-voice-picker-disabled-probe', DisabledProbe);

it('browses disabled samples from the preview button without selecting a voice', async () => {
  const catalog = ['Echo', 'Nova'].map(id => ({ id, label: id, disabled: true, previewUrl: SILENT_AUDIO_DATA_URL }));
  const el = await fixture<LyraVoicePicker>(html`<lr-voice-picker .catalog=${catalog}></lr-voice-picker>`);
  const requests: string[] = [];
  el.addEventListener('lr-preview-request', event => {
    event.preventDefault();
    requests.push(event.detail.voiceId);
  });
  await focusByKeyboard(trigger(el));
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(previewButton(el).disabled).to.equal(false);
  await sendKeys({ press: 'Tab' });
  expect(el.shadowRoot!.activeElement === previewButton(el)).to.equal(true);
  for (const [key, name] of [['', 'Echo'], ['ArrowDown', 'Nova'], ['ArrowUp', 'Echo']] as const) {
    if (key) await sendKeys({ press: key });
    await el.updateComplete;
    expect(previewButton(el).getAttribute('aria-label')).to.equal(`Preview ${name}`);
    await sendKeys({ press: 'Enter' });
  }
  expect(requests).to.deep.equal(['Echo', 'Nova', 'Echo']);
  expect(el.value).to.equal('');
  expect(trigger(el).getAttribute('aria-activedescendant')).to.equal(null);
  el.open = false;
  await el.updateComplete;
  expect(previewButton(el).disabled).to.equal(true);
});
