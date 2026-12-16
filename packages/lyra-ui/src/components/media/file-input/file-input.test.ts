import { sinkTexts } from '../../../../test/announcements.js';
import { contrastRatio, toRgba } from '../../../../test/color-contrast.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import "../../lr-file-input.js";
import {
  DEFAULT_MAX_FILE_SIZE_BYTES,
  LyraFileInput,
} from "../../lr-file-input.js";
import { resolveValidityAnchor } from "../../../internal/anchored-validity.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";
import { setForcedColors } from "../../../../test/wtr-media.js";
import { resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { sendKeys } from "@web/test-runner-commands";
import { focusByKeyboard } from "../../../../test/wtr-focus.js";

// Tests observe picker activation through the native input's click event, never the
// browser-owned chooser. A headed browser opens a real chooser, a native modal that stalls the
// page's frame clock, so every later fixture() of a non-Lyra root (it awaits an animation frame)
// would hang. Cancel the native default action for the whole file.
function suppressNativeFileChooser(event: Event): void {
  const target = event.composedPath()[0];
  if (target instanceof HTMLInputElement && target.type === "file") event.preventDefault();
}
before(() => window.addEventListener("click", suppressNativeFileChooser, true));
after(() => window.removeEventListener("click", suppressNativeFileChooser, true));

function sinkElement(politeness: "polite" | "assertive"): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`
  );
}

function makeFile(name: string, type: string): File {
  return new File(["x"], name, { type });
}

function makeSizedFile(name: string, type: string, sizeBytes: number): File {
  return new File([new Uint8Array(sizeBytes)], name, { type });
}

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

function dropWith(el: HTMLElement, files: File[]): void {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  const ev = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "dataTransfer", { value: dt });
  el.dispatchEvent(ev);
}

function dragEnterWith(el: HTMLElement, files: File[]): void {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  const ev = new DragEvent("dragenter", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "dataTransfer", { value: dt });
  el.dispatchEvent(ev);
}

function dragLeave(el: HTMLElement): void {
  el.dispatchEvent(
    new DragEvent("dragleave", { bubbles: true, cancelable: true })
  );
}

/** Simulates dropping a folder. A real `DataTransfer` cannot host a synthetic directory entry
 *  (`items.add()` only accepts `File`s), so this fakes the minimal shape `onDrop` actually reads
 *  off `dataTransfer` -- `.files` (empty, no real files were dropped) and `.items` (one entry
 *  whose `webkitGetAsEntry()` reports a directory), matching the plain-object faking convention
 *  `dropWith`/`dragEnterWith` already use via `Object.defineProperty`. */
function dropFolderWith(el: HTMLElement, folderName: string): void {
  const fakeDataTransfer = {
    files: [] as unknown as FileList,
    items: [
      {
        kind: "file",
        webkitGetAsEntry: () => ({ isDirectory: true, name: folderName }),
      },
    ],
  };
  const ev = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "dataTransfer", { value: fakeDataTransfer });
  el.dispatchEvent(ev);
}

function dropEntriesWith(el: HTMLElement, entries: readonly unknown[]): void {
  const fakeDataTransfer = {
    files: [] as unknown as FileList,
    items: entries.map((entry) => ({
      kind: "file",
      webkitGetAsEntry: () => entry,
    })),
  };
  const event = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: fakeDataTransfer });
  el.dispatchEvent(event);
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
  expect(omitted.label).to.equal(undefined);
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

describe('retired accessible-label attribute', () => {
  it('ignores old attribute changes while retaining native host-name precedence', async () => {
    const el = await fixture<LyraFileInput>(html`<lr-file-input accessible-label="Retired"></lr-file-input>`);
    await el.updateComplete;
    const name = () => el.shadowRoot!.querySelector('[part~="file-input"]')!.getAttribute('aria-label');
    expect(name()).not.to.equal('Retired');
    Reflect.set(el, 'accessibleLabel', 'Programmatic');
    await el.updateComplete;
    expect(name()).not.to.equal('Programmatic');
    el.setAttribute('accessible-label', 'Changed retired');
    await el.updateComplete;
    expect(name()).not.to.equal('Programmatic');
    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(name()).to.equal('Drop files here or click to browse');
    el.removeAttribute('accessible-label');
    await el.updateComplete;
    expect(name()).to.equal('Drop files here or click to browse');
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(name()).not.to.equal('Programmatic');
  });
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

it("renders byte-identical drag accept/reject colors to the pre-hatch shared tokens when the component-scoped cssprops are unset", async () => {
  function resolvedIn(
    root: ShadowRoot,
    declaration: string,
    property: string
  ): string {
    const probe = document.createElement("span");
    probe.setAttribute("style", declaration);
    root.appendChild(probe);
    const value = getComputedStyle(probe).getPropertyValue(property);
    probe.remove();
    return value;
  }
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(getComputedStyle(base).borderTopColor).to.equal(
    resolvedIn(
      el.shadowRoot!,
      "border-color: var(--lr-color-success)",
      "border-top-color"
    )
  );
});

it("keeps drag accept and reject previews distinguishable without color", async () => {
  await setForcedColors("active");
  try {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

    base.setAttribute("data-drag-state", "accept");
    const accept = getComputedStyle(base);
    expect(accept.borderStyle).to.equal("double");
    expect(accept.outlineStyle).to.equal("solid");

    base.setAttribute("data-drag-state", "reject");
    const reject = getComputedStyle(base);
    expect(reject.borderStyle).to.equal("dotted");
    expect(reject.outlineStyle).to.equal("double");
  } finally {
    await setForcedColors("none");
  }
});

it("keeps the gap and radius hooks opt-in, inheritable, and subordinate to the small size gap hook", async () => {
  const defaultEl = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const themedWrapper = (await fixture(html`
    <div style="--lr-file-input-gap: 19px; --lr-file-input-radius: 23px">
      <lr-file-input></lr-file-input>
    </div>
  `)) as HTMLElement;
  const themedEl = themedWrapper.querySelector(
    "lr-file-input"
  ) as LyraFileInput;
  const compactEl = (
    await fixture(html`
      <div style="--lr-file-input-gap: 19px">
        <lr-file-input
          size="s"
          style="--lr-file-input-compact-gap: 7px"
        ></lr-file-input>
      </div>
    `)
  ).querySelector("lr-file-input") as LyraFileInput;
  const compactFallbackEl = (await fixture(
    html`<lr-file-input size="s"></lr-file-input>`
  )) as LyraFileInput;

  const dropzoneGap = (el: LyraFileInput) =>
    getComputedStyle(
      el.shadowRoot!.querySelector(".dropzone-content") as HTMLElement
    ).rowGap;
  const dropzoneRadius = (el: LyraFileInput) =>
    getComputedStyle(
      el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement
    ).borderTopLeftRadius;

  // These are the pre-hook defaults: --lr-space-xs and --lr-radius.
  expect(dropzoneGap(defaultEl)).to.equal("4px");
  expect(dropzoneRadius(defaultEl)).to.equal("8px");
  expect(dropzoneGap(themedEl)).to.equal("19px");
  expect(dropzoneRadius(themedEl)).to.equal("23px");
  expect(dropzoneGap(compactEl)).to.equal("7px");
  expect(dropzoneGap(compactFallbackEl)).to.equal("4px");
});

it("resolves the shared --lr-opacity-disabled token on the disabled dropzone", async () => {
  const el = (await fixture(
    html`<lr-file-input disabled style="--lr-opacity-disabled: 0.37"></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  expect(getComputedStyle(base).opacity).to.equal("0.37");
});

it("hides the status live region with the shared sr-only geometry", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  expect(status.classList.contains("sr-only")).to.be.true;
  const computed = getComputedStyle(status);

  expect(computed.position).to.equal("absolute");
  expect(computed.inlineSize).to.equal("1px");
  expect(computed.blockSize).to.equal("1px");
  expect(computed.clipPath).to.equal("inset(50%)");
  expect(computed.overflow).to.equal("hidden");
});

it("is accessible", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  await expect(el).to.be.accessible();
});

it("renders standard error chrome in the form-control frame and describes the semantic dropzone", async () => {
  const el = (await fixture(html`
    <lr-file-input
      label="Supporting documents"
      hint="PDF or image files only"
      error-text="Choose at least one supported document."
    ></lr-file-input>
  `)) as LyraFileInput;
  const root = el.shadowRoot!;
  const frame = root.querySelector<HTMLElement>('[part~="form-control"]');
  const base = root.querySelector<HTMLElement>('[part~="file-input"]');
  const error = root.querySelector<HTMLElement>('[part~="error"]');

  expect(frame?.getAttribute("part") ?? "").to.contain("form-control");
  expect(error?.id ?? "").to.equal("file-input-error");
  expect(error?.textContent ?? "").to.contain(
    "Choose at least one supported document."
  );
  expect(!(error?.hasAttribute("hidden") ?? true)).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-error file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");
  await expect(el).to.be.accessible();
});

it("keeps the opt-in error chrome hidden and unassociated when no error source is supplied", async () => {
  const el = (await fixture(
    html`<lr-file-input hint="PDF or image files only"></lr-file-input>`
  )) as LyraFileInput;
  const root = el.shadowRoot!;
  const base = root.querySelector<HTMLElement>('[part~="file-input"]');
  const error = root.querySelector<HTMLElement>('[part~="error"]');

  expect(el.withError).to.equal(false);
  expect(error?.hasAttribute("hidden") ?? false).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("false");

  el.errorText = "Choose at least one supported document.";
  await el.updateComplete;
  expect(!(error?.hasAttribute("hidden") ?? true)).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-error file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");

  el.errorText = "";
  await el.updateComplete;
  expect(error?.hasAttribute("hidden") ?? false).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("false");
});

it("updates a slotted error description when the authored error content is removed", async () => {
  const el = (await fixture(
    html`<lr-file-input hint="PDF or image files only"></lr-file-input>`
  )) as LyraFileInput;
  const root = el.shadowRoot!;
  const base = root.querySelector<HTMLElement>('[part~="file-input"]');
  const error = root.querySelector<HTMLElement>('[part~="error"]');
  const errorSlot = root.querySelector<HTMLSlotElement>('slot[name="error"]');
  expect(errorSlot?.name ?? "").to.equal("error");

  const authoredError = document.createElement("strong");
  authoredError.slot = "error";
  authoredError.textContent = "The document service rejected this upload.";
  const added = oneEvent(errorSlot!, "slotchange");
  el.append(authoredError);
  await added;
  await el.updateComplete;

  expect(
    errorSlot!
      .assignedElements({ flatten: true })
      .map((element) => element.textContent)
  ).to.deep.equal(["The document service rejected this upload."]);
  expect(!(error?.hasAttribute("hidden") ?? true)).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-error file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");

  const removed = oneEvent(errorSlot!, "slotchange");
  authoredError.remove();
  await removed;
  await el.updateComplete;

  expect(errorSlot!.assignedElements({ flatten: true }).length).to.equal(0);
  expect(error?.hasAttribute("hidden") ?? false).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("false");
});

it("renders intrinsic and custom validity errors, preserves a custom error through reset, and clears it explicitly", async () => {
  const form = (await fixture(html`
    <form>
      <lr-file-input required hint="PDF or image files only"></lr-file-input>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector<LyraFileInput>("lr-file-input")!;
  const root = el.shadowRoot!;
  const base = root.querySelector<HTMLElement>('[part~="file-input"]');
  const error = root.querySelector<HTMLElement>('[part~="error"]');

  expect(el.reportValidity()).to.equal(false);
  await el.updateComplete;
  expect(error?.textContent ?? "").to.contain(el.validationMessage);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-error file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");

  el.files = [makeFile("document.pdf", "application/pdf")];
  await el.updateComplete;
  expect(error?.hasAttribute("hidden") ?? false).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("false");

  form.reset();
  await el.updateComplete;
  expect(error?.hasAttribute("hidden") ?? false).to.equal(true);

  el.setCustomValidity("The document service rejected this upload.");
  await el.updateComplete;
  expect(error?.textContent ?? "").to.contain(
    "The document service rejected this upload."
  );
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-error file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");

  form.reset();
  await el.updateComplete;
  expect(el.validationMessage).to.equal(
    "The document service rejected this upload."
  );
  expect(error?.textContent ?? "").to.contain(
    "The document service rejected this upload."
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");

  el.resetValidity();
  await el.updateComplete;
  expect(el.validity.customError).to.equal(false);
  expect(el.validity.valueMissing).to.equal(true);
  expect(error?.hasAttribute("hidden") ?? false).to.equal(true);
  expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
    "file-input-hint"
  );
  expect(base?.getAttribute("aria-invalid") ?? null).to.equal("false");
});

it("announces accept/reject drag state changes via the shared polite light-DOM region", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  // The retained part is a styling/inspection mirror only -- a live region inside a shadow root is
  // not reliably announced, and leaving it live would double-announce where it *is* honored.
  expect(status.getAttribute("aria-live")).to.equal(null);
  expect(status.getAttribute("role")).to.equal(null);
  expect(status.getAttribute("aria-hidden")).to.equal("true");
  expect(status.textContent).to.equal("");
  expect(
    sinkTexts("polite"),
    "mounting must not announce a resting state"
  ).to.deep.equal([]);

  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(status.textContent).to.equal("Release to add the file.");
  expect(sinkTexts("polite")).to.deep.equal(["Release to add the file."]);

  el.allowedMimeTypes = ["application/pdf"];
  await el.updateComplete;
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(status.textContent).to.equal("This file type is not accepted.");
  expect(sinkTexts("polite")).to.include("This file type is not accepted.");
});

it("announces a repeated identical drag state twice instead of silently rewriting one text node", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  dragLeave(base);
  await el.updateComplete;
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;

  expect(
    sinkTexts("polite").filter((text) => text === "Release to add the file.")
      .length,
    "an identical repeat must be a second addition so assistive tech reads it again"
  ).to.equal(2);
});

it("ref-counts the shared sinks away once the last file input disconnects", async () => {
  const first = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const second = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  expect(
    sinkElement("polite") !== null,
    "a connected file input holds the polite sink"
  ).to.be.true;
  expect(sinkElement("assertive") !== null, "and the assertive sink").to.be
    .true;
  first.remove();
  expect(
    sinkElement("polite") !== null,
    "a still-connected file input keeps them mounted"
  ).to.be.true;
  second.remove();
  expect(
    sinkElement("polite") === null,
    "the last disconnect unmounts the polite sink"
  ).to.be.true;
  expect(sinkElement("assertive") === null, "and the assertive one").to.be.true;
});

it("localizes the drag-preview live-region announcements via this.localize(), not hardcoded English", async () => {
  const el = (await fixture(
    html`<lr-file-input
      .strings=${{
        dropzoneReleaseToAdd: "Relâchez pour ajouter le fichier.",
        dropzoneRejectedType: "Ce type de fichier n'est pas accepté.",
      }}
    ></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;

  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(status.textContent).to.equal("Relâchez pour ajouter le fichier.");

  el.allowedMimeTypes = ["application/pdf"];
  await el.updateComplete;
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(status.textContent).to.equal("Ce type de fichier n'est pas accepté.");
});

it("announces accepted and rejected selection outcomes through the live region", async () => {
  const el = (await fixture(
    html`<lr-file-input
      multiple
      .allowedMimeTypes=${["text/csv"]}
    ></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;

  const accepted = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("ok.csv", "text/csv")]);
  await accepted;
  await el.updateComplete;
  expect(status.textContent).to.equal("1 file added.");

  const mixed = oneEvent(el, "lr-files");
  dropWith(base, [
    makeFile("ok.csv", "text/csv"),
    makeFile("bad.png", "image/png"),
  ]);
  await mixed;
  await el.updateComplete;
  expect(status.textContent).to.equal("1 file added. 1 file rejected.");

  const plural = oneEvent(el, "lr-files");
  dropWith(base, [
    makeFile("one.csv", "text/csv"),
    makeFile("two.csv", "text/csv"),
    makeFile("one.png", "image/png"),
    makeFile("two.png", "image/png"),
  ]);
  await plural;
  await el.updateComplete;
  expect(status.textContent).to.equal("2 files added. 2 files rejected.");
});

it("does not replay an old selection result when a later drag preview ends", async () => {
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input></lr-file-input>`
  );
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const selected = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("ok.csv", "text/csv")]);
  await selected;
  await el.updateComplete;
  expect(
    sinkTexts("polite").filter((text) => text === "1 file added.").length
  ).to.equal(1);

  dragEnterWith(base, [makeFile("next.csv", "text/csv")]);
  await el.updateComplete;
  dragLeave(base);
  await el.updateComplete;

  expect(
    sinkTexts("polite").filter((text) => text === "Release to add the file.")
      .length
  ).to.equal(1);
  expect(
    sinkTexts("polite").filter((text) => text === "1 file added.").length
  ).to.equal(1);
});

it("treats a completed rejected selection as validity interaction", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input required accept="text/csv"></lr-file-input>
  `);
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const rejected = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("bad.png", "image/png")]);
  await rejected;
  await el.updateComplete;

  expect(el.files).to.deep.equal([]);
  expect(el.validity.valueMissing).to.be.true;
  expect(el.matches(":state(user-invalid)")).to.be.true;
  expect(base.getAttribute("aria-invalid")).to.equal("true");
  expect((el.shadowRoot!.querySelector('[part="error"]') as HTMLElement).hidden)
    .to.be.false;
});

it("formats accepted and rejected result counts with the effective locale", async () => {
  const el = (await fixture(html`
    <lr-file-input
      lang="ar-EG"
      multiple
      .allowedMimeTypes=${["text/csv"]}
    ></lr-file-input>
  `)) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  const result = oneEvent(el, "lr-files");
  dropWith(base, [
    makeFile("one.csv", "text/csv"),
    makeFile("two.csv", "text/csv"),
    makeFile("one.png", "image/png"),
    makeFile("two.png", "image/png"),
  ]);
  await result;
  await el.updateComplete;
  expect(status.textContent).to.contain("٢");
  expect(status.textContent).to.not.contain("2");
});

it("renders no visible rejection region before any rejection has occurred", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  expect(el.shadowRoot!.querySelector('[part="rejection"]') === null).to.be
    .true;
});

it("renders a visible, per-reason rejection region naming the rejected file (regression -- rejection feedback was sr-only and count-only before)", async () => {
  const el = (await fixture(
    html`<lr-file-input .allowedMimeTypes=${["text/csv"]}></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const ev = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("bad.png", "image/png")]);
  await ev;
  await el.updateComplete;

  const rejection = el.shadowRoot!.querySelector(
    '[part="rejection"]'
  ) as HTMLElement;
  expect(rejection != null).to.equal(true);
  // Visible text, so it stays readable in the accessibility tree without a shadow live role; the
  // interrupting announcement goes through the shared light-DOM assertive region instead, which is
  // the one assistive tech actually observes.
  expect(rejection.getAttribute("role")).to.equal(null);
  expect(rejection.getAttribute("aria-hidden")).to.equal(null);
  expect(rejection.textContent).to.contain(
    "bad.png: this file type is not accepted."
  );
  expect(sinkTexts("assertive")).to.deep.equal([
    "bad.png: this file type is not accepted.",
  ]);
});

