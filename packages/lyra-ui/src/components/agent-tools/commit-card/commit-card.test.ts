import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-commit-card.js';
import type { CommitFileChange, LyraCommitCard } from '../../lr-commit-card.js';
import { COPY_FEEDBACK_MS } from '../../../internal/record-copy-feedback.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

async function settleClipboard(el: LyraCommitCard): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await el.updateComplete;
}

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', [
  'commitCardLabel',
  'commitCardDiffSummary',
  'commitCardChangedFiles',
]);
describe('lr-commit-card', () => {
  it('uses one tab stop for expanded file rows and clamps arrow navigation at the ends', async () => {
    const files = ['a.ts', 'b.ts'].map(path => ({ path, additions: 1, deletions: 0 }));
    const el = await fixture<LyraCommitCard>(html`<lr-commit-card files-expanded .files=${files}></lr-commit-card>`);
    const root = el.shadowRoot!;
    const [first, last] = [...root.querySelectorAll<HTMLButtonElement>('[part="file"]')];
    expect([first!.tabIndex, last!.tabIndex]).to.deep.equal([0, -1]);

    await focusByKeyboard(first!);
    await sendKeys({ press: 'ArrowDown' });
    expect(root.activeElement === last).to.equal(true);
    expect([first!.tabIndex, last!.tabIndex]).to.deep.equal([-1, 0]);
    await sendKeys({ press: 'ArrowDown' });
    expect(root.activeElement === last).to.equal(true);
    await sendKeys({ press: 'Home' });
    expect(root.activeElement === first).to.equal(true);
  });

  it('caps expanded file rows and explains the omitted tail', async () => {
    const files: CommitFileChange[] = Array.from({ length: 501 }, (_, index) => ({
      path: `src/file-${index}.ts`, additions: 1, deletions: 0,
    }));
    const el = await fixture<LyraCommitCard>(html`<lr-commit-card files-expanded .files=${files}></lr-commit-card>`);
    expect(el.shadowRoot!.querySelectorAll('[part="file"]')).to.have.length(500);
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.include('Only the first 500 files');
    expect(el.shadowRoot!.querySelector('[part="file-path"]')?.textContent).to.include('file-0');
  });
  it('defaults to filesExpanded=false (files start collapsed) and withoutCopyButton=false', async () => {
    const el = (await fixture(html`<lr-commit-card></lr-commit-card>`)) as LyraCommitCard;
    expect(el.filesExpanded).to.be.false;
    expect(el.withoutCopyButton).to.be.false;
  });

  it('parses the literal files-expanded="true" and without-copy-button attributes (not just property bindings)', async () => {
    const el = (await fixture(html`
      <lr-commit-card files-expanded="true" without-copy-button hash="abcdef1"
        .files=${[{ path: 'a.ts', additions: 1, deletions: 0 }]}
      ></lr-commit-card>
    `)) as LyraCommitCard;
    await el.updateComplete;
    expect(el.filesExpanded).to.be.true;
    expect(el.withoutCopyButton).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('[part="file"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="copy-button"]').length).to.equal(0);
  });

  it('keeps a non-empty host name on the host and preserves explicit-empty overall semantics', async () => {
    const withoutOverride = (await fixture(html`<lr-commit-card></lr-commit-card>`)) as LyraCommitCard;
    await withoutOverride.updateComplete;
    const defaultLabel = withoutOverride.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
    expect(defaultLabel).to.be.a('string').and.not.equal('');

    const withOverride = (await fixture(
      html`<lr-commit-card aria-label="Commit abc123"></lr-commit-card>`,
    )) as LyraCommitCard;
    await withOverride.updateComplete;
    const namedBase = withOverride.shadowRoot!.querySelector('[part="base"]')!;
    expect(withOverride.getAttribute('aria-label')).to.equal('Commit abc123');
    expect(namedBase.hasAttribute('role')).to.equal(false);
    expect(namedBase.hasAttribute('aria-label')).to.equal(false);

    const decorative = (await fixture(
      html`<lr-commit-card aria-label=""></lr-commit-card>`,
    )) as LyraCommitCard;
    const decorativeBase = decorative.shadowRoot!.querySelector('[part="base"]')!;
    expect(decorativeBase.getAttribute('role')).to.equal('group');
    expect(decorativeBase.getAttribute('aria-label')).to.equal('');
  });

  it('abbreviates hash to 7 chars for display but copies the full hash', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.resolve() },
    });
    try {
      const el = (await fixture(
        html`<lr-commit-card hash="abcdef1234567890"></lr-commit-card>`,
      )) as LyraCommitCard;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="hash"]')!.textContent!.trim()).to.equal('abcdef1');
      const listener = oneEvent(el, 'lr-copy');
      (el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement).click();
      const event = (await listener) as CustomEvent<{ ok: true; text: string }>;
      expect(event.detail).to.deep.equal({ ok: true, text: 'abcdef1234567890' });
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('waits for clipboard success and exposes a localized, typed failure outcome', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let resolveWrite!: () => void;
    const pendingWrite = new Promise<void>((resolve) => { resolveWrite = resolve; });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => pendingWrite },
    });
    try {
      const el = (await fixture(
        html`<lr-commit-card hash="abcdef1234567890"></lr-commit-card>`,
      )) as LyraCommitCard;
      const button = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;

      button.click();
      await el.updateComplete;
      expect(button.textContent!.trim(), 'pending is not success').to.equal('Copy');
      resolveWrite();
      await pendingWrite;
      await settleClipboard(el);
      expect(button.textContent!.trim()).to.equal('Copied!');

      const denial = new DOMException('denied', 'NotAllowedError');
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.reject(denial) },
      });
      const genericError = oneEvent(el, 'lr-error');
      const detailedError = oneEvent(el, 'lr-copy-error');
      button.click();
      const [genericEvent, detailedEvent] = await Promise.all([genericError, detailedError]) as [
        CustomEvent<null>,
        CustomEvent<{ ok: false; text: string; reason: string; error: unknown }>,
      ];
      await el.updateComplete;
      expect(genericEvent.detail).to.equal(null);
      expect(detailedEvent.detail).to.deep.equal({
        ok: false,
        text: 'abcdef1234567890',
        reason: 'denied',
        error: denial,
      });
      expect(button.textContent!.trim()).to.equal('Copy failed');
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('uses the adopted owner clipboard and does not arm ambient resources when ownerless', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameDocument = frame.contentDocument!;
    const frameWindow = frame.contentWindow!;
    const inertDocument = document.implementation.createHTMLDocument('ownerless');
    const ambientDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard');
    const destinationDescriptor = Object.getOwnPropertyDescriptor(frameWindow.navigator, 'clipboard');
    const originalAmbientSetTimeout = window.setTimeout;
    const ambientWrites: string[] = [];
    const destinationWrites: string[] = [];
    let ambientTimers = 0;
    let el: LyraCommitCard | undefined;

    try {
      Object.defineProperty(window.navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text: string) => ambientWrites.push(text) },
      });
      Object.defineProperty(frameWindow.navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text: string) => destinationWrites.push(text) },
      });
      el = (await fixture(
        html`<lr-commit-card hash="abcdef1234567890"></lr-commit-card>`,
      )) as LyraCommitCard;
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
      button.click();
      expect(destinationWrites).to.deep.equal(['abcdef1234567890']);
      expect(ambientWrites).to.deep.equal([]);

      el.remove();
      inertDocument.body.append(inertDocument.adoptNode(el));
      window.setTimeout = ((..._args: Parameters<typeof setTimeout>) => {
        ambientTimers += 1;
        return 991;
      }) as typeof window.setTimeout;
      button.click();
      expect(ambientWrites).to.deep.equal([]);
      expect(ambientTimers, 'an ownerless component must not arm the ambient timer').to.equal(0);
    } finally {
      window.setTimeout = originalAmbientSetTimeout;
      if (el && el.ownerDocument !== document) document.adoptNode(el);
      el?.remove();
      if (ambientDescriptor) Object.defineProperty(window.navigator, 'clipboard', ambientDescriptor);
      else Reflect.deleteProperty(window.navigator, 'clipboard');
      if (destinationDescriptor) Object.defineProperty(frameWindow.navigator, 'clipboard', destinationDescriptor);
      else Reflect.deleteProperty(frameWindow.navigator, 'clipboard');
      frame.remove();
    }
  });

  it('retains the exact owner timer, clears it on adoption, and ignores its queued callback', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameDocument = frame.contentDocument!;
    const frameWindow = frame.contentWindow!;
    const originalSetTimeout = frameWindow.setTimeout;
    const originalClearTimeout = frameWindow.clearTimeout;
    const ambientClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const frameClipboard = Object.getOwnPropertyDescriptor(frameWindow.navigator, 'clipboard');
    let queued: (() => void) | undefined;
    const cleared: number[] = [];
    let el: LyraCommitCard | undefined;

    try {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.resolve() },
      });
      Object.defineProperty(frameWindow.navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.resolve() },
      });
      frameWindow.setTimeout = ((handler: TimerHandler, delay?: number) => {
        if (delay !== COPY_FEEDBACK_MS) return 993;
        if (typeof handler === 'function') queued = handler as () => void;
        return 992;
      }) as typeof frameWindow.setTimeout;
      frameWindow.clearTimeout = ((handle?: number) => {
        if (handle !== undefined) cleared.push(handle);
      }) as typeof frameWindow.clearTimeout;
      el = (await fixture(
        html`<lr-commit-card hash="abcdef1234567890"></lr-commit-card>`,
      )) as LyraCommitCard;
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
      button.click();
      await settleClipboard(el);
      expect(queued).to.be.a('function');

      document.body.append(document.adoptNode(el));
      await el.updateComplete;
      expect(cleared.filter((handle) => handle === 992)).to.deep.equal([992]);
      button.click();
      await settleClipboard(el);
      queued!();
      await el.updateComplete;
      expect(button.textContent?.trim(), 'the retired owner callback must not clear new feedback').to.equal('Copied!');
    } finally {
      frameWindow.setTimeout = originalSetTimeout;
      frameWindow.clearTimeout = originalClearTimeout;
      if (ambientClipboard) Object.defineProperty(navigator, 'clipboard', ambientClipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
      if (frameClipboard) Object.defineProperty(frameWindow.navigator, 'clipboard', frameClipboard);
      else Reflect.deleteProperty(frameWindow.navigator, 'clipboard');
      el?.remove();
      frame.remove();
    }
  });

  it('updates the copy button accessible name together with its visible copied state', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.resolve() },
    });
    try {
      const el = (await fixture(
        html`<lr-commit-card hash="abcdef1234567890"></lr-commit-card>`,
      )) as LyraCommitCard;
      const button = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
      expect(button.getAttribute('aria-label')).to.equal('Copy commit hash');
      button.click();
      await settleClipboard(el);
      const copiedText = button.textContent?.trim();
      expect(copiedText).to.equal('Copied!');
      expect(button.getAttribute('aria-label')).to.equal(copiedText);
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('resets copied feedback when disconnected so reconnecting starts in the resting state', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.resolve() },
    });
    try {
      const host = (await fixture(html`
        <div><lr-commit-card hash="abcdef1234567890"></lr-commit-card></div>
      `)) as HTMLElement;
      const el = host.querySelector('lr-commit-card') as LyraCommitCard;
      (el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement).click();
      await settleClipboard(el);
      expect(el.shadowRoot!.querySelector('[part="copy-button"]')!.textContent?.trim()).to.equal('Copied!');

      el.remove();
      host.append(el);
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
      expect(button.textContent?.trim()).to.equal('Copy');
      expect(button.getAttribute('aria-label')).to.equal('Copy commit hash');
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('splits message into subject (first line) and body (remaining lines)', async () => {
    const el = (await fixture(
      html`<lr-commit-card message="Fix bug\n\nDetails about the fix"></lr-commit-card>`,
    )) as LyraCommitCard;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="subject"]')!.textContent).to.equal('Fix bug');
    expect(el.shadowRoot!.querySelector('[part="body"]')!.textContent!.trim()).to.equal('Details about the fix');
  });

  it('renders the aggregate diffstat with a non-color-only accessible label', async () => {
    const el = (await fixture(html`
      <lr-commit-card
        .files=${[
          { path: 'a.ts', additions: 3, deletions: 1, status: 'modified' },
          { path: 'b.ts', additions: 5, deletions: 0, status: 'added' },
        ]}
      ></lr-commit-card>
    `)) as LyraCommitCard;
    await el.updateComplete;
    const diffstat = el.shadowRoot!.querySelector('[part="diffstat"]')!;
    expect(diffstat.textContent).to.include('8');
    expect(diffstat.textContent).to.include('1');
    expect(diffstat.querySelector('.sr-only')?.textContent).to.be.a('string').and.not.equal('');
  });

  it('formats aggregate and per-file diff counts for the effective locale', async () => {
    const additions = 1234;
    const deletions = 56;
    const el = (await fixture(html`
      <lr-commit-card
        lang="ar-EG"
        files-expanded="true"
        .files=${[{ path: 'src/file.ts', additions, deletions }]}
      ></lr-commit-card>
    `)) as LyraCommitCard;
    const format = new Intl.NumberFormat('ar-EG');
    const expectedAdditions = `+${format.format(additions)}`;
    const expectedDeletions = `-${format.format(deletions)}`;
    expect(el.shadowRoot!.querySelector('[part="diffstat"] [part="additions"]')!.textContent).to.equal(
      expectedAdditions,
    );
    expect(el.shadowRoot!.querySelector('[part="diffstat"] [part="deletions"]')!.textContent).to.equal(
      expectedDeletions,
    );
    expect(el.shadowRoot!.querySelector('[part="file-additions"]')!.textContent).to.equal(expectedAdditions);
    expect(el.shadowRoot!.querySelector('[part="file-deletions"]')!.textContent).to.equal(expectedDeletions);
  });

  it('normalizes malformed diff counts before totals, visible text, and accessible text', async () => {
    const el = await fixture<LyraCommitCard>(html`
      <lr-commit-card
        files-expanded="true"
        .files=${[
          { path: 'invalid.ts', additions: Number.NaN, deletions: Number.POSITIVE_INFINITY },
          { path: 'fractional.ts', additions: 2.9, deletions: -4 },
        ]}
      ></lr-commit-card>
    `);
    const fileAdditions = Array.from(
      el.shadowRoot!.querySelectorAll('[part="file-additions"]'),
      (node) => node.textContent,
    );
    const fileDeletions = Array.from(
      el.shadowRoot!.querySelectorAll('[part="file-deletions"]'),
      (node) => node.textContent,
    );
    expect(fileAdditions).to.deep.equal(['+0', '+2']);
    expect(fileDeletions).to.deep.equal(['-0', '-0']);
    expect(el.shadowRoot!.querySelector('[part="additions"]')?.textContent).to.equal('+2');
    expect(el.shadowRoot!.querySelector('[part="deletions"]')?.textContent).to.equal('-0');
    const label = el.shadowRoot!.querySelector('[part="diffstat"] .sr-only')?.textContent ?? '';
    expect(label).to.not.include('NaN');
    expect(label).to.not.include('Infinity');
  });

  it('files list starts collapsed and toggles via files-toggle, emitting lr-toggle', async () => {
    const el = (await fixture(html`
      <lr-commit-card .files=${[{ path: 'a.ts', additions: 1, deletions: 0 }]}></lr-commit-card>
    `)) as LyraCommitCard;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="file"]').length).to.equal(0);
    const toggle = el.shadowRoot!.querySelector('[part="files-toggle"]') as HTMLButtonElement;
    const listener = oneEvent(el, 'lr-toggle');
    toggle.click();
    const event = (await listener) as CustomEvent<{ expanded: boolean; collapsed: boolean }>;
    expect(event.detail).to.deep.equal({ expanded: true, collapsed: false });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="file"]').length).to.equal(1);
  });

  it('emits lr-file-select with the file path when a file row is activated', async () => {
    const el = (await fixture(html`
      <lr-commit-card .files=${[{ path: 'a.ts', additions: 1, deletions: 0 }]} .filesExpanded=${true}></lr-commit-card>
    `)) as LyraCommitCard;
    await el.updateComplete;
    const row = el.shadowRoot!.querySelector('[part="file"]') as HTMLButtonElement;
    const listener = oneEvent(el, 'lr-file-select');
    row.click();
    const event = (await listener) as CustomEvent<{ filePath: string }>;
    expect(event.detail.filePath).to.equal('a.ts');
  });

  it('renders a timestamp inside a <time datetime> element', async () => {
    const el = (await fixture(
      html`<lr-commit-card .timestamp=${1700000000000}></lr-commit-card>`,
    )) as LyraCommitCard;
    await el.updateComplete;
    const time = el.shadowRoot!.querySelector('[part="time"] time')!;
    expect(time.getAttribute('datetime')).to.be.a('string').and.not.equal('');
  });

  it('omits the time segment (never throws) for a non-finite timestamp, and clamps a negative one to epoch 0', async () => {
    const nonFinite = (await fixture(
      html`<lr-commit-card .timestamp=${Number.NaN}></lr-commit-card>`,
    )) as LyraCommitCard;
    // `new Date(NaN).toISOString()` throws a RangeError -- fixture()/updateComplete resolving at
    // all (rather than rejecting) is itself proof render() didn't hit that path.
    await nonFinite.updateComplete;
    expect((nonFinite.shadowRoot!.querySelector('[part="time"]')) == null).to.be.true;

    const negative = (await fixture(
      html`<lr-commit-card .timestamp=${-5000}></lr-commit-card>`,
    )) as LyraCommitCard;
    await negative.updateComplete;
    const time = negative.shadowRoot!.querySelector('[part="time"] time')!;
    expect((time) != null).to.equal(true);
    expect(time.getAttribute('datetime')).to.equal(new Date(0).toISOString());
  });

  it('omits finite timestamps outside the ECMAScript TimeClip range without throwing', async () => {
    const el = (await fixture(
      html`<lr-commit-card .timestamp=${Number.MAX_VALUE}></lr-commit-card>`,
    )) as LyraCommitCard;
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="time"]')) == null).to.be.true;
  });

  it('is accessible with hash, message, author, timestamp, and files', async () => {
    const el = (await fixture(html`
      <lr-commit-card
        hash="abcdef1234567890"
        message="Fix bug"
        author="Ada"
        .timestamp=${1700000000000}
        .files=${[{ path: 'a.ts', additions: 1, deletions: 0, status: 'modified' }]}
      ></lr-commit-card>
    `)) as LyraCommitCard;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('routes localized strings through a .strings override, reaching the rendered DOM', async () => {
    const el = (await fixture(html`
      <lr-commit-card
        hash="abcdef1"
        .files=${[{ path: 'a.ts', additions: 1, deletions: 0 }]}
        .strings=${{
          commitCardLabel: 'Fiche de commit',
          commitCardCopyHash: 'Copier le hash',
          commitCardChangedFiles: '{count} fichiers modifiés',
        }}
      ></lr-commit-card>
    `)) as LyraCommitCard;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Fiche de commit');
    expect(el.shadowRoot!.querySelector('[part="copy-button"]')!.getAttribute('aria-label')).to.equal(
      'Copier le hash',
    );
    expect(el.shadowRoot!.querySelector('[part="files-toggle"]')!.textContent!.trim()).to.equal(
      '1 fichiers modifiés',
    );
  });

  it('expands a bare git-status letter into a localized accessible name, reusing the shared gitStatus* keys', async () => {
    const el = (await fixture(html`
      <lr-commit-card
        files-expanded="true"
        .files=${[{ path: 'a.ts', additions: 1, deletions: 0, status: 'modified' }]}
      ></lr-commit-card>
    `)) as LyraCommitCard;
    await el.updateComplete;
    const status = el.shadowRoot!.querySelector('[part="file-status"]')!;
    // The glyph stays the terse letter sighted users expect; the accessible name is the expansion.
    expect(status.querySelector('[aria-hidden="true"]')!.textContent).to.equal('M');
    expect(status.querySelector('.sr-only')!.textContent).to.equal('Modified');
  });

  it('drops an unknown git status while retaining the file row', async () => {
    const el = await fixture<LyraCommitCard>(html`
      <lr-commit-card
        files-expanded="true"
        hash="abcdef1"
        .files=${[{ path: 'a.ts', additions: 1, deletions: 0, status: 'copied' }] as unknown as CommitFileChange[]}
      ></lr-commit-card>
    `);

    expect(el.shadowRoot!.querySelectorAll('[part="file"]')).to.have.length(1);
    expect(el.shadowRoot!.querySelectorAll('[part="file-status"]')).to.have.length(0);
    expect(el.shadowRoot!.querySelector('[part="file"]')!.textContent).to.include('a.ts');
  });

  it('routes the git-status expansion through .strings, so registerLyraLocale() can translate it', async () => {
    const el = (await fixture(html`
      <lr-commit-card
        files-expanded="true"
        .files=${[
          { path: 'a.ts', additions: 1, deletions: 0, status: 'modified' },
          { path: 'b.ts', additions: 2, deletions: 0, status: 'added' },
        ]}
        .strings=${{ gitStatusModified: 'Modifié', gitStatusAdded: 'Ajouté' }}
      ></lr-commit-card>
    `)) as LyraCommitCard;
    await el.updateComplete;
    const labels = [...el.shadowRoot!.querySelectorAll('[part="file-status"]')].map((s) =>
      s.querySelector('.sr-only')?.textContent,
    );
    expect(labels).to.deep.equal(['Modifié', 'Ajouté']);
  });

  it('degrades an out-of-union file status to a status-less row instead of throwing', async () => {
    const el = (await fixture(html`
      <lr-commit-card
        files-expanded
        hash="abcdef1"
        .files=${[{ path: 'a.ts', additions: 1, deletions: 0, status: 'copied' }] as never}
      ></lr-commit-card>
    `)) as LyraCommitCard;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="file"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="file-status"]') === null).to.be.true;
  });

  it('defaults to size="m" and frame="card", keeping the pre-existing border/padding', async () => {
    const el = (await fixture(html`<lr-commit-card></lr-commit-card>`)) as LyraCommitCard;
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.frame).to.equal('card');
    expect(el.hasAttribute('compact')).to.be.false;
    expect(el.getAttribute('frame')).to.equal('card');
    const base = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement);
    expect(base.paddingTop).to.equal('12px'); // --lr-space-m
    expect(base.borderTopWidth).to.equal('1px');
  });

  it('reflects size="s" and tightens the base padding, keeping the border', async () => {
    const el = (await fixture(html`<lr-commit-card size="s"></lr-commit-card>`)) as LyraCommitCard;
    await el.updateComplete;
    expect(el.getAttribute('size')).to.equal('s');
    const base = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement);
    expect(base.paddingTop).to.equal('8px'); // --lr-space-s
    expect(base.borderTopWidth).to.equal('1px');
  });

  it('lets a consumer retune --lr-commit-card-compact-padding without re-declaring the rule', async () => {
    const el = (await fixture(html`<lr-commit-card size="s"></lr-commit-card>`)) as LyraCommitCard;
    el.style.setProperty('--lr-commit-card-compact-padding', '3px');
    await el.updateComplete;
    const base = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement);
    expect(base.paddingTop).to.equal('3px');
  });

  it('drops border, padding and radius under frame="plain", winning over size="s" when both are set', async () => {
    const el = (await fixture(
      html`<lr-commit-card size="s" frame="plain"></lr-commit-card>`,
    )) as LyraCommitCard;
    await el.updateComplete;
    expect(el.getAttribute('frame')).to.equal('plain');
    const base = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement);
    expect(base.borderTopWidth).to.equal('0px');
    expect(base.borderTopLeftRadius).to.equal('0px');
    expect(base.paddingTop).to.equal('0px');
  });

  it('is accessible in the populated dense + plain states', async () => {
    const compactEl = (await fixture(
      html`<lr-commit-card size="s" hash="abcdef1" message="Fix bug" author="Ada"></lr-commit-card>`,
    )) as LyraCommitCard;
    await expect(compactEl).to.be.accessible();

    const plainEl = (await fixture(
      html`<lr-commit-card frame="plain" hash="abcdef1" message="Fix bug" author="Ada"></lr-commit-card>`,
    )) as LyraCommitCard;
    await expect(plainEl).to.be.accessible();
  });

  it('paints rendered hover feedback on files-toggle, file, and copy-button', async () => {
    const el = await fixture<LyraCommitCard>(html`
      <lr-commit-card data-lr-theme-scope
        hash="abcdef1"
        files-expanded="true"
        style="--lr-color-brand-quiet: rgb(1, 2, 3); --lr-transition-fast: 0s; --lr-transition-interactive: none"
        .files=${[{ path: 'a.ts', additions: 1, deletions: 0 }]}
      ></lr-commit-card>
    `);
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'color-mix(in oklab, rgb(1, 2, 3), var(--lr-color-mix-partner) var(--lr-color-mix-hover))';
    el.shadowRoot!.append(probe);
    const actionHover = getComputedStyle(probe).backgroundColor;
    probe.remove();
    try {
      for (const part of ['files-toggle', 'file', 'copy-button']) {
        const control = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
        const expected = part === 'copy-button' ? actionHover : 'rgb(1, 2, 3)';
        await hoverUntilMatched(control, `${part} never received the pointer hover state`);
        await waitUntil(() => getComputedStyle(control).backgroundColor === expected, `${part} hover paint never settled`);
        expect(getComputedStyle(control).backgroundColor, part).to.equal(expected);
      }
    } finally {
      await resetMouse();
    }
  });

  it('renders a real :focus-visible outline on the files-toggle, file row, and copy-button using the shared focus-ring tokens', async () => {
    const el = (await fixture(html`
      <lr-commit-card
        hash="abcdef1"
        files-expanded="true"
        .files=${[{ path: 'a.ts', additions: 1, deletions: 0 }]}
      ></lr-commit-card>
    `)) as LyraCommitCard;
    await el.updateComplete;

    const toggle = el.shadowRoot!.querySelector('[part="files-toggle"]') as HTMLButtonElement;
    await focusByKeyboard(toggle);
    expect(getComputedStyle(toggle).outlineStyle).to.equal('solid');

    const fileRow = el.shadowRoot!.querySelector('[part="file"]') as HTMLButtonElement;
    await focusByKeyboard(fileRow);
    expect(getComputedStyle(fileRow).outlineStyle).to.equal('solid');

    const copyButton = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
    await focusByKeyboard(copyButton);
    expect(getComputedStyle(copyButton).outlineStyle).to.equal('solid');
  });

  it('contains a long unbroken file path and keeps its stats visible at 320px', async () => {
    const path = `src/${'IDENTIFIER'.repeat(100)}.ts`;
    const wrapper = (await fixture(html`
      <div style="inline-size:320px; max-inline-size:320px;">
        <lr-commit-card
          files-expanded="true"
          .files=${[{ path, additions: 123, deletions: 45 }]}
        ></lr-commit-card>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-commit-card') as LyraCommitCard;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const row = el.shadowRoot!.querySelector('[part="file"]') as HTMLElement;
    const filePath = el.shadowRoot!.querySelector('[part="file-path"]') as HTMLElement;
    expect(base.scrollWidth).to.be.at.most(Math.ceil(base.getBoundingClientRect().width) + 1);
    expect(row.scrollWidth).to.be.at.most(Math.ceil(row.getBoundingClientRect().width) + 1);
    expect(filePath.scrollWidth).to.be.at.most(Math.ceil(filePath.getBoundingClientRect().width) + 1);
    expect(el.shadowRoot!.querySelector('[part="file-additions"]')!.textContent).to.equal('+123');
    expect(el.shadowRoot!.querySelector('[part="file-deletions"]')!.textContent).to.equal('-45');
  });

  it('contains long public message and author values at 320px', async () => {
    const token = 'unbroken'.repeat(80);
    const wrapper = (await fixture(html`
      <div style="inline-size: 320px; max-inline-size: 320px;">
        <lr-commit-card message="${token}\n${token}" author=${token}></lr-commit-card>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-commit-card') as LyraCommitCard;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const subject = el.shadowRoot!.querySelector('[part="subject"]') as HTMLElement;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const meta = el.shadowRoot!.querySelector('[part="meta"]') as HTMLElement;
    const author = el.shadowRoot!.querySelector('[part="author"]') as HTMLElement;
    expect(base.scrollWidth).to.be.at.most(Math.ceil(base.getBoundingClientRect().width) + 1);
    expect(subject.scrollWidth).to.be.at.most(Math.ceil(subject.getBoundingClientRect().width) + 1);
    expect(body.scrollWidth).to.be.at.most(Math.ceil(body.getBoundingClientRect().width) + 1);
    expect(meta.scrollWidth).to.be.at.most(Math.ceil(meta.getBoundingClientRect().width) + 1);
    expect(author.scrollWidth).to.be.at.most(Math.ceil(author.getBoundingClientRect().width) + 1);
  });
});

