import { contrastRatio, toRgba } from '../../../../test/color-contrast.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-file-input.js';
import { DEFAULT_MAX_FILE_SIZE_BYTES, LyraFileInput } from '../../lr-file-input.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { suppressNativeFileChooser, makeFile, makeSizedFile, dropWith, dragEnterWith } from '../../../../test/file-input-fixtures.js';

before(() => window.addEventListener("click", suppressNativeFileChooser, true));

after(() => window.removeEventListener("click", suppressNativeFileChooser, true));

/** Overrides `.size` on a real (empty-content) `File` rather than allocating `sizeBytes` of real
 *  data -- lets a test exercise a huge size (e.g. past `DEFAULT_MAX_FILE_SIZE_BYTES`) without
 *  actually allocating tens of megabytes per test run. */
function makeFakeSizedFile(
  name: string,
  type: string,
  sizeBytes: number
): File {
  const file = new File([], name, { type });
  Object.defineProperty(file, "size", { value: sizeBytes });
  return file;
}

expectLocaleFallback('ar-EG', ['fileInputAccepted', 'fileInputDefaultLabel', 'fileInputRejected', 'fileInputRejectedType', 'removeWithContext']);

it("renders the label text by default", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  expect(el.shadowRoot!.textContent).to.contain(
    "Drop files here or click to browse"
  );
});

it('uses the localized dropzone instruction when the form label is omitted or empty', async () => {
  const omitted = (await fixture(html`<lr-file-input></lr-file-input>`)) as LyraFileInput;
  expect(omitted.label).to.equal('');
  expect(omitted.shadowRoot!.querySelector('[part="dropzone-text"]')!.textContent).to.contain(
    'Drop files here or click to browse',
  );

  const localized = (await fixture(
    html`<lr-file-input .strings=${{ fileInputDefaultLabel: 'Déposer les fichiers' }}></lr-file-input>`,
  )) as LyraFileInput;
  expect(localized.shadowRoot!.querySelector('[part="dropzone-text"]')!.textContent).to.contain(
    'Déposer les fichiers',
  );

  const explicit = (await fixture(html`<lr-file-input label=""></lr-file-input>`)) as LyraFileInput;
  await explicit.updateComplete;
  expect(explicit.label).to.equal('');
  expect(explicit.shadowRoot!.querySelector<HTMLElement>('[part~="form-control-label"]')!.hidden).to.equal(true);
  expect(explicit.shadowRoot!.querySelector('[part="dropzone-text"]')!.textContent).to.contain(
    'Drop files here or click to browse',
  );
  expect(explicit.shadowRoot!.querySelector('[part~="file-input"]')!.getAttribute('aria-label')).to.equal(
    'Drop files here or click to browse',
  );

  const named = (await fixture(
    html`<lr-file-input label="" aria-label="Choose reference files"></lr-file-input>`,
  )) as LyraFileInput;
  expect(named.shadowRoot!.querySelector('[part~="file-input"]')!.getAttribute('aria-label')).to.equal(
    'Choose reference files',
  );

  const accessible = (await fixture(
    html`<lr-file-input label="" aria-label="Pick reference files"></lr-file-input>`,
  )) as LyraFileInput;
  expect(accessible.shadowRoot!.querySelector('[part~="file-input"]')!.getAttribute('aria-label')).to.equal(
    'Pick reference files',
  );
});