it("keeps the visible rejection region separate from, and in addition to, the sr-only status summary", async () => {
  const el = (await fixture(
    html`<lr-file-input .allowedMimeTypes=${["text/csv"]}></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const ev = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("bad.png", "image/png")]);
  await ev;
  await el.updateComplete;

  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  const rejection = el.shadowRoot!.querySelector(
    '[part="rejection"]'
  ) as HTMLElement;
  expect(status.classList.contains("sr-only")).to.be.true;
  expect(status.textContent).to.equal("1 file rejected.");
  expect(rejection.classList.contains("sr-only")).to.be.false;
});

it("uses a distinct localized message for a size rejection than a type rejection", async () => {
  const el = (await fixture(
    html`<lr-file-input max-file-size="4"></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const ev = oneEvent(el, "lr-files");
  dropWith(base, [makeSizedFile("big.csv", "text/csv", 10)]);
  await ev;
  await el.updateComplete;

  const rejection = el.shadowRoot!.querySelector(
    '[part="rejection"]'
  ) as HTMLElement;
  expect(rejection.textContent).to.contain("big.csv: this file is too large.");
});

it("names each rejected file individually when multiple is false and more than one file is dropped", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const ev = oneEvent(el, "lr-files");
  dropWith(base, [
    makeFile("a.csv", "text/csv"),
    makeFile("b.csv", "text/csv"),
  ]);
  await ev;
  await el.updateComplete;

  const rejection = el.shadowRoot!.querySelector(
    '[part="rejection"]'
  ) as HTMLElement;
  expect(rejection.textContent).to.contain(
    "a.csv: only one file can be selected at a time."
  );
  expect(rejection.textContent).to.contain(
    "b.csv: only one file can be selected at a time."
  );
});

it("wires the now-referenced fileInputFolderRejected key into the visible rejection region for a dropped folder", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const evPromise = oneEvent(el, "lr-files");
  dropFolderWith(base, "My Folder");
  const ev = await evPromise;
  expect(ev.detail.rejected.length).to.equal(1);
  expect(ev.detail.rejected[0].reason).to.equal("directory");
  await el.updateComplete;

  const rejection = el.shadowRoot!.querySelector(
    '[part="rejection"]'
  ) as HTMLElement;
  expect(rejection.textContent).to.contain("Folders are not accepted here.");
});

it("localizes the new per-reason rejection messages via .strings, not hardcoded English", async () => {
  const el = (await fixture(
    html`<lr-file-input
      .allowedMimeTypes=${["text/csv"]}
      .strings=${{
        fileInputRejectedType: "{filename} : type de fichier refusé.",
      }}
    ></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  const ev = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("bad.png", "image/png")]);
  await ev;
  await el.updateComplete;

  const rejection = el.shadowRoot!.querySelector(
    '[part="rejection"]'
  ) as HTMLElement;
  expect(rejection.textContent).to.contain("bad.png : type de fichier refusé.");
});

it("clears the visible rejection region once a subsequent drop is fully accepted", async () => {
  const el = (await fixture(
    html`<lr-file-input .allowedMimeTypes=${["text/csv"]}></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

  let ev = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("bad.png", "image/png")]);
  await ev;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="rejection"]')).to.exist;

  ev = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("ok.csv", "text/csv")]);
  await ev;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="rejection"]') === null).to.be
    .true;
});

it("is accessible with the visible rejection region populated", async () => {
  const el = (await fixture(
    html`<lr-file-input .allowedMimeTypes=${["text/csv"]}></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const ev = oneEvent(el, "lr-files");
  dropWith(base, [makeFile("bad.png", "image/png")]);
  await ev;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

const fileInputBaseChrome = (el: LyraFileInput) => {
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const s = getComputedStyle(base);
  return {
    paddingTop: s.paddingTop,
    paddingLeft: s.paddingLeft,
    rowGap: s.rowGap,
    fontSize: s.fontSize,
    borderTopWidth: s.borderTopWidth,
    borderTopStyle: s.borderTopStyle,
  };
};

it("defaults to medium dropzone geometry when size is unset", async () => {
  const implicit = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const explicit = (await fixture(
    html`<lr-file-input .size=${undefined}></lr-file-input>`
  )) as LyraFileInput;

  expect(implicit.hasAttribute("compact")).to.be.false;
  expect(fileInputBaseChrome(explicit)).to.deep.equal(
    fileInputBaseChrome(implicit)
  );

  const chrome = fileInputBaseChrome(implicit);
  expect(chrome.paddingTop).to.equal("16px"); // --lr-space-l
  expect(chrome.borderTopWidth).to.equal("2px"); // --lr-border-width-medium
  expect(chrome.borderTopStyle).to.equal("dashed");
});

it("reflects small size and tightens the dropzone padding/font, keeping the dashed border", async () => {
  const el = (await fixture(
    html`<lr-file-input size="s"></lr-file-input>`
  )) as LyraFileInput;
  expect(el.getAttribute("size")).to.equal("s");
  const chrome = fileInputBaseChrome(el);
  expect(chrome.paddingTop).to.equal("12px"); // Small-size padding.
  expect(chrome.fontSize).to.equal("13px"); // Small-size font.
  // still a dashed dropzone -- size="s" is a density knob, not a chrome removal.
  expect(chrome.borderTopStyle).to.equal("dashed");
});

it("lets a consumer retune the small size values through --lr-file-input-compact-*", async () => {
  const el = (await fixture(
    html`<lr-file-input size="s"></lr-file-input>`
  )) as LyraFileInput;
  el.style.setProperty("--lr-file-input-compact-padding", "3px");
  el.style.setProperty("--lr-file-input-compact-font-size", "9px");
  await el.updateComplete;
  const chrome = fileInputBaseChrome(el);
  expect(chrome.paddingTop).to.equal("3px");
  expect(chrome.fontSize).to.equal("9px");
});

it("is accessible at the small size", async () => {
  const el = (await fixture(
    html`<lr-file-input size="s"></lr-file-input>`
  )) as LyraFileInput;
  await expect(el).to.be.accessible();
});

it("uses canonical small-size padding by default", async () => {
  const small = (await fixture(
    html`<lr-file-input size="s"></lr-file-input>`
  )) as LyraFileInput;
  // The small tier uses --lr-space-m when no override is supplied.
  expect(fileInputBaseChrome(small).paddingTop).to.equal("12px");
});

it("keeps arbitrary slotted controls outside the dropzone button and does not open the picker from them", async () => {
  const el = (await fixture(html`
    <lr-file-input>
      <button type="button">Configure upload</button>
    </lr-file-input>
  `)) as LyraFileInput;
  const slottedButton = el.querySelector("button")!;
  const dropzoneButton = el.shadowRoot!.querySelector(
    '[part~="file-input"]'
  ) as HTMLElement;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  let pickerClicks = 0;
  input.addEventListener("click", () => pickerClicks++);

  slottedButton.click();

  expect(pickerClicks).to.equal(0);
  expect(dropzoneButton.tagName).to.equal("BUTTON");
  expect(dropzoneButton.contains(slottedButton)).to.be.false;
  await expect(el).to.be.accessible();
});

it("activates the picker from its visible label without double-activating a rich label control", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input label="Attachments">
      <button slot="label" type="button">Configure</button>
    </lr-file-input>
  `);
  const label = el.shadowRoot!.querySelector(
    "#file-input-label"
  ) as HTMLLabelElement;
  const richControl = el.querySelector("button")!;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  let pickerClicks = 0;
  let richClicks = 0;
  input.addEventListener("click", () => pickerClicks++);
  richControl.addEventListener("click", () => richClicks++);

  label.click();
  expect(pickerClicks).to.equal(1);
  richControl.click();
  expect(richClicks).to.equal(1);
  expect(
    pickerClicks,
    "interactive label content keeps its own action only"
  ).to.equal(1);
});

it("ignores a terminal native file selection that arrives after the host becomes disabled", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  const transfer = new DataTransfer();
  transfer.items.add(makeFile("late.csv", "text/csv"));
  input.files = transfer.files;
  let emissions = 0;
  el.addEventListener("lr-files", () => emissions++);

  el.disabled = true;
  await el.updateComplete;
  input.dispatchEvent(new Event("change", { bubbles: true }));

  expect(emissions).to.equal(0);
  expect(input.value).to.equal("");
});

