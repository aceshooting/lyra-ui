## Consumer integration notes

- **Markdown:** GFM task checkboxes stay disabled. When a checkbox has nonblank primary inline
  text, that primary inline text names the checkbox; nested-list text is excluded and an otherwise blank
  task receives no invented label. For an intercepted internal link that overlaps a highlight,
  `lr-highlight-activate` fires before `lr-link-activate` for pointer and Enter activation;
  external links keep their native navigation.
- **Catalog controls:** `lr-model-select` and `lr-voice-picker` reflect `readonly`. It blocks user
  typing and catalog commits without disabling focus, popup navigation, selection/copy, reset,
  submission, or programmatic writes; voice previews remain available. They are barred from native
  constraint validation while disabled, readonly, or disabled by a fieldset. Voice preview actions
  expose the shared hover/pressed fill and icon hooks in both standalone and catalog-row layouts.
- **Status values:** invalid direct or attribute status writes on `lr-chat-composer` normalize and
  reflect to `idle`. `lr-prompt-input` and `lr-agent-workspace` read invalid forwarded status as the
  safe `idle` state without rewriting their host attributes.
- **Feedback toolbar:** `lr-message-actions.feedbackPending` identifies a built-in feedback request
  awaiting settlement. Pass the frozen `submissionId` from `lr-feedback-submit-request` to
  `finalizePendingSubmit()` or `revertPendingSubmit()`. Logical toolbar actions may implement
  `releaseTabIndex()` to restore an unchanged authored tabindex when the toolbar stops managing it;
  a later author write is never overwritten.
- **Message content:** `MessagePartsContentMode` is exported. Unsupported direct or
  `content-mode` attribute values normalize and reflect as `markdown`.
- **Prompt queues:** items and attachments are captured on assignment; create and reassign a new
  collection after changes, because changing an assigned record or reassigning the same mutated
  array does not update the view.
  Invalid rows are ignored, and the first valid duplicate id wins. A suggestion popup stays open
  only while focus remains in its textarea or popup; accepting an option handles Enter or Tab before
  textarea submission.
- **Push-to-talk:** releasing hold mode while permission is pending leaves that request eligible
  only for the next same-document held press; otherwise a later grant is discarded. A held press
  during a stopping take starts after the current take ends. Disablement, disconnection, or a
  cross-document move prevents a later permission result from starting or finishing capture.
- **Code blocks:** malformed highlight-line segments are independently ignored while valid segments
  remain. When Shiki is unavailable, readable plain text remains available.
- **Threads:** `lr-thread-list` captures display fields when `threads` is assigned; its render,
  filter, and grouping callbacks receive the original records, so create and reassign a new
  collection to update. Changing an assigned record or reassigning the same mutated array does not
  update the view.
  Group toggles and row actions have independent hover/pressed background and foreground tokens.
- **Audio visualizer:** an author-supplied `role` wins; the component supplies `role="img"` only
  when absent. With a working observer it waits for its first valid visible entry and pauses
  offscreen; unavailable/broken observation renders eagerly. Canvas input is clamped after gain to
  `-1..1` for waveforms and `0..1` for bars.