it('reads its border widths from --lr-border-width-thin, not the generic --lr-size-1px scale (regression: theming purpose)', async () => {
  const el = (await fixture(html`
    <lr-commit-card data-lr-theme-scope
      hash="abcdef1"
      style="--lr-theme-border-width-thin: 11px; --lr-theme-size-1px: 21px;"
    ></lr-commit-card>
  `)) as LyraCommitCard;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const copyButton = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLElement;
  expect(copyButton, 'copy button renders by default').to.exist;
  // A consumer retuning the documented --lr-theme-border-width-thin input must move these
  // borders; retuning the unrelated --lr-theme-size-1px sizing scale must not.
  expect(getComputedStyle(base).borderTopWidth).to.equal('11px');
  expect(getComputedStyle(copyButton).borderTopWidth).to.equal('11px');
});

it('normalizes duplicate file paths first-wins before diffstat and row events', async () => {
  const el = await fixture<LyraCommitCard>(html`
    <lr-commit-card
      files-expanded="true"
      .files=${[
        { path: 'same.ts', additions: 2, deletions: 1 },
        { path: 'same.ts', additions: 90, deletions: 80 },
      ]}
    ></lr-commit-card>
  `);
  expect(el.shadowRoot!.querySelectorAll('[part="file"]')).to.have.length(1);
  expect(el.shadowRoot!.querySelector('[part="additions"]')!.textContent).to.contain('2');
  expect(el.shadowRoot!.querySelector('[part="deletions"]')!.textContent).to.contain('1');
});