it("contains long label, hint, and dropzone content inside a 320px allocation", async () => {
  const longContent = "Upload".repeat(300);
  const wrapper = (await fixture(html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-file-input .label=${longContent} .hint=${longContent}
        >${longContent}</lr-file-input
      >
    </div>
  `)) as HTMLElement;
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
});

describe("reviewed Web Awesome Pro file-input surface", () => {
  it("exposes reviewed defaults and forwards capture to the native picker", async () => {
    const el = (await fixture(html`
      <lr-file-input accept="image/*" capture="environment"></lr-file-input>
    `)) as LyraFileInput;
    const input = el.shadowRoot!.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;

    expect(el.capture).to.equal("environment");
    expect(input.getAttribute("capture")).to.equal("environment");
    expect(el.files).to.deep.equal([]);
    expect(el.fileCount).to.equal(0);
    expect(el.dragging).to.be.false;
    expect(el.hint).to.equal("");
    expect(el.label).to.equal(undefined);
    expect(el.name).to.equal(null);
    expect(el.required).to.be.false;
    expect(el.size).to.equal("m");
    expect(el.validators).to.deep.equal([]);
    expect(el.withError).to.be.false;
    expect(el.withHint).to.be.false;
    expect(el.withLabel).to.be.false;
    expect(
      el.validationTarget === el.shadowRoot!.querySelector('[part~="file-input"]')
    ).to.equal(true);
  });

  it("keeps dragging and fileCount readonly and derived from real state", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;

    for (const name of ['fileCount', 'dragging'] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(LyraFileInput.prototype, name);
      expect(typeof descriptor?.get).to.equal('function');
      expect(descriptor?.set).to.equal(undefined);
    }
    expect(Reflect.set(el, 'fileCount', 4)).to.be.false;
    expect(Reflect.set(el, 'dragging', true)).to.be.false;
    expect(el.fileCount).to.equal(0);
    expect(el.dragging).to.equal(false);

    el.files = [makeFile("one.txt", "text/plain")];
    await el.updateComplete;
    expect(el.fileCount).to.equal(1);

    const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
    dragEnterWith(base, [makeFile("two.txt", "text/plain")]);
    await el.updateComplete;
    expect(el.dragging).to.equal(true);
    expect(el.hasAttribute("dragging")).to.equal(true);
    dragLeave(base);
    await el.updateComplete;
    expect(el.dragging).to.equal(false);
    expect(el.hasAttribute("dragging")).to.equal(false);
  });

  it("uses a writable validationTarget override and restores the default anchor with undefined", async () => {
    const el = (await fixture(
      html`<lr-file-input required></lr-file-input>`
    )) as LyraFileInput;
    const defaultTarget = el.shadowRoot!.querySelector(
      '[part~="file-input"]'
    ) as HTMLElement;
    const override = document.createElement("span");
    el.shadowRoot!.append(override);

    expect(el.validationTarget === defaultTarget).to.equal(true);
    expect(resolveValidityAnchor(el) === el.validationTarget).to.equal(true);

    el.validationTarget = override;
    expect(el.validationTarget === override).to.equal(true);
    expect(resolveValidityAnchor(el) === el.validationTarget).to.equal(true);
    expect(() => el.setCustomValidity("Rejected")).to.not.throw();

    el.validationTarget = undefined;
    expect(el.validationTarget === defaultTarget).to.equal(true);
    expect(resolveValidityAnchor(el) === el.validationTarget).to.equal(true);
  });

  it("stores accepted files, renders the full file-list parts, and emits native input/change before lr-files", async () => {
    const el = (await fixture(
      html`<lr-file-input multiple></lr-file-input>`
    )) as LyraFileInput;
    const dropzone = el.shadowRoot!.querySelector(
      '[part~="dropzone"]'
    ) as HTMLElement;
    const events: string[] = [];
    for (const name of ["input", "change", "lr-files"]) {
      el.addEventListener(name, (event) => {
        events.push(name);
        if (name !== "lr-files")
          expect(event).to.be.instanceOf(Event).and.not.instanceOf(CustomEvent);
      });
    }
    const result = oneEvent(el, "lr-files");
    dropWith(dropzone, [
      makeFile("a.csv", "text/csv"),
      makeSizedFile("b.csv", "text/csv", 2048),
    ]);
    await result;
    await el.updateComplete;

    expect(events).to.deep.equal(["input", "change", "lr-files"]);
    expect(el.files.map((file) => file.name)).to.deep.equal(["a.csv", "b.csv"]);
    expect(el.fileCount).to.equal(2);
    for (const part of [
      "file-input",
      "dropzone",
      "dropzone-icon",
      "dropzone-text",
      "file-list",
      "file",
      "file-details",
      "file-icon",
      "file-name",
      "file-size",
      "file-thumbnail",
      "remove-button",
    ]) {
      expect(el.shadowRoot!.querySelector(`[part~="${part}"]`), part).to.exist;
    }
    expect(
      el.shadowRoot!.querySelector('[part~="file-size"]')!.textContent
    ).to.match(/\d B$/);
  });

  it("keeps programmatic files silent while synchronizing form submission and required validity", async () => {
    const form = (await fixture(html`
      <form>
        <lr-file-input name="upload" required></lr-file-input>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-file-input") as LyraFileInput;
    let events = 0;
    el.addEventListener("input", () => events++);
    el.addEventListener("change", () => events++);

    expect(el.checkValidity()).to.be.false;
    expect(el.validity.valueMissing).to.be.true;
    const file = makeFile("report.csv", "text/csv");
    el.files = [file];
    await el.updateComplete;

    expect(events).to.equal(0);
    expect(el.checkValidity()).to.be.true;
    const submitted = new FormData(form).get("upload");
    expect(submitted).to.be.instanceOf(File);
    expect((submitted as File).name).to.equal("report.csv");

    el.setCustomValidity("Rejected by the server.");
    expect(el.validationMessage).to.equal("Rejected by the server.");
    expect(el.checkValidity()).to.be.false;
    el.resetValidity();
    expect(el.checkValidity()).to.be.true;
    // A nullable binding clears the custom error like an empty message.
    el.setCustomValidity("Rejected again.");
    Reflect.apply(el.setCustomValidity, el, [null]);
    expect(el.validity.customError).to.equal(false);
    expect(el.validationMessage).to.equal("");
  });

  it("removes files through the public part and emits native input/change", async () => {
    const el = (await fixture(
      html`<lr-file-input multiple></lr-file-input>`
    )) as LyraFileInput;
    el.files = [makeFile("a.csv", "text/csv"), makeFile("b.csv", "text/csv")];
    await el.updateComplete;
    const events: string[] = [];
    el.addEventListener("input", () => events.push("input"));
    el.addEventListener("change", () => events.push("change"));

    (
      el.shadowRoot!.querySelector(
        '[part~="remove-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;

    expect(el.files.map((file) => file.name)).to.deep.equal(["b.csv"]);
    expect(events).to.deep.equal(["input", "change"]);
  });

  it("inherits a 20px host font at the remove control and its 1em glyph", async () => {
    const el = (await fixture(
      html`<lr-file-input multiple style="font-size: 20px"></lr-file-input>`
    )) as LyraFileInput;
    el.files = [makeFile("a.csv", "text/csv")];
    await el.updateComplete;
    const remove = el.shadowRoot!.querySelector('[part~="remove-button"]') as HTMLButtonElement;
    const glyph = remove.querySelector("svg") as SVGElement;

    expect(getComputedStyle(remove).fontSize).to.equal("20px");
    expect(getComputedStyle(glyph).width).to.equal("20px");
    expect(getComputedStyle(glyph).height).to.equal("20px");
  });

  it("renders label, hint, error, and dropzone chrome on the first SSR-hinted render", async () => {
    const el = (await fixture(html`
      <lr-file-input
        with-label
        with-hint
        label="Documents"
        hint="PDF only"
        error-text="Choose at least one document."
      >
        <span slot="dropzone">Choose documents</span>
      </lr-file-input>
    `)) as LyraFileInput;
    await el.updateComplete;

    expect(
      el.shadowRoot!.querySelector('[part~="form-control-label"]')!.textContent
    ).to.contain("Documents");
    expect(
      el.shadowRoot!.querySelector('[part~="hint"]')!.textContent
    ).to.contain("PDF only");
    expect(
      el.shadowRoot!.querySelector('[part~="error"]')!.textContent
    ).to.contain("Choose at least one document.");
    expect(el.shadowRoot!.querySelector('slot[name="dropzone"]')).to.exist;
    expect(el.shadowRoot!.querySelectorAll('[part~="form-control-label"]').length).to.equal(1);
  });

  it("uses with-error to render and associate rich slotted error content on the first SSR-hinted render", async () => {
    const el = (await fixture(html`
      <lr-file-input with-error>
        <strong slot="error">Choose at least one supporting document.</strong>
      </lr-file-input>
    `)) as LyraFileInput;
    await el.updateComplete;

    const root = el.shadowRoot!;
    const error = root.querySelector<HTMLElement>('[part~="error"]');
    const errorSlot = root.querySelector<HTMLSlotElement>('slot[name="error"]');
    const base = root.querySelector<HTMLElement>('[part~="file-input"]');

    expect(el.withError).to.equal(true);
    expect(
      errorSlot
        ?.assignedElements({ flatten: true })
        .map((element) => element.textContent)
    ).to.deep.equal(["Choose at least one supporting document."]);
    expect(error?.hasAttribute("hidden") ?? true).to.equal(false);
    expect(base?.getAttribute("aria-describedby") ?? null).to.equal(
      "file-input-error"
    );
    expect(base?.getAttribute("aria-invalid") ?? null).to.equal("true");
    await expect(el).to.be.accessible();
  });

  it("reflects dragging while a drag session is active and resets it after drop", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    const dropzone = el.shadowRoot!.querySelector(
      '[part~="dropzone"]'
    ) as HTMLElement;
    dragEnterWith(dropzone, [makeFile("a.csv", "text/csv")]);
    await el.updateComplete;
    expect(el.dragging).to.be.true;
    expect(el.hasAttribute("dragging")).to.be.true;
    expect(el.matches(":state(dragging)")).to.be.true;

    const result = oneEvent(el, "lr-files");
    dropWith(dropzone, [makeFile("a.csv", "text/csv")]);
    await result;
    expect(el.dragging).to.be.false;
    expect(el.hasAttribute("dragging")).to.be.false;
  });

  it("recursively adds files from a dropped folder in multiple mode", async () => {
    const el = (await fixture(
      html`<lr-file-input multiple></lr-file-input>`
    )) as LyraFileInput;
    const dropzone = el.shadowRoot!.querySelector(
      '[part~="dropzone"]'
    ) as HTMLElement;
    const nested = makeFile("nested.csv", "text/csv");
    let read = false;
    const directory = {
      isDirectory: true,
      isFile: false,
      name: "folder",
      createReader: () => ({
        readEntries: (success: (entries: unknown[]) => void) => {
          if (read) success([]);
          else {
            read = true;
            success([
              {
                isDirectory: false,
                isFile: true,
                name: nested.name,
                file: (successFile: (file: File) => void) =>
                  successFile(nested),
              },
            ]);
          }
        },
      }),
    };
    const transfer = {
      files: [] as unknown as FileList,
      items: [{ kind: "file", webkitGetAsEntry: () => directory }],
    };
    const event = new DragEvent("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: transfer });
    const result = oneEvent(el, "lr-files");
    dropzone.dispatchEvent(event);
    await result;

    expect(el.files.map((file) => file.name)).to.deep.equal(["nested.csv"]);
  });
});

it("reports synchronous directory and file-reader failures without accepting a partial folder", async () => {
  const cases = [
    {
      name: "directory-reader",
      entry: {
        isDirectory: true,
        isFile: false,
        name: "unreadable-directory",
        createReader: () => ({
          readEntries: () => { throw new Error("directory read failed"); },
        }),
      },
    },
    {
      name: "file-reader",
      entry: (() => {
        let batch = 0;
        const child = {
          isDirectory: false,
          isFile: true,
          name: "unreadable-file.txt",
          file: () => { throw new Error("file read failed"); },
        };
        return {
          isDirectory: true,
          isFile: false,
          name: "folder-with-unreadable-file",
          createReader: () => ({
            readEntries: (success: (entries: unknown[]) => void) => {
              success(batch++ === 0 ? [child] : []);
            },
          }),
        };
      })(),
    },
  ] as const;

  for (const candidate of cases) {
    const el = await fixture<LyraFileInput>(html`<lr-file-input multiple></lr-file-input>`);
    const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
    const result = oneEvent(el, "lr-files");
    dropEntriesWith(base, [candidate.entry]);
    const event = await result;
    expect(event.detail.files, candidate.name).to.deep.equal([]);
    expect(event.detail.rejected, candidate.name).to.have.length(1);
    expect(event.detail.rejected[0].reason, candidate.name).to.equal("read");
  }
});

it("rejects an over-budget root item list atomically even when it contains no readable folder name", async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input multiple></lr-file-input>`);
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const result = oneEvent(el, "lr-files");
  dropEntriesWith(base, Array.from({ length: 10_001 }, () => null));
  const event = await result;

  expect(event.detail.files).to.deep.equal([]);
  expect(event.detail.rejected).to.have.length(1);
  expect(event.detail.rejected[0].reason).to.equal("limit");
  expect(event.detail.rejected[0].file.name).to.equal("");
});

it("cancels an in-flight folder traversal when the control becomes disabled", async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input multiple></lr-file-input>`);
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  let finishBatch: ((entries: unknown[]) => void) | undefined;
  const directory = {
    isDirectory: true,
    isFile: false,
    name: "pending-folder",
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        finishBatch = success;
      },
    }),
  };
  let emitted = 0;
  el.addEventListener("lr-files", () => emitted++);
  dropEntriesWith(base, [directory]);
  await waitUntil(() => finishBatch !== undefined, "folder reader was not started");

  el.disabled = true;
  finishBatch!([]);
  await el.updateComplete;
  await Promise.resolve();

  expect(el.files).to.deep.equal([]);
  expect(emitted).to.equal(0);
});

it("contains a synthetic dropzone focus delivered during same-task disablement", async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input></lr-file-input>`);
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  let relayed = 0;
  el.addEventListener("focus", () => relayed++);
  el.disabled = true;
  base.dispatchEvent(new FocusEvent("focus"));
  expect(relayed).to.equal(0);
});

it("exposes the native form-association surface", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <label id="picker-label" for="picker">Attachments</label>
      <lr-file-input id="picker" name="attachment" required></lr-file-input>
    </form>
  `);
  const el = form.querySelector<LyraFileInput>("lr-file-input")!;
  expect(el.form === form).to.equal(true);
  expect(el.getForm() === form).to.equal(true);
  expect(el.willValidate).to.equal(true);
  expect([...el.labels].map((node) => (node as Element).id)).to.deep.equal([
    "picker-label",
  ]);

  expect(el.reportValidity()).to.equal(false);
  await el.updateComplete;
  expect(el.validity.valueMissing).to.equal(true);
  expect(el.matches(":state(user-invalid)")).to.equal(true);

  el.files = [makeFile("note.txt", "text/plain")];
  await el.updateComplete;
  expect(el.reportValidity()).to.equal(true);
});

it("marks a blocked native submission attempt as interaction, but never a bare checkValidity() call", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-file-input name="attachment" required></lr-file-input>
    </form>
  `);
  // Defensive only: a truly invalid required control never reaches the `submit` event at all --
  // the platform's interactive validation aborts submission before it is dispatched.
  form.addEventListener("submit", (event) => event.preventDefault());
  const el = form.querySelector<LyraFileInput>("lr-file-input")!;
  await el.updateComplete;

  expect(el.checkValidity(), "checkValidity() itself").to.equal(false);
  expect(
    el.matches(":state(user-invalid)"),
    "a silent checkValidity() must not mark interaction, however invalid the control already is"
  ).to.equal(false);

  form.requestSubmit();
  await el.updateComplete;
  expect(
    el.matches(":state(user-invalid)"),
    "a blocked submission attempt counts as interaction, even though it never calls reportValidity()"
  ).to.equal(true);
});

it("detaches from its form owner when the form property is reassigned", async () => {
  const root = await fixture(html`
    <div>
      <form id="one"></form>
      <form id="two"></form>
      <lr-file-input name="attachment"></lr-file-input>
    </div>
  `);
  const el = root.querySelector<LyraFileInput>("lr-file-input")!;
  const one = root.querySelector<HTMLFormElement>("#one")!;
  expect(el.form === null).to.equal(true);
  el.form = one;
  await el.updateComplete;
  expect(el.form === one).to.equal(true);
  expect(el.getForm() === one).to.equal(true);
  el.form = null;
  await el.updateComplete;
  expect(el.form).to.equal(null);
});

it("clears its own state when the owning form resets", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-file-input
        name="attachment"
        multiple
        accept="text/plain"
      ></lr-file-input>
    </form>
  `);
  const el = form.querySelector<LyraFileInput>("lr-file-input")!;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  setTimeout(() =>
    dropWith(base, [
      makeFile("note.txt", "text/plain"),
      makeFile("image.png", "image/png"),
    ])
  );
  const dropped = await oneEvent(el, "lr-files");
  expect(dropped.detail.rejected.length).to.equal(1);
  await el.updateComplete;
  expect(el.files.length).to.equal(1);
  expect(el.shadowRoot!.textContent).to.contain("image.png");

  form.reset();
  await el.updateComplete;
  expect(el.files).to.deep.equal([]);
  expect(el.shadowRoot!.textContent).to.not.contain("image.png");
  expect(el.matches(":state(user-invalid)")).to.equal(false);
});

it("restores single, multiple, and empty submitted state", async () => {
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input name="attachment" multiple></lr-file-input>`
  );
  const single = makeFile("one.txt", "text/plain");
  el.formStateRestoreCallback(single, "restore");
  await el.updateComplete;
  expect(el.files).to.deep.equal([single]);

  const bundle = new FormData();
  const first = makeFile("first.txt", "text/plain");
  const second = makeFile("second.txt", "text/plain");
  bundle.append("file", first);
  bundle.append("file", second);
  bundle.append("note", "not a file");
  el.formStateRestoreCallback(bundle, "restore");
  await el.updateComplete;
  expect(el.files).to.deep.equal([first, second]);

  el.formStateRestoreCallback(null, "restore");
  await el.updateComplete;
  expect(el.files).to.deep.equal([]);
});

it("captures unnamed multiple files in restoration state while keeping submission null", async () => {
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input multiple></lr-file-input>`
  );
  const internals = (el as unknown as { internals: ElementInternals })
    .internals;
  const calls: Array<{
    value: File | FormData | string | null;
    state?: File | FormData | string | null;
  }> = [];
  Object.defineProperty(internals, "setFormValue", {
    configurable: true,
    value: (
      value: File | FormData | string | null,
      state?: File | FormData | string | null
    ) => {
      calls.push({ value, state });
    },
  });
  const first = makeFile("first.txt", "text/plain");
  const second = makeFile("second.txt", "text/plain");
  try {
    el.files = [first, second];
    const latest = calls.at(-1)!;
    expect(latest.value).to.equal(null);
    expect(latest.state instanceof FormData).to.be.true;
    expect((latest.state as FormData).getAll("file")).to.deep.equal([
      first,
      second,
    ]);

    el.name = "upload";
    expect((calls.at(-1)!.value as FormData).getAll("upload")).to.deep.equal([
      first,
      second,
    ]);
    el.name = null;
    expect(calls.at(-1)!.value).to.equal(null);
    expect((calls.at(-1)!.state as FormData).getAll("file")).to.deep.equal([
      first,
      second,
    ]);
  } finally {
    Reflect.deleteProperty(
      internals as ElementInternals & {
        setFormValue?: ElementInternals["setFormValue"];
      },
      'setFormValue',
    );
  }
});

