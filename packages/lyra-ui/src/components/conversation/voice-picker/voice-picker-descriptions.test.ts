import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-voice-picker.js';
import type { LyraVoicePicker } from '../../lr-voice-picker.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { CATALOG, trigger, input, rows, previewButton, listbox, DisabledProbe } from '../../../../test/voice-picker-fixtures.js';
import { OBJECT_CATALOG, PREVIEW_CATALOG, stubMediaPlay } from '../../../../test/voice-picker-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

// Fixtures below hand over hostile catalog rows on purpose; the one-time truncation diagnostic is expected.
expectDevWarning(collectionTruncationWarningKey('lr-voice-picker', 'catalog'));

function relativeLuminance(color: string): number {
  const channels = color.match(/[\d.]+/gu)?.slice(0, 3).map(Number);
  if (!channels || channels.length !== 3) throw new Error(`Unparseable computed color: ${color}`);
  const [red, green, blue] = channels.map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return red! * 0.2126 + green! * 0.7152 + blue! * 0.0722;
}

function contrastRatio(foreground: string, background: string): number {
  const [lighter, darker] = [relativeLuminance(foreground), relativeLuminance(background)]
    .sort((left, right) => right - left);
  return (lighter! + 0.05) / (darker! + 0.05);
}

it('formStateRestoreCallback sets the value directly for autofill/bfcache restoration, ignoring non-string state', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  el.formStateRestoreCallback('alloy', 'restore');
  expect(el.value).to.equal('alloy');
  el.formStateRestoreCallback(null);
  expect(el.value).to.equal('');
});