describe('card chrome theming hooks', () => {
  const base = (el: LyraCommitCard) => el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  it('repaints the card through --lr-commit-card-bg/-border-color/-radius', async () => {
    const el = (await fixture(html`
      <lr-commit-card
        hash="abcdef1"
        style="--lr-commit-card-bg: rgb(1, 2, 3); --lr-commit-card-border-color: rgb(4, 5, 6); --lr-commit-card-radius: 11px"
      ></lr-commit-card>
    `)) as LyraCommitCard;
    const chrome = getComputedStyle(base(el));
    expect(chrome.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(chrome.borderTopColor).to.equal('rgb(4, 5, 6)');
    expect(chrome.borderTopLeftRadius).to.equal('11px');
  });

  it('keeps the card unfilled and byte-identical when the hooks are unset', async () => {
    const control = (await fixture(html`<lr-commit-card hash="abcdef1"></lr-commit-card>`)) as LyraCommitCard;
    const tokened = (await fixture(html`
      <lr-commit-card
        hash="abcdef1"
        style="--lr-commit-card-border-color: var(--lr-color-border-subtle); --lr-commit-card-radius: var(--lr-radius)"
      ></lr-commit-card>
    `)) as LyraCommitCard;
    const unset = getComputedStyle(base(control));
    const explicit = getComputedStyle(base(tokened));
    // The card has never painted a fill of its own -- it inherits the surface it sits on.
    expect(unset.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(unset.borderTopColor).to.equal(explicit.borderTopColor);
    expect(unset.borderTopLeftRadius).to.equal(explicit.borderTopLeftRadius);
    expect(unset.borderTopLeftRadius).to.not.equal('0px');
  });

  it('draws the card edge on the subtle tier while the copy button keeps the control border', async () => {
    const el = (await fixture(html`
      <lr-commit-card data-lr-theme-scope
        hash="abcdef1"
        style="--lr-theme-color-surface-border: rgb(10, 20, 30); --lr-theme-color-surface-border-subtle: rgb(7, 8, 9)"
      ></lr-commit-card>
    `)) as LyraCommitCard;
    expect(getComputedStyle(base(el)).borderTopColor).to.equal('rgb(7, 8, 9)');
    const copy = el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLElement;
    expect(getComputedStyle(copy).borderTopColor).to.equal('rgb(10, 20, 30)');
  });

  it('still removes the fill under frame="plain" when the background hook is set', async () => {
    const framed = (await fixture(html`
      <lr-commit-card hash="abcdef1" style="--lr-commit-card-bg: rgb(1, 2, 3)"></lr-commit-card>
    `)) as LyraCommitCard;
    const plain = (await fixture(html`
      <lr-commit-card
        hash="abcdef1"
        frame="plain"
        style="--lr-commit-card-bg: rgb(1, 2, 3)"
      ></lr-commit-card>
    `)) as LyraCommitCard;
    // The framed reading keeps the assertion below honest: the hook demonstrably paints, so a
    // transparent plain card is plain's reset winning, not an unresolved custom property.
    expect(getComputedStyle(base(framed)).backgroundColor).to.equal('rgb(1, 2, 3)');
    // plain means the same thing here as on every sibling card: no border, no radius, no fill.
    const chrome = getComputedStyle(base(plain));
    expect(chrome.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(chrome.borderTopWidth).to.equal('0px');
    expect(chrome.borderTopLeftRadius).to.equal('0px');
  });
});


describe('lr-commit-card deprecated --lr-commit-card-background alias', () => {
  const fill = (el: LyraCommitCard): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).backgroundColor;

  it('paints from --lr-commit-card-bg, keeps honouring --lr-commit-card-background as its fallback, and lets --lr-commit-card-bg win', async () => {
    const canonical = await fixture<LyraCommitCard>(html`<lr-commit-card hash="abcdef1" style="--lr-commit-card-bg: rgb(1, 2, 3)"></lr-commit-card>`);
    const alias = await fixture<LyraCommitCard>(html`<lr-commit-card hash="abcdef1" style="--lr-commit-card-background: rgb(1, 2, 3)"></lr-commit-card>`);
    const both = await fixture<LyraCommitCard>(
      html`<lr-commit-card hash="abcdef1" style="--lr-commit-card-bg: rgb(4, 5, 6); --lr-commit-card-background: rgb(1, 2, 3)"></lr-commit-card>`,
    );
    expect(fill(canonical)).to.equal('rgb(1, 2, 3)');
    expect(fill(alias)).to.not.equal('rgb(1, 2, 3)');
    expect(fill(both)).to.equal('rgb(4, 5, 6)');
  });
});

it('lets a host veto the file-list toggle through lr-toggle-request', async () => {
  const el = (await fixture(html`<lr-commit-card .files=${[{ path: 'a.ts', additions: 1, deletions: 0 }]}></lr-commit-card>`)) as LyraCommitCard;
  const requests: boolean[] = [];
  let toggles = 0;
  el.addEventListener('lr-toggle-request', (event) => {
    requests.push((event as CustomEvent<{ expanded: boolean }>).detail.expanded);
    event.preventDefault();
  });
  el.addEventListener('lr-toggle', () => toggles++);
  (el.shadowRoot!.querySelector('[part="files-toggle"]') as HTMLButtonElement).click();
  await el.updateComplete;
  expect(requests).to.deep.equal([true]);
  expect(el.shadowRoot!.querySelectorAll('[part="file"]').length).to.equal(0);
  expect(toggles).to.equal(0);
});

it('paints its file rows, copy button and per-file counts from theme tokens', async () => {
  const el = (await fixture(html`
    <lr-commit-card data-lr-theme-scope
      style="--lr-color-text: rgb(1, 2, 3); --lr-color-success: rgb(4, 5, 6); --lr-color-danger: rgb(7, 8, 9)"
      hash="abcdef1234567"
      .files=${[{ path: 'a.ts', additions: 1, deletions: 2 }]}
    ></lr-commit-card>
  `)) as LyraCommitCard;
  (el.shadowRoot!.querySelector('[part="files-toggle"]') as HTMLButtonElement).click();
  await el.updateComplete;
  const color = (selector: string): string => getComputedStyle(el.shadowRoot!.querySelector(selector)!).color;
  expect([color('[part="file"]'), color('[part="copy-button"]'), color('[part="file-additions"]'), color('[part="file-deletions"]')])
    .to.deep.equal(['rgb(1, 2, 3)', 'rgb(1, 2, 3)', 'rgb(4, 5, 6)', 'rgb(7, 8, 9)']);
});


it('announces the file window when an already mounted card first exceeds its render cap', async () => {
  const message = 'File window 500';
  const announcements = () => [...document.querySelectorAll('[data-lr-live-region="polite"] > div')]
    .filter((node) => node.textContent === message).length;
  const el = await fixture<LyraCommitCard>(html`
    <lr-commit-card files-expanded .strings=${{ commitCardFilesLimit: 'File window {count}' }}></lr-commit-card>
  `);
  expect(announcements()).to.equal(0);
  el.files = Array.from({ length: 501 }, (_, index) => ({ path: `file-${index}.ts`, additions: 1, deletions: 0 }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="file"]').length).to.equal(500);
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal(message);
  expect(announcements()).to.equal(1);
  el.requestUpdate();
  await el.updateComplete;
  expect(announcements(), 'unchanged truncation does not repeat the announcement').to.equal(1);
});

it('returns successful clipboard feedback to its resting text and accessible name after its real timeout', async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: () => Promise.resolve() },
  });
  try {
    const el = await fixture<LyraCommitCard>(html`
      <lr-commit-card hash="abcdef1234567890" .strings=${{ copied: 'Hash copied', copy: 'Copy hash', commitCardCopyHash: 'Copy complete hash' }}></lr-commit-card>
    `);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
    const pending = oneEvent(el, 'lr-copy');
    button.click();
    await pending;
    await el.updateComplete;
    expect(button.dataset['copyStatus']).to.equal('success');
    expect(button.textContent?.trim()).to.equal('Hash copied');
    expect(button.getAttribute('aria-label')).to.equal('Hash copied');
    await waitUntil(() => button.dataset['copyStatus'] === 'rest', 'Clipboard feedback timeout resets the rendered state', { timeout: 5_000 });
    expect(button.textContent?.trim()).to.equal('Copy hash');
    expect(button.getAttribute('aria-label')).to.equal('Copy complete hash');
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

describe('lr-commit-card remediation (evals batch)', () => {
  it('announces the copy outcome to assistive technology', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } });
    try {
      const el = await fixture<LyraCommitCard>(html`<lr-commit-card hash="abcdef1234567890"></lr-commit-card>`);
      const listener = oneEvent(el, 'lr-copy');
      (el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement).click();
      await listener;
      await waitUntil(() => sinkTexts('polite').includes('Copied!'), 'copy outcome announced');
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('lets a listener resolve the toggle request itself without a second commit', async () => {
    const files: CommitFileChange[] = [{ path: 'a.ts', additions: 1, deletions: 0 }];
    const el = await fixture<LyraCommitCard>(html`<lr-commit-card .files=${files}></lr-commit-card>`);
    const toggled: unknown[] = [];
    el.addEventListener('lr-toggle', (event) => toggled.push((event as CustomEvent).detail));
    el.addEventListener('lr-toggle-request', () => { el.filesExpanded = true; }, { once: true });
    (el.shadowRoot!.querySelector('[part="files-toggle"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.filesExpanded).to.equal(true);
    expect(toggled.length).to.equal(0);
    (el.shadowRoot!.querySelector('[part="files-toggle"]') as HTMLButtonElement).click();
    expect(el.filesExpanded).to.equal(false);
    expect(toggled.length).to.equal(1);
  });

  it('isolates the signed line counts from an inherited rtl direction', async () => {
    const files: CommitFileChange[] = [{ path: 'a.ts', additions: 2, deletions: 3 }];
    const el = await fixture<LyraCommitCard>(html`<div dir="rtl"><lr-commit-card files-expanded .files=${files}></lr-commit-card></div>`);
    const card = el.querySelector('lr-commit-card') as LyraCommitCard;
    for (const part of ['additions', 'deletions', 'file-additions', 'file-deletions']) {
      const node = card.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
      expect(getComputedStyle(node).direction).to.equal('ltr');
      expect(getComputedStyle(node).unicodeBidi).to.equal('isolate');
    }
  });

  it('suppresses lr-copy-error when an lr-error listener retargets the hash', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) },
    });
    try {
      const el = await fixture<LyraCommitCard>(html`<lr-commit-card hash="1111111"></lr-commit-card>`);
      const events: string[] = [];
      el.addEventListener('lr-error', () => {
        events.push('lr-error');
        el.hash = '2222222';
      });
      el.addEventListener('lr-copy-error', () => events.push('lr-copy-error'));
      (el.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement).click();
      await settleClipboard(el);
      expect(events).to.deep.equal(['lr-error']);
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
});

it('keys expanded file rows by path so surviving rows keep their DOM identity', async () => {
  const el = await fixture<LyraCommitCard>(html`
    <lr-commit-card
      files-expanded
      .files=${[
        { path: 'a.ts', additions: 1, deletions: 0 },
        { path: 'b.ts', additions: 2, deletions: 1 },
      ]}
    ></lr-commit-card>
  `);
  const originalB = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="file"]')[1]!;
  el.files = [
    { path: 'prepended.ts', additions: 3, deletions: 0 },
    { path: 'a.ts', additions: 1, deletions: 0 },
    { path: 'b.ts', additions: 2, deletions: 1 },
  ];
  await el.updateComplete;
  const rows = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="file"]')];
  expect(rows.length).to.equal(3);
  expect(rows[2] === originalB).to.equal(true);
});