it("defers multiple form state without an SSR owner document and resynchronizes on connect", async () => {
  const globals = globalThis as typeof globalThis & {
    FormData: typeof FormData;
  };
  const NativeFormData = globals.FormData;
  let ambientConstructions = 0;
  const TrackingFormData = new Proxy(NativeFormData, {
    construct(target, args, newTarget) {
      ambientConstructions++;
      return Reflect.construct(target, args, newTarget);
    },
  }) as typeof FormData;
  const form = document.createElement("form");
  const el = document.createElement("lr-file-input") as LyraFileInput;
  el.multiple = true;
  el.name = "attachment";
  Object.defineProperty(el, "ownerDocument", {
    configurable: true,
    value: undefined,
  });

  try {
    globals.FormData = TrackingFormData;
    expect(() => {
      (
        el as unknown as {
          willUpdate(changed: Map<PropertyKey, unknown>): void;
        }
      ).willUpdate(new Map<PropertyKey, unknown>([["multiple", false]]));
    }).not.to.throw();
    expect(ambientConstructions).to.equal(0);
  } finally {
    globals.FormData = NativeFormData;
    delete (el as unknown as { ownerDocument?: Document }).ownerDocument;
  }

  form.append(el);
  document.body.append(form);
  try {
    await el.updateComplete;
    const first = makeFile("first.txt", "text/plain");
    const second = makeFile("second.txt", "text/plain");
    el.files = [first, second];

    expect(new FormData(form).getAll("attachment")).to.deep.equal([
      first,
      second,
    ]);
  } finally {
    form.remove();
  }
});

it("accepts files and restored form state created in its adopted iframe realm", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input name="attachment" multiple></lr-file-input>`
  );
  const originalCreateObjectUrl = frameWindow.URL.createObjectURL;
  const originalRevokeObjectUrl = frameWindow.URL.revokeObjectURL;
  const createdThumbnails: File[] = [];
  const revokedThumbnails: string[] = [];

  try {
    frameWindow.URL.createObjectURL = ((file: File) => {
      createdThumbnails.push(file);
      return "blob:adopted-file-input";
    }) as typeof URL.createObjectURL;
    frameWindow.URL.revokeObjectURL = ((url: string) => {
      revokedThumbnails.push(url);
    }) as typeof URL.revokeObjectURL;
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;

    const direct = new frameWindow.File(["direct"], "direct.png", {
      type: "image/png",
    });
    el.files = [direct];
    await el.updateComplete;
    expect(el.files.length).to.equal(1);
    expect(el.files[0] === direct).to.be.true;
    expect(createdThumbnails.length).to.equal(1);
    expect(createdThumbnails[0] === direct).to.be.true;
    expect(
      el
        .shadowRoot!.querySelector('img[part="file-image"]')!
        .getAttribute("src")
    ).to.equal("blob:adopted-file-input");

    const first = new frameWindow.File(["first"], "first.txt", {
      type: "text/plain",
    });
    const second = new frameWindow.File(["second"], "second.txt", {
      type: "text/plain",
    });
    const restored = new frameWindow.FormData();
    restored.append("file", first);
    restored.append("file", second);
    restored.append("note", "not a file");
    el.formStateRestoreCallback(restored, "restore");
    await el.updateComplete;
    expect(el.files.length).to.equal(2);
    expect(el.files[0] === first).to.be.true;
    expect(el.files[1] === second).to.be.true;
    expect(revokedThumbnails).to.deep.equal(["blob:adopted-file-input"]);
  } finally {
    el.remove();
    frameWindow.URL.createObjectURL = originalCreateObjectUrl;
    frameWindow.URL.revokeObjectURL = originalRevokeObjectUrl;
    frame.remove();
  }
});

it("creates folder-rejection placeholder files in its adopted owner realm", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input></lr-file-input>`
  );

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
    const result = oneEvent(el, "lr-files");
    const dataTransfer = {
      files: [] as unknown as FileList,
      items: [
        {
          kind: "file",
          webkitGetAsEntry: () => ({ isDirectory: true, name: "photos" }),
        },
      ],
    };
    const drop = new frameWindow.DragEvent("drop", {
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(drop, "dataTransfer", { value: dataTransfer });
    base.dispatchEvent(drop);
    const event = await result;

    expect(event.detail.rejected.length).to.equal(1);
    expect(event.detail.rejected[0].file instanceof frameWindow.File).to.be
      .true;
  } finally {
    el.remove();
    frame.remove();
  }
});

it("rerenders a recreated thumbnail URL after disconnect and reconnect", async () => {
  const originalCreateObjectUrl = window.URL.createObjectURL;
  const originalRevokeObjectUrl = window.URL.revokeObjectURL;
  const revoked: string[] = [];
  let created = 0;
  let el: LyraFileInput | undefined;

  try {
    window.URL.createObjectURL = (() =>
      `blob:reconnected-${++created}`) as typeof URL.createObjectURL;
    window.URL.revokeObjectURL = ((url: string) =>
      revoked.push(url)) as typeof URL.revokeObjectURL;
    el = await fixture<LyraFileInput>(html`<lr-file-input></lr-file-input>`);
    el.files = [makeFile("preview.png", "image/png")];
    await el.updateComplete;
    expect(
      el
        .shadowRoot!.querySelector('img[part="file-image"]')!
        .getAttribute("src")
    ).to.equal("blob:reconnected-1");

    el.remove();
    expect(revoked).to.deep.equal(["blob:reconnected-1"]);
    document.body.append(el);
    await el.updateComplete;

    expect(created).to.equal(2);
    expect(
      el
        .shadowRoot!.querySelector('img[part="file-image"]')!
        .getAttribute("src")
    ).to.equal("blob:reconnected-2");
    el.remove();
    expect(revoked).to.deep.equal(["blob:reconnected-1", "blob:reconnected-2"]);
  } finally {
    el?.remove();
    window.URL.createObjectURL = originalCreateObjectUrl;
    window.URL.revokeObjectURL = originalRevokeObjectUrl;
  }
});

it("does not recreate thumbnail resources for detached file writes and rebuilds them on reconnect", async () => {
  const originalCreateObjectUrl = window.URL.createObjectURL;
  const originalRevokeObjectUrl = window.URL.revokeObjectURL;
  const revoked: string[] = [];
  let created = 0;
  let el: LyraFileInput | undefined;

  try {
    window.URL.createObjectURL = (() =>
      `blob:detached-write-${++created}`) as typeof URL.createObjectURL;
    window.URL.revokeObjectURL = ((url: string) =>
      revoked.push(url)) as typeof URL.revokeObjectURL;
    el = await fixture<LyraFileInput>(html`<lr-file-input></lr-file-input>`);
    el.files = [makeFile("first.png", "image/png")];
    await el.updateComplete;
    expect(created).to.equal(1);

    el.remove();
    expect(revoked).to.deep.equal(["blob:detached-write-1"]);
    el.files = [makeFile("second.png", "image/png")];
    expect(
      created,
      "a detached write owns state without allocating a blob URL"
    ).to.equal(1);

    document.body.append(el);
    await el.updateComplete;
    expect(created).to.equal(2);
    expect(
      el
        .shadowRoot!.querySelector('img[part="file-image"]')!
        .getAttribute("src")
    ).to.equal("blob:detached-write-2");
  } finally {
    el?.remove();
    window.URL.createObjectURL = originalCreateObjectUrl;
    window.URL.revokeObjectURL = originalRevokeObjectUrl;
  }
});

it("waits until first connection to create an adopted owner-realm thumbnail", async () => {
  const oldFrame = document.createElement("iframe");
  document.body.append(oldFrame);
  const oldDocument = oldFrame.contentDocument!;
  const oldWindow = oldFrame.contentWindow!;
  const originalOldCreate = oldWindow.URL.createObjectURL;
  const originalOldRevoke = oldWindow.URL.revokeObjectURL;
  const originalNewCreate = window.URL.createObjectURL;
  const originalNewRevoke = window.URL.revokeObjectURL;
  const oldRevoked: string[] = [];
  const newRevoked: string[] = [];
  let oldCreated = 0;
  let el: LyraFileInput | undefined;

  try {
    oldWindow.URL.createObjectURL = (() => {
      oldCreated += 1;
      return "blob:retired-iframe";
    }) as typeof URL.createObjectURL;
    oldWindow.URL.revokeObjectURL = ((url: string) =>
      oldRevoked.push(url)) as typeof URL.revokeObjectURL;
    window.URL.createObjectURL = (() =>
      "blob:new-owner") as typeof URL.createObjectURL;
    window.URL.revokeObjectURL = ((url: string) =>
      newRevoked.push(url)) as typeof URL.revokeObjectURL;

    el = document.createElement("lr-file-input") as LyraFileInput;
    oldDocument.adoptNode(el);
    const image = new oldWindow.File(["preview"], "preview.png", {
      type: "image/png",
    });
    el.files = [image];
    expect(oldCreated).to.equal(0);
    expect(oldRevoked).to.deep.equal([]);

    document.body.append(document.adoptNode(el));
    oldFrame.remove();
    await el.updateComplete;

    expect(oldRevoked).to.deep.equal([]);
    expect(
      el
        .shadowRoot!.querySelector('img[part="file-image"]')!
        .getAttribute("src")
    ).to.equal("blob:new-owner");
    el.remove();
    expect(newRevoked).to.deep.equal(["blob:new-owner"]);
  } finally {
    el?.remove();
    oldWindow.URL.createObjectURL = originalOldCreate;
    oldWindow.URL.revokeObjectURL = originalOldRevoke;
    window.URL.createObjectURL = originalNewCreate;
    window.URL.revokeObjectURL = originalNewRevoke;
    oldFrame.remove();
  }
});

it("does not open the picker for iframe-realm interactive slotted content after adoption", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input></lr-file-input>`
  );

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    let pickerOpens = 0;
    input.click = () => pickerOpens++;

    const slottedButton = frameDocument.createElement("button");
    slottedButton.textContent = "Help";
    el.append(slottedButton);
    await el.updateComplete;
    slottedButton.click();

    expect(pickerOpens).to.equal(0);
  } finally {
    el.remove();
    frame.remove();
  }
});

it("paints the shared required marker on the label, and lets a consumer retune or suppress it", async () => {
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input label="Attachments" required></lr-file-input>`
  );
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector(
    '[part~="form-control-label"]'
  ) as HTMLElement;
  expect(getComputedStyle(label, "::after").content).to.contain("*");

  // The three knobs the shared sheet publishes are what make the glyph translatable, retunable and
  // suppressible -- a hardcoded `content: ' *'` left a consumer nowhere to say any of that.
  el.style.setProperty("--lr-form-control-required-content", '" (required)"');
  el.style.setProperty("--lr-form-control-required-color", "rgb(1, 2, 3)");
  await el.updateComplete;
  expect(getComputedStyle(label, "::after").content).to.contain("required");
  expect(getComputedStyle(label, "::after").color).to.equal("rgb(1, 2, 3)");

  el.style.setProperty("--lr-form-control-required-content", '""');
  await el.updateComplete;
  expect(
    getComputedStyle(label, "::after").content.replace(/["']/g, "")
  ).to.equal("");
});

it("no longer carries the removed base and label part tokens", async () => {
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input label="Attachments"></lr-file-input>`
  );
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part~="file-input"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll('[part~="form-control-label"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll('[part~="base"]').length).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part~="label"]').length).to.equal(0);
});

it("leaves the required marker off an optional file input", async () => {
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input label="Attachments"></lr-file-input>`
  );
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector(
    '[part~="form-control-label"]'
  ) as HTMLElement;
  expect(getComputedStyle(label, "::after").content).to.not.contain("*");
});

it("bars constraint validation while disabled, natively and in the published states", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input
      label="Attachments"
      name="attachment"
      required
      disabled
    ></lr-file-input>
  `);
  await el.updateComplete;
  // A native `<input required disabled>` matches neither `:valid` nor `:invalid`; publishing
  // `invalid`/`user-invalid` from one is what painted every disabled required field red.
  expect(el.checkValidity(), "a barred control reports no violation").to.equal(
    true
  );
  expect(el.validity.valueMissing).to.equal(false);
  expect(el.matches(":state(invalid)")).to.equal(false);
  expect(el.matches(":state(valid)")).to.equal(false);
  expect(el.matches(":state(required)")).to.equal(true);

  el.disabled = false;
  await el.updateComplete;
  expect(el.checkValidity()).to.equal(false);
  expect(el.validity.valueMissing).to.equal(true);
  expect(el.matches(":state(invalid)")).to.equal(true);
});

it("bars constraint validation while an ancestor fieldset is disabled", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <fieldset disabled>
        <lr-file-input
          label="Attachments"
          name="attachment"
          required
        ></lr-file-input>
      </fieldset>
    </form>
  `);
  const el = form.querySelector<LyraFileInput>("lr-file-input")!;
  await el.updateComplete;
  expect(
    el.validity.valueMissing,
    "fieldset-disabled bars validation exactly like own disabled"
  ).to.equal(false);
  expect(el.matches(":state(invalid)")).to.equal(false);
});