it('restores empty strings and the default instruction when label and hint attributes are removed', async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input label="Upload" hint="Choose a file"></lr-file-input>`);
  expect([el.label, el.hint]).to.deep.equal(['Upload', 'Choose a file']);
  el.removeAttribute('label');
  el.removeAttribute('hint');
  await el.updateComplete;
  expect([el.label, el.hint]).to.deep.equal(['', '']);
  const input = el.shadowRoot!.querySelector('[part~="file-input"]')!;
  expect(input.getAttribute('aria-label')).to.equal('Drop files here or click to browse');
  expect(input.hasAttribute('aria-labelledby')).to.equal(false);
  expect(input.hasAttribute('aria-describedby')).to.equal(false);
});

it('treats whitespace-only labels as absent through dynamic changes without changing their readback', async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input .label=${' \t\n '} .strings=${{
    fileInputDefaultLabel: 'Déposer les fichiers',
  }}></lr-file-input>`);
  const label = el.shadowRoot!.querySelector<HTMLElement>('[part~="form-control-label"]')!;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]')!;
  expect(el.label).to.equal(' \t\n ');
  expect(label.hidden).to.equal(true);
  expect(base.getAttribute('aria-label')).to.equal('Déposer les fichiers');
  expect(base.hasAttribute('aria-labelledby')).to.equal(false);
  el.label = 'Reference files';
  await el.updateComplete;
  expect(label.hidden).to.equal(false);
  expect(base.getAttribute('aria-labelledby')).to.equal('file-input-label');
  expect(el.shadowRoot!.querySelector('[part="dropzone-text"]')!.textContent).to.contain('Déposer les fichiers');
  el.label = '   ';
  await el.updateComplete;
  expect(label.hidden).to.equal(true);
  expect(base.getAttribute('aria-label')).to.equal('Déposer les fichiers');
  await expect(el).to.be.accessible();
});

