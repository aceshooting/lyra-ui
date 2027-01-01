import { sinkTexts } from '../../../../test/announcements.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-file-input.js';
import { LyraFileInput } from '../../lr-file-input.js';
import { suppressNativeFileChooser, makeFile, dropWith } from '../../../../test/file-input-fixtures.js';

before(() => window.addEventListener("click", suppressNativeFileChooser, true));

after(() => window.removeEventListener("click", suppressNativeFileChooser, true));

expectLocaleFallback('ar-EG', ['fileInputAccepted', 'fileInputDefaultLabel', 'fileInputRejected', 'fileInputRejectedType', 'removeWithContext']);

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

async function pendingFolderFile(el: LyraFileInput) {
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
  dropzone.dispatchEvent(event);
  await waitUntil(
    () => resolveFile !== undefined,
    "the folder file reader was never called",
    { timeout: 2000 }
  );

  expect(event.defaultPrevented).to.be.true;
  return async () => {
    resolveFile!(nested);
    // wait-reason: let the reader and its selection callback finish before checking for late events.
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
}

it('discards a folder file that resolves after the host becomes disabled', async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input multiple></lr-file-input>`);
  let emissions = 0;
  el.addEventListener('lr-files', () => emissions++);
  const finish = await pendingFolderFile(el);
  el.disabled = true;
  await finish();

  expect(emissions).to.equal(0);
  expect(el.files.length).to.equal(0);
});

it('finishes a folder drop when directory still permits multiple files', async () => {
  const el = await fixture<LyraFileInput>(html`<lr-file-input multiple directory></lr-file-input>`);
  const finish = await pendingFolderFile(el);
  el.multiple = false;
  await el.updateComplete;
  await finish();

  expect(el.files.map(file => file.name)).to.deep.equal(['late.csv']);
});

it('keeps the single file picked after leaving folder mode when an older folder read finishes', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-file-input multiple name="upload"></lr-file-input></form>`);
  const el = form.querySelector('lr-file-input')!;
  const finish = await pendingFolderFile(el);
  el.multiple = false;
  await el.updateComplete;

  const input = el.shadowRoot!.querySelector<HTMLInputElement>('input[type="file"]')!;
  const selection = new DataTransfer();
  selection.items.add(makeFile('picked.csv', 'text/csv'));
  const events: string[] = [];
  el.addEventListener('lr-files', event => events.push(event.detail.files[0]!.name));
  input.files = selection.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.files[0]?.name).to.equal('picked.csv');
  await finish();

  expect((new FormData(form).get('upload') as File).name).to.equal('picked.csv');
  expect(el.files.map(file => file.name)).to.deep.equal(['picked.csv']);
  expect(events).to.deep.equal(['picked.csv']);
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
  // A browser sends both events, and `input` crosses the shadow boundary.
  input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  expect(events, "no input before the selection is committed").to.deep.equal([]);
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

it("turning multiple or directory off with several files held trims silently without emitting value events", async () => {
  for (const prop of ["multiple", "directory"] as const) {
    const el = (await fixture(
      prop === "multiple"
        ? html`<lr-file-input multiple></lr-file-input>`
        : html`<lr-file-input directory></lr-file-input>`
    )) as LyraFileInput;
    el.files = [makeFile("a.csv", "text/csv"), makeFile("b.csv", "text/csv")];
    await el.updateComplete;
    const fired: string[] = [];
    for (const name of ["input", "lr-input", "change", "lr-change"]) {
      el.addEventListener(name, () => fired.push(name));
    }
    el[prop] = false;
    await el.updateComplete;
    expect(el.files.map((file) => file.name)).to.deep.equal(["a.csv"]);
    expect(fired, `programmatic ${prop} = false emits no user value events`).to.deep.equal([]);
  }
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

it("accepts populated files writes without throwing when ownerDocument is absent (SSR shim)", () => {
  const el = document.createElement("lr-file-input") as LyraFileInput;
  Object.defineProperty(el, "ownerDocument", { configurable: true, value: undefined });
  const sample = makeFile("report.csv", "text/csv");
  el.files = [sample];
  expect(el.fileCount).to.equal(1);
  expect(el.files.map((file) => file.name)).to.deep.equal(["report.csv"]);
  expect(el.relativePathOf(sample)).to.equal("");
});