it("emits a cancelable lr-invalid alias whose cancellation cancels the native invalid event", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input
      label="Attachments"
      name="attachment"
      required
    ></lr-file-input>
  `);
  await el.updateComplete;
  const aliases: CustomEvent[] = [];
  const nativePrevented: boolean[] = [];
  el.addEventListener("lr-invalid", (event) =>
    aliases.push(event as CustomEvent)
  );
  // Registered after the alias relay's own constructor-installed `invalid` listener, so it reads
  // the native event exactly as the relay left it.
  el.addEventListener("invalid", (event) =>
    nativePrevented.push(event.defaultPrevented)
  );

  expect(el.checkValidity()).to.equal(false);
  expect(aliases).to.have.lengthOf(1);
  expect(aliases[0]!.cancelable, "lr-invalid is a real veto point").to.equal(
    true
  );
  expect(nativePrevented).to.deep.equal([false]);

  el.addEventListener("lr-invalid", (event) => event.preventDefault(), {
    once: true,
  });
  expect(el.checkValidity()).to.equal(false);
  expect(
    nativePrevented,
    "preventDefault() on lr-invalid suppresses the native validation bubble"
  ).to.deep.equal([false, true]);
});

// --- Defensive guards and edge paths outside the primary behavioral cases above. ---

it("treats a file-shaped value as invalid when a property getter throws mid-check", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const poison = new File(["x"], "poison.txt", { type: "text/plain" });
  Object.defineProperty(poison, "slice", {
    configurable: true,
    get(): unknown {
      throw new Error("boom");
    },
  });
  expect(() => {
    el.files = [poison];
  }).not.to.throw();
  expect(el.files).to.deep.equal([]);
});

it("treats a FormData-shaped value as invalid when a property getter throws mid-check", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const poison = new FormData();
  Object.defineProperty(poison, "values", {
    configurable: true,
    get(): unknown {
      throw new Error("boom");
    },
  });
  expect(() => el.formStateRestoreCallback(poison, "restore")).not.to.throw();
  expect(el.files).to.deep.equal([]);
});

it("clears the name attribute when name is set back to null or empty string", async () => {
  const el = (await fixture(
    html`<lr-file-input name="a"></lr-file-input>`
  )) as LyraFileInput;
  expect(el.getAttribute("name")).to.equal("a");

  el.name = "";
  expect(el.name).to.equal(null);
  expect(el.hasAttribute("name")).to.be.false;

  el.name = "b";
  expect(el.hasAttribute("name")).to.be.true;

  el.name = null;
  expect(el.hasAttribute("name")).to.be.false;
});

it("discards a non-array write to files instead of throwing", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  el.files = "not-an-array" as unknown as File[];
  expect(el.files).to.deep.equal([]);
});

it("trims files to a single entry when multiple flips off while several are selected", async () => {
  const el = (await fixture(
    html`<lr-file-input multiple></lr-file-input>`
  )) as LyraFileInput;
  el.files = [makeFile("a.csv", "text/csv"), makeFile("b.csv", "text/csv")];
  await el.updateComplete;
  expect(el.files.length).to.equal(2);

  el.multiple = false;
  await el.updateComplete;

  expect(el.files.length).to.equal(1);
  expect(el.files[0]!.name).to.equal("a.csv");
});

it("keeps every file when .files binds before .multiple in the same template update", async () => {
  const a = makeFile("a.csv", "text/csv");
  const b = makeFile("b.csv", "text/csv");
  const el = (await fixture(
    html`<lr-file-input .files=${[a, b]} .multiple=${true}></lr-file-input>`
  )) as LyraFileInput;
  await el.updateComplete;
  expect(el.files.map((file) => file.name)).to.deep.equal(["a.csv", "b.csv"]);
});

it("falls back to a null multiple form value when FormData cannot be constructed", async () => {
  const el = (await fixture(
    html`<lr-file-input multiple name="attachment"></lr-file-input>`
  )) as LyraFileInput;
  const globals = globalThis as typeof globalThis & {
    FormData: typeof FormData;
  };
  const NativeFormData = globals.FormData;
  try {
    globals.FormData = undefined as unknown as typeof FormData;
    expect(() => {
      el.files = [makeFile("a.txt", "text/plain")];
    }).not.to.throw();
    expect(el.files.length).to.equal(1);
  } finally {
    globals.FormData = NativeFormData;
  }
});

it("tolerates setCustomValidity() called with a nullish message", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  expect(() =>
    el.setCustomValidity(undefined as unknown as string)
  ).not.to.throw();
  expect(el.validationMessage).to.equal("");
});

it("falls back to globalThis.URL when its owner document has no defaultView", async () => {
  // `document.implementation.createHTMLDocument()` is a genuine, spec-real Document -- unlike an
  // `Object.create(document, ...)` shim, it passes the browser's internal brand checks (a fake
  // shim throws "Illegal invocation" the moment any native Document method runs against it, e.g.
  // from the locale-resolution walk) -- and is never associated with a browsing context, so its
  // `defaultView` is reliably `null`.
  const detachedDocument =
    document.implementation.createHTMLDocument("detached");
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  detachedDocument.body.append(detachedDocument.adoptNode(el));
  try {
    expect(el.ownerDocument.defaultView).to.equal(null);
    const restored = makeFile("restored.txt", "text/plain");
    const state = new FormData();
    state.append("file", restored);
    el.formStateRestoreCallback(state, "restore");
    await el.updateComplete;
    expect(el.files).to.deep.equal([restored]);

    el.files = [makeFile("a.png", "image/png")];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('img[part="file-image"]')).to.exist;
  } finally {
    el.remove();
  }
});

it("tolerates a URL implementation without revokeObjectURL (no-op revoke)", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input></lr-file-input>`
  );
  const originalURL = frameWindow.URL;

  try {
    frameWindow.URL = {
      createObjectURL: () => "blob:no-revoke",
      revokeObjectURL: undefined,
    } as unknown as typeof URL;
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;

    el.files = [new frameWindow.File(["x"], "a.png", { type: "image/png" })];
    await el.updateComplete;
    expect(
      el
        .shadowRoot!.querySelector('img[part="file-image"]')!
        .getAttribute("src")
    ).to.equal("blob:no-revoke");
    expect(() => {
      el.files = [];
    }).not.to.throw();
  } finally {
    el.remove();
    frameWindow.URL = originalURL;
    frame.remove();
  }
});

it("uses a custom acceptedMessage/rejectedMessage override with {count} interpolation", async () => {
  const el = (await fixture(
    html`<lr-file-input
      multiple
      .allowedMimeTypes=${["text/csv"]}
    ></lr-file-input>`
  )) as LyraFileInput;
  el.acceptedMessage = "{count} custom accepted!";
  el.rejectedMessage = "{count} custom rejected!";
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;

  const ev = oneEvent(el, "lr-files");
  dropWith(base, [
    makeFile("ok.csv", "text/csv"),
    makeFile("bad.png", "image/png"),
  ]);
  await ev;
  await el.updateComplete;

  expect(status.textContent).to.equal("1 custom accepted! 1 custom rejected!");
});

it("uses localized outcome defaults only while acceptedMessage/rejectedMessage are absent", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input
      multiple
      .allowedMimeTypes=${["text/csv"]}
      .strings=${{
        fileInputAccepted: "{count} ajout localisé.",
        fileInputRejected: "{count} rejet localisé.",
      }}
    ></lr-file-input>
  `);
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const status = el.shadowRoot!.querySelector('[part="status"]') as HTMLElement;
  const select = async (): Promise<void> => {
    const result = oneEvent(el, "lr-files");
    dropWith(base, [
      makeFile("ok.csv", "text/csv"),
      makeFile("bad.png", "image/png"),
    ]);
    await result;
    await el.updateComplete;
  };

  expect(el.acceptedMessage).to.equal(undefined);
  expect(el.rejectedMessage).to.equal(undefined);
  await select();
  expect(status.textContent).to.equal("1 ajout localisé. 1 rejet localisé.");

  el.acceptedMessage = "{count} file(s) added.";
  el.rejectedMessage = "{count} file(s) rejected.";
  await select();
  expect(status.textContent).to.equal("1 file(s) added. 1 file(s) rejected.");

  el.acceptedMessage = "";
  el.rejectedMessage = "";
  await select();
  expect(status.textContent).to.equal("");

  el.acceptedMessage = undefined;
  el.rejectedMessage = undefined;
  await select();
  expect(status.textContent).to.equal("1 ajout localisé. 1 rejet localisé.");
});

it("ignores dragenter while disabled", async () => {
  const el = (await fixture(
    html`<lr-file-input disabled></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  dragEnterWith(base, [makeFile("a.csv", "text/csv")]);
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("default");
  expect(el.dragging).to.be.false;
});

it('tolerates a dragenter event with no dataTransfer, defaulting drag state to "default"', async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  expect(() =>
    base.dispatchEvent(
      new DragEvent("dragenter", { bubbles: true, cancelable: true })
    )
  ).not.to.throw();
  await el.updateComplete;
  expect(base.getAttribute("data-drag-state")).to.equal("default");
});

it("ignores dragleave while disabled, leaving the browser default action intact", async () => {
  const el = (await fixture(
    html`<lr-file-input disabled></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const ev = new DragEvent("dragleave", { bubbles: true, cancelable: true });
  base.dispatchEvent(ev);
  expect(ev.defaultPrevented).to.be.false;
});

it("skips a dropped-folder child entry that is neither a file nor a directory", async () => {
  const el = (await fixture(
    html`<lr-file-input multiple></lr-file-input>`
  )) as LyraFileInput;
  const dropzone = el.shadowRoot!.querySelector(
    '[part~="dropzone"]'
  ) as HTMLElement;
  const nested = makeFile("nested.csv", "text/csv");
  let read = false;
  const directory = {
    isDirectory: true,
    isFile: false,
    name: "folder",
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        if (read) {
          success([]);
          return;
        }
        read = true;
        success([
          {
            isDirectory: false,
            isFile: true,
            name: nested.name,
            file: (successFile: (file: File) => void) => successFile(nested),
          },
          { isDirectory: false, isFile: false, name: "weird-entry" },
        ]);
      },
    }),
  };
  const transfer = {
    files: [] as unknown as FileList,
    items: [{ kind: "file", webkitGetAsEntry: () => directory }],
  };
  const event = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: transfer });
  const result = oneEvent(el, "lr-files");
  dropzone.dispatchEvent(event);
  await result;

  expect(el.files.map((file) => file.name)).to.deep.equal(["nested.csv"]);
});

it("caps a folder walk before accepting a partial drop or reading another directory batch", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input
      multiple
      .strings=${{
        fileInputRejectedLimit: "{filename}: localized traversal limit.",
      }}
    ></lr-file-input>
  `);
  const dropzone = el.shadowRoot!.querySelector(
    '[part~="dropzone"]'
  ) as HTMLElement;
  const prior = makeFile("kept.csv", "text/csv");
  const direct = makeFile("direct.csv", "text/csv");
  const nested = makeFile("nested.csv", "text/csv");
  el.files = [prior];
  await el.updateComplete;

  let readCalls = 0;
  const directory = {
    isDirectory: true,
    isFile: false,
    name: "large-folder",
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        readCalls++;
        if (readCalls === 1) {
          success([
            {
              isDirectory: false,
              isFile: true,
              name: nested.name,
              file: (successFile: (file: File) => void) => successFile(nested),
            },
            // The root plus these children exceeds the 10,000-entry folder-walk budget.
            ...Array.from({ length: 10_000 }, (_, index) => ({
              isDirectory: false,
              isFile: false,
              name: `ignored-${index}`,
            })),
          ]);
          return;
        }
        success([]);
      },
    }),
  };
  const transfer = {
    files: [direct] as unknown as FileList,
    items: [{ kind: "file", webkitGetAsEntry: () => directory }],
  };
  const event = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: transfer });

  const result = oneEvent(el, "lr-files");
  dropzone.dispatchEvent(event);
  const emitted = await result;
  await el.updateComplete;

  expect(readCalls).to.equal(1);
  expect(emitted.detail.files).to.deep.equal([]);
  expect(
    emitted.detail.rejected.map((item: { reason: string }) => item.reason)
  ).to.deep.equal(["limit"]);
  expect(el.files.map((file) => file.name)).to.deep.equal(["kept.csv"]);
  expect(
    el.shadowRoot!.querySelector('[part="rejection"]')!.textContent
  ).to.contain("large-folder: localized traversal limit.");
  expect(sinkTexts("assertive").at(-1)).to.equal(
    "large-folder: localized traversal limit."
  );
});

it("caps a root folder list before opening any folder reader or accepting a partial drop", async () => {
  const el = (await fixture(
    html`<lr-file-input multiple></lr-file-input>`
  )) as LyraFileInput;
  const dropzone = el.shadowRoot!.querySelector(
    '[part~="dropzone"]'
  ) as HTMLElement;
  const prior = makeFile("kept.csv", "text/csv");
  el.files = [prior];
  await el.updateComplete;

  let readerCalls = 0;
  const folder = {
    isDirectory: true,
    isFile: false,
    name: "root-folder",
    createReader: () => {
      readerCalls++;
      return {
        readEntries: (success: (entries: unknown[]) => void) => success([]),
      };
    },
  };
  const transfer = {
    files: [] as unknown as FileList,
    items: Array.from({ length: 10_001 }, () => ({
      kind: "file",
      webkitGetAsEntry: () => folder,
    })),
  };
  const event = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: transfer });
  const result = oneEvent(el, "lr-files");
  dropzone.dispatchEvent(event);
  const emitted = await result;

  expect(event.defaultPrevented).to.be.true;
  expect(readerCalls).to.equal(0);
  expect(emitted.detail.files).to.deep.equal([]);
  expect(
    emitted.detail.rejected.map((item: { reason: string }) => item.reason)
  ).to.deep.equal(["limit"]);
  expect(emitted.detail.rejected[0].file.name).to.equal("root-folder");
  expect(el.files.map((file) => file.name)).to.deep.equal(["kept.csv"]);
});

it("reports one read rejection and accepts no partial prefix when a folder file callback fails", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input
      multiple
      .strings=${{
        fileInputRejectedRead: "{filename}: localized read failure.",
      }}
    ></lr-file-input>
  `);
  const dropzone = el.shadowRoot!.querySelector(
    '[part~="dropzone"]'
  ) as HTMLElement;
  const prior = makeFile("kept.csv", "text/csv");
  const nested = makeFile("nested.csv", "text/csv");
  el.files = [prior];
  let batch = 0;
  const directory = {
    isDirectory: true,
    isFile: false,
    name: "folder",
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        if (batch++ > 0) return success([]);
        success([
          {
            isDirectory: false,
            isFile: true,
            name: nested.name,
            file: (successFile: (file: File) => void) => successFile(nested),
          },
          {
            isDirectory: false,
            isFile: true,
            name: "broken.csv",
            file: (_success: (file: File) => void, failure: () => void) =>
              failure(),
          },
        ]);
      },
    }),
  };
  const transfer = {
    files: [] as unknown as FileList,
    items: [{ kind: "file", webkitGetAsEntry: () => directory }],
  };
  const drop = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(drop, "dataTransfer", { value: transfer });
  const result = oneEvent(el, "lr-files");
  dropzone.dispatchEvent(drop);
  const emitted = await result;
  await el.updateComplete;

  expect(emitted.detail.files).to.deep.equal([]);
  expect(
    emitted.detail.rejected.map((item: { reason: string }) => item.reason)
  ).to.deep.equal(["read"]);
  expect(el.files.map((file) => file.name)).to.deep.equal(["kept.csv"]);
  expect(
    el.shadowRoot!.querySelector('[part="rejection"]')!.textContent
  ).to.contain("broken.csv: localized read failure.");
  expect(sinkTexts("assertive").at(-1)).to.equal(
    "broken.csv: localized read failure."
  );
});

it("ignores a stale folder read result once a later drop supersedes it before the read resolves", async () => {
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input multiple></lr-file-input>`
  );
  const dropzone = el.shadowRoot!.querySelector(
    '[part~="dropzone"]'
  ) as HTMLElement;
  let deferredResolve: ((entries: unknown[]) => void) | undefined;
  const staleFolder = {
    isDirectory: true,
    isFile: false,
    name: "stale-folder",
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        deferredResolve = success;
      },
    }),
  };
  const staleTransfer = {
    files: [] as unknown as FileList,
    items: [{ kind: "file", webkitGetAsEntry: () => staleFolder }],
  };
  const staleDrop = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(staleDrop, "dataTransfer", { value: staleTransfer });
  dropzone.dispatchEvent(staleDrop);
  expect(typeof deferredResolve).to.equal("function");

  // A second, unrelated drop supersedes the first (bumps dropToken) before its folder read ever
  // settles.
  const freshFile = makeFile("fresh.txt", "text/plain");
  const result = oneEvent(el, "lr-files");
  dropWith(dropzone, [freshFile]);
  const emitted = await result;
  expect(emitted.detail.files.map((file: File) => file.name)).to.deep.equal([
    "fresh.txt",
  ]);

  // Resolving the stale folder read after being superseded must not retroactively add its file.
  const nestedFromStaleFolder = makeFile("should-not-appear.txt", "text/plain");
  deferredResolve?.([
    {
      isDirectory: false,
      isFile: true,
      name: nestedFromStaleFolder.name,
      file: (successFile: (file: File) => void) => successFile(nestedFromStaleFolder),
    },
  ]);
  await el.updateComplete;

  expect(el.files.map((file) => file.name)).to.deep.equal(["fresh.txt"]);
});

