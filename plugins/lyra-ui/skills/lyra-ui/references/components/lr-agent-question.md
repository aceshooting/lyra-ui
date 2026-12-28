<!-- GENERATED from llms/agent-tools/lr-agent-question.md -->

# `lr-agent-question`

- **Import** `import '@aceshooting/lyra-ui/components/lr-agent-question.js';` (stable alias, registers tag)
- **Class** `LyraAgentQuestion`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/agent-question/agent-question.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `22.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 8 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-agent-question`

Import `@aceshooting/lyra-ui/components/lr-agent-question.js`. Structured questions
and MCP form-elicitation actions. Set `request-id`, `requester` (server/agent provenance), `message`,
`.schema: FlatToolParamSchema`, and optional `.value: ToolParamFormValue`. `label` overrides the
localized heading; `disabled` defaults false and `status` defaults `'pending'`.

Without a schema or with a supported object schema that has no properties or required fields,
Accept submits an empty response without loading a form. For a supported schema with fields,
the question's `updateComplete` waits for the field controls. For
server-rendered fields, import `@aceshooting/lyra-ui/components/lr-tool-param-form.js` before rendering.

The component composes `lr-tool-param-form` with the flat MCP 2025-11-25 schema subset: strings,
numbers/integers, booleans, titled or untitled single/multiple string-enum choices, defaults,
required fields, Unicode string lengths, supported formats, numeric bounds and selection counts.
Unknown keywords (including arbitrary nested schemas, `$ref` and regex patterns) visibly block
acceptance. URL-mode elicitation and protocol transport remain application responsibilities.
Malformed required-field entries and accessor-bearing schema data remain invalid; the form never
silently treats them as optional. Unknown or accessor-bearing schemas visibly block acceptance.
Validation callbacks are bound to the rendered request identity and cannot redirect a response to a
replacement request.

`lr-question-input` supplies `{ requestId, value }`; typing updates `value`. `lr-question-response`
supplies `{ requestId, action: 'accept' | 'decline' | 'cancel', content? }`. Acceptance validates
and returns only schema-declared fields. Decline/cancel omit content. A response immediately sets
`status='submitted'` to prevent duplicates; set it back to `'pending'` after a failed send.
If submission disables the focused response button, focus moves to the visible submitted message.
The message is skipped during ordinary Tab navigation. A response handler can move focus to
another control and retain it.
Changing `requestId` resets draft and status, preserving explicit same-update property assignments.
When `requestId`, `requester` or `message` changes, a press begun on the old question answers nothing,
and focus on a response button or the submitted message moves to Decline as soon as the new question can
be answered. While `status` stays `'submitted'`, for example after a change of `message` alone, focus stays
on the submitted message. This request interaction is not outer-form-associated;
the composed parameter form owns field validation. Collection values and emitted details are owned.

**Heading and rebinding:** `headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`); an empty `label` renders no heading. Re-binding the same `schema` or `value` object does not discard the typed draft; assign a new object to replace it.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Named question group. |
| `heading` | Question heading. |
| `message` | Caller-provided question text. |
| `requester` | Requesting server or agent. |
| `actions` | Response controls. |
| `action` | One response button. |
| `status` | Submitted-state message. |
| `error` | Unsupported-schema explanation, or the notice that the response form could not load. |


The nested parameter form's `lr-validity-change` (`detail: { valid, errors }`) passes through the host for synchronous validation observers; its other field events stay contained. A blank heading preserves the localized group name.

**Events:** non-cancelable `lr-question-input` (`detail: { requestId, value }`) reports draft edits. Non-cancelable `lr-question-response` (`detail: { requestId, action, content? }`) reports a response; accepted content contains validated fields, while decline/cancel omit `content`. Non-cancelable `lr-validity-change` (`detail: { valid, errors }`) passes through from the nested parameter form.
```html
<lr-agent-question request-id="contact" requester="Research server"
  message="How should we contact you?"></lr-agent-question>
```
```js
import '@aceshooting/lyra-ui/components/lr-agent-question.js';
const question = document.querySelector('lr-agent-question');
question.schema = { type: 'object', properties: {
  email: { type: 'string', title: 'Email', format: 'email' }
}, required: ['email'] };
question.addEventListener('lr-question-response', event => {
  // Map the correlation id and action/content to the application's transport.
  console.log(event.detail);
});
```
