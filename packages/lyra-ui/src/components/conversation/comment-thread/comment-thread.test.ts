import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { captureDevWarnings, expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { restoreLyraLocaleAfterEach } from '../../../../test/active-locale.js';
import {
  buildCommentTree,
  extractInitials,
  formatCommentTimestamp,
  normalizeComments,
  type LyraComment,
} from './comment-thread-model.js';
import type { LyraCommentThread } from './comment-thread.class.js';
import '../../lr-comment-thread.js';

const SAFE_SVG_DATA_URL =
  'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%3E%3Crect%20width%3D%2224%22%20height%3D%2224%22%20fill%3D%22%232563eb%22%2F%3E%3C%2Fsvg%3E';

const SAMPLE_COMMENTS: readonly LyraComment[] = [
  {
    id: 'c1',
    author: 'Ada Lovelace',
    authorBadge: 'Owner',
    avatarSrc: SAFE_SVG_DATA_URL,
    timestamp: '2026-04-12T10:15:00Z',
    body: 'First line\nSecond line with   spaces',
    edited: true,
    editable: true,
    deletable: true,
    reactions: [
      { emoji: '👍', label: 'Thumbs up', count: 3, reacted: true },
      { emoji: '🎉', count: 1, reacted: false },
    ],
  },
  {
    id: 'c2',
    parentId: 'c1',
    author: 'Grace Hopper',
    avatarInitials: 'gh',
    timestamp: 1_776_000_000_000,
    body: 'Nested reply',
  },
  {
    id: 'c3',
    parentId: 'c2',
    author: 'Linus',
    timestamp: new Date('2026-04-12T11:00:00Z'),
    body: 'Depth 2 reply',
  },
];

describe('<lr-comment-thread> core & contracts', () => {
  restoreLyraLocaleAfterEach();

  it('renders default empty state with accessible region and composer', async () => {
    const el = await fixture<LyraCommentThread>(html`<lr-comment-thread></lr-comment-thread>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part="list"]')!;
    const composer = el.shadowRoot!.querySelector<HTMLElement>('[part="composer"]')!;
    const input = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="composer-input"]')!;
    const submit = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;

    expect(base.getAttribute('role')).to.equal('region');
    expect(base.getAttribute('aria-label')).to.equal('Comment thread');
    expect(list.hidden).to.equal(true);
    expect(el.shadowRoot!.textContent).to.include('No comments yet');
    expect(Boolean(composer)).to.equal(true);
    expect(input.placeholder).to.equal('Write a comment…');
    expect(submit.disabled).to.equal(true);
    expect(el.withoutReply).to.equal(false);
    expect(el.allowResolve).to.equal(false);
    expect(el.resolved).to.equal(false);
    expect(el.maxDepth).to.equal(3);
    await expect(el).to.be.accessible();
  });

  it('prefers host aria-label over label prop, supports empty aria-label opt-out, and respects placeholder', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread label="PR discussion" placeholder="Add review note"></lr-comment-thread>
    `);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const input = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="composer-input"]')!;
    expect(base.getAttribute('aria-label')).to.equal('PR discussion');
    expect(input.placeholder).to.equal('Add review note');

    el.setAttribute('aria-label', 'Override region');
    await el.updateComplete;
    expect(base.getAttribute('aria-label')).to.equal('Override region');
    expect(base.getAttribute('role')).to.equal('region');

    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(base.hasAttribute('aria-label')).to.equal(false);
    expect(base.hasAttribute('role')).to.equal(false);
    await expect(el).to.be.accessible();
  });

  it('renders populated nested comments, timestamps, badges, reactions, and preserves body whitespace without template leaks', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread allow-resolve .comments=${SAMPLE_COMMENTS}>
        <code slot="anchor">src/store.ts:42</code>
        <button slot="header-actions" type="button">Copy link</button>
      </lr-comment-thread>
    `);

    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    expect(header.hidden).to.equal(false);

    const items = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="comment"]'));
    expect(items.map((item) => item.dataset['commentId'])).to.deep.equal(['c1', 'c2', 'c3']);
    expect(items.map((item) => item.dataset['depth'])).to.deep.equal(['0', '1', '2']);

    const firstBody = items[0]!.querySelector<HTMLElement>('[part="body"]')!;
    expect(firstBody.textContent).to.equal('First line\nSecond line with   spaces');
    expect(renderedTemplateWhitespace(el)).to.deep.equal([]);

    const author = items[0]!.querySelector<HTMLElement>('[part="author"]')!;
    const badge = items[0]!.querySelector<HTMLElement>('.author-badge')!;
    const time = items[0]!.querySelector<HTMLTimeElement>('[part="timestamp"]')!;
    const edited = items[0]!.querySelector<HTMLElement>('.edited-tag')!;
    expect(author.textContent).to.equal('Ada Lovelace');
    expect(badge.textContent).to.equal('Owner');
    expect(time.getAttribute('datetime')).to.equal('2026-04-12T10:15:00.000Z');
    expect(time.textContent!.trim().length).to.be.greaterThan(0);
    expect(edited.textContent).to.include('Edited');

    const img = items[0]!.querySelector<HTMLImageElement>('[part="avatar"] img')!;
    expect(img.getAttribute('src')).to.equal(SAFE_SVG_DATA_URL);
    expect(items[1]!.querySelector<HTMLElement>('[part="avatar"]')!.textContent).to.equal('GH');
    expect(items[2]!.querySelector<HTMLElement>('[part="avatar"]')!.textContent).to.equal('LI');

    const reactions = Array.from(items[0]!.querySelectorAll<HTMLButtonElement>('[part="reaction"]'));
    expect(reactions.length).to.equal(2);
    expect(reactions[0]!.getAttribute('aria-pressed')).to.equal('true');
    expect(reactions[0]!.getAttribute('aria-label')).to.equal('Thumbs up, 3');
    expect(reactions[1]!.getAttribute('aria-pressed')).to.equal('false');
    expect(reactions[1]!.getAttribute('aria-label')).to.equal('🎉, 1');

    await expect(el).to.be.accessible();
  });

  it('supports custom empty slot', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread>
        <p slot="empty">Custom empty review thread</p>
      </lr-comment-thread>
    `);
    const emptySlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="empty"]')!;
    expect(emptySlot.assignedElements().length).to.equal(1);
    expect(emptySlot.assignedElements()[0]!.textContent).to.equal('Custom empty review thread');
    await expect(el).to.be.accessible();
  });

  it('rejects unsafe avatarSrc URLs and falls back to initials when an avatar image errors', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread
        .comments=${[
          {
            id: 'unsafe-js',
            author: 'Alice Smith',
            avatarSrc: 'javascript:alert(1)',
            body: 'Blocked scheme',
          },
          {
            id: 'unsafe-file',
            author: 'Bob',
            avatarSrc: 'file:///etc/passwd',
            body: 'Blocked file scheme',
          },
          {
            id: 'broken-img',
            author: 'Clara Oswald',
            avatarSrc: SAFE_SVG_DATA_URL,
            body: 'Will trigger error',
          },
        ]}
      ></lr-comment-thread>
    `);

    const items = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="comment"]'));
    expect(items[0]!.querySelector('img') === null).to.equal(true);
    expect(items[0]!.querySelector('[part="avatar"]')!.textContent).to.equal('AS');
    expect(items[1]!.querySelector('img') === null).to.equal(true);
    expect(items[1]!.querySelector('[part="avatar"]')!.textContent).to.equal('BO');

    const img = items[2]!.querySelector<HTMLImageElement>('[part="avatar"] img')!;
    expect(Boolean(img)).to.equal(true);
    img.dispatchEvent(new Event('error'));
    // Second identical error is a safe no-op.
    img.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(items[2]!.querySelector('img') === null).to.equal(true);
    expect(items[2]!.querySelector('[part="avatar"]')!.textContent).to.equal('CO');

    // Reassigning comments resets failed avatar state.
    el.comments = [
      { id: 'broken-img', author: 'Clara Oswald', avatarSrc: SAFE_SVG_DATA_URL, body: 'Fresh' },
    ];
    await el.updateComplete;
    expect(Boolean(el.shadowRoot!.querySelector('[part="avatar"] img'))).to.equal(true);
  });

  it('builds cycle-safe trees, promotes orphans, and clamps nesting past max-depth with context cue', async () => {
    const comments: LyraComment[] = [
      { id: 'self', parentId: 'self', author: 'Self Loop', body: 'Self' },
      { id: 'orphan', parentId: 'nonexistent', author: 'Orphan', body: 'Orphan' },
      { id: 'tail', parentId: 'cycB', author: 'Cycle Tail', body: 'Tail' },
      { id: 'cycA', parentId: 'cycB', author: 'Cycle A', body: 'A' },
      { id: 'cycB', parentId: 'cycA', author: 'Cycle B', body: 'B' },
      { id: 'd0', author: 'Level 0', body: '0' },
      { id: 'd1', parentId: 'd0', author: 'Level 1', body: '1' },
      { id: 'd2', parentId: 'd1', author: 'Level 2', body: '2' },
      { id: 'd3', parentId: 'd2', author: 'Level 3', body: '3' },
    ];
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread max-depth="2" .comments=${comments}></lr-comment-thread>
    `);

    const rendered = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="comment"]'));
    expect(rendered.length).to.equal(9);
    const byId = new Map(rendered.map((node) => [node.dataset['commentId']!, node]));
    expect(byId.get('self')!.dataset['depth']).to.equal('0');
    expect(byId.get('orphan')!.dataset['depth']).to.equal('0');
    expect(byId.get('cycA')!.dataset['depth']).to.equal('0');
    expect(byId.get('cycB')!.dataset['depth']).to.equal('1');
    expect(byId.get('tail')!.dataset['depth']).to.equal('2');
    expect(byId.get('d2')!.dataset['depth']).to.equal('2');
    expect(byId.get('d2')!.querySelector('.reply-context') === null).to.equal(true);
    expect(byId.get('d3')!.dataset['depth']).to.equal('2');
    expect(byId.get('d3')!.querySelector('.reply-context')!.textContent).to.equal('Replying to Level 2');

    // Blank max-depth attribute keeps default 3.
    el.setAttribute('max-depth', '');
    await el.updateComplete;
    expect(el.maxDepth).to.equal(3);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-comment-id="d3"]')!.dataset['depth']).to.equal('3');

    // Non-finite and negative maxDepth normalize safely.
    el.maxDepth = Number.NaN;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-comment-id="d3"]')!.dataset['depth']).to.equal('3');

    el.maxDepth = -5;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-comment-id="d1"]')!.dataset['depth']).to.equal('0');
  });

  it('guards against hostile inputs: revoked proxies, throwing getters, sparse 1e7 arrays, cycles, and __proto__', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-comment-thread', 'comments'));

    const el = await fixture<LyraCommentThread>(html`<lr-comment-thread></lr-comment-thread>`);

    // Revoked proxy as root array.
    const { proxy: revokedList, revoke } = Proxy.revocable<LyraComment[]>([], {});
    revoke();
    el.comments = revokedList;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="comment"]').length).to.equal(0);

    // Throwing getter inside an entry + __proto__ payload + duplicate id + malformed rows.
    const throwingRow = {};
    Object.defineProperty(throwingRow, 'id', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    const protoPayload = JSON.parse('{"__proto__":{"polluted":true},"id":"safe","author":"Ada","body":"Clean"}') as LyraComment;
    const mixed = [
      null,
      undefined,
      42,
      throwingRow,
      { id: '   ', author: 'Blank', body: 'Ignored' },
      { id: 'no-body', author: 'NoBody' },
      protoPayload,
      { id: 'safe', author: 'Duplicate', body: 'Ignored duplicate' },
      {
        id: 'bad-ts-and-reactions',
        author: '',
        body: 'Valid with messy metadata',
        timestamp: 'not-a-date',
        reactions: [
          null,
          { emoji: '   ', count: 1 },
          { emoji: '🔥', count: 'bad' as unknown as number },
          { emoji: '⭐', count: -3, reacted: true },
          { emoji: '⭐', count: 99 },
          { emoji: '🚀', count: Number.POSITIVE_INFINITY },
        ],
      },
    ];
    el.comments = mixed as unknown as readonly LyraComment[];
    await el.updateComplete;

    expect(({} as { polluted?: boolean }).polluted).to.equal(undefined);
    const rendered = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="comment"]'));
    expect(rendered.map((n) => n.dataset['commentId'])).to.deep.equal(['safe', 'bad-ts-and-reactions']);
    expect(rendered[1]!.querySelector('[part="timestamp"]') === null).to.equal(true);
    expect(rendered[1]!.querySelector('[part="avatar"]')!.textContent).to.equal('?');
    const rx = Array.from(rendered[1]!.querySelectorAll<HTMLButtonElement>('[part="reaction"]'));
    expect(rx.length).to.equal(2);
    expect(rx[0]!.textContent).to.include('0');

    // Sparse Array(1e7) never hangs and surfaces input-limit notice.
    const sparse = new Array<LyraComment>(1e7);
    sparse[0] = { id: 'first', author: 'Ada', body: 'Survives sparse' };
    el.comments = sparse;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="comment"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelector('.limit-notice')!.textContent).to.include('input limit');

    // Cyclic object in comments never hangs.
    const cyclic: Record<string, unknown> = { id: 'cyc-obj', author: 'Ada', body: 'Cyclic ref' };
    cyclic['self'] = cyclic;
    el.comments = [cyclic as unknown as LyraComment];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="comment"]').length).to.equal(1);

    // Direct model helper unit checks on non-arrays, sparse/empty reactions, and hostile records.
    expect(normalizeComments(null)).to.deep.equal([]);
    expect(normalizeComments(revokedList)).to.deep.equal([]);
    const sparseReactions = new Array(3);
    sparseReactions[1] = { emoji: 123, count: 1 };
    sparseReactions[2] = { emoji: '🔥', count: 2 };
    expect(normalizeComments([{ id: 'x', author: 'A', body: 'B', reactions: [] }])[0]!.reactions).to.deep.equal([]);
    expect(normalizeComments([{ id: 'x', author: 'A', body: 'B', reactions: sparseReactions }])[0]!.reactions.length).to.equal(1);
    expect(normalizeComments([{ id: 'x', author: 'A', body: 'B', reactions: revokedList }])[0]!.reactions).to.deep.equal([]);
    expect(normalizeComments([{ id: 'x', author: 'A', body: 'B', avatarSrc: 'https://example.com/a.png' }])[0]!.avatarSrc).to.equal('https://example.com/a.png');
    expect(buildCommentTree([], 3)).to.deep.equal([]);
    expect(extractInitials('', '')).to.equal('?');
    expect(extractInitials('Single', '   ')).to.equal('SI');
    expect(extractInitials('First Middle Last')).to.equal('FL');
    expect(extractInitials('Ada', '  xyZ  ')).to.equal('XY');

    // Direct truncation warning capture sanity check.
    const warnings = await captureDevWarnings(async () => {
      const el2 = await fixture<LyraCommentThread>(html`<lr-comment-thread></lr-comment-thread>`);
      const huge = new Array<LyraComment>(10_005);
      huge[0] = { id: 'one', author: 'A', body: 'B' };
      el2.comments = huge;
      await el2.updateComplete;
    }, [collectionTruncationWarningKey('lr-comment-thread', 'comments')]);
    expect(warnings.length).to.equal(1);
  });

  it('applies .strings overrides for both shared DEFAULT_STRINGS keys and component-specific keys', async () => {
    expectLocaleFallback('x-unregistered-comment', [
      'cancel',
      'collapse',
      'conversationActionWithTitle',
      'edit',
      'expand',
      'feedbackCommentLabel',
      'commentThreadLabel',
      'commentThreadEmpty',
      'commentThreadResolved',
      'commentThreadResolvedCount',
      'commentThreadResolve',
      'commentThreadReopen',
      'commentThreadResolvedAnnounce',
      'commentThreadReopenedAnnounce',
      'commentThreadReply',
      'commentThreadReplyTo',
      'commentThreadCancelReply',
      'commentThreadDelete',
      'commentThreadSave',
      'commentThreadPost',
      'commentThreadComposerPlaceholder',
      'commentThreadEditLabel',
      'commentThreadEdited',
      'commentThreadReactionsLabel',
      'commentThreadReactionLabel',
      'commentThreadCommentAdded',
      'commentThreadCommentEdited',
      'commentThreadCommentDeleted',
      'commentThreadInputLimit',
    ]);
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread
        locale="x-unregistered-comment"
        allow-resolve
        .comments=${[
          {
            id: 'c1',
            author: 'Ada',
            body: 'Hello',
            edited: true,
            editable: true,
            deletable: true,
            reactions: [{ emoji: '👍', label: 'Like', count: 2, reacted: false }],
          },
        ]}
      ></lr-comment-thread>
    `);

    // Unregistered locale falls back to English defaults cleanly.
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Comment thread');
    expect(el.shadowRoot!.querySelector('[data-action="resolve"]')!.textContent).to.equal('Resolve');
    expect(el.shadowRoot!.querySelector('[data-action="edit"]')!.textContent).to.equal('Edit');

    el.strings = {
      commentThreadLabel: 'Fil de discussion',
      commentThreadResolve: 'Résoudre',
      commentThreadReopen: 'Rouvrir',
      commentThreadResolved: 'Fil résolu',
      commentThreadResolvedCount: { one: 'Résolu ({count} note)', other: 'Résolu ({count} notes)' },
      commentThreadReply: 'Répondre',
      commentThreadDelete: 'Supprimer',
      commentThreadPost: 'Publier',
      commentThreadSave: 'Enregistrer',
      commentThreadEdited: 'Modifié',
      commentThreadComposerPlaceholder: 'Écrire une note…',
      commentThreadEditLabel: 'Modifier la note',
      commentThreadReactionsLabel: 'Réactions',
      commentThreadReactionLabel: '{label} ({count})',
      edit: 'Modifier',
      cancel: 'Annuler',
      expand: 'Déplier',
      collapse: 'Replier',
      feedbackCommentLabel: 'Ajouter une note',
      conversationActionWithTitle: '{action} — {title}',
    } as typeof el.strings;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Fil de discussion');
    expect(el.shadowRoot!.querySelector('[data-action="resolve"]')!.textContent).to.equal('Résoudre');
    expect(el.shadowRoot!.querySelector('[data-action="reply"]')!.textContent).to.equal('Répondre');
    expect(el.shadowRoot!.querySelector('[data-action="edit"]')!.textContent).to.equal('Modifier');
    expect(el.shadowRoot!.querySelector('[data-action="edit"]')!.getAttribute('aria-label')).to.equal('Modifier — Ada');
    expect(el.shadowRoot!.querySelector('[data-action="delete"]')!.textContent).to.equal('Supprimer');
    expect(el.shadowRoot!.querySelector('[part="composer-input"]')!.getAttribute('placeholder')).to.equal('Écrire une note…');
    expect(el.shadowRoot!.querySelector('[part="composer-input"]')!.getAttribute('aria-label')).to.equal('Ajouter une note');
    expect(el.shadowRoot!.querySelector('[part="submit-button"]')!.textContent).to.equal('Publier');
    expect(el.shadowRoot!.querySelector('.edited-tag')!.textContent).to.include('Modifié');
    expect(el.shadowRoot!.querySelector('[part="reaction"]')!.getAttribute('aria-label')).to.equal('Like (2)');

    // Enter edit mode to verify cancel/save/editLabel strings reach DOM.
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="edit"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-action="cancel-edit"]')!.textContent).to.equal('Annuler');
    expect(el.shadowRoot!.querySelector('[data-action="save-edit"]')!.textContent).to.equal('Enregistrer');
    expect(el.shadowRoot!.querySelector('.edit-input')!.getAttribute('aria-label')).to.equal('Modifier la note');

    // Resolved banner uses plural count, expand/collapse, and reopen overrides.
    el.resolved = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="resolved-banner"]')!.textContent).to.include('Résolu (1 note)');
    expect(el.shadowRoot!.querySelector('[data-action="toggle-resolved"]')!.textContent).to.equal('Déplier');
    expect(el.shadowRoot!.querySelector('[data-action="reopen"]')!.textContent).to.equal('Rouvrir');

    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="toggle-resolved"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-action="toggle-resolved"]')!.textContent).to.equal('Replier');

    // Plural `other` + zero comments fallback + formatter unit checks.
    el.comments = [];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="resolved-banner"]')!.textContent).to.include('Fil résolu');
    expect(formatCommentTimestamp(new Date('2026-04-12T10:15:00Z'), 'fr')).to.be.a('string').and.not.equal('');
  });

  it('lays out cleanly under RTL, 320px narrow containers, hit-area floors, reduced motion, and forced colors', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="width: 320px;" dir="rtl">
        <lr-comment-thread
          allow-resolve
          .comments=${[
            ...SAMPLE_COMMENTS,
            { id: 'c4', parentId: 'c3', author: 'VeryLongUnbreakableAuthorNameForOverflowTesting', body: 'SupercalifragilisticexpialidociousLongUnbreakableTokenThatMustWrapCleanlyAt320Px' },
          ]}
        ></lr-comment-thread>
      </div>
    `);
    const el = wrapper.querySelector<LyraCommentThread>('lr-comment-thread')!;
    await el.updateComplete;

    // Zero horizontal overflow at 320px.
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);

    // RTL logical indentation puts margin-right (inline-start) on nested comments.
    const nested = el.shadowRoot!.querySelector<HTMLElement>('[data-comment-id="c2"]')!;
    const nestedStyle = getComputedStyle(nested);
    expect(parseFloat(nestedStyle.marginRight)).to.be.greaterThan(0);
    expect(parseFloat(nestedStyle.borderRightWidth)).to.be.greaterThan(0);

    // Interactive buttons satisfy hit-area floor (>= 36px).
    const submitRect = el.shadowRoot!.querySelector<HTMLElement>('[part="submit-button"]')!.getBoundingClientRect();
    const reactionRect = el.shadowRoot!.querySelector<HTMLElement>('[part="reaction"]')!.getBoundingClientRect();
    expect(submitRect.height).to.be.at.least(36);
    expect(reactionRect.height).to.be.at.least(36);

    // Reduced motion via data attribute and media query.
    el.setAttribute('data-lr-motion', 'reduce');
    await el.updateComplete;
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="submit-button"]')!).transitionProperty).to.equal('none');
    el.removeAttribute('data-lr-motion');
    await setReducedMotion('reduce');
    try {
      expect(getComputedStyle(el.shadowRoot!.querySelector('[part="submit-button"]')!).transitionProperty).to.equal('none');
    } finally {
      await setReducedMotion('no-preference');
    }

    // Forced colors emulation.
    const forced = await enterForcedColors();
    if (forced) {
      try {
        const pressed = el.shadowRoot!.querySelector<HTMLElement>('[part="reaction"][aria-pressed="true"]')!;
        expect(getComputedStyle(pressed).backgroundColor).to.not.equal('');
      } finally {
        await setForcedColors('none');
      }
    }
  });

  it('resets transient edit/reply state on disconnect and handles document adoption cleanly', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread .comments=${SAMPLE_COMMENTS}></lr-comment-thread>
    `);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="reply"]')!.click();
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="edit"]')!.click();
    await el.updateComplete;
    expect(Boolean(el.shadowRoot!.querySelector('[part="edit-form"]'))).to.equal(true);
    expect(Boolean(el.shadowRoot!.querySelector('.reply-banner'))).to.equal(true);

    const parent = el.parentElement!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="edit-form"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('.reply-banner') === null).to.equal(true);

    // Adopt into an iframe document to exercise adoptedCallback().
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    try {
      const iframeDoc = iframe.contentDocument!;
      iframeDoc.body.appendChild(iframeDoc.adoptNode(el));
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="comment"]').length).to.equal(3);
    } finally {
      iframe.remove();
    }
  });

  it('forwards host aria-describedby and keeps hidden header/list parts collapsed against ::part() overrides', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <style>
          lr-comment-thread.override-hidden::part(header) {
            display: flex;
          }
          lr-comment-thread.override-hidden::part(list) {
            display: flex;
          }
        </style>
        <p id="thread-desc">Review comments for this diff</p>
        <lr-comment-thread class="override-hidden" aria-describedby="thread-desc"></lr-comment-thread>
      </div>
    `);
    const el = wrap.querySelector<LyraCommentThread>('lr-comment-thread')!;
    const desc = wrap.querySelector<HTMLElement>('#thread-desc')!;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part="list"]')!;

    const described = (base as HTMLElement & { ariaDescribedByElements?: Element[] | null }).ariaDescribedByElements;
    if (described !== undefined) {
      expect(described?.includes(desc)).to.equal(true);
    } else {
      expect(base.getAttribute('aria-describedby')).to.include('thread-desc');
    }

    expect(header.hidden).to.equal(true);
    expect(getComputedStyle(header).display).to.equal('none');
    expect(list.hidden).to.equal(true);
    expect(getComputedStyle(list).display).to.equal('none');
  });

  it('paints distinct disabled pressed reactions and forced-color-adjust:none on focused hovered submit buttons under forced colors', async function () {
    if (!(await enterForcedColors())) this.skip();
    try {
      const wrap = await fixture<HTMLDivElement>(html`
        <div>
          <lr-comment-thread id="active-thread" .comments=${SAMPLE_COMMENTS}></lr-comment-thread>
          <lr-comment-thread id="readonly-thread" readonly .comments=${SAMPLE_COMMENTS}></lr-comment-thread>
          <div id="sys-highlight" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText;"></div>
          <div id="sys-disabled" style="forced-color-adjust: none; background-color: Canvas; color: GrayText;"></div>
        </div>
      `);
      const activeThread = wrap.querySelector<LyraCommentThread>('#active-thread')!;
      const readonlyThread = wrap.querySelector<LyraCommentThread>('#readonly-thread')!;
      const highlightStyle = getComputedStyle(wrap.querySelector('#sys-highlight')!);
      const disabledStyle = getComputedStyle(wrap.querySelector('#sys-disabled')!);

      // Disabled pressed reaction paints Canvas/GrayText rather than Highlight.
      const enabledPressed = activeThread.shadowRoot!.querySelector<HTMLButtonElement>('[part="reaction"][aria-pressed="true"]')!;
      const disabledPressed = readonlyThread.shadowRoot!.querySelector<HTMLButtonElement>('[part="reaction"][aria-pressed="true"]')!;
      expect(getComputedStyle(enabledPressed).backgroundColor).to.equal(highlightStyle.backgroundColor);
      expect(getComputedStyle(disabledPressed).backgroundColor).to.equal(disabledStyle.backgroundColor);
      expect(getComputedStyle(disabledPressed).color).to.equal(disabledStyle.color);

      // Focused + hovered submit button keeps forced-color-adjust: none over Highlight.
      const composer = activeThread.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="composer-input"]')!;
      composer.value = 'Ready to post';
      composer.dispatchEvent(new Event('input', { bubbles: true }));
      await activeThread.updateComplete;
      const submitBtn = activeThread.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;
      await focusByKeyboard(submitBtn);
      await hoverUntilMatched(submitBtn, ':hover');
      await waitUntil(
        () => getComputedStyle(submitBtn).backgroundColor === highlightStyle.backgroundColor,
        'submit button forced-colors hover background did not settle to Highlight',
      );
      const submitStyle = getComputedStyle(submitBtn);
      if (CSS.supports('forced-color-adjust', 'none')) {
        expect(submitStyle.getPropertyValue('forced-color-adjust')).to.equal('none');
      }
      expect(submitStyle.backgroundColor).to.equal(highlightStyle.backgroundColor);
      expect(submitStyle.color).to.equal(highlightStyle.color);
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('isolates caller-authored author, badge, body, and timestamp runs under RTL', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread
        dir="rtl"
        .comments=${[
          {
            id: 'bidi-1',
            author: 'Ada Lovelace',
            authorBadge: 'Maintainer',
            timestamp: new Date('2026-04-12T10:15:00Z'),
            body: 'Check PR #42 before deploy!',
          },
        ]}
      ></lr-comment-thread>
    `);
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="author"] bdi')?.getAttribute('dir')).to.equal('auto');
    expect(el.shadowRoot!.querySelector('.author-badge bdi')?.getAttribute('dir')).to.equal('auto');
    expect(el.shadowRoot!.querySelector('[part="body"]')?.getAttribute('dir')).to.equal('auto');
    const timestamp = el.shadowRoot!.querySelector<HTMLElement>('[part="timestamp"]')!;
    const tsStyle = getComputedStyle(timestamp);
    expect(tsStyle.direction).to.equal('ltr');
    expect(tsStyle.unicodeBidi).to.equal('isolate');
  });

  it('keeps the day before the month in a right-to-left date', async () => {
    expectLocaleFallback('he', Object.keys(LYRA_DEFAULT_STRINGS));
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread
        dir="rtl"
        locale="he"
        .comments=${[{ id: 'he', author: 'A', body: 'B', timestamp: new Date(2026, 3, 12, 10, 15) }]}
      ></lr-comment-thread>
    `);
    const timestamp = el.shadowRoot!.querySelector<HTMLElement>('[part="timestamp"]')!;
    const text = document.createTreeWalker(timestamp, NodeFilter.SHOW_TEXT).nextNode() as Text;
    const rect = (start: number, length: number): DOMRect => {
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, start + length);
      return range.getBoundingClientRect();
    };
    const day = text.data.indexOf('12');
    const month = text.data.search(/[\u05d0-\u05ea]/);
    expect(day).to.be.greaterThan(-1);
    expect(month).to.be.greaterThan(day);
    expect(getComputedStyle(timestamp).direction).to.equal('rtl');
    expect(rect(day, 2).left).to.be.greaterThan(rect(month, 1).left);
  });

  it('renders the localized edited tag without hardcoded ASCII parentheses', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread
        .comments=${[{ id: 'e1', author: 'Aki', body: 'Updated', edited: true }]}
        .strings=${{ commentThreadEdited: '編集済み' }}
      ></lr-comment-thread>
    `);
    await el.updateComplete;
    const editedTag = el.shadowRoot!.querySelector<HTMLElement>('.edited-tag')!;
    expect(editedTag.textContent).to.equal('編集済み');
  });

  it('keeps visual and aria-label reaction counts in parity and preserves pluralCount on resolved counts', async () => {
    for (const locale of ['de-DE', 'ar-EG'] as const) {
      const fmt = new Intl.NumberFormat(locale);
      const el = await fixture<LyraCommentThread>(html`
        <lr-comment-thread
          lang=${locale}
          resolved
          .strings=${{
            ...LYRA_DEFAULT_STRINGS,
            commentThreadReactionLabel: '{label}: {count}',
            commentThreadResolvedCount: {
              one: 'one:{count}',
              two: 'two:{count}',
              few: 'few:{count}',
              many: 'many:{count}',
              other: 'other:{count}',
            },
          }}
          .comments=${[
            {
              id: 'c1',
              author: 'Ada',
              body: 'First',
              reactions: [{ emoji: '👍', label: 'Thumbs up', count: 1_234 }],
            },
            {
              id: 'c2',
              author: 'Lin',
              body: 'Second',
            },
          ]}
        ></lr-comment-thread>
      `);
      await el.updateComplete;

      const reaction = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="reaction"]')!;
      const visualCount = reaction.querySelector<HTMLElement>('.reaction-count')!.textContent!.trim();
      const expectedCount = fmt.format(1_234);
      expect(visualCount).to.equal(expectedCount);
      expect(reaction.getAttribute('aria-label')).to.equal(`Thumbs up: ${expectedCount}`);

      const resolvedSummary = el.shadowRoot!.querySelector<HTMLElement>('.resolved-summary')!.textContent!.trim();
      const expectedCategory = locale === 'ar-EG' ? 'two' : 'other';
      expect(resolvedSummary).to.equal(`${expectedCategory}:${fmt.format(2)}`);
    }
  });
});