it("rejects restored FormData state once entry traversal exceeds the bounded 10,000-entry ceiling", async () => {
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input multiple></lr-file-input>`
  );
  const bundle = new FormData();
  for (let i = 0; i <= 10_000; i++) {
    bundle.append("file", makeFile(`f${i}.txt`, "text/plain"));
  }
  el.formStateRestoreCallback(bundle, "restore");
  await el.updateComplete;

  expect(el.files).to.deep.equal([]);
});

it("reports one read rejection when a directory reader fails", async () => {
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input multiple></lr-file-input>`
  );
  const dropzone = el.shadowRoot!.querySelector(
    '[part~="dropzone"]'
  ) as HTMLElement;
  const directory = {
    isDirectory: true,
    isFile: false,
    name: "broken-folder",
    createReader: () => ({
      readEntries: (
        _success: (entries: unknown[]) => void,
        failure: () => void
      ) => failure(),
    }),
  };
  const transfer = {
    files: [] as unknown as FileList,
    items: [{ kind: "file", webkitGetAsEntry: () => directory }],
  };
  const drop = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(drop, "dataTransfer", { value: transfer });
  const result = oneEvent(el, "lr-files");
  dropzone.dispatchEvent(drop);
  const emitted = await result;

  expect(emitted.detail.files).to.deep.equal([]);
  expect(
    emitted.detail.rejected.map((item: { reason: string }) => item.reason)
  ).to.deep.equal(["read"]);
  expect(el.files).to.deep.equal([]);
});

it("publishes deeply frozen selection snapshots", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input multiple accept="text/csv"></lr-file-input>
  `);
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const result = oneEvent(el, "lr-files");
  dropWith(base, [
    makeFile("ok.csv", "text/csv"),
    makeFile("bad.png", "image/png"),
  ]);
  const emitted = await result;

  expect(Object.isFrozen(emitted.detail)).to.be.true;
  expect(Object.isFrozen(emitted.detail.files)).to.be.true;
  expect(Object.isFrozen(emitted.detail.rejected)).to.be.true;
  expect(Object.isFrozen(emitted.detail.rejected[0])).to.be.true;
  expect(() =>
    (emitted.detail.files as File[]).push(makeFile("later.csv", "text/csv"))
  ).to.throw(TypeError);
  expect(el.files.map((file) => file.name)).to.deep.equal(["ok.csv"]);
});

it("tolerates a drop event with no dataTransfer at all", async () => {
  const el = (await fixture(
    html`<lr-file-input multiple></lr-file-input>`
  )) as LyraFileInput;
  const dropzone = el.shadowRoot!.querySelector(
    '[part~="dropzone"]'
  ) as HTMLElement;
  let fired = false;
  el.addEventListener("lr-files", () => (fired = true));
  expect(() =>
    dropzone.dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true })
    )
  ).not.to.throw();
  // wait-reason: asserting a bare drop never emits lr-files
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(fired).to.be.false;
});

it("discards a dropped-folder resolution that arrives after the host became disabled mid-read", async () => {
  const el = (await fixture(
    html`<lr-file-input multiple></lr-file-input>`
  )) as LyraFileInput;
  const dropzone = el.shadowRoot!.querySelector(
    '[part~="dropzone"]'
  ) as HTMLElement;
  const nested = makeFile("nested.csv", "text/csv");
  let readCalls = 0;
  const directory = {
    isDirectory: true,
    isFile: false,
    name: "folder",
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        readCalls++;
        // Resolve asynchronously so there is a window to disable the host mid-read, and signal
        // "no more entries" on the second call so the recursive reader batch actually terminates.
        if (readCalls > 1) {
          setTimeout(() => success([]));
          return;
        }
        setTimeout(() =>
          success([
            {
              isDirectory: false,
              isFile: true,
              name: nested.name,
              file: (successFile: (file: File) => void) => successFile(nested),
            },
          ])
        );
      },
    }),
  };
  const transfer = {
    files: [] as unknown as FileList,
    items: [{ kind: "file", webkitGetAsEntry: () => directory }],
  };
  const event = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: transfer });
  let fired = false;
  el.addEventListener("lr-files", () => (fired = true));
  dropzone.dispatchEvent(event);
  el.disabled = true;
  // wait-reason: asserting a late folder resolution is discarded after disable
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(fired).to.be.false;
  expect(readCalls).to.equal(1);
  expect(el.files).to.deep.equal([]);
});

it("discards a folder file that resolves after the host becomes disabled", async () => {
  const el = (await fixture(
    html`<lr-file-input multiple></lr-file-input>`
  )) as LyraFileInput;
  const dropzone = el.shadowRoot!.querySelector(
    '[part~="dropzone"]'
  ) as HTMLElement;
  const nested = makeFile("late.csv", "text/csv");
  let resolveFile: ((file: File) => void) | undefined;
  let readCalls = 0;
  const directory = {
    isDirectory: true,
    isFile: false,
    name: "folder",
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        readCalls++;
        if (readCalls === 1) {
          success([
            {
              isDirectory: false,
              isFile: true,
              name: nested.name,
              file: (successFile: (file: File) => void) => {
                resolveFile = successFile;
              },
            },
          ]);
          return;
        }
        success([]);
      },
    }),
  };
  const transfer = {
    files: [] as unknown as FileList,
    items: [{ kind: "file", webkitGetAsEntry: () => directory }],
  };
  const event = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: transfer });
  let emissions = 0;
  el.addEventListener("lr-files", () => emissions++);
  dropzone.dispatchEvent(event);
  await waitUntil(
    () => resolveFile !== undefined,
    "the folder file reader was never called",
    { timeout: 2000 }
  );

  el.disabled = true;
  resolveFile!(nested);
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(event.defaultPrevented).to.be.true;
  expect(emissions).to.equal(0);
  expect(el.files.length).to.equal(0);
});

it("falls back to globalThis.File for a folder-rejection placeholder when its owner realm has no File constructor", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const el = await fixture<LyraFileInput>(
    html`<lr-file-input></lr-file-input>`
  );
  const originalFile = frameWindow.File;

  try {
    frameWindow.File = undefined as unknown as typeof File;
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;

    const result = oneEvent(el, "lr-files");
    const dataTransfer = {
      files: [] as unknown as FileList,
      items: [
        {
          kind: "file",
          webkitGetAsEntry: () => ({ isDirectory: true, name: "photos" }),
        },
      ],
    };
    const drop = new frameWindow.DragEvent("drop", {
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(drop, "dataTransfer", { value: dataTransfer });
    base.dispatchEvent(drop);
    const event = await result;
    expect(event.detail.rejected.length).to.equal(1);
    expect(event.detail.rejected[0].file instanceof File).to.be.true;
  } finally {
    el.remove();
    frameWindow.File = originalFile;
    frame.remove();
  }
});

it("tolerates a paste event with no clipboardData", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  let fired = false;
  el.addEventListener("lr-files", () => (fired = true));
  expect(() =>
    base.dispatchEvent(new Event("paste", { bubbles: true, cancelable: true }))
  ).not.to.throw();
  expect(fired).to.be.false;
});

it("tolerates a native file input change event whose files is unexpectedly nullish", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  Object.defineProperty(input, "files", {
    configurable: true,
    value: undefined,
  });
  let fired = false;
  el.addEventListener("lr-files", () => (fired = true));
  expect(() =>
    input.dispatchEvent(new Event("change", { bubbles: true }))
  ).not.to.throw();
  expect(fired).to.be.false;
});

it("contains the native picker change and publishes one committed host event sequence", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  const transfer = new DataTransfer();
  transfer.items.add(makeFile("picked.csv", "text/csv"));
  input.files = transfer.files;
  const events: string[] = [];
  el.addEventListener("input", () => events.push("input"));
  el.addEventListener("change", (event) => {
    events.push(
      event.composedPath()[0] === input ? "leaked-native-change" : "change"
    );
  });
  el.addEventListener("lr-files", () => events.push("lr-files"));
  const result = oneEvent(el, "lr-files");
  input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  const ev = await result;
  expect(ev.detail.files[0].name).to.equal("picked.csv");
  expect(input.value).to.equal("");
  expect(events).to.deep.equal(["input", "change", "lr-files"]);
});

it("ignores a native file-picker change event with no files selected (e.g. cancelled)", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  let fired = false;
  el.addEventListener("lr-files", () => (fired = true));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  expect(fired).to.be.false;
});

it('opens the picker on the legacy "Spacebar" key name for older browsers', async () => {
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
      key: "Spacebar",
      bubbles: true,
      cancelable: true,
    })
  );
  expect(clicks).to.equal(1);
});

it("opens the picker when clicking the dropzone background, not the base button or slotted content", async () => {
  const el = (await fixture(
    html`<lr-file-input></lr-file-input>`
  )) as LyraFileInput;
  const dropzoneContent = el.shadowRoot!.querySelector(
    ".dropzone-content"
  ) as HTMLElement;
  const input = el.shadowRoot!.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement;
  let clicks = 0;
  input.addEventListener("click", () => clicks++);
  dropzoneContent.click();
  expect(clicks).to.equal(1);
});

it("removeFile() guards against a stale/out-of-range index and against disabled state", async () => {
  const el = (await fixture(
    html`<lr-file-input multiple></lr-file-input>`
  )) as LyraFileInput;
  el.files = [makeFile("a.csv", "text/csv")];
  await el.updateComplete;
  const privateEl = el as unknown as { removeFile(index: number, file: File): void };
  const only = el.files[0]!;

  expect(() => privateEl.removeFile(-1, only)).not.to.throw();
  expect(() => privateEl.removeFile(5, only)).not.to.throw();
  expect(el.files.length).to.equal(1);

  el.disabled = true;
  await el.updateComplete;
  privateEl.removeFile(0, only);
  expect(
    el.files.length,
    "disabled must block removeFile even when called directly"
  ).to.equal(1);
});

it("scales the whole dropzone with size, leaving the default tier byte-identical", async () => {
  const read = (el: LyraFileInput, selector: string) =>
    getComputedStyle(el.shadowRoot!.querySelector(selector) as HTMLElement);

  const medium = (await fixture(html`
    <lr-file-input label="Files" hint="Any format"></lr-file-input>
  `)) as LyraFileInput;
  const large = (await fixture(html`
    <lr-file-input size="xl" label="Files" hint="Any format"></lr-file-input>
  `)) as LyraFileInput;

  // The "m" tier IS the pre-existing rendering: 0.875rem dropzone text, 1.25rem icon, 1rem padding,
  // 0.8125rem hint.
  expect(read(medium, '[part~="file-input"]').fontSize).to.equal("14px");
  expect(read(medium, '[part~="file-input"]').paddingTop).to.equal("16px");
  expect(read(medium, '[part="dropzone-icon"]').fontSize).to.equal("20px");
  expect(read(medium, '[part="hint"]').fontSize).to.equal("13px");

  const biggerFont = (selector: string) =>
    parseFloat(read(large, selector).fontSize) >
    parseFloat(read(medium, selector).fontSize);
  expect(biggerFont('[part~="file-input"]'), "dropzone text scales").to.equal(true);
  expect(
    biggerFont(".dropzone-content"),
    "dropzone content text scales"
  ).to.equal(true);
  expect(biggerFont('[part="dropzone-icon"]'), "dropzone icon scales").to.equal(
    true
  );
  expect(biggerFont('[part="hint"]'), "hint text scales").to.equal(true);
  expect(
    parseFloat(read(large, '[part~="file-input"]').paddingTop),
    "dropzone padding scales"
  ).to.be.greaterThan(parseFloat(read(medium, '[part~="file-input"]').paddingTop));

  const small = (await fixture(html`
    <lr-file-input size="s" label="Files" hint="Any format"></lr-file-input>
  `)) as LyraFileInput;
  expect(
    parseFloat(read(small, '[part~="file-input"]').fontSize),
    "the small tier shrinks the dropzone text"
  ).to.be.lessThan(parseFloat(read(medium, '[part~="file-input"]').fontSize));
});

// `validators` is a `wa-file-input` parity member. Before 9.0.0 it was declared and read by
// nothing, so a migrating consumer's `.validators = [...]` typechecked, assigned, and silently
// never ran. It now implements the same contract `lr-date-input`/`lr-combobox` do.
describe("lr-file-input custom validators", () => {
  it("runs a function/object-validate validator through every result shape", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;

    el.validators = [() => true];
    expect(el.checkValidity(), "a true result passes").to.be.true;

    el.validators = [() => "Explicit message"];
    expect(el.checkValidity()).to.be.false;
    expect(el.validity.customError).to.be.true;
    expect(el.validationMessage).to.equal("Explicit message");

    el.validators = [() => false];
    expect(el.checkValidity()).to.be.false;
    expect(el.validity.customError).to.be.true;
    expect(el.validationMessage.length).to.be.greaterThan(0);

    el.validators = [() => ({ typeMismatch: true })];
    expect(el.checkValidity()).to.be.false;
    expect(el.validity.typeMismatch).to.be.true;

    el.validators = [
      () => {
        throw new Error("boom");
      },
    ];
    expect(el.checkValidity(), "a thrown validator fails closed").to.be.false;
    expect(el.validity.customError).to.be.true;

    el.validators = [{ validate: () => "Object-shaped validator message" }];
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("Object-shaped validator message");

    el.validators = [];
    expect(el.checkValidity(), "clearing the array clears the violation").to.be
      .true;
  });

  it("receives the live files array and keeps the intrinsic required constraint ahead of a passing validator", async () => {
    const el = (await fixture(
      html`<lr-file-input required></lr-file-input>`
    )) as LyraFileInput;
    await el.updateComplete;
    const seen: File[][] = [];
    el.validators = [
      (value) => {
        seen.push(value);
        return true;
      },
    ];

    expect(el.checkValidity(), "an empty required dropzone still fails").to.be
      .false;
    expect(el.validity.valueMissing).to.be.true;

    const file = makeFile("report.csv", "text/csv");
    el.files = [file];
    await el.updateComplete;
    expect(el.checkValidity()).to.be.true;
    expect(seen.at(-1)?.map((entry) => entry.name)).to.deep.equal([
      "report.csv",
    ]);

    el.validators = [() => "Not that file"];
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("Not that file");
  });

  it("supports an object checkValidity() validator, mapping invalidKeys and revalidating through observedAttributes", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    let allowed = false;
    el.validators = [
      {
        observedAttributes: ["data-external-flag"],
        checkValidity: () =>
          allowed
            ? { isValid: true, invalidKeys: [], message: "" }
            : {
                isValid: false,
                invalidKeys: [
                  "typeMismatch",
                  "not-a-real-key",
                ] as unknown as Exclude<keyof ValidityState, "valid">[],
                message: "The upload service rejected this file",
              },
      },
    ];
    await el.updateComplete;

    expect(
      el.validity.typeMismatch,
      "validity ran without an explicit checkValidity() call"
    ).to.be.true;
    expect(el.validationMessage).to.equal(
      "The upload service rejected this file"
    );

    allowed = true;
    const priv = el as unknown as { validityRevision: number };
    const revisionBefore = priv.validityRevision;
    el.setAttribute("data-external-flag", "go");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(
      priv.validityRevision,
      "the MutationObserver-driven revalidation ran"
    ).to.be.greaterThan(revisionBefore);
    expect(
      el.validity.typeMismatch,
      "revalidated without an explicit checkValidity() call"
    ).to.be.false;
  });

  it("falls back through checkValidity()'s own message to the validator's static or function message, and synthesizes customError when invalidKeys maps to nothing", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;

    el.validators = [
      {
        checkValidity: () => ({ isValid: false, invalidKeys: [], message: "" }),
        message: "Static object message",
      },
    ];
    expect(el.checkValidity()).to.be.false;
    expect(
      el.validity.customError,
      "no mapped invalidKeys synthesizes customError"
    ).to.be.true;
    expect(el.validationMessage).to.equal("Static object message");

    el.validators = [
      {
        checkValidity: () => ({ isValid: false, invalidKeys: [], message: "" }),
        message: () => "Function-derived object message",
      },
    ];
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("Function-derived object message");

    el.validators = [
      {
        checkValidity: () => ({
          isValid: false,
          invalidKeys: ["customError"] as unknown as Exclude<
            keyof ValidityState,
            "valid"
          >[],
          message: "",
        }),
      },
    ];
    expect(el.checkValidity()).to.be.false;
    expect(
      el.validationMessage.length,
      "falls back to the localized default"
    ).to.be.greaterThan(0);
  });

  it("localizes the generic validator failure message through a .strings override", async () => {
    const el = (await fixture(html`
      <lr-file-input
        .strings=${{ valueInvalid: "Fichier refusé." }}
      ></lr-file-input>
    `)) as LyraFileInput;
    el.validators = [() => false];
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("Fichier refusé.");
  });

  it("ignores a validator whose observedAttributes getter throws, and disconnects an observer whose observe() throws", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    el.validators = [
      {
        get observedAttributes(): string[] {
          throw new Error("boom");
        },
        checkValidity: () => ({ isValid: true, invalidKeys: [], message: "" }),
      },
    ];
    await el.updateComplete;
    expect(el.checkValidity()).to.be.true;

    const originalObserve = MutationObserver.prototype.observe;
    const originalDisconnect = MutationObserver.prototype.disconnect;
    let disconnectCalls = 0;
    MutationObserver.prototype.observe = function () {
      throw new Error("forced failure for coverage");
    };
    MutationObserver.prototype.disconnect = function (...args: []) {
      disconnectCalls += 1;
      return originalDisconnect.apply(this, args);
    };
    try {
      el.validators = [
        {
          observedAttributes: ["data-flag"],
          checkValidity: () => ({
            isValid: true,
            invalidKeys: [],
            message: "",
          }),
        },
      ];
      await el.updateComplete;
    } finally {
      MutationObserver.prototype.observe = originalObserve;
      MutationObserver.prototype.disconnect = originalDisconnect;
    }
    expect(
      disconnectCalls,
      "a failed observe() triggers a disconnect() cleanup"
    ).to.be.greaterThan(0);
  });

  it("contains hostile validator collections, proxies, observed-attribute lists, and result objects", async () => {
    const el = await fixture<LyraFileInput>(
      html`<lr-file-input></lr-file-input>`
    );
    const hostileCollection = new Proxy<LyraFileInput["validators"]>(
      [() => true],
      {
        get(target, property, receiver) {
          if (property === Symbol.iterator)
            throw new Error("hostile validator collection");
          return Reflect.get(target, property, receiver);
        },
      }
    );
    el.validators = hostileCollection;
    await el.updateComplete;
    expect(
      el.checkValidity(),
      "an unreadable validator collection fails closed"
    ).to.be.false;
    expect(el.validity.customError).to.be.true;

    const hostileValidator = new Proxy(
      {},
      {
        has(): never {
          throw new Error("hostile validator shape");
        },
      }
    ) as LyraFileInput["validators"][number];
    el.validators = [hostileValidator];
    await el.updateComplete;
    expect(el.checkValidity(), "a validator proxy trap fails closed").to.be
      .false;
    expect(el.validity.customError).to.be.true;

    const observedAttributes = new Proxy<string[]>(["data-external-flag"], {
      get(target, property, receiver) {
        if (property === Symbol.iterator)
          throw new Error("hostile observed-attribute list");
        return Reflect.get(target, property, receiver);
      },
    });
    el.validators = [
      {
        observedAttributes,
        checkValidity: () => ({ isValid: true, invalidKeys: [], message: "" }),
      },
    ];
    await el.updateComplete;
    expect(
      el.checkValidity(),
      "observer setup skips an unreadable attribute list"
    ).to.be.true;

    const flags = new Proxy<ValidityStateFlags>(
      { typeMismatch: true },
      {
        ownKeys(): never {
          throw new Error("result must not be enumerated");
        },
      }
    );
    el.validators = [() => flags];
    await el.updateComplete;
    expect(
      el.checkValidity(),
      "known flags are copied through a bounded key vocabulary"
    ).to.be.false;
    expect(el.validity.typeMismatch).to.be.true;

    const unreadableFlags = new Proxy<ValidityStateFlags>(
      { customError: true },
      {
        get(): never {
          throw new Error("hostile result");
        },
      }
    );
    el.validators = [() => unreadableFlags];
    await el.updateComplete;
    expect(el.checkValidity(), "an unreadable result fails closed").to.be.false;
    expect(el.validity.customError).to.be.true;
  });

  it("bars configured validators while disabled, exactly like the intrinsic constraint", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    el.validators = [() => "Always invalid"];
    expect(el.checkValidity()).to.be.false;

    el.disabled = true;
    await el.updateComplete;
    expect(el.checkValidity(), "a barred control reports no violation at all")
      .to.be.true;

    el.disabled = false;
    await el.updateComplete;
    expect(el.checkValidity()).to.be.false;
  });

  it("stops observing validator attributes once disconnected, and resumes on reconnect", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    el.validators = [
      {
        observedAttributes: ["data-external-flag"],
        checkValidity: () => ({ isValid: true, invalidKeys: [], message: "" }),
      },
    ];
    await el.updateComplete;
    const priv = el as unknown as {
      validityRevision: number;
      disposeValidatorObserver?: unknown;
    };
    expect(priv.disposeValidatorObserver === undefined).to.equal(false);

    const parent = el.parentElement!;
    el.remove();
    expect(priv.disposeValidatorObserver === undefined).to.equal(true);
    const revisionBefore = priv.validityRevision;
    el.setAttribute("data-external-flag", "go");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(priv.validityRevision, "a detached host observes nothing").to.equal(
      revisionBefore
    );

    parent.append(el);
    await el.updateComplete;
    expect(
      priv.disposeValidatorObserver === undefined,
      "reconnect rebuilds the observer"
    ).to.equal(false);
    el.setAttribute("data-external-flag", "again");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(priv.validityRevision).to.be.greaterThan(revisionBefore);
  });

  it("keeps a setCustomValidity() error and a form reset working alongside validators", async () => {
    const el = (await fixture(
      html`<lr-file-input></lr-file-input>`
    )) as LyraFileInput;
    el.setCustomValidity("Server said no");
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.equal("Server said no");

    el.validators = [() => true];
    expect(
      el.checkValidity(),
      "a passing validator does not clear a custom error"
    ).to.be.false;

    el.setCustomValidity("");
    expect(el.checkValidity()).to.be.true;
  });
});

it("fills a host stretched to a definite block size by an absolutely positioned ancestor", async () => {
  // An unlabelled full-area drop target gives the complete allocation to its dropzone.
  const wrapper = (await fixture(html`
    <div style="position: relative; inline-size: 300px; block-size: 400px;">
      <lr-file-input style="position: absolute; inset: 0;"></lr-file-input>
    </div>
  `)) as HTMLDivElement;
  const el = wrapper.querySelector("lr-file-input") as LyraFileInput;
  await el.updateComplete;
  const wrapperRect = wrapper.getBoundingClientRect();
  const formControl = el.shadowRoot!.querySelector(
    '[part="form-control"]'
  ) as HTMLElement;
  const dropzone = el.shadowRoot!.querySelector(".dropzone") as HTMLElement;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  expect(
    formControl.getBoundingClientRect().height,
    "form-control"
  ).to.be.closeTo(wrapperRect.height, 1);
  expect(dropzone.getBoundingClientRect().height, "dropzone").to.be.closeTo(
    wrapperRect.height,
    1
  );
  expect(base.getBoundingClientRect().height, "dropzone button").to.be.closeTo(
    wrapperRect.height,
    1
  );
});

it("keeps a labelled dropzone inside a definite-height host instead of overflowing it", async () => {
  // The label and hint share the allocation with the growing dropzone.
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="position: relative; inline-size: 400px; block-size: 500px">
      <lr-file-input
        label="Attach evidence"
        hint="PDF or PNG"
        style="position: absolute; inset: 0"
      ></lr-file-input>
    </div>
  `);
  const el = wrapper.querySelector<LyraFileInput>("lr-file-input")!;
  await el.updateComplete;

  const formControl = el.shadowRoot!.querySelector<HTMLElement>('[part="form-control"]')!;
  expect(
    formControl.getBoundingClientRect().height,
    "label + hint + dropzone stay within the host"
  ).to.be.at.most(el.getBoundingClientRect().height + 1);
  for (const part of ['dropzone', 'hint']) {
    const rect = el.shadowRoot!.querySelector(`[part="${part}"]`)!.getBoundingClientRect();
    expect(rect.bottom, `${part} stays within the host`).to.be.at.most(el.getBoundingClientRect().bottom + 1);
  }
});

