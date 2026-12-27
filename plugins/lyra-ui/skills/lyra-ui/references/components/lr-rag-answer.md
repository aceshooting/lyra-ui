<!-- GENERATED from llms/retrieval/lr-rag-answer.md -->

# `lr-rag-answer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-rag-answer.js';` (stable alias, registers tag)
- **Class** `LyraRagAnswer`, unregistered from `@aceshooting/lyra-ui/components/retrieval/rag-answer/rag-answer.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `6.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** `dompurify`, `marked`; `katex`, `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 14 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-rag-answer`

At most 500 answer citations and 500 data-driven sources render; a longer list adds a localized `limit` part notice after it. An `assessment` with none of its documented fields counts as no assessment. A source `mimeType` renders only when it is non-blank text. A JS-only `accessibleLabel` names the article without removing its role; a whitespace-only host label counts as absent. The generated source list's own `lr-toggle` stays inside, while an `lr-toggle` from a source card slotted into `sources` reaches host listeners. `.strings` overrides reach every composed child.

The `empty` CSS part exposes the empty-state container.

Controlled grounded-answer surface combining sanitized Markdown, citation badges, grounding
assessment, and expandable source previews. It performs no model call, retrieval, citation parsing,
or source fetching. The default entry registers `lr-markdown`, `lr-empty`, `lr-citation-badge`,
`lr-source-list`, `lr-source-card`, `lr-spinner`, `lr-button`, and `lr-grounding-summary` lazily
on first render of the state that uses them; `updateComplete` waits for that registration and each
child's first render. For server-rendered child markup, import those child entries before
rendering.

**Properties:** `answer: string = ''`; `citations: Citation[] = []` (attribute: false);
`sources: DocumentRef[] = []` (attribute: false); `assessment: GroundingAssessment | null = null`
(attribute: false); `loading: boolean = false` (reflected); `errorText: string = ''` (attribute `error-text`;
neutral visible caller text; new non-empty values announce through a shared assertive light-DOM
region, while initial and reconnect content is not replayed — spelled plain `error` before 9.0.0);
`announce: boolean = false` (reflected) — opt-in: announce the error the answer already carries
the first time it mounts, through the same shared assertive light-DOM region and the same verbatim
caller-supplied text a later `errorText` change takes. Set it where the answer is rendered in
response to a request the user just made and nothing else reports the failure; leave it unset for
an answer that is part of the page a user is arriving on, whose error text is already read in
document order. Read once, when the answer first mounts: a later reconnection or adoption stages
the existing error again rather than replaying it, and later `errorText` changes are announced
either way. An answer with no error announces nothing. Remove any host
`role="status"`/`role="alert"` hand-added once it is set — otherwise
the initial error is announced twice, through the native role and again through the shared sink;
`withoutSources: boolean = false` (attribute `without-sources`, reflected — omits the source section);
`withoutClaims: boolean = false` (attribute `without-claims`, reflected — stops claim-level details
from reaching the grounding summary); `headingLevel: LyraHeadingLevel = '3'` (attribute
`heading-level` — level of the Citations and Sources headings, also forwarded to the grounding
summary; `'none'` keeps the visible text without heading semantics); `label?: string` (omission uses the localized answer label; an explicit
empty string stays empty); `accessibleLabel: string | null = null` (attribute
`aria-label`). The same `<article>` remains the semantic shell in `idle`, `loading`, `answer`, and
`error` states. With no non-empty host `aria-label` it owns the article role/name; a non-empty host
label makes the host the sole overall owner, while an explicitly empty host label stays empty on
the article. The normalized state gives `errorText` precedence over a conflicting `loading`
flag; `aria-busy="true"` and the spinner appear exactly in the resulting `loading` state, including
while a partial property or slotted answer is streaming.

`citations`, `sources`, and nested `assessment.claims` are canonicalized independently by nonblank
`id`. Malformed rows and later duplicates are omitted first-wins before empty state, child
composition, counts, rendering, lookup, or actions.

**Events:** `lr-citation-select` (`{ citation, section: 'answer' | 'grounding', action: 'activate'
| 'open' }`), `lr-claim-select` (`{ claim }`), `lr-open` (`{ sourceId, href }`, a generated source
card's title was activated), and `lr-retry`. When `assessment` is present, grounding summary is
the single citation presentation/action owner; the answer-level duplicate citation row is omitted.
Both child badge signals (`lr-citation-activate` and `lr-citation-open`) are stopped at the answer
boundary and translated into that one section- and action-qualified `lr-citation-select` contract;
a double-click reports two `activate`s then one `open`, so a host that only wants the open
ignores the `activate`s. The generated source cards' and the source list's `lr-toggle` and
the Markdown renderer's housekeeping events stay inside.

**Slots:** `answer` replaces the data-driven Markdown body; `sources` replaces the data-driven
source list. Either slot renders from its assigned content without requiring the corresponding
`answer` or `sources` data property; a slotted answer remains visible while `loading`.

When the code of a part it uses cannot be loaded, the component shows and announces a notice
(`load-error` part), and its next update tries again.

**CSS parts:** `load-error`, `base`, `answer`, `empty` (an `lr-empty` with a localized idle heading when no answer or evidence exists),
`loading`, `error` (neutral visible error message), `retry`,
`grounding`, `citations`, `citation-list`, `sources`, `source-list`, `section-heading`, `limit`
(localized `role="note"` notice shown when the answer citations or the data-driven sources exceed 500
rows).