it("emits lr-files with all files accepted when no mime restrictions are set", async () => {
  const el = (await fixture(
    html`<lr-file-input multiple></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const first = makeFile('a.csv', 'text/csv');
  const second = makeFile('b.csv', 'text/csv');
  setTimeout(() =>
    dropWith(base, [first, second])
  );
  const ev = await oneEvent(el, "lr-files");
  expect(ev.detail.files.length).to.equal(2);
  expect(ev.detail.files[0] === first).to.equal(true);
  expect(ev.detail.rejected.length).to.equal(0);
  expect(Object.isFrozen(ev.detail)).to.equal(true);
  expect(Object.isFrozen(ev.detail.files)).to.equal(true);
  expect(Object.isFrozen(ev.detail.rejected)).to.equal(true);
});

it("rejects files not in allowedMimeTypes", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  el.allowedMimeTypes = ["text/csv"];
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  setTimeout(() => dropWith(base, [makeFile("a.png", "image/png")]));
  const ev = await oneEvent(el, "lr-files");
  expect(ev.detail.files.length).to.equal(0);
  expect(ev.detail.rejected.length).to.equal(1);
});

it("rejects files in forbiddenMimeTypes even when they would otherwise be allowed", async () => {
  const el = (await fixture(
    html`<lr-file-input multiple></lr-file-input>`
  )) as LyraFileInput;
  el.forbiddenMimeTypes = ["image/png"];
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  setTimeout(() =>
    dropWith(base, [
      makeFile("a.csv", "text/csv"),
      makeFile("b.png", "image/png"),
    ])
  );
  const ev = await oneEvent(el, "lr-files");
  expect(ev.detail.files.length).to.equal(1);
  expect(ev.detail.files[0].name).to.equal("a.csv");
  expect(ev.detail.rejected.length).to.equal(1);
  expect(ev.detail.rejected[0].file.name).to.equal("b.png");
});

it("forbiddenMimeTypes takes precedence over allowedMimeTypes for the same type", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  el.allowedMimeTypes = ["text/csv"];
  el.forbiddenMimeTypes = ["text/csv"];
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  setTimeout(() => dropWith(base, [makeFile("a.csv", "text/csv")]));
  const ev = await oneEvent(el, "lr-files");
  expect(ev.detail.files.length).to.equal(0);
  expect(ev.detail.rejected.length).to.equal(1);
});

it("owns bounded immutable MIME policy snapshots and skips malformed or hostile entries", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const allowed = ["text/csv"];
  el.allowedMimeTypes = allowed;
  allowed[0] = "application/pdf";
  allowed.push("image/png");

  const mixed = ["image/png", "application/pdf"] as unknown[];
  Object.defineProperty(mixed, 0, {
    configurable: true,
    get(): never {
      throw new Error("hostile MIME entry");
    },
  });
  mixed.push(42);
  el.forbiddenMimeTypes = mixed as readonly string[];
  await el.updateComplete;

  expect(el.allowedMimeTypes).to.deep.equal(["text/csv"]);
  expect(el.forbiddenMimeTypes).to.deep.equal(["application/pdf"]);
  expect(Object.isFrozen(el.allowedMimeTypes)).to.equal(true);
  expect(Object.isFrozen(el.forbiddenMimeTypes)).to.equal(true);

  el.allowedMimeTypes = Array.from(
    { length: 10_005 },
    (_, index) => `application/x-${index}`
  );
  expect(el.allowedMimeTypes.length).to.equal(10_000);

  const hostile = new Proxy([], {
    get(): never {
      throw new Error("hostile MIME collection");
    },
  });
  el.allowedMimeTypes = hostile as readonly string[];
  expect(el.allowedMimeTypes).to.deep.equal([]);
});

it("treats non-array MIME and validator policies as empty, and forwards the native host aria-label", async () => {
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input></lr-file-input>`
  );

  el.allowedMimeTypes = "text/csv" as unknown as readonly string[];
  el.forbiddenMimeTypes = [];
  el.validators = null as unknown as LyraFileInput["validators"];
  el.setAttribute("aria-label", "Private upload");
  await el.updateComplete;

  expect(el.allowedMimeTypes).to.deep.equal([]);
  expect(el.forbiddenMimeTypes).to.deep.equal([]);
  expect(el.checkValidity()).to.be.true;
  expect(
    el.shadowRoot!.querySelector('[part~="file-input"]')!.getAttribute("aria-label")
  ).to.equal("Private upload");
});

for (const [first, last] of [['multiple', 'directory'], ['directory', 'multiple']] as const) {
  it(`keeps both files until the update that turns off ${last} after ${first}`, async () => {
    const el = await fixture<LyraFileInput>(html`<lr-file-input multiple directory></lr-file-input>`);
    el.files = [makeFile('a.csv', 'text/csv'), makeFile('b.csv', 'text/csv')];
    await el.updateComplete;
    const changes: string[] = [];
    for (const type of ['input', 'change', 'lr-change']) el.addEventListener(type, () => changes.push(type));
    el[first] = false;
    await el.updateComplete;
    expect(el.files.length).to.equal(2);
    el[last] = false;
    expect(el.files.length).to.equal(2);
    await el.updateComplete;
    expect(el.files.map(file => file.name)).to.deep.equal(['a.csv']);
    expect(changes).to.deep.equal([]);
  });
}

it("rejects a multi-file drop when multiple is false", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  setTimeout(() =>
    dropWith(base, [
      makeFile("a.csv", "text/csv"),
      makeFile("b.csv", "text/csv"),
    ])
  );
  const ev = await oneEvent(el, "lr-files");
  expect(ev.detail.files.length).to.equal(0);
  expect(ev.detail.rejected.length).to.equal(2);
  expect(ev.detail.rejected[0].reason).to.equal("count");
  expect(ev.detail.rejected[1].reason).to.equal("count");
});