it("leaves an ordinary auto-height host content-sized", async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input></lr-file-input>`);
  await el.updateComplete;

  const dropzone = el.shadowRoot!.querySelector<HTMLElement>('[part="dropzone"]')!;
  expect(
    dropzone.getBoundingClientRect().height,
    "still the intrinsic band, not stretched to the viewport"
  ).to.be.lessThan(300);
});

it("fails a folder drop atomically when a legacy file-system API throws synchronously", async () => {
  const cases = [
    {
      name: "file callback",
      entry: {
        isDirectory: true,
        isFile: false,
        name: "file-callback-folder",
        createReader: () => {
          let batch = 0;
          return {
            readEntries: (success: (entries: unknown[]) => void) =>
              success(
                batch++ === 0
                  ? [
                      {
                        isDirectory: false,
                        isFile: true,
                        name: "unreadable.txt",
                        file: (): never => {
                          throw new Error("synchronous file() failure");
                        },
                      },
                    ]
                  : []
              ),
          };
        },
      },
    },
    {
      name: "directory batch",
      entry: {
        isDirectory: true,
        isFile: false,
        name: "batch-folder",
        createReader: () => ({
          readEntries: (): never => {
            throw new Error("synchronous readEntries() failure");
          },
        }),
      },
    },
    {
      name: "reader construction",
      entry: {
        isDirectory: true,
        isFile: false,
        name: "reader-folder",
        createReader: (): never => {
          throw new Error("synchronous createReader() failure");
        },
      },
    },
  ] as const;

  for (const testCase of cases) {
    const el = await fixture<LyraFileInput>(
      html`<lr-file-input multiple></lr-file-input>`
    );
    const dropzone = el.shadowRoot!.querySelector(
      '[part~="dropzone"]'
    ) as HTMLElement;
    const transfer = {
      files: [] as unknown as FileList,
      items: [
        {
          kind: "file",
          webkitGetAsEntry: () => testCase.entry,
        },
      ],
    };
    const event = new DragEvent("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: transfer });
    const result = oneEvent(el, "lr-files");

    dropzone.dispatchEvent(event);
    const emitted = await result;

    expect(event.defaultPrevented, testCase.name).to.be.true;
    expect(emitted.detail.files.length, testCase.name).to.equal(0);
    expect(
      emitted.detail.rejected.map((item: { reason: string }) => item.reason),
      testCase.name
    ).to.deep.equal(["read"]);
    expect(el.files.length, testCase.name).to.equal(0);
  }
});

it("maps a malformed object-validator result to the localized generic failure", async () => {
  const el = await fixture<LyraFileInput>(html`
    <lr-file-input
      .strings=${{ valueInvalid: "Upload policy unavailable." }}
    ></lr-file-input>
  `);
  el.validators = [
    {
      checkValidity: () => ({
        isValid: false,
        invalidKeys: null as unknown as Exclude<
          keyof ValidityState,
          "valid"
        >[],
        message: 42 as unknown as string,
      }),
    },
  ];

  expect(el.checkValidity()).to.be.false;
  expect(el.validity.customError).to.be.true;
  expect(el.validationMessage).to.equal("Upload policy unavailable.");
});

describe("aria-describedby forwarding", () => {
  it('resolves host description ids onto the inner role="button" dropzone control', async () => {
    const wrapper = (await fixture(html`
      <div>
        <span id="upload-policy">Files are scanned before upload.</span>
        <lr-file-input aria-describedby="upload-policy"></lr-file-input>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-file-input") as LyraFileInput;
    const description = wrapper.querySelector("#upload-policy")!;
    const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement & {
      ariaDescribedByElements?: Element[] | null;
    };

    if (Reflect.has(base, "ariaDescribedByElements")) {
      const ids = (base.ariaDescribedByElements ?? []).map((element) => element);
      expect(ids).to.include(description);
    } else {
      expect(base.getAttribute("aria-describedby")).to.contain("upload-policy");
    }
  });
});

it('draws selected-file rows in the subtle border tier while the dropzone stays control-grade', async () => {
  const wrapper = (await fixture(html`
    <div data-lr-theme-scope style="--lr-theme-color-surface-border-subtle: rgb(1, 2, 3); --lr-theme-color-surface-border: rgb(7, 8, 9)">
      <lr-file-input multiple></lr-file-input>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-file-input') as LyraFileInput;
  const base = el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  const result = oneEvent(el, 'lr-files');
  dropWith(base, [makeFile('a.csv', 'text/csv')]);
  await result;
  await el.updateComplete;

  const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="file"]');
  expect(row === null, 'file row missing').to.be.false;
  expect(getComputedStyle(row!).borderTopColor).to.equal('rgb(1, 2, 3)');
  // The dashed dropzone edge is the drop target's only boundary, so it keeps the control grade.
  await waitUntil(
    () => getComputedStyle(base).borderTopColor === 'rgb(7, 8, 9)',
    'the resting dropzone border left the control-grade --lr-color-border',
  );
});

it('ignores retired compact inputs and isolates small-size overrides from other tiers', async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input label="Attachments"></lr-file-input>`);
  const baseline = fileInputBaseChrome(el);
  el.setAttribute('compact', '');
  Reflect.set(el, 'compact', true);
  el.requestUpdate();
  await el.updateComplete;
  expect(fileInputBaseChrome(el)).to.deep.equal(baseline);
  const overrides = '--lr-file-input-compact-padding: 3px; --lr-file-input-compact-gap: 7px; --lr-file-input-compact-font-size: 9px; --lr-file-input-dropzone-padding: 17px; --lr-file-input-dropzone-font-size: 19px; --lr-file-input-gap: 11px';
  el.setAttribute('style', overrides);
  for (const size of ['s', 'small', 'm', 'medium', undefined] as const) {
    if (size === undefined) el.removeAttribute('size');
    else el.size = size;
    await el.updateComplete;
    const small = size === 's' || size === 'small';
    expect(fileInputBaseChrome(el).paddingTop).to.equal(small ? '3px' : '17px');
    expect(fileInputBaseChrome(el).fontSize).to.equal(small ? '9px' : '19px');
    expect(getComputedStyle(el.shadowRoot!.querySelector('.dropzone-content')!).gap).to.equal(small ? '7px' : '11px');
  }
});

expectStaleAttribute('lr-file-input', 'accessible-label');

function dropRealFolderWith(el: HTMLElement, name: string, children: File[] = []): void {
  let read = false;
  const directory = {
    isDirectory: true,
    isFile: false,
    name,
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        if (read) success([]);
        else {
          read = true;
          success(children.map((child) => ({
            isDirectory: false,
            isFile: true,
            name: child.name,
            file: (ok: (file: File) => void) => ok(child),
          })));
        }
      },
    }),
  };
  const transfer = {
    files: [new File([], name)] as unknown as FileList,
    items: [{ kind: "file", webkitGetAsEntry: () => directory }],
  };
  const event = new DragEvent("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: transfer });
  el.dispatchEvent(event);
}