it('repairs keyboard focus across removed file rows, collapse, cleared files, and missing copy button', async () => {
  const el = await fixture<LyraCommitCard>(html`
    <lr-commit-card
      hash="abcdef1234567890"
      files-expanded
      .files=${[
        { path: 'a.ts', additions: 1, deletions: 0 },
        { path: 'b.ts', additions: 2, deletions: 0 },
        { path: 'c.ts', additions: 3, deletions: 0 },
      ]}
    ></lr-commit-card>
  `);
  const files = (): HTMLButtonElement[] => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="file"]')];
  await focusByKeyboard(files()[1]!);
  expect(el.shadowRoot!.activeElement === files()[1]).to.equal(true);

  el.files = [
    { path: 'a.ts', additions: 1, deletions: 0 },
    { path: 'c.ts', additions: 3, deletions: 0 },
  ];
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === files()[1]).to.equal(true);

  el.filesExpanded = false;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('files-toggle');

  el.files = [];
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('copy-button');

  el.withoutCopyButton = true;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(base.getAttribute('tabindex')).to.equal('-1');
  expect(el.shadowRoot!.activeElement === base).to.equal(true);
  if (base.matches(':focus-visible')) {
    expect(getComputedStyle(base).outlineStyle).to.equal('solid');
  }
});