it("enforces accept on the drop path, not just the native picker", async () => {
  const el = (await fixture(
    html`<lr-file-input accept=".csv,.xlsx"></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  setTimeout(() => dropWith(base, [makeFile("a.png", "image/png")]));
  const ev = await oneEvent(el, "lr-files");
  expect(ev.detail.files.length).to.equal(0);
  expect(ev.detail.rejected.length).to.equal(1);
  expect(ev.detail.rejected[0].reason).to.equal("type");
});

it("does not throw on dragenter when accept has an extension pattern", async () => {
  const el = (await fixture(
    html`<lr-file-input accept=".csv,.xlsx"></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  expect(() =>
    dragEnterWith(base, [makeFile("a.png", "image/png")])
  ).to.not.throw();
});

it('previews an extension-only accept list as "accept", not "reject", on dragenter', async () => {
  const el = (await fixture(
    html`<lr-file-input accept=".csv,.xlsx"></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("accept");
});

it("matches an accept MIME wildcard on drop", async () => {
  const el = (await fixture(
    html`<lr-file-input accept="image/*"></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  setTimeout(() => dropWith(base, [makeFile("a.png", "image/png")]));
  const ev = await oneEvent(el, "lr-files");
  expect(ev.detail.files.length).to.equal(1);
  expect(ev.detail.rejected.length).to.equal(0);
});

it('rejects a file over maxFileSize with reason "size"', async () => {
  const el = (await fixture(
    html`<lr-file-input max-file-size="4"></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  setTimeout(() => dropWith(base, [makeSizedFile("a.csv", "text/csv", 10)]));
  const ev = await oneEvent(el, "lr-files");
  expect(ev.detail.files.length).to.equal(0);
  expect(ev.detail.rejected.length).to.equal(1);
  expect(ev.detail.rejected[0].reason).to.equal("size");
});

it('keeps maxFileSize="0" (explicit or default) meaning "no limit", not a cap', async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  expect(el.maxFileSize).to.equal(0);
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const hugeFile = makeFakeSizedFile(
    "huge.bin",
    "application/octet-stream",
    DEFAULT_MAX_FILE_SIZE_BYTES * 10
  );
  setTimeout(() => dropWith(base, [hugeFile]));
  const ev = await oneEvent(el, "lr-files");
  expect(ev.detail.files.length).to.equal(1);
  expect(ev.detail.rejected.length).to.equal(0);
});

it('does not silently disable maxFileSize when the attribute is invalid (NaN) -- falls back to a sane cap instead of "no limit"', async () => {
  const el = (await fixture(
    html`<lr-file-input max-file-size="not-a-number"></lr-file-input>`
  )) as LyraFileInput;
  // Confirms the reproduction premise: an invalid attribute really does land as `NaN`, the
  // exact value that made the old `this.maxFileSize > 0` gate silently false (bypassing the
  // whole size check, since `NaN > 0` is always false).
  expect(Number.isNaN(el.maxFileSize)).to.be.true;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const oversizedFile = makeFakeSizedFile(
    "big.bin",
    "application/octet-stream",
    DEFAULT_MAX_FILE_SIZE_BYTES + 1
  );
  setTimeout(() => dropWith(base, [oversizedFile]));
  const ev = await oneEvent(el, "lr-files");
  expect(ev.detail.files.length).to.equal(0);
  expect(ev.detail.rejected.length).to.equal(1);
  expect(ev.detail.rejected[0].reason).to.equal("size");
});

it("falls back to the same sane cap for a negative maxFileSize override", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  el.maxFileSize = -1;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const oversizedFile = makeFakeSizedFile(
    "big.bin",
    "application/octet-stream",
    DEFAULT_MAX_FILE_SIZE_BYTES + 1
  );
  setTimeout(() => dropWith(base, [oversizedFile]));
  const ev = await oneEvent(el, "lr-files");
  expect(ev.detail.rejected.length).to.equal(1);
  expect(ev.detail.rejected[0].reason).to.equal("size");
});

it("does not accept drops while disabled", async () => {
  const el = (await fixture(
    html`<lr-file-input disabled></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  let fired = false;
  el.addEventListener("lr-files", () => (fired = true));
  dropWith(base, [makeFile("a.csv", "text/csv")]);
  // wait-reason: asserting a disabled drop never emits lr-files
  await new Promise((r) => setTimeout(r, 10));
  expect(fired).to.be.false;
});

it("still calls preventDefault on dragover/drop while disabled, so the browser does not navigate to the dropped file", async () => {
  const el = (await fixture(
    html`<lr-file-input disabled></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const dragOverEvent = new DragEvent("dragover", {
    bubbles: true,
    cancelable: true,
  });
  base.dispatchEvent(dragOverEvent);
  expect(dragOverEvent.defaultPrevented).to.be.true;

  const dropEvent = new DragEvent("drop", { bubbles: true, cancelable: true });
  base.dispatchEvent(dropEvent);
  expect(dropEvent.defaultPrevented).to.be.true;
});

it('keeps the "accept"/"reject" preview state while a drag moves across nested child elements', async () => {
  const el = (await fixture(
    html`<lr-file-input><span>drop here</span></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const child = el.querySelector("span") as HTMLElement;

  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("accept");

  dragEnterWith(child, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("accept");

  const leaveFromChild = new DragEvent("dragleave", {
    bubbles: true,
    cancelable: true,
  });
  child.dispatchEvent(leaveFromChild);
  await el.updateComplete;
  // Still inside `base` overall (the counter only nets to 0 once every nested
  // dragenter has a matching dragleave), so it must not reset to 'default' yet.
  expect(base.getAttribute("data-drag-state")).to.equal("accept");

  const leaveFromBase = new DragEvent("dragleave", {
    bubbles: true,
    cancelable: true,
  });
  base.dispatchEvent(leaveFromBase);
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("default");
});

it("clears an active drag session when disabled mid-drag", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("accept");

  el.disabled = true;
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("default");

  el.disabled = false;
  await el.updateComplete;
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  base.dispatchEvent(
    new DragEvent("dragleave", { bubbles: true, cancelable: true })
  );
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("default");
});

it("clears an active drag session across disconnect and reconnect", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("accept");

  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("default");
});

it("openPicker() clicks the hidden native input", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  let clicked = false;
  input.addEventListener("click", () => (clicked = true));
  el.openPicker();
  expect(clicked).to.be.true;
});

it("accepts pasted files by default", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { files: [makeFile("clip.txt", "text/plain")] },
  });
  const result = oneEvent(el, "lr-files");
  base.dispatchEvent(event);
  expect((await result).detail.files[0].name).to.equal("clip.txt");
  expect(event.defaultPrevented).to.be.true;
});

it("ignores clipboard values that are not real Files", async () => {
  const el = (await fixture(html`<lr-file-input></lr-file-input>`)) as LyraFileInput;
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { files: [{ name: "fake.txt", size: 1, type: "text/plain" }] } });
  let fired = false;
  el.addEventListener("lr-files", () => { fired = true; });
  el.shadowRoot!.querySelector('[part~="file-input"]')!.dispatchEvent(event);
  expect(fired).to.be.false;
  expect(event.defaultPrevented).to.be.false;
});

/** Dispatches a clipboard paste carrying one file and reports whether `lr-files` fired. */
function pasteOneFile(el: LyraFileInput): boolean {
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { files: [makeFile("clip.txt", "text/plain")] },
  });
  let fired = false;
  const listener = (): void => {
    fired = true;
  };
  el.addEventListener("lr-files", listener);
  base.dispatchEvent(event);
  el.removeEventListener("lr-files", listener);
  return fired;
}