describe("review remediation", () => {
  const dropzoneOf = (el: LyraFileInput): HTMLElement =>
    el.shadowRoot!.querySelector('[part~="dropzone"]') as HTMLElement;

  it("does not list the pseudo-file a real folder drop puts in dataTransfer.files", async () => {
    const el = (await fixture(html`<lr-file-input multiple></lr-file-input>`)) as LyraFileInput;
    const result = oneEvent(el, "lr-files");
    dropRealFolderWith(dropzoneOf(el), "folder", [makeFile("nested.csv", "text/csv")]);
    const detail = (await result).detail as { files: File[]; rejected: unknown[] };
    expect(detail.files.map((file) => file.name)).to.deep.equal(["nested.csv"]);
    expect(detail.rejected).to.deep.equal([]);
    expect(el.files.map((file) => file.name)).to.deep.equal(["nested.csv"]);
  });

  it("reports a dropped folder only as a rejection while not multiple", async () => {
    const el = (await fixture(html`<lr-file-input></lr-file-input>`)) as LyraFileInput;
    const result = oneEvent(el, "lr-files");
    dropRealFolderWith(dropzoneOf(el), "My Folder");
    const detail = (await result).detail as { files: File[]; rejected: Array<{ reason: string }> };
    expect(detail.files).to.deep.equal([]);
    expect(detail.rejected.map((entry) => entry.reason)).to.deep.equal(["directory"]);
    expect(el.files).to.deep.equal([]);
  });

  it("moves keyboard focus to a neighbouring remove button, then the dropzone, when a file is removed", async () => {
    const el = (await fixture(html`
      <lr-file-input multiple .files=${[makeFile("a.csv", "text/csv"), makeFile("b.csv", "text/csv")]}></lr-file-input>
    `)) as LyraFileInput;
    const removeButtons = (): HTMLButtonElement[] =>
      [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="remove-button"]')];
    await focusByKeyboard(removeButtons()[1]!);
    await sendKeys({ press: "Enter" });
    await waitUntil(() => el.shadowRoot!.activeElement === removeButtons()[0]);
    await sendKeys({ press: "Enter" });
    await waitUntil(() => el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part~="file-input"]'));
    expect(el.files).to.deep.equal([]);
  });

  it("re-runs validators and form data only when a different value is assigned", async () => {
    let runs = 0;
    const el = (await fixture(html`<lr-file-input multiple></lr-file-input>`)) as LyraFileInput;
    el.validators = [() => { runs += 1; }];
    const files = [makeFile("a.txt", "text/plain")];
    const mimeTypes = ["text/plain"];
    el.files = files;
    el.allowedMimeTypes = mimeTypes;
    el.forbiddenMimeTypes = mimeTypes;
    await el.updateComplete;
    const before = runs;
    el.files = files;
    el.allowedMimeTypes = mimeTypes;
    el.forbiddenMimeTypes = mimeTypes;
    expect(el.isUpdatePending).to.equal(false);
    expect(runs).to.equal(before);
  });

  it("keeps the dropzone named when the host aria-label is explicitly empty", async () => {
    const el = (await fixture(html`<lr-file-input aria-label=""></lr-file-input>`)) as LyraFileInput;
    expect(el.shadowRoot!.querySelector('[part~="file-input"]')!.getAttribute("aria-label")).to.equal(
      "Drop files here or click to browse",
    );
  });
});

it('rejects a spoofed File restore before creating a thumbnail or form state', async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input name="upload"></lr-file-input>`);
  const fake = {
    [Symbol.toStringTag]: 'File', name: 'pretend.png', lastModified: 0,
    size: 0, type: 'image/png', slice: Blob.prototype.slice,
  } as unknown as File;
  expect(() => el.formStateRestoreCallback(fake, 'restore')).to.not.throw();
  expect(el.files.length).to.equal(0);
});

it("paints file rows from --lr-file-input-file-bg/-border-color", async () => {
  const el = (await fixture(
    html`<lr-file-input style="--lr-file-input-file-bg: rgb(1, 2, 3); --lr-file-input-file-border-color: rgb(4, 5, 6)"></lr-file-input>`
  )) as LyraFileInput;
  el.files = [makeFile("a.csv", "text/csv")];
  await el.updateComplete;
  const row = getComputedStyle(el.shadowRoot!.querySelector('[part="file"]')!);
  expect([row.backgroundColor, row.borderTopColor]).to.deep.equal(["rgb(1, 2, 3)", "rgb(4, 5, 6)"]);
});

it("a remove click ignores a row whose file was replaced after render", async () => {
  const el = (await fixture(html`<lr-file-input multiple></lr-file-input>`)) as LyraFileInput;
  const a = makeFile("a.csv", "text/csv"), b = makeFile("b.csv", "text/csv");
  el.files = [a, b];
  await el.updateComplete;
  const button = el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="remove-button"]')[0]!;
  el.files = [b];
  button.click();
  expect(el.files.map((file) => file.name)).to.deep.equal(["b.csv"]);
});

it("turning multiple off with several files held keeps the first and emits the value events", async () => {
  const el = (await fixture(html`<lr-file-input multiple></lr-file-input>`)) as LyraFileInput;
  el.files = [makeFile("a.csv", "text/csv"), makeFile("b.csv", "text/csv")];
  await el.updateComplete;
  const changed = oneEvent(el, "lr-change");
  el.multiple = false;
  const event = (await changed) as CustomEvent<{ value: readonly File[] }>;
  expect(event.detail.value.map((file) => file.name)).to.deep.equal(["a.csv"]);
  expect(el.files.length).to.equal(1);
});

describe("lr-file-input without-announcements", () => {
  const zone = (el: LyraFileInput) => el.shadowRoot!.querySelector('[part~="file-input"]') as HTMLElement;
  /** Drops onto a separate, unflagged input and waits for both of its announcements, so anything
   *  the flagged input queued earlier has had the same chance to land. */
  async function flush(marker: string): Promise<void> {
    const control = await fixture<LyraFileInput>(html`<lr-file-input accept=".png" multiple accepted-message=${`${marker} accepted`}></lr-file-input>`);
    dropWith(zone(control), [makeFile(`${marker}.png`, "image/png"), makeFile(`${marker}-skip.txt`, "text/plain")]);
    await waitUntil(() => sinkTexts("polite").some((text) => text.includes(`${marker} accepted`)), "the control polite announcement lands");
    await waitUntil(() => sinkTexts("assertive").some((text) => text.includes(`${marker}-skip.txt`)), "the control assertive announcement lands");
  }

  it("suppresses both outcome announcements and keeps the detail, value and visible status", async () => {
    const el = await fixture<LyraFileInput>(html`<lr-file-input without-announcements accept=".png" multiple accepted-message="hushed {count} accepted"></lr-file-input>`);
    expect(el.withoutAnnouncements).to.equal(true);
    const result = oneEvent(el, "lr-files");
    dropWith(zone(el), [makeFile("hushed-ok.png", "image/png"), makeFile("hushed-bad.txt", "text/plain")]);
    const detail = (await result).detail as { files: File[]; rejected: { file: File }[] };
    expect([detail.files.map((f) => f.name), detail.rejected.map((r) => r.file.name)]).to.deep.equal([["hushed-ok.png"], ["hushed-bad.txt"]]);
    expect(el.files.map((f) => f.name)).to.deep.equal(["hushed-ok.png"]);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="rejection"]').length).to.equal(1);
    await flush("hushed-ctl");
    expect(sinkTexts("polite").filter((text) => text.includes("hushed ")).length, "no polite outcome").to.equal(0);
    expect(sinkTexts("assertive").filter((text) => text.includes("hushed-bad")).length, "no assertive outcome").to.equal(0);
  });

  it("keeps the drag instruction, and unset or cleared it announces the outcome", async () => {
    const el = await fixture<LyraFileInput>(html`<lr-file-input without-announcements accept=".png" .strings=${{ dropzoneReleaseToAdd: "Hushed: release to add." }}></lr-file-input>`);
    dragEnterWith(zone(el), [makeFile("drag.png", "image/png")]);
    await el.updateComplete;
    await waitUntil(() => sinkTexts("polite").includes("Hushed: release to add."), "the drag instruction is announced");
    dragLeave(zone(el));
    const plain = await fixture<LyraFileInput>(html`<lr-file-input accept=".png"></lr-file-input>`);
    expect([plain.withoutAnnouncements, plain.hasAttribute("without-announcements")]).to.deep.equal([false, false]);
    el.withoutAnnouncements = false;
    await el.updateComplete;
    dropWith(zone(el), [makeFile("loud-again.txt", "text/plain")]);
    await waitUntil(() => sinkTexts("assertive").some((text) => text.includes("loud-again.txt")), "clearing the flag restores announcements");
  });
});

it("places the label in an inline-start column with label-placement=\"start\" and keeps it above by default", async () => {
  const geometry = async (placement: string | null, width: number) => {
    const wrapper = await fixture<HTMLElement>(placement
      ? html`<div style="inline-size: ${width}px"><lr-file-input label="Attachments" hint="PDF only" label-placement=${placement}></lr-file-input></div>`
      : html`<div style="inline-size: ${width}px"><lr-file-input label="Attachments" hint="PDF only"></lr-file-input></div>`);
    const el = wrapper.querySelector("lr-file-input") as LyraFileInput;
    await el.updateComplete;
    const root = el.shadowRoot!;
    const label = root.querySelector('[part~="form-control-label"]')!.getBoundingClientRect();
    const field = root.querySelector('[part="dropzone"]')!.getBoundingClientRect();
    const hint = root.querySelector('[part="hint"]')!.getBoundingClientRect();
    return { el, beside: label.right <= field.left + 1 && label.top < field.bottom, hintUnderField: Math.abs(hint.left + parseFloat(getComputedStyle(root.querySelector('[part="hint"]')!).paddingInlineStart) - field.left) < 2 };
  };
  const start = await geometry("start", 640);
  expect(start.el.labelPlacement).to.equal("start");
  expect([start.beside, start.hintUnderField]).to.deep.equal([true, true]);
  expect((await geometry("start", 200)).beside, "collapses above the field when narrow").to.equal(false);
  const unset = await geometry(null, 640);
  expect([unset.el.labelPlacement, unset.beside]).to.deep.equal(["top", false]);
});

describe("relative paths of dropped folder files", () => {
  type FakeEntry = Record<string, unknown>;
  const fileEntry = (file: File): FakeEntry => ({
    isDirectory: false, isFile: true, name: file.name,
    // A browser-like virtual root that the reported path must not depend on.
    fullPath: `/virtual-root/${file.name}`,
    file: (success: (value: File) => void) => success(file),
  });
  const directoryEntry = (name: string, children: FakeEntry[]): FakeEntry => {
    let read = false;
    return {
      isDirectory: true, isFile: false, name,
      createReader: () => ({
        readEntries: (success: (entries: FakeEntry[]) => void) => {
          success(read ? [] : children);
          read = true;
        },
      }),
    };
  };

  it("reports each traversed file's path from the drop root without touching the File or form value", async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-file-input multiple name="upload"></lr-file-input></form>`);
    const el = form.querySelector("lr-file-input") as LyraFileInput;
    const top = makeFile("top.csv", "text/csv");
    const deep = makeFile("deep.csv", "text/csv");
    const sibling = makeFile("other.csv", "text/csv");
    const loose = makeFile("loose.csv", "text/csv");
    const transfer = {
      files: [loose] as unknown as FileList,
      items: [
        { kind: "file", webkitGetAsEntry: () => directoryEntry("photos", [fileEntry(top), directoryEntry("2024", [fileEntry(deep)])]) },
        { kind: "file", webkitGetAsEntry: () => directoryEntry("docs", [fileEntry(sibling)]) },
        { kind: "file", webkitGetAsEntry: () => fileEntry(loose) },
      ],
    };
    const event = new DragEvent("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: transfer });
    const result = oneEvent(el, "lr-files");
    el.shadowRoot!.querySelector<HTMLElement>('[part~="dropzone"]')!.dispatchEvent(event);
    const { detail } = await result;

    const paths = (files: readonly File[]) => files.map((file) => [file.name, el.relativePathOf(file)]);
    expect(paths(detail.files)).to.deep.equal([
      ["loose.csv", ""],
      ["top.csv", "photos/top.csv"],
      ["other.csv", "docs/other.csv"],
      ["deep.csv", "photos/2024/deep.csv"],
    ]);
    expect(paths(el.files)).to.deep.equal(paths(detail.files));
    expect([el.files[3] === deep, deep.name, deep.webkitRelativePath]).to.deep.equal([true, "deep.csv", ""]);
    const submitted = new FormData(form).getAll("upload") as File[];
    expect([submitted.length, submitted.map((file) => file.name).join()]).to.deep.equal([4, "loose.csv,top.csv,other.csv,deep.csv"]);
  });

  it("reports an empty path for a loose file and for a non-File value", async () => {
    const el = (await fixture(html`<lr-file-input></lr-file-input>`)) as LyraFileInput;
    const file = makeFile("a.csv", "text/csv");
    expect(el.relativePathOf(file)).to.equal("");
    expect(el.relativePathOf({ name: "fake", webkitRelativePath: "x/fake" } as unknown as File)).to.equal("");
  });

  it("reads the path of a test environment's substitute File and of a File from another realm", async () => {
    const el = (await fixture(html`<lr-file-input></lr-file-input>`)) as LyraFileInput;
    // The shape happy-dom and jsdom File objects present: own fields, Object prototype, no brand.
    const substitute = {
      name: "beach.jpg", size: 3, type: "image/jpeg", lastModified: 0, webkitRelativePath: "photos/beach.jpg",
      slice: () => new Blob(), arrayBuffer: async () => new ArrayBuffer(3), stream: () => new Blob().stream(), text: async () => "",
    };
    expect(Object.prototype.toString.call(substitute)).to.equal("[object Object]");
    expect(el.relativePathOf(substitute as unknown as File)).to.equal("photos/beach.jpg");
    expect(el.relativePathOf({ ...substitute, arrayBuffer: undefined, stream: undefined } as unknown as File)).to.equal("");
    expect(el.relativePathOf({ ...substitute, size: "3" } as unknown as File)).to.equal("");
    expect(el.relativePathOf(null as unknown as File)).to.equal("");
    expect(el.relativePathOf("photos/beach.jpg" as unknown as File)).to.equal("");
    const frame = document.createElement("iframe");
    document.body.append(frame);
    try {
      const ForeignFile = (frame.contentWindow as unknown as { File: typeof File }).File;
      const foreign = new ForeignFile(["x"], "foreign.txt");
      Object.defineProperty(foreign, "webkitRelativePath", { value: "dir/foreign.txt" });
      expect(el.relativePathOf(foreign)).to.equal("dir/foreign.txt");
    } finally {
      frame.remove();
    }
    // A substitute never enters the form value: only real files of a recognized realm do.
    el.files = [substitute as unknown as File];
    expect(el.files.length).to.equal(0);
  });
});
