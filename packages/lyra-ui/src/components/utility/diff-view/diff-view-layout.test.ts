import { adoptedClipboardProbe } from '../../../../test/contracts/adopted-clipboard.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, aTimeout, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-diff-view.js';
import type { LyraDiffView } from '../../lr-diff-view.js';
import type { LyraDiffOp } from './diff-line-diff.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { stubClipboard } from '../../../../test/clipboard.js';

expectLocaleFallback('ar', ['diffViewHiddenLines', 'diffViewLabel']);

describe("lr-diff-view", () => {
  it("normalizes unsupported layout attributes and untyped property writes", async () => {
    const el = (await fixture(
      html`<lr-diff-view
        layout="columns"
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(el.layout).to.equal("unified");
    expect(el.getAttribute("layout")).to.equal("unified");

    el.layout = "split";
    await el.updateComplete;
    (el as unknown as Record<string, unknown>)["layout"] = "columns";
    await el.updateComplete;
    expect(el.layout).to.equal("unified");
    expect(el.getAttribute("layout")).to.equal("unified");
    const hasSide = el.shadowRoot!.querySelector('[part="side"]') !== null;
    expect(hasSide).to.equal(false);
  });

  it("renders the localized size fallback instead of diffing past maxLines", async () => {
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${"a\nb\nc"}
        .newText=${"a\nb\nd"}
        .maxLines=${2}
        .strings=${{ diffViewTooLarge: "Diff trop grande" }}
      ></lr-diff-view>`
    )) as LyraDiffView;

    expect(
      el.shadowRoot!.querySelector('[part="limit"]')!.textContent
    ).to.equal("Diff trop grande");
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(0);
  });

  it("renders the English size fallback with no locale registered", async () => {
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${"a\nb\nc"}
        .newText=${"a\nb\nd"}
        .maxLines=${2}
      ></lr-diff-view>`
    )) as LyraDiffView;

    expect(
      el.shadowRoot!.querySelector('[part="limit"]')!.textContent
    ).to.equal("Diff is too large to display.");
  });

  it("defaults maxLines to 5000 and leaves ordinary diffs unchanged", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"a\nb"} .newText=${"a\nc"}></lr-diff-view>`
    )) as LyraDiffView;

    expect(el.maxLines).to.equal(5000);
    expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(
      0
    );
    expect(el.shadowRoot!.querySelectorAll('[part="line"]')).to.have.length(3);
  });

  it("represents an empty document as zero lines while preserving real trailing newlines", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => Promise.resolve(),
    });
    try {
      const empty = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${""}
          .newText=${""}
        ></lr-diff-view>`
      )) as LyraDiffView;
      expect(
        empty.shadowRoot!.querySelectorAll('[part="line"]').length
      ).to.equal(0);
      const copied = oneEvent(empty, "lr-copy");
      (
        empty.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      const event = await copied;
      expect(event.detail).to.deep.equal({ ok: true, text: "" });
      expect(Object.isFrozen(event.detail)).to.equal(true);
    } finally {
      restoreClipboard();
    }

    const addition = (await fixture(
      html`<lr-diff-view
        layout="split"
        .oldText=${""}
        .newText=${"line"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(
      addition.shadowRoot!.querySelectorAll('[data-type="remove"]').length
    ).to.equal(0);
    expect(
      addition.shadowRoot!.querySelectorAll('[data-type="add"]').length
    ).to.equal(1);

    const trailing = (await fixture(
      html`<lr-diff-view
        .oldText=${"line"}
        .newText=${"line\n"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const types = [
      ...trailing.shadowRoot!.querySelectorAll('[part="line"]'),
    ].map((line) => line.getAttribute("data-type"));
    expect(types).to.deep.equal(["equal", "add"]);
  });

  it("rejects aggregate character and comparison work beyond the hard resource budget", async () => {
    const long = "x".repeat(500_001);
    const characterLimited = (await fixture(
      html`<lr-diff-view .oldText=${long} .newText=${long}></lr-diff-view>`
    )) as LyraDiffView;
    expect(
      characterLimited.shadowRoot!.querySelectorAll('[part="limit"]').length
    ).to.equal(1);

    const oldText = Array.from(
      { length: 2001 },
      (_, index) => `old-${index}`
    ).join("\n");
    const newText = Array.from(
      { length: 2000 },
      (_, index) => `new-${index}`
    ).join("\n");
    const workLimited = (await fixture(
      html`<lr-diff-view
        .oldText=${oldText}
        .newText=${newText}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(
      workLimited.shadowRoot!.querySelectorAll('[part="limit"]').length
    ).to.equal(1);
    expect(
      workLimited.shadowRoot!.querySelectorAll('[part="line"]').length
    ).to.equal(0);
  });

  it("diffs two long files that differ in one line instead of refusing them", async () => {
    const lines = Array.from({ length: 2500 }, (_, index) => `line-${index}`);
    const edited = lines.slice();
    edited[1200] = "edited";
    const el = (await fixture(
      html`<lr-diff-view
        .oldText=${lines.join("\n")}
        .newText=${edited.join("\n")}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const count = (selector: string): number =>
      el.shadowRoot!.querySelectorAll(selector).length;
    expect(count('[part="limit"]')).to.equal(0);
    expect(count('[part="line"]')).to.equal(2501);
    expect(count('[part="line"][data-type="remove"]')).to.equal(1);
    expect(count('[part="line"][data-type="add"]')).to.equal(1);
  });

  it("marks added and removed lines with insertion and deletion semantics", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"a\nb"} .newText=${"a\nc"}></lr-diff-view>`
    )) as LyraDiffView;
    const line = (type: string): Element =>
      el.shadowRoot!.querySelector(`[part="line"][data-type="${type}"]`)!;
    expect(line("remove").querySelector("del")?.textContent).to.equal("- b");
    expect(line("add").querySelector("ins")?.textContent).to.equal("+ c");
    expect(line("equal").querySelector("ins, del") === null).to.equal(true);
    expect(getComputedStyle(line("add").querySelector("ins")!).textDecorationLine).to.equal("none");
  });

  it("enforces the default ceiling and accepts explicit Infinity as the documented opt-out", async () => {
    const oversized = Array.from(
      { length: 5001 },
      (_, index) => `line-${index}`
    ).join("\n");
    const limited = (await fixture(
      html`<lr-diff-view
        .oldText=${""}
        .newText=${oversized}
        .strings=${{ diffViewTooLarge: "Too large" }}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(
      limited.shadowRoot!.querySelector('[part="limit"]')!.textContent
    ).to.equal("Too large");

    const unbounded = (await fixture(
      html`<lr-diff-view
        .oldText=${"a\nb\nc"}
        .newText=${"a\nb\nd"}
        .maxLines=${Number.POSITIVE_INFINITY}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(
      unbounded.shadowRoot!.querySelectorAll('[part="limit"]').length
    ).to.equal(0);
    expect(
      unbounded.shadowRoot!.querySelectorAll('[part="line"]').length
    ).to.be.greaterThan(0);
  });

  it("renders interleaved add/remove/equal lines, not all-removed-then-all-added", async () => {
    const el = (await fixture(html`
      <lr-diff-view
        .oldText=${"a\nb\nc\nd\ne"}
        .newText=${"a\nb\nX\nd\ne"}
      ></lr-diff-view>
    `)) as LyraDiffView;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
    const types = lines.map((l) => l.getAttribute("data-type"));
    expect(types).to.deep.equal([
      "equal",
      "equal",
      "remove",
      "add",
      "equal",
      "equal",
    ]);
  });

  it("renders no copy button by default, one when copyable is set", async () => {
    const plain = (await fixture(
      html`<lr-diff-view .oldText=${"a"} .newText=${"b"}></lr-diff-view>`
    )) as LyraDiffView;
    expect(plain.shadowRoot!.querySelector('[part="copy-button"]') == null).to
      .be.true;
    const withCopy = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    expect(withCopy.shadowRoot!.querySelector('[part="copy-button"]')).to.exist;
  });

  it("is accessible", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"a"} .newText=${"b"}></lr-diff-view>`
    )) as LyraDiffView;
    await expect(el).to.be.accessible();
  });

  it('localizes the copy-button aria-label via this.localize(), not a hardcoded "diff" suffix', async () => {
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
        .strings=${{ copyDiff: "Copier la diff" }}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const button = el.shadowRoot!.querySelector(
      '[part="copy-button"]'
    ) as HTMLButtonElement;
    expect(button.getAttribute("aria-label")).to.equal("Copier la diff");
  });

  it('defaults to English "Copy diff" when no strings override is set', async () => {
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const button = el.shadowRoot!.querySelector(
      '[part="copy-button"]'
    ) as HTMLButtonElement;
    expect(button.getAttribute("aria-label")).to.equal("Copy diff");
  });

  it("keeps the copy button in view while the diff scrolls, in the component font", async () => {
    const rows = Array.from({ length: 60 }, (_, index) => `row ${index}`).join("\n");
    const el = (await fixture(
      html`<lr-diff-view copyable max-height="8rem" .oldText=${""} .newText=${rows}></lr-diff-view>`
    )) as LyraDiffView;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="copy-button"]')!;
    base.scrollTop = 300;
    await el.updateComplete;
    const baseBox = base.getBoundingClientRect();
    const buttonBox = button.getBoundingClientRect();
    expect(buttonBox.top).to.be.at.least(baseBox.top);
    expect(buttonBox.bottom).to.be.at.most(baseBox.bottom);
    expect(getComputedStyle(button).fontFamily).to.equal(getComputedStyle(base).fontFamily);
  });

  it("paints the copy-button hover treatment under a real pointer", async () => {
    const el = await fixture<LyraDiffView>(html`
      <lr-diff-view data-lr-theme-scope
        copyable
        style="--lr-color-brand: rgb(1, 2, 3)"
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>
    `);
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="copy-button"]')!;
    button.scrollIntoView({ block: "center" });
    const rect = button.getBoundingClientRect();
    try {
      await sendMouse({
        type: "move",
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
      await waitUntil(
        () => getComputedStyle(button).borderColor === "rgb(1, 2, 3)",
        "the diff copy-button hover border never painted"
      );
    } finally {
      await resetMouse();
    }
  });

  it("reports a synchronous clipboard failure without falsely confirming success", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText(): Promise<void> {
        throw new Error("synchronous clipboard failure");
      },
    });
    try {
      const el = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${"a"}
          .newText=${"b"}
        ></lr-diff-view>`
      )) as LyraDiffView;
      let events = 0;
      let errors = 0;
      let failure:
        | { ok: false; text: string; reason: string; error: unknown }
        | undefined;
      el.addEventListener("lr-copy", () => events++);
      el.addEventListener("lr-error", () => errors++);
      el.addEventListener("lr-copy-error", (event) => {
        failure = (event as CustomEvent<typeof failure>).detail;
      });

      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(
        () =>
          el
            .shadowRoot!.querySelector('[part="copy-button"]')!
            .textContent!.trim() === "Copy failed"
      );

      expect(events).to.equal(0);
      expect(errors).to.equal(0);
      expect(failure).to.include({
        ok: false,
        text: "- a\n+ b",
        reason: "failed",
      });
      expect(Object.isFrozen(failure)).to.equal(true);
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy failed");
    } finally {
      restoreClipboard();
    }
  });

  it("reports an unavailable Clipboard API as unsupported", async () => {
    const restoreClipboard = stubClipboard(navigator, undefined);
    try {
      const el = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${"a"}
          .newText=${"b"}
        ></lr-diff-view>`
      )) as LyraDiffView;
      let reason = "";
      el.addEventListener("lr-copy-error", (event) => {
        reason = (event as CustomEvent<{ reason: string }>).detail.reason;
      });

      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(() => reason !== "");

      expect(reason).to.equal("unsupported");
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy failed");
    } finally {
      restoreClipboard();
    }
  });

  it("reports permission rejection as denied and localizes the visible and announced failure", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () =>
        Promise.reject(new DOMException("denied", "NotAllowedError")),
    });
    try {
      const el = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${"a"}
          .newText=${"b"}
          .strings=${{ copyFailed: "Échec de la copie" }}
        ></lr-diff-view>`
      )) as LyraDiffView;
      let reason = "";
      el.addEventListener("lr-copy-error", (event) => {
        reason = (event as CustomEvent<{ reason: string }>).detail.reason;
      });

      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(
        () =>
          el
            .shadowRoot!.querySelector('[part="copy-button"]')!
            .textContent!.trim() === "Échec de la copie"
      );

      const announcement =
        document.querySelector('[data-lr-live-region="polite"]')?.textContent ??
        "";
      expect(reason).to.equal("denied");
      expect(announcement).to.contain("Échec de la copie");
    } finally {
      restoreClipboard();
    }
  });

  it("waits for clipboard success before entering the copied state", async () => {
    let resolveWrite: (() => void) | undefined;
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => new Promise<void>((resolve) => (resolveWrite = resolve)),
    });
    try {
      const el = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${"a"}
          .newText=${"b"}
        ></lr-diff-view>`
      )) as LyraDiffView;
      const button = el.shadowRoot!.querySelector(
        '[part="copy-button"]'
      ) as HTMLButtonElement;

      button.click();
      await Promise.resolve();
      expect(button.textContent!.trim()).to.equal("Copy");

      resolveWrite?.();
      await waitUntil(() => button.textContent!.trim() === "Copied!");
      expect(button.textContent!.trim()).to.equal("Copied!");
    } finally {
      resolveWrite?.();
      restoreClipboard();
    }
  });

  it("ignores a successful clipboard outcome after the compared text changes", async () => {
    let resolveWrite: (() => void) | undefined;
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => new Promise<void>((resolve) => (resolveWrite = resolve)),
    });
    try {
      const el = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${"a"}
          .newText=${"b"}
        ></lr-diff-view>`
      )) as LyraDiffView;
      const button = el.shadowRoot!.querySelector(
        '[part="copy-button"]'
      ) as HTMLButtonElement;

      button.click();
      el.newText = "new snapshot";
      await el.updateComplete;
      resolveWrite?.();
      await aTimeout(0);

      expect(button.textContent!.trim()).to.equal("Copy");
    } finally {
      resolveWrite?.();
      restoreClipboard();
    }
  });

  it("ignores a rejected clipboard outcome after disconnect", async () => {
    let rejectWrite: ((reason?: unknown) => void) | undefined;
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () =>
        new Promise<void>((_resolve, reject) => (rejectWrite = reject)),
    });
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    let errors = 0;
    el.addEventListener("lr-copy-error", () => errors++);
    try {
      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      el.remove();
      rejectWrite?.(new Error("late failure"));
      await aTimeout(0);

      expect(errors).to.equal(0);
      document.body.append(el);
      await el.updateComplete;
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");
    } finally {
      rejectWrite?.(new Error("cleanup"));
      el.remove();
      restoreClipboard();
    }
  });

  it("uses and cancels the exact adopted owner clipboard and confirmation timer", async () => {
    const probe = adoptedClipboardProbe(1500);
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;

    try {
      probe.frameDocument.body.append(probe.frameDocument.adoptNode(el));
      await el.updateComplete;
      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(() => probe.confirmationHandle !== undefined);
      expect(probe.mainWrites).to.equal(0);
      expect(probe.frameWrites).to.deep.equal(["- a\n+ b"]);
      expect(probe.confirmationHandle).to.be.a("number");

      document.body.append(document.adoptNode(el));
      expect(probe.cancelled).to.include(probe.confirmationHandle!);
      await el.updateComplete;
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");

      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(
        () =>
          el
            .shadowRoot!.querySelector('[part="copy-button"]')!
            .textContent!.trim() === "Copied!"
      );
      probe.confirmationCallback?.();
      await aTimeout(0);
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim(),
        "the retired iframe callback cannot clear the new owner state"
      ).to.equal("Copied!");
    } finally {
      el.remove();
      probe.close();
    }
  });

  it("does not reach ambient clipboard or timers from an ownerless disconnected document", async () => {
    const ownerlessDocument =
      document.implementation.createHTMLDocument("ownerless");
    const mainClipboard = Object.getOwnPropertyDescriptor(
      navigator,
      "clipboard"
    );
    const nativeSetTimeout = window.setTimeout;
    let writes = 0;
    let timers = 0;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: () => {
          writes++;
          return Promise.resolve();
        },
      },
    });
    window.setTimeout = ((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      timers++;
      return nativeSetTimeout(handler, timeout, ...args);
    }) as typeof window.setTimeout;
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const button = el.shadowRoot!.querySelector(
      '[part="copy-button"]'
    ) as HTMLButtonElement;

    try {
      el.remove();
      ownerlessDocument.adoptNode(el);
      button.click();
      await Promise.resolve();
      expect(writes).to.equal(0);
      expect(timers).to.equal(0);

      document.body.append(document.adoptNode(el));
      await el.updateComplete;
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");
    } finally {
      el.remove();
      window.setTimeout = nativeSetTimeout;
      if (mainClipboard)
        Object.defineProperty(navigator, "clipboard", mainClipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("clears copy confirmation state across disconnect and reconnect", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => Promise.resolve(),
    });
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"a"}
        .newText=${"b"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    try {
      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      await waitUntil(
        () =>
          el
            .shadowRoot!.querySelector('[part="copy-button"]')!
            .textContent!.trim() === "Copied!"
      );
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copied!");

      el.remove();
      document.body.append(el);
      await el.updateComplete;

      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");
    } finally {
      restoreClipboard();
    }
  });

  it("clears copied feedback immediately when either source changes", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => Promise.resolve(),
    });
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"old"}
        .newText=${"new"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    try {
      const button = el.shadowRoot!.querySelector(
        '[part="copy-button"]'
      ) as HTMLButtonElement;
      button.click();
      await waitUntil(() => button.textContent!.trim() === "Copied!");
      expect(button.textContent!.trim()).to.equal("Copied!");

      el.newText = "newer";
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal("Copy");

      button.click();
      await waitUntil(() => button.textContent!.trim() === "Copied!");
      el.oldText = "older";
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal("Copy");
    } finally {
      restoreClipboard();
    }
  });

  it("invalidates a pending copy when copyability or the active limit mode changes", async () => {
    let resolveWrite: (() => void) | undefined;
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () =>
        new Promise<void>((resolve) => {
          resolveWrite = resolve;
        }),
    });
    const el = (await fixture(
      html`<lr-diff-view
        copyable
        .oldText=${"old"}
        .newText=${"new"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    try {
      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      el.copyable = false;
      await el.updateComplete;
      el.copyable = true;
      await el.updateComplete;
      resolveWrite?.();
      await aTimeout(0);
      await el.updateComplete;
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");

      let resolveSecond: (() => void) | undefined;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: () =>
            new Promise<void>((resolve) => {
              resolveSecond = resolve;
            }),
        },
      });
      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      el.maxLines = 0;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(
        1
      );
      el.maxLines = 5000;
      await el.updateComplete;
      resolveSecond?.();
      await aTimeout(0);
      await el.updateComplete;
      expect(
        el
          .shadowRoot!.querySelector('[part="copy-button"]')!
          .textContent!.trim()
      ).to.equal("Copy");
    } finally {
      restoreClipboard();
    }
  });

  it("does not recompute the diff when only the copy-confirmation state toggles, only when oldText/newText change", async () => {
    const el = (await fixture(html`
      <lr-diff-view
        copyable
        .oldText=${"a\nb"}
        .newText=${"a\nX"}
      ></lr-diff-view>
    `)) as LyraDiffView;
    await el.updateComplete;
    const opsBefore = (el as unknown as { diffOps: LyraDiffOp[] }).diffOps;

    // Clicking the copy button only flips the `justCopied` @state field -- a render triggered
    // purely by that must reuse the same cached diff array instead of a freshly recomputed one.
    (
      el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect((el as unknown as { diffOps: LyraDiffOp[] }).diffOps).to.equal(
      opsBefore
    );

    // Changing the actual compared text must still produce a fresh diff.
    el.newText = "a\nY";
    await el.updateComplete;
    expect((el as unknown as { diffOps: LyraDiffOp[] }).diffOps).to.not.equal(
      opsBefore
    );
  });
});

describe("layout", () => {
  it("defaults to unified and renders the existing single <pre>", async () => {
    const el = (await fixture(
      html`<lr-diff-view .oldText=${"a\nb"} .newText=${"a\nc"}></lr-diff-view>`
    )) as LyraDiffView;
    expect(el.layout).to.equal("unified");
    expect(el.shadowRoot!.querySelectorAll('[part="side"]').length).to.equal(0);
  });

  it('renders two [part="side"] columns in split layout with localized labels', async () => {
    const el = (await fixture(
      html`<lr-diff-view
        layout="split"
        .oldText=${"a\nb"}
        .newText=${"a\nc"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const sides = [...el.shadowRoot!.querySelectorAll('[part="side"]')];
    expect(sides).to.have.lengthOf(2);
    expect(sides[0]!.getAttribute("aria-label")).to.equal("Original");
    expect(sides[1]!.getAttribute("aria-label")).to.equal("Modified");
    expect(sides[0]!.getAttribute("role")).to.equal("region");
    expect(sides[1]!.getAttribute("role")).to.equal("region");
  });

  it("placeholder cells in split layout carry no +/- prefix", async () => {
    // A shared first line followed by a pure addition gives the old side a real placeholder.
    const el = (await fixture(
      html`<lr-diff-view
        layout="split"
        .oldText=${"a"}
        .newText=${"a\nnew line"}
      ></lr-diff-view>`
    )) as LyraDiffView;
    const oldSide = el.shadowRoot!.querySelector(
      '[part="side"][data-side="old"]'
    )!;
    const placeholder = oldSide.querySelector('[data-type="empty"]')!;
    expect(placeholder.textContent!.trim()).to.equal("");
  });

  it("copies the same unified text regardless of layout", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => Promise.resolve(),
    });
    try {
      const unified = (await fixture(
        html`<lr-diff-view
          copyable
          .oldText=${"a"}
          .newText=${"b"}
        ></lr-diff-view>`
      )) as LyraDiffView;
      const split = (await fixture(
        html`<lr-diff-view
          copyable
          layout="split"
          .oldText=${"a"}
          .newText=${"b"}
        ></lr-diff-view>`
      )) as LyraDiffView;
      const unifiedCopy = oneEvent(unified, "lr-copy");
      const splitCopy = oneEvent(split, "lr-copy");
      (
        unified.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      (
        split.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      const [unifiedEvent, splitEvent] = await Promise.all([
        unifiedCopy,
        splitCopy,
      ]);
      expect(unifiedEvent.detail.text).to.equal(splitEvent.detail.text);
      expect(unifiedEvent.detail.ok).to.equal(true);
      expect(splitEvent.detail.ok).to.equal(true);
    } finally {
      restoreClipboard();
    }
  });

  it("paints a changed plain-text line through its full horizontal overflow width", async () => {
    const longValue = "unbrokenplainvalue".repeat(80);
    const el = (await fixture(html`
      <lr-diff-view
        style="inline-size: 20rem;"
        .oldText=${"before"}
        .newText=${longValue}
      ></lr-diff-view>
    `)) as LyraDiffView;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const line = el.shadowRoot!.querySelector(
      '[part="line"][data-type="add"]'
    ) as HTMLElement;

    // Auto-visible lines may still have their offscreen intrinsic size after Lit settles.
    line.scrollIntoView({ block: 'center', inline: 'start' });
    const content = line.querySelector('ins')!;
    await waitUntil(
      () => content.checkVisibility({ contentVisibilityAuto: true }),
      'changed line content did not become rendered',
    );

    expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(line.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(line.offsetWidth).to.be.at.least(line.scrollWidth);
    expect(getComputedStyle(line).backgroundColor).to.not.equal(
      "rgba(0, 0, 0, 0)"
    );
  });
});