it('blocks synchronous reentrant toggle clicks while allowing later toggles', async () => {
  const el = await fixture<LyraCommitCard>(html`
    <lr-commit-card .files=${[{ path: 'a.ts', additions: 1, deletions: 0 }]}></lr-commit-card>
  `);
  const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="files-toggle"]')!;
  let requests = 0;
  let toggles = 0;
  el.addEventListener('lr-toggle-request', () => {
    requests += 1;
    if (requests === 1) toggle.dispatchEvent(new MouseEvent('click'));
  });
  el.addEventListener('lr-toggle', () => { toggles += 1; });

  toggle.click();
  await el.updateComplete;
  expect(requests).to.equal(1);
  expect(toggles).to.equal(1);
  expect(el.filesExpanded).to.equal(true);

  toggle.click();
  await el.updateComplete;
  expect(requests).to.equal(2);
  expect(toggles).to.equal(2);
  expect(el.filesExpanded).to.equal(false);
});

it('normalizes non-string hash and message values to empty strings without throwing', async () => {
  const el = await fixture<LyraCommitCard>(html`<lr-commit-card hash="abcdef1" message="Initial"></lr-commit-card>`);
  el.hash = 12345 as unknown as string;
  el.message = 67890 as unknown as string;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="hash"]') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="copy-button"]') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="subject"]')!.textContent).to.equal('');
  expect(el.shadowRoot!.querySelector('[part="body"]') === null).to.equal(true);
});