it("without-paste ignores clipboard files, and reflects", async () => {
  const el = (await fixture(
    html`<lr-file-input without-paste></lr-file-input>`
  )) as LyraFileInput;
  expect(el.withoutPaste).to.be.true;
  expect(pasteOneFile(el)).to.be.false;

  el.withoutPaste = false;
  await el.updateComplete;
  expect(el.hasAttribute("without-paste")).to.be.false;
  expect(pasteOneFile(el)).to.be.true;
  el.withoutPaste = true;
  await el.updateComplete;
  expect(el.hasAttribute("without-paste")).to.be.true;
});

it("enables native directory selection when requested", async () => {
  const el = (await fixture(
    html`<lr-file-input directory></lr-file-input>`
  )) as LyraFileInput;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  expect(input.hasAttribute("webkitdirectory")).to.be.true;
  expect(input.multiple, "directory selection is intrinsically multi-file").to
    .be.true;
});

it("accepts every file from a directory-only picker and submits/restores them all", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-file-input directory name="upload"></lr-file-input></form>
  `);
  const el = form.querySelector("lr-file-input") as LyraFileInput;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  const transfer = new DataTransfer();
  const first = makeFile("first.txt", "text/plain");
  const second = makeFile("second.txt", "text/plain");
  transfer.items.add(first);
  transfer.items.add(second);
  input.files = transfer.files;

  const result = oneEvent(el, "lr-files");
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await result;

  expect(el.multiple).to.be.false;
  expect(el.files.map((file) => file.name)).to.deep.equal([
    "first.txt",
    "second.txt",
  ]);
  expect(new FormData(form).getAll("upload")).to.deep.equal([first, second]);

  const state = new FormData();
  state.append("file", first);
  state.append("file", second);
  el.files = [];
  el.formStateRestoreCallback(state, "restore");
  expect(el.files.map((file) => file.name)).to.deep.equal([
    "first.txt",
    "second.txt",
  ]);
});

it("openPicker() does not fire a click on the native input while disabled", async () => {
  const el = (await fixture(
    html`<lr-file-input disabled></lr-file-input>`
  )) as LyraFileInput;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  expect(input.disabled).to.be.true;
  let clicked = false;
  input.addEventListener("click", () => (clicked = true));
  el.openPicker();
  expect(clicked).to.be.false;
});

it("the dropzone base is keyboard-focusable and operable", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  expect(base.getAttribute("role")).to.equal("button");
  expect(base.getAttribute("tabindex")).to.equal("0");
});

it("opens the picker on Enter and Space keydown", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  let clicks = 0;
  input.addEventListener("click", () => clicks++);

  base.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(clicks).to.equal(1);

  base.dispatchEvent(
    new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true })
  );
  expect(clicks).to.equal(2);
});

it("removes the dropzone base from the tab order and ignores Enter/Space while disabled", async () => {
  const el = (await fixture(
    html`<lr-file-input disabled></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  expect(base.getAttribute("tabindex")).to.equal("-1");
  expect(base.getAttribute("aria-disabled")).to.equal("true");
  let clicked = false;
  input.addEventListener("click", () => (clicked = true));
  base.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(clicked).to.be.false;
});