describe("line-ending normalization", () => {
  it("treats CRLF and LF forms of the same content as unchanged", async () => {
    const el = (await fixture(html`
      <lr-diff-view
        .oldText=${"a\r\nb\r\nc"}
        .newText=${"a\nb\nc"}
      ></lr-diff-view>
    `)) as LyraDiffView;
    await el.updateComplete;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
    const changed = lines.filter((l) => {
      const t = l.getAttribute("data-type");
      return t === "add" || t === "remove";
    });
    expect(changed.length).to.equal(0);
  });

  it("splits a lone-CR (classic Mac) document into separate lines, not one giant line", async () => {
    const el = (await fixture(html`
      <lr-diff-view .oldText=${"a\rb\rc"} .newText=${"a\rb\rc"}></lr-diff-view>
    `)) as LyraDiffView;
    await el.updateComplete;
    const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
    expect(lines.length).to.equal(3);
  });

  it("emits an lr-copy payload with no stray carriage returns for CRLF input", async () => {
    const restoreClipboard = stubClipboard(navigator, {
      writeText: () => Promise.resolve(),
    });
    try {
      const el = (await fixture(html`
        <lr-diff-view
          copyable
          .oldText=${"a\r\nb"}
          .newText=${"a\r\nc"}
        ></lr-diff-view>
      `)) as LyraDiffView;
      await el.updateComplete;
      const copied = oneEvent(el, "lr-copy");
      (
        el.shadowRoot!.querySelector(
          '[part="copy-button"]'
        ) as HTMLButtonElement
      ).click();
      const event = await copied;
      expect(event.detail.text.includes("\r")).to.equal(false);
      expect(event.detail.ok).to.equal(true);
    } finally {
      restoreClipboard();
    }
  });
});
