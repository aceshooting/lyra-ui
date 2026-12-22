import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-file-input.js';
import { LyraFileInput } from '../../lr-file-input.js';
import { suppressNativeFileChooser, makeFile, dropWith, dragEnterWith } from '../../../../test/file-input-fixtures.js';

before(() => window.addEventListener("click", suppressNativeFileChooser, true));

after(() => window.removeEventListener("click", suppressNativeFileChooser, true));

expectLocaleFallback('ar-EG', ['fileInputAccepted', 'fileInputDefaultLabel', 'fileInputRejected', 'fileInputRejectedType', 'removeWithContext']);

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
    getComputedStyle(label, '::after').content.split('/')[0]!.replace(/["']/g, '').trim(),
  ).to.equal('');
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

expectStaleAttribute('lr-file-input', 'accessible-label');