it('exposes aria-disabled="false" while enabled', async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  expect(base.getAttribute("aria-disabled")).to.equal("false");
});

it("forwards a host aria-label to the semantic dropzone and native file input", async () => {
  const el = (await fixture(html`
    <lr-file-input
      aria-label="Upload attachments"
      label="Visible instructions"
    ></lr-file-input>
  `)) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  expect(base.getAttribute("aria-label")).to.equal("Upload attachments");
  expect(input.getAttribute("aria-label")).to.equal("Upload attachments");
});

it("focus() delegates to the semantic dropzone", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  el.focus();
  expect(
    (el.shadowRoot!.activeElement as HTMLElement | null)?.part.contains("file-input")
  ).to.be.true;
});

it("rejects host focus synchronously when direct or fieldset disablement starts", async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`
    <fieldset><lr-file-input></lr-file-input></fieldset>
  `);
  const el = fieldset.querySelector("lr-file-input") as LyraFileInput;

  el.disabled = true;
  el.focus();
  expect(el.shadowRoot!.activeElement === null, "direct disabled write").to.be
    .true;

  el.disabled = false;
  await el.updateComplete;
  fieldset.disabled = true;
  el.focus();
  expect(el.shadowRoot!.activeElement === null, "same-task fieldset cascade").to
    .be.true;
});

it("blur() and click() delegate to the semantic dropzone contract", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  let pickerClicks = 0;
  input.addEventListener("click", () => pickerClicks++);

  el.focus();
  expect(el.shadowRoot!.activeElement === base).to.be.true;
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);

  el.click();
  expect(pickerClicks).to.equal(1);
  el.disabled = true;
  await el.updateComplete;
  el.click();
  expect(pickerClicks).to.equal(1);
});