it('temporarily disables via an ancestor fieldset without mutating the disabled property, and closes an open dropdown', async () => {
  const form = (await fixture(html`
    <form>
      <fieldset>
        <lr-voice-picker name="voice" value="alloy" .catalog=${CATALOG}></lr-voice-picker>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-voice-picker') as LyraVoicePicker;
  const fieldset = form.querySelector('fieldset') as HTMLFieldSetElement;
  await el.updateComplete;
  el.open = true;
  await el.updateComplete;
  expect(el.open).to.be.true;

  fieldset.disabled = true;
  await el.updateComplete;
  expect(el.disabled, 'fieldset state must not mutate the public property').to.be.false;
  expect(el.effectiveDisabled).to.be.true;
  expect(el.open, 'formDisabledCallback closes an open dropdown').to.be.false;
  expect(trigger(el).disabled).to.be.true;

  fieldset.disabled = false;
  await el.updateComplete;
  expect(el.effectiveDisabled).to.be.false;
});

it('checkValidity/reportValidity delegate to the internal ElementInternals', async () => {
  const form = (await fixture(html`
    <form>
      <lr-voice-picker name="voice" required .catalog=${CATALOG}></lr-voice-picker>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-voice-picker') as LyraVoicePicker;
  expect(el.reportValidity()).to.be.false;
  el.value = 'alloy';
  expect(el.reportValidity()).to.be.true;
  // Firefox anchors its native validation bubble to the reported control and keeps that panel
  // painted after the fixture is gone until focus moves. It sits exactly where a later test's
  // open listbox renders and swallows the synthesized pointer, so close it with this test.
  el.blur();
});

// -- Free-text Enter commit (commitFreeText) --------------------------------

it('commits a highlighted suggestion with Enter in free-text mode, emitting lr-change with inCatalog true', async () => {
  const el = (await fixture(
    html`<lr-voice-picker allow-custom .catalog=${CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  const inp = input(el);
  inp.focus();
  await el.updateComplete;
  inp.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  const changePromise = oneEvent(el, 'lr-change');
  inp.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
  );
  const ev = await changePromise;
  expect(ev.detail).to.deep.equal({ value: 'alloy', inCatalog: true });
});

it('commits raw typed text not in the catalog when allow-custom is set, with inCatalog false', async () => {
  const el = (await fixture(
    html`<lr-voice-picker allow-custom .catalog=${CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  const inp = input(el);
  inp.focus();
  inp.value = 'my-custom-voice';
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  const changePromise = oneEvent(el, 'lr-change');
  inp.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
  );
  const ev = await changePromise;
  expect(ev.detail).to.deep.equal({
    value: 'my-custom-voice',
    inCatalog: false,
  });
});

// -- previewCandidateId / labelFor edge cases --------------------------------

it("previewCandidateId (and the trigger's aria-activedescendant) tracks the highlighted row while navigating open", async () => {
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${CATALOG} value="alloy"></lr-voice-picker>`
  )) as LyraVoicePicker;
  const btn = trigger(el);
  btn.click();
  await el.updateComplete;
  expect(btn.getAttribute('aria-activedescendant')).to.not.equal('');
  expect(previewButton(el).getAttribute('aria-label')).to.equal('Preview alloy');

  btn.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(previewButton(el).getAttribute('aria-label')).to.equal('Preview verse');
});

it('retires playback before active-option navigation changes the visible preview candidate', async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${PREVIEW_CATALOG} value="aria"></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const started = oneEvent(el, 'lr-preview-change');
    previewButton(el).click();
    await started;

    el.open = true;
    await el.updateComplete;
    const btn = trigger(el);
    const move = () =>
      btn.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          bubbles: true,
          cancelable: true,
        }),
      );
    const changes: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));

    expect(changes).to.deep.equal([]);
    expect(previewButton(el).getAttribute('aria-label')).to.equal('Stop preview');
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(true);

    move();
    await el.updateComplete;
    expect(changes).to.deep.equal([null]);
    expect(previewButton(el).getAttribute('aria-label')).to.equal('Preview Sage');
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
  } finally {
    restore();
  }
});

it('uses the committed voice as the preview candidate when keyboard navigation has no matching row', async () => {
  const el = (await fixture(
    html`<lr-voice-picker allow-custom .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`
  )) as LyraVoicePicker;
  const inp = input(el);
  inp.focus();
  inp.value = 'no matching voice';
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(rows(el).length).to.equal(0);

  const navigation = new KeyboardEvent('keydown', {
    key: 'ArrowUp',
    bubbles: true,
    cancelable: true,
  });
  inp.dispatchEvent(navigation);
  await el.updateComplete;
  expect(navigation.defaultPrevented).to.be.true;
  expect(previewButton(el).getAttribute('aria-label')).to.equal('Preview Aria');

  const requested = oneEvent(el, 'lr-preview-request');
  previewButton(el).click();
  expect((await requested).detail.voiceId).to.equal('aria');
});

it('labelFor falls back to the raw id when there is no catalog to look up a label from', async () => {
  const el = (await fixture(html`<lr-voice-picker value="raw-id"></lr-voice-picker>`)) as LyraVoicePicker;
  expect(input(el).value).to.equal('raw-id');
});

// -- Preview guards and edge cases -------------------------------------------

it('a previewUrl with a disallowed scheme is silently dropped by safeMediaSrc -- no internal playback', async () => {
  const catalog = [{ id: 'x', label: 'X', previewUrl: 'javascript:alert(1)' }];
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${catalog} value="x"></lr-voice-picker>`
  )) as LyraVoicePicker;
  const reqPromise = oneEvent(el, 'lr-preview-request');
  let changed = false;
  el.addEventListener('lr-preview-change', () => (changed = true));
  previewButton(el).click();
  await reqPromise;
  await el.updateComplete;
  expect(changed).to.be.false;
  expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
});

it('stopping an active internal preview via the standalone button releases the <audio> element', async () => {
  // Real playback against a fake domain can fail (and auto-release the resource) before a second
  // click gets a chance to. Resolve play() deterministically so the published active state and its
  // explicit terminal stop can both be observed.
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`
    )) as LyraVoicePicker;
    const startPromise = oneEvent(el, 'lr-preview-change');
    previewButton(el).click();
    await startPromise;
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(true);

    const stopPromise = oneEvent(el, 'lr-preview-change');
    previewButton(el).click(); // audioEl is still set after fulfilled playback -- cleanup branch
    const stopEv = await stopPromise;
    expect(stopEv.detail).to.deep.equal({ voiceId: null });
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
  } finally {
    restore();
  }
});

it('a pending play rejection after the same candidate was canceled stays silent', async () => {
  let rejectPlay!: (e: unknown) => void;
  const pending = new Promise<void>((_resolve, reject) => {
    rejectPlay = reject;
  });
  const restore = stubMediaPlay(() => pending);
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`
    )) as LyraVoicePicker;
    const changes: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));
    previewButton(el).click();
    await Promise.resolve();

    previewButton(el).click(); // cancel the same still-pending target synchronously

    // The stale promise now rejects after its resource was released. Neither the pending attempt
    // nor its cancellation was ever public playing state, so neither may publish a change.
    rejectPlay(new Error('network unreachable'));
    await new Promise((r) => setTimeout(r, 0));
    expect(changes).to.deep.equal([]);
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
  } finally {
    restore();
  }
});

