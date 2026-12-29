<!-- GENERATED from llms/agent-tools/lr-change-review.md -->

# `lr-change-review`

- **Import** `import '@aceshooting/lyra-ui/components/lr-change-review.js';` (stable alias, registers tag)
- **Class** `LyraChangeReview`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/change-review/change-review.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `22.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 12 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-change-review`

Import `@aceshooting/lyra-ui/components/lr-change-review.js`. Multi-file review of
already-separated hunks. Bind `.files` to `ChangeReviewFile[]`: `{ id, path, previousPath?, hunks }`,
where each hunk is `{ id, label?, before, after, decision?: 'pending' | 'keep' | 'discard' }`.
Files and per-file hunks need nonblank, unique ids; malformed duplicates normalize first-wins.
An unlabeled hunk shows `changeReviewHunk` (`Change {index}`); while several files render, its
region and keep/discard names use `changeReviewHunkInFile` (`Change {index} in {file}`) so they
stay distinguishable across files. The accessible action name also includes the visible localized
button wording when an override changes it.
At most 200 files and 200 hunks total render, with a visible limit notice; a file whose hunks all
fall past that cap is omitted rather than shown empty, and nothing renders once the cap is spent.
When an update removes the focused file header, focus moves to the same file's header, then a
neighbouring file's, then the review group. The limit notice is announced once when it first
appears, not again when only its localized text changes. Diff inputs use
`lr-diff-view`'s own line limit. Arrays are clone-owned snapshots: reassign after changes.

`lr-change-decision-request` provides `{ fileId, hunkId, decision }`. The host acknowledges by replacing
`files`; there is no patch parser, filesystem access or optimistic decision update. `disabled`
(default false) disables decision buttons; `readonly` (default false) hides them. File disclosures
remain readable in both states. Optional `label` overrides the localized heading; a host
`aria-label` names the internal group.

**Heading and events:** `headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`); an empty `label` renders no title. `lr-change-decision-request` is the keep/discard request.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Named review group. |
| `heading` | Review heading. |
| `file` | One file disclosure. |
| `file-header` | File disclosure summary. |
| `previous-path` | Previous path for a renamed file. |
| `hunk` | One change region. |
| `hunk-header` | Hunk label and decision state. |
| `status` | Localized current decision. |
| `actions` | Hunk decision controls. |
| `decision` | Keep or discard button. |
| `empty` | Empty review message. |
| `limit` | Notice that `files` exceeds the render or the collection input limit. |


**Events:** non-cancelable `lr-change-decision-request` (`detail: { fileId, hunkId, decision }`), reports a keep/discard action; the host applies it by replacing `files`.
**Custom properties:** `--lr-change-review-file-border-color` (default `var(--lr-color-border)`),
`--lr-change-review-file-radius` (default `var(--lr-radius-container)`) and
`--lr-change-review-header-hover-bg` (default `var(--lr-color-surface-raised)`; the pressed fill mixes from it).
```js
import '@aceshooting/lyra-ui/components/lr-change-review.js';
const review = document.querySelector('lr-change-review');
review.files = [{ id: 'config', path: 'config.ts', hunks: [
  { id: 'timeout', before: 'timeout = 1000', after: 'timeout = 3000' }
] }];
review.addEventListener('lr-change-decision-request', ({ detail }) => {
  review.files = review.files.map(file => file.id === detail.fileId
    ? { ...file, hunks: file.hunks.map(hunk => hunk.id === detail.hunkId
      ? { ...hunk, decision: detail.decision } : hunk) } : file);
});
```