it("bridges focus and blur from the dropzone a user actually tabs to, not the hidden native input", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const focusPromise = oneEvent(el, "focus");
  base.dispatchEvent(new FocusEvent("focus"));
  await focusPromise;

  const blurPromise = oneEvent(el, "blur");
  base.dispatchEvent(new FocusEvent("blur"));
  await blurPromise;
});

it("does not mark touched from a blur caused by the control itself becoming disabled", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  base.focus();
  // Never chai-compare DOM nodes directly (hangs the whole file) -- compare identity as a plain
  // boolean instead.
  expect(el.shadowRoot!.activeElement === base).to.be.true;

  el.disabled = true;
  await el.updateComplete;
  // The platform's own force-blur can trail the render commit by an unpredictable amount on some
  // engines (observed on Firefox/WebKit; Chromium settles within updateComplete alone) -- poll
  // instead of guessing a fixed delay.
  await waitUntil(
    () => el.shadowRoot!.activeElement === null,
    "the platform never force-blurred the disabled control",
    { timeout: 2000 }
  );

  // Disabling the control force-blurred the focused base button -- a platform reaction, not a
  // user interaction, so `touched` must stay exactly as it started.
  expect(el.shadowRoot!.activeElement === null).to.be.true;
  expect((el as unknown as { touched: boolean }).touched).to.equal(false);
});

it("still marks touched from a genuine blur while enabled", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  base.focus();
  expect(el.shadowRoot!.activeElement === base).to.be.true;
  base.blur();

  expect((el as unknown as { touched: boolean }).touched).to.equal(true);
});

it("never focuses the hidden native input (aria-hidden, tabindex=-1), so it cannot be the focus/blur source", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  expect(input.getAttribute("tabindex")).to.equal("-1");
  expect(input.getAttribute("aria-hidden")).to.equal("true");
});