it('ignores a stale play fulfillment after the pending candidate was superseded', async () => {
  let resolvePlay!: () => void;
  const restore = stubMediaPlay(
    () =>
      new Promise<void>((resolve) => {
        resolvePlay = resolve;
      }),
  );
  try {
    const el = (await fixture(
      html`<lr-voice-picker .catalog=${OBJECT_CATALOG} value="aria"></lr-voice-picker>`,
    )) as LyraVoicePicker;
    const changes: Array<string | null> = [];
    el.addEventListener('lr-preview-change', (event) => changes.push(event.detail.voiceId));
    previewButton(el).click();
    await Promise.resolve();

    el.value = 'sage';
    await el.updateComplete;
    resolvePlay();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(changes).to.deep.equal([]);
    expect(el.value).to.equal('sage');
    expect(previewButton(el).hasAttribute('data-playing')).to.equal(false);
    expect((el as unknown as { audioEl?: HTMLAudioElement }).audioEl === undefined).to.be.true;
  } finally {
    restore();
  }
});

it("clicking the same row's preview icon again stops it (per-row toggle)", async () => {
  const restore = stubMediaPlay(() => Promise.resolve());
  try {
    const el = (await fixture(html`<lr-voice-picker .catalog=${OBJECT_CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
    el.open = true;
    await el.updateComplete;
    const icon = rows(el)[0]!.querySelector('[part="option-preview"]') as HTMLElement;

    const startPromise = oneEvent(el, 'lr-preview-change');
    icon.click();
    await startPromise;

    const stopPromise = oneEvent(el, 'lr-preview-change');
    icon.click();
    const stopEv = await stopPromise;
    expect(stopEv.detail).to.deep.equal({ voiceId: null });
  } finally {
    restore();
  }
});

it('the standalone preview button handler no-ops when there is no candidate (defensive -- the button is otherwise always disabled in that case)', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  let requested = false;
  el.addEventListener('lr-preview-request', () => (requested = true));
  (el as unknown as { onPreviewButtonClick: () => void }).onPreviewButtonClick();
  expect(requested).to.be.false;
});

// -- Shared listbox click guards ---------------------------------------------

it('direct open writes cannot reopen an effectively disabled picker', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  el.open = true;
  await el.updateComplete;
  const firstRow = rows(el)[0]!;
  let changed = false;
  el.addEventListener('lr-change', () => (changed = true));

  el.disabled = true;
  el.open = true;
  expect(el.open).to.be.false;
  firstRow.click();
  await el.updateComplete;
  expect(changed).to.be.false;
  expect(el.value).to.equal('');
  expect(el.hasAttribute('open')).to.be.false;
});

it('rejects a same-task direct open write after a fieldset becomes disabled', async () => {
  const fieldset = (await fixture(html`
    <fieldset>
      <lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>
    </fieldset>
  `)) as HTMLFieldSetElement;
  const el = fieldset.querySelector('lr-voice-picker') as LyraVoicePicker;

  fieldset.disabled = true;
  el.open = true;

  expect(el.open).to.be.false;
  await el.updateComplete;
  expect(el.effectiveDisabled).to.be.true;
  expect(el.hasAttribute('open')).to.be.false;
});

it('the listbox click handler ignores clicks outside an option row (e.g. the empty-state message)', async () => {
  const el = (await fixture(
    html`<lr-voice-picker allow-custom .catalog=${CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  const inp = input(el);
  inp.focus();
  inp.value = 'zzz-no-match';
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  const empty = el.shadowRoot!.querySelector('[part="empty"]') as HTMLElement;
  let changed = false;
  el.addEventListener('lr-change', () => (changed = true));
  empty.click();
  await el.updateComplete;
  expect(changed).to.be.false;
});

it('clicking a listbox row in free-text mode selects via the filtered-entries branch', async () => {
  const el = (await fixture(
    html`<lr-voice-picker allow-custom .catalog=${CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  const inp = input(el);
  inp.focus();
  await el.updateComplete;
  const changePromise = oneEvent(el, 'lr-change');
  (rows(el)[1] as HTMLElement).click();
  const ev = await changePromise;
  expect(ev.detail).to.deep.equal({ value: 'verse', inCatalog: true });
});

// -- provider badge -----------------------------------------------------

it('renders the provider badge in closed-dropdown mode', async () => {
  const el = (await fixture(
    html`<lr-voice-picker provider="elevenlabs" .catalog=${CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  expect(el.shadowRoot!.querySelector('[part="provider-badge"]')!.textContent).to.equal('elevenlabs');
});

it('renders the provider badge in free-text mode', async () => {
  const el = (await fixture(
    html`<lr-voice-picker provider="elevenlabs" allow-custom></lr-voice-picker>`
  )) as LyraVoicePicker;
  expect(el.shadowRoot!.querySelector('[part="provider-badge"]')!.textContent).to.equal('elevenlabs');
});

// -- aria-describedby / aria-required / aria-invalid / autocomplete ---------

it('wires aria-describedby on the closed trigger to the rendered hint/error ids', async () => {
  const el = (await fixture(
    html`<lr-voice-picker hint="Pick a voice" error-text="Required" .catalog=${CATALOG}></lr-voice-picker>`
  )) as LyraVoicePicker;
  const describedBy = trigger(el).getAttribute('aria-describedby') ?? '';
  expect(describedBy).to.contain('error');
  expect(describedBy).to.contain('hint');
});

it('wires aria-describedby on the free-text combobox input to the rendered hint/error ids', async () => {
  const el = (await fixture(
    html`<lr-voice-picker allow-custom hint="Pick a voice" error-text="Required"></lr-voice-picker>`
  )) as LyraVoicePicker;
  const describedBy = input(el).getAttribute('aria-describedby') ?? '';
  expect(describedBy).to.contain('error');
  expect(describedBy).to.contain('hint');
});

it('resolves a host-authored aria-describedby onto the closed trigger (regression)', async () => {
  const wrapper = (await fixture(html`
    <div>
      <span id="external-voice-note">External guidance</span>
      <lr-voice-picker aria-describedby="external-voice-note" hint="Pick a voice" .catalog=${CATALOG}></lr-voice-picker>
    </div>
  `)) as HTMLDivElement;
  const el = wrapper.querySelector('lr-voice-picker') as LyraVoicePicker;
  await el.updateComplete;
  const external = wrapper.querySelector('#external-voice-note')!;
  const control = trigger(el) as HTMLButtonElement & { ariaDescribedByElements?: Element[] };
  if (Reflect.has(control, 'ariaDescribedByElements')) {
    const ids = (control.ariaDescribedByElements ?? []).map((element) => element.id);
    expect(ids).to.include('external-voice-note');
    expect(ids).to.include('voice-picker-hint');
    expect(control.ariaDescribedByElements?.includes(external)).to.equal(true);
  } else {
    expect(control.getAttribute('aria-describedby') ?? '').to.contain('voice-picker-hint');
  }
  expect(control.getAttribute('aria-describedby') ?? '').to.not.contain('external-voice-note');
  expect(el.shadowRoot!.querySelector('#voice-picker-hint') !== null).to.equal(true);
});

it('resolves a host-authored aria-describedby onto the free-text combobox input (regression)', async () => {
  const wrapper = (await fixture(html`
    <div>
      <span id="external-voice-note-2">External guidance</span>
      <lr-voice-picker allow-custom aria-describedby="external-voice-note-2" error-text="Required"></lr-voice-picker>
    </div>
  `)) as HTMLDivElement;
  const el = wrapper.querySelector('lr-voice-picker') as LyraVoicePicker;
  await el.updateComplete;
  const external = wrapper.querySelector('#external-voice-note-2')!;
  const control = input(el) as HTMLInputElement & { ariaDescribedByElements?: Element[] };
  if (Reflect.has(control, 'ariaDescribedByElements')) {
    const ids = (control.ariaDescribedByElements ?? []).map((element) => element.id);
    expect(ids).to.include('external-voice-note-2');
    expect(ids).to.include('voice-picker-error');
    expect(control.ariaDescribedByElements?.includes(external)).to.equal(true);
  } else {
    expect(control.getAttribute('aria-describedby') ?? '').to.contain('voice-picker-error');
  }
  expect(control.getAttribute('aria-describedby') ?? '').to.not.contain('external-voice-note-2');
  expect(el.shadowRoot!.querySelector('#voice-picker-error') !== null).to.equal(true);
});

it('preserves hint, error, and host aria-describedby or ariaDescribedByElements without leaking light-DOM idrefs', async () => {
  type DescribedElement = HTMLElement & { ariaDescribedByElements?: readonly Element[] | null };
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <span id="ext-voice-desc">External voice guidance</span>
      <lr-voice-picker
        hint="H"
        error-text="E"
        aria-describedby="ext-voice-desc"
        .catalog=${CATALOG}
      ></lr-voice-picker>
    </div>
  `);
  const el = wrapper.querySelector<LyraVoicePicker>('lr-voice-picker')! as LyraVoicePicker & DescribedElement;
  await el.updateComplete;
  const ext = wrapper.querySelector<HTMLElement>('#ext-voice-desc')!;
  const control = trigger(el) as HTMLButtonElement & DescribedElement;
  const reflects = Reflect.has(control, 'ariaDescribedByElements');
  const describedIds = () =>
    reflects
      ? Array.from(control.ariaDescribedByElements ?? []).map((node) => node.id)
      : (control.getAttribute('aria-describedby')?.match(/\S+/g) ?? []);

  expect(control.getAttribute('aria-describedby') ?? '').to.not.contain('ext-voice-desc');
  if (reflects) {
    expect(describedIds()).to.deep.equal(['ext-voice-desc', 'voice-picker-error', 'voice-picker-hint']);
  } else {
    expect(describedIds()).to.deep.equal(['voice-picker-error', 'voice-picker-hint']);
  }

  el.removeAttribute('aria-describedby');
  await el.updateComplete;
  await waitUntil(() => describedIds().length === 2, 'clearing host aria-describedby retains hint and error');
  expect(describedIds()).to.deep.equal(['voice-picker-error', 'voice-picker-hint']);

  if (reflects && Reflect.has(el, 'ariaDescribedByElements')) {
    el.ariaDescribedByElements = [ext];
    await el.updateComplete;
    await waitUntil(
      () => describedIds()[0] === 'ext-voice-desc',
      'host ariaDescribedByElements resolves onto the shadow control',
    );
    expect(describedIds()).to.deep.equal(['ext-voice-desc', 'voice-picker-error', 'voice-picker-hint']);
    expect(control.getAttribute('aria-describedby') ?? '').to.not.contain('ext-voice-desc');
  }
});

it('marks the closed trigger aria-invalid once a required, empty picker is touched (blurred)', async () => {
  const el = (await fixture(html`<lr-voice-picker required .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  expect(trigger(el).getAttribute('aria-invalid')).to.equal('false');
  trigger(el).click();
  await el.updateComplete;
  trigger(el).dispatchEvent(new FocusEvent('blur', { bubbles: true }));
  await el.updateComplete;
  expect(trigger(el).getAttribute('aria-invalid')).to.equal('true');
  expect(el.hasAttribute('data-invalid')).to.be.true;
});

it("reflects required/touched-invalid state onto the free-text input's aria-required/aria-invalid", async () => {
  const el = (await fixture(html`<lr-voice-picker allow-custom required></lr-voice-picker>`)) as LyraVoicePicker;
  const inp = input(el);
  expect(inp.getAttribute('aria-required')).to.equal('true');
  expect(inp.getAttribute('aria-invalid')).to.equal('false');
  inp.focus();
  await el.updateComplete;
  inp.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
  await el.updateComplete;
  expect(inp.getAttribute('aria-invalid')).to.equal('true');
});

it('omits the autocomplete attribute entirely when autocomplete is cleared', async () => {
  const el = (await fixture(html`<lr-voice-picker allow-custom autocomplete=""></lr-voice-picker>`)) as LyraVoicePicker;
  expect(input(el).hasAttribute('autocomplete')).to.be.false;
});

it('clamps the actual opened floating listbox through the shared popover viewport token in both modes', async () => {
  const longCatalog = [`voice-${'unbroken-identifier-'.repeat(20)}`];
  for (const allowCustom of [false, true]) {
    const el = (await fixture(html`
      <lr-voice-picker data-lr-theme-scope
        ?allow-custom=${allowCustom}
        .catalog=${longCatalog}
        style="--lr-popover-viewport-clamp: 200px; --lr-transition-fast: 0s"
      ></lr-voice-picker>
    `)) as LyraVoicePicker;
    const owner = allowCustom ? input(el) : trigger(el);
    owner.focus();
    el.open = true;
    await el.updateComplete;
    const box = listbox(el);
    await waitUntil(
      () => box.style.getPropertyValue('--lr-positioner-available-inline-size') !== '',
      'opened listbox did not receive live positioner geometry',
    );
    expect(box.getBoundingClientRect().width).to.be.at.most(200.5);
  }
});

it("colors the combobox-input's placeholder text instead of leaving the UA default", async () => {
  const el = (await fixture(
    html`<lr-voice-picker allow-custom placeholder="Choose a voice"></lr-voice-picker>`,
  )) as LyraVoicePicker;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
  const probe = document.createElement('span');
  probe.style.color = 'var(--lr-color-text-quiet)';
  el.shadowRoot!.append(probe);
  const expectedColor = getComputedStyle(probe).color;
  probe.remove();

  expect(getComputedStyle(input, '::placeholder').color).to.equal(expectedColor);
});

// -- Hover feedback (mouse users get the same 'this is clickable' cue keyboard focus gives) ------

it('keeps active option metadata above the AA contrast floor in both themes and modes', async () => {
  for (const theme of ['light', 'dark']) {
    for (const allowCustom of [false, true]) {
      const el = (await fixture(html`
        <lr-voice-picker
          data-lr-theme=${theme}
          ?allow-custom=${allowCustom}
          .catalog=${OBJECT_CATALOG}
          style="--lr-transition-fast: 0s; --lr-transition-interactive: none"
        ></lr-voice-picker>
      `)) as LyraVoicePicker;
      const owner = allowCustom ? input(el) : trigger(el);
      owner.focus();
      el.open = true;
      await el.updateComplete;
      owner.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
      await el.updateComplete;
      const active = el.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-active]');
      const metadata = active?.querySelector<HTMLElement>('[part="option-meta"]');
      expect(metadata).to.not.equal(null);
      expect(
        contrastRatio(getComputedStyle(metadata!).color, getComputedStyle(active!).backgroundColor),
        `${theme} ${allowCustom ? 'free' : 'closed'} active metadata contrast`,
      ).to.be.at.least(4.5);
    }
  }
});

it('inherits live host typography into the standalone preview action and its 1em glyph', async () => {
  const el = (await fixture(html`
    <lr-voice-picker
      value="aria"
      style="font: 20px/1 monospace"
      .catalog=${OBJECT_CATALOG}
    ></lr-voice-picker>
  `)) as LyraVoicePicker;
  const preview = previewButton(el);
  const glyph = preview.querySelector<SVGElement>('svg')!;

  expect(getComputedStyle(preview).fontSize).to.equal('20px');
  expect(getComputedStyle(preview).fontFamily).to.equal(getComputedStyle(el).fontFamily);
  expect(getComputedStyle(glyph).width).to.equal('20px');
  expect(getComputedStyle(glyph).height).to.equal('20px');
});

it('renders hover treatment on the trigger and standalone preview button', async () => {
  const el = await fixture<LyraVoicePicker>(html`
    <lr-voice-picker
      value="aria"
      style="--lr-voice-picker-trigger-hover-border-color: rgb(1, 2, 3); --lr-voice-picker-preview-hover-bg: rgb(4, 5, 6); --lr-voice-picker-preview-hover-color: rgb(7, 8, 9)"
      .catalog=${OBJECT_CATALOG}
    ></lr-voice-picker>
  `);
  const targets = [
    { element: trigger(el), property: 'borderTopColor', expected: 'rgb(1, 2, 3)' },
    { element: previewButton(el), property: 'backgroundColor', expected: 'rgb(4, 5, 6)' },
    { element: previewButton(el), property: 'color', expected: 'rgb(7, 8, 9)' },
  ] as const;

  for (const { element, property, expected } of targets) {
    try {
      await hoverUntilMatched(element, `${element.getAttribute('part')} never registered :hover`);
      await waitUntil(
        () => getComputedStyle(element)[property] === expected,
        `${element.getAttribute('part')} never painted its hover treatment`,
      );
    } finally {
      await resetMouse();
    }
  }
});

it('uses the same preview hover tokens on the visible row action', async () => {
  const el = (await fixture(html`
    <lr-voice-picker data-lr-theme-scope
      value="aria"
      style="--lr-transition-fast: 0s; --lr-voice-picker-preview-hover-bg: rgb(4, 5, 6); --lr-voice-picker-preview-hover-color: rgb(7, 8, 9)"
      .catalog=${OBJECT_CATALOG}
    ></lr-voice-picker>
  `)) as LyraVoicePicker;
  el.open = true;
  await el.updateComplete;
  const rowPreview = rows(el)[0]!.querySelector<HTMLElement>('[part="option-preview"]')!;
  try {
    await hoverUntilMatched(rowPreview, 'row preview never registered :hover');
    await waitUntil(
      () =>
        getComputedStyle(rowPreview).backgroundColor === 'rgb(4, 5, 6)' &&
        getComputedStyle(rowPreview).color === 'rgb(7, 8, 9)',
      'row preview never painted its configured hover tokens',
    );
  } finally {
    await resetMouse();
  }
});

// -- overflow-x pinned alongside the listbox's overflow-y (phantom-scrollbar guard) ---------------

it("pins overflow-x alongside overflow-y on the listbox so the horizontal axis never computes to an implicit 'auto'", async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  trigger(el).click();
  await el.updateComplete;
  expect(getComputedStyle(listbox(el)).overflowX).to.not.equal('visible');
});

it('focus() and blur() reach the trigger in closed-dropdown mode', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  el.focus();
  expect(el.shadowRoot!.activeElement === trigger(el)).to.equal(true);
  el.blur();
  expect(el.shadowRoot!.activeElement !== trigger(el)).to.equal(true);
});

it('focus() and blur() reach the text input in free-text mode', async () => {
  const el = (await fixture(
    html`<lr-voice-picker .catalog=${CATALOG} allow-custom></lr-voice-picker>`
  )) as LyraVoicePicker;
  el.focus();
  expect(el.shadowRoot!.activeElement === input(el)).to.equal(true);
  el.blur();
  expect(el.shadowRoot!.activeElement !== input(el)).to.equal(true);
});

it('a pointerdown outside the host closes an open listbox, while one inside it does not', async () => {
  const el = (await fixture(html`<lr-voice-picker .catalog=${CATALOG}></lr-voice-picker>`)) as LyraVoicePicker;
  trigger(el).click();
  await el.updateComplete;
  expect(el.open).to.be.true;

  trigger(el).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.open, 'a pointerdown on the host stays open').to.be.true;

  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.open).to.be.false;
});

customElements.define('test-voice-picker-disabled-probe', DisabledProbe);