it("keeps the accessible name sourced from `label` even when slot content overrides the visible text", async () => {
  const el = (await fixture(
    html`<lr-file-input label="Upload files"
      ><svg aria-hidden="true"></svg
    ></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const label = el.shadowRoot!.querySelector(
    "#file-input-label"
  ) as HTMLLabelElement;
  expect(base.getAttribute("aria-label")).to.equal(null);
  expect(base.getAttribute("aria-labelledby")).to.equal("file-input-label");
  expect(label.textContent).to.contain("Upload files");
});

it("names the dropzone from the visible label when the host aria-label is explicitly empty", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input aria-label="" label="Visible instructions"></lr-file-input>
  `);
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  expect(base.getAttribute("aria-label")).to.equal(null);
  expect(base.getAttribute("aria-labelledby")).to.equal("file-input-label");
  expect(input.getAttribute("aria-labelledby")).to.equal("file-input-label");
});

it("adds a :focus-visible outline to the dropzone base using the shared focus-ring tokens", async () => {
  // Reads a genuine rendered/computed result (real :focus-visible state + real CSSOM cascade)
  // instead of substring-matching the exported stylesheet source, which would still pass even if
  // the selector never actually matched the base part.
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const probe = document.createElement("span");
  probe.setAttribute(
    "style",
    "outline: var(--lr-focus-ring-width) solid var(--lr-focus-ring-color); outline-offset: var(--lr-focus-ring-offset)"
  );
  el.shadowRoot!.appendChild(probe);
  const probeStyle = getComputedStyle(probe);
  const expectedWidth = probeStyle.outlineWidth;
  const expectedColor = probeStyle.outlineColor;
  const expectedOffset = probeStyle.outlineOffset;
  probe.remove();

  await focusByKeyboard(base);
  expect(el.shadowRoot!.activeElement === base).to.equal(true);
  const baseStyle = getComputedStyle(base);
  expect(baseStyle.outlineStyle).to.equal("solid");
  expect(baseStyle.outlineWidth).to.equal(expectedWidth);
  expect(baseStyle.outlineColor).to.equal(expectedColor);
  expect(baseStyle.outlineOffset).to.equal(expectedOffset);
});

it("renders the dropzone hover treatment before a mouse user clicks", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input data-lr-theme-scope style="--lr-color-brand: rgb(1, 2, 3)"></lr-file-input>
  `);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="file-input"]')!;
  base.scrollIntoView({ block: "center" });
  const rect = base.getBoundingClientRect();
  try {
    await sendMouse({
      type: "move",
      position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
    });
    await waitUntil(
      () => getComputedStyle(base).borderTopColor === "rgb(1, 2, 3)",
      "the rendered dropzone hover border never appeared",
    );
  } finally {
    await resetMouse();
  }
});

for (const mode of ['light', 'dark'] as const) {
  it(`keeps the drop instruction legible against default and drag-verdict fills in ${mode} mode`, async () => {
    const el = await fixture<LyraFileInput>(html`<lr-file-input data-lr-mode=${mode}
      style="background-color: var(--lr-color-surface); --lr-transition-fast: 0ms"></lr-file-input>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="file-input"]')!;
    const instruction = el.shadowRoot!.querySelector('[part="dropzone-text"]')!;
    const backdrop = toRgba(getComputedStyle(el).backgroundColor);
    const assertContrast = (state: string) => {
      expect(base.getAttribute('data-drag-state')).to.equal(state);
      const [red, green, blue, opacity] = toRgba(getComputedStyle(base).backgroundColor);
      const alpha = opacity / 255;
      const channels = [red, green, blue].map((channel, index) =>
        channel * alpha + backdrop[index]! * (1 - alpha));
      expect(contrastRatio(getComputedStyle(instruction).color, `rgb(${channels.join(' ')})`), state)
        .to.be.at.least(4.5);
    };
    assertContrast('default');
    const data = [makeFile('sample.csv', 'text/csv')];
    dragEnterWith(base, data);
    await el.updateComplete;
    assertContrast('accept');
    el.allowedMimeTypes = ['application/pdf'];
    await el.updateComplete;
    dragEnterWith(base, data);
    await el.updateComplete;
    assertContrast('reject');
  });
}

it("lets a consumer retint the drag accept/reject highlight independently via --lr-file-input-accept-*/--lr-file-input-reject-*", async () => {
  const el = (await fixture(html`
    <lr-file-input
      style="--lr-file-input-accept-border-color: rgb(10, 20, 30); --lr-file-input-accept-bg: rgb(11, 21, 31); --lr-file-input-reject-border-color: rgb(40, 50, 60); --lr-file-input-reject-bg: rgb(41, 51, 61)"
    ></lr-file-input>
  `)) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  // [part~="file-input"] eases border-color/background-color over --lr-transition-fast, and each
  // dragEnterWith below is a real post-mount state change (no drag -> accept, then accept ->
  // reject), so a synchronous read right after updateComplete can sample a starting or
  // mid-interpolation color instead of the settled one. Poll for the exact expected end color.
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("accept");
  await waitUntil(
    () => getComputedStyle(base).borderTopColor === "rgb(10, 20, 30)",
    "the accept border color never settled"
  );
  await waitUntil(
    () => getComputedStyle(base).backgroundColor === "rgb(11, 21, 31)",
    "the accept background color never settled"
  );

  el.allowedMimeTypes = ["application/pdf"];
  await el.updateComplete;
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("reject");
  await waitUntil(
    () => getComputedStyle(base).borderTopColor === "rgb(40, 50, 60)",
    "the reject border color never settled"
  );
  await waitUntil(
    () => getComputedStyle(base).backgroundColor === "rgb(41, 51, 61)",
    "the reject background color never settled"
  );
});

expectStaleAttribute('lr-file-input', 'accessible-label');
